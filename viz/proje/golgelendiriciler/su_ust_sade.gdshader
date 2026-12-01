// Su yüzeyi, üstten (sade kademe; A2 §6: düz su, D = 0 düzlemi). Ekran dokusu okumaz (ek tam ekran
// kopyası yok); yalnız derinlik dokusundan su içindeki yolu bulup saydamlığı ona göre verir (sığdaki
// nesne görünür, derindeki kaybolur). Pürüz iki doku örneğiyle, yansıma bulutsuz gök modeliyle
// hesaplanır; güneş parıltısı ve ufuk pusu tam kademeyle aynı işlevlerdendir.
shader_type spatial;
render_mode unshaded, blend_mix, cull_back, depth_draw_opaque, fog_disabled, shadows_disabled;

#include "res://golgelendiriciler/su_ayrinti.gdshaderinc"
#include "res://golgelendiriciler/gok_ortak.gdshaderinc"
#include "res://golgelendiriciler/su_isik.gdshaderinc"

uniform sampler2D derinlik_dokusu : hint_depth_texture, filter_nearest;
uniform vec3 su_rengi = vec3(0.008, 0.10, 0.16);   // B∞ · ışık ölçeği
uniform float sonum = 0.19;      // β_d kanal ortalaması (1/m)
uniform float sacilim = 0.15;    // β_b kanal ortalaması (1/m)

varying vec3 d_konum;

void vertex() {
	d_konum = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	if (-VERTEX.z < liman_uzakligi) {
		discard;   // su çizgisi geçişi (su_ayrinti.gdshaderinc)
	}
	vec3 kam = INV_VIEW_MATRIX[3].xyz;
	vec3 V = kam - d_konum;
	float uzaklik = length(V);
	V /= max(uzaklik, 1e-5);
	vec3 eg = ayrinti_egimi(d_konum.xz, uzaklik, 2);
	vec3 n = normalize(vec3(eg.x, 1.0, eg.y));

	float zd = texture(derinlik_dokusu, SCREEN_UV).r;
	float yol = 1e4;
	float nesne_derinligi = 0.0;
	if (zd > 1e-7) {
		vec4 vp = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, zd, 1.0);
		vp.xyz /= vp.w;
		yol = length(vp.xyz - VERTEX);
		nesne_derinligi = max(0.0, d_konum.y - (INV_VIEW_MATRIX * vec4(vp.xyz, 1.0)).y);
	}
	float nv = max(dot(n, V), 0.0);
	float F = su_fresnel(nv, eg.z);
	float gecirgenlik = (1.0 - F) * exp(-sonum * (yol + nesne_derinligi));
	vec3 sacilan = su_rengi * (1.0 - exp(-sacilim * yol));
	vec3 renk = sacilan * (1.0 - F) + su_yansimasi(n, V, eg.z, 0.0) * F + su_pariltisi(n, V, eg.z);
	// Su çizgisi (temas): çizgide saydamlık azalır, açık renk yazılır.
	vec3 cizgili = su_cizgisi(renk, yol, uzaklik);
	float cizgi = clamp(dot(cizgili - renk, vec3(1.0)) * 4.0, 0.0, 1.0);
	renk = cizgili;
	// Temas köpüğü (araç hareket ederken; yalnız aracın yakınında doku okur).
	float kopuk = temas_kopugu(yol, d_konum, uzaklik);
	renk = mix(renk, kopuk_rengi(gunes_gucu), kopuk);
	cizgi = max(cizgi, kopuk);
	// Uzakta saydamlık kalmaz; pus rengi doğrudan yazılır.
	float pus = 1.0 - exp(-uzaklik * pus_yogunlugu);
	gecirgenlik *= (1.0 - pus) * (1.0 - cizgi * 0.5) * (1.0 - kopuk);
	float alfa = clamp(1.0 - gecirgenlik, 0.0, 1.0);
	ALBEDO = su_pusu(renk, uzaklik, V) / max(alfa, 0.02);
	ALPHA = alfa;
}
