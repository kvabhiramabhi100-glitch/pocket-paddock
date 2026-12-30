// From Woolgathering by Charlsy Yang (MIT, see LICENSE in this folder). Changed: clouds come from a baked panorama.
in vec3 vDir;
uniform sampler2D uClouds;
uniform vec2 uElev;
layout(location = 0) out vec4 outColor;

void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyColor(d);
  float mu = dot(d, uSunDir);
  c += vec3(1.0, 0.86, 0.62) * smoothstep(0.99955, 0.99985, mu) * 24.0;

  // High, thin cirrus streaks catching warm light near the horizon.
  float y = max(d.y, 0.0);
  vec2 uv = d.xz / (y + 0.1);
  float w = fbm2(uv * vec2(0.5, 1.6) + vec2(uTime * 0.003, 0.0));
  w = smoothstep(0.56, 0.86, w) * smoothstep(0.04, 0.22, y) * (1.0 - smoothstep(0.45, 0.9, y));
  vec3 wc = mix(vec3(1.35, 0.92, 0.8), vec3(1.05, 1.0, 1.05), smoothstep(0.05, 0.4, y));
  c = mix(c, wc, w * 0.28);
  float el = asin(clamp(d.y, -1.0, 1.0)), v = (el - uElev.x) / (uElev.y - uElev.x);
  if (v > 0.0 && v < 1.0) {
    float az = atan(d.z, d.x) / 6.2831853 + uTime * 0.00006;
    // Two lookups half a turn apart, so there is no seam where the angle wraps.
    vec4 a = textureLod(uClouds, vec2(az + 0.5, v), 0.0);
    c = mix(c, a.rgb * a.rgb * 8.0, a.a * smoothstep(1.0, 0.94, v));
  }
  outColor = vec4(c, 1.0);
}
