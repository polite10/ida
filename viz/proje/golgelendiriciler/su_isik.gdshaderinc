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

// Araç–su teması (W5-viz-son; yalnız çizim). Değerleri `kopuk.gd` hesaplar: aracın sim'den gelen konumu, baş
// yönü, hızı ve su çizgisine göre batıklığı. Köpük iki yerden gelir: (1) gövdenin su çizgisi ayak izinin
// (sınır kutusu, köşeleri yuvarlatılmış) dışındaki dar hale, hareket yönüne bakan yanda daha güçlü; (2) yüzeyin
// hemen arkasında gövde olan pikseller (`yol`: su içindeki kısa yol). Güç sıfırken (araç duruyor ya da dalmış)
// hiçbir şey çizilmez ve doku okunmaz.
uniform vec3 temas_merkezi = vec3(0.0, -1000.0, 0.0);   // aracın REF noktası (Godot dünyası)
uniform vec4 temas_ekseni = vec4(0.0, -1.0, 0.0, 0.0);  // xy: gövde ileri yönü (xz, birim); zw: hız yönü (xz)
uniform vec2 temas_yari = vec2(0.235, 0.29);            // ayak izinin yarı boyu ve yarı eni (m)
uniform float temas_gucu = 0.0;                         // 0 … ~1,3
// Halenin payı (0 … 1). Ayak izi gövdenin en geniş kesitidir ve yalnız araç yüzerken su çizgisine denk gelir; gövde
// suya gömüldükçe (üstü su çizgisinde) su çizgisi kesiti daralır, hale gövdeden açıkta kalırdı. O durumda hale
// söner ve köpük yalnız (2)'den, gövdenin yüzeyle gerçekten kesiştiği yerden gelir.
uniform float temas_hale = 1.0;

float temas_kopugu(float yol, vec3 konum, float uzaklik) {
	vec2 d = konum.xz - temas_merkezi.xz;
	if (temas_gucu <= 0.002 || dot(d, d) > 1.44) {
		return 0.0;
	}
	vec2 ileri = temas_ekseni.xy;
	vec2 yerel = vec2(dot(d, ileri), dot(d, vec2(-ileri.y, ileri.x)));
	vec2 q = abs(yerel) - (temas_yari - vec2(0.02)) + vec2(0.09);
	float sdf = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - 0.09;
	float guc = min(temas_gucu, 1.0);
	float gen = 0.012 + 0.07 * guc;
	float on = 0.35 + 0.65 * smoothstep(-0.35, 0.35, dot(normalize(d + vec2(1e-5)), temas_ekseni.zw));
	float hale = (1.0 - smoothstep(0.0, gen, sdf)) * smoothstep(-0.05, -0.01, sdf) * on * temas_hale;
	// Yüzeyin hemen arkasındaki gövde: yalnız birkaç milimetre–santimetrelik su tabakası köpürür.
	float genb = 0.006 + 0.016 * guc;
	float bant = 1.0 - smoothstep(genb * 0.3, genb, yol);
	float g = kopuk_gurultusu(ruzgar_dokusu, konum.xz, uzaklik);
	float ortu = max(hale * smoothstep(0.47, 0.61, g + hale * 0.16), bant * smoothstep(0.48, 0.62, g + bant * 0.2) * mix(0.6, 0.18, temas_hale));
	return ortu * min(guc * 1.2, 0.8);
}

// Uzaktaki su, baktığı yöndeki göğün ufuk rengine karışır: ufukta su ile gök aynı renkte buluşur.
vec3 su_pusu(vec3 renk, float uzaklik, vec3 V) {
	float pus = 1.0 - exp(-uzaklik * pus_yogunlugu);
	vec3 ufuk = gok_taban(normalize(vec3(-V.x, 0.0, -V.z) + vec3(1e-5, 0.0, 0.0)), gunes_yonu) * gok_parlakligi;
	return mix(renk, ufuk, pus);
}
