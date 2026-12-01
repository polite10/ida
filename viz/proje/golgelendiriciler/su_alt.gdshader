// Su yüzeyi, alttan (iki kademe): Snell penceresi içinde kırılan gök (ortak gök modeli: bulutlar ve
// güneş), dışında tam iç yansıma (su sütununun ve tabanın aynası). Opaktır ve derinlik yazar; böylece
// su altı soğurması (son işlem ya da sis) yüzeye olan uzaklığı bilir. Sade kademede dalga_sayisi = 0
// (düz) ve Godot sisi uygulanır; pürüz iki doku örneğiyle hesaplanır.
shader_type spatial;
render_mode unshaded, cull_front, depth_draw_opaque, shadows_disabled;

#include "res://golgelendiriciler/dalga.gdshaderinc"
#include "res://golgelendiriciler/su_ayrinti.gdshaderinc"
#include "res://golgelendiriciler/gok_ortak.gdshaderinc"

uniform bool tam_ayrinti = false;
uniform vec3 gunes_yonu = vec3(0.0, 1.0, 0.0);   // Godot dünyası, sahneden güneşe
uniform float gunes_gucu = 1.2;
uniform vec3 yansima_rengi = vec3(0.004, 0.05, 0.08);   // su sütunu (B∞ · ışık ölçeği)
uniform vec3 taban_yansimasi = vec3(0.0);                // tabandan dönen ışık (yaklaşım)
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
	if (-VERTEX.z < liman_uzakligi) {
		discard;   // su çizgisi geçişi (su_ayrinti.gdshaderinc)
	}
	vec3 kam = INV_VIEW_MATRIX[3].xyz;
	vec3 isin = d_konum - kam;                     // yukarı doğru giden bakış ışını
	float uzaklik = length(isin);
	isin /= max(uzaklik, 1e-5);
	vec3 eg = ayrinti_egimi(d_konum.xz, uzaklik, tam_ayrinti ? 4 : 2);
	vec3 n = normalize(vec3(d_normal.x + eg.x, d_normal.y, d_normal.z + eg.y));   // yukarı normal
	float cos_i = clamp(dot(isin, n), 0.0, 1.0);
	float sin_i = sqrt(1.0 - cos_i * cos_i);
	float sin_t = sin_i * 1.333;
	// Tam iç yansıma: ışın suya geri döner. Sığ açıda uzak su sütununu (açık), dik açıda tabanı görür.
	vec3 geri = reflect(isin, n);
	float asagi = clamp(-geri.y, 0.0, 1.0);
	vec3 ic_yansima = yansima_rengi * (1.25 - 0.75 * asagi) + taban_yansimasi * asagi * asagi;
	vec3 renk;
	if (sin_t < 1.0) {
		float cos_t = sqrt(1.0 - sin_t * sin_t);
		// Kırılan ışın havada: yatay bileşen 1,333 kat büyür.
		vec3 yatay = isin - n * cos_i;
		vec3 hava = normalize(n * cos_t + yatay * 1.333);
		hava.y = max(hava.y, 0.0);
		vec3 gok = gok_rengi(hava, gunes_yonu, 0.0, tam_ayrinti ? 1.0 : 0.0);
		// Güneş: pürüzlü yüzeyden geçerken dağılan parlak leke.
		float gd = max(dot(hava, gunes_yonu), 0.0);
		float g2 = gd * gd;
		float g8 = g2 * g2 * g2 * g2;
		float g64 = g8 * g8 * g8 * g8 * g8 * g8 * g8 * g8;
		gok += gunes_rengi * gunes_gucu * (g64 * g64 * g64 * 9.0 + g64 * 0.9 + g8 * 0.06);
		// Fresnel (su → hava), pencere kenarında artar.
		float f1 = 1.0 - cos_t;
		float f2 = f1 * f1;
		float F = 0.02 + 0.98 * f2 * f2 * f1;
		renk = mix(gok * gok_parlakligi * 0.82, ic_yansima, F);
	} else {
		renk = ic_yansima;
	}
	ALBEDO = renk * sonum_rengi;
}
