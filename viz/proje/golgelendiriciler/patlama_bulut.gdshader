// Su altı kavitasyon köpüğü, enkaz/tortu lobları ve dip tortu bulutu (yalnız çizim).
// Alpha-blend (blend_mix) 3B çok-oktav türbülanslı hacimsel bulut katmanı:
//   - `darbe_zamani` GDScript'ten sürülür (`TIME` kullanmaz → duraklatmada tamamen donar),
//   - 0,26–0,34 genlikli 3B çok-oktav köşe bozulması + yüksek frekanslı köpük kabartısı ile
//     düzgün küre siluetini tamamen kırar,
//   - `pow(ndv, 1.85)` pürüzsüz duman benzeri kenar erimesiyle keskin daire sınırı oluşturmaz,
//   - üstten yönlü su altı aydınlanması, yüzey üstü kesimi ve `beta_d` Beer-Lambert soğurması.
// Malzeme `render_priority = 104` ile basınç titreşiminden (105) önce çizilir.
shader_type spatial;
render_mode blend_mix, unshaded, depth_draw_never, fog_disabled, shadows_disabled;

uniform float ilerleme : hint_range(0.0, 1.0) = 0.0;
uniform float darbe_zamani = 0.0;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform float tohum = 0.0;
uniform vec3 ic_renk = vec3(0.24, 0.34, 0.40);
uniform vec3 dis_renk = vec3(0.72, 0.86, 0.92);
uniform float yogunluk = 0.72;
uniform float kabuk_parlaklik = 0.0;
uniform float isik_olcegi = 1.0;
uniform float yuzey_y = 0.0;

varying vec3 yerel_konum;
varying vec3 dunya_konum;
varying vec3 dunya_normal;
varying float kabarti_degeri;

// Eksenlere hizalanmayan 4-oktav 3B türbülans (küre konturunu organik fokurdayan köpüğe kırar).
float turb3_cok(vec3 p, float t) {
	vec3 a = vec3(
		p.x * 0.86 + p.y * 0.42 - p.z * 0.28,
		-p.x * 0.36 + p.y * 0.84 + p.z * 0.40,
		p.x * 0.34 - p.y * 0.32 + p.z * 0.88
	);
	vec3 b = vec3(
		p.x * 0.62 - p.z * 0.78,
		p.y * 0.88 + p.x * 0.47,
		p.z * 0.64 + p.y * 0.76
	);
	float n = 0.0;
	n += 0.44 * sin(a.x * 2.4 + t * 1.4) * cos(a.y * 2.7 - t * 1.2) * sin(a.z * 2.5 + t * 1.1);
	n += 0.28 * cos(b.x * 5.1 - b.y * 4.6 + t * 2.4) * sin(b.z * 4.9 + a.x * 3.8 - t * 2.0);
	n += 0.17 * sin(a.y * 9.8 + b.z * 9.1 - t * 3.4) * cos(b.x * 8.7 + a.z * 7.4 + t * 2.9);
	n += 0.11 * sin(p.x * 17.6 - p.y * 16.2 + p.z * 15.8 - t * 4.8);
	return n * 0.5 + 0.5;
}

void vertex() {
	yerel_konum = VERTEX;
	float t = darbe_zamani > 0.0 ? darbe_zamani : ilerleme * 2.0;

	vec3 ornek_p = VERTEX * 1.18 + vec3(tohum, tohum * 0.63, -tohum * 0.41);
	float g_iri = turb3_cok(ornek_p, t * 0.88);
	float g_ince = turb3_cok(VERTEX * 2.85 - vec3(tohum * 0.57), t * 1.55);
	float g_yatay = turb3_cok(ornek_p.yzx + vec3(3.7, -2.1, 1.9), t * 0.74);

	// 0,26–0,34 genlikli güçlü 3B hacimsel bozulma + yüksek frekanslı köpük kabartısı.
	float genlik = mix(0.26, 0.34, clamp(ilerleme * 0.75 + kabuk_parlaklik * 0.30, 0.0, 1.0));
	float kabarti = (g_iri - 0.46) * genlik + (g_ince - 0.50) * (0.09 + 0.06 * kabuk_parlaklik);

	// Küresel simetriyi tamamen kıran organik teğetsel / yukarı doğru fokurdama kayması.
	vec3 asimetri = vec3(
		(g_yatay - 0.5) * 0.16,
		(g_iri - 0.38) * 0.18 + 0.06 * ilerleme,
		(g_ince - 0.5) * 0.16
	);
	VERTEX += NORMAL * kabarti + asimetri;
	kabarti_degeri = g_iri * 0.65 + g_ince * 0.35;

	dunya_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	dunya_normal = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	float t = darbe_zamani > 0.0 ? darbe_zamani : ilerleme * 2.0;
	vec3 p = yerel_konum;

	// Domain-warped 3B çok-oktav fokurdayan köpük ve tortu iç dokusu.
	float g1 = turb3_cok(p * 1.55 + vec3(tohum, tohum * 0.63, -tohum * 0.41), t * 0.95);
	vec3 bukum = vec3(g1 - 0.5, (g1 - 0.5) * 0.8, 0.5 - g1) * 0.42;
	float g2 = turb3_cok(p * 3.35 + bukum - vec3(tohum * 0.73), t * 1.55);
	float g_kopuk = turb3_cok(p * 6.40 - bukum * 1.2 + vec3(tohum * 0.31), t * 2.15);
	float g = g1 * 0.50 + g2 * 0.32 + g_kopuk * 0.18;

	// Pürüzsüz duman benzeri kenar erimesi: ndv=0'da kesinlikle 0'a iner (keskin daire sınırı yok).
	float ndv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float kenar_erime = pow(max(ndv, 1e-5), 1.85);

	// Kenarlardan başlayarak organik türbülansla dağılma.
	float esik = 0.10 + ilerleme * 0.74;
	float erime = smoothstep(esik - 0.24, esik + 0.32, g * 0.74 + kenar_erime * 0.46);
	float zarf = smoothstep(0.0, 0.08, ilerleme) * pow(max(1.0 - ilerleme, 1e-5), 1.20);

	// Üstten gelen su altı ışığı + iç kabartı hacim gölgelemesi (cam top Fresnel kenarı yok).
	float ust_isik = 0.58 + 0.46 * clamp(dunya_normal.y * 0.5 + 0.5 + (g2 - 0.5) * 0.35, 0.0, 1.0);
	float kabartma_isik = 0.78 + 0.38 * smoothstep(0.28, 0.82, kabarti_degeri * 0.55 + g_kopuk * 0.45);

	float kopuk_orani = clamp(g * 0.68 + (1.0 - kenar_erime) * 0.18 + (g_kopuk - 0.45) * 0.42 - ilerleme * 0.14, 0.0, 1.0);
	vec3 temel_renk = mix(ic_renk, dis_renk, smoothstep(0.20, 0.84, kopuk_orani));

	// Kavitasyon köpüğü loblarında fokurdayan iç beyaz-siyan kabartılar (keskin çember parlaması yok).
	if (kabuk_parlaklik > 0.0) {
		vec3 kopuk_tepe = vec3(0.86, 0.96, 1.0);
		float kopuk_maske = smoothstep(0.42, 0.86, g2 * 0.55 + g_kopuk * 0.45)
				* (0.45 + 0.55 * ust_isik)
				* smoothstep(0.05, 0.45, kenar_erime)
				* (1.0 - ilerleme * 0.40);
		temel_renk = mix(temel_renk, kopuk_tepe, clamp(kopuk_maske * kabuk_parlaklik, 0.0, 0.82));
	}
	temel_renk *= ust_isik * kabartma_isik * clamp(isik_olcegi, 0.55, 1.35);

	// Su altı Beer-Lambert zayıflaması ve yüzey üstü kesimi.
	float uzaklik = length(dunya_konum - INV_VIEW_MATRIX[3].xyz);
	vec3 gecis = exp(-beta_d * min(uzaklik, 12.0) * 0.45);
	float su_alti = 1.0 - smoothstep(yuzey_y - 0.10, yuzey_y + 0.05, dunya_konum.y);

	ALBEDO = temel_renk * gecis;
	ALPHA = clamp(erime * kenar_erime * zarf * yogunluk * su_alti, 0.0, 0.84);
}
