// Dalış ve yüzeye çıkış anındaki kısa yüzey bozulması (W5-viz-son; yalnız çizim): gövdenin üstü su çizgisinden
// geçtiği anda `kopuk.gd` bu düzlemi aracın bulunduğu yere koyar. Ortada dağılan köpük ve dışa yayılan iki halka;
// `yas` sim zamanıyla ilerler (duraklatmada durur). Düzlemin yarı kenarı `yaricap` metredir.
shader_type spatial;
render_mode unshaded, blend_mix, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

#include "res://golgelendiriciler/gok_ortak.gdshaderinc"

uniform sampler2D ruzgar_dokusu : filter_linear_mipmap, repeat_enable;
uniform float gunes_gucu = 1.2;
uniform float yas = 1.0;        // 0 … 1
uniform float guc = 0.0;        // dikey hızla orantılı
uniform float sure = 3.0;       // s
uniform float yaricap = 2.0;    // m

varying vec3 d_konum;

void vertex() {
	d_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float halka_bandi(float r, float t) {
	float R = 0.28 + 0.45 * t;
	float w = 0.018 + 0.012 * t;
	return (1.0 - smoothstep(0.0, w, abs(r - R))) * step(0.0, t);
}

void fragment() {
	float r = length(UV * 2.0 - 1.0) * yaricap;
	float t = yas * sure;
	float uzaklik = length(d_konum - INV_VIEW_MATRIX[3].xyz);
	float g = kopuk_gurultusu(ruzgar_dokusu, d_konum.xz, uzaklik);
	float halkalar = max(halka_bandi(r, t), halka_bandi(r, t - 0.8) * 0.6);
	float orta = (1.0 - smoothstep(0.15, 0.42, r)) * (1.0 - smoothstep(0.0, 0.45, yas));
	// Halkalar köpük değil, yayılan dalgacığın sırtındaki ince aydınlık çizgidir (soluk); köpük yalnız ortadadır.
	float kopuk = halkalar * (0.22 + 0.2 * g) + orta * smoothstep(0.50, 0.66, g + orta * 0.08) * 0.3;
	float sonum = (1.0 - yas) * (1.0 - yas);
	ALBEDO = kopuk_rengi(gunes_gucu);
	ALPHA = clamp(guc * kopuk * sonum, 0.0, 1.0) * (1.0 - smoothstep(yaricap * 0.85, yaricap, r));
}
