// Su yüzeyinin ince pürüzü (yalnız gölgeleme; geometri değişmez, A2 §3.4). Konum dünya XZ düzlemindedir.
// Dört ölçekte, farklı yönlerde kayan eğim katmanları toplanır: ölçekler birbirinin katı olmadığı için
// doku yinelemesi göze batmaz. Her katman kendi uzaklığında sönümlenir (uzakta titreme olmasın); sönümlenen
// kısmın eğim varyansı döndürülür, gölgeleme onu pürüz olarak kullanır (ufka doğru parıltı genişler).
// Sim'de dalga yoksa yüzey geometrisi düzdür; buradaki pürüz sim verisi değildir (W5-K61).
uniform sampler2D ayrinti_1 : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D ayrinti_2 : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D ruzgar_dokusu : filter_linear_mipmap, repeat_enable;
uniform float zaman = 0.0;          // yalnız ayrıntı dokusunun kayması (görsel)
uniform float ayrinti_gucu = 2.0;   // eğim kazancı (hafif rüzgârda dalgacık eğimi ~0,1–0,2)
// Su çizgisi geçişi (W5-viz-son): kameranın önündeki sanal pencere düzleminin uzaklığı (m). Yüzeyin bundan yakın
// parçası çizilmez; pencere noktası su altında kalan pikseller su altı, ötekiler su üstü görüntüsünü alır
// (`ana.gd` `_su_alti_guncelle`, `su_alti_son.gdshader`, `su_cizgisi_sade.gdshader`). Üçünde aynı değer olmalıdır.
uniform float liman_uzakligi = 0.12;

vec2 _su_cevir(vec2 p, float c, float s) {
	return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

vec2 _su_katman(sampler2D d, vec2 konum, float c, float s, float olcek, vec2 hiz) {
	// Rüzgâr yönünde uzamış sırtlar: yerel eksenlerden biri sıkıştırılır.
	vec2 uv = _su_cevir(konum, c, s) * vec2(olcek, olcek * 0.52) + zaman * hiz;
	vec2 e = texture(d, uv).xy * 2.0 - 1.0;
	// Dokunun eksenindeki eğimi dünya eksenine geri çevir.
	return _su_cevir(e, c, -s);
}

// Dönüş: xy = eğim (∂ζ/∂x, ∂ζ/∂z); z = çözülmeyen eğim varyansı.
// katman: 4 (tam) ya da 2 (sade: yalnız orta ölçekler, rüzgâr lekesi yok).
vec3 ayrinti_egimi(vec2 konum, float uzaklik, int katman) {
	vec2 e = vec2(0.0);
	float varyans = 0.0;
	float w;
	float leke = 1.0;
	if (katman > 2) {
		// ~0,4 m sırtlar
		w = 1.0 / (1.0 + uzaklik * uzaklik / (17.0 * 17.0));
		e += _su_katman(ayrinti_2, konum, -0.416, 0.909, 0.27, vec2(0.031, 0.012)) * 0.40 * w;
		varyans += 0.40 * 0.40 * (1.0 - w * w);
		// ~1,6 m sırtlar
		w = 1.0 / (1.0 + uzaklik * uzaklik / (110.0 * 110.0));
		e += _su_katman(ayrinti_1, konum, 0.866, 0.5, 0.071, vec2(0.014, -0.006)) * 0.30 * w;
		varyans += 0.30 * 0.30 * (1.0 - w * w);
	} else {
		// Sade (W5-viz-son): yine iki doku örneği, ama ölçekler küçük (≈0,2 m ve ≈0,9 m sırtlar). Büyük, yumuşak
		// lekeler yerine yakında ince dalgacık görünür; uzakta çözülmeyen kısım pürüz (varyans) olarak döner.
		w = 1.0 / (1.0 + uzaklik * uzaklik / (11.0 * 11.0));
		e += _su_katman(ayrinti_2, konum, -0.416, 0.909, 0.55, vec2(0.050, 0.019)) * 0.34 * w;
		varyans += 0.34 * 0.34 * (1.0 - w * w);
		w = 1.0 / (1.0 + uzaklik * uzaklik / (70.0 * 70.0));
		e += _su_katman(ayrinti_1, konum, 0.866, 0.5, 0.125, vec2(0.020, -0.009)) * 0.26 * w;
		varyans += 0.26 * 0.26 * (1.0 - w * w);
		leke = 0.8;
	}
	if (katman > 2) {
		// ~0,12 m kılcal dalgacıklar (yalnız yakında)
		w = 1.0 / (1.0 + uzaklik * uzaklik / (5.0 * 5.0));
		e += _su_katman(ayrinti_1, konum, 0.955, 0.296, 0.93, vec2(0.085, 0.04)) * 0.30 * w;
		varyans += 0.30 * 0.30 * (1.0 - w * w);
		// ~6 m uzun salınım
		w = 1.0 / (1.0 + uzaklik * uzaklik / (480.0 * 480.0));
		e += _su_katman(ayrinti_2, konum, -0.857, 0.515, 0.019, vec2(0.006, 0.003)) * 0.20 * w;
		varyans += 0.20 * 0.20 * (1.0 - w * w);
		// Rüzgâr lekeleri: onlarca metrelik alanlarda pürüz artar ya da azalır (durgun ve çırpıntılı kuşaklar).
		float r = texture(ruzgar_dokusu, konum * 0.0037 + zaman * vec2(0.0011, 0.0007)).r;
		leke = mix(0.42, 1.28, smoothstep(0.30, 0.70, r));
	}
	// Varyans kazançtan bağımsız ölçeklenir: uzak alanın pürüzü (yansıtma, parıltı genişliği) ayrı ayarlanır.
	return vec3(e * ayrinti_gucu * leke, varyans * leke * leke * 0.33);
}
