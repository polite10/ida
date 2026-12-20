// Su altı yüksek basınç kavitasyon darbe parlaması (W7-atis-simulasyon; yalnız çizim).
// Kısa süreli (~0,15 s), sıkı ve lokal, 3B türbülansla parçalanmış buz-beyazı / camgöbeği delme parlaması.
// Büyük yuvarlak beyaz top oluşturmaz; kırılan şamandıra parçalarını kapatmaz.
// `render_priority = 106` ile basınç titreşiminin (105) üstünde çizilir.
shader_type spatial;
render_mode blend_add, unshaded, depth_draw_never, fog_disabled, shadows_disabled;

uniform float ilerleme : hint_range(0.0, 1.0) = 0.0;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform float hdr_gucu = 1.45;
uniform float tohum = 0.0;

varying vec3 yerel_konum;
varying vec3 dunya_konum;

float kavitasyon_gurultu(vec3 p, float t) {
	float n = 0.0;
	n += 0.58 * sin(p.x * 6.8 + t * 11.0) * cos(p.y * 7.6 - t * 9.5) * sin(p.z * 7.1 + t * 8.5);
	n += 0.42 * cos(p.x * 14.2 - p.y * 13.0 + t * 16.0) * sin(p.z * 13.8 + t * 14.0);
	return n * 0.5 + 0.5;
}

void vertex() {
	yerel_konum = VERTEX;
	float g = kavitasyon_gurultu(VERTEX * 1.2 + vec3(tohum), ilerleme);
	VERTEX += NORMAL * (g - 0.5) * (0.20 + 0.16 * ilerleme);
	dunya_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float g = kavitasyon_gurultu(yerel_konum * 2.1 + vec3(tohum), ilerleme * 2.2);
	float ndv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float cekirdek = pow(max(ndv, 1e-5), 2.85);

	float zarf = smoothstep(0.0, 0.07, ilerleme) * pow(max(1.0 - ilerleme, 1e-5), 2.35);

	// İlk milisaniyelerde sıkı sıcak-beyaz çekirdek → keskin buz-beyazı → açık camgöbeği.
	vec3 soluk_sicak = vec3(1.0, 0.96, 0.88);
	vec3 buz_beyaz = vec3(0.86, 0.96, 1.0);
	vec3 mavi_kenar = vec3(0.48, 0.82, 0.95);
	vec3 merkez_renk = mix(soluk_sicak, buz_beyaz, smoothstep(0.05, 0.40, ilerleme));
	vec3 renk = mix(mavi_kenar, merkez_renk, smoothstep(0.22, 0.85, cekirdek + g * 0.22));

	float uzaklik = length(dunya_konum - INV_VIEW_MATRIX[3].xyz);
	vec3 gecis = exp(-beta_d * min(uzaklik, 6.0) * 0.45);

	ALBEDO = renk * hdr_gucu * (0.50 + 0.72 * cekirdek) * gecis;
	ALPHA = clamp(cekirdek * (0.58 + 0.52 * g) * zarf, 0.0, 0.92);
}
