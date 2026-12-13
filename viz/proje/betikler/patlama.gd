class_name PatlamaYoneticisi
extends Node3D
## Su altı zırh delici darbe, 3B kırılma/parçalanma ve kavitasyon efekt yöneticisi (yalnız çizim).
##
## A2 `isabet` sinyali geldiğinde `baslat(konum, normal, bagil_hiz)` çağrılır; prosedürel çok
## katmanlı su altı kırılma ve kavitasyon efekti doğurur (ikili doku dosyası yok; W5-K62):
##   1. 14–16 adet bağımsız 3B kırık gövde/kaya parçası (`MeshInstance3D` + prosedürel konveks
##      keskin kırık çokyüzlüler, gerçek PBR gölgeleme): karesel su direnci ve etkin yerçekimi ile
##      yarılarak fırlar, frenlenip ağır ağır dönerek deniz tabanına (`taban_derinligi_ayarla`)
##      sekmeden oturur; oturma anında ince dip tortu bulutu kaldırır (~18 s görünür).
##   2. Kısa yüksek basınç kavitasyon parlaması (~0,16 s, 0,14 → 0,85 m) + tam kademede kısa
##      buz-beyazı `OmniLight3D` ışık darbesi (~0,22 s, gölgesiz).
##   3. Jilet gibi ince hidrostatik şok dalga kabuğu (~0,30 s, `patlama_sok.gdshader`, 0,20 → 4,2 m).
##   4. Yoğun su altı kavitasyon & tortu bulutu (~4,8 s, `patlama_bulut.gdshader`, alpha-blend,
##      tam: 6 / sade: 3 katmanlı, 0,25 → 2,3 m açılıp ağır ağır yükselerek dağılır).
##   5. Zarif gümüş mikro-kabarcık perdesi (~4,5 s, `GPUParticles3D`, yüzeyi aşmaz).
##
## Ayrıca torpido tüpten çıktığında `firlatma_efekti(konum, ileri_yon)` ile basınçlı pnömatik
## kabarcık jeti ve ince kavitasyon halkası üretir.
##
## Fizik çekirdeğine dokunmaz; `a2.calisma_durumu() == 2` (duraklatıldı) iken tüm görsel hareket
## ve parçacıklar duraklar.

const PARLAMA_SURESI := 0.16
const ISIK_SURESI := 0.22
const SOK_SURESI := 0.30
const BULUT_SURESI := 4.8
const KABARCIK_SURESI := 4.5
const TOPLAM_OMUR := 18.0
const SONME_SURESI := 2.5
const TORTU_SURESI := 2.2
const FIRLATMA_HALKA_SURESI := 0.28
const FIRLATMA_OMUR := 1.85
const AZAMI_AKTIF := 8
const AZAMI_TORTU := 24
const AZAMI_FIRLATMA := 8

const PARLAMA_GOLGELENDIRICI := preload("res://golgelendiriciler/patlama_alev.gdshader")
const SOK_GOLGELENDIRICI := preload("res://golgelendiriciler/patlama_sok.gdshader")
const BULUT_GOLGELENDIRICI := preload("res://golgelendiriciler/patlama_bulut.gdshader")
const PARCACIK_GOLGELENDIRICI := preload("res://golgelendiriciler/parcacik.gdshader")

var a2: IdaA2Istemci
var _kademe := 1
var _beta_d := Vector3(0.42, 0.085, 0.07)
var _isik_olcegi := 1.0
var _yuzey_y := 0.0
var _taban_y := -6.0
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
var _kabarcik_renk_rampa: GradientTexture1D
var _iz_renk_rampa: GradientTexture1D
var _firlatma_renk_rampa: GradientTexture1D


func kur(kademe_bas: int, ortam_ver: Dictionary, a2_ref: IdaA2Istemci = null) -> void:
	_kademe = kademe_bas
	if a2_ref != null:
		a2 = a2_ref
	_rng.seed = 0x1DA07B31
	_paylasimli_kaynaklari_kur()
	ortam_guncelle(ortam_ver)


func ortam_guncelle(etkin_ortam: Dictionary) -> void:
	if etkin_ortam.has("beta_d"):
		var bd = etkin_ortam["beta_d"]
		if bd != null and bd.size() == 3:
			_beta_d = Vector3(float(bd[0]), float(bd[1]), float(bd[2]))
	_isik_olcegi = clampf(float(etkin_ortam.get("gunes_isinimi", 900.0)) / 900.0, 0.55, 1.35)
	var bs := Vector3(0.008, 0.10, 0.16)
	if etkin_ortam.has("b_sonsuz"):
		var b = etkin_ortam["b_sonsuz"]
		if b != null and b.size() == 3:
			bs = Vector3(float(b[0]), float(b[1]), float(b[2]))
	if _kabarcik_malzeme != null:
		_kabarcik_malzeme.set_shader_parameter(
			"parcacik_rengi", Vector3(0.76, 0.88, 0.93) * _isik_olcegi + bs * 0.45
		)
	for kayit in _aktif:
		var pm: ShaderMaterial = kayit.get("parlama_mat")
		if pm != null:
			pm.set_shader_parameter("beta_d", _beta_d)
		var sm: ShaderMaterial = kayit.get("sok_mat")
		if sm != null:
			sm.set_shader_parameter("beta_d", _beta_d)
		for b_kayit in kayit.get("bulutlar", []):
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
	for kayit in _aktif:
		for b_kayit in kayit.get("bulutlar", []):
			var bm: ShaderMaterial = b_kayit["mat"]
			bm.set_shader_parameter("yuzey_y", _yuzey_y)
	for t_kayit in _tortular:
		var tm: ShaderMaterial = t_kayit.get("mat")
		if tm != null:
			tm.set_shader_parameter("yuzey_y", _yuzey_y)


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
			pm.set_shader_parameter("hdr_gucu", 2.2 if tam else 1.45)
		var sm: ShaderMaterial = kayit.get("sok_mat")
		if sm != null:
			sm.set_shader_parameter("hdr_gucu", 1.75 if tam else 1.2)
		for p_kayit in kayit.get("parcalar", []):
			var m: MeshInstance3D = p_kayit["dugum"]
			if is_instance_valid(m):
				m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if tam else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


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


func baslat(konum: Vector3, normal: Vector3, bagil_hiz: Vector3) -> void:
	_paylasimli_kaynaklari_kur()
	while _aktif.size() >= AZAMI_AKTIF:
		var eski: Dictionary = _aktif.pop_front()
		var eski_kok: Node3D = eski.get("kok")
		if eski_kok != null and is_instance_valid(eski_kok):
			eski_kok.queue_free()

	_sayac += 1
	var tam := _kademe == 2
	var kok := Node3D.new()
	kok.name = "Patlama[%d]" % _sayac
	kok.position = konum
	add_child(kok)

	var darbe_yon := Vector3(0.0, 0.0, -1.0)
	if bagil_hiz.length_squared() > 1e-4:
		darbe_yon = bagil_hiz.normalized()
	elif normal.length_squared() > 1e-4:
		darbe_yon = -normal.normalized()

	var kure_ag: SphereMesh = _kure_tam if tam else _kure_sade

	# 1. Kısa yüksek basınç kavitasyon parlaması (0,16 s, 0,14 → 0,85 m) + tamda buz-beyazı OmniLight3D.
	var parlama := MeshInstance3D.new()
	parlama.name = "KavitasyonParlama"
	parlama.mesh = kure_ag
	parlama.scale = Vector3.ONE * 0.14
	parlama.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var parlama_mat := ShaderMaterial.new()
	parlama_mat.shader = PARLAMA_GOLGELENDIRICI
	parlama_mat.render_priority = 106
	parlama_mat.set_shader_parameter("ilerleme", 0.0)
	parlama_mat.set_shader_parameter("beta_d", _beta_d)
	parlama_mat.set_shader_parameter("hdr_gucu", 2.2 if tam else 1.45)
	parlama_mat.set_shader_parameter("tohum", float(_sayac) * 2.71)
	parlama.material_override = parlama_mat
	kok.add_child(parlama)

	var isik: OmniLight3D = null
	if tam:
		isik = OmniLight3D.new()
		isik.name = "KavitasyonIşığı"
		isik.light_color = Color(0.85, 0.94, 1.0)
		isik.light_energy = 12.0
		isik.omni_range = 14.0
		isik.omni_attenuation = 1.4
		isik.shadow_enabled = false
		kok.add_child(isik)

	# 2. Jilet gibi ince hidrostatik şok dalga kabuğu (0,30 s, 0,20 → 4,2 m).
	var sok := MeshInstance3D.new()
	sok.name = "ŞokDalgası"
	sok.mesh = kure_ag
	sok.scale = Vector3.ONE * 0.20
	sok.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var sok_mat := ShaderMaterial.new()
	sok_mat.shader = SOK_GOLGELENDIRICI
	sok_mat.render_priority = 105
	sok_mat.set_shader_parameter("ilerleme", 0.0)
	sok_mat.set_shader_parameter("beta_d", _beta_d)
	sok_mat.set_shader_parameter("hdr_gucu", 1.75 if tam else 1.2)
	sok.material_override = sok_mat
	kok.add_child(sok)

	# 3. Yoğun su altı kavitasyon & tortu bulutu (4,8 s, alpha-blend, tam: 6 / sade: 3 katman).
	var bulutlar: Array[Dictionary] = []
	var bulut_sayisi := 6 if tam else 3
	for bi in bulut_sayisi:
		var b_orani := float(bi) / float(maxi(bulut_sayisi - 1, 1))
		var b_dugum := MeshInstance3D.new()
		b_dugum.name = "KavitasyonBulut_%d" % bi
		b_dugum.mesh = kure_ag
		b_dugum.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var aci := float(bi) * 2.399963 + float(_sayac) * 0.7
		var ofset_r := 0.06 + b_orani * 0.24
		var b_ofset := Vector3(cos(aci) * ofset_r, _rng.randf_range(-0.10, 0.14), sin(aci) * ofset_r)
		b_ofset += darbe_yon * _rng.randf_range(-0.08, 0.34)
		b_dugum.position = b_ofset
		var bas_r := lerpf(0.22, 0.30, b_orani)
		var son_r := lerpf(1.75, 2.35, b_orani)
		b_dugum.scale = Vector3.ONE * bas_r
		var b_mat := ShaderMaterial.new()
		b_mat.shader = BULUT_GOLGELENDIRICI
		b_mat.render_priority = 104
		b_mat.set_shader_parameter("ilerleme", 0.0)
		b_mat.set_shader_parameter("beta_d", _beta_d)
		b_mat.set_shader_parameter("tohum", float(_sayac) * 4.13 + float(bi) * 1.91)
		b_mat.set_shader_parameter("ic_renk", Vector3(0.28, 0.36, 0.40).lerp(Vector3(0.38, 0.48, 0.54), b_orani * 0.45))
		b_mat.set_shader_parameter("dis_renk", Vector3(0.68, 0.80, 0.86))
		b_mat.set_shader_parameter("yogunluk", lerpf(0.64, 0.38, b_orani) if tam else lerpf(0.72, 0.48, b_orani))
		b_mat.set_shader_parameter("isik_olcegi", _isik_olcegi)
		b_mat.set_shader_parameter("yuzey_y", _yuzey_y)
		b_dugum.material_override = b_mat
		kok.add_child(b_dugum)
		bulutlar.append({
			"dugum": b_dugum,
			"mat": b_mat,
			"bas_r": bas_r,
			"son_r": son_r,
			"sure": BULUT_SURESI * _rng.randf_range(0.86, 1.05),
			"gecikme": b_orani * 0.14,
			"yukselis": Vector3(
				_rng.randf_range(-0.08, 0.08),
				_rng.randf_range(0.18, 0.36),
				_rng.randf_range(-0.08, 0.08)
			) + darbe_yon * _rng.randf_range(0.12, 0.38),
			"bas_pos": b_ofset,
		})

	# 4. Zarif gümüş mikro-kabarcık perdesi (4,5 s, GPUParticles3D, yüzeyi aşmaz).
	var kabarcik := GPUParticles3D.new()
	kabarcik.name = "MikroKabarcıkPerdesi"
	kabarcik.amount = 200 if tam else 65
	kabarcik.lifetime = KABARCIK_SURESI
	kabarcik.one_shot = true
	kabarcik.explosiveness = 0.86
	kabarcik.randomness = 0.48
	kabarcik.local_coords = false
	kabarcik.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	kabarcik.visibility_aabb = AABB(Vector3(-8.0, -4.0, -8.0), Vector3(16.0, 14.0, 16.0))
	var km := ParticleProcessMaterial.new()
	km.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	km.emission_sphere_radius = 0.36
	km.direction = (darbe_yon * 0.45 + Vector3(0.0, 0.55, 0.0)).normalized()
	km.spread = 155.0
	km.initial_velocity_min = 0.9
	km.initial_velocity_max = 3.2
	km.gravity = Vector3(0.0, 0.72, 0.0)
	km.damping_min = 2.4
	km.damping_max = 4.2
	km.scale_min = 0.015
	km.scale_max = 0.065
	km.color_ramp = _kabarcik_renk_rampa
	kabarcik.process_material = km
	kabarcik.draw_pass_1 = _kabarcik_dortgen
	kabarcik.emitting = true
	kok.add_child(kabarcik)

	# 5. 14–16 adet bağımsız 3B kırık gövde/kaya parçası (PBR, flat-shaded, su altı kinematiği).
	var parca_sayisi := 15 if tam else 14
	var parcalar: Array[Dictionary] = []
	var izli_hedef := 6 if tam else 4
	var kabuk_sayisi := 5 if parca_sayisi == 14 else 6
	var hiz_bonus := clampf(bagil_hiz.length() * 0.08, 0.0, 0.75)

	# Parça boyutlarını önceden seçip en büyük 5–6 parçaya gümüş mikro-kabarcık izi verelim.
	var boyutlar: Array[float] = []
	for pi in parca_sayisi:
		var t_boy := float(pi) / float(maxi(parca_sayisi - 1, 1))
		var cap := lerpf(0.29, 0.11, pow(t_boy, 0.85)) * _rng.randf_range(0.92, 1.06)
		boyutlar.append(clampf(cap, 0.11, 0.30))

	for pi in parca_sayisi:
		var cap: float = boyutlar[pi]
		var sablon_idx := (pi + _sayac) % _kirik_sablonlar.size()
		var p_dugum := MeshInstance3D.new()
		p_dugum.name = "KırıkParça_%02d" % pi
		p_dugum.mesh = _kirik_sablonlar[sablon_idx]
		p_dugum.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if tam else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

		if pi < kabuk_sayisi:
			p_dugum.material_override = _parca_malzemeler_kabuk[pi % _parca_malzemeler_kabuk.size()]
		else:
			p_dugum.material_override = _parca_malzemeler_ic[(pi - kabuk_sayisi) % _parca_malzemeler_ic.size()]

		# Fibonacci küresi + sapma: bir kayayı yarıp dağılmış gibi dengeli 3B kırılma açılışı.
		var altin_aci := 2.39996323
		var y_fib := 1.0 - (2.0 * (float(pi) + 0.5) / float(parca_sayisi))
		var r_fib := sqrt(maxf(0.0, 1.0 - y_fib * y_fib))
		var theta := altin_aci * float(pi) + float(_sayac) * 1.13 + _rng.randf_range(-0.35, 0.35)
		var isinsal := Vector3(cos(theta) * r_fib, y_fib + _rng.randf_range(-0.22, 0.25), sin(theta) * r_fib).normalized()

		var bas_pos := isinsal * _rng.randf_range(0.06, 0.18)
		var olcek_vec := Vector3(
			cap * _rng.randf_range(0.88, 1.18),
			cap * _rng.randf_range(0.76, 1.12),
			cap * _rng.randf_range(0.88, 1.18)
		)
		p_dugum.position = bas_pos
		p_dugum.basis = Basis.from_euler(Vector3(
			_rng.randf_range(-PI, PI),
			_rng.randf_range(-PI, PI),
			_rng.randf_range(-PI, PI)
		)).scaled_local(olcek_vec)
		kok.add_child(p_dugum)

		var iz_p: GPUParticles3D = null
		if pi < izli_hedef:
			iz_p = _parca_kabarcik_izi_olustur(tam)
			p_dugum.add_child(iz_p)

		var hiz := (
			isinsal * _rng.randf_range(1.6, 4.2)
			+ darbe_yon * (_rng.randf_range(1.2, 3.0) + hiz_bonus)
			+ Vector3(0.0, _rng.randf_range(0.1, 0.8), 0.0)
		)
		var omega_eksen := Vector3(
			_rng.randf_range(-1.0, 1.0),
			_rng.randf_range(-1.0, 1.0),
			_rng.randf_range(-1.0, 1.0)
		)
		if omega_eksen.length_squared() < 1e-4:
			omega_eksen = Vector3.UP
		else:
			omega_eksen = omega_eksen.normalized()

		parcalar.append({
			"dugum": p_dugum,
			"pos": bas_pos,
			"hiz": hiz,
			"omega_eksen": omega_eksen,
			"omega_hiz": _rng.randf_range(2.5, 7.5),
			"k_drag": _rng.randf_range(1.5, 2.6),
			"g_etkin": _rng.randf_range(1.6, 2.4),
			"yaricap": cap * 0.42,
			"bas_olcek": olcek_vec,
			"oturdu": false,
			"iz": iz_p,
		})

	_aktif.append({
		"kok": kok,
		"yas": 0.0,
		"parlama": parlama,
		"parlama_mat": parlama_mat,
		"sok": sok,
		"sok_mat": sok_mat,
		"isik": isik,
		"bulutlar": bulutlar,
		"kabarcik": kabarcik,
		"parcalar": parcalar,
	})


## Torpido tüpten çıktığı anda basınçlı pnömatik hava/kabarcık jeti ve ince kavitasyon halkası üretir.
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

	# 1. Tüp ağzından ileri-dışa konik basınçlı kabarcık püskürmesi (~0,45 s ana jet, 1,6 s dağılma).
	var jet := GPUParticles3D.new()
	jet.name = "PnömatikJet"
	jet.amount = 70 if tam else 24
	jet.lifetime = 1.45
	jet.one_shot = true
	jet.explosiveness = 0.88
	jet.randomness = 0.38
	jet.local_coords = false
	jet.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	jet.visibility_aabb = AABB(Vector3(-4.0, -3.0, -4.0), Vector3(8.0, 8.0, 8.0))
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
	pm.emission_ring_axis = Vector3(0.0, 0.0, 1.0)
	pm.emission_ring_radius = 0.045
	pm.emission_ring_inner_radius = 0.012
	pm.emission_ring_height = 0.03
	pm.direction = Vector3(0.0, 0.0, -1.0)
	pm.spread = 34.0
	pm.initial_velocity_min = 1.6
	pm.initial_velocity_max = 4.2
	pm.gravity = Vector3(0.0, 0.62, 0.0)
	pm.damping_min = 3.2
	pm.damping_max = 5.0
	pm.scale_min = 0.014
	pm.scale_max = 0.052
	pm.color_ramp = _firlatma_renk_rampa
	jet.process_material = pm
	jet.draw_pass_1 = _kabarcik_dortgen
	jet.emitting = true
	kok.add_child(jet)

	# 2. Tüp ağzında küçük ince basınç/kavitasyon halkası (~0,28 s).
	var halka := MeshInstance3D.new()
	halka.name = "FırlatmaHalkası"
	halka.mesh = _kure_sade
	halka.scale = Vector3(0.06, 0.06, 0.02)
	halka.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var halka_mat := ShaderMaterial.new()
	halka_mat.shader = SOK_GOLGELENDIRICI
	halka_mat.render_priority = 105
	halka_mat.set_shader_parameter("ilerleme", 0.0)
	halka_mat.set_shader_parameter("beta_d", _beta_d)
	halka_mat.set_shader_parameter("hdr_gucu", 1.25 if tam else 0.90)
	halka.material_override = halka_mat
	kok.add_child(halka)

	_firlatmalar.append({
		"kok": kok,
		"yas": 0.0,
		"jet": jet,
		"halka": halka,
		"halka_mat": halka_mat,
	})


## Test ve tanılama amaçlı: aktif patlamalardaki parça ve tabana oturma sayısını döndürür.
func aktif_parca_ozeti() -> Dictionary:
	var toplam := 0
	var oturan := 0
	for kayit in _aktif:
		for p in kayit.get("parcalar", []):
			toplam += 1
			if bool(p["oturdu"]):
				oturan += 1
	return {
		"patlama_sayisi": _aktif.size(),
		"parca_sayisi": toplam,
		"oturan_sayisi": oturan,
		"tortu_sayisi": _tortular.size(),
		"firlatma_sayisi": _firlatmalar.size(),
	}


func _process(delta: float) -> void:
	if _aktif.is_empty() and _tortular.is_empty() and _firlatmalar.is_empty():
		return
	var duraklatildi := a2 != null and a2.calisma_durumu() == 2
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

		var kabarcik: GPUParticles3D = k["kabarcik"]
		if is_instance_valid(kabarcik):
			kabarcik.speed_scale = hiz_olcegi

		var parcalar: Array = k["parcalar"]
		for p in parcalar:
			var iz_p: GPUParticles3D = p["iz"]
			if iz_p != null and is_instance_valid(iz_p):
				iz_p.speed_scale = hiz_olcegi

		if duraklatildi:
			i -= 1
			continue

		var yas := float(k["yas"]) + dt
		k["yas"] = yas

		# 1. Kavitasyon parlaması (0,16 s, 0,14 → 0,85 m).
		var parlama: MeshInstance3D = k["parlama"]
		var parlama_mat: ShaderMaterial = k["parlama_mat"]
		if yas < PARLAMA_SURESI:
			var pp := clampf(yas / PARLAMA_SURESI, 0.0, 1.0)
			var polcek := lerpf(0.14, 0.85, 1.0 - pow(1.0 - pp, 2.4))
			parlama.scale = Vector3.ONE * polcek
			parlama_mat.set_shader_parameter("ilerleme", pp)
		elif parlama.visible:
			parlama.visible = false

		# 1b. Kısa buz-beyazı OmniLight3D darbesi (0,22 s, 12,0 → 0,0).
		var isik: OmniLight3D = k["isik"]
		if isik != null and is_instance_valid(isik):
			if yas < ISIK_SURESI and _kademe == 2:
				var pi := clampf(yas / ISIK_SURESI, 0.0, 1.0)
				isik.light_energy = 12.0 * pow(1.0 - pi, 2.0)
			elif isik.visible:
				isik.visible = false

		# 2. Hidrostatik şok dalgası (0,30 s, 0,20 → 4,2 m).
		var sok: MeshInstance3D = k["sok"]
		var sok_mat: ShaderMaterial = k["sok_mat"]
		if yas < SOK_SURESI:
			var ps := clampf(yas / SOK_SURESI, 0.0, 1.0)
			var solcek := lerpf(0.20, 4.2, pow(ps, 0.62))
			sok.scale = Vector3.ONE * solcek
			sok_mat.set_shader_parameter("ilerleme", ps)
		elif sok.visible:
			sok.visible = false

		# 3. Çok katmanlı alpha-blend su altı kavitasyon & tortu bulutu (4,8 s).
		for b_kayit in k["bulutlar"]:
			var b_dugum: MeshInstance3D = b_kayit["dugum"]
			var b_mat: ShaderMaterial = b_kayit["mat"]
			var b_yas := yas - float(b_kayit["gecikme"])
			var b_sure := float(b_kayit["sure"])
			if b_yas <= 0.0:
				b_dugum.visible = false
			elif b_yas < b_sure:
				b_dugum.visible = true
				var pb := clampf(b_yas / b_sure, 0.0, 1.0)
				var acilis := 1.0 - pow(1.0 - pb, 2.8)
				var r := lerpf(float(b_kayit["bas_r"]), float(b_kayit["son_r"]), acilis)
				b_dugum.scale = Vector3(r * 1.08, r * 0.94, r * 1.04)
				var yukselis: Vector3 = b_kayit["yukselis"]
				var bas_p: Vector3 = b_kayit["bas_pos"]
				var yeni_p := bas_p + yukselis * (b_yas * (1.0 - 0.35 * pb))
				var azami_yerel_y := (_yuzey_y - kok.position.y) - r * 0.35
				if yeni_p.y > azami_yerel_y:
					yeni_p.y = azami_yerel_y
				b_dugum.position = yeni_p
				b_mat.set_shader_parameter("ilerleme", pb)
			elif b_dugum.visible:
				b_dugum.visible = false

		# 4. Bağımsız 3B kırık parçaların su altı kinematiği ve tabana oturması.
		var yerel_taban_y := _taban_y - kok.position.y
		var yerel_yuzey_y := _yuzey_y - kok.position.y
		var sonme_orani := 1.0
		if yas > TOPLAM_OMUR - SONME_SURESI:
			sonme_orani = clampf((TOPLAM_OMUR - yas) / SONME_SURESI, 0.0, 1.0)
			sonme_orani = sonme_orani * sonme_orani * (3.0 - 2.0 * sonme_orani)

		var acisal_sonum := exp(-1.4 * dt)
		for p in parcalar:
			var p_dugum: MeshInstance3D = p["dugum"]
			if not is_instance_valid(p_dugum):
				continue
			var yaricap: float = p["yaricap"]
			if not bool(p["oturdu"]):
				var v: Vector3 = p["hiz"]
				var k_drag: float = p["k_drag"]
				var g_etkin: float = p["g_etkin"]
				var v_boy := v.length()
				var ivme := -k_drag * v_boy * v + Vector3(0.0, -g_etkin, 0.0)
				v += ivme * dt
				var pos: Vector3 = p["pos"] + v * dt

				# Su yüzeyini aşmasın.
				if pos.y > yerel_yuzey_y - yaricap:
					pos.y = yerel_yuzey_y - yaricap
					if v.y > 0.0:
						v.y = -v.y * 0.15

				# Deniz tabanına sekmeden ağırça oturma + ince dip tortu bulutu.
				var oturma_y := yerel_taban_y + yaricap
				if pos.y <= oturma_y:
					pos.y = oturma_y
					p["pos"] = pos
					p["hiz"] = Vector3.ZERO
					p["omega_hiz"] = 0.0
					p["oturdu"] = true
					p_dugum.position = pos
					var iz_p: GPUParticles3D = p["iz"]
					if iz_p != null and is_instance_valid(iz_p):
						iz_p.emitting = false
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
			var acilis := 1.0 - pow(1.0 - p, 2.4)
			var r := lerpf(float(t_kayit["bas_r"]), float(t_kayit["son_r"]), acilis)
			dugum.scale = Vector3(r * 1.35, r * 0.55, r * 1.35)
			dugum.position.y += dt * 0.07 * (1.0 - p)
			var mat: ShaderMaterial = t_kayit["mat"]
			mat.set_shader_parameter("ilerleme", p)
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
		if duraklatildi:
			i -= 1
			continue
		var yas := float(f["yas"]) + dt
		f["yas"] = yas
		var halka: MeshInstance3D = f["halka"]
		var halka_mat: ShaderMaterial = f["halka_mat"]
		if yas < FIRLATMA_HALKA_SURESI:
			var ph := clampf(yas / FIRLATMA_HALKA_SURESI, 0.0, 1.0)
			var r := lerpf(0.06, 0.56, pow(ph, 0.65))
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
	var bas_r := maxf(0.10, yaricap * 1.1)
	var son_r := clampf(yaricap * 4.8, 0.36, 0.68)
	tortu.scale = Vector3(bas_r * 1.35, bas_r * 0.55, bas_r * 1.35)
	tortu.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var mat := ShaderMaterial.new()
	mat.shader = BULUT_GOLGELENDIRICI
	mat.render_priority = 103
	mat.set_shader_parameter("ilerleme", 0.0)
	mat.set_shader_parameter("beta_d", _beta_d)
	mat.set_shader_parameter("tohum", _rng.randf_range(0.0, 40.0))
	mat.set_shader_parameter("ic_renk", Vector3(0.30, 0.29, 0.24))
	mat.set_shader_parameter("dis_renk", Vector3(0.48, 0.47, 0.41))
	mat.set_shader_parameter("yogunluk", 0.46 if _kademe == 2 else 0.34)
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
	})


func _parca_kabarcik_izi_olustur(tam: bool) -> GPUParticles3D:
	var iz := GPUParticles3D.new()
	iz.name = "ParçaKabarcıkİzi"
	iz.amount = 18 if tam else 8
	iz.lifetime = 1.35
	iz.randomness = 0.40
	iz.local_coords = false
	iz.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	iz.visibility_aabb = AABB(Vector3(-4.0, -6.0, -4.0), Vector3(8.0, 12.0, 8.0))
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	pm.emission_sphere_radius = 0.04
	pm.direction = Vector3(0.0, 1.0, 0.0)
	pm.spread = 45.0
	pm.initial_velocity_min = 0.04
	pm.initial_velocity_max = 0.22
	pm.gravity = Vector3(0.0, 0.38, 0.0)
	pm.damping_min = 1.2
	pm.damping_max = 2.0
	pm.scale_min = 0.008
	pm.scale_max = 0.024
	pm.color_ramp = _iz_renk_rampa
	iz.process_material = pm
	iz.draw_pass_1 = _kabarcik_dortgen
	iz.emitting = true
	return iz


func _paylasimli_kaynaklari_kur() -> void:
	if _kure_tam != null:
		return
	_kure_tam = SphereMesh.new()
	_kure_tam.radius = 1.0
	_kure_tam.height = 2.0
	_kure_tam.radial_segments = 24
	_kure_tam.rings = 16

	_kure_sade = SphereMesh.new()
	_kure_sade.radius = 1.0
	_kure_sade.height = 2.0
	_kure_sade.radial_segments = 14
	_kure_sade.rings = 10

	# 6 farklı düzensiz, keskin kırık kenarlı, düz-yüzeyli (flat-shaded) çokyüzlü şablonu.
	var kutu_oranlari := [
		Vector3(1.28, 0.36, 0.94),   # yassı zırh/kabuk kırığı
		Vector3(1.00, 0.88, 0.92),   # köşeli kaya-metal blok
		Vector3(1.32, 0.56, 0.68),   # kama biçimli yarık parça
		Vector3(1.12, 0.42, 1.08),   # geniş kırık levha
		Vector3(0.86, 0.96, 0.78),   # dikey keskin çekirdek blok
		Vector3(1.22, 0.66, 0.82),   # düzensiz taş-metal parça
	]
	for si in kutu_oranlari.size():
		_kirik_sablonlar.append(_kirik_sablon_uret(kutu_oranlari[si], 1007 + si * 313))

	# Gerçekçi PBR malzemeler (eklemeli neon glow yok).
	var mat_turuncu := StandardMaterial3D.new()
	mat_turuncu.albedo_color = Color(0.76, 0.28, 0.08)
	mat_turuncu.roughness = 0.58
	mat_turuncu.metallic = 0.18
	mat_turuncu.cull_mode = BaseMaterial3D.CULL_DISABLED

	var mat_beyaz := StandardMaterial3D.new()
	mat_beyaz.albedo_color = Color(0.78, 0.80, 0.78)
	mat_beyaz.roughness = 0.60
	mat_beyaz.metallic = 0.15
	mat_beyaz.cull_mode = BaseMaterial3D.CULL_DISABLED

	var mat_antrasit := StandardMaterial3D.new()
	mat_antrasit.albedo_color = Color(0.14, 0.15, 0.16)
	mat_antrasit.roughness = 0.78
	mat_antrasit.metallic = 0.42
	mat_antrasit.cull_mode = BaseMaterial3D.CULL_DISABLED

	var mat_kaya := StandardMaterial3D.new()
	mat_kaya.albedo_color = Color(0.20, 0.22, 0.24)
	mat_kaya.roughness = 0.84
	mat_kaya.metallic = 0.20
	mat_kaya.cull_mode = BaseMaterial3D.CULL_DISABLED

	_parca_malzemeler_kabuk = [mat_turuncu, mat_beyaz, mat_turuncu]
	_parca_malzemeler_ic = [mat_antrasit, mat_kaya]

	_kabarcik_malzeme = ShaderMaterial.new()
	_kabarcik_malzeme.shader = PARCACIK_GOLGELENDIRICI
	_kabarcik_malzeme.render_priority = 107
	_kabarcik_malzeme.set_shader_parameter("parcacik_rengi", Vector3(0.78, 0.90, 0.95))
	_kabarcik_malzeme.set_shader_parameter("gorunurluk", 0.78)
	_kabarcik_malzeme.set_shader_parameter("yuzey_y", _yuzey_y)
	_kabarcik_malzeme.set_shader_parameter("menzil", 70.0)

	_kabarcik_dortgen = QuadMesh.new()
	_kabarcik_dortgen.size = Vector2(1.0, 1.0)
	_kabarcik_dortgen.material = _kabarcik_malzeme

	var kg := Gradient.new()
	kg.offsets = PackedFloat32Array([0.0, 0.10, 0.62, 1.0])
	kg.colors = PackedColorArray([
		Color(0.95, 0.98, 1.0, 0.0),
		Color(0.90, 0.96, 1.0, 0.82),
		Color(0.72, 0.86, 0.94, 0.46),
		Color(0.58, 0.78, 0.88, 0.0),
	])
	_kabarcik_renk_rampa = GradientTexture1D.new()
	_kabarcik_renk_rampa.gradient = kg

	var ig := Gradient.new()
	ig.offsets = PackedFloat32Array([0.0, 0.18, 0.75, 1.0])
	ig.colors = PackedColorArray([
		Color(0.92, 0.96, 0.98, 0.0),
		Color(0.84, 0.92, 0.96, 0.56),
		Color(0.68, 0.82, 0.88, 0.24),
		Color(0.56, 0.74, 0.82, 0.0),
	])
	_iz_renk_rampa = GradientTexture1D.new()
	_iz_renk_rampa.gradient = ig

	var fg := Gradient.new()
	fg.offsets = PackedFloat32Array([0.0, 0.08, 0.55, 1.0])
	fg.colors = PackedColorArray([
		Color(1.0, 1.0, 1.0, 0.0),
		Color(0.94, 0.98, 1.0, 0.90),
		Color(0.74, 0.88, 0.94, 0.48),
		Color(0.58, 0.78, 0.86, 0.0),
	])
	_firlatma_renk_rampa = GradientTexture1D.new()
	_firlatma_renk_rampa.gradient = fg


## Konveks yarı-uzay düzlem kesimiyle kapalı manifold, keskin kenarlı, flat-shaded kırık çokyüzlü üretir.
func _kirik_sablon_uret(yari_kutu: Vector3, tohum: int) -> ArrayMesh:
	var r := RandomNumberGenerator.new()
	r.seed = tohum

	var sx := yari_kutu.x * 0.5
	var sy := yari_kutu.y * 0.5
	var sz := yari_kutu.z * 0.5

	# Başlangıç prizmasının 6 dışa bakan yüzü (saat yönü tersi dış normal düzeni).
	var yuzler: Array = [
		[Vector3(-sx, -sy, sz), Vector3(sx, -sy, sz), Vector3(sx, sy, sz), Vector3(-sx, sy, sz)],
		[Vector3(sx, -sy, -sz), Vector3(-sx, -sy, -sz), Vector3(-sx, sy, -sz), Vector3(sx, sy, -sz)],
		[Vector3(sx, -sy, sz), Vector3(sx, -sy, -sz), Vector3(sx, sy, -sz), Vector3(sx, sy, sz)],
		[Vector3(-sx, -sy, -sz), Vector3(-sx, -sy, sz), Vector3(-sx, sy, sz), Vector3(-sx, sy, -sz)],
		[Vector3(-sx, sy, sz), Vector3(sx, sy, sz), Vector3(sx, sy, -sz), Vector3(-sx, sy, -sz)],
		[Vector3(-sx, -sy, -sz), Vector3(sx, -sy, -sz), Vector3(sx, -sy, sz), Vector3(-sx, -sy, sz)],
	]

	# 8–10 kesme düzlemi ile konveks yontma (n · p <= d).
	var kesim_sayisi := r.randi_range(8, 10)
	for _ci in kesim_sayisi:
		var n := Vector3(r.randf_range(-1.0, 1.0), r.randf_range(-1.0, 1.0), r.randf_range(-1.0, 1.0))
		if n.length_squared() < 1e-4:
			continue
		n = n.normalized()
		# Destek uzaklığını mevcut köşelerden ölç ki şekli aşırı küçültmesin ama keskin pah/yarık açsın.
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

	# Ağırlık merkezini orijine taşı ve en büyük yarıçapı 0,5 m'ye normalize et (çap ≈ 1,0 m).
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
			# Godot'da ön yüz saat yönüdür (CW): (c - a).cross(b - a) dışa bakan normaldir.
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

	# Kesit yüzeyini kapat (yeni keskin kırık düzlem yüzü).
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
