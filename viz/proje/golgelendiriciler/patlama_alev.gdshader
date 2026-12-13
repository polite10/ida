// Su altı yüksek basınç kavitasyon darbe parlaması (W7-atis-simulasyon; yalnız çizim).
// Kısa süreli (~0,16 s), küçük, keskin buz-beyazı / soluk sıcak çekirdek parlaması.
// Arcade ateş topu değildir; `render_priority = 106` ile şok dalgasının (105) üstünde çizilir.
shader_type spatial;
render_mode blend_add, unshaded, depth_draw_never, fog_disabled, shadows_disabled;

uniform float ilerleme : hint_range(0.0, 1.0) = 0.0;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform float hdr_gucu = 2.2;
uniform float tohum = 0.0;

varying vec3 yerel_konum;
varying vec3 dunya_konum;

float kavitasyon_gurultu(vec3 p, float t) {
	float n = 0.0;
	n += 0.60 * sin(p.x * 7.4 + t * 12.0) * cos(p.y * 8.1 - t * 10.0) * sin(p.z * 7.7 + t * 9.0);
	n += 0.40 * cos(p.x * 15.0 - p.y * 13.5 + t * 18.0) * sin(p.z * 14.2 + t * 15.0);
	return n * 0.5 + 0.5;
}

void vertex() {
	yerel_konum = VERTEX;
	float g = kavitasyon_gurultu(VERTEX + vec3(tohum), ilerleme);
	VERTEX += NORMAL * (g - 0.5) * (0.10 + 0.14 * ilerleme);
	dunya_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float g = kavitasyon_gurultu(yerel_konum * 1.8 + vec3(tohum), ilerleme * 2.0);
	float ndv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float cekirdek = pow(ndv, 1.9);

	float zarf = smoothstep(0.0, 0.08, ilerleme) * pow(max(1.0 - ilerleme, 0.0), 2.1);

	// İlk milisaniyelerde çok hafif soluk sıcak çekirdek → keskin buz-beyazı → açık camgöbeği.
	vec3 soluk_sicak = vec3(1.0, 0.97, 0.90);
	vec3 buz_beyaz = vec3(0.88, 0.96, 1.0);
	vec3 mavi_kenar = vec3(0.56, 0.84, 0.96);
	vec3 merkez_renk = mix(soluk_sicak, buz_beyaz, smoothstep(0.05, 0.42, ilerleme));
	vec3 renk = mix(mavi_kenar, merkez_renk, smoothstep(0.18, 0.85, cekirdek + g * 0.18));

	float uzaklik = length(dunya_konum - INV_VIEW_MATRIX[3].xyz);
	vec3 gecis = exp(-beta_d * min(uzaklik, 6.0) * 0.45);

	ALBEDO = renk * hdr_gucu * (0.55 + 0.75 * cekirdek) * gecis;
	ALPHA = clamp((cekirdek * 0.92 + g * 0.14) * zarf, 0.0, 1.0);
}
