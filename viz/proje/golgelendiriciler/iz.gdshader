// Aracın yüzeydeki izi (W5-viz-son; yalnız çizim). Şerit ağı `kopuk.gd` tarafından aracın sim'den gelen geçmiş
// konumlarından kurulur ve su yüzeyinin hemen üstüne serilir. COLOR.r: noktanın bırakıldığı andaki güç (hız ve
// su çizgisine göre batıklık); COLOR.g: yaş (0 yeni, 1 ömrünün sonu); UV.x: şeridin eni boyunca −1 … 1.
// Köpük deseni dünyaya sabittir (su araçla birlikte taşınmaz); yaşlandıkça parçalanır ve solar.
shader_type spatial;
render_mode unshaded, blend_mix, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

#include "res://golgelendiriciler/gok_ortak.gdshaderinc"

uniform sampler2D ruzgar_dokusu : filter_linear_mipmap, repeat_enable;
uniform float gunes_gucu = 1.2;

varying vec3 d_konum;

void vertex() {
	d_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float guc = COLOR.r;
	float yas = COLOR.g;
	float uzaklik = length(d_konum - INV_VIEW_MATRIX[3].xyz);
	float g = kopuk_gurultusu(ruzgar_dokusu, d_konum.xz, uzaklik);
	float kenar = 1.0 - smoothstep(0.55, 1.0, abs(UV.x));
	float esik = mix(0.47, 0.70, yas);
	float kopuk = smoothstep(esik, esik + 0.12, g) * kenar;
	float sonum = 1.0 - yas;
	// Parçalı köpük + altında ince, düzgün bir aydınlanma (karışmış, havalanmış su).
	float a = guc * (kopuk * sonum * 0.75 + kenar * sonum * sonum * 0.12);
	ALBEDO = kopuk_rengi(gunes_gucu);
	ALPHA = clamp(a, 0.0, 1.0);
}
