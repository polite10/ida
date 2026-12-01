extends Node3D
## Araç–su teması (W5-viz-son; yalnız çizim): temas köpüğünün gücü, yüzeydeki iz şeridi ve dalış/çıkış halkası.
##
## Girdi yalnız A2'den gelen çizilen araç pozu (konum, baş yönü), operatör sim zamanı ve yüzey yüksekliğidir
## (A2 dalga kümesi). Hız, pozun sim zamanına göre farkından bulunur; A2'de itici, devir ya da köpük alanı yoktur
## ve kullanılmaz. Fizikte karşılığı olmayan bir etkileşim eklenmez: köpük aracı etkilemez, yalnız görünür.
##
## - Temas gücü: gövde su çizgisini keserken (batıklık gövdenin üst ve alt sınırı arasında) yatay hız ve su
##   çizgisine göre dikey hızla büyür; araç durunca ya da tümüyle dalınca sıfırdır. Su yüzeyi gölgelendiricisi
##   (`su_isik.gdshaderinc` `temas_kopugu`) bununla gövdenin çevresine köpük çizer.
## - İz: aracın geçtiği noktalar (sim zamanı damgalı) şerit olarak yüzeye serilir; uzunluğu hız × ömür kadardır,
##   dönüşte eğrilir, yaşlandıkça genişler ve solar.
## - Halka: gövdenin üstü su çizgisinden geçtiğinde (dalış ya da çıkış) o noktada kısa süreli yüzey bozulması;
##   dalgayla su çizgisinde gidip gelen gövde halkayı yeniden doğurmaz (iki eşikli durum).
## Zamanlar sim zamanıdır: duraklatmada donar, sıfırlamada ya da zaman geri gidince temizlenir.

const Ortak := preload("res://betikler/gorsel_ortak.gd")
const NOKTA_ARALIGI := 0.05   # m; iz noktaları arası yol
const IZ_OMRU := 3.5          # s (sim)
const AZAMI_NOKTA := 90
const HALKA_SURESI := 3.0     # s (sim)
const HALKA_YARICAPI := 2.0   # m
const YUKSELTI := 0.012       # m; şerit ve halka yüzeyin bu kadar üstünde (yüzeyle çakışıp titremesin)

var temas_gucu := 0.0
var temas_hale := 1.0              # ayak izi halesinin payı: araç yüzerken 1, gövdenin üstü su çizgisine indikçe 0
var ileri_xz := Vector2(0.0, -1.0)
var hiz_yonu_xz := Vector2.ZERO
var merkez := Vector3(0.0, -1000.0, 0.0)
var yari := Vector2(0.235, 0.29)   # gövdenin yarı boyu ve yarı eni (A7 sınır kutusundan; `olculer`)
var ust := 0.24                    # REF'in üstünde kalan gövde yüksekliği (m)
var alt := 0.145                   # REF'in altında kalan gövde yüksekliği (m)
var batiklik := 0.0                # REF'in yerel su yüzeyinin altındaki derinliği (m; tanı için)
var yatay_hiz := 0.0               # m/s (tanı için)

var _noktalar: Array = []          # [x, z, t, güç] (eskiden yeniye)
var _iz_ag: ImmediateMesh
var _iz: MeshInstance3D
var _halka: MeshInstance3D
var _halka_malzeme: ShaderMaterial
var _halka_t0 := -1e9
var _halka_konum := Vector2.ZERO
var _son_t := 0.0
var _son_konum := Vector3.ZERO
var _hiz := Vector3.ZERO
var _batma_hizi := 0.0
var _hazir := false
var _yuzey_durumu := 0             # +1 yüzeyde, −1 dalmış, 0 belirsiz (başlangıç ya da çıkış halkası doğduktan sonra)


func _ready() -> void:
	_iz_ag = ImmediateMesh.new()
	_iz = MeshInstance3D.new()
	_iz.name = "İz"
	_iz.mesh = _iz_ag
	_iz.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var m := ShaderMaterial.new()
	m.shader = load("res://golgelendiriciler/iz.gdshader")
	m.render_priority = 2          # su yüzeyinden (0) sonra
	Ortak.kaydet(m, false)
	_iz.material_override = m
	add_child(_iz)
	_halka = MeshInstance3D.new()
	_halka.name = "Halka"
	var p := PlaneMesh.new()
	p.size = Vector2(HALKA_YARICAPI * 2.0, HALKA_YARICAPI * 2.0)
	_halka.mesh = p
	_halka.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_halka_malzeme = ShaderMaterial.new()
	_halka_malzeme.shader = load("res://golgelendiriciler/halka.gdshader")
	_halka_malzeme.render_priority = 1
	_halka_malzeme.set_shader_parameter("sure", HALKA_SURESI)
	_halka_malzeme.set_shader_parameter("yaricap", HALKA_YARICAPI)
	Ortak.kaydet(_halka_malzeme, false)
	_halka.material_override = _halka_malzeme
	_halka.visible = false
	add_child(_halka)


## Gövde ölçüleri (A7 `sinir_kutusu_govde_m`; gövde eksenleri: x ileri, y sancak, z aşağı).
func olculer(en_kucuk: Array, en_buyuk: Array) -> void:
	if en_kucuk.size() != 3 or en_buyuk.size() != 3:
		return
	yari = Vector2(maxf(absf(float(en_kucuk[0])), absf(float(en_buyuk[0]))),
		maxf(absf(float(en_kucuk[1])), absf(float(en_buyuk[1]))))
	ust = maxf(0.02, -float(en_kucuk[2]))
	alt = maxf(0.02, float(en_buyuk[2]))


func sifirla() -> void:
	_noktalar.clear()
	_iz_ag.clear_surfaces()
	_halka.visible = false
	_halka_t0 = -1e9
	_hazir = false
	_yuzey_durumu = 0
	temas_gucu = 0.0
	_hiz = Vector3.ZERO
	_batma_hizi = 0.0


## Her karede, A2 pozları uygulandıktan sonra çağrılır.
##   t: operatör sim zamanı (s); konum: aracın REF noktası (Godot dünyası); ileri: gövde ileri yönü (dünya);
##   yuzey: Callable(x, z) → yüzey yüksekliği (m); goster: iz ve halka çizilsin mi (kamera su üstünde).
func guncelle(t: float, konum: Vector3, ileri: Vector3, yuzey: Callable, goster: bool) -> void:
	var zeta: float = yuzey.call(konum.x, konum.z)
	var batma := zeta - konum.y
	var dt := t - _son_t
	if not _hazir or dt < 0.0 or dt > 1.0:
		sifirla()
		_hazir = true
		_son_t = t
		_son_konum = konum
		batiklik = batma
		return
	if dt > 1e-5:
		var k := 1.0 - exp(-dt * 6.0)
		_hiz = _hiz.lerp((konum - _son_konum) / dt, k)
		_batma_hizi = lerpf(_batma_hizi, (batma - batiklik) / dt, k)
		# Dalış ya da çıkış: yüzey bozulması. İki eşikli (histerezisli) durum: araç çıkıştan sonra gövdesinin üstü su
		# çizgisinde kalacak biçimde durabiliyor ve dalgayla tek bir eşiğin iki yanına gidip geliyor; tek eşikte halka
		# her dalgada yeniden doğardı. Dalış halkası gövdenin üstü belirgin biçimde suya girince (üst × 1,3), çıkış
		# halkası dalmış durumdan üst × 0,85'e gelince bir kez doğar; yüzeyde sayılmak için üst × 0,6'ya inmek gerekir.
		var tetik := false
		if batma > ust * 1.3:
			tetik = _yuzey_durumu == 1
			_yuzey_durumu = -1
		elif batma < ust * 0.6:
			_yuzey_durumu = 1
		elif batma < ust * 0.85 and _yuzey_durumu == -1:
			tetik = true
			_yuzey_durumu = 0
		if tetik:
			_halka_t0 = t
			_halka_konum = Vector2(konum.x, konum.z)
			_halka_malzeme.set_shader_parameter("guc", clampf(absf(_batma_hizi) / 0.18, 0.4, 1.0))
		_son_t = t
		_son_konum = konum
		batiklik = batma
	merkez = konum
	var iy := Vector2(ileri.x, ileri.z)
	if iy.length_squared() > 1e-6:
		ileri_xz = iy.normalized()
	var vh := Vector2(_hiz.x, _hiz.z)
	yatay_hiz = vh.length()
	hiz_yonu_xz = vh / yatay_hiz if yatay_hiz > 0.03 else Vector2.ZERO
	# Gövde su çizgisini kesiyor mu: tümüyle dalınca (batıklık > üst) ya da sudan çıkınca (< −alt) sıfır.
	var yuzeyde := (1.0 - smoothstep(ust * 0.75, ust * 1.3, batma)) * smoothstep(-alt * 1.2, -alt * 0.5, batma)
	temas_gucu = yuzeyde * clampf(clampf((yatay_hiz - 0.03) / 0.8, 0.0, 1.0) + absf(_batma_hizi) / 0.25, 0.0, 1.3)

	temas_hale = 1.0 - smoothstep(ust * 0.35, ust * 0.6, batma)

	# İz noktaları.
	var guc := yuzeyde * clampf((yatay_hiz - 0.05) / 0.65, 0.0, 1.0)   # 0,4 m/s'de ≈ 0,55; 0,7 m/s'de tam
	var son_guc := 0.0
	var uzak := true
	if not _noktalar.is_empty():
		var s: Array = _noktalar[_noktalar.size() - 1]
		son_guc = s[3]
		uzak = Vector2(konum.x - s[0], konum.z - s[1]).length() >= NOKTA_ARALIGI
	if uzak and (guc > 0.01 or son_guc > 0.01):
		_noktalar.append([konum.x, konum.z, t, guc])
	while not _noktalar.is_empty() and (t - float(_noktalar[0][2]) > IZ_OMRU or _noktalar.size() > AZAMI_NOKTA):
		_noktalar.pop_front()
	_iz.visible = goster
	if goster:
		_izi_kur(t, konum, guc, yuzey)

	# Halka.
	var hy := (t - _halka_t0) / HALKA_SURESI
	_halka.visible = goster and hy >= 0.0 and hy < 1.0
	if _halka.visible:
		_halka.position = Vector3(_halka_konum.x, float(yuzey.call(_halka_konum.x, _halka_konum.y)) + YUKSELTI,
			_halka_konum.y)
		_halka_malzeme.set_shader_parameter("yas", hy)


func _izi_kur(t: float, konum: Vector3, guc: float, yuzey: Callable) -> void:
	_iz_ag.clear_surfaces()
	var n := _noktalar.size()
	if n < 2:
		return
	# Şeridin başı aracın şimdiki konumudur (yeni nokta eklenene kadar şerit araca bağlı kalsın).
	var p := PackedVector2Array()
	var yas := PackedFloat32Array()
	var g := PackedFloat32Array()
	for i in n:
		var q: Array = _noktalar[i]
		p.append(Vector2(q[0], q[1]))
		yas.append(t - float(q[2]))
		g.append(q[3])
	var bas := Vector2(konum.x, konum.z)
	if bas.distance_to(p[n - 1]) > 0.01:
		p.append(bas)
		yas.append(0.0)
		g.append(guc)
		n += 1
	_iz_ag.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	for i in n:
		var teget := p[mini(i + 1, n - 1)] - p[maxi(i - 1, 0)]
		if teget.length_squared() < 1e-8:
			teget = Vector2(ileri_xz.x, ileri_xz.y)
		teget = teget.normalized()
		var yan := Vector2(-teget.y, teget.x)
		var genislik := yari.y * 0.62 + 0.05 * yas[i]
		# Gövdenin altında kalan kısım çizilmez: araçtan uzaklaştıkça belirir.
		var belir := smoothstep(yari.x * 0.7, yari.x * 1.5, p[i].distance_to(bas))
		var renk := Color(g[i] * belir, clampf(yas[i] / IZ_OMRU, 0.0, 1.0), 0.0, 1.0)
		for k in 2:
			var isaret := -1.0 if k == 0 else 1.0
			var v := p[i] + yan * genislik * isaret
			_iz_ag.surface_set_color(renk)
			_iz_ag.surface_set_uv(Vector2(isaret, 0.0))
			_iz_ag.surface_add_vertex(Vector3(v.x, float(yuzey.call(v.x, v.y)) + YUKSELTI, v.y))
	_iz_ag.surface_end()
