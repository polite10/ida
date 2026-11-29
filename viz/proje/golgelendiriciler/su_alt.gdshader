// Su yüzeyi, alttan (iki kademe): Snell penceresi içinde kırılan gökyüzü, dışında tam iç
// yansıma. Opaktır ve derinlik yazar; böylece su altı soğurması (son işlem ya da sis) yüzeye
// olan uzaklığı bilir. Sade kademede dalga_sayisi = 0 (düz) ve Godot sisi uygulanır.
shader_type spatial;
render_mode unshaded, cull_front, depth_draw_opaque;

#include "res://golgelendiriciler/dalga.gdshaderinc"

#include "res://golgelendiriciler/su_ayrinti.gdshaderinc"

uniform bool ayrinti_acik = false;
uniform vec3 gok_ufuk = vec3(0.55, 0.70, 0.85);
uniform vec3 gok_tepe = vec3(0.15, 0.35, 0.70);
uniform vec3 gunes_yonu = vec3(0.0, 1.0, 0.0);   // Godot dünyası, sahneden güneşe
uniform vec3 gunes_rengi = vec3(1.0, 0.96, 0.9);
uniform vec3 yansima_rengi = vec3(0.004, 0.05, 0.08);
uniform float parlaklik = 1.0;
uniform vec3 sonum_rengi = vec3(1.0);   // sade: kameraya inen yolun soğurması (tamda son işlemde)

varying vec3 d_konum;
varying vec3 d_normal;

void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 d = dalga_hesapla(w.xz);
	VERTEX.y += d.x;
	d_konum = w + vec3(0.0, d.x, 0.0);
	d_normal = normalize(vec3(-d.y, 1.0, -d.z));
}

void fragment() {
	vec3 kam = INV_VIEW_MATRIX[3].xyz;
	vec3 isin = normalize(d_konum - kam);          // yukarı doğru giden bakış ışını
	vec3 n = d_normal;                             // yukarı normal
	if (ayrinti_acik) {
		vec2 egim = ayrinti_egimi(d_konum.xz, length(d_konum - kam));
		n = normalize(n + vec3(egim.x, 0.0, egim.y));
	}
	float cos_i = clamp(dot(isin, n), 0.0, 1.0);
	float sin_i = sqrt(1.0 - cos_i * cos_i);
	float sin_t = sin_i * 1.333;
	vec3 renk;
	// Sıyıran bakışta yansıyan su sütunu ufka doğru aydınlanır.
	vec3 ic_yansima = yansima_rengi * (0.65 + 0.75 * (1.0 - cos_i));
	if (sin_t < 1.0) {
		float cos_t = sqrt(1.0 - sin_t * sin_t);
		// Kırılan ışın havada: yatay bileşen 1,333 kat büyür.
		vec3 yatay = isin - n * cos_i;
		vec3 hava = normalize(n * cos_t + yatay * 1.333);
		float h = clamp(hava.y, 0.0, 1.0);
		vec3 gok = mix(gok_ufuk, gok_tepe, pow(max(h, 1e-6), 0.6));
		float gd = max(dot(hava, gunes_yonu), 0.0);
		float g = gd > 0.0 ? (pow(gd, 350.0) * 25.0 + pow(gd, 8.0) * 0.6) : 0.0;
		// Fresnel (su → hava), pencere kenarında artar.
		float f1 = 1.0 - cos_t;
		float f2 = f1 * f1;
		float F = 0.02 + 0.98 * f2 * f2 * f1;
		renk = mix((gok + gunes_rengi * g) * parlaklik, ic_yansima, F);
	} else {
		renk = ic_yansima;
	}
	ALBEDO = renk * sonum_rengi;
}
