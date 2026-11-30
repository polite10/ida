// Askıdaki parçacıklar ("deniz karı"; W5-viz-deniz, yalnız çizim). Kameraya dönük küçük yumuşak noktalar.
// Tam kademede su altı son işleminden sonra çizilir (render_priority), bu yüzden uzaklıkla sönümü ve su
// rengine karışmayı kendisi yapar. Yüzeyin üstünde kalan parçacık çizilmez.
shader_type spatial;
render_mode unshaded, blend_mix, cull_disabled, depth_draw_never, fog_disabled, shadows_disabled;

uniform vec3 parcacik_rengi = vec3(0.55, 0.75, 0.78);
uniform float gorunurluk = 0.5;
uniform float yuzey_y = 0.0;
uniform float menzil = 7.0;

varying float sonum;
varying float kimlik;

void vertex() {
	// Dörtgeni kameraya döndür; boyut parçacığın ölçeğinden.
	float boyut = length(MODEL_MATRIX[0].xyz);
	vec3 merkez = MODEL_MATRIX[3].xyz;
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0] * boyut, INV_VIEW_MATRIX[1] * boyut,
			INV_VIEW_MATRIX[2] * boyut, vec4(merkez, 1.0));
	float uzaklik = length(merkez - INV_VIEW_MATRIX[3].xyz);
	sonum = smoothstep(menzil, menzil * 0.25, uzaklik) * smoothstep(0.12, 0.45, uzaklik)
			* step(merkez.y, yuzey_y - 0.03);
	kimlik = COLOR.r;
}

void fragment() {
	vec2 q = UV * 2.0 - 1.0;
	float r2 = dot(q, q);
	float nokta = exp(-r2 * 4.5) * (1.0 - smoothstep(0.8, 1.0, r2));
	ALBEDO = parcacik_rengi * (0.75 + 0.5 * kimlik);
	ALPHA = nokta * sonum * gorunurluk * COLOR.a;
}
