import { horizonGLSL, twilight } from './atmosphere.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Creates a full 3D stylized sky dome, 3D Sun, 3D Crescent Moon with lunar maria & Earthshine,
 * twinkling starfield with nebulae & constellations, and layered 3D puffy clouds
 * supporting continuous Day <-> Night transitions.
 */
export function createSkyEnvironment(scene) {
  const skyGroup = new THREE.Group();
  scene.add(skyGroup);

  const DAY_SUN_DIR = new THREE.Vector3(0.36, 0.24, -0.90).normalize();
  const NIGHT_MOON_DIR = new THREE.Vector3(0.28, 0.28, -0.92).normalize();
  const CELESTIAL_DIST = 56;

  const activeSunDir = DAY_SUN_DIR.clone();
  const activeMoonDir = NIGHT_MOON_DIR.clone();

  // 1. 3D Sky Dome (Day sky + Dusk transition + Deep Starry Night with Nebula Clusters)
  const skyGeom = new THREE.SphereGeometry(75, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uNightMix: { value: 0 },
      uSunDir: { value: activeSunDir },
      uMoonDir: { value: activeMoonDir },
      uDusk: { value: 0 },
      uNebula: { value: true },
      uDayTop: { value: new THREE.Color('#2176c7') },
      uDayMid: { value: new THREE.Color('#66cce8') },
      uDayHorizon: { value: new THREE.Color('#f9e2b3') },
      uDayWarmGlow: { value: new THREE.Color('#f4bc82') },
      uDayBottom: { value: new THREE.Color('#d8e9f5') },
      uNightTop: { value: new THREE.Color('#04091c') },
      uNightMid: { value: new THREE.Color('#0e214d') },
      uNightHorizon: { value: new THREE.Color('#30265e') },
      uNightBottom: { value: new THREE.Color('#131c3b') },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNightMix;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform float uDusk;
      uniform bool uNebula;
      ${horizonGLSL}
      uniform vec3 uDayTop;
      uniform vec3 uDayMid;
      uniform vec3 uDayHorizon;
      uniform vec3 uDayWarmGlow;
      uniform vec3 uDayBottom;
      uniform vec3 uNightTop;
      uniform vec3 uNightMid;
      uniform vec3 uNightHorizon;
      uniform vec3 uNightBottom;
      varying vec3 vWorldDir;

      float hash31(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float noise3D(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash31(i);
        float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
        return mix(
          mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
          mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
          f.z
        );
      }

      float fbm3(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise3D(p);
          p = p * 2.05 + vec3(7.1, 13.3, 5.7);
          a *= 0.5;
        }
        return v;
      }

      float hgPhase(float cosTheta, float g) {
        float g2 = g * g;
        float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.001);
        return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        // Daytime sky gradient
        vec3 dayCol = mix(uDayHorizon, uDayMid, smoothstep(-0.04, 0.24, h));
        dayCol = mix(dayCol, uDayTop, smoothstep(0.20, 0.72, h));
        dayCol = mix(dayCol, uDayBottom, 1.0 - smoothstep(-0.35, 0.02, h));
        float horizonBand = exp(-abs(h + 0.01) * 7.5);
        dayCol = mix(dayCol, uDayWarmGlow, horizonBand * 0.42);

        float cosSun = dot(dir, normalize(uSunDir));
        float mieSun = hgPhase(cosSun, 0.58) * 0.32 + hgPhase(cosSun, 0.84) * 0.14;
        dayCol += vec3(1.0, 0.88, 0.62) * mieSun * (1.0 - uNightMix);

        // Nighttime sky gradient with twilight violet-indigo horizon band
        vec3 nightCol = mix(uNightHorizon, uNightMid, smoothstep(-0.02, 0.24, h));
        nightCol = mix(nightCol, uNightTop, smoothstep(0.18, 0.68, h));
        nightCol = mix(nightCol, uNightBottom, 1.0 - smoothstep(-0.32, 0.02, h));

        // Subtle purple-magenta twilight band right along the far horizon
        float duskBand = exp(-abs(h - 0.015) * 10.0);
        nightCol += vec3(0.22, 0.11, 0.30) * duskBand * 0.65;

        // Luminous blue-violet nebula clouds & galactic dust clusters in the upper night sky
        if (uNebula && uNightMix > 0.04 && h > 0.04) {
          float neb = fbm3(dir * 4.2 + vec3(1.5, -0.8, 2.3));
          float nebDetail = fbm3(dir * 9.5 + vec3(uTime * 0.003, 0.0, 0.0));
          float nebMask = smoothstep(0.46, 0.78, neb) * smoothstep(0.04, 0.35, h);
          vec3 nebCol = mix(vec3(0.14, 0.28, 0.62), vec3(0.36, 0.58, 0.92), nebDetail);
          nightCol += nebCol * nebMask * 0.48;
        }

        // Cool Mie forward scattering around the Crescent Moon
        float cosMoon = dot(dir, normalize(uMoonDir));
        float mieMoon = hgPhase(cosMoon, 0.62) * 0.24 + hgPhase(cosMoon, 0.88) * 0.12;
        nightCol += vec3(0.45, 0.68, 1.0) * mieMoon * uNightMix;

        vec3 col = mix(dayCol, nightCol, smoothstep(0.0, 1.0, uNightMix));
        col = sunsetHaze(col, dir, uSunDir, uDusk);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(skyGeom, skyMat);
  skyGroup.add(skyDome);

  // 2. 3D Starfield (varying magnitudes, stellar temperatures & gentle twinkle) + Constellations
  const starCount = 1700;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const starSizes = new Float32Array(starCount);
  const starPhases = new Float32Array(starCount);

  const palette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#cce4ff'),
    new THREE.Color('#a6cbff'),
    new THREE.Color('#ffe4b8'),
    new THREE.Color('#ffd0a6'),
  ];

  const starRand = (seed) => {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  for (let i = 0; i < starCount; i++) {
    const u = starRand(i * 1.17 + 1.0);
    const v = starRand(i * 2.31 + 3.0);
    const theta = u * Math.PI * 2.0;
    // Concentrate stars above and near the horizon (y >= -0.08)
    const y = -0.06 + Math.pow(v, 0.78) * 1.06;
    const radXZ = Math.sqrt(Math.max(0, 1 - y * y));
    const r = 68.0 + starRand(i * 3.7) * 3.0;

    starPositions[i * 3] = Math.cos(theta) * radXZ * r;
    starPositions[i * 3 + 1] = y * r;
    starPositions[i * 3 + 2] = Math.sin(theta) * radXZ * r;

    const c = palette[Math.floor(starRand(i * 5.1) * palette.length)];
    starColors[i * 3] = c.r;
    starColors[i * 3 + 1] = c.g;
    starColors[i * 3 + 2] = c.b;

    const mag = starRand(i * 7.3);
    starSizes[i] = mag > 0.94 ? 3.8 + mag * 2.6 : 1.1 + mag * 1.8;
    starPhases[i] = starRand(i * 11.9) * Math.PI * 2.0;
  }

  const starGeom = new THREE.BufferGeometry();
  starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeom.setAttribute('aColor', new THREE.BufferAttribute(starColors, 3));
  starGeom.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
  starGeom.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));

  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uNightMix: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uNightMix;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vColor = aColor;
        float twinkle = 0.68 + 0.32 * sin(uTime * (1.8 + mod(aPhase, 2.2)) + aPhase * 3.0);
        vTwinkle = twinkle * smoothstep(0.25, 0.92, uNightMix);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * 1.45 * (0.82 + 0.18 * twinkle);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float d = length(c);
        if (d > 1.0) discard;
        // Crisp bright star core + soft halo
        float core = exp(-d * d * 6.5) * 1.35;
        float glow = exp(-d * 2.4) * 0.62;
        float alpha = clamp((core + glow) * vTwinkle, 0.0, 1.0);
        gl_FragColor = vec4(vColor * alpha, alpha);
      }
    `,
  });

  const starField = new THREE.Points(starGeom, starMat);
  skyGroup.add(starField);

  // Subtle constellation line segments in the upper sky
  const constellationDefs = [
    // Upper-right W/M constellation near the Moon
    [
      [0.42, 0.36, -0.83],
      [0.48, 0.31, -0.82],
      [0.48, 0.31, -0.82],
      [0.54, 0.35, -0.77],
      [0.54, 0.35, -0.77],
      [0.60, 0.29, -0.74],
      [0.60, 0.29, -0.74],
      [0.66, 0.34, -0.67],
    ],
    // Upper-left Dipper-like constellation
    [
      [-0.48, 0.38, -0.79],
      [-0.40, 0.40, -0.82],
      [-0.40, 0.40, -0.82],
      [-0.33, 0.36, -0.87],
      [-0.33, 0.36, -0.87],
      [-0.25, 0.38, -0.89],
      [-0.25, 0.38, -0.89],
      [-0.23, 0.32, -0.92],
      [-0.23, 0.32, -0.92],
      [-0.31, 0.30, -0.90],
      [-0.31, 0.30, -0.90],
      [-0.33, 0.36, -0.87],
    ],
  ];

  const constPts = [];
  for (const segs of constellationDefs) {
    for (const p of segs) {
      const v = new THREE.Vector3(p[0], p[1], p[2]).normalize().multiplyScalar(67.5);
      constPts.push(v.x, v.y, v.z);
    }
  }
  const constGeom = new THREE.BufferGeometry();
  constGeom.setAttribute('position', new THREE.Float32BufferAttribute(constPts, 3));
  const constMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#9ec4ff'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const constellations = new THREE.LineSegments(constGeom, constMat);
  skyGroup.add(constellations);

  // 3. 3D Sun (Limb-Darkening Solar Sphere + Mie Corona)
  const sunGroup = new THREE.Group();
  sunGroup.position.copy(DAY_SUN_DIR).multiplyScalar(CELESTIAL_DIST);
  skyGroup.add(sunGroup);

  const sunCoreGeom = new THREE.SphereGeometry(3.2, 36, 28);
  const sunCoreMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uCoreColor: { value: new THREE.Color('#fffbe6') },
      uMidColor: { value: new THREE.Color('#ffd652') },
      uLimbColor: { value: new THREE.Color('#ff9636') },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uLimbColor;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        float mu = clamp(dot(normalize(vNormalView), normalize(vViewPos)), 0.0, 1.0);
        float oneMinusMu = 1.0 - mu;
        float limbIntensity = clamp(1.0 - 0.42 * oneMinusMu - 0.28 * oneMinusMu * oneMinusMu, 0.0, 1.0);
        float pulse = 0.985 + 0.015 * sin(uTime * 1.4);
        vec3 col = mix(uLimbColor, uMidColor, smoothstep(0.18, 0.68, limbIntensity));
        col = mix(col, uCoreColor, smoothstep(0.62, 0.98, limbIntensity));
        col *= pulse * 1.08;
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
  const sunCore = new THREE.Mesh(sunCoreGeom, sunCoreMat);
  sunGroup.add(sunCore);

  const sunCoronaGeom = new THREE.PlaneGeometry(24, 24);
  const sunCoronaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float angle = atan(vUv.y, vUv.x);
        float innerGlow = exp(-r * 5.8) * 0.85;
        float outerHalo = exp(-r * 2.7) * 0.42;
        float rays = 0.5 + 0.5 * sin(angle * 10.0 + uTime * 0.25);
        float rays2 = 0.5 + 0.5 * cos(angle * 6.0 - uTime * 0.18);
        float rayMask = smoothstep(0.16, 0.36, r) * exp(-r * 3.1);
        float rayGlow = (rays * 0.6 + rays2 * 0.4) * rayMask * 0.26;
        float alpha = clamp((innerGlow + outerHalo + rayGlow) * smoothstep(1.0, 0.55, r), 0.0, 1.0) * uOpacity;
        vec3 col = mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.96, 0.82), exp(-r * 4.5));
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
  const sunCorona = new THREE.Mesh(sunCoronaGeom, sunCoronaMat);
  sunGroup.add(sunCorona);

  // 4. High-Detail 3D Moon (Topographic Geometry + Maria + Craters + Ejecta Rays + Lommel-Seeliger Photometry)
  const moonGroup = new THREE.Group();
  moonGroup.position.copy(NIGHT_MOON_DIR).multiplyScalar(CELESTIAL_DIST);
  moonGroup.visible = false;
  skyGroup.add(moonGroup);

  // Explicit deterministic craters (x, y, z on unit sphere, angular radius)
  // Large maria basins (0..3), rayed impact craters (4..6), and subtle varied terminator/highland craters (7..17)
  const lunarCraters = [
    // Large dark mare basins (upper-right, upper-center & west seas matching reference)
    [0.46, 0.28, 0.84, 0.44],
    [0.10, 0.46, 0.88, 0.38],
    [0.64, -0.10, 0.76, 0.34],
    [-0.42, 0.26, 0.87, 0.46],
    // Prominent bright rayed impact craters (center-left & lower-center matching reference)
    [-0.32, -0.02, 0.95, 0.065],
    [0.08, -0.58, 0.81, 0.075],
    [-0.56, 0.38, 0.73, 0.055],
    // Subtle smaller highland & terminator craters (along right shadow curve & upper/lower limbs)
    [0.62, 0.44, 0.65, 0.085],
    [0.74, 0.14, 0.66, 0.075],
    [0.54, -0.36, 0.75, 0.080],
    [0.36, -0.50, 0.78, 0.065],
    [0.24, 0.72, 0.65, 0.075],
    [-0.14, 0.66, 0.74, 0.070],
    [-0.62, -0.26, 0.74, 0.075],
    [0.44, 0.06, 0.90, 0.055],
    [-0.08, 0.20, 0.98, 0.050],
    [0.32, 0.36, 0.88, 0.055],
    [-0.22, -0.44, 0.87, 0.060],
  ];

  // Orient moonGroup so its +Z local face points directly toward the origin
  moonGroup.lookAt(0, 0, 0);

  const moonCoreGeom = new THREE.SphereGeometry(3.85, 72, 54);
  // Subtle realistic topographic displacement (smooth lunar silhouette)
  {
    const mPos = moonCoreGeom.attributes.position;
    const vTmp = new THREE.Vector3();
    for (let i = 0; i < mPos.count; i++) {
      vTmp.fromBufferAttribute(mPos, i);
      const len = vTmp.length();
      const nx = vTmp.x / len;
      const ny = vTmp.y / len;
      const nz = vTmp.z / len;

      let relief = 0;
      for (let c = 0; c < lunarCraters.length; c++) {
        const [cx, cy, cz, cr] = lunarCraters[c];
        const d = Math.hypot(nx - cx, ny - cy, nz - cz) / cr;
        if (d < 1.4) {
          const isBasin = c < 4;
          const bowl = d < 1.0 ? -Math.pow(1.0 - d * d, 2.0) * (isBasin ? 0.025 : 0.009) : 0;
          const rim = Math.exp(-Math.pow((d - 1.0) / 0.24, 2.0)) * (isBasin ? 0.010 : 0.006);
          relief += bowl + rim;
        }
      }
      relief += 0.012 * Math.sin(nx * 5.2 + ny * 3.7) * Math.cos(nz * 4.8 - nx * 2.1);
      const rNew = len + relief;
      mPos.setXYZ(i, nx * rNew, ny * rNew, nz * rNew);
    }
    moonCoreGeom.computeVertexNormals();
  }

  const moonCoreMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      // Waxing gibbous illumination from upper-left/front-left -> crisp crater relief along right terminator
      uMoonSunDir: { value: new THREE.Vector3(-0.56, 0.24, 0.79).normalize() },
      uCraters: { value: lunarCraters.map((c) => new THREE.Vector4(c[0], c[1], c[2], c[3])) },
    },
    vertexShader: `
      varying vec3 vNormalObj;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vViewObj;
      void main() {
        vNormalObj = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vViewObj = (vec4(normalize(-mvPos.xyz), 0.0) * modelViewMatrix).xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uMoonSunDir;
      uniform vec4 uCraters[18];
      varying vec3 vNormalObj;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vViewObj;

      float hash31(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float noise3D(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise3D(p);
          p *= 2.12;
          a *= 0.5;
        }
        return v;
      }

      // Evaluates subtle, realistic multi-scale crater height & 3D analytical gradient
      vec4 evalLunarRelief(vec3 p) {
        float h = 0.0;
        vec3 grad = vec3(0.0);

        for (int i = 0; i < 18; i++) {
          vec4 c = uCraters[i];
          vec3 delta = p - c.xyz;
          float dist = length(delta);
          float d = dist / c.w;
          if (d < 1.50) {
            bool isBasin = i < 4;
            float ampBowl = isBasin ? 0.016 : 0.020;
            float ampRim = isBasin ? 0.008 : 0.014;
            float invR = 1.0 / c.w;
            vec3 dir = delta / max(dist, 1e-4);

            float dhdd = 0.0;
            if (d < 1.0) {
              float t = 1.0 - d * d;
              h -= ampBowl * t * t;
              dhdd += 4.0 * ampBowl * d * t;
              if (!isBasin && c.w > 0.068) {
                float pk = exp(-d * d * 24.0);
                h += 0.006 * pk;
                dhdd += -48.0 * d * 0.006 * pk;
              }
            }
            float rimArg = (d - 1.0) / 0.22;
            float rimExp = exp(-rimArg * rimArg);
            h += ampRim * rimExp;
            dhdd += ampRim * rimExp * (-2.0 * rimArg / 0.22);

            grad += dir * (dhdd * invR);
          }
        }

        // Fine highland regolith & micro-crater texture via 3D FBM finite difference
        float eps = 0.009;
        float n0 = fbm(p * 18.0);
        float nx = fbm((p + vec3(eps, 0.0, 0.0)) * 18.0);
        float ny = fbm((p + vec3(0.0, eps, 0.0)) * 18.0);
        float nz = fbm((p + vec3(0.0, 0.0, eps)) * 18.0);
        h += n0 * 0.018;
        grad += vec3(nx - n0, ny - n0, nz - n0) * (0.018 / eps);

        return vec4(h, grad);
      }

      // Computes bright powdery crater ejecta rays around a rayed crater center
      float evalEjectaRays(vec3 p, vec3 center, float radius, float seed) {
        vec3 delta = p - center;
        float d = length(delta);
        if (d > radius) return 0.0;

        vec3 up = abs(center.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 t1 = normalize(cross(up, center));
        vec3 t2 = cross(center, t1);
        float ang = atan(dot(delta, t2), dot(delta, t1));

        float rayNoise = fbm(p * 14.0 + vec3(seed));
        float streaks = pow(0.5 + 0.5 * cos(ang * 15.0 + rayNoise * 4.8 + seed), 3.6);
        float streaks2 = pow(0.5 + 0.5 * sin(ang * 25.0 - rayNoise * 4.0), 4.4);
        float falloff = exp(-d / (radius * 0.42)) * smoothstep(radius, radius * 0.10, d);
        float brightHub = exp(-(d * d) / (2.0 * 0.042 * 0.042));

        return clamp(brightHub * 0.98 + (streaks * 0.72 + streaks2 * 0.48) * falloff * 0.78, 0.0, 1.0);
      }

      void main() {
        vec3 Nobj = normalize(vNormalObj);
        vec3 Nview = normalize(vNormalView);
        vec3 V = normalize(vViewPos);

        // 1. Lunar Maria (sweeping slate-blue basalt seas) vs Luminous Silver-White Highlands
        float mareNoise = fbm(Nobj * 3.4 + vec3(0.8, 0.3, -0.5));
        float fineDetail = fbm(Nobj * 22.0 - vec3(1.4, 2.2, 0.9));
        float ultraFine = fbm(Nobj * 42.0 + vec3(2.1, -1.3, 0.7));

        float basinMask = 0.0;
        for (int i = 0; i < 4; i++) {
          float dist = length(Nobj - uCraters[i].xyz) / uCraters[i].w;
          float wobble = (mareNoise - 0.5) * 0.45 + (fineDetail - 0.5) * 0.20;
          basinMask = max(basinMask, 1.0 - smoothstep(0.62, 1.18, dist + wobble));
        }
        float eastMare = smoothstep(0.42, 0.64, mareNoise + Nobj.x * 0.28 + Nobj.y * 0.16);
        float mareFactor = clamp(max(basinMask * 0.94, eastMare * 0.85), 0.0, 1.0);

        // 2. Subtle analytical 3D crater & regolith bump normal perturbation
        vec4 relief = evalLunarRelief(Nobj);
        vec3 gradSurf = relief.yzw - dot(relief.yzw, Nobj) * Nobj;
        vec3 NbumpedObj = normalize(Nobj - gradSurf * 0.68);
        vec3 Vobj = normalize(vViewObj);

        // 3. Base lunar regolith albedo (icy silver-white highlands + slate-blue maria + ejecta rays)
        vec3 highlandCol = mix(vec3(0.76, 0.86, 0.98), vec3(0.96, 0.985, 1.0), smoothstep(0.28, 0.74, fineDetail * 0.7 + ultraFine * 0.3));
        vec3 mareCol = mix(vec3(0.32, 0.45, 0.66), vec3(0.48, 0.62, 0.80), smoothstep(0.28, 0.76, fineDetail));
        vec3 albedo = mix(highlandCol, mareCol, mareFactor);

        // Iconic bright powdery ejecta rays from craters 4, 5 & 6
        float rays1 = evalEjectaRays(Nobj, uCraters[4].xyz, 0.95, 1.7);
        float rays2 = evalEjectaRays(Nobj, uCraters[5].xyz, 0.82, 4.3);
        float rays3 = evalEjectaRays(Nobj, uCraters[6].xyz, 0.52, 7.1);
        float totalRays = clamp(rays1 + rays2 * 0.88 + rays3 * 0.68, 0.0, 1.0);
        albedo = mix(albedo, vec3(0.97, 0.99, 1.0), totalRays * 0.88);

        // 4. Physical Lommel-Seeliger + Lambertian lunar photometry (flat sunlit disk + crisp terminator crater shadows)
        vec3 Lobj = normalize(uMoonSunDir);
        float mu0 = max(dot(NbumpedObj, Lobj), 0.0);
        float macroLit = smoothstep(-0.12, 0.28, dot(Nobj, Lobj));
        float muV = max(dot(NbumpedObj, Vobj), 0.06);
        float lommelSeeliger = (2.0 * mu0) / max(mu0 + muV, 0.08);
        float lunarShade = mix(mu0, lommelSeeliger, 0.68);

        // Subtle cool Earthshine on the shadowed right-hand terminator so craters remain softly readable
        vec3 earthshine = albedo * vec3(0.24, 0.36, 0.62) * 0.45;
        vec3 sunlit = albedo * (0.28 + 1.05 * lunarShade);
        vec3 col = mix(earthshine, sunlit, macroLit);

        // 5. Crisp icy-blue atmospheric limb glow (stronger on the sunlit left limb)
        float limb = pow(1.0 - clamp(dot(Nview, V), 0.0, 1.0), 2.8);
        col += vec3(0.54, 0.82, 1.0) * limb * (0.32 + 0.55 * macroLit);

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
  const moonCore = new THREE.Mesh(moonCoreGeom, moonCoreMat);
  moonGroup.add(moonCore);

  const moonHaloGeom = new THREE.PlaneGeometry(21, 21);
  const moonHaloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        // Tight icy-blue limb aura + wide soft nocturnal atmospheric halo
        float limbAura = exp(-max(r - 0.28, 0.0) * 8.5) * 0.65;
        float outer = exp(-r * 2.7) * 0.34;
        float alpha = clamp((limbAura + outer) * smoothstep(1.0, 0.42, r), 0.0, 1.0) * uOpacity;
        vec3 col = mix(vec3(0.32, 0.62, 0.98), vec3(0.84, 0.94, 1.0), exp(-r * 3.6));
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
  const moonHalo = new THREE.Mesh(moonHaloGeom, moonHaloMat);
  moonGroup.add(moonHalo);

  // 5. Shared geometry & painterly-lit material for 3D puffy clouds (Day sunlit <-> Night moonlit)
  const puffGeom = new THREE.SphereGeometry(1, 20, 16);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fffdf8'),
    roughness: 0.94,
    metalness: 0.0,
    emissive: new THREE.Color('#7ca8d6'),
    emissiveIntensity: 0.18,
  });

  const cloudUniforms = {
    uSunDir: { value: activeSunDir },
    uMoonDir: { value: activeMoonDir },
    uNightMix: { value: 0 },
  };

  cloudMat.customProgramCacheKey = () => 'stylized-3d-cloud-v3';
  cloudMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, cloudUniforms);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vCloudWorldNormal;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
      vCloudWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform float uNightMix;
      varying vec3 vCloudWorldNormal;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 cNorm = normalize(vCloudWorldNormal);
      float upness = clamp(cNorm.y * 0.5 + 0.5, 0.0, 1.0);
      float sunFacing = clamp(dot(cNorm, normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
      vec3 dayTint = mix(vec3(0.68, 0.81, 0.95), vec3(1.0, 0.985, 0.93), smoothstep(0.18, 0.82, upness * 0.7 + sunFacing * 0.3));

      float moonFacing = clamp(dot(cNorm, normalize(uMoonDir)) * 0.5 + 0.5, 0.0, 1.0);
      vec3 nightTint = mix(vec3(0.11, 0.17, 0.34), vec3(0.32, 0.46, 0.72), smoothstep(0.25, 0.85, upness * 0.45 + moonFacing * 0.55));
      float evening = 4.0 * uNightMix * (1.0 - uNightMix);
      vec3 warmTint = mix(vec3(0.46, 0.21, 0.28), vec3(1.0, 0.56, 0.23), sunFacing);
      diffuseColor.rgb *= mix(mix(dayTint, nightTint, uNightMix), warmTint, evening);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float daySilver = pow(clamp(dot(normalize(vCloudWorldNormal), normalize(uSunDir)), 0.0, 1.0), 2.5);
      float nightSilver = pow(clamp(dot(normalize(vCloudWorldNormal), normalize(uMoonDir)), 0.0, 1.0), 2.8);
      vec3 dayRim = vec3(1.0, 0.9, 0.68) * daySilver * 0.14;
      vec3 nightRim = vec3(0.35, 0.56, 0.92) * nightSilver * 0.18;
      totalEmissiveRadiance += mix(dayRim, nightRim, uNightMix);
      totalEmissiveRadiance += vec3(0.55, 0.18, 0.035) * daySilver * evening;`
    );
  };

  function createCloudCluster(puffs, scale = 1) {
    const parts = [];
    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();

    for (const [x, y, z, rx, ry, rz] of puffs) {
      const part = puffGeom.clone();
      pos.set(x * scale, y * scale, z * scale);
      scl.set(rx * scale, ry * scale, rz * scale);
      m4.compose(pos, quat, scl);
      part.applyMatrix4(m4);
      parts.push(part);
    }
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return new THREE.Mesh(merged, cloudMat);
  }

  const heroBankPuffs = [
    [0, 0.3, 0, 2.3, 1.65, 1.5],
    [-2.0, 0.05, 0.2, 1.85, 1.4, 1.35],
    [2.1, 0.15, -0.1, 1.95, 1.5, 1.4],
    [-3.7, -0.25, 0.35, 1.45, 1.05, 1.15],
    [3.8, -0.2, 0.25, 1.55, 1.1, 1.2],
    [-1.1, 0.95, -0.2, 1.35, 1.15, 1.1],
    [1.2, 1.05, -0.15, 1.45, 1.25, 1.15],
    [-2.8, 0.55, 0.1, 1.15, 0.95, 0.95],
    [2.9, 0.65, 0.05, 1.2, 1.0, 1.0],
    [-5.0, -0.45, 0.4, 1.05, 0.72, 0.85],
    [5.1, -0.42, 0.3, 1.1, 0.75, 0.9],
  ];

  const mediumCloudPuffs = [
    [0, 0.2, 0, 1.5, 1.05, 1.05],
    [-1.25, -0.05, 0.15, 1.1, 0.8, 0.85],
    [1.3, -0.02, 0.1, 1.15, 0.85, 0.9],
    [-0.45, 0.65, -0.1, 0.95, 0.78, 0.8],
    [0.6, 0.58, -0.08, 0.9, 0.75, 0.78],
  ];

  const smallCloudPuffs = [
    [0, 0.1, 0, 1.05, 0.68, 0.75],
    [-0.85, -0.08, 0.08, 0.75, 0.52, 0.6],
    [0.88, -0.06, 0.05, 0.78, 0.54, 0.62],
    [0.12, 0.45, -0.05, 0.65, 0.52, 0.58],
  ];

  const animatedClouds = [];
  const addCloud = (puffs, scale, x, y, z, driftSpeed, bobOffset) => {
    const cloud = createCloudCluster(puffs, scale);
    cloud.position.set(x, y, z);
    skyGroup.add(cloud);
    animatedClouds.push({
      mesh: cloud,
      baseX: x,
      baseY: y,
      driftSpeed,
      bobOffset,
    });
  };

  addCloud(heroBankPuffs, 1.35, -3.2, -1.35, -10.5, 0.08, 0.0);
  addCloud(heroBankPuffs, 1.45, 3.8, -1.1, -12.0, 0.06, 1.4);

  addCloud(mediumCloudPuffs, 1.45, -12.5, 3.8, -14.0, 0.11, 0.7);
  addCloud(mediumCloudPuffs, 1.55, 13.0, 4.2, -15.5, 0.09, 2.1);
  addCloud(mediumCloudPuffs, 1.15, -5.6, -2.9, -6.8, 0.13, 3.0);
  addCloud(mediumCloudPuffs, 1.2, 5.8, -2.7, -7.2, 0.12, 4.2);

  addCloud(heroBankPuffs, 1.25, -11.5, -5.2, -3.5, 0.10, 1.1);
  addCloud(heroBankPuffs, 1.25, 11.8, -5.1, -3.8, 0.09, 2.7);

  addCloud(smallCloudPuffs, 1.2, -5.2, 5.4, -17.0, 0.07, 0.4);
  addCloud(smallCloudPuffs, 1.25, 5.6, 5.8, -18.5, 0.065, 1.9);
  addCloud(smallCloudPuffs, 1.1, -1.8, -4.4, -14.0, 0.085, 3.5);
  addCloud(smallCloudPuffs, 1.35, -18.0, 1.2, -20.0, 0.055, 2.4);
  addCloud(smallCloudPuffs, 1.35, 18.5, 1.8, -21.0, 0.05, 4.8);

  const dayEmissiveCol = new THREE.Color('#7ca8d6');
  const nightEmissiveCol = new THREE.Color('#132245');

  const update = (elapsed, camera = null, nightMix = 0, windStrength = 1.0, solarAngle = null) => {
    skyMat.uniforms.uDusk.value = twilight(nightMix);
    skyMat.uniforms.uTime.value = elapsed;
    skyMat.uniforms.uNightMix.value = nightMix;
    starMat.uniforms.uTime.value = elapsed;
    starMat.uniforms.uNightMix.value = nightMix;
    cloudUniforms.uNightMix.value = nightMix;

    if (solarAngle !== null) {
      // Continuous solar/lunar orbital arc across Dawn -> Day -> Sunset -> Night
      activeSunDir.set(Math.cos(solarAngle) * 0.72, Math.sin(solarAngle) * 0.56, -0.78).normalize();
      activeMoonDir.set(-Math.cos(solarAngle) * 0.62, -Math.sin(solarAngle) * 0.52, -0.82).normalize();
    } else {
      // Smoothly lower the Sun toward horizon as night falls; rise Moon into upper-right sky
      const sunDrop = Math.min(nightMix * 1.4, 1.0);
      activeSunDir.copy(DAY_SUN_DIR);
      activeSunDir.y = THREE.MathUtils.lerp(DAY_SUN_DIR.y, -0.18, sunDrop);
      activeSunDir.normalize();

      const moonRise = THREE.MathUtils.smoothstep(nightMix, 0.25, 0.92);
      activeMoonDir.copy(NIGHT_MOON_DIR);
      activeMoonDir.y = THREE.MathUtils.lerp(-0.14, NIGHT_MOON_DIR.y, moonRise);
      activeMoonDir.normalize();
    }
    sunGroup.position.copy(activeSunDir).multiplyScalar(CELESTIAL_DIST);

    const sunOpacity = 1 - THREE.MathUtils.smoothstep(nightMix, 0.38, 0.73);
    sunGroup.visible = sunOpacity > 0.01;
    sunCoreMat.uniforms.uTime.value = elapsed;
    sunCoreMat.uniforms.uOpacity.value = sunOpacity;
    sunCoronaMat.uniforms.uTime.value = elapsed;
    sunCoronaMat.uniforms.uOpacity.value = sunOpacity;

    moonGroup.position.copy(activeMoonDir).multiplyScalar(CELESTIAL_DIST);
    // Celestial bodies stay at optical infinity. Clouds retain world parallax.
    if (camera) {
      for (const layer of [skyDome, starField, constellations]) layer.position.copy(camera.position);
      sunGroup.position.add(camera.position);
      moonGroup.position.add(camera.position);
      moonGroup.lookAt(camera.position);
    }

    const moonOpacity = THREE.MathUtils.smoothstep(nightMix, 0.68, 0.98);
    moonGroup.visible = moonOpacity > 0.01;
    moonCoreMat.uniforms.uTime.value = elapsed;
    moonCoreMat.uniforms.uOpacity.value = moonOpacity;
    moonHaloMat.uniforms.uOpacity.value = moonOpacity;

    // Gentle twinkle on constellation lines at full night
    constMat.opacity = THREE.MathUtils.smoothstep(nightMix, 0.55, 1.0) * 0.18;
    starField.visible = nightMix > 0.22;
    constellations.visible = nightMix > 0.5;

    cloudMat.emissive.copy(dayEmissiveCol).lerp(nightEmissiveCol, nightMix);
    cloudMat.emissiveIntensity = THREE.MathUtils.lerp(0.18, 0.32, nightMix);

    if (camera) {
      sunCorona.quaternion.copy(camera.quaternion);
      moonHalo.lookAt(camera.position);
    }

    const windAmp = 0.72 + windStrength * 0.28;
    for (const c of animatedClouds) {
      c.mesh.position.x = c.baseX + Math.sin(elapsed * c.driftSpeed * windAmp + c.bobOffset) * 0.85 * windAmp;
      c.mesh.position.y = c.baseY + Math.cos(elapsed * 0.32 + c.bobOffset) * 0.12;
    }
  };

  const dispose = () => {
    skyGeom.dispose();
    skyMat.dispose();
    starGeom.dispose();
    starMat.dispose();
    constGeom.dispose();
    constMat.dispose();
    sunCoreGeom.dispose();
    sunCoreMat.dispose();
    sunCoronaGeom.dispose();
    sunCoronaMat.dispose();
    moonCoreGeom.dispose();
    moonCoreMat.dispose();
    moonHaloGeom.dispose();
    moonHaloMat.dispose();
    puffGeom.dispose();
    for (const c of animatedClouds) {
      if (c.mesh.geometry) c.mesh.geometry.dispose();
    }
    cloudMat.dispose();
  };

  return {
    update, dispose, sunDir: activeSunDir, moonDir: activeMoonDir,
    setDetail(enabled) { skyMat.uniforms.uNebula.value = enabled; }
  };
}
