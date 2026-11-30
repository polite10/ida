// Su yüzeyinin üstten gölgelenmesi (iki kademe ortak): Fresnel yansıtma, gök yansıması, güneş parıltısı,
// ufuk pusu ve su çizgisi. `gok_ortak.gdshaderinc` ve `su_ayrinti.gdshaderinc` bu dosyadan önce eklenmiş olmalıdır.
uniform vec3 gunes_yonu = vec3(0.45, 0.78, 0.43);   // Godot dünyası, sahneden güneşe
uniform float gunes_gucu = 1.2;
uniform float pus_yogunlugu = 0.002;                // 1/m; uzaktaki su ufuk pusuna karışır

// Pürüzlü yüzeyde sıyıran bakışın ortalama yansıtması: çözülmeyen eğimler bakış açısını büyütür
// (ufka yakın su göğü tam yansıtmaz, gökten biraz koyu kalır).
float su_fresnel(float nv, float varyans) {
	float c = min(1.0, sqrt(nv * nv + varyans * 0.7 + 0.0004));
	float f1 = 1.0 - c;
	float f2 = f1 * f1;
	return 0.02 + 0.98 * f2 * f2 * f1;
}

// Yansıyan gök. Pürüz arttıkça yansıma daha yüksekten (daha koyu gökten) örneklenir.
vec3 su_yansimasi(vec3 n, vec3 V, float varyans, float bulut) {
	vec3 R = reflect(-V, n);
	R.y = abs(R.y) + sqrt(varyans) * 0.45 + 0.004;
	R = normalize(R);
	return gok_rengi(R, gunes_yonu, 0.0, bulut) * gok_parlakligi;
}

// Güneş parıltısı (GGX dağılımı). Yakında dar ve keskin, uzakta pürüzle genişler.
vec3 su_pariltisi(vec3 n, vec3 V, float varyans) {
	vec3 H = normalize(gunes_yonu + V);
	float nh = max(dot(n, H), 0.0);
	float vh = max(dot(V, H), 0.0);
	float nl = max(dot(n, gunes_yonu), 0.0);
	float a = clamp(0.045 + sqrt(varyans) * 1.1, 0.045, 0.6);
	float a2 = a * a;
	float p = nh * nh * (a2 - 1.0) + 1.0;
	float D = a2 / (3.14159265 * p * p);
	float f1 = 1.0 - vh;
	float f2 = f1 * f1;
	float F = 0.02 + 0.98 * f2 * f2 * f1;
	float s = D * F * nl / (4.0 * max(vh * vh, 0.02));
	return gunes_rengi * gunes_gucu * min(s, 24.0);
}

// Su çizgisi: yüzeyin bir cisme değdiği yerde ince, açık renkli temas çizgisi (ıslak kenar parıltısı).
// yol: yüzey noktasından arkadaki geometriye bakış ışını boyunca uzaklık (m). Uzakta görünmez.
vec3 su_cizgisi(vec3 renk, float yol, float uzaklik) {
	float genislik = 0.006 + uzaklik * 0.0022;
	float cizgi = (1.0 - smoothstep(genislik * 0.35, genislik, yol)) * (1.0 - smoothstep(12.0, 30.0, uzaklik));
	return mix(renk, gok_ufuk * gok_parlakligi * 1.05, cizgi * 0.5);
}

// Uzaktaki su, baktığı yöndeki göğün ufuk rengine karışır: ufukta su ile gök aynı renkte buluşur.
vec3 su_pusu(vec3 renk, float uzaklik, vec3 V) {
	float pus = 1.0 - exp(-uzaklik * pus_yogunlugu);
	vec3 ufuk = gok_taban(normalize(vec3(-V.x, 0.0, -V.z) + vec3(1e-5, 0.0, 0.0)), gunes_yonu) * gok_parlakligi;
	return mix(renk, ufuk, pus);
}
