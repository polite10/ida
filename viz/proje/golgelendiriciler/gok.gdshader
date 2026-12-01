// Gök (W5-viz-deniz): ufuk pusu, güneş diski ve halesi, seyrek kümülüs bulutları. Renkler görsel seçimdir;
// güneşin yönü A2 `ortam` iletisinden gelir. Ufkun altı pus rengine, sonra koyu su rengine iner: su ağının
// kenarı ufukta kaldığında altında başka renkte bir bant görünmez.
shader_type sky;

#include "res://golgelendiriciler/gok_ortak.gdshaderinc"

uniform vec3 gunes_yonu = vec3(0.45, 0.78, 0.43);   // Godot dünyası, sahneden güneşe
uniform vec3 alt_renk = vec3(0.02, 0.10, 0.15);

void sky() {
	vec3 d = normalize(EYEDIR);
	// Yansıma haritasına güneş diski yazılmaz (parlak tek piksel pürüzlü yansımada benek yapar);
	// güneşin parıltısı doğrudan ışıktan gelir.
	vec3 c = gok_rengi(d, gunes_yonu, AT_CUBEMAP_PASS ? 0.0 : 1.0, 1.0);
	if (d.y < 0.0) {
		c = mix(c, alt_renk, smoothstep(0.0, -0.35, d.y));
	}
	COLOR = c * gok_parlakligi;
}
