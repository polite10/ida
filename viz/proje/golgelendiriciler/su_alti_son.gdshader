// Su altı son işlemi (tam kademe, kamera su altındayken): her piksel için kameraya olan
// uzaklık z ile I = J·e^{−β_d·(z + d_nesne)} + B∞·(1 − e^{−β_b·z}) (07 §2.5 fenomenolojik
// model; değerler A2 `ortam` iletisinden). d_nesne: nesnenin ortalama yüzeyden derinliği
// (güneş ışığının nesneye inerken soğurulması; yaklaşım).
// Tam ekran dörtgen; kameranın çocuğu, ekran ve derinlik dokusunu okur.
shader_type spatial;
render_mode unshaded, fog_disabled, cull_disabled, depth_test_disabled, depth_draw_never;

uniform sampler2D ekran : hint_screen_texture, filter_linear_mipmap;
uniform sampler2D derinlik_dokusu : hint_depth_texture, filter_nearest;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform vec3 beta_b = vec3(0.30, 0.08, 0.065);
uniform vec3 b_sonsuz = vec3(0.008, 0.10, 0.16);
uniform float isik_olcegi = 1.0;
uniform float kamera_derinligi = 0.0;

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

void fragment() {
	vec3 c = texture(ekran, SCREEN_UV).rgb;
	float zd = texture(derinlik_dokusu, SCREEN_UV).r;
	vec4 vp = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, zd, 1.0);
	vp.xyz /= vp.w;
	vec3 dunya = (INV_VIEW_MATRIX * vec4(vp.xyz, 1.0)).xyz;
	// Geri saçılan ışık da derinlikle azalır (kameranın derinliğindeki aşağı inen ışık).
	vec3 bs = b_sonsuz * isik_olcegi * exp(-beta_d * kamera_derinligi * 0.6);
	// Yakın kırpma düzlemi yüzeyi keserken bazı ışınlar havadaki gövdeye veya
	// doğrudan göğe değer. Sadece su içindeki yol için soğurma ve saçılım uygula.
	// Geometri için yakın kırpma koşulu aranır; böylece dalga tepeleri (y > 0) yanlışlıkla kesilmez.
	vec3 yon = normalize(mat3(INV_VIEW_MATRIX) * vp.xyz);
	float yol = length(vp.xyz);
	float yuzey_y = INV_VIEW_MATRIX[3].y + kamera_derinligi;
	float yuzeye_yol = kamera_derinligi / max(yon.y, 0.00001);
	vec4 yakin = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, 1.0, 1.0);
	yakin.xyz /= yakin.w;
	float yakin_yol = length(yakin.xyz);
	bool havaya_cikar = yon.y > 0.0 && (zd <= 1e-7 || (dunya.y > yuzey_y && yuzeye_yol <= yakin_yol * 1.5));
	if (havaya_cikar) {
		yol = min(yol, yuzeye_yol);
	}
	float d_nesne = (zd <= 1e-7) ? 0.0 : clamp(-dunya.y, 0.0, 500.0);
	vec3 sonuc = c * exp(-beta_d * (yol + d_nesne)) + bs * (1.0 - exp(-beta_b * yol));
	ALBEDO = (zd <= 1e-7 && !havaya_cikar) ? bs : sonuc;
}
