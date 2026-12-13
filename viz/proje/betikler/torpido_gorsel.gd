class_name TorpidoGorsel
extends Node3D
## Ölçekli, prosedürel 3B metalik minyatür torpido modeli ve helisel su altı kavitasyon izi.
##
## A7 manifesti ve SHA-256 doğrulamalarına dokunmadan (yalnız çizim; fizik `sim`'dedir),
## Godot gövde yerelinde burun −Z, kuyruk +Z yönünde ~0,42 m boy ve ~0,075 m çapta
## yüksek detaylı askeri torpido silüeti, yüksek hızla dönen 4 kanatlı pirinç pervane ve
## pervanenin arkasından akan ince gümüş-turkuaz kavitasyon kabarcık şeridi üretir.

const PARCACIK_GOLGELENDIRICI := preload("res://golgelendiriciler/parcacik.gdshader")
const PERVANE_HIZI_RAD_S := 46.0

# Paylaşımlı malzemeler ve parçacık kaynakları (birden fazla torpidoda yeniden üretilmez).
static var _mat_burun: StandardMaterial3D
static var _mat_sonar_uc: StandardMaterial3D
static var _mat_harp_serit: StandardMaterial3D
static var _mat_govde: StandardMaterial3D
static var _mat_bilezik: StandardMaterial3D
static var _mat_kanat: StandardMaterial3D
static var _mat_pirinc: StandardMaterial3D
static var _iz_malzeme: ShaderMaterial
static var _iz_dortgen: QuadMesh
static var _iz_rampa: GradientTexture1D

var _kademe := 2
var _duraklatildi := false
var _pervane: Node3D
var _iz: GPUParticles3D
var _govde_aglar: Array[MeshInstance3D] = []


func kur(kademe_bas: int, yuzey_y: float = 0.0) -> void:
	_kademe = kademe_bas
	_paylasimli_kaynaklari_kur()
	_modeli_kur()
	_kavitasyon_izini_kur()
	yuzey_yuksekligi_ayarla(yuzey_y)
	kademe_ayarla(kademe_bas)


func kademe_ayarla(k: int) -> void:
	_kademe = k
	var tam := _kademe == 2
	if _iz != null and is_instance_valid(_iz):
		_iz.amount = 140 if tam else 45
	var golge := GeometryInstance3D.SHADOW_CASTING_SETTING_ON if tam else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for m in _govde_aglar:
		if is_instance_valid(m):
			m.cast_shadow = golge


func duraklatma_ayarla(duraklatildi: bool) -> void:
	_duraklatildi = duraklatildi
	if _iz != null and is_instance_valid(_iz):
		_iz.speed_scale = 0.0 if duraklatildi else 1.0


static func yuzey_yuksekligi_ayarla(y: float) -> void:
	if _iz_malzeme != null:
		_iz_malzeme.set_shader_parameter("yuzey_y", y)


static func ortam_guncelle(etkin_ortam: Dictionary) -> void:
	if _iz_malzeme == null:
		return
	var isik_olcegi := clampf(float(etkin_ortam.get("gunes_isinimi", 900.0)) / 900.0, 0.55, 1.35)
	var bs := Vector3(0.008, 0.10, 0.16)
	if etkin_ortam.has("b_sonsuz"):
		var b = etkin_ortam["b_sonsuz"]
		if b != null and b.size() == 3:
			bs = Vector3(float(b[0]), float(b[1]), float(b[2]))
	_iz_malzeme.set_shader_parameter(
		"parcacik_rengi", Vector3(0.80, 0.92, 0.96) * isik_olcegi + bs * 0.40
	)


static func birak() -> void:
	_mat_burun = null
	_mat_sonar_uc = null
	_mat_harp_serit = null
	_mat_govde = null
	_mat_bilezik = null
	_mat_kanat = null
	_mat_pirinc = null
	_iz_malzeme = null
	_iz_dortgen = null
	_iz_rampa = null


func _process(delta: float) -> void:
	if _duraklatildi or _pervane == null or not is_instance_valid(_pervane):
		return
	_pervane.rotate_z(delta * PERVANE_HIZI_RAD_S)


func _modeli_kur() -> void:
	var r := 0.0375  # çap = 0,075 m

	# 1. Parabolik koyu grafit-titanyum burun (-0,210 .. -0,130 m).
	var burun := MeshInstance3D.new()
	burun.name = "Burun"
	var burun_kure := SphereMesh.new()
	burun_kure.radius = r
	burun_kure.height = r * 2.0
	burun_kure.radial_segments = 18
	burun_kure.rings = 10
	burun.mesh = burun_kure
	burun.position = Vector3(0.0, 0.0, -0.148)
	burun.scale = Vector3(1.0, 1.0, 1.62)
	burun.material_override = _mat_burun
	add_child(burun)
	_govde_aglar.append(burun)

	# Burun ucu akustik sonar penceresi.
	var uc := MeshInstance3D.new()
	uc.name = "SonarPenceresi"
	var uc_kure := SphereMesh.new()
	uc_kure.radius = 0.022
	uc_kure.height = 0.044
	uc_kure.radial_segments = 14
	uc_kure.rings = 8
	uc.mesh = uc_kure
	uc.position = Vector3(0.0, 0.0, -0.194)
	uc.scale = Vector3(1.0, 1.0, 0.85)
	uc.material_override = _mat_sonar_uc
	add_child(uc)
	_govde_aglar.append(uc)

	# 2. Parlak mat askeri turuncu-kırmızı harp başlığı şeridi (-0,145 .. -0,073 m).
	var harp := MeshInstance3D.new()
	harp.name = "HarpBaşlığıŞeridi"
	var harp_sil := CylinderMesh.new()
	harp_sil.top_radius = r * 1.005
	harp_sil.bottom_radius = r * 1.005
	harp_sil.height = 0.072
	harp_sil.radial_segments = 20
	harp.mesh = harp_sil
	harp.position = Vector3(0.0, 0.0, -0.109)
	harp.rotation = Vector3(PI * 0.5, 0.0, 0.0)
	harp.material_override = _mat_harp_serit
	add_child(harp)
	_govde_aglar.append(harp)

	# 3. Koyu kurşuni-titanyum ana gövde (-0,073 .. +0,115 m).
	var govde := MeshInstance3D.new()
	govde.name = "AnaGövde"
	var govde_sil := CylinderMesh.new()
	govde_sil.top_radius = r
	govde_sil.bottom_radius = r
	govde_sil.height = 0.188
	govde_sil.radial_segments = 20
	govde.mesh = govde_sil
	govde.position = Vector3(0.0, 0.0, 0.021)
	govde.rotation = Vector3(PI * 0.5, 0.0, 0.0)
	govde.material_override = _mat_govde
	add_child(govde)
	_govde_aglar.append(govde)

	# İki ince gövde eklem bileziği (metalik ayrıntı).
	for bz in [-0.072, 0.048]:
		var bilezik := MeshInstance3D.new()
		bilezik.name = "Bilezik"
		var b_sil := CylinderMesh.new()
		b_sil.top_radius = r + 0.0014
		b_sil.bottom_radius = r + 0.0014
		b_sil.height = 0.007
		b_sil.radial_segments = 20
		bilezik.mesh = b_sil
		bilezik.position = Vector3(0.0, 0.0, float(bz))
		bilezik.rotation = Vector3(PI * 0.5, 0.0, 0.0)
		bilezik.material_override = _mat_bilezik
		add_child(bilezik)
		_govde_aglar.append(bilezik)

	# 4. İncelen kuyruk konisi (+0,115 .. +0,197 m).
	# X ekseni etrafında +90° dönüşte +Y → +Z olur: top_radius (+Z kuyruk), bottom_radius (−Z gövde).
	var kuyruk := MeshInstance3D.new()
	kuyruk.name = "KuyrukKonisi"
	var kuyruk_sil := CylinderMesh.new()
	kuyruk_sil.top_radius = 0.0155
	kuyruk_sil.bottom_radius = r
	kuyruk_sil.height = 0.082
	kuyruk_sil.radial_segments = 18
	kuyruk.mesh = kuyruk_sil
	kuyruk.position = Vector3(0.0, 0.0, 0.156)
	kuyruk.rotation = Vector3(PI * 0.5, 0.0, 0.0)
	kuyruk.material_override = _mat_govde
	add_child(kuyruk)
	_govde_aglar.append(kuyruk)

	# 5. Dört adet ince keskin kuyruk kanatçığı (+X, −X, +Y, −Y).
	var kanat_kutu := BoxMesh.new()
	kanat_kutu.size = Vector3(0.0036, 0.044, 0.052)
	for ki in 4:
		var kanat := MeshInstance3D.new()
		kanat.name = "KuyrukKanat_%d" % ki
		kanat.mesh = kanat_kutu
		var aci := float(ki) * PI * 0.5
		var radyal := Vector3(sin(aci), cos(aci), 0.0)
		kanat.position = radyal * 0.032 + Vector3(0.0, 0.0, 0.164)
		kanat.rotation = Vector3(0.0, 0.0, -aci)
		kanat.material_override = _mat_kanat
		add_child(kanat)
		_govde_aglar.append(kanat)

	# 6. Kuyrukta yüksek hızla dönen 4 kanatlı pirinç pervane (z = +0,202 m).
	_pervane = Node3D.new()
	_pervane.name = "PirinçPervane"
	_pervane.position = Vector3(0.0, 0.0, 0.202)
	add_child(_pervane)

	var gobek := MeshInstance3D.new()
	gobek.name = "Göbek"
	var g_sil := CylinderMesh.new()
	g_sil.top_radius = 0.0085
	g_sil.bottom_radius = 0.0135
	g_sil.height = 0.022
	g_sil.radial_segments = 12
	gobek.mesh = g_sil
	gobek.rotation = Vector3(PI * 0.5, 0.0, 0.0)
	gobek.material_override = _mat_pirinc
	_pervane.add_child(gobek)
	_govde_aglar.append(gobek)

	var pala_kutu := BoxMesh.new()
	pala_kutu.size = Vector3(0.014, 0.026, 0.0026)
	for pi in 4:
		var pala_kok := Node3D.new()
		pala_kok.rotation = Vector3(0.0, 0.0, float(pi) * PI * 0.5)
		_pervane.add_child(pala_kok)
		var pala := MeshInstance3D.new()
		pala.name = "Pala_%d" % pi
		pala.mesh = pala_kutu
		pala.position = Vector3(0.0, 0.020, 0.0)
		pala.rotation = Vector3(0.0, deg_to_rad(32.0), 0.0)
		pala.material_override = _mat_pirinc
		pala_kok.add_child(pala)
		_govde_aglar.append(pala)


func _kavitasyon_izini_kur() -> void:
	_iz = GPUParticles3D.new()
	_iz.name = "Kavitasyonİzi"
	_iz.position = Vector3(0.0, 0.0, 0.214)
	_iz.local_coords = false
	_iz.amount = 140 if _kademe == 2 else 45
	_iz.lifetime = 1.6
	_iz.randomness = 0.28
	_iz.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_iz.visibility_aabb = AABB(Vector3(-12.0, -4.0, -12.0), Vector3(24.0, 10.0, 24.0))

	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
	pm.emission_ring_axis = Vector3(0.0, 0.0, 1.0)
	pm.emission_ring_radius = 0.023
	pm.emission_ring_inner_radius = 0.008
	pm.emission_ring_height = 0.012
	pm.direction = Vector3(0.0, 0.0, 1.0)
	pm.spread = 15.0
	pm.initial_velocity_min = 0.35
	pm.initial_velocity_max = 0.95
	pm.tangential_accel_min = 0.55
	pm.tangential_accel_max = 1.25
	pm.gravity = Vector3(0.0, 0.28, 0.0)
	pm.damping_min = 1.6
	pm.damping_max = 2.8
	pm.scale_min = 0.016
	pm.scale_max = 0.052
	pm.color_ramp = _iz_rampa
	_iz.process_material = pm
	_iz.draw_pass_1 = _iz_dortgen
	_iz.emitting = true
	add_child(_iz)


static func _paylasimli_kaynaklari_kur() -> void:
	if _mat_govde != null:
		return

	_mat_burun = StandardMaterial3D.new()
	_mat_burun.albedo_color = Color(0.13, 0.15, 0.18)
	_mat_burun.metallic = 0.72
	_mat_burun.roughness = 0.30

	_mat_sonar_uc = StandardMaterial3D.new()
	_mat_sonar_uc.albedo_color = Color(0.06, 0.08, 0.10)
	_mat_sonar_uc.metallic = 0.50
	_mat_sonar_uc.roughness = 0.18

	_mat_harp_serit = StandardMaterial3D.new()
	_mat_harp_serit.albedo_color = Color(0.86, 0.22, 0.08)
	_mat_harp_serit.metallic = 0.20
	_mat_harp_serit.roughness = 0.45

	_mat_govde = StandardMaterial3D.new()
	_mat_govde.albedo_color = Color(0.18, 0.21, 0.24)
	_mat_govde.metallic = 0.68
	_mat_govde.roughness = 0.35

	_mat_bilezik = StandardMaterial3D.new()
	_mat_bilezik.albedo_color = Color(0.10, 0.12, 0.14)
	_mat_bilezik.metallic = 0.78
	_mat_bilezik.roughness = 0.38

	_mat_kanat = StandardMaterial3D.new()
	_mat_kanat.albedo_color = Color(0.14, 0.16, 0.19)
	_mat_kanat.metallic = 0.62
	_mat_kanat.roughness = 0.42

	_mat_pirinc = StandardMaterial3D.new()
	_mat_pirinc.albedo_color = Color(0.76, 0.60, 0.26)
	_mat_pirinc.metallic = 0.85
	_mat_pirinc.roughness = 0.28

	_iz_malzeme = ShaderMaterial.new()
	_iz_malzeme.shader = PARCACIK_GOLGELENDIRICI
	_iz_malzeme.render_priority = 108
	_iz_malzeme.set_shader_parameter("parcacik_rengi", Vector3(0.82, 0.94, 0.98))
	_iz_malzeme.set_shader_parameter("gorunurluk", 0.78)
	_iz_malzeme.set_shader_parameter("yuzey_y", 0.0)
	_iz_malzeme.set_shader_parameter("menzil", 65.0)

	_iz_dortgen = QuadMesh.new()
	_iz_dortgen.size = Vector2(1.0, 1.0)
	_iz_dortgen.material = _iz_malzeme

	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0.0, 0.12, 0.58, 1.0])
	g.colors = PackedColorArray([
		Color(0.95, 0.99, 1.0, 0.88),
		Color(0.86, 0.95, 0.99, 0.74),
		Color(0.66, 0.86, 0.92, 0.34),
		Color(0.52, 0.76, 0.84, 0.0),
	])
	_iz_rampa = GradientTexture1D.new()
	_iz_rampa.gradient = g
