extends CanvasLayer
## Operatör göstergeleri: sim zamanı, derinlik, kip etiketi, bağlantı durumu, kare süresi,
## sahte veri etiketi ve elektro-optik hedef kilitlenme nişangahı (NisanKatmani).
## Yalnız pencerede; sahneye ve kamera karesine girmez. `H` hepsini gizler.

const BILDIRIM_SURESI := 4.5

var _sol: Label
var _rozet: Label
var _uyari: Label
var _sag: Label
var _yardim: Label
var _arka: PanelContainer
var _bildirim_kutu: PanelContainer
var _bildirim_etiket: Label
var _bildirim_kalan := 0.0
var _wpn_kutu: PanelContainer
var _wpn_etiket: Label
var _nisan_katmani: NisanKatmani


class NisanKatmani extends Control:
	const RENK_PRUVA := Color(0.86, 0.94, 0.98, 0.38)
	const RENK_TRK := Color(0.58, 0.88, 0.96, 0.72)
	const RENK_ACQ := Color(0.96, 0.76, 0.28, 0.86)
	const RENK_LOCK := Color(0.98, 0.30, 0.20, 0.92)
	const RENK_TORPIDO := Color(0.96, 0.86, 0.62, 0.90)

	var _ogeler: Array = []
	var _hedef_durum := {}    # id -> {r, kilit, renk}
	var _mono_font: Font
	var _son_dolu := false


	func _ready() -> void:
		mouse_filter = Control.MOUSE_FILTER_IGNORE
		set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		var sf := SystemFont.new()
		sf.font_names = PackedStringArray([
			"SF Mono", "Menlo", "Consolas", "DejaVu Sans Mono", "Liberation Mono", "Courier New"
		])
		sf.font_weight = 500
		_mono_font = sf


	func guncelle(ogeler: Array) -> void:
		_ogeler = ogeler
		var dolu := not _ogeler.is_empty()
		if not dolu:
			_hedef_durum.clear()
		if dolu or _son_dolu:
			_son_dolu = dolu
			queue_redraw()


	func _process(delta: float) -> void:
		if _ogeler.is_empty():
			return
		var dt := minf(delta, 0.05)
		var k_r := 1.0 - exp(-dt * 11.0)
		var k_k := 1.0 - exp(-dt * 9.0)
		var aktif_idler := {}
		for oge in _ogeler:
			if not (oge is Dictionary):
				continue
			var d: Dictionary = oge
			if str(d.get("tur", "")) != "hedef":
				continue
			var id := int(d.get("id", 0))
			aktif_idler[id] = true
			var durum := _durum_oku(d)
			var hedef_r := 34.0
			var hedef_k := 0.0
			var hedef_renk := RENK_TRK
			if durum == "LOCK":
				hedef_r = 22.0
				hedef_k = 1.0
				hedef_renk = RENK_LOCK
			elif durum == "ACQ":
				hedef_r = 28.0
				hedef_k = 0.5
				hedef_renk = RENK_ACQ
			if not _hedef_durum.has(id):
				_hedef_durum[id] = {"r": hedef_r, "kilit": hedef_k, "renk": hedef_renk}
			else:
				var st: Dictionary = _hedef_durum[id]
				st["r"] = lerpf(float(st["r"]), hedef_r, k_r)
				st["kilit"] = lerpf(float(st["kilit"]), hedef_k, k_k)
				st["renk"] = (st["renk"] as Color).lerp(hedef_renk, k_k)
		for eski_id in _hedef_durum.keys():
			if not aktif_idler.has(eski_id):
				_hedef_durum.erase(eski_id)
		queue_redraw()


	func _durum_oku(d: Dictionary) -> String:
		if d.has("durum"):
			return str(d["durum"])
		return "LOCK" if bool(d.get("kilitli", false)) else "TRK"


	func _yazi_tipi() -> Font:
		if _mono_font != null:
			return _mono_font
		return ThemeDB.fallback_font


	func _draw() -> void:
		if _ogeler.is_empty():
			return
		var font := _yazi_tipi()
		if font == null:
			return

		# Önce pruva (boresight) konumunu ve havada torpido olup olmadığını bul.
		var pruva_var := false
		var pruva_p := Vector2.ZERO
		var torpido_var := false
		for oge in _ogeler:
			if not (oge is Dictionary):
				continue
			var t := str(oge.get("tur", ""))
			if t == "pruva" and not pruva_var:
				pruva_var = true
				pruva_p = oge.get("konum", Vector2.ZERO)
			elif t == "torpido":
				torpido_var = true

		if pruva_var:
			_pruva_ciz(pruva_p)

		for oge in _ogeler:
			if not (oge is Dictionary):
				continue
			var d: Dictionary = oge
			var tur := str(d.get("tur", ""))
			var p: Vector2 = d.get("konum", Vector2.ZERO)
			if tur == "hedef":
				_hedef_ciz(font, d, p, pruva_var, pruva_p, torpido_var)
			elif tur == "torpido":
				_torpido_ciz(p)


	func _pruva_ciz(p: Vector2) -> void:
		var golge := Color(0.0, 0.0, 0.0, 0.24)
		var c := RENK_PRUVA
		# İnce yarı saydam ufuk/pruva referansı: "—  ·  —" (ortada 6 px boşluk).
		var sol_a := p + Vector2(-22.0, 0.0)
		var sol_b := p + Vector2(-6.0, 0.0)
		var sag_a := p + Vector2(6.0, 0.0)
		var sag_b := p + Vector2(22.0, 0.0)
		draw_line(sol_a, sol_b, golge, 2.4, true)
		draw_line(sag_a, sag_b, golge, 2.4, true)
		draw_line(sol_a, sol_a + Vector2(0.0, 3.0), golge, 2.2, true)
		draw_line(sag_b, sag_b + Vector2(0.0, 3.0), golge, 2.2, true)
		draw_line(sol_a, sol_b, c, 1.2, true)
		draw_line(sag_a, sag_b, c, 1.2, true)
		draw_line(sol_a, sol_a + Vector2(0.0, 3.0), c, 1.1, true)
		draw_line(sag_b, sag_b + Vector2(0.0, 3.0), c, 1.1, true)
		draw_circle(p, 1.4, c)


	func _hedef_ciz(
		font: Font, d: Dictionary, p: Vector2, pruva_var: bool, pruva_p: Vector2, torpido_var: bool
	) -> void:
		var id := int(d.get("id", 0))
		var sira := int(d.get("sira", id))
		var etiket_id := "TGT-%02d" % maxi(sira, 1)
		var mesafe := float(d.get("mesafe", 0.0))
		var kerteriz := float(d.get("kerteriz_deg", 0.0))
		var derinlik := float(d.get("derinlik", 0.0))
		var durum := _durum_oku(d)
		var birincil := bool(d.get("birincil", false))

		var st: Dictionary = _hedef_durum.get(id, {})
		var r := float(st.get("r", 22.0 if durum == "LOCK" else (28.0 if durum == "ACQ" else 34.0)))
		var kilit := float(st.get("kilit", 1.0 if durum == "LOCK" else (0.5 if durum == "ACQ" else 0.0)))
		var renk: Color = st.get("renk", RENK_LOCK if durum == "LOCK" else (RENK_ACQ if durum == "ACQ" else RENK_TRK))

		# Yalnız ACQ/LOCK sırasında pruva referansı ile birincil hedef arasında ince noktalı rehber çizgisi.
		if pruva_var and (durum == "ACQ" or durum == "LOCK") and (birincil or durum == "LOCK"):
			var fark := p - pruva_p
			var boy := fark.length()
			if boy > r + 14.0:
				var yon := fark / boy
				var bas := pruva_p + yon * 9.0
				var bit := p - yon * (r + 5.0)
				var cizgi_alfa := 0.14 if torpido_var else 0.22
				_noktali_cizgi(bas, bit, Color(renk.r, renk.g, renk.b, cizgi_alfa), 1.0, 4.0, 5.0)

		# Temiz ince (1,5 px) vektör köşe parantezleri ve kenar orta tikleri.
		var kol := lerpf(9.0, 7.5, kilit)
		_kose_parantez_ciz(p, r, kol, renk, 1.5)
		_kenar_tikleri_ciz(p, r, 3.2, Color(renk.r, renk.g, renk.b, renk.a * 0.72), 1.1)

		# Tüm hedef etiketleri hedef kutusunun üstünde: hedef ile denizaltı arasındaki torpido koridoru %100 temiz.
		if durum == "ACQ":
			# Köşelerde kilitlenme iç çentikleri.
			_acq_kose_cizgileri_ciz(p, r, renk, 1.2)
			_etiket_ciz(font, p.x, p.y - r - 8.0, "ACQ · %s  %.1fm" % [etiket_id, mesafe], 11, renk)
		elif durum == "LOCK":
			# Hedefin merkezini kapatmayan 4 ince kesikli artı tiki (ortada 5 px boşluk).
			_bosluklu_arti_ciz(p, 5.0, 11.5, renk, 1.2)
			var brg_metin := "%+.1f°" % kerteriz
			var telemetri := "  ·  RNG %.1fm  BRG %s  DEP %.1fm" % [mesafe, brg_metin, derinlik]
			_iki_renk_etiket_ciz(
				font,
				p.x,
				p.y - r - 10.0,
				"LOCK · %s" % etiket_id,
				renk,
				telemetri,
				Color(0.95, 0.92, 0.88, 0.90),
				10
			)
		else:
			_etiket_ciz(font, p.x, p.y - r - 8.0, "%s  %.1fm" % [etiket_id, mesafe], 10, renk)


	func _torpido_ciz(p: Vector2) -> void:
		# Torpido gövdesini ve arkasındaki köpüklü su yarma izini kapatmayan ince açık elmas işaretçi.
		# `WPN · IN FLIGHT` durum etiketi ekranın üst-ortasındaki cam rozette gösterilir.
		var r := 9.5
		var elmas := PackedVector2Array([
			p + Vector2(0.0, -r),
			p + Vector2(r, 0.0),
			p + Vector2(0.0, r),
			p + Vector2(-r, 0.0),
			p + Vector2(0.0, -r),
		])
		draw_polyline(elmas, Color(0.0, 0.0, 0.0, 0.30), 2.0, true)
		draw_polyline(elmas, Color(RENK_TORPIDO.r, RENK_TORPIDO.g, RENK_TORPIDO.b, 0.54), 1.0, true)


	func _kose_parantez_ciz(p: Vector2, r: float, kol: float, renk: Color, kalinlik: float) -> void:
		var golge := Color(0.0, 0.0, 0.0, 0.52)
		var koseler := [
			[Vector2(-r, -r + kol), Vector2(-r, -r), Vector2(-r + kol, -r)],
			[Vector2(r - kol, -r), Vector2(r, -r), Vector2(r, -r + kol)],
			[Vector2(r, r - kol), Vector2(r, r), Vector2(r - kol, r)],
			[Vector2(-r + kol, r), Vector2(-r, r), Vector2(-r, r - kol)],
		]
		for k in koseler:
			var pts := PackedVector2Array([p + k[0], p + k[1], p + k[2]])
			draw_polyline(pts, golge, kalinlik + 1.4, true)
			draw_polyline(pts, renk, kalinlik, true)


	func _kenar_tikleri_ciz(p: Vector2, r: float, boy: float, renk: Color, kalinlik: float) -> void:
		var golge := Color(0.0, 0.0, 0.0, 0.42)
		var yonler := [Vector2(0.0, -1.0), Vector2(0.0, 1.0), Vector2(-1.0, 0.0), Vector2(1.0, 0.0)]
		for y in yonler:
			var a: Vector2 = p + y * (r - boy)
			var b: Vector2 = p + y * (r + 1.0)
			draw_line(a, b, golge, kalinlik + 1.2, true)
			draw_line(a, b, renk, kalinlik, true)


	func _acq_kose_cizgileri_ciz(p: Vector2, r: float, renk: Color, kalinlik: float) -> void:
		var golge := Color(0.0, 0.0, 0.0, 0.42)
		var d_ic := r - 6.5
		var d_dis := r - 2.0
		var c := Color(renk.r, renk.g, renk.b, renk.a * 0.82)
		for sx in [-1.0, 1.0]:
			for sy in [-1.0, 1.0]:
				var a := p + Vector2(sx * d_dis, sy * d_dis)
				var b := p + Vector2(sx * d_ic, sy * d_ic)
				draw_line(a, b, golge, kalinlik + 1.0, true)
				draw_line(a, b, c, kalinlik, true)


	func _bosluklu_arti_ciz(p: Vector2, ic_r: float, dis_r: float, renk: Color, kalinlik: float) -> void:
		var golge := Color(0.0, 0.0, 0.0, 0.48)
		var yonler := [Vector2(-1.0, 0.0), Vector2(1.0, 0.0), Vector2(0.0, -1.0), Vector2(0.0, 1.0)]
		for y in yonler:
			var a: Vector2 = p + y * ic_r
			var b: Vector2 = p + y * dis_r
			draw_line(a, b, golge, kalinlik + 1.2, true)
			draw_line(a, b, renk, kalinlik, true)


	func _noktali_cizgi(bas: Vector2, bit: Vector2, renk: Color, kalinlik: float, parca: float, bosluk: float) -> void:
		var fark := bit - bas
		var uzunluk := fark.length()
		if uzunluk < 1.0:
			return
		var yon := fark / uzunluk
		var t := 0.0
		while t < uzunluk:
			var t2 := minf(t + parca, uzunluk)
			draw_line(bas + yon * t, bas + yon * t2, renk, kalinlik, true)
			t += parca + bosluk


	func _etiket_ciz(font: Font, mx: float, taban_y: float, metin: String, boyut: int, renk: Color) -> void:
		var boy := font.get_string_size(metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut)
		var gorus := get_viewport_rect().size
		var ped_x := 4.0
		var ped_ust := 2.0
		var ped_alt := 3.0
		var x := roundf(clampf(mx - boy.x * 0.5, 12.0 + ped_x, maxf(12.0 + ped_x, gorus.x - boy.x - 12.0 - ped_x)))
		var y := roundf(maxf(taban_y, 58.0))
		var rect := Rect2(x - ped_x, y - boy.y + 2.0 - ped_ust, boy.x + ped_x * 2.0, boy.y + ped_ust + ped_alt)
		draw_rect(rect, Color(0.02, 0.05, 0.08, 0.54), true)
		draw_string(font, Vector2(x + 1.0, y + 1.0), metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut, Color(0.0, 0.0, 0.0, 0.80))
		draw_string(font, Vector2(x, y), metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut, renk)


	func _iki_renk_etiket_ciz(
		font: Font,
		mx: float,
		taban_y: float,
		sol_metin: String,
		sol_renk: Color,
		sag_metin: String,
		sag_renk: Color,
		boyut: int
	) -> void:
		var sol_boy := font.get_string_size(sol_metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut)
		var sag_boy := font.get_string_size(sag_metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut)
		var toplam_w := sol_boy.x + sag_boy.x
		var toplam_h := maxf(sol_boy.y, sag_boy.y)
		var gorus := get_viewport_rect().size
		var ped_x := 5.0
		var ped_ust := 2.0
		var ped_alt := 3.0
		var x := roundf(clampf(mx - toplam_w * 0.5, 12.0 + ped_x, maxf(12.0 + ped_x, gorus.x - toplam_w - 12.0 - ped_x)))
		var y := roundf(maxf(taban_y, 58.0))
		var rect := Rect2(x - ped_x, y - toplam_h + 2.0 - ped_ust, toplam_w + ped_x * 2.0, toplam_h + ped_ust + ped_alt)
		draw_rect(rect, Color(0.02, 0.05, 0.08, 0.58), true)
		var golge := Color(0.0, 0.0, 0.0, 0.82)
		draw_string(font, Vector2(x + 1.0, y + 1.0), sol_metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut, golge)
		draw_string(font, Vector2(x, y), sol_metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut, sol_renk)
		var sag_x := x + sol_boy.x
		draw_string(font, Vector2(sag_x + 1.0, y + 1.0), sag_metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut, golge)
		draw_string(font, Vector2(sag_x, y), sag_metin, HORIZONTAL_ALIGNMENT_LEFT, -1, boyut, sag_renk)


func _ready() -> void:
	_nisan_katmani = NisanKatmani.new()
	_nisan_katmani.name = "NişanKatmanı"
	add_child(_nisan_katmani)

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
	_yardim = _etiket(12, Color(0.75, 0.82, 0.88, 0.62))
	_yardim.anchor_top = 1.0
	_yardim.anchor_bottom = 1.0
	_yardim.offset_left = 14
	_yardim.offset_top = -30
	_yardim.text = "C kamera kipi · T hedef kadrajı · G eksenler · I iz · H göstergeleri gizle"
	add_child(_yardim)

	# Üst ortada minimal askeri cam bildirim ve silah durum şeridi (y = 18 px).
	var orta_sutun := VBoxContainer.new()
	orta_sutun.anchor_left = 0.0
	orta_sutun.anchor_right = 1.0
	orta_sutun.offset_top = 18
	orta_sutun.offset_bottom = 18
	orta_sutun.alignment = BoxContainer.ALIGNMENT_BEGIN
	orta_sutun.add_theme_constant_override("separation", 6)
	orta_sutun.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(orta_sutun)

	_bildirim_kutu = PanelContainer.new()
	_bildirim_kutu.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_bildirim_kutu.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bs := StyleBoxFlat.new()
	bs.bg_color = Color(0.04, 0.08, 0.12, 0.80)
	bs.border_width_left = 3
	bs.border_width_right = 0
	bs.border_width_top = 0
	bs.border_width_bottom = 0
	bs.border_color = Color(0.96, 0.32, 0.18, 0.95)
	bs.corner_radius_top_left = 2
	bs.corner_radius_top_right = 2
	bs.corner_radius_bottom_left = 2
	bs.corner_radius_bottom_right = 2
	bs.content_margin_left = 16
	bs.content_margin_right = 18
	bs.content_margin_top = 7
	bs.content_margin_bottom = 7
	_bildirim_kutu.add_theme_stylebox_override("panel", bs)
	_bildirim_kutu.visible = false
	orta_sutun.add_child(_bildirim_kutu)
	_bildirim_etiket = _etiket(14, Color(0.94, 0.97, 1.0))
	_bildirim_etiket.label_settings.outline_size = 1
	_bildirim_etiket.label_settings.outline_color = Color(0.0, 0.0, 0.0, 0.70)
	_bildirim_etiket.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_bildirim_kutu.add_child(_bildirim_etiket)

	# Uçuşta silah durum rozeti: torpido ve su yarma izinden uzak, ekranın üst-ortasında ince koyu cam rozet.
	_wpn_kutu = PanelContainer.new()
	_wpn_kutu.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_wpn_kutu.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var ws := StyleBoxFlat.new()
	ws.bg_color = Color(0.03, 0.06, 0.10, 0.68)
	ws.border_width_left = 3
	ws.border_width_right = 1
	ws.border_width_top = 1
	ws.border_width_bottom = 1
	ws.border_color = Color(0.96, 0.86, 0.62, 0.72)
	ws.corner_radius_top_left = 3
	ws.corner_radius_top_right = 3
	ws.corner_radius_bottom_left = 3
	ws.corner_radius_bottom_right = 3
	ws.content_margin_left = 12
	ws.content_margin_right = 14
	ws.content_margin_top = 4
	ws.content_margin_bottom = 4
	_wpn_kutu.add_theme_stylebox_override("panel", ws)
	_wpn_kutu.visible = false
	orta_sutun.add_child(_wpn_kutu)
	_wpn_etiket = _etiket(12, Color(0.96, 0.86, 0.62, 0.95))
	var wpn_font := SystemFont.new()
	wpn_font.font_names = PackedStringArray([
		"SF Mono", "Menlo", "Consolas", "DejaVu Sans Mono", "Liberation Mono", "Courier New"
	])
	wpn_font.font_weight = 600
	_wpn_etiket.label_settings.font = wpn_font
	_wpn_etiket.label_settings.outline_size = 1
	_wpn_etiket.label_settings.outline_color = Color(0.0, 0.0, 0.0, 0.75)
	_wpn_etiket.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_wpn_etiket.text = "WPN · IN FLIGHT"
	_wpn_kutu.add_child(_wpn_etiket)


func _process(delta: float) -> void:
	if _bildirim_kalan <= 0.0:
		return
	_bildirim_kalan = maxf(0.0, _bildirim_kalan - delta)
	_bildirim_kutu.modulate.a = clampf(_bildirim_kalan / 0.75, 0.0, 1.0)
	if _bildirim_kalan <= 0.0:
		_bildirim_kutu.visible = false


func nisan_guncelle(ogeler: Array) -> void:
	if _nisan_katmani != null:
		_nisan_katmani.guncelle(ogeler)
	var torpido_sayisi := 0
	for oge in ogeler:
		if oge is Dictionary and str(oge.get("tur", "")) == "torpido":
			torpido_sayisi += 1
	if _wpn_kutu != null and _wpn_etiket != null:
		_wpn_kutu.visible = torpido_sayisi > 0
		if torpido_sayisi > 1:
			_wpn_etiket.text = "WPN · IN FLIGHT ×%d" % torpido_sayisi
		elif torpido_sayisi == 1:
			_wpn_etiket.text = "WPN · IN FLIGHT"


func bildirim_goster(metin: String) -> void:
	if _bildirim_etiket == null or _bildirim_kutu == null:
		return
	_bildirim_etiket.text = metin
	_bildirim_kalan = BILDIRIM_SURESI
	_bildirim_kutu.modulate.a = 1.0
	_bildirim_kutu.visible = true


func bildirim_temizle() -> void:
	_bildirim_kalan = 0.0
	if _bildirim_kutu != null:
		_bildirim_kutu.visible = false
	if _wpn_kutu != null:
		_wpn_kutu.visible = false
	if _nisan_katmani != null:
		_nisan_katmani.guncelle([])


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
