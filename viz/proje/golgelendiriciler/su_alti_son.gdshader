// Su altı son işlemi (tam kademe, kamera su altındayken): her piksel için kameraya olan
// uzaklık z ile I = J·e^{−β_d·(z + d_nesne)} + B∞·(1 − e^{−β_b·z}) (07 §2.5 fenomenolojik
// model; değerler A2 `ortam` iletisinden). d_nesne: nesnenin ortalama yüzeyden derinliği
// (güneş ışığının nesneye inerken soğurulması; yaklaşım).
// W5-viz-deniz ekleri (yalnız çizim; desen sim verisi değildir, W5-K61): güneşe bakan yüzeylerde kostik
// ağı (çarpımsal: gölgede kalan yerde etkisi de küçülür) ve su sütununda ışık huzmeleri (bakış ışını
// boyunca birkaç örnek; her örnek kırılmış güneş ışını boyunca yüzeye taşınır).
// Tam ekran dörtgen; kameranın çocuğu, ekran ve derinlik dokusunu okur.
shader_type spatial;
render_mode unshaded, fog_disabled, cull_disabled, depth_test_disabled, depth_draw_never;

#include "res://golgelendiriciler/kostik.gdshaderinc"

uniform sampler2D ekran : hint_screen_texture, filter_linear_mipmap;
uniform sampler2D derinlik_dokusu : hint_depth_texture, filter_nearest;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform vec3 beta_b = vec3(0.30, 0.08, 0.065);
uniform vec3 b_sonsuz = vec3(0.008, 0.10, 0.16);
uniform float isik_olcegi = 1.0;
uniform float kamera_derinligi = 0.0;
uniform float kostik_son = 0.9;
uniform float huzme_gucu = 1.0;
uniform float liman_uzakligi = 0.12;   // sanal pencere düzlemi (su_ayrinti.gdshaderinc ile aynı değer)
uniform vec2 yuzey_egimi = vec2(0.0);  // kameranın bulunduğu yerde ∂ζ/∂x, ∂ζ/∂z (A2 dalga kümesi; yalnız su çizgisi bandında)

const int HUZME_ADIM = 14;
const float HUZME_MENZIL = 16.0;

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

// Kare içinde tekrarlamayan titretme (huzme örneklerindeki basamaklanmayı gürültüye çevirir).
float titret(vec2 p) {
	return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void fragment() {
	// Su çizgisi geçişi (W5-viz-son): piksel, bakış ışınının sanal pencere düzlemini kestiği nokta su altındaysa
	// su altı görüntüsünü alır; değilse bu geçiş o piksele dokunmaz (su üstü görüntüsü kalır). Kamera yüzeyden
	// uzaktayken bütün pikseller aynı yandadır. `kamera_derinligi` kamera su üstündeyken negatiftir.
	vec4 yakin = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, 1.0, 1.0);
	yakin.xyz /= yakin.w;
	vec3 liman = yakin.xyz * (liman_uzakligi / max(-yakin.z, 1e-5));
	// Yüzey pencere noktasında kameranın altındakinden birkaç milimetre farklıdır (dalga eğimi); yüzey ağıyla
	// aynı çizgide buluşmak için yükseklik eğimle pencere noktasına taşınır.
	vec3 liman_d = (INV_VIEW_MATRIX * vec4(liman, 1.0)).xyz;
	float liman_fark = liman_d.y - (INV_VIEW_MATRIX[3].y + kamera_derinligi
			+ dot(yuzey_egimi, liman_d.xz - INV_VIEW_MATRIX[3].xz));
	if (liman_fark > 0.0) {
		discard;
	}
	float kd = max(kamera_derinligi, 0.0);
	vec3 c = texture(ekran, SCREEN_UV).rgb;
	float zd = texture(derinlik_dokusu, SCREEN_UV).r;
	vec4 vp = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, zd, 1.0);
	vp.xyz /= vp.w;
	vec3 dunya = (INV_VIEW_MATRIX * vec4(vp.xyz, 1.0)).xyz;
	// Geri saçılan ışık da derinlikle azalır (kameranın derinliğindeki aşağı inen ışık).
	vec3 bs = b_sonsuz * isik_olcegi * exp(-beta_d * kd * 0.6);
	// Yakın kırpma düzlemi yüzeyi keserken bazı ışınlar havadaki gövdeye veya
	// doğrudan göğe değer. Sadece su içindeki yol için soğurma ve saçılım uygula.
	// Geometri için yakın kırpma koşulu aranır; böylece dalga tepeleri (y > 0) yanlışlıkla kesilmez.
	vec3 yon = normalize(mat3(INV_VIEW_MATRIX) * vp.xyz);
	float yol = length(vp.xyz);
	vec3 kam = INV_VIEW_MATRIX[3].xyz;
	float yuzey_y = kam.y + kamera_derinligi;
	float yuzeye_yol = kamera_derinligi / max(yon.y, 0.00001);
	float yakin_yol = length(yakin.xyz);
	bool arka_plan = zd <= 1e-7;
	bool havaya_cikar = yon.y > 0.0 && (arka_plan || (dunya.y > yuzey_y && yuzeye_yol <= yakin_yol * 1.5));
	if (havaya_cikar) {
		yol = min(yol, yuzeye_yol);
	}
	float d_nesne = arka_plan ? 0.0 : clamp(yuzey_y - dunya.y, 0.0, 500.0);

	// Kostik: yalnız su içindeki geometri; yüzeyin kendisi (alttan görünüş) hariç.
	if (!arka_plan && d_nesne > 0.06 && kostik_son > 0.0) {
		vec3 ng = normalize(cross(dFdx(vp.xyz), dFdy(vp.xyz)));
		if (dot(ng, vp.xyz) > 0.0) {
			ng = -ng;                                  // kameraya bakan yüz
		}
		vec3 nd = mat3(INV_VIEW_MATRIX) * ng;
		float yuz = clamp(dot(nd, gunes_su) * 1.3 + 0.12, 0.0, 1.0);
		float k = kostik(vec3(dunya.x, dunya.y - yuzey_y, dunya.z));
		c *= 1.0 + kostik_son * yuz * (k - 0.32);
	}

	vec3 sonuc = c * exp(-beta_d * (yol + d_nesne)) + bs * (1.0 - exp(-beta_b * yol));
	if (arka_plan && !havaya_cikar) {
		sonuc = bs;
	}

	// Işık huzmeleri: su sütununda saçılan güneş ışığı.
	if (huzme_gucu > 0.0) {
		float uzun = min(arka_plan && !havaya_cikar ? HUZME_MENZIL : yol, HUZME_MENZIL);
		float adim = uzun / float(HUZME_ADIM);
		float t = adim * titret(FRAGCOORD.xy);
		float toplam = 0.0;
		for (int i = 0; i < HUZME_ADIM; i++) {
			vec3 p = kam + yon * t;
			float derin = yuzey_y - p.y;
			if (derin > 0.0) {
				vec2 s = p.xz + gunes_su.xz * (derin / max(gunes_su.y, 0.2));
				float h = smoothstep(0.22, 1.25, kostik_yuzey(s, 0.085));
				toplam += h * exp(-0.17 * t - 0.11 * derin);
			}
			t += adim;
		}
		float gd = max(dot(yon, gunes_su), 0.0);
		float faz = 0.22 + 0.78 * gd * gd * gd;
		vec3 huzme_rengi = mix(b_sonsuz * 5.0, vec3(0.75, 0.95, 1.0), 0.35) * isik_olcegi;
		sonuc += huzme_rengi * toplam * adim * faz * huzme_gucu * 0.11;
	}
	// Su çizgisinin hemen altı: pencereye tırmanan suyun (menisküs) koyu bandı ve üstünde ince parlak kenar.
	float menisk = smoothstep(-0.0042, 0.0, liman_fark);
	sonuc = mix(sonuc, sonuc * 0.42 + bs * 0.18, menisk * 0.85);
	sonuc += vec3(0.55, 0.66, 0.70) * isik_olcegi * smoothstep(-0.0007, 0.0, liman_fark) * 0.55;
	ALBEDO = sonuc;
}
