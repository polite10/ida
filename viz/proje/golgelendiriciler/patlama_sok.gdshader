// Su altı hidrostatik şok dalga kabuğu (W7-atis-simulasyon; yalnız çizim).
// Jilet gibi ince kenarlı (yüksek Fresnel kuvveti) akustik basınç ve su kırılması dalgası:
// buz-beyazı → camgöbeği geçiş, neon kırmızılık yok, `beta_d` su altı zayıflaması.
// Malzeme `render_priority = 105` ile kavitasyon bulutundan (104) sonra çizilir.
shader_type spatial;
render_mode blend_add, unshaded, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

uniform float ilerleme : hint_range(0.0, 1.0) = 0.0;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform float hdr_gucu = 1.75;

varying vec3 dunya_konum;

void vertex() {
	dunya_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float ndv = clamp(abs(dot(normalize(NORMAL), normalize(VIEW))), 0.0, 1.0);
	float kenar = pow(1.0 - ndv, 4.5);
	float ince_halka = smoothstep(0.72, 0.96, 1.0 - ndv) * 0.22;

	// İnce akustik basınç kırışıklığı (prosedürel; doku yok, W5-K62).
	float titresim = 0.90 + 0.10 * sin(dunya_konum.x * 20.0 + ilerleme * 26.0)
			* cos(dunya_konum.y * 20.0 - ilerleme * 22.0)
			* sin(dunya_konum.z * 20.0 + ilerleme * 18.0);

	float zarf = smoothstep(0.0, 0.05, ilerleme) * pow(max(1.0 - ilerleme, 0.0), 2.0);
	vec3 buz_beyaz = vec3(0.92, 0.98, 1.0);
	vec3 camgobegi = vec3(0.46, 0.84, 0.94);
	vec3 renk = mix(buz_beyaz, camgobegi, smoothstep(0.08, 0.58, ilerleme));

	// Su altı Beer-Lambert mesafe soğurması.
	float uzaklik = length(dunya_konum - INV_VIEW_MATRIX[3].xyz);
	vec3 gecis = exp(-beta_d * min(uzaklik, 8.0) * 0.48);

	ALBEDO = renk * hdr_gucu * titresim * gecis;
	ALPHA = clamp((kenar * 1.25 + ince_halka) * zarf, 0.0, 1.0);
}
