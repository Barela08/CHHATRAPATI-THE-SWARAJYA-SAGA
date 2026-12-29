shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

uniform vec4 flag_color : source_color = vec4(0.90, 0.49, 0.13, 1.0);
uniform float wind_strength : hint_range(0.0, 3.0) = 1.0;
uniform float wave_speed : hint_range(0.5, 10.0) = 4.4;

void vertex() {
	// UV.x == 0 is pinned directly to the flagpole so fabric never detaches
	float pin_mask = clamp(UV.x, 0.0, 1.0);
	float wave = sin(pin_mask * 5.2 - TIME * wave_speed + UV.y * 1.1);
	float ripple = sin(pin_mask * 11.0 - TIME * (wave_speed * 1.75)) * 0.25;
	VERTEX.z += (wave + ripple) * 0.24 * pin_mask * wind_strength;
	VERTEX.y += cos(pin_mask * 3.8 - TIME * (wave_speed * 0.72)) * 0.05 * pin_mask * wind_strength;
}

void fragment() {
	ALBEDO = flag_color.rgb;
	ROUGHNESS = 0.78;
}
