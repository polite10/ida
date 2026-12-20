// Su altı hidrostatik basınç titreşimi (yalnız çizim).
// Kusursuz geometrik küre/çember silueti oluşturmadan 3B çok-oktav türbülansla parçalanmış,
// ince kırılmalı, düşük opaklıklı (<= 0,14) ve çok hızlı sönen (0,22 s) zarif su altı basınç titreşimi.
// `TIME` kullanmaz; `ilerleme` GDScript'ten sürülür → duraklatmada tamamen donar.
// Malzeme `render_priority = 105` ile köpük/tortu bulutlarından (104) sonra çizilir.
shader_type spatial;
render_mode blend_add, unshaded, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

uniform float ilerleme : hint_range(0.0, 1.0) = 0.0;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform float hdr_gucu = 0.95;
uniform float yuzey_y = 100.0;
uniform float tohum = 0.0;

varying vec3 yerel_konum;
varying vec3 dunya_konum;

float sok_turb3(vec3 p, float t) {
	vec3 q = p + vec3(p.y * 0.45 - p.z * 0.35, p.z * 0.40 + p.x * 0.30, p.x * 0.35 - p.y * 0.40);
	float n = 0.0;
	n += 0.50 * sin(q.x * 3.8 + t * 5.2) * cos(q.y * 4.1 - t * 4.6) * sin(q.z * 3.9 + t * 4.1);
	n += 0.32 * cos(q.x * 7.9 - q.z * 6.8 + t * 8.4) * sin(q.y * 8.3 + q.x * 5.2 - t * 7.2);
	n += 0.18 * sin(q.z * 14.5 + q.y * 13.1 - q.x * 11.4 + t * 11.5);
	return n * 0.5 + 0.5;
}

void vertex() {
	yerel_konum = VERTEX;
	// Küre siluetini 3B türbülansla kır; kusursuz sabun balonu / çember oluşmasını engelle.
	float g = sok_turb3(VERTEX * 1.35 + vec3(tohum), ilerleme * 1.4);
	float bozulma = (g - 0.5) * (0.16 + 0.14 * ilerleme);
	VERTEX += NORMAL * bozulma;
	dunya_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float ndv = clamp(abs(dot(normalize(NORMAL), normalize(VIEW))), 0.0, 1.0);

	// Sert dış beyaz çember yerine: dış sınırda (ndv -> 0) sıfıra eriyen yumuşak kırılma kuşağı.
	float kenar_yumusatma = smoothstep(0.02, 0.34, ndv);
	float ic_kusak = pow(max(1.0 - ndv, 1e-5), 2.35) * kenar_yumusatma;

	// 3B çok-oktav türbülansla kesikli su altı akustik parıltılarına parçala.
	float t1 = sok_turb3(yerel_konum * 1.9 + vec3(tohum * 1.13), ilerleme * 2.2);
	float t2 = sok_turb3(yerel_konum * 4.2 - vec3(tohum * 0.71), ilerleme * 3.4);
	float kirilma = smoothstep(0.32, 0.86, t1 * 0.62 + t2 * 0.38);
	float ince_titresim = 0.58 + 0.42 * sin(dunya_konum.x * 16.0 + dunya_konum.z * 14.0 + ilerleme * 24.0)
			* cos(dunya_konum.y * 18.0 - ilerleme * 19.0);

	float zarf = smoothstep(0.0, 0.08, ilerleme) * pow(max(1.0 - ilerleme, 1e-5), 2.55);
	vec3 kirilma_acik = vec3(0.76, 0.94, 0.99);
	vec3 camgobegi = vec3(0.32, 0.80, 0.92);
	vec3 renk = mix(kirilma_acik, camgobegi, smoothstep(0.06, 0.52, ilerleme));

	// Su altı Beer-Lambert mesafe soğurması ve yüzey üstü kesimi.
	float uzaklik = length(dunya_konum - INV_VIEW_MATRIX[3].xyz);
	vec3 gecis = exp(-beta_d * min(uzaklik, 10.0) * 0.50);
	float su_alti = 1.0 - smoothstep(yuzey_y - 0.08, yuzey_y + 0.04, dunya_konum.y);

	float maske = ic_kusak * kirilma * (0.65 + 0.35 * ince_titresim);
	ALBEDO = renk * min(hdr_gucu, 1.15) * 0.82 * gecis;
	ALPHA = clamp(maske * zarf * su_alti * 0.34, 0.0, 0.14);
}
