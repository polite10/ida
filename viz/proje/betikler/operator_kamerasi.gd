extends Camera3D
## Operatör kamerası (07 §2.2 `Operatör`): araç takip ve serbest kipler.
##   C          kip değiştir (takip ↔ serbest)
##   T          taktik hedef kadrajına dön (omuz üstü ileri bakış)
##   takip:     sol fare sürükle → aracın çevresinde dön, tekerlek → uzaklık
##   serbest:   sağ fare sürükle → bakış, W/A/S/D ileri/yan, Q/E aşağı/yukarı, Shift hızlı

signal konum_guncellendi

enum Kip { TAKIP, SERBEST }

const TAKTIK_SAPMA := deg_to_rad(-19.0)
const TAKTIK_EGIM := deg_to_rad(19.5)
const TAKTIK_MESAFE := 2.65
const TAKTIK_ILERI_BAKIS := 1.85

var kip := Kip.TAKIP
var hedef := Vector3.ZERO           # takip edilen gövdenin Godot konumu
var hedef_sapma := 0.0              # takip edilen gövdenin baş açısı (Godot, rad)
var hedef_var := false
# Açılış kadrajı: araca önden çapraz, hafif yukarıdan (yüzeyde su çizgisinin üstünde kalır; kubbe, güverte
# donanımı ve su altındaki bölmeler birlikte görünür). Dalışta eğim kendiliğinden azalır (aşağıya bak).
var yorunge_sapma := deg_to_rad(-142.0)   # aracın arkasına göre
var yorunge_egim := deg_to_rad(21.0)     # yatayın üstü +
var mesafe := 1.5
var hedef_kaymasi := Vector3.ZERO        # bakış noktasının araçtan kayması (Godot dünyası, m; otomasyon)
var otomatik_egim := true                # dalışta eğimi kendiliğinden azalt (kullanıcı sürükleyince kapanır)
var taktik_kip := false                  # hedefli sahnede aracın arkasından ileriye bakan omuz üstü kadraj
var kullanici_cevirdi := false           # kullanıcı kamerayı elle oynattıysa otomatik taktik kadrajı ezme
var duraklatildi := false                # sim duraklatıldığında sarsıntı durur
var _taktik_karisim := 0.0
var _dalis := 0.0
var _yumusak_hedef := Vector3.ZERO
var _yumusak_sapma := 0.0
var _ilk := true
var _serbest_sapma := 0.0
var _serbest_egim := 0.0
var _surukle_sol := false
var _surukle_sag := false
var _sarsinti_sure := 0.0
var _sarsinti_toplam := 0.0
var _sarsinti_siddet := 0.0
var _sarsinti_zaman := 0.0
var _son_sarsinti := Vector3.ZERO


func takip_et(konum: Vector3, sapma: float) -> void:
	hedef = konum
	hedef_sapma = sapma
	hedef_var = true


func kip_adi() -> String:
	if kip == Kip.SERBEST:
		return "serbest"
	return "taktik" if taktik_kip else "takip"


func kip_degistir() -> void:
	if kip == Kip.TAKIP:
		kip = Kip.SERBEST
		kullanici_cevirdi = true
		var e := global_transform.basis.get_euler()
		_serbest_egim = e.x
		_serbest_sapma = e.y
	else:
		kip = Kip.TAKIP
		_ilk = true


## Hedefli sahnelerde aracın arkasından ileriye bakan taktik omuz üstü kadrajı açar veya kapatır.
func taktik_kadraj_kur(etkin: bool) -> void:
	taktik_kip = etkin
	hedef_kaymasi = Vector3.ZERO
	otomatik_egim = true
	if etkin:
		kip = Kip.TAKIP
		yorunge_sapma = TAKTIK_SAPMA
		yorunge_egim = TAKTIK_EGIM
		mesafe = TAKTIK_MESAFE
		_taktik_karisim = 1.0
		_ilk = true
	else:
		yorunge_sapma = deg_to_rad(-142.0)
		yorunge_egim = deg_to_rad(21.0)
		mesafe = 1.5
		_taktik_karisim = 0.0
		_ilk = true


## Patlama anında kısa, gerçekçi su altı hidrolik darbe sarsıntısı başlatır (duraklatmada durur).
func sarsinti_tetikle(siddet: float = 0.09, sure: float = 0.32) -> void:
	_sarsinti_siddet = maxf(_sarsinti_siddet, maxf(0.0, siddet))
	_sarsinti_sure = maxf(_sarsinti_sure, maxf(0.0, sure))
	_sarsinti_toplam = maxf(_sarsinti_sure, 0.001)
	_sarsinti_zaman = 0.0


func sarsinti_sifirla() -> void:
	if kip == Kip.SERBEST and _son_sarsinti != Vector3.ZERO:
		global_position -= _son_sarsinti
	_sarsinti_sure = 0.0
	_sarsinti_toplam = 0.0
	_sarsinti_siddet = 0.0
	_sarsinti_zaman = 0.0
	_son_sarsinti = Vector3.ZERO


## Ekran görüntüsü otomasyonu için: takip kipinde yörüngeyi doğrudan ayarlar.
func yorunge_ayarla(sapma_derece: float, egim_derece: float, uzaklik: float, kayma: Vector3 = Vector3.ZERO) -> void:
	kip = Kip.TAKIP
	taktik_kip = false
	_taktik_karisim = 0.0
	kullanici_cevirdi = true
	yorunge_sapma = deg_to_rad(sapma_derece)
	yorunge_egim = deg_to_rad(egim_derece)
	mesafe = uzaklik
	hedef_kaymasi = kayma
	otomatik_egim = false
	_ilk = true


func _unhandled_input(olay: InputEvent) -> void:
	if olay is InputEventMouseButton:
		var b := olay as InputEventMouseButton
		if b.button_index == MOUSE_BUTTON_LEFT:
			_surukle_sol = b.pressed
		elif b.button_index == MOUSE_BUTTON_RIGHT:
			_surukle_sag = b.pressed
		elif b.pressed and b.button_index == MOUSE_BUTTON_WHEEL_UP:
			mesafe = maxf(0.5, mesafe * 0.9)
		elif b.pressed and b.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			mesafe = minf(60.0, mesafe * 1.1)
	elif olay is InputEventMouseMotion:
		var m := olay as InputEventMouseMotion
		if kip == Kip.TAKIP and _surukle_sol:
			kullanici_cevirdi = true
			if taktik_kip:
				taktik_kip = false
			if otomatik_egim:   # kullanıcı devraldı: o anki etkin eğimden sürdür
				yorunge_egim = _etkin_egim()
				otomatik_egim = false
			yorunge_sapma -= m.relative.x * 0.006
			yorunge_egim = clampf(yorunge_egim + m.relative.y * 0.005, deg_to_rad(-80.0), deg_to_rad(85.0))
		elif kip == Kip.SERBEST and _surukle_sag:
			kullanici_cevirdi = true
			_serbest_sapma -= m.relative.x * 0.004
			_serbest_egim = clampf(_serbest_egim - m.relative.y * 0.004, deg_to_rad(-89.0), deg_to_rad(89.0))


func _process(delta: float) -> void:
	if kip == Kip.SERBEST and _son_sarsinti != Vector3.ZERO:
		global_position -= _son_sarsinti
	if kip == Kip.TAKIP:
		_takip(delta)
	else:
		_serbest(delta)
	_sarsinti_uygula(delta)
	konum_guncellendi.emit()


func _sarsinti_uygula(delta: float) -> void:
	if _sarsinti_sure <= 0.0:
		_son_sarsinti = Vector3.ZERO
		_sarsinti_siddet = 0.0
		return
	if not duraklatildi:
		_sarsinti_sure = maxf(0.0, _sarsinti_sure - delta)
		_sarsinti_zaman += delta
	var oran := _sarsinti_sure / maxf(_sarsinti_toplam, 0.001)
	var t := _sarsinti_zaman
	# Kısa su altı hidrolik darbe vuruşu: hızlı tepe ve keskin üstel sönüm.
	var darbe_zarfi := smoothstep(0.0, 0.025, t) * exp(-t * 9.0) * oran
	var genlik := _sarsinti_siddet * darbe_zarfi
	var yerel := Vector3(
		sin(t * 62.0) * 0.55 + cos(t * 97.0) * 0.45,
		cos(t * 71.0) * 0.60 + sin(t * 113.0) * 0.40,
		sin(t * 48.0) * 0.50
	) * genlik
	_son_sarsinti = global_transform.basis * yerel
	global_position += _son_sarsinti


func _takip(delta: float) -> void:
	if not hedef_var:
		return
	if _ilk:
		_yumusak_hedef = hedef
		_yumusak_sapma = hedef_sapma
		_ilk = false
	var k := 1.0 - exp(-delta * 6.0)
	_yumusak_hedef = _yumusak_hedef.lerp(hedef, k)
	_yumusak_sapma = lerp_angle(_yumusak_sapma, hedef_sapma, 1.0 - exp(-delta * 2.0))
	_taktik_karisim = lerpf(_taktik_karisim, 1.0 if taktik_kip else 0.0, 1.0 - exp(-delta * 5.0))
	# Dalış: araç su çizgisinin altına indikçe kamera da iner (0,25 m → 1,0 m derinlik aralığında yumuşak geçiş).
	_dalis = lerpf(_dalis, smoothstep(0.25, 1.0, -_yumusak_hedef.y), 1.0 - exp(-delta * 1.5))
	var egim := _etkin_egim()
	var aci := _yumusak_sapma + yorunge_sapma
	# Godot'da baş açısı ψ_G: ileri = (−sin ψ, 0, −cos ψ); arkadan bakış için +.
	var yatay := Vector3(sin(aci), 0.0, cos(aci))
	var merkez := _yumusak_hedef + hedef_kaymasi
	var konum := merkez + (yatay * cos(egim) + Vector3.UP * sin(egim)) * mesafe
	var ileri_yatay := Vector3(-sin(_yumusak_sapma), 0.0, -cos(_yumusak_sapma))
	var bakis := merkez + ileri_yatay * (TAKTIK_ILERI_BAKIS * _taktik_karisim)
	global_position = konum
	look_at(bakis, Vector3.UP)


## Takip eğimi: yüzeyde `yorunge_egim`; dalışta standart kipte 13° alçak, taktik kipte yalnız 2° düşer
## (yaklaşık -10°..-11° bakış eğimiyle araç, hedefler, kostikli taban ve üst ışık gradyanı birlikte görünür).
func _etkin_egim() -> float:
	if not otomatik_egim:
		return yorunge_egim
	var dalis_azalma := deg_to_rad(2.0) if taktik_kip else deg_to_rad(13.0)
	return yorunge_egim - dalis_azalma * _dalis


func _serbest(delta: float) -> void:
	var hiz := 2.5
	if Input.is_key_pressed(KEY_SHIFT):
		hiz *= 4.0
	var yon := Vector3.ZERO
	if Input.is_key_pressed(KEY_W):
		yon.z -= 1.0
	if Input.is_key_pressed(KEY_S):
		yon.z += 1.0
	if Input.is_key_pressed(KEY_A):
		yon.x -= 1.0
	if Input.is_key_pressed(KEY_D):
		yon.x += 1.0
	if Input.is_key_pressed(KEY_Q):
		yon.y -= 1.0
	if Input.is_key_pressed(KEY_E):
		yon.y += 1.0
	basis = Basis.from_euler(Vector3(_serbest_egim, _serbest_sapma, 0.0))
	if yon != Vector3.ZERO:
		global_position += global_transform.basis * yon.normalized() * hiz * delta
