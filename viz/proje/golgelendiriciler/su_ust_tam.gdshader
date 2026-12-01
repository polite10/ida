// Su yüzeyi, üstten (tam kademe): dalga geometrisi (A2 dalga kümesi; küme boşsa düz), ince pürüz normalleri
// (yalnız gölgelemede), kırılan arka plan ve su içi yolda renk soğurması + geri saçılım (07 §2.5'teki
// fenomenolojik model: I = J·e^{−β_d·z} + B∞·(1 − e^{−β_b·z}); değerler A2 `ortam` iletisinden).
// Yansıma: Fresnel ile ortak gök modeli (bulutlar dahil) ve güneş parıltısı. Işıklandırma burada
// hesaplanır (unshaded): uzaktaki su ufuk pusuna karışır, ufukta sert çizgi kalmaz.
// Su çizgisi: yüzeyin bir cisme değdiği yerde (arkadaki geometri yüzeye çok yakınsa) ince, açık renkli
// bir temas çizgisi çizilir; kırılma sapması su içindeki yolla büyür (temas çizgisinde sıfır).
shader_type spatial;
render_mode unshaded, blend_mix, cull_back, depth_draw_opaque, fog_disabled, shadows_disabled;

#include "res://golgelendiriciler/dalga.gdshaderinc"
#include "res://golgelendiriciler/su_ayrinti.gdshaderinc"
#include "res://golgelendiriciler/gok_ortak.gdshaderinc"
#include "res://golgelendiriciler/su_isik.gdshaderinc"

uniform sampler2D ekran : hint_screen_texture, filter_linear_mipmap;
uniform sampler2D derinlik_dokusu : hint_depth_texture, filter_nearest;
uniform vec3 beta_d = vec3(0.42, 0.085, 0.07);
uniform vec3 beta_b = vec3(0.30, 0.08, 0.065);
uniform vec3 b_sonsuz = vec3(0.008, 0.10, 0.16);
uniform float isik_olcegi = 1.0;
uniform float kirilma = 0.055;

varying vec3 d_konum;
varying vec3 d_normal;

void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 d = dalga_hesapla(w.xz);
	VERTEX.y += d.x;
	d_konum = w + vec3(0.0, d.x, 0.0);
	d_normal = normalize(vec3(-d.y, 1.0, -d.z));
	NORMAL = d_normal;
}

void fragment() {
	if (-VERTEX.z < liman_uzakligi) {
		discard;   // su çizgisi geçişi: sanal pencerenin önünde kalan yüzey çizilmez (su_ayrinti.gdshaderinc)
	}
	vec3 kam = INV_VIEW_MATRIX[3].xyz;
	vec3 V = kam - d_konum;
	float uzaklik = length(V);
	V /= max(uzaklik, 1e-5);
	vec3 eg = ayrinti_egimi(d_konum.xz, uzaklik, 4);
	// Yalnız gölgeleme: uzakta (seyrek ağda örtüşmeden gelen titremeyi azaltmak için) normal
	// yukarıya doğru yumuşatılır; geometri (yükseklik) değişmez (A2 §3.4; sol #11).
	vec3 nd = normalize(mix(d_normal, vec3(0.0, 1.0, 0.0), smoothstep(40.0, 400.0, uzaklik) * 0.8));
	vec3 n = normalize(vec3(nd.x + eg.x, nd.y, nd.z + eg.y));

	// Önce sapmasız örnek: su içindeki yol (kırılma sapmasını ve temas çizgisini ölçekler).
	float zd0 = texture(derinlik_dokusu, SCREEN_UV).r;
	vec4 vp0 = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, zd0, 1.0);
	vp0.xyz /= vp0.w;
	float yol0 = zd0 <= 1e-7 ? 1e4 : max(0.0, length(vp0.xyz - VERTEX));

	// Kırılma: arka plandaki noktayı derinlik dokusundan bul; önde kalan nesneyi örnekleme.
	vec3 sapma = mat3(VIEW_MATRIX) * (n - vec3(0.0, 1.0, 0.0));
	vec2 kenar = min(SCREEN_UV, 1.0 - SCREEN_UV);
	float pay = smoothstep(0.0, 0.035, min(kenar.x, kenar.y));
	vec2 suv = clamp(SCREEN_UV + sapma.xy * vec2(-1.0, 1.0) * kirilma * pay * smoothstep(0.0, 0.45, yol0)
			/ (1.0 + uzaklik * 0.10), vec2(0.0), vec2(1.0));
	float zd = texture(derinlik_dokusu, suv).r;
	vec4 vp = INV_PROJECTION_MATRIX * vec4(suv * 2.0 - 1.0, zd, 1.0);
	vp.xyz /= vp.w;
	if (vp.z > VERTEX.z || (INV_VIEW_MATRIX * vec4(vp.xyz, 1.0)).y > d_konum.y) {
		suv = SCREEN_UV;
		zd = zd0;
		vp = vp0;
	}
	vec3 arka = texture(ekran, suv).rgb;
	// Kenar yumuşatmalı karede renk ile derinlik bir pikselde ayrı cisimlere ait olabilir (cisim kenarında
	// parlak hale). Soğurma yolu için komşuların en uzağı alınır: kenar hafif koyu kalır, parlamaz.
	vec2 px = 1.0 / VIEWPORT_SIZE;
	for (int k = 0; k < 4; k++) {
		vec2 o = vec2(k < 2 ? -1.0 : 1.0, (k == 0 || k == 2) ? -1.0 : 1.0) * px;
		float zk = texture(derinlik_dokusu, suv + o).r;
		if (zk < zd) {   // ters Z: küçük değer daha uzak
			zd = zk;
		}
	}
	vp = INV_PROJECTION_MATRIX * vec4(suv * 2.0 - 1.0, zd, 1.0);
	vp.xyz /= vp.w;
	float yol = zd <= 1e-7 ? 1e4 : length(vp.xyz - VERTEX);
	vec3 arka_dunya = (INV_VIEW_MATRIX * vec4(vp.xyz, 1.0)).xyz;
	float nesne_derinligi = zd <= 1e-7 ? 0.0 : max(0.0, -arka_dunya.y);
	// Nesneye inen güneş ışığı (nesne derinliği) ve göze gelen yol boyunca soğurma.
	vec3 gecen = arka * exp(-beta_d * (yol + nesne_derinligi));
	vec3 sacilan = b_sonsuz * isik_olcegi * (1.0 - exp(-beta_b * yol));

	// Gök yansıması orta ve uzak alanda ince pürüzün normaliyle örneklenmez: piksel başına sapan normal bulut
	// görüntüsünü beneklere böler. Uzaklaştıkça yansıma dalga geometrisinin normaline yaklaşır; ince pürüzün
	// etkisi `eg.z` (çözülmeyen eğim varyansı) üzerinden yansımanın yükselmesi ve Fresnel olarak kalır.
	vec3 ny = normalize(mix(n, nd, smoothstep(3.0, 30.0, uzaklik) * 0.88));
	// Fresnel de aynı normalle: sıyıran bakışta piksel başına sapan normal yansıtmayı pikselden piksele oynatır
	// (parlak bulut yansımasında kum gibi benek). Çözülmeyen pürüzün ortalama etkisi `su_fresnel`'dedir.
	float nv = max(dot(ny, V), 0.0);
	float F = su_fresnel(nv, eg.z);
	// Güneş parıltısı: santimetre ölçeğindeki dalgacık yüzleri yalnız parıltının normaline eklenir. Parıltı tek
	// parça leke olmaz, güneşin ayna yönünün çevresine dağılan küçük pırıltılara bölünür (yüz eğimi güneşi göze
	// yansıtacak kadar olan yerlerde); bakış güneşe dönük değilse parıltı yine görünmez. Uzakta dalgacıklar
	// çözülmez, varyansa (parıltının genişliğine) eklenir.
	float wp = 1.0 / (1.0 + uzaklik * uzaklik / (16.0 * 16.0));
	vec2 ep = _su_katman(ayrinti_2, d_konum.xz, 0.309, 0.951, 3.3, vec2(0.17, 0.11)) * 0.36 * ayrinti_gucu;
	vec3 np = normalize(vec3(nd.x + eg.x + ep.x * wp, nd.y, nd.z + eg.y + ep.y * wp));
	float vp_ = eg.z + 0.36 * 0.36 * 0.33 * (1.0 - wp * wp);
	vec3 renk = (gecen + sacilan) * (1.0 - F) + su_yansimasi(ny, V, eg.z, 0.5) * F + su_pariltisi(np, V, vp_);
	renk = su_cizgisi(renk, yol0, uzaklik);
	renk = mix(renk, kopuk_rengi(gunes_gucu), temas_kopugu(yol0, d_konum, uzaklik));
	ALBEDO = su_pusu(renk, uzaklik, V);
	ALPHA = 1.0;
}
