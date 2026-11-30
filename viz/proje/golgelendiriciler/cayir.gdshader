// Deniz çayırı (W5-viz-deniz; yalnız çizim). Öbekler glTF ağında çapraz kartlardır (uret.py/gorsel.py);
// doku yaprak demetidir (zemin saydam). UV.y uçta 0, kökte 1. Köşe gölgelendiricisi kartın üst kenarını
// salındırır (görsel; sim'de akıntı verisi değildir). Kostik, tabandaki gibi doğrudan güneş ışığını çarpar.
shader_type spatial;
render_mode cull_disabled, specular_disabled, depth_draw_opaque;

#include "res://golgelendiriciler/kostik.gdshaderinc"

uniform sampler2D doku : source_color, filter_linear_mipmap, repeat_disable;
uniform vec4 renk : source_color = vec4(1.0);
uniform float puruz = 0.7;
uniform float zaman = 0.0;
uniform float kostik_gucu = 0.0;

varying vec3 d_konum;
varying float kostik_degeri;

void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float h = 1.0 - UV.y;
	float faz = w.x * 0.83 + w.z * 0.61;
	vec3 sal = vec3(sin(zaman * 0.9 + faz), 0.0, cos(zaman * 0.63 + faz * 1.37)) * 0.075 * h * h;
	VERTEX += (inverse(MODEL_MATRIX) * vec4(sal, 0.0)).xyz;
	d_konum = w + sal;
}

void fragment() {
	vec4 t = texture(doku, UV);
	ALBEDO = renk.rgb * t.rgb;
	ALPHA = t.a;
	ALPHA_SCISSOR_THRESHOLD = 0.3;
	ROUGHNESS = puruz;
	kostik_degeri = kostik_gucu > 0.0 ? kostik(d_konum) : 0.32;
}

void light() {
	// Kartın iki yüzü de aynı aydınlanır (ince yaprak ışığı geçirir).
	float nl = clamp(abs(dot(NORMAL, LIGHT)) * 0.75 + 0.25, 0.0, 1.0);
	float k = LIGHT_IS_DIRECTIONAL ? 1.0 + kostik_gucu * (kostik_degeri - 0.32) : 1.0;
	DIFFUSE_LIGHT += nl * ATTENUATION * LIGHT_COLOR * k / PI;
}
