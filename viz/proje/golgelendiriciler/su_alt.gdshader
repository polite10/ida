// Su yüzeyi, alttan (iki kademe): Snell penceresi içinde kırılan gök (ortak gök modeli: bulutlar ve
// güneş), dışında aydınlık ve hareketli tam iç yansıma (dalga sırtı kırılma parıltıları + su sütunu
// yansıması). Opaktır ve derinlik yazar; böylece su altı soğurması (son işlem ya da sis) yüzeye olan
// uzaklığı bilir. Sade kademede dalga_sayisi = 0 (düz) ve Godot sisi uygulanır.
shader_type spatial;
render_mode unshaded, cull_front, depth_draw_opaque, shadows_disabled;

#include "res://golgelendiriciler/dalga.gdshaderinc"
#include "res://golgelendiriciler/su_ayrinti.gdshaderinc"
#include "res://golgelendiriciler/gok_ortak.gdshaderinc"

uniform bool tam_ayrinti = false;
uniform vec3 gunes_yonu = vec3(0.0, 1.0, 0.0);   // Godot dünyası, sahneden güneşe
uniform float gunes_gucu = 1.2;
uniform vec3 yansima_rengi = vec3(0.015, 0.12, 0.19);   // su sütunu (B∞ · ışık ölçeği; tam baz)
uniform vec3 taban_yansimasi = vec3(0.0);               // tabandan dönen ışık (yaklaşım)
uniform vec3 sonum_rengi = vec3(1.0);   // sade: kameraya inen yolun soğurması (tamda son işlemde)

varying vec3 d_konum;
varying vec3 d_normal;

void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec3 d = dalga_hesapla(w.xz);
	VERTEX.y += d.x;
	d_konum = w + vec3(0.0, d.x, 0.0);
	d_normal = normalize(vec3(-d.y, 1.0, -d.z));
}

void fragment() {
	if (-VERTEX.z < liman_uzakligi) {
		discard;   // su çizgisi geçişi (su_ayrinti.gdshaderinc)
	}
	vec3 kam = INV_VIEW_MATRIX[3].xyz;
	vec3 isin = d_konum - kam;                     // yukarı doğru giden bakış ışını
	float uzaklik = length(isin);
	isin /= max(uzaklik, 1e-5);

	// Alttan bakışta dalgacık ve kırışıklar belirgin kırılma deseni oluşturur.
	vec3 eg = ayrinti_egimi(d_konum.xz, uzaklik, tam_ayrinti ? 4 : 2);
	vec2 toplam_egim = vec2(d_normal.x + eg.x * 1.35, d_normal.z + eg.y * 1.35);
	vec3 n = normalize(vec3(toplam_egim.x, d_normal.y, toplam_egim.y));   // yukarı normal

	float cos_i = clamp(dot(isin, n), 0.0, 1.0);
	float sin_i = sqrt(max(1.0 - cos_i * cos_i, 0.0));
	float sin_t = sin_i * 1.333;

	// Tam iç yansıma (TIR) bölgesi: karanlık tavan yerine her zaman ufuktan daha parlak,
	// canlı ve hareketli yüzey altı kırılma dokusu ile parlak kıyı turkuazı yansıması.
	vec3 geri = reflect(isin, n);
	float asagi = clamp(-geri.y, 0.0, 1.0);
	float yukari_bakis = smoothstep(0.03, 0.48, isin.y);
	float egim_siddet = length(toplam_egim);
	float kirisik = smoothstep(0.05, 0.44, egim_siddet);

	// Dalga sırtlarının kameraya dönük yamaçları sığ açılarda (+10°..+41°) üstten gelen
	// gök ve güneş ışığını yakalayıp parlak turkuaz-gümüş ışıltılar üretir.
	vec3 yatay_geri = normalize(vec3(-isin.x, 0.42, -isin.z));
	float yama_yakala = clamp(dot(n, yatay_geri), 0.0, 1.0);
	float dalga_parilti = smoothstep(0.28, 0.86, yama_yakala) * (0.45 + 0.55 * kirisik);

	// Güneş yönünde sığ açılı yüzey kırılma parıltısı (çözülmeyen pürüz varyansı eg.z ile yumuşar).
	vec3 yari_ham = gunes_yonu + isin;
	vec3 yari_yon = yari_ham / max(length(yari_ham), 1e-4);
	float ndh = max(dot(n, yari_yon), 0.0);
	float puruz_genis = 1.0 / (1.0 + eg.z * 3.5);
	float gunes_iz = (pow(max(ndh, 1e-5), 14.0) * 0.42 + pow(max(ndh, 1e-5), 72.0) * 1.25 * puruz_genis) * gunes_gucu;

	// Ufuk B∞'sinden belirgin biçimde daha aydınlık yüzey altı su rengi (su_alti_son soğurmasını dengeler).
	vec3 yuzey_turkuaz = yansima_rengi * vec3(1.55, 2.05, 2.15)
			+ vec3(0.025, 0.115, 0.145) * gok_parlakligi;
	vec3 ic_yansima = yuzey_turkuaz * (1.16 - 0.24 * asagi) + taban_yansimasi * asagi * 0.85;

	// Hareketli yüzey altı kırılma dokusu ve turkuaz-gümüş dalga sırtı ışıltıları.
	vec3 sirt_rengi = mix(vec3(0.36, 0.84, 0.92), gunes_rengi, 0.36) * gok_parlakligi;
	float sirt_guc = (0.18 * kirisik + 0.36 * dalga_parilti) * (0.35 + 0.65 * yukari_bakis);
	ic_yansima += sirt_rengi * sirt_guc;
	ic_yansima += mix(vec3(0.55, 0.92, 0.98), gunes_rengi, 0.62) * gunes_iz * (0.28 + 0.72 * yukari_bakis);

	// Snell penceresi: yumuşak, ışıldayan kritik açı geçişi (mikroyüzey pürüzü keskin kenarı yumuşatır).
	float sin_t_kirp = min(sin_t, 0.996);
	float cos_t = sqrt(max(1.0 - sin_t_kirp * sin_t_kirp, 0.0));
	vec3 yatay = isin - n * cos_i;
	vec3 hava_ham = n * cos_t + yatay * 1.333;
	vec3 hava = hava_ham / max(length(hava_ham), 1e-4);
	hava.y = max(hava.y, 0.015);
	vec3 gok = gok_rengi(hava, gunes_yonu, 0.0, tam_ayrinti ? 1.0 : 0.0);

	// Güneş: pürüzlü yüzeyden geçerken dağılan sıcak-parlak leke.
	float gd = max(dot(hava, gunes_yonu), 0.0);
	float g2 = gd * gd;
	float g8 = g2 * g2 * g2 * g2;
	float g64 = g8 * g8 * g8 * g8 * g8 * g8 * g8 * g8;
	gok += gunes_rengi * gunes_gucu * (g64 * g64 * g64 * 9.5 + g64 * 1.15 + g8 * 0.10);

	// Su → hava Fresnel ve kritik açı çevresinde ışıldayan yumuşak pencere kenarı.
	float f1 = 1.0 - cos_t;
	float f2 = f1 * f1;
	float F = 0.02 + 0.98 * f2 * f2 * f1;
	float pencere = 1.0 - smoothstep(0.88, 1.05, sin_t - eg.z * 0.14);
	vec3 pencere_renk = mix(gok * gok_parlakligi * 1.18, ic_yansima, F * 0.85);

	// Kritik açı halkasında ince parlak turkuaz-gümüş kırılma halesi.
	float kritik_hale = exp(-pow((sin_t - 0.97) / 0.12, 2.0)) * (0.35 + 0.65 * kirisik);
	vec3 renk = mix(ic_yansima, pencere_renk, pencere);
	renk += mix(vec3(0.42, 0.88, 0.96), gunes_rengi, 0.35) * gok_parlakligi * kritik_hale * 0.32;

	ALBEDO = renk * sonum_rengi;
}
