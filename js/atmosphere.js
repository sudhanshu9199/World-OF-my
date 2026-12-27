// Shared by the dome and reflected sky. Both shaders output display RGB.
export const horizonGLSL = `
  vec3 sunsetHaze(vec3 base, vec3 ray, vec3 sun, float dusk) {
    float band = exp(-abs(ray.y - 0.035) * 5.5);
    float facing = max(dot(ray, sun), 0.0);
    float glow = facing * facing * facing;
    vec3 horizon = mix(vec3(0.82, 0.39, 0.43), vec3(1.0, 0.61, 0.24), glow);
    vec3 gradient = mix(vec3(0.18, 0.18, 0.42), horizon, band);
    return mix(base, gradient, dusk * 0.82) + vec3(0.44, 0.24, 0.09) * dusk * glow * band;
  }
`;

// Shared envelope for manual transitions and the automatic cycle.
export function twilight(night) {
  return 4 * night * (1 - night);
}

export function detailBudget(level) {
  return {
    grass: [0.32, 0.64, 1, 1][level],
    flowers: [0.4, 0.7, 1, 1][level],
    shrubs: [0.6, 0.82, 1, 1][level],
    fineWaves: level >= 2,
    nebula: level >= 1
  };
}
