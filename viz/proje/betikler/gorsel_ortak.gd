extends RefCounted
## Ortak görsel kaynaklar (W5-viz-deniz): gök, su yüzeyi, su altı son işlemi ve taban gölgelendiricilerinin
## paylaştığı değerler (güneş yönü, zaman, gök renkleri) ile çalışma zamanında üretilen gürültü dokuları.
##
## Dokular kodla üretilir (FastNoiseLite); depoya ikili dosya girmez. Yalnız çizim içindir: fiziğe, sonara
## ve A7 malzeme değerlerine dokunmaz. Değerler `ayarla()` ile bir kez yazılır ve kayıtlı bütün
## malzemelere dağıtılır; sonradan kaydedilen malzeme o ana kadarki değerleri alır.

# Her karede değişen değerler. Gök malzemesi bunları almaz: gök malzemesinin her parametre yazımı
# yansıma haritasının yeniden üretilmesini tetikler (pahalı), gök ise zamana bağlı değildir.
const ZAMANLI := [&"zaman", &"kostik_zamani", &"su_tonu", &"su_tonu_derinligi"]

static var _malzemeler: Array = []    # [WeakRef(ShaderMaterial), zamanlı mı]
static var _degerler := {}
static var _dokular := {}


static func kaydet(m: ShaderMaterial, zamanli: bool = true) -> void:
	if m == null:
		return
	_malzemeler.append([weakref(m), zamanli])
	for ad in _degerler:
		if zamanli or not ZAMANLI.has(ad):
			m.set_shader_parameter(ad, _degerler[ad])
	for ad in ["ayrinti_1", "ayrinti_2", "ruzgar_dokusu", "bulut_dokusu", "kostik_dokusu"]:
		m.set_shader_parameter(ad, doku(ad))


static func ayarla(ad: StringName, deger: Variant) -> void:
	if _degerler.get(ad) == deger and not ZAMANLI.has(ad):
		return   # değişmeyen değer yeniden yazılmaz (gök yansıma haritası boşuna yenilenmesin)
	_degerler[ad] = deger
	var zamanli_deger := ZAMANLI.has(ad)
	for k in _malzemeler:
		var m: ShaderMaterial = k[0].get_ref()
		if m != null and (k[1] or not zamanli_deger):
			m.set_shader_parameter(ad, deger)


## Ölü başvuruları ayıklar (sahne yeniden kurulunca çağrılır).
static func ayikla() -> void:
	_malzemeler = _malzemeler.filter(func(k): return k[0].get_ref() != null)


static func birak() -> void:
	_malzemeler.clear()
	_degerler.clear()
	_dokular.clear()


static func doku(ad: String) -> Texture2D:
	if _dokular.has(ad):
		return _dokular[ad]
	var d: Texture2D
	match ad:
		"ayrinti_1":
			d = _egim_dokusu(7, 0.9)
		"ayrinti_2":
			d = _egim_dokusu(13, 0.6)
		"ruzgar_dokusu":
			d = _gurultu(31, FastNoiseLite.TYPE_SIMPLEX_SMOOTH, 0.012, 3, 256)
		"bulut_dokusu":
			d = _gurultu(5, FastNoiseLite.TYPE_SIMPLEX_SMOOTH, 0.0075, 5, 512)
		"kostik_dokusu":
			d = _kostik()
		_:
			return null
	_dokular[ad] = d
	return d


## Su yüzeyi eğim dokusu: gürültünün yükseklik alanından türetilmiş normal haritası (döşenebilir).
static func _egim_dokusu(tohum: int, frekans_olcegi: float) -> NoiseTexture2D:
	var g := FastNoiseLite.new()
	g.seed = tohum
	g.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	g.frequency = 0.018 * frekans_olcegi
	g.fractal_octaves = 4
	var d := NoiseTexture2D.new()
	d.width = 512
	d.height = 512
	d.seamless = true
	d.as_normal_map = true
	d.bump_strength = 6.0
	d.generate_mipmaps = true
	d.noise = g
	return d


static func _gurultu(tohum: int, tur: int, frekans: float, oktav: int, boyut: int) -> NoiseTexture2D:
	var g := FastNoiseLite.new()
	g.seed = tohum
	g.noise_type = tur
	g.frequency = frekans
	g.fractal_octaves = oktav
	var d := NoiseTexture2D.new()
	d.width = boyut
	d.height = boyut
	d.seamless = true
	d.generate_mipmaps = true
	d.noise = g
	return d


## Kostik ağı: hücresel gürültünün F2 − F1 uzaklığı hücre kenarlarında sıfıra iner; ters çevrilip
## keskinleştirilince ince parlak çizgilerden oluşan ağ çıkar. Alan bükmesi düzgün hücre görünümünü bozar.
static func _kostik() -> NoiseTexture2D:
	var g := FastNoiseLite.new()
	g.seed = 19
	g.noise_type = FastNoiseLite.TYPE_CELLULAR
	g.frequency = 0.021
	g.fractal_type = FastNoiseLite.FRACTAL_NONE
	g.cellular_distance_function = FastNoiseLite.DISTANCE_EUCLIDEAN
	g.cellular_return_type = FastNoiseLite.RETURN_DISTANCE2_SUB
	g.cellular_jitter = 1.0
	g.domain_warp_enabled = true
	g.domain_warp_type = FastNoiseLite.DOMAIN_WARP_SIMPLEX
	g.domain_warp_amplitude = 22.0
	g.domain_warp_frequency = 0.012
	var rampa := Gradient.new()
	rampa.offsets = PackedFloat32Array([0.0, 0.07, 0.2, 0.45, 1.0])
	rampa.colors = PackedColorArray([Color(1, 1, 1), Color(0.62, 0.62, 0.62), Color(0.22, 0.22, 0.22),
		Color(0.05, 0.05, 0.05), Color(0, 0, 0)])
	var d := NoiseTexture2D.new()
	d.width = 512
	d.height = 512
	d.seamless = true
	d.generate_mipmaps = true
	d.color_ramp = rampa
	d.noise = g
	return d
