// Askıdaki parçacıklar (organik plankton/bulanıklık) ve su altı kavitasyon/patlama kabarcıkları.
// Tam kademede su altı son işleminden sonra çizilir (render_priority), bu yüzden mesafe sönümlemesi
// ve su tonuna kaynaşmayı kendisi yapar. Yüzeyin üstünde kalan parçacık çizilmez.
shader_type spatial;
render_mode unshaded, blend_mix, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

uniform vec3 parcacik_rengi = vec3(0.28, 0.48, 0.52);
uniform vec3 su_rengi = vec3(0.015, 0.12, 0.19);
uniform float gorunurluk = 0.24;
uniform float yuzey_y = 0.0;
uniform float menzil = 5.2;
uniform float yakin_menzil = 0.9;
uniform float uzaklik_sonum = 0.28;   // üstel mesafe soğurması (askıda: 0.28; kabarcık izi: 0.045)
uniform float su_karisimi = 0.62;     // su tonuna kaynaşma oranı (yıldız alanı etkisini yok eder)
uniform float yumusaklik = 2.6;       // düşük = daha yumuşak organik tanecik

varying float sonum;
varying float kimlik;
varying float uzaklik_orani;

void vertex() {
	// Dörtgeni kameraya döndür; boyut parçacığın ölçeğinden.
	float boyut = length(MODEL_MATRIX[0].xyz);
	vec3 merkez = MODEL_MATRIX[3].xyz;
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0] * boyut, INV_VIEW_MATRIX[1] * boyut,
			INV_VIEW_MATRIX[2] * boyut, vec4(merkez, 1.0));
	float mesafe = length(merkez - INV_VIEW_MATRIX[3].xyz);
	float mesafe_zarf = (1.0 - smoothstep(yakin_menzil, max(menzil, yakin_menzil + 0.01), mesafe))
			* exp(-uzaklik_sonum * mesafe);
	sonum = mesafe_zarf * smoothstep(0.16, 0.52, mesafe) * step(merkez.y, yuzey_y - 0.03);
	uzaklik_orani = clamp(mesafe / max(menzil, 0.1), 0.0, 1.0);
	kimlik = COLOR.r;
}

void fragment() {
	vec2 q = UV * 2.0 - 1.0;
	float r2 = dot(q, q);
	float nokta = exp(-r2 * yumusaklik) * (1.0 - smoothstep(0.32, 1.0, r2));
	vec3 temel = parcacik_rengi * (0.68 + 0.32 * kimlik) * COLOR.rgb;
	vec3 ton = mix(temel, su_rengi * 1.45 + temel * 0.30, su_karisimi * (0.30 + 0.70 * uzaklik_orani));
	ALBEDO = ton;
	ALPHA = clamp(nokta * sonum * gorunurluk * COLOR.a, 0.0, 1.0);
}
