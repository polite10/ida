// Kostik (su yüzeyinin odakladığı ışık ağı) ve ışık huzmeleri için ortak örnekleme. Yalnız çizim:
// desen yüzeydeki görsel pürüzün eşidir, sim verisi değildir (W5-K61). Doku çalışma zamanında üretilir
// (gorsel_ortak.gd `_kostik`): hücre kenarlarında parlak, içlerinde koyu.
uniform sampler2D kostik_dokusu : filter_linear_mipmap, repeat_enable;
uniform vec3 gunes_su = vec3(0.3, 0.9, 0.3);   // su içinde kırılmış güneş yönü (Godot dünyası, yukarı doğru)
uniform float kostik_zamani = 0.0;

// Yüzeydeki (y = 0) desen: iki katman ters yönde kayar; çarpımları ağın düğümlerini parlatır.
float kostik_yuzey(vec2 s, float olcek) {
	vec2 u1 = s * olcek + kostik_zamani * vec2(0.031, 0.017);
	vec2 u2 = vec2(s.y, -s.x) * olcek * 1.37 + kostik_zamani * vec2(-0.023, 0.027) + vec2(0.31, 0.67);
	float a = texture(kostik_dokusu, u1).r;
	float b = texture(kostik_dokusu, u2).r;
	return a * b * 3.4 + (a + b) * 0.18;
}

// Dünya noktasındaki kostik şiddeti (0 … ~2,2). Nokta, kırılmış güneş ışını boyunca yüzeye taşınır;
// böylece desen derinlikle güneşin tersine kayar (huzmelerle aynı doğrultu). 6–8 m derinlikte de canlı okunur.
float kostik(vec3 p) {
	float derinlik = max(-p.y, 0.0);
	vec2 s = p.xz + gunes_su.xz * (derinlik / max(gunes_su.y, 0.2));
	float k = kostik_yuzey(s, 0.37);
	float yumusak = kostik_yuzey(s, 0.19);
	float odak = exp(-derinlik * 0.062);
	return mix(yumusak * 0.82, k, odak) * smoothstep(0.0, 0.22, derinlik) * (0.48 + 0.52 * odak);
}
