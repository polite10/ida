extends CanvasLayer
## Operatör göstergeleri: sim zamanı, derinlik, kip etiketi, bağlantı durumu, kare süresi,
## sahte veri etiketi. Yalnız pencerede; sahneye ve kamera karesine girmez.
## Görüntüyü boğmasın diye küçük ve yarı saydamdır (W5-viz-deniz): sol üstte iki satırlık özet şeridi,
## sağ üstte kare süresi, altta soluk tuş ipucu. `H` hepsini gizler.

var _sol: Label
var _rozet: Label
var _uyari: Label
var _sag: Label
var _yardim: Label
var _arka: PanelContainer


func _ready() -> void:
	_arka = PanelContainer.new()
	var stil := StyleBoxFlat.new()
	stil.bg_color = Color(0.02, 0.04, 0.06, 0.38)
	stil.corner_radius_top_left = 6
	stil.corner_radius_top_right = 6
	stil.corner_radius_bottom_left = 6
	stil.corner_radius_bottom_right = 6
	stil.content_margin_left = 10
	stil.content_margin_right = 12
	stil.content_margin_top = 6
	stil.content_margin_bottom = 7
	_arka.add_theme_stylebox_override("panel", stil)
	_arka.position = Vector2(14, 14)
	add_child(_arka)
	var kutu := VBoxContainer.new()
	kutu.add_theme_constant_override("separation", 1)
	_arka.add_child(kutu)
	var ust := HBoxContainer.new()
	ust.add_theme_constant_override("separation", 8)
	kutu.add_child(ust)
	var baslik := _etiket(16, Color(0.92, 0.96, 1.0))
	baslik.text = "İDA-0"
	ust.add_child(baslik)
	_rozet = _etiket(12, Color(0.06, 0.04, 0.0))
	_rozet.text = " SAHTE VERİ "
	var rs := StyleBoxFlat.new()
	rs.bg_color = Color(1.0, 0.68, 0.1)
	rs.corner_radius_top_left = 4
	rs.corner_radius_top_right = 4
	rs.corner_radius_bottom_left = 4
	rs.corner_radius_bottom_right = 4
	rs.content_margin_left = 6
	rs.content_margin_right = 6
	_rozet.add_theme_stylebox_override("normal", rs)
	_rozet.visible = false
	ust.add_child(_rozet)
	_sol = _etiket(13, Color(0.85, 0.92, 0.98))
	kutu.add_child(_sol)
	_uyari = _etiket(14, Color(1.0, 0.45, 0.35))
	kutu.add_child(_uyari)
	_sag = _etiket(12, Color(0.75, 0.82, 0.88, 0.8))
	_sag.anchor_left = 1.0
	_sag.anchor_right = 1.0
	_sag.offset_left = -330
	_sag.offset_right = -18
	_sag.offset_top = 14
	_sag.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	add_child(_sag)
	_yardim = _etiket(12, Color(0.75, 0.82, 0.88, 0.55))
	_yardim.anchor_top = 1.0
	_yardim.anchor_bottom = 1.0
	_yardim.offset_left = 14
	_yardim.offset_top = -30
	_yardim.text = "C kamera kipi · G eksenler · I iz · H göstergeleri gizle"
	add_child(_yardim)


func _etiket(boyut: int, renk: Color) -> Label:
	var l := Label.new()
	var s := LabelSettings.new()
	s.font_size = boyut
	s.font_color = renk
	s.outline_size = 2
	s.outline_color = Color(0, 0, 0, 0.5)
	l.label_settings = s
	return l


func sahte(acik: bool) -> void:
	_rozet.visible = acik


static func ondalik(x: float, basamak: int) -> String:
	return (("%." + str(basamak) + "f") % x).replace(".", ",")


static func zaman_metni(t: float) -> String:
	var isaret := "-" if t < 0.0 else ""
	t = absf(t)
	var dk := int(t / 60.0)
	var sn := t - dk * 60.0
	return "%s%02d:%s" % [isaret, dk, ("%05.2f" % sn).replace(".", ",")]


func guncelle(bilgi: Dictionary) -> void:
	# İki satır: ölçüler (zaman, derinlik, baş) ve kip.
	var olculer := PackedStringArray()
	olculer.append(zaman_metni(bilgi.get("t", 0.0)))
	olculer.append("derinlik " + (ondalik(bilgi["derinlik"], 2) + " m" if bilgi.has("derinlik") else "—"))
	if bilgi.has("yon"):
		olculer.append("baş %03d°" % int(round(bilgi["yon"])))
	_sol.text = "  ·  ".join(olculer) + "\n" + str(bilgi.get("kip", ""))
	var uyari := str(bilgi.get("uyari", ""))
	_uyari.text = uyari
	_uyari.visible = uyari != ""
	_sag.text = str(bilgi.get("sag", ""))


func gizle_goster() -> void:
	visible = not visible
