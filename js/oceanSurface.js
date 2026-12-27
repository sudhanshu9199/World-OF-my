import { horizonGLSL } from './atmosphere.js';
import * as THREE from 'three';

export const EARTH_RADIUS = 240.0;
export const SEA_LEVEL = -15.5;
export const ISLAND_CENTER = new THREE.Vector2(-3.0, -14.0);
export const ISLAND_BASE_RADIUS = 33.0;

const OCEAN_EARTH_RADIUS = EARTH_RADIUS;
const OCEAN_SEA_LEVEL = SEA_LEVEL;
const OCEAN_ISLAND_X = ISLAND_CENTER.x;
const OCEAN_ISLAND_Z = ISLAND_CENTER.y;
const OCEAN_ISLAND_RADIUS = ISLAND_BASE_RADIUS;

/**
 * Exact CPU mirror of the GPU ocean vertex shader wave height equations
 * for Archimedes buoyancy & pitch/roll sampling on floating objects.
 */
export function evalOceanWaveHeight(wx, wz, elapsed, windStrength = 1.0) {
  const r2 = wx * wx + wz * wz;
  const curvature = -r2 / (2.0 * OCEAN_EARTH_RADIUS);
  const chop = 0.72 + windStrength * 0.28;

  const swell =
    (Math.sin((wx * 0.85 + wz * 0.52) * 0.42 - elapsed * 1.15) * 0.09 +
      Math.sin((wx * -0.60 + wz * 0.80) * 0.68 - elapsed * 1.46) * 0.055 +
      Math.sin((wx * 0.35 + wz * -0.94) * 1.10 - elapsed * 1.86) * 0.032 +
      Math.sin((wx * -0.92 + wz * -0.39) * 1.75 - elapsed * 2.34) * 0.018) *
    chop;

  const iDx = wx - OCEAN_ISLAND_X;
  const iDz = wz - OCEAN_ISLAND_Z;
  const iTheta = Math.atan2(iDz, iDx);
  const coastR =
    OCEAN_ISLAND_RADIUS *
    (1.0 + 0.19 * Math.cos(2.0 * iTheta - 0.45) + 0.13 * Math.sin(3.0 * iTheta + 1.1) + 0.08 * Math.cos(5.0 * iTheta - 0.8));
  const coastDist = Math.hypot(iDx, iDz) / coastR;

  const smooth = (e0, e1, v) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  const swashPhase = elapsed * 1.35 + Math.sin(elapsed * 1.35) * 0.35 + 1.15 * Math.sin(3.0 * iTheta + 0.5);
  const swashZone = 1.0 - smooth(0.92, 1.18, coastDist);
  const swashLift = swashZone * (0.14 + 0.13 * Math.sin(swashPhase));

  const surfBand = smooth(0.96, 1.05, coastDist) * (1.0 - smooth(1.18, 1.45, coastDist));
  const surfPhase = coastDist * 42.0 + elapsed * 2.15;
  const shoalingCrest = surfBand * (0.09 * Math.sin(surfPhase) + 0.035 * Math.sin(2.0 * surfPhase)) * chop;

  return OCEAN_SEA_LEVEL + curvature + swell * (1.0 - swashZone * 0.7) + swashLift + shoalingCrest;
}

/**
 * Creates a high-altitude & ground-view curved 3D Earth ocean surface with:
 * - Spherical Earth curvature & dispersive gravity-capillary swells
 * - Nearshore shoaling cnoidal wave ridges (3D vertex crests rolling inward)
 * - Translucent shallow water revealing the 3D golden sand seabed underneath
 * - Asymmetric physical swash-zone run-up/backwash with lacy cellular white foam
 */
export function createOceanSurface(scene, sunDir, moonDir = sunDir) {
  const grids = [70, 100, 140].map(size => new THREE.PlaneGeometry(340, 340, size, size).rotateX(-Math.PI / 2));
  const geom = grids[2];

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uNightMix: { value: 0 },
      uDusk: { value: 0 },
      uFineWaves: { value: true },
      uWindStrength: { value: 1.0 },
      uSunDir: { value: sunDir.clone() },
      uMoonDir: { value: moonDir.clone() },
      uDeepColor: { value: new THREE.Color('#3b8ec4') },
      uMidColor: { value: new THREE.Color('#5dc8da') },
      uAquaColor: { value: new THREE.Color('#8eeae8') },
      uSkyReflectColor: { value: new THREE.Color('#bcecf8') },
      uHorizonHazeColor: { value: new THREE.Color('#f7e2bc') },
      uMistColor: { value: new THREE.Color('#d8eff8') },
      uEarthRadius: { value: OCEAN_EARTH_RADIUS },
      uSeaLevel: { value: OCEAN_SEA_LEVEL },
      uIslandCenter: { value: new THREE.Vector2(OCEAN_ISLAND_X, OCEAN_ISLAND_Z) },
      uIslandBaseRadius: { value: OCEAN_ISLAND_RADIUS },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uWindStrength;
      uniform float uEarthRadius;
      uniform float uSeaLevel;
      uniform vec2 uIslandCenter;
      uniform float uIslandBaseRadius;
      varying vec3 vWorldPos;
      varying float vWaveHeight;

      // 4 smooth dispersive gravity-capillary swells (omega = sqrt(g * k))
      float evalSwell(vec2 p, float t) {
        float h = 0.0;
        h += sin(dot(p, vec2(0.85, 0.52)) * 0.42 - t * 1.15) * 0.09;
        h += sin(dot(p, vec2(-0.60, 0.80)) * 0.68 - t * 1.46) * 0.055;
        h += sin(dot(p, vec2(0.35, -0.94)) * 1.10 - t * 1.86) * 0.032;
        h += sin(dot(p, vec2(-0.92, -0.39)) * 1.75 - t * 2.34) * 0.018;
        return h * (0.72 + uWindStrength * 0.28);
      }

      void main() {
        vec3 pos = position;
        float r2 = pos.x * pos.x + pos.z * pos.z;

        float curvature = -r2 / (2.0 * uEarthRadius);
        float swell = evalSwell(pos.xz, uTime);

        // Coastal distance field matching islandSurface.js
        vec2 iDelta = pos.xz - uIslandCenter;
        float iTheta = atan(iDelta.y, iDelta.x);
        float coastR = uIslandBaseRadius * (
          1.0 + 0.19 * cos(2.0 * iTheta - 0.45) + 0.13 * sin(3.0 * iTheta + 1.1) + 0.08 * cos(5.0 * iTheta - 0.8)
        );
        float coastDist = length(iDelta) / coastR;

        // Asymmetric swash bore surge + shoaling cnoidal wave ridges approaching beach
        float swashPhase = uTime * 1.35 + sin(uTime * 1.35) * 0.35 + 1.15 * sin(3.0 * iTheta + 0.5);
        float swashZone = 1.0 - smoothstep(0.92, 1.18, coastDist);
        float swashLift = swashZone * (0.14 + 0.13 * sin(swashPhase));

        float surfBand = smoothstep(0.96, 1.05, coastDist) * (1.0 - smoothstep(1.18, 1.45, coastDist));
        float surfPhase = coastDist * 42.0 + uTime * 2.15;
        // Stokes/cnoidal wave shape: sharper crests, flatter troughs
        float shoalingCrest = surfBand * (0.09 * sin(surfPhase) + 0.035 * sin(2.0 * surfPhase));

        pos.y = uSeaLevel + curvature + swell * (1.0 - swashZone * 0.7) + swashLift + shoalingCrest;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vWaveHeight = swell + shoalingCrest;

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNightMix;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform float uDusk;
      uniform bool uFineWaves;
      ${horizonGLSL}
      uniform vec3 uDeepColor;
      uniform vec3 uMidColor;
      uniform vec3 uAquaColor;
      uniform vec3 uSkyReflectColor;
      uniform vec3 uHorizonHazeColor;
      uniform vec3 uMistColor;
      uniform float uEarthRadius;
      uniform vec2 uIslandCenter;
      uniform float uIslandBaseRadius;
      varying vec3 vWorldPos;
      varying float vWaveHeight;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 3; i++) {
          if (i == 2 && !uFineWaves) break;
          v += amp * noise2D(p);
          p = p * 2.03 + vec2(17.1, 31.7);
          amp *= 0.5;
        }
        return v;
      }

      vec2 evalWaveGradient(vec2 p, float t) {
        vec2 g = vec2(0.0);

        vec2 d1 = vec2(0.85, 0.52);
        g += d1 * (0.42 * 0.09 * cos(dot(p, d1) * 0.42 - t * 1.15));

        vec2 d2 = vec2(-0.60, 0.80);
        g += d2 * (0.68 * 0.055 * cos(dot(p, d2) * 0.68 - t * 1.46));

        vec2 d3 = vec2(0.35, -0.94);
        g += d3 * (1.10 * 0.032 * cos(dot(p, d3) * 1.10 - t * 1.86));

        if (!uFineWaves) return g;
        vec2 d4 = vec2(-0.92, -0.39);
        g += d4 * (1.75 * 0.018 * cos(dot(p, d4) * 1.75 - t * 2.34));

        vec2 d5 = vec2(0.72, -0.69);
        g += d5 * (3.20 * 0.009 * cos(dot(p, d5) * 3.20 - t * 3.10));

        return g;
      }

      void main() {
        // Multi-body coastal distance field (main island + 2 offshore islets)
        vec2 iDelta = vWorldPos.xz - uIslandCenter;
        float iR = length(iDelta);
        float iTheta = atan(iDelta.y, iDelta.x);
        float coastR = uIslandBaseRadius * (
          1.0 +
          0.19 * cos(2.0 * iTheta - 0.45) +
          0.13 * sin(3.0 * iTheta + 1.1) +
          0.08 * cos(5.0 * iTheta - 0.8)
        );
        float dMain = iR / coastR;

        vec2 d1Vec = vWorldPos.xz - vec2(24.5, -21.0);
        float th1 = atan(d1Vec.y, d1Vec.x);
        float dIslet1 = length(d1Vec) / (5.6 * (1.0 + 0.14 * cos(2.0 * th1 + 0.7) + 0.08 * sin(3.0 * th1)));

        vec2 d2Vec = vWorldPos.xz - vec2(28.5, -12.5);
        float th2 = atan(d2Vec.y, d2Vec.x);
        float dIslet2 = length(d2Vec) / (3.1 * (1.0 + 0.14 * cos(2.0 * th2 + 0.7) + 0.08 * sin(3.0 * th2)));

        float coastDist = min(dMain, min(dIslet1, dIslet2));

        // Asymmetric swash run-up boundary oscillating gently along the crescent shoreline
        float foamNoise = fbm(vWorldPos.xz * 0.52 + vec2(uTime * 0.08, -uTime * 0.05));
        float foamLace = coastDist > 1.46 ? 0.0 : 1.0 - abs(fbm(vWorldPos.xz * 1.55 - vec2(uTime * 0.11, uTime * 0.08)) * 2.0 - 1.0);
        float swashPhase = uTime * 1.35 + sin(uTime * 1.35) * 0.35 + 1.15 * sin(3.0 * iTheta + 0.5);
        float swashLine = 0.962 - 0.036 * sin(swashPhase) + (foamNoise - 0.5) * 0.018;

        // Smooth translucent edge: water disappears cleanly at the swash tip
        float shoreDepth = coastDist - swashLine;
        if (shoreDepth < -0.012) discard;

        vec3 baseNormal = normalize(vec3(vWorldPos.x / uEarthRadius, 1.0, vWorldPos.z / uEarthRadius));
        vec2 grad = evalWaveGradient(vWorldPos.xz, uTime);
        // Fade short capillary ripples before they alias in the distance.
        if (uFineWaves) {
          float closeWater = 1.0 - smoothstep(3.0, 17.0, length(cameraPosition - vWorldPos));
          vec2 phase = vWorldPos.xz * 14.0 + grad * 6.0 + vec2(-4.1, 3.4) * uTime;
          grad += sin(phase) * (0.036 * closeWater);
        }
        // Add subtle shoreline wave-ridge normal tilt
        vec2 shoreDir = normalize(iDelta + vec2(1e-4));
        float surfWaveSlope = cos(coastDist * 42.0 + uTime * 2.15) * (1.0 - smoothstep(1.05, 1.42, coastDist)) * 0.14;
        vec3 N = normalize(baseNormal + vec3(-grad.x - shoreDir.x * surfWaveSlope, 0.0, -grad.y - shoreDir.y * surfWaveSlope) * 0.55);

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(mix(normalize(uSunDir), normalize(uMoonDir), uNightMix));
        vec3 H = normalize(L + V);

        // Open-ocean palette blending smoothly from Day turquoise to Night navy-cobalt
        float currentPatch = fbm(vWorldPos.xz * 0.035 + vec2(uTime * 0.018, -uTime * 0.012));
        float shallowPatch = fbm(vWorldPos.xz * 0.075 - vec2(uTime * 0.014, uTime * 0.02));
        vec3 deepCol = mix(uDeepColor, vec3(0.03, 0.11, 0.25), uNightMix);
        vec3 midCol = mix(uMidColor, vec3(0.07, 0.28, 0.45), uNightMix);
        vec3 aquaCol = mix(uAquaColor, vec3(0.12, 0.43, 0.58), uNightMix);

        vec3 waterCol = mix(deepCol, midCol, smoothstep(0.28, 0.72, currentPatch));
        waterCol = mix(waterCol, aquaCol, smoothstep(0.45, 0.82, shallowPatch) * 0.52);

        // Beer-Lambert shallow-water absorption near the coast
        float depthProxy = clamp(shoreDepth * 3.0, 0.0, 1.6);
        vec3 shallowMint = mix(vec3(0.55, 0.92, 0.90), vec3(0.10, 0.42, 0.58), uNightMix);
        vec3 midLagoon = mix(vec3(0.26, 0.78, 0.86), vec3(0.06, 0.26, 0.46), uNightMix);
        vec3 deepDropoff = mix(vec3(0.14, 0.48, 0.76), vec3(0.03, 0.12, 0.30), uNightMix);
        vec3 coastalWater = mix(shallowMint, midLagoon, 1.0 - exp(-depthProxy * 2.4));
        coastalWater = mix(coastalWater, deepDropoff, smoothstep(0.42, 1.25, depthProxy) * 0.55);

        float coastalZone = 1.0 - smoothstep(1.15, 1.80, coastDist);
        waterCol = mix(waterCol, coastalWater, coastalZone * 0.88);

        // Refracted breaking surf wave trains + crisp frothy white swash ribbon
        float surfZone = smoothstep(0.96, 1.02, coastDist) * (1.0 - smoothstep(1.10, 1.44, coastDist));
        float wavePhase = coastDist * 42.0 + uTime * 2.15 + foamNoise * 2.3;
        float crestSignal = sin(wavePhase);

        float leadingFoam = smoothstep(0.54, 0.92, crestSignal) * smoothstep(0.26, 0.74, foamNoise * 0.65 + foamLace * 0.55);
        float wakeFoam = smoothstep(0.12, 0.68, crestSignal) * foamLace * 0.34;

        // Swash-edge frothy white lace ribbon right at shoreDepth ~ 0..0.03
        float swashEdgeMask = smoothstep(-0.008, 0.008, shoreDepth) * (1.0 - smoothstep(0.012, 0.048, shoreDepth));
        float swashFoam = swashEdgeMask * smoothstep(0.18, 0.72, foamLace * 0.75 + foamNoise * 0.45);
        float innerFoamWake = smoothstep(0.0, 0.02, shoreDepth) * (1.0 - smoothstep(0.03, 0.11, shoreDepth)) * foamLace * 0.35;

        float totalFoam = clamp(surfZone * (leadingFoam * 0.95 + wakeFoam) + swashFoam * 0.98 + innerFoamWake, 0.0, 1.0);
        vec3 foamColor = mix(vec3(0.98, 0.995, 1.0), vec3(0.76, 0.89, 1.0), uNightMix);
        waterCol = mix(waterCol, foamColor, totalFoam);

        // Smooth Schlick Fresnel sky reflection
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.0204 + 0.9796 * pow(1.0 - ndotv, 5.0);
        vec3 dayReflect = mix(uSkyReflectColor, uHorizonHazeColor, (1.0 - smoothstep(0.0, 0.42, ndotv)) * 0.55);
        vec3 nightReflect = mix(vec3(0.10, 0.19, 0.40), vec3(0.22, 0.18, 0.38), (1.0 - smoothstep(0.0, 0.42, ndotv)) * 0.55);
        vec3 reflectCol = mix(dayReflect, nightReflect, uNightMix);
        vec3 reflectedRay = reflect(-V, N);
        reflectCol = sunsetHaze(reflectCol, reflectedRay, uSunDir, uDusk);
        waterCol *= mix(vec3(1.0), vec3(0.80, 0.54, 0.55), uDusk);
        waterCol = mix(waterCol, reflectCol, (0.09 + fresnel * 0.85) * (1.0 - totalFoam * 0.7));

        // Solar sheen by day -> Shimmering icy-silver moonlight glitter path at night
        float ndoth = clamp(dot(N, H), 0.0, 1.0);
        float softSheen = pow(ndoth, mix(18.0, 12.0, uNightMix)) * mix(0.16, 0.24, uNightMix);
        float gentleGlint = pow(ndoth, mix(110.0, 62.0, uNightMix)) * mix(0.42, 0.95, uNightMix);
        vec3 specCol = mix(vec3(1.0, 0.96, 0.84), vec3(0.78, 0.90, 1.0), uNightMix);
        specCol = mix(specCol, vec3(1.0, 0.52, 0.19), uDusk);
        waterCol += specCol * (softSheen + gentleGlint) * (1.0 - totalFoam * 0.45);

        // Atmospheric aerial perspective & Day warm-gold / Night twilight-violet horizon glow
        float dist = length(vWorldPos.xz);
        float midHaze = smoothstep(34.0, 125.0, dist);
        float farHorizon = smoothstep(85.0, 158.0, dist);
        vec3 mistCol = mix(uMistColor, vec3(0.08, 0.14, 0.30), uNightMix);
        vec3 horizCol = mix(uHorizonHazeColor, vec3(0.18, 0.15, 0.36), uNightMix);
        horizCol = sunsetHaze(horizCol, -V, uSunDir, uDusk);
        waterCol = mix(waterCol, mistCol, midHaze * 0.48);
        waterCol = mix(waterCol, horizCol, farHorizon * 0.86);

        // Translucent shoreline alpha so golden wet sand gleams through shallow swash water
        float shallowAlpha = smoothstep(-0.008, 0.015, shoreDepth) * mix(0.42, 1.0, smoothstep(0.02, 0.24, shoreDepth));
        float finalAlpha = clamp(max(shallowAlpha, totalFoam * 0.92), 0.0, 1.0);

        gl_FragColor = vec4(waterCol, finalAlpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = 2;
  mesh.receiveShadow = false;
  scene.add(mesh);

  const update = (elapsed, nightMix = 0, windStrength = 1.0, dusk = 0) => {
    mat.uniforms.uDusk.value = dusk;
    mat.uniforms.uTime.value = elapsed;
    mat.uniforms.uNightMix.value = nightMix;
    mat.uniforms.uWindStrength.value = windStrength;
    mat.uniforms.uSunDir.value.copy(sunDir);
    mat.uniforms.uMoonDir.value.copy(moonDir);
  };

  const dispose = () => {
    grids.forEach(grid => grid.dispose());
    mat.dispose();
  };

  return {
    update, dispose,
    setDetail(level, fineWaves) {
      mesh.geometry = grids[Math.min(level, 2)];
      mat.uniforms.uFineWaves.value = fineWaves;
    }
  };
}
