// Su altı kavitasyon & dip tortu bulutu (W7-atis-simulasyon; yalnız çizim).
// Alpha-blend (blend_mix) 3B sinüs türbülanslı hacimsel bulut katmanı: iç koyu tortu →
// dış kavitasyon köpüğü, üstten yönlü su altı aydınlanması, yüzey kesimi ve `beta_d` soğurması.
// Malzeme `render_priority = 104` ile şok dalgasından (105) önce çizilir.
shader_type spatial;
render_mode blend_mix, unshaded, depth_draw_never, fog_disabled, shadows_disabled;

uniform float ilerleme : hint_range(0.0, 1.0) = 0.0;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform float tohum = 0.0;
uniform vec3 ic_renk = vec3(0.28, 0.36, 0.40);
uniform vec3 dis_renk = vec3(0.68, 0.80, 0.86);
uniform float yogunluk = 0.72;
uniform float isik_olcegi = 1.0;
uniform float yuzey_y = 0.0;

varying vec3 yerel_konum;
varying vec3 dunya_konum;
varying vec3 dunya_normal;

float turb3(vec3 p, float t) {
	float n = 0.0;
	n += 0.50 * sin(p.x * 4.3 + t * 2.4) * cos(p.y * 4.7 - t * 2.1) * sin(p.z * 4.5 + t * 1.9);
	n += 0.32 * cos(p.x * 8.9 - p.y * 7.8 + t * 3.8) * sin(p.z * 8.3 + p.x * 6.5 - t * 3.2);
	n += 0.18 * sin(p.y * 15.2 + p.z * 14.1 - t * 4.6);
	return n * 0.5 + 0.5;
}

void vertex() {
	yerel_konum = VERTEX;
	float g = turb3(VERTEX * 1.25 + vec3(tohum), ilerleme * 1.4);
	vec3 kayma = NORMAL * (g - 0.46) * (0.20 + 0.34 * ilerleme);
	VERTEX += kayma;
	dunya_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	dunya_normal = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	float g1 = turb3(yerel_konum * 1.65 + vec3(tohum), ilerleme * 1.5);
	float g2 = turb3(yerel_konum * 3.35 - vec3(tohum * 0.73), ilerleme * 2.2);
	float g = g1 * 0.68 + g2 * 0.32;

	float ndv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float profil = pow(ndv, 1.18);

	// Kenarlardan başlayarak organik türbülansla dağılma.
	float esik = ilerleme * 0.86;
	float erime = smoothstep(esik - 0.24, esik + 0.34, g * 0.62 + profil * 0.56);
	float zarf = smoothstep(0.0, 0.06, ilerleme) * pow(max(1.0 - ilerleme, 0.0), 1.32);

	// Üstten gelen su altı ışığıyla yumuşak 3B hacim gölgelemesi.
	float ust_isik = 0.66 + 0.40 * clamp(dunya_normal.y * 0.5 + 0.5, 0.0, 1.0);
	float kopuk_orani = clamp((1.0 - profil) * 0.52 + g * 0.54 - ilerleme * 0.18, 0.0, 1.0);
	vec3 temel_renk = mix(ic_renk, dis_renk, smoothstep(0.18, 0.86, kopuk_orani));
	temel_renk *= ust_isik * clamp(isik_olcegi, 0.55, 1.35);

	// Su altı Beer-Lambert zayıflaması ve yüzey üstü kesimi.
	float uzaklik = length(dunya_konum - INV_VIEW_MATRIX[3].xyz);
	vec3 gecis = exp(-beta_d * min(uzaklik, 10.0) * 0.45);
	float su_alti = smoothstep(yuzey_y + 0.05, yuzey_y - 0.10, dunya_konum.y);

	ALBEDO = temel_renk * gecis;
	ALPHA = clamp(erime * zarf * smoothstep(0.04, 0.50, ndv + g * 0.20) * yogunluk * su_alti, 0.0, 0.90);
}
