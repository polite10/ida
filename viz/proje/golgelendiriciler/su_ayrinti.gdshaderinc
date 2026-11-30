// Yalnız tam kademede kullanılan yüzey pürüzü. Konum dünya XZ düzlemindedir.
uniform sampler2D ayrinti_1 : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D ayrinti_2 : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float zaman = 0.0;          // yalnız ayrıntı dokusunun kayması (görsel)
uniform float ayrinti_gucu = 0.22;

vec2 ayrinti_egimi(vec2 konum, float uzaklik) {
	// Ayrıntı normalleri: iki kayan katman; uzakta sönümlenir (görüntü titremesin).
	vec2 uv1 = konum * vec2(0.19, 0.065) + zaman * vec2(0.021, 0.013);
	vec2 uv2 = vec2(konum.y - konum.x, konum.x + konum.y) * vec2(0.31, 0.17) + zaman * vec2(-0.017, 0.029);
	vec3 a1 = texture(ayrinti_1, uv1).xyz * 2.0 - 1.0;
	vec3 a2 = texture(ayrinti_2, uv2).xyz * 2.0 - 1.0;
	float sonum = ayrinti_gucu / (1.0 + uzaklik * 0.04);
	return (a1.xy + 0.6 * a2.xy) * sonum;
}
