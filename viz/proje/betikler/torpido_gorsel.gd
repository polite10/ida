class_name TorpidoGorsel
extends Node3D
## Ölçekli, prosedürel 3B metalik minyatür torpido modeli, hidrodinamik burun dalgası kılıfı
## ve çift katmanlı dünya-uzayı su yarma / kavitasyon izi.
##
## A7 manifesti ve SHA-256 doğrulamalarına dokunmadan (yalnız çizim; fizik `sim`'dedir),
## Godot gövde yerelinde burun −Z, kuyruk +Z yönünde ~0,42 m boy ve ~0,075 m çapta
## yüksek detaylı askeri torpido silüeti, anlık gerçek hıza ve motor devre geçişine bağlı
## 4 kanatlı pirinç pervane (14 → 64 rad/s), hidrodinamik burun dalgası kılıfı (`torpido_burun.gdshader`),
## sarmal pervane kavitasyon şeridi ve genişleyen türbülanslı su yarma köpük izi üretir.

const PARCACIK_GOLGELENDIRICI := preload("res://golgelendiriciler/parcacik.gdshader")
const BURUN_GOLGELENDIRICI := preload("res://golgelendiriciler/torpido_burun.gdshader")
const PERVANE_ROLANTI_RAD_S := 14.0
const PERVANE_SEYIR_RAD_S := 64.0
const SEYIR_HIZI_MS := 1.87

# Paylaşımlı malzemeler, ağlar ve parçacık kaynakları (birden fazla torpidoda yeniden üretilmez).
static var _mat_burun: StandardMaterial3D
static var _mat_sonar_uc: StandardMaterial3D
static var _mat_harp_serit: StandardMaterial3D
static var _mat_govde: StandardMaterial3D
static var _mat_bilezik: StandardMaterial3D
static var _mat_kanat: StandardMaterial3D
static var _mat_pirinc: StandardMaterial3D
static var _burun_dalga_agi: ArrayMesh
static var _iz_malzeme: ShaderMaterial
static var _iz_dortgen: QuadMesh
static var _iz_rampa: GradientTexture1D
static var _yarma_malzeme: ShaderMaterial
static var _yarma_dortgen: QuadMesh
static var _yarma_rampa: GradientTexture1D
static var _yarma_olcek_egri: CurveTexture
static var _son_beta_d := Vector3(0.42, 0.085, 0.07)
static var _son_isik_olcegi := 1.0
static var _son_yuzey_y := 0.0
static var _burun_matlar: Array = []   # WeakRef(ShaderMaterial) — ortam/yüzey güncellemeleri için

var _kademe := 2
var _duraklatildi := false
var _pervane: Node3D
var _burun_dalga: MeshInstance3D
var _burun_mat: ShaderMaterial
var _iz: GPUParticles3D
var _yarma_izi: GPUParticles3D
var _govde_aglar: Array[MeshInstance3D] = []

# Gerçek hız ölçümü ve motor geçiş durumu (duraklatmada tamamen donar).
var _onceki_konum := Vector3.ZERO
var _konum_ilklendi := false
var _hareket_dt := 0.0
var _anlik_hiz := 1.85
var _yas_s := 0.0
var _akis_zamani := 0.0
var _pervane_hizi := PERVANE_ROLANTI_RAD_S


func _exit_tree() -> void:
	_burun_mat = null
	_burun_matlari_ayikla()


func kur(kademe_bas: int, yuzey_y: float = 0.0) -> void:
	_kademe = kademe_bas
	_son_yuzey_y = yuzey_y
	_paylasimli_kaynaklari_kur()
	_modeli_kur()
	_burun_dalgasini_kur()
	_kavitasyon_izini_kur()
	_su_yarma_izini_kur()
	yuzey_yuksekligi_ayarla(yuzey_y)
	kademe_ayarla(kademe_bas)


func kademe_ayarla(k: int) -> void:
	_kademe = k
	var tam := _kademe == 2
	if _iz != null and is_instance_valid(_iz):
		_iz.amount = 260 if tam else 85
	if _yarma_izi != null and is_instance_valid(_yarma_izi):
		_yarma_izi.amount = 180 if tam else 55
	if _burun_mat != null:
		_burun_mat.set_shader_parameter("gorunurluk", 0.94 if tam else 0.78)
	var golge := GeometryInstance3D.SHADOW_CASTING_SETTING_ON if tam else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for m in _govde_aglar:
		if is_instance_valid(m):
			m.cast_shadow = golge


func duraklatma_ayarla(duraklatildi: bool) -> void:
	_duraklatildi = duraklatildi
	var olcek := 0.0 if duraklatildi else 1.0
	if _iz != null and is_instance_valid(_iz):
		_iz.speed_scale = olcek
	if _yarma_izi != null and is_instance_valid(_yarma_izi):
		_yarma_izi.speed_scale = olcek


static func yuzey_yuksekligi_ayarla(y: float) -> void:
	_son_yuzey_y = y
	if _iz_malzeme != null:
		_iz_malzeme.set_shader_parameter("yuzey_y", y)
	if _yarma_malzeme != null:
		_yarma_malzeme.set_shader_parameter("yuzey_y", y)
	_burun_matlari_ayikla()
	for wr in _burun_matlar:
		var m: ShaderMaterial = wr.get_ref()
		if m != null:
			m.set_shader_parameter("yuzey_y", y)


static func ortam_guncelle(etkin_ortam: Dictionary) -> void:
	if etkin_ortam.has("beta_d"):
		var bd = etkin_ortam["beta_d"]
		if bd != null and bd.size() == 3:
			_son_beta_d = Vector3(float(bd[0]), float(bd[1]), float(bd[2]))
	_son_isik_olcegi = clampf(float(etkin_ortam.get("gunes_isinimi", 900.0)) / 900.0, 0.55, 1.35)
	var bs := Vector3(0.008, 0.10, 0.16)
	if etkin_ortam.has("b_sonsuz"):
		var b = etkin_ortam["b_sonsuz"]
		if b != null and b.size() == 3:
			bs = Vector3(float(b[0]), float(b[1]), float(b[2]))
	var su_renk := bs * _son_isik_olcegi
	if _iz_malzeme != null:
		_iz_malzeme.set_shader_parameter(
			"parcacik_rengi", Vector3(0.92, 0.98, 1.0) * _son_isik_olcegi + bs * 0.28
		)
		_iz_malzeme.set_shader_parameter("su_rengi", su_renk)
	if _yarma_malzeme != null:
		_yarma_malzeme.set_shader_parameter(
			"parcacik_rengi", Vector3(0.84, 0.95, 0.99) * _son_isik_olcegi + bs * 0.35
		)
		_yarma_malzeme.set_shader_parameter("su_rengi", su_renk)
	_burun_matlari_ayikla()
	for wr in _burun_matlar:
		var m: ShaderMaterial = wr.get_ref()
		if m != null:
			m.set_shader_parameter("beta_d", _son_beta_d)
			m.set_shader_parameter("isik_olcegi", _son_isik_olcegi)


static func _burun_matlari_ayikla() -> void:
	_burun_matlar = _burun_matlar.filter(func(wr): return wr.get_ref() != null)


static func birak() -> void:
	_mat_burun = null
	_mat_sonar_uc = null
	_mat_harp_serit = null
	_mat_govde = null
	_mat_bilezik = null
	_mat_kanat = null
	_mat_pirinc = null
	_burun_dalga_agi = null
	_iz_malzeme = null
	_iz_dortgen = null
	_iz_rampa = null
	_yarma_malzeme = null
	_yarma_dortgen = null
	_yarma_rampa = null
	_yarma_olcek_egri = null
	_burun_matlar.clear()


## Test ve tanılama için anlık ölçülen hız, yaş ve pervane dönüş hızını döndürür.
func durum_ozeti() -> Dictionary:
	return {
		"anlik_hiz": _anlik_hiz,
		"yas_s": _yas_s,
		"pervane_hizi": _pervane_hizi,
		"akis_zamani": _akis_zamani,
		"duraklatildi": _duraklatildi,
	}


func _process(delta: float) -> void:
	if _duraklatildi:
		return
	var dt := minf(delta, 0.05)
	if dt <= 0.0:
		return

	_yas_s += dt
	var simdi := global_position
	if not _konum_ilklendi:
		_onceki_konum = simdi
		_konum_ilklendi = true
		_anlik_hiz = 1.90
	else:
		_hareket_dt += dt
		var fark := simdi.distance_to(_onceki_konum)
		if fark > 1e-5:
			var ham_hiz := clampf(fark / maxf(_hareket_dt, 1e-4), 0.0, 6.0)
			_anlik_hiz = lerpf(_anlik_hiz, ham_hiz, 1.0 - exp(-_hareket_dt * 12.0))
			_onceki_konum = simdi
			_hareket_dt = 0.0
		elif _hareket_dt > 0.14:
			_anlik_hiz = lerpf(_anlik_hiz, 0.0, 1.0 - exp(-dt * 8.0))

	# Yeni torpido fiziği: ilk 0,30 s pnömatik çıkış süzülmesi (1,97 → 1,19 m/s),
	# 0,30..1,20 s arasında pervane motoru devreye girip ~1,87 m/s seyir hızına tırmanır.
	var motor_devre := smoothstep(0.28, 1.18, _yas_s)
	var hiz_orani := clampf(_anlik_hiz / SEYIR_HIZI_MS, 0.0, 1.35)
	var hedef_pervane := lerpf(
		PERVANE_ROLANTI_RAD_S,
		PERVANE_SEYIR_RAD_S,
		clampf(motor_devre * 0.72 + clampf(hiz_orani, 0.0, 1.0) * 0.28, 0.0, 1.0)
	)
	_pervane_hizi = lerpf(_pervane_hizi, hedef_pervane, 1.0 - exp(-dt * 9.5))

	if _pervane != null and is_instance_valid(_pervane):
		_pervane.rotate_z(dt * _pervane_hizi)

	_akis_zamani += dt * (0.42 + 1.52 * clampf(hiz_orani, 0.10, 1.35))
	if _burun_mat != null:
		_burun_mat.set_shader_parameter("akis_zamani", _akis_zamani)
		_burun_mat.set_shader_parameter("hiz_orani", hiz_orani)

	if _iz != null and is_instance_valid(_iz):
		# Tüpten çıkıştan itibaren kesintisiz kavitasyon tüneli; motor devreye girince tam yoğunluğa ulaşır.
		_iz.amount_ratio = clampf(0.68 + 0.32 * motor_devre * clampf(hiz_orani, 0.45, 1.15), 0.55, 1.0)
	if _yarma_izi != null and is_instance_valid(_yarma_izi):
		# Türbülanslı gümüş-beyaz su yarma tüneli doğrudan seyir hızıyla dolgunlaşır.
		_yarma_izi.amount_ratio = clampf(0.58 + 0.42 * clampf(hiz_orani, 0.25, 1.15), 0.45, 1.0)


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


func _burun_dalgasini_kur() -> void:
	_burun_dalga = MeshInstance3D.new()
	_burun_dalga.name = "BurunDalga"
	_burun_dalga.mesh = _burun_dalga_agi
	_burun_dalga.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_burun_mat = ShaderMaterial.new()
	_burun_mat.shader = BURUN_GOLGELENDIRICI
	_burun_mat.render_priority = 109
	_burun_mat.set_shader_parameter("akis_zamani", 0.0)
	_burun_mat.set_shader_parameter("hiz_orani", 1.0)
	_burun_mat.set_shader_parameter("beta_d", _son_beta_d)
	_burun_mat.set_shader_parameter("isik_olcegi", _son_isik_olcegi)
	_burun_mat.set_shader_parameter("yuzey_y", _son_yuzey_y)
	_burun_mat.set_shader_parameter("gorunurluk", 0.94 if _kademe == 2 else 0.78)
	_burun_dalga.material_override = _burun_mat
	_burun_matlari_ayikla()
	_burun_matlar.append(weakref(_burun_mat))
	add_child(_burun_dalga)


## Katman 1 — Pervane Uç Girdabı Sarmal Kavitasyon Çekirdeği (local_coords = false).
func _kavitasyon_izini_kur() -> void:
	_iz = GPUParticles3D.new()
	_iz.name = "Kavitasyonİzi"
	_iz.position = Vector3(0.0, 0.0, 0.214)
	_iz.local_coords = false
	_iz.amount = 260 if _kademe == 2 else 85
	_iz.lifetime = 3.8
	_iz.randomness = 0.22
	_iz.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_iz.visibility_aabb = AABB(Vector3(-25.0, -10.0, -25.0), Vector3(50.0, 20.0, 50.0))

	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
	pm.emission_ring_axis = Vector3(0.0, 0.0, 1.0)
	pm.emission_ring_radius = 0.036
	pm.emission_ring_inner_radius = 0.014
	pm.emission_ring_height = 0.020
	pm.direction = Vector3(0.0, 0.0, 1.0)
	pm.spread = 12.0
	pm.initial_velocity_min = 0.26
	pm.initial_velocity_max = 0.74
	pm.tangential_accel_min = 1.45
	pm.tangential_accel_max = 2.85
	pm.gravity = Vector3(0.0, 0.09, 0.0)
	pm.damping_min = 1.8
	pm.damping_max = 2.9
	pm.scale_min = 0.032
	pm.scale_max = 0.088
	pm.color_ramp = _iz_rampa
	_iz.process_material = pm
	_iz.draw_pass_1 = _iz_dortgen
	_iz.emitting = true
	add_child(_iz)


## Katman 2 — Genişleyen Köpüklü Sarmal Su Yarma Tüneli (local_coords = false).
func _su_yarma_izini_kur() -> void:
	_yarma_izi = GPUParticles3D.new()
	_yarma_izi.name = "SuYarmaIzi"
	_yarma_izi.position = Vector3(0.0, 0.0, 0.10)
	_yarma_izi.local_coords = false
	_yarma_izi.amount = 180 if _kademe == 2 else 55
	_yarma_izi.lifetime = 4.6
	_yarma_izi.randomness = 0.30
	_yarma_izi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_yarma_izi.visibility_aabb = AABB(Vector3(-25.0, -10.0, -25.0), Vector3(50.0, 20.0, 50.0))

	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
	pm.emission_ring_axis = Vector3(0.0, 0.0, 1.0)
	pm.emission_ring_radius = 0.070
	pm.emission_ring_inner_radius = 0.032
	pm.emission_ring_height = 0.18
	pm.direction = Vector3(0.0, 0.0, 1.0)
	pm.spread = 36.0
	pm.initial_velocity_min = 0.16
	pm.initial_velocity_max = 0.50
	pm.radial_accel_min = 0.14
	pm.radial_accel_max = 0.34
	pm.tangential_accel_min = 0.45
	pm.tangential_accel_max = 1.10
	pm.gravity = Vector3(0.0, 0.15, 0.0)
	pm.damping_min = 2.5
	pm.damping_max = 4.0
	pm.scale_min = 0.078
	pm.scale_max = 0.185
	pm.scale_curve = _yarma_olcek_egri
	pm.color_ramp = _yarma_rampa
	_yarma_izi.process_material = pm
	_yarma_izi.draw_pass_1 = _yarma_dortgen
	_yarma_izi.emitting = true
	add_child(_yarma_izi)


## Burundan kuyruk eteğine kadar konik açılan hidrodinamik basınç / su-köpük örtüsü ağı.
static func _burun_kilif_agi_uret() -> ArrayMesh:
	const CEVRE := 24
	const EKSEN := 16
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	# Profil noktaları: z (−Z burun ucundan +Z kuyruk eteğine) ve yarıçap r.
	var z_list := PackedFloat32Array()
	var r_list := PackedFloat32Array()
	z_list.resize(EKSEN + 1)
	r_list.resize(EKSEN + 1)
	for j in EKSEN + 1:
		var u := float(j) / float(EKSEN)
		var z := lerpf(-0.232, 0.235, u)
		# Burun ucunda belirgin kavitasyon başlığı, omuzdan sonra geriye doğru konik açılan köpük eteği.
		var r := 0.008 + 0.068 * pow(minf(u / 0.30, 1.0), 0.52) + maxf(u - 0.30, 0.0) * 0.135
		z_list[j] = z
		r_list[j] = r

	for j in EKSEN:
		var u0 := float(j) / float(EKSEN)
		var u1 := float(j + 1) / float(EKSEN)
		var z0 := z_list[j]
		var z1 := z_list[j + 1]
		var r0 := r_list[j]
		var r1 := r_list[j + 1]
		var dr := r1 - r0
		var dz := z1 - z0
		for i in CEVRE:
			var s0 := float(i) / float(CEVRE)
			var s1 := float(i + 1) / float(CEVRE)
			var a0 := s0 * TAU
			var a1 := s1 * TAU
			var c0 := cos(a0)
			var sn0 := sin(a0)
			var c1 := cos(a1)
			var sn1 := sin(a1)

			var p00 := Vector3(c0 * r0, sn0 * r0, z0)
			var p10 := Vector3(c1 * r0, sn1 * r0, z0)
			var p01 := Vector3(c0 * r1, sn0 * r1, z1)
			var p11 := Vector3(c1 * r1, sn1 * r1, z1)

			var n0 := Vector3(c0 * dz, sn0 * dz, -dr).normalized()
			var n1 := Vector3(c1 * dz, sn1 * dz, -dr).normalized()

			st.set_normal(n0)
			st.set_uv(Vector2(s0, u0))
			st.add_vertex(p00)
			st.set_normal(n1)
			st.set_uv(Vector2(s1, u0))
			st.add_vertex(p10)
			st.set_normal(n1)
			st.set_uv(Vector2(s1, u1))
			st.add_vertex(p11)

			st.set_normal(n0)
			st.set_uv(Vector2(s0, u0))
			st.add_vertex(p00)
			st.set_normal(n1)
			st.set_uv(Vector2(s1, u1))
			st.add_vertex(p11)
			st.set_normal(n0)
			st.set_uv(Vector2(s0, u1))
			st.add_vertex(p01)

	return st.commit()


static func _paylasimli_kaynaklari_kur() -> void:
	if _mat_govde != null:
		return

	_mat_burun = StandardMaterial3D.new()
	_mat_burun.albedo_color = Color(0.16, 0.19, 0.22)
	_mat_burun.metallic = 0.72
	_mat_burun.roughness = 0.28

	_mat_sonar_uc = StandardMaterial3D.new()
	_mat_sonar_uc.albedo_color = Color(0.08, 0.11, 0.14)
	_mat_sonar_uc.metallic = 0.50
	_mat_sonar_uc.roughness = 0.18

	_mat_harp_serit = StandardMaterial3D.new()
	_mat_harp_serit.albedo_color = Color(0.88, 0.24, 0.08)
	_mat_harp_serit.metallic = 0.20
	_mat_harp_serit.roughness = 0.42

	_mat_govde = StandardMaterial3D.new()
	_mat_govde.albedo_color = Color(0.22, 0.26, 0.30)
	_mat_govde.metallic = 0.68
	_mat_govde.roughness = 0.32

	_mat_bilezik = StandardMaterial3D.new()
	_mat_bilezik.albedo_color = Color(0.12, 0.14, 0.17)
	_mat_bilezik.metallic = 0.78
	_mat_bilezik.roughness = 0.36

	_mat_kanat = StandardMaterial3D.new()
	_mat_kanat.albedo_color = Color(0.17, 0.20, 0.24)
	_mat_kanat.metallic = 0.62
	_mat_kanat.roughness = 0.40

	_mat_pirinc = StandardMaterial3D.new()
	_mat_pirinc.albedo_color = Color(0.80, 0.64, 0.28)
	_mat_pirinc.metallic = 0.85
	_mat_pirinc.roughness = 0.26

	_burun_dalga_agi = _burun_kilif_agi_uret()

	# Katman 1 malzemesi: parlak gümüş-beyaz sarmal pervane kavitasyon kabarcıkları.
	_iz_malzeme = ShaderMaterial.new()
	_iz_malzeme.shader = PARCACIK_GOLGELENDIRICI
	_iz_malzeme.render_priority = 108
	_iz_malzeme.set_shader_parameter("parcacik_rengi", Vector3(0.92, 0.98, 1.0))
	_iz_malzeme.set_shader_parameter("su_rengi", Vector3(0.015, 0.12, 0.19))
	_iz_malzeme.set_shader_parameter("gorunurluk", 0.72)
	_iz_malzeme.set_shader_parameter("yuzey_y", _son_yuzey_y)
	_iz_malzeme.set_shader_parameter("menzil", 55.0)
	_iz_malzeme.set_shader_parameter("yakin_menzil", 4.0)
	_iz_malzeme.set_shader_parameter("uzaklik_sonum", 0.032)
	_iz_malzeme.set_shader_parameter("su_karisimi", 0.16)
	_iz_malzeme.set_shader_parameter("yumusaklik", 2.4)

	_iz_dortgen = QuadMesh.new()
	_iz_dortgen.size = Vector2(1.0, 1.0)
	_iz_dortgen.material = _iz_malzeme

	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0.0, 0.12, 0.58, 1.0])
	g.colors = PackedColorArray([
		Color(0.98, 1.0, 1.0, 0.96),
		Color(0.92, 0.98, 1.0, 0.88),
		Color(0.72, 0.91, 0.97, 0.50),
		Color(0.50, 0.80, 0.88, 0.0),
	])
	_iz_rampa = GradientTexture1D.new()
	_iz_rampa.gradient = g

	# Katman 2 malzemesi: kesintisiz genişleyen gümüş-beyaz havalandırılmış su yarma tüneli.
	_yarma_malzeme = ShaderMaterial.new()
	_yarma_malzeme.shader = PARCACIK_GOLGELENDIRICI
	_yarma_malzeme.render_priority = 107
	_yarma_malzeme.set_shader_parameter("parcacik_rengi", Vector3(0.84, 0.95, 0.99))
	_yarma_malzeme.set_shader_parameter("su_rengi", Vector3(0.015, 0.12, 0.19))
	_yarma_malzeme.set_shader_parameter("gorunurluk", 0.64)
	_yarma_malzeme.set_shader_parameter("yuzey_y", _son_yuzey_y)
	_yarma_malzeme.set_shader_parameter("menzil", 55.0)
	_yarma_malzeme.set_shader_parameter("yakin_menzil", 4.0)
	_yarma_malzeme.set_shader_parameter("uzaklik_sonum", 0.034)
	_yarma_malzeme.set_shader_parameter("su_karisimi", 0.24)
	_yarma_malzeme.set_shader_parameter("yumusaklik", 1.85)

	_yarma_dortgen = QuadMesh.new()
	_yarma_dortgen.size = Vector2(1.0, 1.0)
	_yarma_dortgen.material = _yarma_malzeme

	var yg := Gradient.new()
	yg.offsets = PackedFloat32Array([0.0, 0.07, 0.55, 1.0])
	yg.colors = PackedColorArray([
		Color(0.94, 0.98, 1.0, 0.56),
		Color(0.90, 0.97, 1.0, 0.86),
		Color(0.68, 0.90, 0.95, 0.48),
		Color(0.46, 0.76, 0.84, 0.0),
	])
	_yarma_rampa = GradientTexture1D.new()
	_yarma_rampa.gradient = yg

	var egri := Curve.new()
	egri.min_value = 0.0
	egri.max_value = 2.0
	egri.add_point(Vector2(0.0, 0.65))
	egri.add_point(Vector2(0.35, 1.15))
	egri.add_point(Vector2(1.0, 1.90))
	_yarma_olcek_egri = CurveTexture.new()
	_yarma_olcek_egri.curve = egri
