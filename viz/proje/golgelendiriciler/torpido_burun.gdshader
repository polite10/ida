// Torpido hidrodinamik burun dalgası ve konik su yarma köpük kılıfı (yalnız çizim).
// Torpido burnundan kuyruk eteğine konik açılan şeffaf su-köpük basınç örtüsü üzerinde:
//   - burun ucunda ve omuzda canlı gümüş-beyaz kavitasyon köpüğü,
//   - yüksek hızda arkaya doğru keskin kontrastla akan dikişsiz su akış çizgileri,
//   - ön/arka kenarlarda pürüzsüz saydam erime ve `beta_d` su altı soğurması.
// `TIME` kullanmaz; `akis_zamani` GDScript'ten sürülür, böylece duraklatmada tamamen donar.
shader_type spatial;
render_mode blend_mix, unshaded, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

uniform float akis_zamani = 0.0;
uniform float hiz_orani = 1.0;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform float isik_olcegi = 1.0;
uniform float yuzey_y = 0.0;
uniform float gorunurluk = 0.92;

varying vec3 dunya_konum;
varying vec2 akis_uv;

void vertex() {
	akis_uv = UV;
	float aci = UV.x * 6.28318530718;
	float u = UV.y;   // 0 = burun ucu, 1 = konik arka etek
	float h = clamp(hiz_orani, 0.0, 1.35);
	// Konik arka etekte hızla geriye akan hidrodinamik türbülans dalgası.
	float dalga = sin(u * 19.0 - akis_zamani * 15.0 + aci * 3.0) * 0.58
			+ cos(u * 31.0 - akis_zamani * 22.0 - aci * 5.0) * 0.42;
	VERTEX += NORMAL * dalga * 0.0056 * smoothstep(0.08, 0.95, u) * h;
	dunya_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float u = akis_uv.y;
	float aci = akis_uv.x * 6.28318530718;
	float h = clamp(hiz_orani, 0.0, 1.35);

	// Konik su yarma kılıfının siluet Fresnel parlaması (taktik kameradan belirgin konik halka).
	float ndv = clamp(abs(dot(normalize(NORMAL), normalize(VIEW))), 0.0, 1.0);
	float fresnel = pow(max(1.0 - ndv, 1e-5), 1.72);
	float kenar_parilti = pow(max(1.0 - ndv, 1e-5), 3.6);

	// Burun ucunda canlı gümüş-beyaz kavitasyon başlığı + omuz düşük basınç köpük halkası.
	float burun_kopuk = exp(-pow((u - 0.11) / 0.12, 2.0));
	float omuz = exp(-pow((u - 0.25) / 0.19, 2.0));

	// Arkaya doğru hızla akan yüksek kontrastlı dikişsiz su akış çizgileri (streamlines).
	float akis_1 = 0.5 + 0.5 * sin(aci * 8.0 + sin(u * 9.0 - akis_zamani * 10.5) * 1.25);
	float akis_2 = 0.5 + 0.5 * cos(aci * 14.0 - u * 5.2 - cos(u * 14.0 - akis_zamani * 16.0) * 0.95);
	float darbe_1 = 0.5 + 0.5 * sin(u * 17.0 - akis_zamani * 14.5 + cos(aci * 4.0) * 1.35);
	float darbe_2 = 0.5 + 0.5 * sin(u * 32.0 - akis_zamani * 23.0 - sin(aci * 6.0) * 1.15);
	float lif_ham = akis_1 * 0.58 + akis_2 * 0.42;
	float lifler = smoothstep(0.28, 0.86, lif_ham) * (0.42 + 0.58 * darbe_1);
	float keskin_serit = pow(smoothstep(0.42, 0.94, lif_ham), 1.6) * (0.45 + 0.55 * darbe_2);
	float ince_kopuk = smoothstep(0.38, 0.92, darbe_1 * 0.52 + darbe_2 * 0.48) * smoothstep(0.10, 0.48, u);

	// Ön uçta ve konik arka etekte pürüzsüz erime (arkaya doğru daha dolgun süzülüm).
	float bas_erime = smoothstep(0.0, 0.06, u);
	float govde_erime = 1.0 - smoothstep(0.56, 0.99, u);
	float lif_erime = 1.0 - smoothstep(0.68, 1.0, u);

	float temel_ortu = (fresnel * 0.78 + burun_kopuk * 0.52 + omuz * 0.44 + 0.14) * bas_erime * govde_erime;
	float lif_katman = (lifler * 0.64 + keskin_serit * 0.42 + ince_kopuk * 0.44) * bas_erime * lif_erime;
	float yogun = temel_ortu + lif_katman * (0.62 + 0.38 * fresnel);

	vec3 su_kopuk = vec3(0.72, 0.92, 0.98);
	vec3 kavit_beyaz = vec3(0.97, 0.995, 1.0);
	float parlaklik = clamp(
		fresnel * 0.52 + burun_kopuk * 0.68 + omuz * 0.46 + kenar_parilti * 0.56 + keskin_serit * 0.42,
		0.0,
		1.0
	);
	vec3 renk = mix(su_kopuk, kavit_beyaz, parlaklik) * clamp(isik_olcegi, 0.55, 1.35);

	// Su altı Beer-Lambert zayıflaması ve yüzey üstü kesimi.
	float uzaklik = length(dunya_konum - INV_VIEW_MATRIX[3].xyz);
	vec3 gecis = exp(-beta_d * min(uzaklik, 12.0) * 0.46);
	float su_alti = 1.0 - smoothstep(yuzey_y - 0.06, yuzey_y + 0.03, dunya_konum.y);
	float hiz_zarf = smoothstep(0.10, 0.80, h) * (0.78 + 0.34 * clamp(h, 0.0, 1.25));

	ALBEDO = renk * gecis * (1.10 + 0.42 * kenar_parilti + 0.28 * burun_kopuk + 0.20 * omuz);
	ALPHA = clamp(yogun * hiz_zarf * gorunurluk * su_alti, 0.0, 0.90);
}
