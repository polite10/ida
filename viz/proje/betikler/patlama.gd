class_name PatlamaYoneticisi
extends Node3D
## 5 Aşamalı Hidrostatik Su Altı Delme, Balon Darbelemesi ve Ağır Parçalanma Yöneticisi (yalnız çizim).
##
## A2 `isabet` sinyali geldiğinde `baslat(konum, normal, bagil_hiz, hedef_donusum)` çağrılır;
## hedefin bir anda yok olup fırlaması yerine hidrostatik su direncine karşı 5 gerçekçi aşama yürütür:
##   Aşama 1 (0,00 → 0,24 s): Hedefin bire bir son pozunda birbirine kenetlenmiş 15 (sade: 12) ağır
##      blok bütün biçimde doğar; ön yüzde sıkı ve lokal mavi-beyaz kavitasyon darbesi, giriş su püskürmesi,
##      çatlaklardan basınçlı gaz/buhar jetleri ve hızla sönen (0,22 s) kırılmalı su altı basınç titreşimi.
##      Kenetlenmiş kütle darbe yönünde hafifçe geriye itilip titrerken çatlaklar aralanır.
##   Aşama 2 (0,18 → 0,85 s): Merkezden asimetrik yükselip açılan 6 (sade: 4) örtüşen organik su altı
##      kavitasyon köpüğü ve koyu enkaz/tortu lobu hidrostatik basınca karşı şişer ve ağır parçaları
##      0,18–0,58 s arasında kademeli itişle ayırır. Parçalar karesel su direncine karşı ağır çekimde
##      (tepe 1,1–2,3 m/s → 0,6 s içinde < 0,55 m/s) açılır ve arkalarında yoğun mikro-kabarcık + tortu izi bırakır.
##   Aşama 3 (0,85 → 2,30 s): Hidrostatik basınçla türbülanslı köpük lobları ~0,95 s'de büzülüp geri sekerken
##      yüzeye doğru ağırbaşlıca yükselen yoğun gümüş-beyaz mikro-kabarcık perdesine (+0,45..0,85 m/s) dağılır.
##   Aşama 4 (1,00 → 5,50 s): Yatay hızı su direnciyle sönen parçalar kütlelerine göre farklı terminal
##      batış hızlarında (0,85–1,80 m/s) ağır takla atarak batar ve ince kaçak kabarcık iplikçikleri bırakır.
##   Aşama 5 (2,50 → 16,0 s): Parçalar tabana tek tek çarpıp sekmeden otururken yavaşça yayılıp
##      sürüklenen ince dip tortu bulutları kaldırır, ömür sonunda yumuşakça söner.
##
## Ayrıca torpido tüpten çıktığında `firlatma_efekti(konum, ileri_yon)` ile pnömatik fırlatma titreşimi,
## suyu yaran ileri kabarcık perdesi ve tüpten yukarı süzülen egzoz kabarcıkları üretir.
##
## Fizik çekirdeğine dokunmaz; `a2.calisma_durumu() == 2` (duraklatıldı) anında tüm 5 aşama,
## parçacıklar ve gölgelendirici zamanı tamamen donar.

const PARLAMA_SURESI := 0.15
const ISIK_SURESI := 0.19
const SOK_SURESI := 0.22
const BALON_TOPLAM_SURE := 2.70
const TOPLAM_OMUR := 16.0
const SONME_SURESI := 2.4
const TORTU_SURESI := 3.2
const FIRLATMA_HALKA_SURESI := 0.32
const FIRLATMA_OMUR := 3.1
const AZAMI_AKTIF := 8
const AZAMI_TORTU := 28
const AZAMI_FIRLATMA := 8

const PARLAMA_GOLGELENDIRICI := preload("res://golgelendiriciler/patlama_alev.gdshader")
const SOK_GOLGELENDIRICI := preload("res://golgelendiriciler/patlama_sok.gdshader")
const BULUT_GOLGELENDIRICI := preload("res://golgelendiriciler/patlama_bulut.gdshader")
const PARCACIK_GOLGELENDIRICI := preload("res://golgelendiriciler/parcacik.gdshader")

var a2: IdaA2Istemci
var _kademe := 1
var _beta_d := Vector3(0.42, 0.085, 0.07)
var _isik_olcegi := 1.0
var _su_rengi := Vector3(0.015, 0.12, 0.19)
var _yuzey_y := 0.0
var _taban_y := -6.0
var _harici_duraklatildi := false
var _aktif: Array[Dictionary] = []
var _tortular: Array[Dictionary] = []
var _firlatmalar: Array[Dictionary] = []
var _sayac := 0
var _rng := RandomNumberGenerator.new()

# Paylaşımlı prosedürel ağlar ve malzemeler (her patlamada yeniden üretilmez).
var _kure_tam: SphereMesh
var _kure_sade: SphereMesh
var _kirik_sablonlar: Array[ArrayMesh] = []
var _parca_malzemeler_kabuk: Array[StandardMaterial3D] = []
var _parca_malzemeler_ic: Array[StandardMaterial3D] = []
var _kabarcik_dortgen: QuadMesh
var _kabarcik_malzeme: ShaderMaterial
var _tortu_iz_dortgen: QuadMesh
var _tortu_iz_malzeme: ShaderMaterial
var _kabarcik_renk_rampa: GradientTexture1D
var _iz_renk_rampa: GradientTexture1D
var _tortu_iz_renk_rampa: GradientTexture1D
var _catlak_gaz_rampa: GradientTexture1D
var _firlatma_renk_rampa: GradientTexture1D
var _egzoz_renk_rampa: GradientTexture1D


func kur(kademe_bas: int, ortam_ver: Dictionary, a2_ref: IdaA2Istemci = null) -> void:
	_kademe = kademe_bas
	if a2_ref != null:
		a2 = a2_ref
	_rng.seed = 0x1DA07B31
	_paylasimli_kaynaklari_kur()
	ortam_guncelle(ortam_ver)


func duraklatma_ayarla(duraklatildi: bool) -> void:
	_harici_duraklatildi = duraklatildi


func ortam_guncelle(etkin_ortam: Dictionary) -> void:
	if etkin_ortam.has("beta_d"):
		var bd = etkin_ortam["beta_d"]
		if bd != null and bd.size() == 3:
			_beta_d = Vector3(float(bd[0]), float(bd[1]), float(bd[2]))
	_isik_olcegi = clampf(float(etkin_ortam.get("gunes_isinimi", 900.0)) / 900.0, 0.55, 1.35)
	var bs := Vector3(0.012, 0.11, 0.18)
	if etkin_ortam.has("b_sonsuz"):
		var b = etkin_ortam["b_sonsuz"]
		if b != null and b.size() == 3:
			bs = Vector3(float(b[0]), float(b[1]), float(b[2]))
	_su_rengi = bs * _isik_olcegi
	if _kabarcik_malzeme != null:
		_kabarcik_malzeme.set_shader_parameter(
			"parcacik_rengi", Vector3(0.84, 0.94, 0.98) * _isik_olcegi + bs * 0.35
		)
		_kabarcik_malzeme.set_shader_parameter("su_rengi", _su_rengi)
	if _tortu_iz_malzeme != null:
		_tortu_iz_malzeme.set_shader_parameter(
			"parcacik_rengi", Vector3(0.26, 0.34, 0.36) * _isik_olcegi + bs * 0.45
		)
		_tortu_iz_malzeme.set_shader_parameter("su_rengi", _su_rengi)
	for kayit in _aktif:
		var pm: ShaderMaterial = kayit.get("parlama_mat")
		if pm != null:
			pm.set_shader_parameter("beta_d", _beta_d)
		var sm: ShaderMaterial = kayit.get("sok_mat")
		if sm != null:
			sm.set_shader_parameter("beta_d", _beta_d)
		for b_kayit in kayit.get("balonlar", []):
			var bm: ShaderMaterial = b_kayit["mat"]
			bm.set_shader_parameter("beta_d", _beta_d)
			bm.set_shader_parameter("isik_olcegi", _isik_olcegi)
	for t_kayit in _tortular:
		var tm: ShaderMaterial = t_kayit.get("mat")
		if tm != null:
			tm.set_shader_parameter("beta_d", _beta_d)
			tm.set_shader_parameter("isik_olcegi", _isik_olcegi)
	for f_kayit in _firlatmalar:
		var fm: ShaderMaterial = f_kayit.get("halka_mat")
		if fm != null:
			fm.set_shader_parameter("beta_d", _beta_d)


func yuzey_yuksekligi_ayarla(y: float) -> void:
	_yuzey_y = y
	if _kabarcik_malzeme != null:
		_kabarcik_malzeme.set_shader_parameter("yuzey_y", _yuzey_y)
	if _tortu_iz_malzeme != null:
		_tortu_iz_malzeme.set_shader_parameter("yuzey_y", _yuzey_y)
	for kayit in _aktif:
		var sm: ShaderMaterial = kayit.get("sok_mat")
		if sm != null:
			sm.set_shader_parameter("yuzey_y", _yuzey_y)
		for b_kayit in kayit.get("balonlar", []):
			var bm: ShaderMaterial = b_kayit["mat"]
			bm.set_shader_parameter("yuzey_y", _yuzey_y)
	for t_kayit in _tortular:
		var tm: ShaderMaterial = t_kayit.get("mat")
		if tm != null:
			tm.set_shader_parameter("yuzey_y", _yuzey_y)
	for f_kayit in _firlatmalar:
		var fm: ShaderMaterial = f_kayit.get("halka_mat")
		if fm != null:
			fm.set_shader_parameter("yuzey_y", _yuzey_y)


## Deniz tabanı derinliğini metre cinsinden pozitif derinlik olarak ayarlar (örn. 6,0 m → y = -6,0).
func taban_derinligi_ayarla(derinlik: float) -> void:
	if derinlik > 0.2:
		_taban_y = -derinlik


func kademe_ayarla(k: int) -> void:
	_kademe = k
	var tam := _kademe == 2
	for kayit in _aktif:
		var isik: OmniLight3D = kayit.get("isik")
		if isik != null and is_instance_valid(isik) and not tam:
			isik.visible = false
		var pm: ShaderMaterial = kayit.get("parlama_mat")
		if pm != null:
			pm.set_shader_parameter("hdr_gucu", 1.45 if tam else 1.05)
		var sm: ShaderMaterial = kayit.get("sok_mat")
		if sm != null:
			sm.set_shader_parameter("hdr_gucu", 0.95 if tam else 0.70)
		for p_kayit in kayit.get("parcalar", []):
			var m: MeshInstance3D = p_kayit["dugum"]
			if is_instance_valid(m):
				m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if tam else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _exit_tree() -> void:
	sifirla()


func sifirla() -> void:
	for kayit in _aktif:
		var kok: Node3D = kayit.get("kok")
		if kok != null and is_instance_valid(kok):
			kok.queue_free()
	_aktif.clear()
	for t_kayit in _tortular:
		var tkok: Node3D = t_kayit.get("dugum")
		if tkok != null and is_instance_valid(tkok):
			tkok.queue_free()
	_tortular.clear()
	for f_kayit in _firlatmalar:
		var fkok: Node3D = f_kayit.get("kok")
		if fkok != null and is_instance_valid(fkok):
			fkok.queue_free()
	_firlatmalar.clear()


## 5 aşamalı su altı delme ve hidrostatik parçalanmayı başlatır.
## `hedef_donusum` verilirse (Transform3D) parçalar t=0'da hedefin bire bir konum ve yöneliminde
## kenetlenmiş bütün olarak doğar.
func baslat(konum: Vector3, normal: Vector3, bagil_hiz: Vector3, hedef_donusum: Variant = null) -> void:
	_paylasimli_kaynaklari_kur()
	while _aktif.size() >= AZAMI_AKTIF:
		var eski: Dictionary = _aktif.pop_front()
		var eski_kok: Node3D = eski.get("kok")
		if eski_kok != null and is_instance_valid(eski_kok):
			eski_kok.queue_free()

	_sayac += 1
	var tam := _kademe == 2

	var merkez_pos := konum
	var hedef_basis := Basis.IDENTITY
	if hedef_donusum is Transform3D:
		var td: Transform3D = hedef_donusum
		merkez_pos = td.origin
		hedef_basis = td.basis.orthonormalized()

	var kok := Node3D.new()
	kok.name = "Patlama[%d]" % _sayac
	kok.position = merkez_pos
	add_child(kok)

	var darbe_yon := Vector3(0.0, 0.0, -1.0)
	if bagil_hiz.length_squared() > 1e-4:
		darbe_yon = bagil_hiz.normalized()
	elif normal.length_squared() > 1e-4:
		darbe_yon = -normal.normalized()

	# Torpidonun girdiği ön yüz (kok yerelinde): konum hedefin dış kabuğundaysa doğrudan kullan.
	var darbe_yerel := konum - merkez_pos
	if darbe_yerel.length_squared() < 1e-4:
		darbe_yerel = -darbe_yon * 0.34
	elif darbe_yerel.length() > 0.56:
		darbe_yerel = darbe_yerel.normalized() * 0.44

	var kure_ag: SphereMesh = _kure_tam if tam else _kure_sade

	# ---- AŞAMA 1 ÖĞELERİ: Sıkı Lokal Delme Parlaması, Basınç Titreşimi, Çatlak Gaz Jetleri ----
	var parlama := MeshInstance3D.new()
	parlama.name = "KavitasyonParlama"
	parlama.mesh = kure_ag
	parlama.position = darbe_yerel
	parlama.scale = Vector3.ONE * 0.06
	parlama.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var parlama_mat := ShaderMaterial.new()
	parlama_mat.shader = PARLAMA_GOLGELENDIRICI
	parlama_mat.render_priority = 106
	parlama_mat.set_shader_parameter("ilerleme", 0.0)
	parlama_mat.set_shader_parameter("beta_d", _beta_d)
	parlama_mat.set_shader_parameter("hdr_gucu", 1.45 if tam else 1.05)
	parlama_mat.set_shader_parameter("tohum", float(_sayac) * 2.71)
	parlama.material_override = parlama_mat
	kok.add_child(parlama)

	var isik: OmniLight3D = null
	if tam:
		isik = OmniLight3D.new()
		isik.name = "KavitasyonIşığı"
		isik.position = darbe_yerel * 0.55
		isik.light_color = Color(0.80, 0.95, 1.0)
		isik.light_energy = 6.5
		isik.omni_range = 8.5
		isik.omni_attenuation = 1.55
		isik.shadow_enabled = false
		kok.add_child(isik)

	# Yumuşak, 3B türbülansla parçalanmış su altı basınç titreşimi (0,22 s, maks alfa <= 0,14).
	var sok := MeshInstance3D.new()
	sok.name = "BasınçTitreşimi"
	sok.mesh = kure_ag
	sok.position = darbe_yerel * 0.35
	sok.scale = Vector3.ONE * 0.16
	sok.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var sok_mat := ShaderMaterial.new()
	sok_mat.shader = SOK_GOLGELENDIRICI
	sok_mat.render_priority = 105
	sok_mat.set_shader_parameter("ilerleme", 0.0)
	sok_mat.set_shader_parameter("beta_d", _beta_d)
	sok_mat.set_shader_parameter("hdr_gucu", 0.95 if tam else 0.70)
	sok_mat.set_shader_parameter("yuzey_y", _yuzey_y)
	sok_mat.set_shader_parameter("tohum", float(_sayac) * 3.17)
	sok.material_override = sok_mat
	kok.add_child(sok)

	# Çatlak aralıklarından fışkıran basınçlı beyaz-siyan gaz/buhar jetleri (Aşama 1).
	var catlak_jet := GPUParticles3D.new()
	catlak_jet.name = "ÇatlakGazJetleri"
	catlak_jet.amount = 90 if tam else 36
	catlak_jet.lifetime = 0.90
	catlak_jet.one_shot = true
	catlak_jet.explosiveness = 0.50
	catlak_jet.randomness = 0.42
	catlak_jet.local_coords = false
	catlak_jet.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	catlak_jet.visibility_aabb = AABB(Vector3(-6.0, -4.0, -6.0), Vector3(12.0, 10.0, 12.0))
	var cjm := ParticleProcessMaterial.new()
	cjm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	cjm.emission_box_extents = Vector3(0.22, 0.22, 0.44)
	cjm.direction = Vector3(0.0, 1.0, 0.0)
	cjm.spread = 180.0
	cjm.initial_velocity_min = 0.9
	cjm.initial_velocity_max = 2.4
	cjm.radial_accel_min = 0.35
	cjm.radial_accel_max = 0.85
	cjm.gravity = Vector3(0.0, 0.48, 0.0)
	cjm.damping_min = 4.2
	cjm.damping_max = 6.4
	cjm.scale_min = 0.016
	cjm.scale_max = 0.058
	cjm.color_ramp = _catlak_gaz_rampa
	catlak_jet.process_material = cjm
	catlak_jet.draw_pass_1 = _kabarcik_dortgen
	catlak_jet.emitting = true
	kok.add_child(catlak_jet)

	# Torpidonun girdiği ön yüzde suyu yaran ince giriş püskürmesi (Aşama 1).
	var giris_jet := GPUParticles3D.new()
	giris_jet.name = "GirişPüskürmesi"
	giris_jet.position = darbe_yerel
	giris_jet.amount = 54 if tam else 22
	giris_jet.lifetime = 1.05
	giris_jet.one_shot = true
	giris_jet.explosiveness = 0.78
	giris_jet.randomness = 0.35
	giris_jet.local_coords = false
	giris_jet.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	giris_jet.visibility_aabb = AABB(Vector3(-5.0, -4.0, -5.0), Vector3(10.0, 10.0, 10.0))
	var gjm := ParticleProcessMaterial.new()
	gjm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	gjm.emission_sphere_radius = 0.07
	gjm.direction = (-darbe_yon).normalized()
	gjm.spread = 46.0
	gjm.initial_velocity_min = 1.1
	gjm.initial_velocity_max = 2.8
	gjm.gravity = Vector3(0.0, 0.42, 0.0)
	gjm.damping_min = 4.6
	gjm.damping_max = 6.8
	gjm.scale_min = 0.014
	gjm.scale_max = 0.048
	gjm.color_ramp = _catlak_gaz_rampa
	giris_jet.process_material = gjm
	giris_jet.draw_pass_1 = _kabarcik_dortgen
	giris_jet.emitting = true
	kok.add_child(giris_jet)

	# ---- AŞAMA 2 & 3 ÖĞELERİ: Asimetrik Örtüşen Kavitasyon Köpüğü ve Koyu Enkaz/Tortu Lobları ----
	# Tek düzgün yuvarlak küre yerine merkezden asimetrik yükselip açılan 6 (sade: 4) organik bulut lobu.
	var balonlar: Array[Dictionary] = []
	var yan_eksen := darbe_yon.cross(Vector3.UP)
	if yan_eksen.length_squared() < 1e-4:
		yan_eksen = Vector3.RIGHT
	else:
		yan_eksen = yan_eksen.normalized()

	var lob_tanimlari: Array[Dictionary] = [
		{
			"ad": "KöpükLob_0",
			"koyu": false,
			"gecikme": 0.13,
			"tepe_r": 0.96,
			"cokme_r": 0.70,
			"ikinci_r": 1.04,
			"eksen_oran": Vector3(1.18, 0.90, 0.96),
			"ofset": darbe_yon * 0.10 + Vector3(0.0, 0.14, 0.0) + yan_eksen * 0.10,
			"surukleme": darbe_yon * 0.24 + yan_eksen * 0.18,
			"yukselis_carpan": 1.18,
			"ic_renk": Vector3(0.28, 0.44, 0.50),
			"dis_renk": Vector3(0.84, 0.95, 0.99),
			"yogunluk": 0.76,
			"kabuk": 0.85,
		},
		{
			"ad": "EnkazBulut_1",
			"koyu": true,
			"gecikme": 0.16,
			"tepe_r": 0.88,
			"cokme_r": 0.66,
			"ikinci_r": 0.94,
			"eksen_oran": Vector3(1.14, 0.84, 1.16),
			"ofset": darbe_yon * 0.20 + Vector3(0.0, -0.06, 0.0) - yan_eksen * 0.14,
			"surukleme": darbe_yon * 0.34 - yan_eksen * 0.16,
			"yukselis_carpan": 0.62,
			"ic_renk": Vector3(0.09, 0.16, 0.19),
			"dis_renk": Vector3(0.34, 0.50, 0.56),
			"yogunluk": 0.74,
			"kabuk": 0.12,
		},
		{
			"ad": "KöpükLob_2",
			"koyu": false,
			"gecikme": 0.15,
			"tepe_r": 0.84,
			"cokme_r": 0.62,
			"ikinci_r": 0.96,
			"eksen_oran": Vector3(0.92, 1.16, 1.06),
			"ofset": yan_eksen * 0.34 + Vector3(0.0, 0.12, 0.0) - darbe_yon * 0.08,
			"surukleme": yan_eksen * 0.40 - darbe_yon * 0.12,
			"yukselis_carpan": 1.32,
			"ic_renk": Vector3(0.32, 0.48, 0.54),
			"dis_renk": Vector3(0.86, 0.96, 1.00),
			"yogunluk": 0.68,
			"kabuk": 0.78,
		},
		{
			"ad": "KöpükLob_3",
			"koyu": false,
			"gecikme": 0.19,
			"tepe_r": 0.80,
			"cokme_r": 0.58,
			"ikinci_r": 0.92,
			"eksen_oran": Vector3(1.18, 0.88, 0.90),
			"ofset": -yan_eksen * 0.36 + Vector3(0.0, 0.06, 0.0) + darbe_yon * 0.12,
			"surukleme": -yan_eksen * 0.38 + darbe_yon * 0.16,
			"yukselis_carpan": 1.05,
			"ic_renk": Vector3(0.24, 0.40, 0.46),
			"dis_renk": Vector3(0.80, 0.93, 0.98),
			"yogunluk": 0.66,
			"kabuk": 0.72,
		},
	]
	if tam:
		lob_tanimlari.append({
			"ad": "EnkazBulut_4",
			"koyu": true,
			"gecikme": 0.22,
			"tepe_r": 0.78,
			"cokme_r": 0.58,
			"ikinci_r": 0.88,
			"eksen_oran": Vector3(0.96, 0.82, 1.24),
			"ofset": darbe_yon * 0.40 + Vector3(0.0, -0.08, 0.0) + yan_eksen * 0.12,
			"surukleme": darbe_yon * 0.44 + yan_eksen * 0.14,
			"yukselis_carpan": 0.54,
			"ic_renk": Vector3(0.11, 0.19, 0.22),
			"dis_renk": Vector3(0.38, 0.56, 0.62),
			"yogunluk": 0.64,
			"kabuk": 0.18,
		})
		lob_tanimlari.append({
			"ad": "KöpükLob_5",
			"koyu": false,
			"gecikme": 0.20,
			"tepe_r": 0.76,
			"cokme_r": 0.56,
			"ikinci_r": 0.98,
			"eksen_oran": Vector3(1.04, 1.24, 0.94),
			"ofset": Vector3(0.0, 0.32, 0.0) - yan_eksen * 0.12 - darbe_yon * 0.14,
			"surukleme": -yan_eksen * 0.16 - darbe_yon * 0.14,
			"yukselis_carpan": 1.52,
			"ic_renk": Vector3(0.36, 0.54, 0.60),
			"dis_renk": Vector3(0.88, 0.97, 1.00),
			"yogunluk": 0.62,
			"kabuk": 0.88,
		})

	for bi in lob_tanimlari.size():
		var lt: Dictionary = lob_tanimlari[bi]
		var b_dugum := MeshInstance3D.new()
		b_dugum.name = str(lt["ad"])
		b_dugum.mesh = kure_ag
		b_dugum.visible = false
		b_dugum.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

		var b_ofset: Vector3 = (lt["ofset"] as Vector3) + Vector3(
			_rng.randf_range(-0.07, 0.07),
			_rng.randf_range(-0.05, 0.06),
			_rng.randf_range(-0.07, 0.07)
		)
		var temel_rot := Basis.from_euler(Vector3(
			_rng.randf_range(0.0, TAU),
			_rng.randf_range(0.0, TAU),
			_rng.randf_range(0.0, TAU)
		))
		b_dugum.position = b_ofset
		b_dugum.basis = temel_rot

		var b_mat := ShaderMaterial.new()
		b_mat.shader = BULUT_GOLGELENDIRICI
		b_mat.render_priority = 104
		b_mat.set_shader_parameter("ilerleme", 0.0)
		b_mat.set_shader_parameter("darbe_zamani", 0.0)
		b_mat.set_shader_parameter("beta_d", _beta_d)
		b_mat.set_shader_parameter("tohum", float(_sayac) * 4.13 + float(bi) * 2.79)
		b_mat.set_shader_parameter("ic_renk", lt["ic_renk"])
		b_mat.set_shader_parameter("dis_renk", lt["dis_renk"])
		b_mat.set_shader_parameter("yogunluk", float(lt["yogunluk"]))
		b_mat.set_shader_parameter("kabuk_parlaklik", float(lt["kabuk"]))
		b_mat.set_shader_parameter("isik_olcegi", _isik_olcegi)
		b_mat.set_shader_parameter("yuzey_y", _yuzey_y)
		b_dugum.material_override = b_mat
		kok.add_child(b_dugum)

		balonlar.append({
			"dugum": b_dugum,
			"mat": b_mat,
			"gecikme": float(lt["gecikme"]),
			"tepe_r": float(lt["tepe_r"]),
			"cokme_r": float(lt["cokme_r"]),
			"ikinci_r": float(lt["ikinci_r"]),
			"eksen_oran": lt["eksen_oran"],
			"yukselis_carpan": float(lt["yukselis_carpan"]),
			"temel_rot": temel_rot,
			"donme_aci": 0.0,
			"donme_hiz": _rng.randf_range(0.18, 0.42) * (-1.0 if bi % 2 == 1 else 1.0),
			"bas_pos": b_ofset,
			"surukleme": (lt["surukleme"] as Vector3) + Vector3(
				_rng.randf_range(-0.08, 0.08), 0.0, _rng.randf_range(-0.08, 0.08)
			),
		})

	# Aşama 2 başlangıç kabarcık kütlesi (t = 0,14 s'de tetiklenir).
	var ilk_kabarcik := GPUParticles3D.new()
	ilk_kabarcik.name = "İlkKabarcıklar"
	ilk_kabarcik.amount = 80 if tam else 28
	ilk_kabarcik.lifetime = 3.2
	ilk_kabarcik.one_shot = true
	ilk_kabarcik.explosiveness = 0.65
	ilk_kabarcik.randomness = 0.45
	ilk_kabarcik.local_coords = false
	ilk_kabarcik.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ilk_kabarcik.visibility_aabb = AABB(Vector3(-8.0, -4.0, -8.0), Vector3(16.0, 14.0, 16.0))
	var ikm := ParticleProcessMaterial.new()
	ikm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	ikm.emission_sphere_radius = 0.42
	ikm.direction = Vector3(0.0, 1.0, 0.0)
	ikm.spread = 150.0
	ikm.initial_velocity_min = 0.45
	ikm.initial_velocity_max = 1.45
	ikm.gravity = Vector3(0.0, 0.46, 0.0)
	ikm.damping_min = 1.8
	ikm.damping_max = 3.2
	ikm.scale_min = 0.016
	ikm.scale_max = 0.056
	ikm.color_ramp = _kabarcik_renk_rampa
	ilk_kabarcik.process_material = ikm
	ilk_kabarcik.draw_pass_1 = _kabarcik_dortgen
	ilk_kabarcik.emitting = false
	kok.add_child(ilk_kabarcik)

	# Aşama 3 yükselen gümüş-beyaz mikro-kabarcık perdesi (t = 0,92 s balon çökmesinde tetiklenir,
	# +0,45..0,85 m/s ile ağırbaşlıca yüzeye yükselir ve yüzey altında yayılır).
	var yukselen_kabarcik := GPUParticles3D.new()
	yukselen_kabarcik.name = "YükselenKabarcıkPerdesi"
	yukselen_kabarcik.amount = 240 if tam else 80
	yukselen_kabarcik.lifetime = 4.8
	yukselen_kabarcik.one_shot = true
	yukselen_kabarcik.explosiveness = 0.42
	yukselen_kabarcik.randomness = 0.46
	yukselen_kabarcik.local_coords = false
	yukselen_kabarcik.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	yukselen_kabarcik.visibility_aabb = AABB(Vector3(-9.0, -4.0, -9.0), Vector3(18.0, 16.0, 18.0))
	var ykm := ParticleProcessMaterial.new()
	ykm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	ykm.emission_sphere_radius = 0.88
	ykm.direction = Vector3(0.0, 1.0, 0.0)
	ykm.spread = 42.0
	ykm.initial_velocity_min = 0.45
	ykm.initial_velocity_max = 0.85
	ykm.radial_accel_min = 0.08
	ykm.radial_accel_max = 0.24
	ykm.gravity = Vector3(0.0, 0.24, 0.0)
	ykm.damping_min = 0.65
	ykm.damping_max = 1.25
	ykm.scale_min = 0.015
	ykm.scale_max = 0.068
	ykm.color_ramp = _kabarcik_renk_rampa
	yukselen_kabarcik.process_material = ykm
	yukselen_kabarcik.draw_pass_1 = _kabarcik_dortgen
	yukselen_kabarcik.emitting = false
	kok.add_child(yukselen_kabarcik)

	# ---- KENETLENMİŞ AĞIR KABUK & ÇEKİRDEK BLOKLARI (tam: 15, sade: 12) ----
	# Hedef şamandıranın Godot yerel hacmini (X: ±0,25, Y: ±0,25, Z: ±0,50) örten 3×2×2 dış blok
	# + tamda 3 ağır çekirdek bloku. t=0'da hedef pozunda bütün halde birbirine kenetlenmiş doğar!
	var parcalar: Array[Dictionary] = []
	var blok_plani: Array[Dictionary] = []
	for iz in [-1, 0, 1]:
		for iy in [-1, 1]:
			for ix in [-1, 1]:
				var z_m := float(iz) * 0.285
				var x_m := float(ix) * 0.112
				var y_m := float(iy) * 0.112
				var uc_mu: bool = iz != 0
				var olcek := Vector3(
					0.245 if uc_mu else 0.265,
					0.245 if uc_mu else 0.265,
					0.345 if uc_mu else 0.300
				)
				blok_plani.append({
					"yerel_merkez": Vector3(x_m, y_m, z_m),
					"olcek": olcek,
					"kabuk": true,
					"beyaz": iz == 0,
					"agir": false,
				})
	if tam:
		for cz in [-1, 0, 1]:
			blok_plani.append({
				"yerel_merkez": Vector3(
					_rng.randf_range(-0.03, 0.03),
					_rng.randf_range(-0.03, 0.03),
					float(cz) * 0.20
				),
				"olcek": Vector3(0.20, 0.20, 0.27),
				"kabuk": false,
				"beyaz": false,
				"agir": true,
			})

	var izli_limit := 10 if tam else 5
	var tortu_izli_limit := 6 if tam else 0
	var hiz_bonus := clampf(bagil_hiz.length() * 0.04, 0.0, 0.22)

	for pi in blok_plani.size():
		var bp: Dictionary = blok_plani[pi]
		var sablon_idx := (pi + _sayac) % _kirik_sablonlar.size()
		var p_dugum := MeshInstance3D.new()
		p_dugum.name = "KırıkParça_%02d" % pi
		p_dugum.mesh = _kirik_sablonlar[sablon_idx]
		p_dugum.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if tam else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

		if bool(bp["kabuk"]):
			p_dugum.material_override = _parca_malzemeler_kabuk[1] if bool(bp["beyaz"]) else _parca_malzemeler_kabuk[0]
		else:
			p_dugum.material_override = _parca_malzemeler_ic[pi % _parca_malzemeler_ic.size()]

		var hedef_yerel: Vector3 = bp["yerel_merkez"]
		var kenetlenmis_pos := hedef_basis * hedef_yerel
		var olcek_vec: Vector3 = bp["olcek"] * Vector3(
			_rng.randf_range(0.94, 1.06),
			_rng.randf_range(0.94, 1.06),
			_rng.randf_range(0.94, 1.06)
		)
		var ilk_rot := hedef_basis * Basis.from_euler(Vector3(
			_rng.randf_range(-0.18, 0.18),
			_rng.randf_range(-0.18, 0.18),
			_rng.randf_range(-0.18, 0.18)
		))
		p_dugum.position = kenetlenmis_pos
		p_dugum.basis = ilk_rot.scaled_local(olcek_vec)
		kok.add_child(p_dugum)

		# Dışa açılma yönü: merkezden bloğa doğru ışın + hafif darbe yönü + doğal saçılım.
		var isinsal := kenetlenmis_pos
		if isinsal.length_squared() < 1e-4:
			isinsal = Vector3(_rng.randf_range(-1.0, 1.0), _rng.randf_range(-0.4, 0.8), _rng.randf_range(-1.0, 1.0))
		isinsal = isinsal.normalized()

		# Darbe yüzüne yakın parçalar erken (~0,18–0,26 s), arka ve ağır çekirdek parçalar geç (~0,32–0,52 s) ayrılır.
		var darbe_uzaklik := clampf(kenetlenmis_pos.distance_to(darbe_yerel) / 0.95, 0.0, 1.0)
		var agir_mi := bool(bp["agir"])
		var ayrilma_bas := lerpf(0.18, 0.42, darbe_uzaklik) + (0.10 if agir_mi else 0.0) + _rng.randf_range(0.0, 0.05)
		var itis_suresi := 0.18

		# Hidrostatik su direncine karşı ağır çekim ayrılma (tepe hız 1,1–2,3 m/s).
		var tepe_hiz := _rng.randf_range(1.10, 1.55) if agir_mi else _rng.randf_range(1.40, 2.25)
		tepe_hiz = minf(tepe_hiz + hiz_bonus, 2.30)
		var acilis_yon := (
			isinsal * 0.72
			+ darbe_yon * 0.34
			+ Vector3(_rng.randf_range(-0.14, 0.14), _rng.randf_range(0.06, 0.28), _rng.randf_range(-0.14, 0.14))
		).normalized()

		# Karesel su direnci (0,6 s içinde yatay hız < 0,55 m/s) + kütle bazlı terminal batış hızı (0,85–1,80 m/s).
		var k_drag := _rng.randf_range(2.15, 2.55) if agir_mi else _rng.randf_range(2.55, 3.35)
		var v_son := _rng.randf_range(1.38, 1.78) if agir_mi else _rng.randf_range(0.86, 1.32)
		var g_etkin := k_drag * v_son * v_son + 0.45 * v_son

		var iz_p: GPUParticles3D = null
		if pi < izli_limit:
			iz_p = _parca_kabarcik_izi_olustur(tam)
			p_dugum.add_child(iz_p)

		var tortu_iz_p: GPUParticles3D = null
		if pi < tortu_izli_limit:
			tortu_iz_p = _parca_tortu_izi_olustur()
			p_dugum.add_child(tortu_iz_p)

		var omega_eksen := Vector3(
			_rng.randf_range(-1.0, 1.0),
			_rng.randf_range(-1.0, 1.0),
			_rng.randf_range(-1.0, 1.0)
		)
		if omega_eksen.length_squared() < 1e-4:
			omega_eksen = Vector3.UP
		else:
			omega_eksen = omega_eksen.normalized()

		var yaricap := minf(olcek_vec.x, minf(olcek_vec.y, olcek_vec.z)) * 0.44
		parcalar.append({
			"dugum": p_dugum,
			"kenetlenmis_pos": kenetlenmis_pos,
			"pos": kenetlenmis_pos,
			"isinsal": isinsal,
			"acilis_yon": acilis_yon,
			"tepe_hiz": tepe_hiz,
			"ayrilma_bas": ayrilma_bas,
			"itis_suresi": itis_suresi,
			"ayrildi": false,
			"hiz": Vector3.ZERO,
			"omega_eksen": omega_eksen,
			"omega_hedef": _rng.randf_range(1.2, 3.2),
			"omega_hiz": 0.0,
			"k_drag": k_drag,
			"g_etkin": g_etkin,
			"yaricap": yaricap,
			"bas_olcek": olcek_vec,
			"oturdu": false,
			"iz": iz_p,
			"tortu_iz": tortu_iz_p,
			"faz_seed": float(pi) * 1.73 + float(_sayac) * 0.91,
		})

	_aktif.append({
		"kok": kok,
		"yas": 0.0,
		"darbe_yon": darbe_yon,
		"parlama": parlama,
		"parlama_mat": parlama_mat,
		"sok": sok,
		"sok_mat": sok_mat,
		"isik": isik,
		"balonlar": balonlar,
		"catlak_jet": catlak_jet,
		"giris_jet": giris_jet,
		"ilk_kabarcik": ilk_kabarcik,
		"ilk_kabarcik_tetiklendi": false,
		"yukselen_kabarcik": yukselen_kabarcik,
		"yukselen_tetiklendi": false,
		"parcalar": parcalar,
	})


## Torpido tüpten çıktığı anda pnömatik fırlatma halkası, suyu yaran ileri kabarcık perdesi
## ve tüpten hafifçe yukarı süzülen egzoz kabarcıkları üretir.
func firlatma_efekti(konum: Vector3, ileri_yon: Vector3) -> void:
	_paylasimli_kaynaklari_kur()
	while _firlatmalar.size() >= AZAMI_FIRLATMA:
		var eski: Dictionary = _firlatmalar.pop_front()
		var eski_kok: Node3D = eski.get("kok")
		if eski_kok != null and is_instance_valid(eski_kok):
			eski_kok.queue_free()

	var yon := ileri_yon.normalized() if ileri_yon.length_squared() > 1e-4 else Vector3(0.0, 0.0, -1.0)
	var tam := _kademe == 2
	var kok := Node3D.new()
	kok.name = "FırlatmaJeti[%d]" % (_sayac + _firlatmalar.size() + 1)
	kok.position = konum
	var yukari := Vector3.UP if absf(yon.dot(Vector3.UP)) < 0.98 else Vector3.RIGHT
	kok.basis = Basis.looking_at(yon, yukari)
	add_child(kok)

	# 1. Suyu yaran ileri basınçlı pnömatik kabarcık perdesi.
	var jet := GPUParticles3D.new()
	jet.name = "PnömatikJet"
	jet.amount = 80 if tam else 28
	jet.lifetime = 1.85
	jet.one_shot = true
	jet.explosiveness = 0.84
	jet.randomness = 0.36
	jet.local_coords = false
	jet.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	jet.visibility_aabb = AABB(Vector3(-5.0, -3.0, -5.0), Vector3(10.0, 10.0, 10.0))
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
	pm.emission_ring_axis = Vector3(0.0, 0.0, 1.0)
	pm.emission_ring_radius = 0.048
	pm.emission_ring_inner_radius = 0.010
	pm.emission_ring_height = 0.035
	pm.direction = Vector3(0.0, 0.0, -1.0)
	pm.spread = 32.0
	pm.initial_velocity_min = 1.6
	pm.initial_velocity_max = 4.0
	pm.gravity = Vector3(0.0, 0.45, 0.0)
	pm.damping_min = 3.2
	pm.damping_max = 5.2
	pm.scale_min = 0.014
	pm.scale_max = 0.056
	pm.color_ramp = _firlatma_renk_rampa
	jet.process_material = pm
	jet.draw_pass_1 = _kabarcik_dortgen
	jet.emitting = true
	kok.add_child(jet)

	# 2. Tüp ağzından hafifçe yukarı süzülen artçı egzoz kabarcıkları.
	var egzoz := GPUParticles3D.new()
	egzoz.name = "TüpEgzozKabarcığı"
	egzoz.position = Vector3(0.0, 0.015, 0.03)
	egzoz.amount = 46 if tam else 16
	egzoz.lifetime = 2.8
	egzoz.one_shot = true
	egzoz.explosiveness = 0.24
	egzoz.randomness = 0.48
	egzoz.local_coords = false
	egzoz.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	egzoz.visibility_aabb = AABB(Vector3(-4.0, -2.0, -4.0), Vector3(8.0, 10.0, 8.0))
	var em := ParticleProcessMaterial.new()
	em.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	em.emission_sphere_radius = 0.055
	em.direction = Vector3(0.0, 0.85, -0.35).normalized()
	em.spread = 48.0
	em.initial_velocity_min = 0.14
	em.initial_velocity_max = 0.52
	em.gravity = Vector3(0.0, 0.36, 0.0)
	em.damping_min = 1.4
	em.damping_max = 2.4
	em.scale_min = 0.012
	em.scale_max = 0.044
	em.color_ramp = _egzoz_renk_rampa
	egzoz.process_material = em
	egzoz.draw_pass_1 = _kabarcik_dortgen
	egzoz.emitting = true
	kok.add_child(egzoz)

	# 3. Tüp ağzında ince basınç/kavitasyon halkası (~0,32 s).
	var halka := MeshInstance3D.new()
	halka.name = "FırlatmaHalkası"
	halka.mesh = _kure_sade
	halka.scale = Vector3(0.055, 0.055, 0.020)
	halka.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var halka_mat := ShaderMaterial.new()
	halka_mat.shader = SOK_GOLGELENDIRICI
	halka_mat.render_priority = 105
	halka_mat.set_shader_parameter("ilerleme", 0.0)
	halka_mat.set_shader_parameter("beta_d", _beta_d)
	halka_mat.set_shader_parameter("hdr_gucu", 0.90 if tam else 0.68)
	halka_mat.set_shader_parameter("yuzey_y", _yuzey_y)
	halka_mat.set_shader_parameter("tohum", float(_sayac + _firlatmalar.size()) * 1.91)
	halka.material_override = halka_mat
	kok.add_child(halka)

	_firlatmalar.append({
		"kok": kok,
		"yas": 0.0,
		"jet": jet,
		"egzoz": egzoz,
		"halka": halka,
		"halka_mat": halka_mat,
	})


## Test ve tanılama amaçlı: aktif patlamalardaki parça, ayrılma, balon ve oturma özetini döndürür.
func aktif_parca_ozeti() -> Dictionary:
	var toplam := 0
	var ayrilan := 0
	var oturan := 0
	var azami_hiz := 0.0
	var ana_balon_r := 0.0
	var ilk_yas := 0.0
	for ki in _aktif.size():
		var kayit: Dictionary = _aktif[ki]
		if ki == 0:
			ilk_yas = float(kayit.get("yas", 0.0))
			var balonlar: Array = kayit.get("balonlar", [])
			if not balonlar.is_empty():
				var bd: MeshInstance3D = balonlar[0]["dugum"]
				if is_instance_valid(bd) and bd.visible:
					ana_balon_r = bd.scale.x
		for p in kayit.get("parcalar", []):
			toplam += 1
			if bool(p["ayrildi"]):
				ayrilan += 1
			if bool(p["oturdu"]):
				oturan += 1
			var h: float = (p["hiz"] as Vector3).length()
			if h > azami_hiz:
				azami_hiz = h
	return {
		"patlama_sayisi": _aktif.size(),
		"yas": ilk_yas,
		"parca_sayisi": toplam,
		"ayrilan_sayisi": ayrilan,
		"oturan_sayisi": oturan,
		"azami_parca_hizi": azami_hiz,
		"ana_balon_r": ana_balon_r,
		"tortu_sayisi": _tortular.size(),
		"firlatma_sayisi": _firlatmalar.size(),
	}


func _process(delta: float) -> void:
	if _aktif.is_empty() and _tortular.is_empty() and _firlatmalar.is_empty():
		return
	var duraklatildi := _harici_duraklatildi or (a2 != null and a2.calisma_durumu() == 2)
	var hiz_olcegi := 0.0 if duraklatildi else 1.0
	var dt := minf(delta, 0.05)

	_aktif_patlamalari_guncelle(dt, duraklatildi, hiz_olcegi)
	_tortulari_guncelle(dt, duraklatildi)
	_firlatmalari_guncelle(dt, duraklatildi, hiz_olcegi)


func _aktif_patlamalari_guncelle(dt: float, duraklatildi: bool, hiz_olcegi: float) -> void:
	var i := _aktif.size() - 1
	while i >= 0:
		var k: Dictionary = _aktif[i]
		var kok: Node3D = k["kok"]
		if kok == null or not is_instance_valid(kok):
			_aktif.remove_at(i)
			i -= 1
			continue

		# Duraklatmada tüm parçacık sistemlerini anında dondur.
		for p_key in ["catlak_jet", "giris_jet", "ilk_kabarcik", "yukselen_kabarcik"]:
			var gp: GPUParticles3D = k.get(p_key)
			if gp != null and is_instance_valid(gp):
				gp.speed_scale = hiz_olcegi

		var parcalar: Array = k["parcalar"]
		for p in parcalar:
			var iz_p: GPUParticles3D = p["iz"]
			if iz_p != null and is_instance_valid(iz_p):
				iz_p.speed_scale = hiz_olcegi
			var tiz_p: GPUParticles3D = p["tortu_iz"]
			if tiz_p != null and is_instance_valid(tiz_p):
				tiz_p.speed_scale = hiz_olcegi

		if duraklatildi:
			i -= 1
			continue

		var yas := float(k["yas"]) + dt
		k["yas"] = yas
		var darbe_yon: Vector3 = k["darbe_yon"]

		# ---- Aşama 1: Ön yüz sıkı lokal kavitasyon darbesi (0,00 → 0,15 s) ----
		var parlama: MeshInstance3D = k["parlama"]
		var parlama_mat: ShaderMaterial = k["parlama_mat"]
		if yas < PARLAMA_SURESI:
			var pp := clampf(yas / PARLAMA_SURESI, 0.0, 1.0)
			var polcek := lerpf(0.06, 0.26, 1.0 - pow(1.0 - pp, 2.5))
			parlama.scale = Vector3.ONE * polcek
			parlama_mat.set_shader_parameter("ilerleme", pp)
		elif parlama.visible:
			parlama.visible = false

		var isik: OmniLight3D = k["isik"]
		if isik != null and is_instance_valid(isik):
			if yas < ISIK_SURESI and _kademe == 2:
				var pi := clampf(yas / ISIK_SURESI, 0.0, 1.0)
				isik.light_energy = 6.5 * pow(1.0 - pi, 2.1)
			elif isik.visible:
				isik.visible = false

		# ---- Aşama 1: Yumuşak, kırılmalı su altı basınç titreşimi (0,00 → 0,22 s) ----
		var sok: MeshInstance3D = k["sok"]
		var sok_mat: ShaderMaterial = k["sok_mat"]
		if yas < SOK_SURESI:
			var ps := clampf(yas / SOK_SURESI, 0.0, 1.0)
			var solcek := lerpf(0.16, 2.35, pow(ps, 0.65))
			sok.scale = Vector3.ONE * solcek
			sok_mat.set_shader_parameter("ilerleme", ps)
		elif sok.visible:
			sok.visible = false

		# ---- Aşama 2 başlangıç kabarcıkları (t >= 0,14 s) ----
		if not bool(k["ilk_kabarcik_tetiklendi"]) and yas >= 0.14:
			k["ilk_kabarcik_tetiklendi"] = true
			var ilk_k: GPUParticles3D = k["ilk_kabarcik"]
			if ilk_k != null and is_instance_valid(ilk_k):
				ilk_k.emitting = true

		# ---- Aşama 3: Hidrostatik çökme çalkantısı ve yükselen kabarcık perdesi (t >= 0,92 s) ----
		if not bool(k["yukselen_tetiklendi"]) and yas >= 0.92:
			k["yukselen_tetiklendi"] = true
			var yuk_k: GPUParticles3D = k["yukselen_kabarcik"]
			if yuk_k != null and is_instance_valid(yuk_k):
				yuk_k.emitting = true

		# ---- Aşama 2 & 3: Organik Kavitasyon Köpüğü ve Enkaz Loblarının Büzülüp Yükselmesi ----
		for b_kayit in k["balonlar"]:
			var b_dugum: MeshInstance3D = b_kayit["dugum"]
			var b_mat: ShaderMaterial = b_kayit["mat"]
			var b_yas := yas - float(b_kayit["gecikme"])
			if b_yas <= 0.0:
				b_dugum.visible = false
				continue
			if b_yas >= BALON_TOPLAM_SURE:
				b_dugum.visible = false
				continue
			b_dugum.visible = true
			var tepe_r := float(b_kayit["tepe_r"])
			var cokme_r := float(b_kayit["cokme_r"])
			var ikinci_r := float(b_kayit["ikinci_r"])
			var r := 0.16
			var yukselis_y := 0.0
			var erime_p := 0.0
			if b_yas < 0.70:
				# Aşama 2: Hidrostatik basınca karşı asimetrik köpük açılımı.
				var u := clampf(b_yas / 0.70, 0.0, 1.0)
				r = lerpf(0.16, tepe_r, 1.0 - pow(1.0 - u, 2.2))
				yukselis_y = 0.12 * u
				erime_p = u * 0.22
			elif b_yas < 0.94:
				# Aşama 3a: Hidrostatik büzülme / darbeleme (~0,95 s civarı minimum).
				var u := clampf((b_yas - 0.70) / 0.24, 0.0, 1.0)
				var smooth_u := u * u * (3.0 - 2.0 * u)
				r = lerpf(tepe_r, cokme_r, smooth_u)
				yukselis_y = 0.12 + 0.08 * smooth_u
				erime_p = lerpf(0.22, 0.34, smooth_u)
			elif b_yas < 1.44:
				# Aşama 3b: Boğuk geri sekme ve yükselen köpük sütununa açılım.
				var u := clampf((b_yas - 0.94) / 0.50, 0.0, 1.0)
				var smooth_u := 1.0 - pow(1.0 - u, 1.8)
				r = lerpf(cokme_r, ikinci_r, smooth_u)
				yukselis_y = 0.20 + 0.38 * u
				erime_p = lerpf(0.34, 0.58, u)
			else:
				# Aşama 3c: Yüzeye doğru ağırbaşlıca yükselip ince köpük perdesine dağılma.
				var u := clampf((b_yas - 1.44) / maxf(BALON_TOPLAM_SURE - 1.44, 0.1), 0.0, 1.0)
				r = lerpf(ikinci_r, ikinci_r * 1.32, u)
				yukselis_y = 0.58 + 0.88 * u
				erime_p = lerpf(0.58, 1.0, u)

			var eksen_oran: Vector3 = b_kayit["eksen_oran"]
			var yatay_esne := 1.02 + 0.18 * smoothstep(1.1, 2.5, b_yas)
			var dikey_esne := 0.98 - 0.10 * smoothstep(1.1, 2.5, b_yas)
			var yeni_aci := float(b_kayit["donme_aci"]) + float(b_kayit["donme_hiz"]) * dt
			b_kayit["donme_aci"] = yeni_aci
			var rot_b := (b_kayit["temel_rot"] as Basis).rotated(Vector3.UP, yeni_aci)
			b_dugum.basis = rot_b.scaled_local(Vector3(
				r * eksen_oran.x * yatay_esne,
				r * eksen_oran.y * dikey_esne,
				r * eksen_oran.z * yatay_esne
			))

			var bas_p: Vector3 = b_kayit["bas_pos"]
			var surukleme: Vector3 = b_kayit["surukleme"]
			var yayilma := 1.0 - exp(-b_yas * 1.35)
			var yuk_c := float(b_kayit["yukselis_carpan"])
			var yeni_p := bas_p + surukleme * yayilma + Vector3(0.0, yukselis_y * yuk_c, 0.0)
			var azami_yerel_y := (_yuzey_y - kok.position.y) - r * 0.32
			if yeni_p.y > azami_yerel_y:
				yeni_p.y = azami_yerel_y
			b_dugum.position = yeni_p
			b_mat.set_shader_parameter("ilerleme", clampf(erime_p, 0.0, 1.0))
			b_mat.set_shader_parameter("darbe_zamani", b_yas)

		# ---- Aşama 1→5: Kenetlenmiş Bloklar → Kademeli İtiş → Ağır Çöküş → Taban Oturması ----
		var yerel_taban_y := _taban_y - kok.position.y
		var yerel_yuzey_y := _yuzey_y - kok.position.y
		var sonme_orani := 1.0
		if yas > TOPLAM_OMUR - SONME_SURESI:
			sonme_orani = clampf((TOPLAM_OMUR - yas) / SONME_SURESI, 0.0, 1.0)
			sonme_orani = sonme_orani * sonme_orani * (3.0 - 2.0 * sonme_orani)

		var acisal_sonum := exp(-0.85 * dt)
		var geri_itme := darbe_yon * (0.13 * smoothstep(0.0, 0.22, yas))

		for p in parcalar:
			var p_dugum: MeshInstance3D = p["dugum"]
			if not is_instance_valid(p_dugum):
				continue
			var yaricap: float = p["yaricap"]
			var ayrilma_bas: float = p["ayrilma_bas"]
			var itis_suresi: float = p["itis_suresi"]

			if not bool(p["ayrildi"]):
				if yas < ayrilma_bas:
					# Aşama 1: Hedef bütün halde ağır kütle olarak hafifçe geriye itilip titrer,
					# çatlak aralıkları gözle görülür biçimde aralanmaya başlar.
					var faz_seed: float = p["faz_seed"]
					var tit_genlik := 0.0075 * (1.0 - clampf(yas / maxf(ayrilma_bas, 0.05), 0.0, 1.0))
					var tit := Vector3(
						sin(yas * 128.0 + faz_seed),
						cos(yas * 141.0 - faz_seed * 1.3),
						sin(yas * 116.0 + faz_seed * 0.7)
					) * tit_genlik
					var catlak := 0.058 * smoothstep(0.04, ayrilma_bas, yas)
					var pos_k: Vector3 = (p["kenetlenmis_pos"] as Vector3) + geri_itme + (p["isinsal"] as Vector3) * catlak + tit
					p["pos"] = pos_k
					p_dugum.position = pos_k
					continue
				else:
					# Aşama 2 başlangıcı: parça kenetlenmeden ayrılıp suyu yarmaya başlar.
					p["ayrildi"] = true
					p["hiz"] = (p["acilis_yon"] as Vector3) * (float(p["tepe_hiz"]) * 0.26)
					p["omega_hiz"] = float(p["omega_hedef"])
					var iz_bas: GPUParticles3D = p["iz"]
					if iz_bas != null and is_instance_valid(iz_bas):
						iz_bas.emitting = true
					var tiz_bas: GPUParticles3D = p["tortu_iz"]
					if tiz_bas != null and is_instance_valid(tiz_bas):
						tiz_bas.emitting = true

			if not bool(p["oturdu"]):
				var v: Vector3 = p["hiz"]
				var k_drag: float = p["k_drag"]
				var g_etkin: float = p["g_etkin"]
				var itis_gecen := yas - ayrilma_bas
				var itis_ivme := Vector3.ZERO
				if itis_gecen < itis_suresi:
					# Aşama 2 kademeli hidrostatik gaz itişi (bir anda fırlama yok!).
					var itis_u := clampf(itis_gecen / itis_suresi, 0.0, 1.0)
					var itis_zarf := sin(itis_u * PI)
					var hedef_hiz: float = p["tepe_hiz"]
					itis_ivme = (p["acilis_yon"] as Vector3) * (hedef_hiz / itis_suresi) * (1.35 * itis_zarf)

				# Karesel hidrodinamik su direnci + doğrusal viskoz sönüm + etkin su altı yerçekimi.
				var v_boy := v.length()
				var yercekimi_carpan := smoothstep(0.0, 0.45, itis_gecen)
				var ivme := itis_ivme - k_drag * v_boy * v - 0.45 * v + Vector3(0.0, -g_etkin * yercekimi_carpan, 0.0)
				v += ivme * dt
				var pos: Vector3 = (p["pos"] as Vector3) + v * dt

				# Su yüzeyini aşmasın.
				if pos.y > yerel_yuzey_y - yaricap:
					pos.y = yerel_yuzey_y - yaricap
					if v.y > 0.0:
						v.y = -v.y * 0.12

				# Parça iz yoğunluğu: hızlı su yarmada yoğun, yavaş çöküşte ince kaçak kabarcık iplikçikleri.
				var iz_p: GPUParticles3D = p["iz"]
				if iz_p != null and is_instance_valid(iz_p):
					iz_p.amount_ratio = clampf(0.28 + 0.72 * clampf(v_boy / 1.8, 0.0, 1.0), 0.25, 1.0)
				var tiz_p: GPUParticles3D = p["tortu_iz"]
				if tiz_p != null and is_instance_valid(tiz_p):
					if itis_gecen > 1.8:
						tiz_p.emitting = false
					else:
						tiz_p.amount_ratio = clampf(1.0 - itis_gecen / 1.8, 0.15, 1.0)

				# Aşama 5: Deniz tabanına sekmeden tek tek ağır oturma + sürüklenen dip tortu bulutu.
				var oturma_y := yerel_taban_y + yaricap
				if pos.y <= oturma_y:
					pos.y = oturma_y
					p["pos"] = pos
					p["hiz"] = Vector3.ZERO
					p["omega_hiz"] = 0.0
					p["oturdu"] = true
					p_dugum.position = pos
					if iz_p != null and is_instance_valid(iz_p):
						iz_p.emitting = false
					if tiz_p != null and is_instance_valid(tiz_p):
						tiz_p.emitting = false
					_dip_tortu_kaldir(kok.position + Vector3(pos.x, yerel_taban_y + 0.03, pos.z), yaricap)
				else:
					p["pos"] = pos
					p["hiz"] = v
					p_dugum.position = pos
					var omega_hiz: float = float(p["omega_hiz"]) * acisal_sonum
					p["omega_hiz"] = omega_hiz
					if omega_hiz > 0.02:
						var eksen: Vector3 = p["omega_eksen"]
						var bas_o_d: Vector3 = p["bas_olcek"]
						var b := p_dugum.basis.orthonormalized().rotated(eksen, omega_hiz * dt)
						p_dugum.basis = b.scaled_local(bas_o_d)

			if sonme_orani < 0.999:
				var bas_o: Vector3 = p["bas_olcek"]
				var mevcut_b := p_dugum.basis.orthonormalized()
				p_dugum.basis = mevcut_b.scaled_local(bas_o * maxf(sonme_orani, 0.001))
				if bool(p["oturdu"]):
					var pos_s: Vector3 = p["pos"]
					p_dugum.position = Vector3(pos_s.x, yerel_taban_y + yaricap * sonme_orani, pos_s.z)

		if yas >= TOPLAM_OMUR:
			kok.queue_free()
			_aktif.remove_at(i)
		i -= 1


func _tortulari_guncelle(dt: float, duraklatildi: bool) -> void:
	if duraklatildi:
		return
	var i := _tortular.size() - 1
	while i >= 0:
		var t_kayit: Dictionary = _tortular[i]
		var dugum: MeshInstance3D = t_kayit["dugum"]
		if not is_instance_valid(dugum):
			_tortular.remove_at(i)
			i -= 1
			continue
		var yas := float(t_kayit["yas"]) + dt
		t_kayit["yas"] = yas
		if yas >= TORTU_SURESI:
			dugum.queue_free()
			_tortular.remove_at(i)
		else:
			var p := clampf(yas / TORTU_SURESI, 0.0, 1.0)
			var acilis := 1.0 - pow(1.0 - p, 2.2)
			var r := lerpf(float(t_kayit["bas_r"]), float(t_kayit["son_r"]), acilis)
			dugum.scale = Vector3(r * 1.48, r * 0.52, r * 1.48)
			var suruk: Vector3 = t_kayit["surukleme"]
			dugum.position += (suruk + Vector3(0.0, 0.055 * (1.0 - p), 0.0)) * dt
			var mat: ShaderMaterial = t_kayit["mat"]
			mat.set_shader_parameter("ilerleme", p)
			mat.set_shader_parameter("darbe_zamani", yas * 0.85)
		i -= 1


func _firlatmalari_guncelle(dt: float, duraklatildi: bool, hiz_olcegi: float) -> void:
	var i := _firlatmalar.size() - 1
	while i >= 0:
		var f: Dictionary = _firlatmalar[i]
		var kok: Node3D = f["kok"]
		if not is_instance_valid(kok):
			_firlatmalar.remove_at(i)
			i -= 1
			continue
		var jet: GPUParticles3D = f["jet"]
		if is_instance_valid(jet):
			jet.speed_scale = hiz_olcegi
		var egzoz: GPUParticles3D = f.get("egzoz")
		if egzoz != null and is_instance_valid(egzoz):
			egzoz.speed_scale = hiz_olcegi
		if duraklatildi:
			i -= 1
			continue
		var yas := float(f["yas"]) + dt
		f["yas"] = yas
		var halka: MeshInstance3D = f["halka"]
		var halka_mat: ShaderMaterial = f["halka_mat"]
		if yas < FIRLATMA_HALKA_SURESI:
			var ph := clampf(yas / FIRLATMA_HALKA_SURESI, 0.0, 1.0)
			var r := lerpf(0.055, 0.58, pow(ph, 0.64))
			halka.scale = Vector3(r, r, r * 0.34)
			halka_mat.set_shader_parameter("ilerleme", ph)
		elif halka.visible:
			halka.visible = false
		if yas >= FIRLATMA_OMUR:
			kok.queue_free()
			_firlatmalar.remove_at(i)
		i -= 1


func _dip_tortu_kaldir(dunya_pos: Vector3, yaricap: float) -> void:
	if _tortular.size() >= AZAMI_TORTU:
		var eski: Dictionary = _tortular.pop_front()
		var eski_d: Node3D = eski.get("dugum")
		if eski_d != null and is_instance_valid(eski_d):
			eski_d.queue_free()
	var tortu := MeshInstance3D.new()
	tortu.name = "DipTortu"
	tortu.mesh = _kure_sade
	tortu.position = dunya_pos
	var bas_r := maxf(0.11, yaricap * 1.2)
	var son_r := clampf(yaricap * 5.6, 0.42, 0.82)
	tortu.scale = Vector3(bas_r * 1.48, bas_r * 0.52, bas_r * 1.48)
	tortu.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var mat := ShaderMaterial.new()
	mat.shader = BULUT_GOLGELENDIRICI
	mat.render_priority = 103
	mat.set_shader_parameter("ilerleme", 0.0)
	mat.set_shader_parameter("darbe_zamani", 0.0)
	mat.set_shader_parameter("beta_d", _beta_d)
	mat.set_shader_parameter("tohum", _rng.randf_range(0.0, 40.0))
	mat.set_shader_parameter("ic_renk", Vector3(0.32, 0.31, 0.25))
	mat.set_shader_parameter("dis_renk", Vector3(0.52, 0.50, 0.43))
	mat.set_shader_parameter("yogunluk", 0.58 if _kademe == 2 else 0.44)
	mat.set_shader_parameter("kabuk_parlaklik", 0.0)
	mat.set_shader_parameter("isik_olcegi", _isik_olcegi)
	mat.set_shader_parameter("yuzey_y", _yuzey_y)
	tortu.material_override = mat
	add_child(tortu)
	_tortular.append({
		"dugum": tortu,
		"mat": mat,
		"yas": 0.0,
		"bas_r": bas_r,
		"son_r": son_r,
		"surukleme": Vector3(_rng.randf_range(-0.08, 0.14), 0.0, _rng.randf_range(-0.08, 0.12)),
	})


func _parca_kabarcik_izi_olustur(tam: bool) -> GPUParticles3D:
	var iz := GPUParticles3D.new()
	iz.name = "ParçaKabarcıkİzi"
	iz.amount = 28 if tam else 10
	iz.lifetime = 1.85
	iz.randomness = 0.42
	iz.local_coords = false
	iz.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	iz.visibility_aabb = AABB(Vector3(-6.0, -8.0, -6.0), Vector3(12.0, 16.0, 12.0))
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	pm.emission_sphere_radius = 0.055
	pm.direction = Vector3(0.0, 1.0, 0.0)
	pm.spread = 55.0
	pm.initial_velocity_min = 0.05
	pm.initial_velocity_max = 0.28
	pm.gravity = Vector3(0.0, 0.34, 0.0)
	pm.damping_min = 1.4
	pm.damping_max = 2.4
	pm.scale_min = 0.010
	pm.scale_max = 0.032
	pm.color_ramp = _iz_renk_rampa
	iz.process_material = pm
	iz.draw_pass_1 = _kabarcik_dortgen
	iz.emitting = false   # Aşama 2'de parça ayrılınca başlar
	return iz


func _parca_tortu_izi_olustur() -> GPUParticles3D:
	var iz := GPUParticles3D.new()
	iz.name = "ParçaTortuİzi"
	iz.amount = 16
	iz.lifetime = 2.2
	iz.randomness = 0.48
	iz.local_coords = false
	iz.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	iz.visibility_aabb = AABB(Vector3(-6.0, -8.0, -6.0), Vector3(12.0, 16.0, 12.0))
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	pm.emission_sphere_radius = 0.07
	pm.direction = Vector3(0.0, 0.3, 0.0)
	pm.spread = 110.0
	pm.initial_velocity_min = 0.03
	pm.initial_velocity_max = 0.18
	pm.gravity = Vector3(0.0, -0.04, 0.0)
	pm.damping_min = 1.8
	pm.damping_max = 3.0
	pm.scale_min = 0.045
	pm.scale_max = 0.13
	pm.color_ramp = _tortu_iz_renk_rampa
	iz.process_material = pm
	iz.draw_pass_1 = _tortu_iz_dortgen
	iz.emitting = false   # Aşama 2'de parça ayrılınca başlar
	return iz


func _paylasimli_kaynaklari_kur() -> void:
	if _kure_tam != null:
		return
	_kure_tam = SphereMesh.new()
	_kure_tam.radius = 1.0
	_kure_tam.height = 2.0
	_kure_tam.radial_segments = 32
	_kure_tam.rings = 22

	_kure_sade = SphereMesh.new()
	_kure_sade.radius = 1.0
	_kure_sade.height = 2.0
	_kure_sade.radial_segments = 18
	_kure_sade.rings = 12

	# 6 farklı düzensiz, keskin kırık kenarlı, düz-yüzeyli (flat-shaded) çokyüzlü şablonu.
	var kutu_oranlari := [
		Vector3(1.18, 0.72, 1.04),
		Vector3(1.00, 0.92, 0.96),
		Vector3(1.24, 0.68, 0.86),
		Vector3(1.08, 0.62, 1.12),
		Vector3(0.92, 0.96, 0.88),
		Vector3(1.16, 0.78, 0.92),
	]
	for si in kutu_oranlari.size():
		_kirik_sablonlar.append(_kirik_sablon_uret(kutu_oranlari[si], 1007 + si * 313))

	# Hedef şamandıranın gerçek turuncu/beyaz dış boyası ve koyu çelik/kaya iç kesiti.
	var mat_turuncu := StandardMaterial3D.new()
	mat_turuncu.albedo_color = Color(0.90, 0.20, 0.015).linear_to_srgb()
	mat_turuncu.roughness = 0.46
	mat_turuncu.metallic = 0.16
	mat_turuncu.cull_mode = BaseMaterial3D.CULL_DISABLED

	var mat_beyaz := StandardMaterial3D.new()
	mat_beyaz.albedo_color = Color(0.80, 0.80, 0.78).linear_to_srgb()
	mat_beyaz.roughness = 0.48
	mat_beyaz.metallic = 0.15
	mat_beyaz.cull_mode = BaseMaterial3D.CULL_DISABLED

	var mat_antrasit := StandardMaterial3D.new()
	mat_antrasit.albedo_color = Color(0.16, 0.18, 0.20)
	mat_antrasit.roughness = 0.72
	mat_antrasit.metallic = 0.48
	mat_antrasit.cull_mode = BaseMaterial3D.CULL_DISABLED

	var mat_kaya := StandardMaterial3D.new()
	mat_kaya.albedo_color = Color(0.24, 0.26, 0.28)
	mat_kaya.roughness = 0.80
	mat_kaya.metallic = 0.26
	mat_kaya.cull_mode = BaseMaterial3D.CULL_DISABLED

	_parca_malzemeler_kabuk = [mat_turuncu, mat_beyaz]
	_parca_malzemeler_ic = [mat_antrasit, mat_kaya]

	_kabarcik_malzeme = ShaderMaterial.new()
	_kabarcik_malzeme.shader = PARCACIK_GOLGELENDIRICI
	_kabarcik_malzeme.render_priority = 107
	_kabarcik_malzeme.set_shader_parameter("parcacik_rengi", Vector3(0.84, 0.94, 0.98))
	_kabarcik_malzeme.set_shader_parameter("su_rengi", _su_rengi)
	_kabarcik_malzeme.set_shader_parameter("gorunurluk", 0.82)
	_kabarcik_malzeme.set_shader_parameter("yuzey_y", _yuzey_y)
	_kabarcik_malzeme.set_shader_parameter("menzil", 65.0)
	_kabarcik_malzeme.set_shader_parameter("yakin_menzil", 4.0)
	_kabarcik_malzeme.set_shader_parameter("uzaklik_sonum", 0.042)
	_kabarcik_malzeme.set_shader_parameter("su_karisimi", 0.26)
	_kabarcik_malzeme.set_shader_parameter("yumusaklik", 3.4)

	_kabarcik_dortgen = QuadMesh.new()
	_kabarcik_dortgen.size = Vector2(1.0, 1.0)
	_kabarcik_dortgen.material = _kabarcik_malzeme

	_tortu_iz_malzeme = ShaderMaterial.new()
	_tortu_iz_malzeme.shader = PARCACIK_GOLGELENDIRICI
	_tortu_iz_malzeme.render_priority = 106
	_tortu_iz_malzeme.set_shader_parameter("parcacik_rengi", Vector3(0.26, 0.34, 0.36))
	_tortu_iz_malzeme.set_shader_parameter("su_rengi", _su_rengi)
	_tortu_iz_malzeme.set_shader_parameter("gorunurluk", 0.44)
	_tortu_iz_malzeme.set_shader_parameter("yuzey_y", _yuzey_y)
	_tortu_iz_malzeme.set_shader_parameter("menzil", 55.0)
	_tortu_iz_malzeme.set_shader_parameter("yakin_menzil", 4.0)
	_tortu_iz_malzeme.set_shader_parameter("uzaklik_sonum", 0.055)
	_tortu_iz_malzeme.set_shader_parameter("su_karisimi", 0.45)
	_tortu_iz_malzeme.set_shader_parameter("yumusaklik", 1.9)

	_tortu_iz_dortgen = QuadMesh.new()
	_tortu_iz_dortgen.size = Vector2(1.0, 1.0)
	_tortu_iz_dortgen.material = _tortu_iz_malzeme

	var kg := Gradient.new()
	kg.offsets = PackedFloat32Array([0.0, 0.10, 0.62, 1.0])
	kg.colors = PackedColorArray([
		Color(0.95, 0.99, 1.0, 0.0),
		Color(0.92, 0.97, 1.0, 0.84),
		Color(0.70, 0.88, 0.95, 0.48),
		Color(0.54, 0.78, 0.88, 0.0),
	])
	_kabarcik_renk_rampa = GradientTexture1D.new()
	_kabarcik_renk_rampa.gradient = kg

	var ig := Gradient.new()
	ig.offsets = PackedFloat32Array([0.0, 0.14, 0.72, 1.0])
	ig.colors = PackedColorArray([
		Color(0.94, 0.98, 1.0, 0.0),
		Color(0.86, 0.94, 0.98, 0.66),
		Color(0.66, 0.84, 0.90, 0.28),
		Color(0.52, 0.74, 0.82, 0.0),
	])
	_iz_renk_rampa = GradientTexture1D.new()
	_iz_renk_rampa.gradient = ig

	var tg := Gradient.new()
	tg.offsets = PackedFloat32Array([0.0, 0.16, 0.66, 1.0])
	tg.colors = PackedColorArray([
		Color(0.30, 0.36, 0.38, 0.0),
		Color(0.28, 0.34, 0.36, 0.56),
		Color(0.24, 0.32, 0.36, 0.24),
		Color(0.20, 0.30, 0.34, 0.0),
	])
	_tortu_iz_renk_rampa = GradientTexture1D.new()
	_tortu_iz_renk_rampa.gradient = tg

	var cg := Gradient.new()
	cg.offsets = PackedFloat32Array([0.0, 0.08, 0.50, 1.0])
	cg.colors = PackedColorArray([
		Color(1.0, 1.0, 1.0, 0.95),
		Color(0.90, 0.98, 1.0, 0.86),
		Color(0.64, 0.90, 0.96, 0.42),
		Color(0.46, 0.76, 0.86, 0.0),
	])
	_catlak_gaz_rampa = GradientTexture1D.new()
	_catlak_gaz_rampa.gradient = cg

	var fg := Gradient.new()
	fg.offsets = PackedFloat32Array([0.0, 0.08, 0.55, 1.0])
	fg.colors = PackedColorArray([
		Color(1.0, 1.0, 1.0, 0.0),
		Color(0.94, 0.99, 1.0, 0.90),
		Color(0.72, 0.88, 0.95, 0.48),
		Color(0.56, 0.78, 0.86, 0.0),
	])
	_firlatma_renk_rampa = GradientTexture1D.new()
	_firlatma_renk_rampa.gradient = fg

	var eg := Gradient.new()
	eg.offsets = PackedFloat32Array([0.0, 0.14, 0.65, 1.0])
	eg.colors = PackedColorArray([
		Color(0.92, 0.98, 1.0, 0.0),
		Color(0.86, 0.95, 0.99, 0.72),
		Color(0.64, 0.86, 0.94, 0.36),
		Color(0.50, 0.76, 0.86, 0.0),
	])
	_egzoz_renk_rampa = GradientTexture1D.new()
	_egzoz_renk_rampa.gradient = eg


## Konveks yarı-uzay düzlem kesimiyle kapalı manifold, keskin kenarlı, flat-shaded kırık çokyüzlü üretir.
func _kirik_sablon_uret(yari_kutu: Vector3, tohum: int) -> ArrayMesh:
	var r := RandomNumberGenerator.new()
	r.seed = tohum

	var sx := yari_kutu.x * 0.5
	var sy := yari_kutu.y * 0.5
	var sz := yari_kutu.z * 0.5

	var yuzler: Array = [
		[Vector3(-sx, -sy, sz), Vector3(sx, -sy, sz), Vector3(sx, sy, sz), Vector3(-sx, sy, sz)],
		[Vector3(sx, -sy, -sz), Vector3(-sx, -sy, -sz), Vector3(-sx, sy, -sz), Vector3(sx, sy, -sz)],
		[Vector3(sx, -sy, sz), Vector3(sx, -sy, -sz), Vector3(sx, sy, -sz), Vector3(sx, sy, sz)],
		[Vector3(-sx, -sy, -sz), Vector3(-sx, -sy, sz), Vector3(-sx, sy, sz), Vector3(-sx, sy, -sz)],
		[Vector3(-sx, sy, sz), Vector3(sx, sy, sz), Vector3(sx, sy, -sz), Vector3(-sx, sy, -sz)],
		[Vector3(-sx, -sy, -sz), Vector3(sx, -sy, -sz), Vector3(sx, -sy, sz), Vector3(-sx, -sy, sz)],
	]

	var kesim_sayisi := r.randi_range(8, 10)
	for _ci in kesim_sayisi:
		var n := Vector3(r.randf_range(-1.0, 1.0), r.randf_range(-1.0, 1.0), r.randf_range(-1.0, 1.0))
		if n.length_squared() < 1e-4:
			continue
		n = n.normalized()
		var max_p := -INF
		var min_p := INF
		for yuz in yuzler:
			for v in yuz:
				var proj: float = n.dot(v)
				if proj > max_p:
					max_p = proj
				if proj < min_p:
					min_p = proj
		if max_p - min_p < 0.08:
			continue
		var d := lerpf(min_p, max_p, r.randf_range(0.64, 0.86))
		yuzler = _yuzleri_duzlemle_kirp(yuzler, n, d)

	var merkez := Vector3.ZERO
	var kose_sayisi := 0
	for yuz in yuzler:
		for v in yuz:
			merkez += v
			kose_sayisi += 1
	if kose_sayisi > 0:
		merkez /= float(kose_sayisi)

	var max_r := 0.001
	for yuz in yuzler:
		for v in yuz:
			var vv: Vector3 = v
			var uzak: float = (vv - merkez).length()
			if uzak > max_r:
				max_r = uzak
	var norm_olcek := 0.5 / max_r

	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for yuz in yuzler:
		var n_kose: int = yuz.size()
		if n_kose < 3:
			continue
		var a: Vector3 = (yuz[0] - merkez) * norm_olcek
		for ti in range(1, n_kose - 1):
			var b: Vector3 = (yuz[ti] - merkez) * norm_olcek
			var c: Vector3 = (yuz[ti + 1] - merkez) * norm_olcek
			var geo_n := (c - a).cross(b - a)
			if geo_n.length_squared() < 1e-10:
				continue
			geo_n = geo_n.normalized()
			var ucgen_m := (a + b + c) * (1.0 / 3.0)
			if geo_n.dot(ucgen_m) < 0.0:
				var tmp := b
				b = c
				c = tmp
				geo_n = -geo_n
			st.set_normal(geo_n)
			st.set_uv(Vector2(0.0, 0.0))
			st.add_vertex(a)
			st.set_normal(geo_n)
			st.set_uv(Vector2(1.0, 0.0))
			st.add_vertex(b)
			st.set_normal(geo_n)
			st.set_uv(Vector2(0.5, 1.0))
			st.add_vertex(c)

	return st.commit()


func _yuzleri_duzlemle_kirp(yuzler: Array, n: Vector3, d: float) -> Array:
	var yeni_yuzler: Array = []
	var kapak_noktalari: Array[Vector3] = []
	const EPS := 1e-5

	for yuz in yuzler:
		var cikti: Array = []
		var m: int = yuz.size()
		if m < 3:
			continue
		for idx in m:
			var p1: Vector3 = yuz[idx]
			var p2: Vector3 = yuz[(idx + 1) % m]
			var d1 := n.dot(p1) - d
			var d2 := n.dot(p2) - d
			var ic1 := d1 <= EPS
			var ic2 := d2 <= EPS
			if ic1:
				cikti.append(p1)
			if ic1 != ic2:
				var payda := d1 - d2
				var t := clampf(d1 / payda, 0.0, 1.0) if absf(payda) > 1e-8 else 0.5
				var kesisim := p1.lerp(p2, t)
				cikti.append(kesisim)
				kapak_noktalari.append(kesisim)
		var temiz: Array = _tekrarli_noktalari_temizle(cikti)
		if temiz.size() >= 3:
			yeni_yuzler.append(temiz)

	var kapak_temiz := _tekrarli_noktalari_temizle(kapak_noktalari)
	if kapak_temiz.size() >= 3:
		var km := Vector3.ZERO
		for v in kapak_temiz:
			km += v
		km /= float(kapak_temiz.size())
		var ref_eksen := Vector3.UP if absf(n.dot(Vector3.UP)) < 0.9 else Vector3.RIGHT
		var u_eksen := ref_eksen.cross(n).normalized()
		var v_eksen := n.cross(u_eksen).normalized()
		var acili: Array = []
		for v in kapak_temiz:
			var dv: Vector3 = v - km
			acili.append([atan2(dv.dot(v_eksen), dv.dot(u_eksen)), v])
		acili.sort_custom(func(x: Array, y: Array) -> bool: return float(x[0]) < float(y[0]))
		var kapak_yuz: Array = []
		for oge in acili:
			kapak_yuz.append(oge[1])
		yeni_yuzler.append(kapak_yuz)

	return yeni_yuzler if yeni_yuzler.size() >= 4 else yuzler


func _tekrarli_noktalari_temizle(noktalar: Array) -> Array:
	var sonuc: Array = []
	for p in noktalar:
		var var_mi := false
		for s in sonuc:
			if (p - s).length_squared() < 1e-7:
				var_mi = true
				break
		if not var_mi:
			sonuc.append(p)
	return sonuc
