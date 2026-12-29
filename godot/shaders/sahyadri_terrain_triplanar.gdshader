shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx;

uniform vec4 grass_color : source_color = vec4(0.24, 0.30, 0.16, 1.0);
uniform vec4 basalt_color : source_color = vec4(0.22, 0.20, 0.19, 1.0);
uniform vec4 laterite_color : source_color = vec4(0.45, 0.26, 0.18, 1.0);
uniform float wetness : hint_range(0.0, 1.0) = 0.0;

varying float v_world_y;
varying vec3 v_world_normal;

void vertex() {
	vec4 wp = MODEL_MATRIX * vec4(VERTEX, 1.0);
	v_world_y = wp.y;
	v_world_normal = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	float slope = 1.0 - clamp(v_world_normal.y, 0.0, 1.0);
	float rock_mask = smoothstep(0.24, 0.56, slope);
	float soil_mask = smoothstep(0.10, 0.26, slope) * (1.0 - rock_mask);
	float grass_mask = clamp(1.0 - rock_mask - soil_mask, 0.0, 1.0);

	vec3 col = grass_color.rgb * grass_mask + laterite_color.rgb * soil_mask + basalt_color.rgb * rock_mask;
	// Subtle dark wetness sheen during Sahyadri monsoon
	col *= mix(1.0, 0.72, wetness);
	ALBEDO = col;
	ROUGHNESS = mix(0.88, 0.28, wetness);
}
