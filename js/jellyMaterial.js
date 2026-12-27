import * as THREE from 'three';

/**
 * Creates a glossy, translucent, electric-blue/cyan jelly MeshPhysicalMaterial
 * with GPU vertex deformation (volume-preserving squash/stretch, bend, twist,
 * and surface ripples) plus subtle gradient and subsurface-like rim glow.
 */
export function createJellyLetterMaterial(halfHeight = 0.9) {
  const MAX_WAVES = 4;
  const waveOrigins = Array.from({ length: MAX_WAVES }, () => new THREE.Vector3());
  const waveParams = Array.from({ length: MAX_WAVES }, () => new THREE.Vector4(0, 0, 0, 0));

  const uniforms = {
    uHalfHeight: { value: halfHeight },
    uSquash: { value: 0 },
    uBend: { value: new THREE.Vector2(0, 0) },
    uTwist: { value: 0 },
    uWobbleAmp: { value: 0 },
    uWobblePhase: { value: 0 },
    uWaveOrigins: { value: waveOrigins },
    uWaveParams: { value: waveParams },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#00d4ff'),
    roughness: 0.06,
    metalness: 0.0,
    transmission: 0.76,
    thickness: 1.55,
    ior: 1.42,
    attenuationColor: new THREE.Color('#0044ff'),
    attenuationDistance: 1.75,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    sheen: 0.5,
    sheenRoughness: 0.22,
    sheenColor: new THREE.Color('#8cfaff'),
    iridescence: 0.2,
    iridescenceIOR: 1.32,
    envMapIntensity: 1.55,
  });

  material.customProgramCacheKey = () => 'jelly-typography-v2';

  const CAPILLARY_WAVE_GLSL = `
    uniform vec3 uWaveOrigins[4];
    uniform vec4 uWaveParams[4];

    // Evaluates dispersive capillary-gravity wave height (x) and 3D spatial gradient (yzw)
    // using omega(k) = sqrt(g_eff * k + (sigma / rho) * k^3), group velocity c_g = d(omega)/dk,
    // viscoelastic damping alpha(k) = gamma_0 + 2 * nu * k^2, and 2D Hankel spectral weights.
    vec4 evalCapillaryWave(vec3 pos) {
      float totalH = 0.0;
      vec3 totalGrad = vec3(0.0);

      // 6 discrete spectral modes (k, omega, c_g, alpha, Hankel weight)
      const float ks[6]     = float[6](9.0,    13.0,   17.5,   22.5,   28.0,   34.0);
      const float omegas[6] = float[6](18.129, 25.701, 35.745, 48.753, 64.896, 84.633);
      const float cgs[6]    = float[6](1.731,  2.052,  2.409,  2.766,  3.117,  3.459);
      const float alphas[6] = float[6](0.58,   0.82,   1.22,   1.80,   2.55,   3.55);
      const float ws[6]     = float[6](0.38,   0.44,   0.42,   0.34,   0.24,   0.14);

      for (int i = 0; i < 4; i++) {
        if (uWaveParams[i].z < 0.5) continue;

        float t = uWaveParams[i].x;
        float amp = uWaveParams[i].y;
        vec3 delta = pos - uWaveOrigins[i];
        float r2 = dot(delta, delta);
        float r = sqrt(r2 + 1e-6);
        vec3 rHat = delta / r;

        float dHdr = 0.0;

        // Initial localized impact indentation & elastic rebound at r ~ 0
        float a0 = 0.16;
        float dimpleEnv = exp(-r2 / (2.0 * a0 * a0)) * exp(-2.6 * t);
        float dimpleH = -0.95 * amp * dimpleEnv * cos(13.5 * t);
        totalH += dimpleH;
        dHdr += (-r / (a0 * a0)) * dimpleH;

        // 2D surface geometric spreading: 1 / sqrt(1 + r / r0)
        float spread = inversesqrt(1.0 + r * 1.1);
        float dSpreadDr = -0.55 * spread * spread * spread;
        float causalRamp = 1.0 - exp(-t * 42.0);
        float pktWidth = 0.28 + 0.45 * t;
        float invPktVar = 1.0 / (pktWidth * pktWidth);

        for (int m = 0; m < 6; m++) {
          float k = ks[m];
          float dr = r - cgs[m] * t;
          float pktEnv = exp(-0.5 * dr * dr * invPktVar);
          float dPktDr = -dr * invPktVar * pktEnv;

          float timeEnv = causalRamp * exp(-alphas[m] * t);
          float phase = k * r - omegas[m] * t + 0.785398;
          float s = sin(phase);
          float c = cos(phase);

          float scale = amp * ws[m] * timeEnv;
          totalH += scale * spread * pktEnv * s;
          dHdr += scale * ((dSpreadDr * pktEnv + spread * dPktDr) * s + spread * pktEnv * k * c);
        }

        // Smoothly regularize gradient direction right at r -> 0
        totalGrad += rHat * (dHdr * smoothstep(0.0, 0.025, r));
      }

      return vec4(totalH, totalGrad);
    }
  `;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uHalfHeight;
      uniform float uSquash;
      uniform vec2 uBend;
      uniform float uTwist;
      uniform float uWobbleAmp;
      uniform float uWobblePhase;
      varying vec3 vJellyLocalPos;
      varying vec3 vRestPos;
      varying vec3 vRestNormal;
      ${CAPILLARY_WAVE_GLSL}`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vRestPos = position;
      vRestNormal = normalize(objectNormal);

      // Apply outward capillary wave displacement along rest surface normal
      vec4 capWave = evalCapillaryWave(position);
      transformed += vRestNormal * capWave.x;

      float yNorm = clamp(transformed.y / max(uHalfHeight, 0.001), -1.2, 1.2);

      // Volume-preserving squash & stretch + soft belly bulge
      float sy = clamp(1.0 + uSquash, 0.52, 1.62);
      float sxz = 1.0 / sqrt(sy);
      float belly = 1.0 + max(0.0, 1.0 - yNorm * yNorm) * (-uSquash) * 0.24;
      transformed.y *= sy;
      transformed.x *= sxz * belly;
      transformed.z *= sxz * belly;

      // Torsional twist along vertical axis
      float twistAngle = uTwist * yNorm;
      float ct = cos(twistAngle);
      float st = sin(twistAngle);
      vec2 twistedXZ = vec2(
        transformed.x * ct - transformed.z * st,
        transformed.x * st + transformed.z * ct
      );
      transformed.x = twistedXZ.x;
      transformed.z = twistedXZ.y;

      // Quadratic whip / shear bend
      float bendProfile = yNorm * abs(yNorm) * 0.62 + yNorm * 0.38;
      transformed.x += uBend.x * bendProfile;
      transformed.z += uBend.y * bendProfile;

      // High-frequency gelatinous surface ripple along normal
      float ripple = sin(transformed.y * 5.2 - uWobblePhase) *
                     cos(transformed.x * 3.6 + uWobblePhase * 0.75);
      transformed += objectNormal * (ripple * uWobbleAmp);

      vJellyLocalPos = transformed;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uHalfHeight;
      varying vec3 vJellyLocalPos;
      varying vec3 vRestPos;
      varying vec3 vRestNormal;
      ${CAPILLARY_WAVE_GLSL}`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      vec4 fragCapWave = evalCapillaryWave(vRestPos);
      vec3 restN = normalize(vRestNormal);
      vec3 gradLocal = fragCapWave.yzw;
      vec3 gradSurfLocal = gradLocal - dot(gradLocal, restN) * restN;
      vec3 gradSurfView = (viewMatrix * vec4(gradSurfLocal, 0.0)).xyz;
      normal = normalize(normal - gradSurfView * 2.2);`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clearcoat_normal_fragment_maps>',
      `#include <clearcoat_normal_fragment_maps>
      clearcoatNormal = normalize(clearcoatNormal - gradSurfView * 2.0);`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float gradT = clamp((vJellyLocalPos.y + uHalfHeight) / (2.0 * max(uHalfHeight, 0.001)), 0.0, 1.0);
      vec3 deepBlue = vec3(0.02, 0.42, 1.0);
      vec3 electricCyan = vec3(0.02, 0.86, 1.0);
      vec3 iceCyan = vec3(0.35, 0.96, 1.0);
      vec3 jellyGrad = mix(deepBlue, electricCyan, smoothstep(0.0, 0.58, gradT));
      jellyGrad = mix(jellyGrad, iceCyan, smoothstep(0.6, 1.0, gradT));
      diffuseColor.rgb *= jellyGrad * 1.15;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      // Subtle subsurface-scattering-like Fresnel rim glow
      float jellyFresnel = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.4);
      totalEmissiveRadiance += vec3(0.0, 0.42, 0.72) * jellyFresnel * 0.32;`
    );
  };

  material.userData.jellyUniforms = uniforms;
  return material;
}
