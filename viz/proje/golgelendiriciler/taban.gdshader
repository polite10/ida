// Deniz tabanı ve kayalar (W5-viz-deniz; yalnız çizim, `varlik_yukleyici.gd` `KAPLAMALAR`).
// A7 malzemesinin taban rengi (`renk`, A7-K30 ile değişebilir) ve varsa glTF dokusu korunur; üstüne
// dünya uzayında büyük ölçekli ton değişimi (tekdüze halı görünmesin), kum dalgası normali ve kostik
// eklenir. Kostik doğrudan güneş ışığını çarpar (gölgede görünmez); tam kademede `kostik_gucu` = 0'dır,
// çünkü orada kostiği bütün geometriye su altı son işlemi uygular.
shader_type spatial;
render_mode cull_back, specular_disabled;

#include "res://golgelendiriciler/kostik.gdshaderinc"

uniform sampler2D doku : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform bool dokulu = false;
uniform bool kum = false;
uniform vec4 renk : source_color = vec4(1.0);
uniform float puruz = 0.95;
uniform sampler2D ruzgar_dokusu : filter_linear_mipmap, repeat_enable;   // büyük ölçekli gürültü (ortak)
uniform sampler2D ayrinti_1 : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float kostik_gucu = 0.0;
// Sade kademe (W5-viz-son): derinlikle renk süzülmesi. `su_tonu` = β_d − min(β_d) (1/m; tamda 0);
// `su_tonu_derinligi`: güneş ışığının zaten soğurulmuş sayıldığı derinlik (kamera su altındayken kameranınki).
// Yol: yüzeyden cisme inen ışık + göze dönen yolun kabası (× 1,5). Doku okumaz.
uniform vec3 su_tonu = vec3(0.0);
uniform float su_tonu_derinligi = 0.0;

varying vec3 d_konum;
varying vec3 d_normal;
varying float kostik_degeri;

void vertex() {
	d_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	d_normal = normalize(mat3(MODEL_MATRIX) * NORMAL);
}

void fragment() {
	vec2 p = d_konum.xz;
	float buyuk = texture(ruzgar_dokusu, p * 0.0105).r;                    // ~25 m lekeler
	float orta = texture(ruzgar_dokusu, p * 0.047 + vec2(0.37, 0.61)).r;   // ~6 m lekeler
	vec3 a = renk.rgb;
	vec3 n = normalize(d_normal);
	if (kum) {
		if (dokulu) {
			// Aynı doku iki ölçekte ve çevrilmiş olarak harmanlanır: yineleme düzeni göze batmaz.
			vec3 t1 = texture(doku, UV).rgb;
			vec3 t2 = texture(doku, vec2(p.y * 0.83 + p.x * 0.56, p.x * 0.83 - p.y * 0.56) * 0.0713 + vec2(0.31, 0.17)).rgb;
			a *= mix(t1, t2, 0.5) * 1.06;
		}
		// Açık güneşli kıyı kumu ile hafif çökel kuşakları; yer yer doğal alg filmi.
		a *= mix(0.78, 1.16, smoothstep(0.28, 0.74, buyuk));
		a = mix(a, a * vec3(0.72, 0.84, 0.62), smoothstep(0.56, 0.78, orta) * 0.42);
		// Kum dalgası (santimetre ölçeğinde sırtlar): eğim dokusu tek eksende sıkıştırılır.
		vec2 uv = vec2(p.x * 0.88 + p.y * 0.47, p.y * 0.88 - p.x * 0.47) * vec2(1.9, 0.27);
		vec2 e = texture(ayrinti_1, uv).xy * 2.0 - 1.0;
		vec2 e2 = texture(ayrinti_1, uv * 0.31 + vec2(0.4, 0.2)).xy * 2.0 - 1.0;
		float guc = mix(0.25, 0.85, smoothstep(0.35, 0.65, texture(ruzgar_dokusu, p * 0.021 + vec2(0.11, 0.83)).r));
		vec2 es = vec2(e.x * 0.88 - e.y * 0.47, e.y * 0.88 + e.x * 0.47) * guc + e2 * 0.35;
		n = normalize(n + vec3(es.x, 0.0, es.y) * 0.75);
		// Sırtların çukuru biraz koyu (ince gölge etkisi).
		a *= 1.0 - 0.10 * guc * clamp(-e.x, 0.0, 1.0);
	} else {
		// Kaya: yosun ve çökelle lekelenmiş yüzey; üstü açık (çökel), dibi koyu.
		float leke = texture(ruzgar_dokusu, p * 0.31 + vec2(d_konum.y * 0.4)).r;
		a *= mix(0.62, 1.22, leke);
		a = mix(a, a * vec3(0.72, 0.86, 0.62) + vec3(0.02, 0.035, 0.02), smoothstep(0.45, 0.72, leke) * clamp(n.y, 0.0, 1.0) * 0.6);
	}
	ALBEDO = a * exp(-su_tonu * max(0.0, -d_konum.y - su_tonu_derinligi) * 1.5);
	ROUGHNESS = puruz;
	NORMAL = normalize(mat3(VIEW_MATRIX) * n);
	kostik_degeri = kostik_gucu > 0.0 ? kostik(d_konum) : 0.32;
}

void light() {
	float nl = clamp(dot(NORMAL, LIGHT), 0.0, 1.0);
	float k = LIGHT_IS_DIRECTIONAL ? 1.0 + kostik_gucu * (kostik_degeri - 0.32) : 1.0;
	DIFFUSE_LIGHT += nl * ATTENUATION * LIGHT_COLOR * k / PI;
}
