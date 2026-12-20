// Su altı son işlemi (tam kademe, kamera su altındayken): her piksel için kameraya olan
// uzaklık z ile I = J·e^{−β_d·(z + d_nesne)} + B∞(yon.y)·(1 − e^{−β_b·z}) (07 §2.5 fenomenolojik
// model; değerler A2 `ortam` iletisinden). d_nesne: nesnenin ortalama yüzeyden derinliği.
// Dikey su altı ışık gradyanı (yukarı canlı kıyı turkuaz-siyanı → ufuk deniz turkuazı → derin okyanus
// mavisi), 20 m menzilli sinematik güneş huzmeleri ve 6–8 m derinlikte canlı okunan taban kostikleri.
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
uniform float kostik_son = 1.35;
uniform float huzme_gucu = 1.15;
uniform float liman_uzakligi = 0.12;   // sanal pencere düzlemi (su_ayrinti.gdshaderinc ile aynı değer)
uniform vec2 yuzey_egimi = vec2(0.0);  // kameranın bulunduğu yerde ∂ζ/∂x, ∂ζ/∂z (A2 dalga kümesi; yalnız su çizgisi bandında)

const int HUZME_ADIM = 18;
const float HUZME_MENZIL = 20.0;

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

// Kare içinde tekrarlamayan titretme (huzme örneklerindeki basamaklanmayı gürültüye çevirir).
float titret(vec2 p) {
	return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void fragment() {
	// Su çizgisi geçişi (W5-viz-son): piksel, bakış ışınının sanal pencere düzlemini kestiği nokta su altındaysa
	// su altı görüntüsünü alır; değilse bu geçiş o piksele dokunmaz (su üstü görüntüsü kalır).
	vec4 yakin = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, 1.0, 1.0);
	yakin.xyz /= yakin.w;
	vec3 liman = yakin.xyz * (liman_uzakligi / max(-yakin.z, 1e-5));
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

	// Geri saçılan su rengi tabanı (derinlikle hafifçe azalır).
	vec3 bs = b_sonsuz * isik_olcegi * exp(-beta_d * kd * 0.55);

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

	// Bakış ışını yüksekliğine (yon.y) bağlı dikey su altı ışık gradyanı:
	//   yukarı → canlı kıyı turkuaz-siyanı + güneş parıltısı
	//   yatay  → dengeli deniz turkuazı
	//   aşağı  → zengin derin okyanus mavisi
	float yukari_t = smoothstep(0.0, 0.72, yon.y);
	float asagi_t = smoothstep(0.0, 0.78, -yon.y);
	vec3 bs_yukari = bs * vec3(1.15, 1.52, 1.62);
	vec3 bs_yatay = bs * vec3(1.00, 1.15, 1.20);
	vec3 bs_asagi = bs * vec3(0.55, 0.72, 0.80);
	vec3 bs_yon = mix(bs_yatay, bs_yukari, yukari_t);
	bs_yon = mix(bs_yon, bs_asagi, asagi_t);

	// Yukarıya ve kırılmış güneşe doğru bakışta yumuşak su sütunu ileri saçılım parıltısı.
	float gd_su = max(dot(yon, gunes_su), 0.0);
	vec3 gunes_sisi = mix(bs_yukari, vec3(0.28, 0.68, 0.78) * isik_olcegi, 0.42);
	float gunes_parilti_orani = (0.26 * pow(max(gd_su, 1e-5), 2.8) + 0.16 * yukari_t * (0.35 + 0.65 * gd_su))
			* exp(-kd * 0.14);
	bs_yon += gunes_sisi * gunes_parilti_orani;

	// Kostik: yalnız su içindeki geometri; yüzeyin kendisi (alttan görünüş) hariç.
	// 6–8 m derinlikte ve 10–18 m eğik mesafede tabanın güneşli deniz dibi olarak okunmasını sağlar.
	if (!arka_plan && d_nesne > 0.06 && kostik_son > 0.0) {
		vec3 ng_ham = cross(dFdx(vp.xyz), dFdy(vp.xyz));
		float ng_len = length(ng_ham);
		vec3 ng = ng_len > 1e-6 ? (ng_ham / ng_len) : vec3(0.0, 1.0, 0.0);
		if (dot(ng, vp.xyz) > 0.0) {
			ng = -ng;                                  // kameraya bakan yüz
		}
		vec3 nd = mat3(INV_VIEW_MATRIX) * ng;
		float yuz = clamp(dot(nd, gunes_su) * 1.35 + 0.16, 0.0, 1.0);
		float k = kostik(vec3(dunya.x, dunya.y - yuzey_y, dunya.z));
		float mesafe_koru = 1.0 - smoothstep(4.0, 28.0, yol);
		float derinlik_destek = exp(-d_nesne * 0.045);
		float kostik_ag = max(k - 0.24, 0.0);
		c *= 1.0 + kostik_son * yuz * (k - 0.30);
		vec3 kostik_isik = vec3(0.42, 0.86, 0.92) * isik_olcegi;
		c += kostik_isik * kostik_ag * yuz * kostik_son * 0.24 * derinlik_destek * mesafe_koru;
	}

	vec3 sonuc = c * exp(-beta_d * (yol + d_nesne)) + bs_yon * (1.0 - exp(-beta_b * yol));
	if (arka_plan && !havaya_cikar) {
		sonuc = bs_yon;
	}

	// Işık huzmeleri (volumetric god-rays): 20 m menzilli, yüzeyden inen sinematik su altı perdeleri.
	// Güneşe tam dönük olunmadığında bile zarifçe okunur.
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
				float h1 = smoothstep(0.20, 1.18, kostik_yuzey(s, 0.068));
				float h2 = smoothstep(0.28, 1.32, kostik_yuzey(s + vec2(3.7, -2.1), 0.135));
				float h = h1 * 0.65 + h2 * 0.35;
				toplam += h * exp(-0.105 * t - 0.085 * derin) * smoothstep(0.0, 0.35, derin);
			}
			t += adim;
		}
		float yukari_destek = 0.78 + 0.42 * smoothstep(-0.25, 0.65, yon.y);
		float faz = (0.44 + 0.56 * pow(max(gd_su, 1e-5), 2.2)) * yukari_destek;
		vec3 huzme_rengi = mix(bs_yukari * 3.8, vec3(0.58, 0.94, 1.0) * isik_olcegi, 0.48);
		sonuc += huzme_rengi * toplam * adim * faz * huzme_gucu * 0.145;
	}

	// Su çizgisinin hemen altı: pencereye tırmanan suyun (menisküs) koyu bandı ve üstünde ince parlak kenar.
	float menisk = smoothstep(-0.0042, 0.0, liman_fark);
	sonuc = mix(sonuc, sonuc * 0.42 + bs_yon * 0.18, menisk * 0.85);
	sonuc += vec3(0.55, 0.66, 0.70) * isik_olcegi * smoothstep(-0.0007, 0.0, liman_fark) * 0.55;
	ALBEDO = sonuc;
}
