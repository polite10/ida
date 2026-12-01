// Ortak gök modeli (W5-viz-deniz): gök gölgelendiricisi, su yüzeyindeki yansıma ve yüzeyin alttan
// görünüşü aynı işlevi kullanır; böylece üçü birbiriyle tutarlı kalır. Yalnız çizim: renkler görsel
// seçimdir, güneşin yönü ve gücü A2 `ortam` iletisinden gelir (ana.gd).
uniform sampler2D bulut_dokusu : filter_linear_mipmap, repeat_enable;
uniform vec3 gok_tepe = vec3(0.07, 0.20, 0.52);     // doğrusal RGB
uniform vec3 gok_ufuk = vec3(0.46, 0.62, 0.80);
uniform vec3 gunes_rengi = vec3(1.0, 0.95, 0.86);
uniform float gok_parlakligi = 1.0;
uniform float bulut_ortusu = 0.5;                   // 0: bulutsuz, 1: kapalı

// Bulutsuz gök: ufukta pus, tepede koyu mavi, güneşin çevresinde ileri saçılım halesi.
vec3 gok_taban(vec3 d, vec3 gunes) {
	float h = max(d.y, 0.0);
	float t = 1.0 - exp(-h * 3.6);
	vec3 c = mix(gok_ufuk, gok_tepe, t);
	float gd = max(dot(d, gunes), 0.0);
	float g2 = gd * gd;
	float g4 = g2 * g2;
	float g8 = g4 * g4;
	float g32 = g8 * g8 * g8 * g8;
	c += gunes_rengi * (0.07 * g4 + 0.16 * g32 + 0.5 * g32 * g32 * g32 * g32) * (1.0 - 0.55 * t);
	// Ufuk çizgisinin hemen üstünde ince, daha açık pus bandı.
	c = mix(c, gok_ufuk * 1.08, exp(-h * 22.0) * 0.55);
	return c;
}

float bulut_gurultusu(vec2 uv) {
	return texture(bulut_dokusu, uv * 0.045).r * 0.58 + texture(bulut_dokusu, uv * 0.131 + vec2(0.37, 0.11)).r * 0.29
			+ texture(bulut_dokusu, uv * 0.41 + vec2(0.71, 0.53)).r * 0.13;
}

// d: bakış yönü (dünya). disk: güneş diski çizilsin mi (0/1). bulut: bulut ayrıntısı (0: yok).
vec3 gok_rengi(vec3 d, vec3 gunes, float disk, float bulut) {
	vec3 c = gok_taban(d, gunes);
	float gd = max(dot(d, gunes), 0.0);
	float ortu = 0.0;
	if (bulut > 0.0 && bulut_ortusu > 0.0 && d.y > 0.015) {
		vec2 uv = d.xz / (d.y + 0.11);
		float g = bulut_gurultusu(uv);
		float esik = mix(0.78, 0.30, bulut_ortusu);
		float yog = smoothstep(esik, esik + 0.20, g);
		// Güneşe doğru kaydırılmış ikinci örnek: bulutun güneşe bakan kenarı aydınlık, öteki yanı gölgeli.
		float g2 = bulut_gurultusu(uv + normalize(gunes.xz + vec2(1e-4)) * 0.22);
		float isik = clamp(0.62 + (g - g2) * 3.2, 0.0, 1.0);
		vec3 golge = mix(gok_ufuk, vec3(0.55, 0.58, 0.64), 0.55) * 0.82;
		vec3 aydin = mix(vec3(1.0), gunes_rengi, 0.5) * 0.94;
		vec3 br = mix(golge, aydin, isik);
		// Ufka yakın bulutlar pusa karışır.
		float ufuk_pusu = exp(-d.y * 9.0);
		br = mix(br, gok_ufuk * 1.05, ufuk_pusu * 0.85);
		ortu = yog * smoothstep(0.015, 0.09, d.y) * bulut;
		c = mix(c, br, ortu * 0.94);
	}
	if (disk > 0.0) {
		c += gunes_rengi * smoothstep(0.99988, 0.99996, gd) * 55.0 * disk * (1.0 - ortu);
	}
	return c;
}

// Köpüğün rengi (temas köpüğü, iz, dalış halkası): gök ışığı ve güneşle aydınlanan beyaz. Yalnız çizim.
vec3 kopuk_rengi(float gunes) {
	return (gok_ufuk * 0.38 + vec3(0.56)) * gok_parlakligi * (0.55 + 0.30 * gunes);
}

// Köpük dokusu: iki ölçekte gürültü (≈8 cm ve ≈3 cm). Açık LOD: dallanma içinde çağrılabilir (türev gerekmez).
float kopuk_gurultusu(sampler2D d, vec2 p, float uzaklik) {
	float lod = clamp(log2(max(uzaklik, 1.0)) - 0.5, 0.0, 6.0);
	return textureLod(d, p * 4.3, lod).r * 0.55 + textureLod(d, p * 12.7 + vec2(0.37, 0.11), lod + 1.5).r * 0.45;
}
