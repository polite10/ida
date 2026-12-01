// Su çizgisi geçişi, sade kademe (W5-viz-son): kamera yüzeyin hemen yanındayken (ana.gd `BANT`) karenin su altında
// kalan kısmına su rengi bindirir. Ekran dokusunu okumaz (ek tam ekran kopyası yok); yalnız derinlik dokusundan
// yolu bulur ve Godot sisinin eşini (aynı yoğunluk ve renk) saydamlıkla uygular. Kamera banttan çıkınca bu
// dörtgen gizlenir ve su altı görüntüsünü Godot sisi üstlenir (geçişte renk ve yoğunluk aynıdır).
// Hangi pikselin su altında olduğu tam kademeyle aynı kuralla bulunur (su_alti_son.gdshader).
shader_type spatial;
render_mode unshaded, blend_mix, fog_disabled, cull_disabled, depth_test_disabled, depth_draw_never;

uniform sampler2D derinlik_dokusu : hint_depth_texture, filter_nearest;
uniform vec3 sis_rengi = vec3(0.008, 0.10, 0.16);   // doğrusal RGB
uniform float sis_yogunlugu = 0.11;                 // 1/m
uniform float kamera_derinligi = 0.0;               // m; kamera su üstündeyken negatif
uniform float liman_uzakligi = 0.12;                // su_ayrinti.gdshaderinc ile aynı değer

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

void fragment() {
	vec4 yakin = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, 1.0, 1.0);
	yakin.xyz /= yakin.w;
	vec3 liman = yakin.xyz * (liman_uzakligi / max(-yakin.z, 1e-5));
	float liman_fark = (INV_VIEW_MATRIX * vec4(liman, 1.0)).y - (INV_VIEW_MATRIX[3].y + kamera_derinligi);
	if (liman_fark > 0.0) {
		discard;
	}
	float zd = texture(derinlik_dokusu, SCREEN_UV).r;
	float yol = 80.0;
	if (zd > 1e-7) {
		vec4 vp = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, zd, 1.0);
		yol = length(vp.xyz / vp.w);
	}
	float a = 1.0 - exp(-sis_yogunlugu * yol);
	// Menisküs: su çizgisinin hemen altında koyu bant, üstünde ince parlak kenar.
	float menisk = smoothstep(-0.0042, 0.0, liman_fark);
	float kenar = smoothstep(-0.0007, 0.0, liman_fark);
	vec3 renk = mix(sis_rengi, sis_rengi * 0.35, menisk);
	renk = mix(renk, vec3(0.55, 0.66, 0.70), kenar * 0.6);
	ALBEDO = renk;
	ALPHA = clamp(max(a, max(menisk * 0.6, kenar * 0.75)), 0.0, 1.0);
}
