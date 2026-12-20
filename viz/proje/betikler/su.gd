extends Node3D
## Su (07 §2.2 `Su`): üst yüzey, alt yüzey ve kademe.
##
## Tam: kameranın çevresinde yoğun, dışa doğru seyrekleşen ızgara (yakın halkada 0,12 m;
## 07 §2.7: Δx ≤ λ_min/16, en kısa dalga 1,6 m), dalga geometrisi gölgelendiricide.
## Sade: tek düz düzlem (A2 §6), üstten bakışta tek derinlik örneği, alttan bakışta Godot sisi.
## Gök, güneş, zaman ve gürültü dokuları `gorsel_ortak.gd` üzerinden gelir (W5-viz-deniz).
## Ağ, ince aralığın katlarıyla kamerayı izler; böylece yakın köşeler dünyada aynı noktalara
## düşer (yüzey "yüzmez").

const Ortak := preload("res://betikler/gorsel_ortak.gd")
const INCE := 0.12          # yakın ağ aralığı (m)
const INCE_YARICAP := 80    # ince halkanın adım sayısı (≈ 9,6 m)
const ADIM_SAYISI := 180    # merkezden kenara adım
const BUYUME := 1.075       # ince halkanın dışında adım başına büyüme

var ust: MeshInstance3D
var alt: MeshInstance3D
var ust_malzeme: ShaderMaterial
var alt_malzeme: ShaderMaterial
var kademe := 0
## Sade kademede düz yüzeyin yüksekliği (m). A2 §6 sade kademede düz su ister ve dalga kümesi yine gelir; sim
## aracı dalgayla kaldırıp indirdiği için D = 0'da sabit duran düzlemde gövde suyun içinden geçer. Düzlem düz
## kalır, yüksekliği aracın bulunduğu noktadaki sim dalga yüksekliğine eşitlenir (ana.gd; W5-viz-son).
var duzlem_y := 0.0
var _deniz_agi: Mesh
var _havuz_agi: PlaneMesh
var _havuz_taban_y := -INF


func kur(a2: IdaA2Istemci, yeni_kademe: int) -> void:
	if kademe == yeni_kademe and ust != null:
		return
	kademe = yeni_kademe
	for c in get_children():
		remove_child(c)
		c.queue_free()
	ust = MeshInstance3D.new()
	ust.name = "Üst"
	alt = MeshInstance3D.new()
	alt.name = "Alt"
	ust.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	alt.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_havuz_agi = null
	_havuz_taban_y = -INF
	transform = Transform3D.IDENTITY
	var ag: Mesh
	if kademe == 2:
		ag = _izgara()
		ust_malzeme = ShaderMaterial.new()
		ust_malzeme.shader = load("res://golgelendiriciler/su_ust_tam.gdshader")
	else:
		# Sade: tek düz düzlem (A2 §6). Kenarı ufuk pusunun içinde kalır.
		var p := PlaneMesh.new()
		p.size = Vector2(12000.0, 12000.0)
		ag = p
		ust_malzeme = ShaderMaterial.new()
		ust_malzeme.shader = load("res://golgelendiriciler/su_ust_sade.gdshader")
	alt_malzeme = ShaderMaterial.new()
	alt_malzeme.shader = load("res://golgelendiriciler/su_alt.gdshader")
	alt_malzeme.set_shader_parameter("tam_ayrinti", kademe == 2)
	# Ortak dokular ve değerler (gök, güneş, zaman) bu kayıtla gelir; yeni kademede yeniden kurulur.
	Ortak.ayikla()
	Ortak.kaydet(ust_malzeme)
	Ortak.kaydet(alt_malzeme)
	_deniz_agi = ag
	ust.mesh = ag
	alt.mesh = ag
	ust.material_override = ust_malzeme
	alt.material_override = alt_malzeme
	# Dalga yer değiştirmesi ağın sınır kutusunu aşar; kırpılmasın.
	ust.custom_aabb = AABB(Vector3(-5000, -20, -5000), Vector3(10000, 40, 10000))
	alt.custom_aabb = ust.custom_aabb
	alt.visible = false
	add_child(ust)
	add_child(alt)
	a2.su_malzemesi_ekle(alt_malzeme)
	if kademe == 2:
		a2.su_malzemesi_ekle(ust_malzeme)


func optik(o: Dictionary, isik_olcegi: float) -> void:
	if ust_malzeme == null:
		return
	var bd := _v3(o.get("beta_d", [0.4, 0.08, 0.07]))
	var bb := _v3(o.get("beta_b", [0.3, 0.08, 0.06]))
	var bs := _v3(o.get("b_sonsuz", [0.01, 0.1, 0.16]))
	if kademe == 2:
		ust_malzeme.set_shader_parameter("beta_d", bd)
		ust_malzeme.set_shader_parameter("beta_b", bb)
		ust_malzeme.set_shader_parameter("b_sonsuz", bs)
		ust_malzeme.set_shader_parameter("isik_olcegi", isik_olcegi)
	else:
		ust_malzeme.set_shader_parameter("su_rengi", bs * isik_olcegi)
		ust_malzeme.set_shader_parameter("sonum", (bd.x + bd.y + bd.z) / 3.0)
		ust_malzeme.set_shader_parameter("sacilim", (bb.x + bb.y + bb.z) / 3.0)
	# Alttan yüzey yansıması: su_alt.gdshader kendi derinlik/açı aydınlığını ve kırılma parıltılarını
	# uygular; 0,55 kırpması olmadan tam B∞ bazını ver (çift kararmayı ve koyu tavan etkisini önler).
	alt_malzeme.set_shader_parameter("yansima_rengi", bs * isik_olcegi)


## Havuz düzlemini A7 örneğinin tabanından türet; uzunluk, genişlik ve yönelim modele aittir.
func havuzu_ayarla(taban: MeshInstance3D) -> void:
	if ust == null:
		return
	if taban == null:
		_havuz_agi = null
		_havuz_taban_y = -INF
		transform = Transform3D.IDENTITY
		ust.mesh = _deniz_agi
		alt.mesh = _deniz_agi
		return
	var kutu := taban.get_aabb()
	var merkez := taban.to_global(kutu.get_center())
	_havuz_taban_y = minf(taban.to_global(kutu.position).y, taban.to_global(kutu.end).y)
	transform = Transform3D(taban.global_basis, Vector3(merkez.x, 0.0, merkez.z))
	_havuz_agi = PlaneMesh.new()
	_havuz_agi.size = Vector2(kutu.size.x, kutu.size.z)
	if kademe == 2:
		_havuz_agi.subdivide_width = ceili(kutu.size.x / INCE)
		_havuz_agi.subdivide_depth = ceili(kutu.size.z / INCE)
	ust.position = Vector3.ZERO
	alt.position = Vector3.ZERO
	ust.mesh = _havuz_agi
	alt.mesh = _havuz_agi


func su_alaninda(kamera: Vector3) -> bool:
	if _havuz_agi == null:
		return true
	if kamera.y < _havuz_taban_y:
		return false
	var p := to_local(kamera)
	return absf(p.x) <= _havuz_agi.size.x * 0.5 and absf(p.z) <= _havuz_agi.size.y * 0.5


## ust_gorunur / alt_gorunur: yüzeyin üstten ve alttan görünüşü. Kamera su çizgisi bandındayken ikisi de açıktır
## (her pikselde yalnız biri çizilir: yüzler ters yöne bakar).
func kamerayi_izle(kamera: Vector3, ust_gorunur: bool, alt_gorunur: bool) -> void:
	if ust == null:
		return
	var y := duzlem_y if kademe != 2 else 0.0
	if _havuz_agi == null:
		var adim := INCE if kademe == 2 else 50.0
		ust.position = Vector3(snappedf(kamera.x, adim), y, snappedf(kamera.z, adim))
	else:
		ust.position = Vector3(0.0, y, 0.0)
	alt.position = ust.position
	ust.visible = ust_gorunur
	alt.visible = alt_gorunur


## Araç–su teması (kopuk.gd): yüzey gölgelendiricisine aracın yeri, yönü ve temas gücü.
func temas(merkez: Vector3, ileri: Vector2, hiz_yonu: Vector2, yari: Vector2, guc: float, hale: float = 1.0) -> void:
	if ust_malzeme == null:
		return
	ust_malzeme.set_shader_parameter("temas_gucu", guc)
	if guc > 0.0:
		ust_malzeme.set_shader_parameter("temas_merkezi", merkez)
		ust_malzeme.set_shader_parameter("temas_ekseni", Vector4(ileri.x, ileri.y, hiz_yonu.x, hiz_yonu.y))
		ust_malzeme.set_shader_parameter("temas_yari", yari)
		ust_malzeme.set_shader_parameter("temas_hale", hale)


static func _v3(a) -> Vector3:
	return Vector3(float(a[0]), float(a[1]), float(a[2]))


func _konum(i: int) -> float:
	var n := absi(i)
	var s: float
	if n <= INCE_YARICAP:
		s = INCE * n
	else:
		var k := n - INCE_YARICAP
		s = INCE * INCE_YARICAP + INCE * (pow(BUYUME, k) - 1.0) / (BUYUME - 1.0)
	return s if i >= 0 else -s


func _aralik(i: int) -> float:
	return absf(_konum(absi(i) + 1) - _konum(absi(i)))


func _izgara() -> ArrayMesh:
	var n := ADIM_SAYISI
	var genislik := 2 * n + 1
	var konum := PackedVector3Array()
	var uv2 := PackedVector2Array()
	var normal := PackedVector3Array()
	var indeks := PackedInt32Array()
	konum.resize(genislik * genislik)
	uv2.resize(genislik * genislik)
	normal.resize(genislik * genislik)
	var eksen := PackedFloat32Array()
	var aralik := PackedFloat32Array()
	eksen.resize(genislik)
	aralik.resize(genislik)
	for i in range(-n, n + 1):
		eksen[i + n] = _konum(i)
		aralik[i + n] = _aralik(i)
	for j in genislik:
		for i in genislik:
			var k := j * genislik + i
			konum[k] = Vector3(eksen[i], 0.0, eksen[j])
			uv2[k] = Vector2(maxf(aralik[i], aralik[j]), 0.0)
			normal[k] = Vector3.UP
	indeks.resize((genislik - 1) * (genislik - 1) * 6)
	var t := 0
	for j in genislik - 1:
		for i in genislik - 1:
			var a := j * genislik + i
			var b := a + 1
			var c := a + genislik
			var d := c + 1
			# Yukarıdan bakınca saat yönü (Godot ön yüz kabulü)
			indeks[t] = a
			indeks[t + 1] = b
			indeks[t + 2] = c
			indeks[t + 3] = b
			indeks[t + 4] = d
			indeks[t + 5] = c
			t += 6
	var diziler := []
	diziler.resize(Mesh.ARRAY_MAX)
	diziler[Mesh.ARRAY_VERTEX] = konum
	diziler[Mesh.ARRAY_NORMAL] = normal
	diziler[Mesh.ARRAY_TEX_UV2] = uv2
	diziler[Mesh.ARRAY_INDEX] = indeks
	var ag := ArrayMesh.new()
	ag.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, diziler)
	return ag
