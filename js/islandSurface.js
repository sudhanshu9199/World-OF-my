import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  evalOceanWaveHeight,
  EARTH_RADIUS,
  SEA_LEVEL,
  ISLAND_CENTER,
  ISLAND_BASE_RADIUS,
} from './oceanSurface.js';
import {
  createModernCityDistrict,
  CITY_CENTER,
  CITY_RAD_X,
  CITY_RAD_Z,
  CITY_HEIGHT,
  AVE_X,
  CROSS_Z,
  HERO_X,
  HERO_Z,
  ENTRY_X,
} from './modernCity.js';

export { EARTH_RADIUS, SEA_LEVEL, ISLAND_CENTER, ISLAND_BASE_RADIUS };

// Best terraced coastal plateau for the town: elevated, sheltered west of river, overlooking crescent bay
export const TOWN_CENTER = new THREE.Vector2(-11.5, -8.5);
const TOWN_RAD_X = 7.0;
const TOWN_RAD_Z = 5.8;
const TOWN_HEIGHT = 3.15;

// Offshore islets
export const ISLET_1 = { x: 38.0, z: -23.0, r: 6.2 };
export const ISLET_2 = { x: 43.0, z: -12.5, r: 3.5 };

function hash2(x, z) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Multi-harmonic Fourier coastal contour for the main island.
 * Positive lobes form rocky headlands; inward curves form crescent sandy bays.
 */
export function getCoastModulation(dx, dz) {
  const theta = Math.atan2(dz, dx);
  return (
    0.19 * Math.cos(2.0 * theta - 0.45) +
    0.13 * Math.sin(3.0 * theta + 1.1) +
    0.08 * Math.cos(5.0 * theta - 0.8)
  );
}

export function getIslandCoastRadius(dx, dz) {
  return ISLAND_BASE_RADIUS * (1.0 + getCoastModulation(dx, dz));
}

function evalIsletElevation(wx, wz, islet, peakHeight) {
  const dx = wx - islet.x;
  const dz = wz - islet.z;
  const theta = Math.atan2(dz, dx);
  const rMod = islet.r * (1.0 + 0.14 * Math.cos(2.0 * theta + 0.7) + 0.08 * Math.sin(3.0 * theta));
  const d = Math.hypot(dx, dz) / rMod;

  const landMask = 1.0 - smoothstep(0.76, 1.05, d);
  const shelf = -1.6 * smoothstep(0.92, 1.3, d);
  if (landMask <= 0.0001) return shelf;

  const hill = Math.pow(Math.max(0, 1.0 - d * 0.88), 1.4) * peakHeight;
  const n = fbm(dx * 0.22 + 2.1, dz * 0.22 - 1.4, 3);
  return Math.max(landMask * (0.28 + hill + n * 0.55) + shelf, -1.6);
}

/**
 * Evaluates procedural island elevation relative to sea level at world (x, z),
 * featuring gentle crescent sandy beaches, sculpted coastal bluffs/berms,
 * rocky headlands, rolling meadows, a meandering river, a planed town plateau, and islets.
 */
export function evalIslandElevation(wx, wz) {
  const dx = wx - ISLAND_CENTER.x;
  const dz = wz - ISLAND_CENTER.y;
  const r = Math.hypot(dx, dz);
  const mod = getCoastModulation(dx, dz);
  const coastR = ISLAND_BASE_RADIUS * (1.0 + mod);
  const d = r / coastR;

  const headlandFactor = smoothstep(0.06, 0.24, mod);
  const bayFactor = 1.0 - headlandFactor;

  const shelf = -1.75 * smoothstep(0.88, 1.30, d);
  const beachSlope = (1.0 - smoothstep(0.72, 1.06, d)) * (0.55 * bayFactor + 0.25 * headlandFactor);

  const bluffEdge = 0.76 + headlandFactor * 0.14;
  const bermMask = 1.0 - smoothstep(bluffEdge - 0.05, bluffEdge + 0.04, d);

  let inlandElev = 0;
  if (bermMask > 0.0001) {
    const baseHills = fbm(dx * 0.08 + 4.2, dz * 0.08 - 2.7, 4);
    const ridgeRaw = 1.0 - Math.abs(fbm(dx * 0.11 - 1.5, dz * 0.11 + 6.1, 3) * 2.0 - 1.0);
    const dome = Math.pow(Math.max(0, 1.0 - d * 0.88), 1.25);
    const bluffHeight = 0.72 + headlandFactor * 0.95;

    inlandElev = bermMask * (bluffHeight + dome * 1.9 + baseHills * 2.0 + ridgeRaw * ridgeRaw * 1.25 * dome);
  }

  let h = shelf + beachSlope + inlandElev;

  const riverCenterX = 4.0 * Math.sin(dz * 0.13 + 0.5);
  const riverDist = Math.abs(dx - riverCenterX);
  const riverCarve = Math.exp(-(riverDist * riverDist) / (2.0 * 1.15 * 1.15));
  h -= riverCarve * 1.55 * smoothstep(0.15, 0.48, d);

  const mainElev = Math.max(h, -1.75);

  const tdX = (wx - TOWN_CENTER.x) / TOWN_RAD_X;
  const tdZ = (wz - TOWN_CENTER.y) / TOWN_RAD_Z;
  const townDist = Math.hypot(tdX, tdZ);
  const planeWeight = 1.0 - smoothstep(0.72, 1.18, townDist);
  let planedMain = mainElev * (1.0 - planeWeight) + TOWN_HEIGHT * planeWeight;

  // Plane (grade) the eastern plateau smoothly for the Modern City District & Main Roads
  const cdX = (wx - CITY_CENTER.x) / CITY_RAD_X;
  const cdZ = (wz - CITY_CENTER.y) / CITY_RAD_Z;
  const cityDist = Math.hypot(cdX, cdZ);
  let cityPlaneWeight = 1.0 - smoothstep(0.76, 1.18, cityDist);

  // Ensure the West Visitor Parking Area (x in [-4.7, 0.2], z in [-17.1, -10.3]) sits 100% level
  const parkPadX = Math.max(-4.7 - wx, wx - 0.2, 0);
  const parkPadZ = Math.max(-17.1 - wz, wz - (-10.3), 0);
  const parkDist = Math.hypot(parkPadX, parkPadZ);
  const parkPlaneWeight = 1.0 - smoothstep(0.0, 1.4, parkDist);
  cityPlaneWeight = Math.max(cityPlaneWeight, parkPlaneWeight);

  planedMain = planedMain * (1.0 - cityPlaneWeight) + CITY_HEIGHT * cityPlaneWeight;

  const islet1Elev = evalIsletElevation(wx, wz, ISLET_1, 1.45);
  const islet2Elev = evalIsletElevation(wx, wz, ISLET_2, 0.95);

  return Math.max(planedMain, islet1Elev, islet2Elev);
}

export function evalEarthCurvatureY(wx, wz) {
  return SEA_LEVEL - (wx * wx + wz * wz) / (2.0 * EARTH_RADIUS);
}

/**
 * Computes minimum distance from world (x, z) to a piecewise polyline road.
 */
function distToPolyline2D(wx, wz, pts) {
  let minD2 = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i].x;
    const az = pts[i].y;
    const bx = pts[i + 1].x;
    const bz = pts[i + 1].y;
    const abx = bx - ax;
    const abz = bz - az;
    const len2 = abx * abx + abz * abz;
    let t = len2 > 1e-6 ? ((wx - ax) * abx + (wz - az) * abz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + abx * t;
    const pz = az + abz * t;
    const d2 = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

/**
 * Builds an organic, flat-bottomed, smooth rounded coastal boulder / curbstone geometry.
 */
function createOrganicBoulderGeometry() {
  const raw = new THREE.IcosahedronGeometry(1.0, 3);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const geom = mergeVertices(raw, 1e-4);
  raw.dispose();
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const warp =
      1.0 +
      0.14 * Math.sin(x * 2.4 + z * 1.7) +
      0.10 * Math.cos(y * 3.1 - x * 2.0) +
      0.08 * Math.sin(z * 2.8 + y * 1.9);

    x *= warp;
    z *= warp;
    y = y > 0 ? Math.pow(y, 0.78) * 0.58 * warp : y * 0.42;

    pos.setXYZ(i, x, y, z);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a lush multi-blade 3D grass tuft geometry (7 curved tapered blades)
 * with vertex-color root-to-tip ambient occlusion for crisp depth separation.
 */
function createGrassTuftGeometry() {
  const blades = [];
  const bladeCount = 7;
  const darkRoot = new THREE.Color('#193b12');
  const brightTip = new THREE.Color('#6ec432');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2 + (i % 2) * 0.4;
    const tilt = 0.16 + (i % 3) * 0.14;
    const height = 0.28 + (i % 3) * 0.09;
    const blade = new THREE.ConeGeometry(0.052, height, 4, 1, true);
    blade.translate(0, height * 0.5, 0);
    blade.rotateZ(tilt);
    blade.rotateY(angle);
    blade.translate(Math.cos(angle) * 0.06, 0, Math.sin(angle) * 0.06);

    const pos = blade.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const hNorm = Math.max(0, Math.min(1, pos.getY(v) / height));
      tmpCol.copy(darkRoot).lerp(brightTip, Math.pow(hNorm, 0.75));
      cols[v * 3] = tmpCol.r;
      cols[v * 3 + 1] = tmpCol.g;
      cols[v * 3 + 2] = tmpCol.b;
    }
    blade.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    blades.push(blade);
  }
  const merged = mergeGeometries(blades, false);
  blades.forEach((b) => b.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a lush multi-leaf rosette shrub geometry (20 angled 3D leaf clusters)
 * with dark inner core AO and sunlit outer leaf tips.
 */
function createLeafyShrubGeometry() {
  const leaves = [];
  const innerDark = new THREE.Color('#16360f');
  const outerBright = new THREE.Color('#4b9926');
  const c = new THREE.Color();

  for (let i = 0; i < 20; i++) {
    const golden = i * 2.39996;
    const ringT = i / 19;
    const radius = 0.08 + ringT * 0.26;
    const y = 0.26 - ringT * 0.12 + ((i % 3) - 1) * 0.04;

    const leaf = new THREE.IcosahedronGeometry(1, 1);
    const lScale = 0.11 + (1 - ringT) * 0.04;
    leaf.scale(lScale * 1.25, lScale * 0.52, lScale * 0.95);
    leaf.rotateX(0.35 + ringT * 0.45);
    leaf.rotateY(golden);
    leaf.translate(Math.cos(golden) * radius, y, Math.sin(golden) * radius);

    const pos = leaf.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    c.copy(innerDark).lerp(outerBright, 0.35 + 0.65 * Math.min(1, (y + 0.1) / 0.35));
    for (let v = 0; v < pos.count; v++) {
      cols[v * 3] = c.r;
      cols[v * 3 + 1] = c.g;
      cols[v * 3 + 2] = c.b;
    }
    leaf.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    leaves.push(leaf);
  }
  const merged = mergeGeometries(leaves, false);
  leaves.forEach((l) => l.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a stylized 5-petal wildflower cluster (stem + blossom) for road verges & meadows.
 */
function createWildflowerGeometry() {
  const parts = [];
  const petalAngles = [0, 1.25, 2.51, 3.77, 5.02];
  for (const ang of petalAngles) {
    const p = new THREE.SphereGeometry(0.055, 6, 5);
    p.scale(1.1, 0.45, 0.85);
    p.translate(Math.cos(ang) * 0.055, 0.22, Math.sin(ang) * 0.055);
    parts.push(p);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a single cupped 3D oval leaf template (6 vertices, 4 triangles) with a natural midrib fold.
 */
function createCuppedLeafTemplate(w = 0.042, len = 0.068) {
  const g = new THREE.BufferGeometry();
  const hw = w * 0.5;
  const positions = new Float32Array([
    0, 0, 0,                  // 0: stem base
    -hw, 0.006, len * 0.44,   // 1: left mid
    0, 0.011, len * 0.48,     // 2: center midrib peak
    hw, 0.006, len * 0.44,    // 3: right mid
    0, -0.006, len,           // 4: leaf tip (droops slightly)
  ]);
  const indices = [
    0, 2, 1,
    0, 3, 2,
    1, 2, 4,
    2, 3, 4,
  ];
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(indices);
  const nonIdx = g.toNonIndexed();
  g.dispose();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

/**
 * Builds a dense, painterly 3D leafy crown from multiple rounded lobes covered in
 * hundreds of individual cupped 3D leaves over a shadowed inner core.
 */
function createLeafyCrownGeometry(lobeSpecs, leavesPerLobe, leafW, leafLen, crownCenterY) {
  const parts = [];
  const leafTemplate = createCuppedLeafTemplate(leafW, leafLen);
  const innerCore = new THREE.Color('#0f290a');
  const shadowGreen = new THREE.Color('#1c4711');
  const midGreen = new THREE.Color('#37761d');
  const sunlitTip = new THREE.Color('#86cc3b');
  const tmpCol = new THREE.Color();
  const dummy = new THREE.Object3D();
  const outward = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const qAlign = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const eul = new THREE.Euler();

  for (let l = 0; l < lobeSpecs.length; l++) {
    const [lx, ly, lz, rx, ry, rz] = lobeSpecs[l];

    // Inner dark-green foliage core (low-poly hidden core blocks light for deep 3D volume)
    const core = new THREE.IcosahedronGeometry(1, 0);
    core.deleteAttribute('uv');
    core.scale(rx * 0.72, ry * 0.72, rz * 0.72);
    core.translate(lx, ly, lz);
    const cPos = core.attributes.position;
    const cCols = new Float32Array(cPos.count * 3);
    for (let v = 0; v < cPos.count; v++) {
      const vy = cPos.getY(v);
      const tUp = Math.max(0, Math.min(1, (vy - (crownCenterY - 0.35)) / 0.85));
      tmpCol.copy(innerCore).lerp(shadowGreen, tUp * 0.65);
      cCols[v * 3] = tmpCol.r;
      cCols[v * 3 + 1] = tmpCol.g;
      cCols[v * 3 + 2] = tmpCol.b;
    }
    core.setAttribute('color', new THREE.BufferAttribute(cCols, 3));
    parts.push(core);

    // Individual 3D cupped leaves distributed across the lobe surface
    for (let i = 0; i < leavesPerLobe; i++) {
      const t = (i + 0.5) / leavesPerLobe;
      const phi = i * 2.399963 + l * 1.37;
      const cosTheta = 1.0 - 1.68 * t; // cover top & sides down to lower overhang
      const sinTheta = Math.sqrt(Math.max(0, 1.0 - cosTheta * cosTheta));
      const nx = Math.cos(phi) * sinTheta;
      const ny = cosTheta;
      const nz = Math.sin(phi) * sinTheta;

      const shellR = 0.78 + hash2(i * 3.1 + l * 17.3, l * 5.7) * 0.26;
      const px = lx + nx * rx * shellR;
      const py = ly + ny * ry * shellR;
      const pz = lz + nz * rz * shellR;

      outward.set(nx, ny, nz).normalize();
      qAlign.setFromUnitVectors(new THREE.Vector3(0, 0, 1), outward);
      eul.set(
        0.35 + hash2(i, l * 2.1) * 0.45,
        (hash2(l, i * 1.9) - 0.5) * 0.9,
        (hash2(i * 2.3, l) - 0.5) * 0.8
      );
      qTilt.setFromEuler(eul);
      dummy.position.set(px, py, pz);
      dummy.quaternion.copy(qAlign).multiply(qTilt);
      const lScale = 0.82 + hash2(i * 5.3, l * 3.7) * 0.44;
      dummy.scale.setScalar(lScale);
      dummy.updateMatrix();

      const leaf = leafTemplate.clone();
      leaf.applyMatrix4(dummy.matrix);

      const distCore = Math.hypot(px, py - crownCenterY, pz);
      const aoT = Math.max(0, Math.min(1, distCore / 0.62));
      const upT = Math.max(0, Math.min(1, ny * 0.5 + 0.5));
      const leafJitter = (hash2(i * 7.1, l * 11.3) - 0.5) * 0.14;
      tmpCol
        .copy(shadowGreen)
        .lerp(midGreen, Math.min(1, aoT * 0.85 + upT * 0.35))
        .lerp(sunlitTip, Math.max(0, upT * aoT * 0.88 + leafJitter));

      const lPos = leaf.attributes.position;
      const lCols = new Float32Array(lPos.count * 3);
      for (let v = 0; v < lPos.count; v++) {
        // Darken stem base slightly vs sunlit leaf tip
        const tipBoost = v === 4 ? 1.12 : v === 0 ? 0.78 : 1.0;
        lCols[v * 3] = Math.min(1, tmpCol.r * tipBoost);
        lCols[v * 3 + 1] = Math.min(1, tmpCol.g * tipBoost);
        lCols[v * 3 + 2] = Math.min(1, tmpCol.b * tipBoost);
      }
      leaf.setAttribute('color', new THREE.BufferAttribute(lCols, 3));
      parts.push(leaf);
    }
  }

  leafTemplate.dispose();
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a rich, sculpted leafy oak crown with 9 rounded foliage lobes and ~162 larger cupped 3D leaves.
 */
function createOakCanopyGeometry() {
  const oakLobes = [
    [0.0, 0.96, 0.0, 0.30, 0.25, 0.30],
    [-0.28, 0.74, 0.14, 0.27, 0.23, 0.27],
    [0.29, 0.76, -0.10, 0.27, 0.23, 0.26],
    [0.08, 0.78, 0.28, 0.26, 0.22, 0.25],
    [-0.14, 0.75, -0.27, 0.26, 0.22, 0.26],
    [-0.32, 0.54, -0.14, 0.23, 0.20, 0.23],
    [0.30, 0.55, 0.18, 0.23, 0.20, 0.23],
    [0.14, 0.94, -0.18, 0.22, 0.20, 0.22],
    [-0.16, 0.92, 0.18, 0.22, 0.20, 0.22],
  ];
  return createLeafyCrownGeometry(oakLobes, 18, 0.068, 0.104, 0.76);
}

/**
 * Builds an upright, airy birch tree crown from 7 rounded lobes with individual cupped 3D leaves.
 */
function createBirchCanopyGeometry() {
  const birchLobes = [
    [0.0, 1.32, 0.0, 0.22, 0.24, 0.22],
    [-0.18, 1.06, 0.10, 0.20, 0.20, 0.20],
    [0.19, 1.08, -0.08, 0.20, 0.20, 0.20],
    [0.06, 0.96, 0.19, 0.19, 0.19, 0.19],
    [-0.10, 0.95, -0.18, 0.19, 0.19, 0.19],
    [-0.16, 0.78, 0.06, 0.17, 0.17, 0.17],
    [0.15, 0.78, -0.06, 0.17, 0.17, 0.17],
  ];
  return createLeafyCrownGeometry(birchLobes, 16, 0.058, 0.088, 1.04);
}

/**
 * Builds a gnarled, thick oak trunk with 5 flared buttress roots, 4 sweeping boughs,
 * and 2 upper exposed twigs peeking from the crown.
 */
function createGnarledOakTrunkGeometry() {
  const parts = [];
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.04, 0),
    new THREE.Vector3(0.05, 0.20, 0.03),
    new THREE.Vector3(-0.04, 0.44, -0.02),
    new THREE.Vector3(0.02, 0.68, 0.01),
  ]);
  const mainTube = new THREE.TubeGeometry(mainCurve, 10, 0.145, 9, false);
  const pos = mainTube.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const rootFlare = y < 0.18 ? 1.48 - Math.max(0, y / 0.18) * 0.34 : 1.0;
    const taper = (1.24 - Math.max(0, Math.min(1, y / 0.68)) * 0.56) * rootFlare;
    pos.setX(i, pos.getX(i) * taper);
    pos.setZ(i, pos.getZ(i) * taper);
  }
  parts.push(mainTube);

  // 5 flared buttress roots gripping the ground
  for (let r = 0; r < 5; r++) {
    const ang = (r / 5) * Math.PI * 2 + 0.35;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const rootTube = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(ca * 0.06, 0.22, sa * 0.06),
        new THREE.Vector3(ca * 0.18, 0.08, sa * 0.18),
        new THREE.Vector3(ca * 0.30, -0.03, sa * 0.30),
      ]),
      5,
      0.048,
      6,
      false
    );
    const rPos = rootTube.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const radOut = Math.hypot(rPos.getX(i), rPos.getZ(i));
      const shrink = Math.max(0.45, 1.15 - radOut * 1.8);
      rPos.setY(i, rPos.getY(i) * shrink);
    }
    parts.push(rootTube);
  }

  // 4 sweeping upper boughs & 2 exposed upper twig tips
  const branchSpecs = [
    [[[-0.02, 0.38, -0.01], [-0.18, 0.52, 0.10], [-0.30, 0.68, 0.15]], 0.062],
    [[[0.01, 0.42, 0.01], [0.19, 0.55, -0.08], [0.30, 0.70, -0.12]], 0.056],
    [[[0.0, 0.44, 0.02], [0.06, 0.58, 0.19], [0.10, 0.72, 0.28]], 0.048],
    [[[-0.02, 0.46, -0.02], [-0.10, 0.60, -0.19], [-0.16, 0.72, -0.26]], 0.046],
    [[[0.24, 0.68, -0.08], [0.36, 0.84, -0.12], [0.43, 0.94, -0.08]], 0.016],
    [[[-0.18, 0.76, 0.14], [-0.28, 0.94, 0.20], [-0.32, 1.05, 0.24]], 0.014],
  ];
  for (const [pts, r] of branchSpecs) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    parts.push(new THREE.TubeGeometry(curve, 5, r, 6, false));
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a slender, slightly curved birch trunk with 2 high forks.
 */
function createBirchTrunkGeometry() {
  const mainTube = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.03, 0.35, 0.02),
      new THREE.Vector3(0.03, 0.72, -0.01),
      new THREE.Vector3(0.01, 1.02, 0.01),
    ]),
    9,
    0.068,
    7,
    false
  );
  const pos = mainTube.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const taper = 1.25 - Math.min(1, y / 1.02) * 0.52;
    pos.setX(i, pos.getX(i) * taper);
    pos.setZ(i, pos.getZ(i) * taper);
  }
  mainTube.computeVertexNormals();

  const fork = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.58, 0.0),
      new THREE.Vector3(-0.12, 0.76, 0.07),
      new THREE.Vector3(-0.18, 0.88, 0.11),
    ]),
    5,
    0.032,
    6,
    false
  );

  const merged = mergeGeometries([mainTube, fork], false);
  mainTube.dispose();
  fork.dispose();
  merged.computeVertexNormals();
  return merged;
}

const _cottageResources = {
  wallMat: null,
  woodMat: null,
  winMat: null,
  roofMats: new Map(),
  bodyGeom: null,
  roofGeom: null,
  chimneyGeom: null,
  doorGeom: null,
  winGeom: null,
};

function getSharedCottageResources(roofHex) {
  if (!_cottageResources.wallMat) {
    _cottageResources.wallMat = new THREE.MeshStandardMaterial({ color: '#f7edd4', roughness: 0.85 });
    _cottageResources.woodMat = new THREE.MeshStandardMaterial({ color: '#7a4928', roughness: 0.88 });
    _cottageResources.winMat = new THREE.MeshStandardMaterial({
      color: '#ffe596',
      emissive: '#ffb84d',
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    _cottageResources.bodyGeom = new THREE.BoxGeometry(0.92, 0.62, 0.74);
    const roofGeom = new THREE.ConeGeometry(0.76, 0.56, 4);
    roofGeom.rotateY(Math.PI / 4);
    roofGeom.scale(1.12, 1.0, 0.92);
    _cottageResources.roofGeom = roofGeom;
    _cottageResources.chimneyGeom = new THREE.BoxGeometry(0.16, 0.35, 0.16);
    _cottageResources.doorGeom = new THREE.BoxGeometry(0.20, 0.34, 0.04);
    _cottageResources.winGeom = new THREE.BoxGeometry(0.16, 0.16, 0.04);
  }
  if (!_cottageResources.roofMats.has(roofHex)) {
    _cottageResources.roofMats.set(
      roofHex,
      new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.78 })
    );
  }
  return _cottageResources;
}

/**
 * Builds a miniature 3D cartoon coastal cottage (plaster walls, pitched roof, chimney).
 */
function createCoastalCottage(wx, wy, wz, rotY, roofHex = '#cc5239', scale = 1.0) {
  const res = getSharedCottageResources(roofHex);
  const group = new THREE.Group();
  group.position.set(wx, wy, wz);
  group.rotation.y = rotY;
  group.scale.setScalar(scale);

  const body = new THREE.Mesh(res.bodyGeom, res.wallMat);
  body.position.y = 0.28;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(res.roofGeom, res.roofMats.get(roofHex));
  roof.position.y = 0.82;
  roof.castShadow = true;
  group.add(roof);

  const chimney = new THREE.Mesh(res.chimneyGeom, res.woodMat);
  chimney.position.set(0.24, 0.88, -0.14);
  group.add(chimney);

  const door = new THREE.Mesh(res.doorGeom, res.woodMat);
  door.position.set(0, 0.17, 0.38);
  group.add(door);

  const win1 = new THREE.Mesh(res.winGeom, res.winMat);
  win1.position.set(-0.26, 0.34, 0.38);
  group.add(win1);

  const win2 = new THREE.Mesh(res.winGeom, res.winMat);
  win2.position.set(0.26, 0.34, 0.38);
  group.add(win2);

  return { group, winMat: res.winMat, materials: [] };
}

/**
 * Builds the Town Hall Clocktower landmark on the north edge of the town plaza.
 */
function createTownClockTower(wx, wy, wz) {
  const group = new THREE.Group();
  group.position.set(wx, wy, wz);

  const wallMat = new THREE.MeshStandardMaterial({ color: '#f4e7cb', roughness: 0.84 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#3e638f', roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#6b4125', roughness: 0.88 });
  const winMat = new THREE.MeshStandardMaterial({
    color: '#ffea9e',
    emissive: '#ffb84d',
    emissiveIntensity: 0.4,
    roughness: 0.35,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 0.95), wallMat);
  base.position.y = 0.42;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.35, 0.62), wallMat);
  tower.position.set(0, 1.35, 0);
  tower.castShadow = true;
  group.add(tower);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.72, 4), roofMat);
  spire.rotateY(Math.PI / 4);
  spire.position.set(0, 2.36, 0);
  spire.castShadow = true;
  group.add(spire);

  const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 16), winMat);
  clockFace.rotation.x = Math.PI / 2;
  clockFace.position.set(0, 1.65, 0.32);
  group.add(clockFace);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.05), trimMat);
  door.position.set(0, 0.21, 0.49);
  group.add(door);

  return { group, winMat, materials: [wallMat, roofMat, trimMat, winMat] };
}

/**
 * Creates the high-detail 3D island & coastline terrain sitting flush on the curved Earth ocean,
 * featuring per-pixel dirt road & cobble micro-texture, stone curbstones, winding wooden fences,
 * dense swaying grass carpets, wildflowers, leafy shrubs, curved cartoon trees, and planed town.
 */
export async function createIslandSurface(scene, progress, software = false) {
  const size = 128;
  await progress('Shaping the island…');
  const segments = software ? 108 : 240;
  const geom = new THREE.PlaneGeometry(size, size, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const centerOffsetX = 4;
  const centerOffsetZ = -15;

  // Scenic winding road spline from southern meadow overlook -> town plaza -> river bridge -> eastern meadow
  const bridgeZ = -5.2;
  const bridgeX = ISLAND_CENTER.x + 4.0 * Math.sin((bridgeZ - ISLAND_CENTER.y) * 0.13 + 0.5);
  const roadCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-16.8, 0, -1.5),
    new THREE.Vector3(-14.6, 0, -4.4),
    new THREE.Vector3(-12.6, 0, -6.8),
    new THREE.Vector3(TOWN_CENTER.x, 0, TOWN_CENTER.y),
    new THREE.Vector3(-7.4, 0, -8.3),
    new THREE.Vector3(bridgeX - 2.4, 0, -6.6),
    new THREE.Vector3(bridgeX - 1.2, 0, bridgeZ),
    new THREE.Vector3(bridgeX + 1.4, 0, bridgeZ),
    new THREE.Vector3(bridgeX + 2.2, 0, -4.4),
  ]);
  const roadSamples = roadCurve.getSpacedPoints(11).map((p) => new THREE.Vector2(p.x, p.z));
  const roadDensePts = roadCurve.getSpacedPoints(46).map((p) => new THREE.Vector2(p.x, p.z));

  const pos = geom.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const color = new THREE.Color();

  const cSeabedSand = new THREE.Color('#d8c494');
  const cSandWet = new THREE.Color('#d8be89');
  const cSandDry = new THREE.Color('#f2dfaf');
  const cBluffClay = new THREE.Color('#9e8e7e');
  const cMeadowLight = new THREE.Color('#4f9428');
  const cMeadowRich = new THREE.Color('#2b5c1a');
  const cHighland = new THREE.Color('#1e4714');
  const cCliff = new THREE.Color('#7d8792');
  const elevations = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    if (i && i%8192===0) await progress('Mapping the coast…');
    const wx = pos.getX(i) + centerOffsetX;
    const wz = pos.getZ(i) + centerOffsetZ;
    const elev = evalIslandElevation(wx, wz);
    elevations[i] = elev;
    const wy = evalEarthCurvatureY(wx, wz) + elev;
    pos.setXYZ(i, wx, wy, wz);
  }

  geom.computeVertexNormals();
  const norm = geom.attributes.normal;

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i);
    const wz = pos.getZ(i);
    if (i%8192===0) await progress('Texturing the terrain…');
    const elev = elevations[i];
    const ny = norm.getY(i);
    const slope = 1.0 - Math.max(0, Math.min(1, ny));
    const patch = fbm(wx * 0.14 + 11.3, wz * 0.14 - 5.1, 2);

    const dx = wx - ISLAND_CENTER.x;
    const dz = wz - ISLAND_CENTER.y;
    const mod = getCoastModulation(dx, dz);
    const isHeadland = smoothstep(0.06, 0.24, mod);

    if (elev < -0.04) {
      color.copy(cSeabedSand);
    } else if (elev < 0.52 && slope < 0.14) {
      const t = smoothstep(-0.04, 0.28, elev);
      color.copy(cSandWet).lerp(cSandDry, t);
    } else if (slope >= 0.14 && elev < 1.35) {
      const bankCol = new THREE.Color().copy(cBluffClay).lerp(cCliff, isHeadland);
      const topGrassBlend = smoothstep(0.28, 0.14, slope) * smoothstep(0.75, 1.15, elev);
      color.copy(bankCol).lerp(cMeadowLight, topGrassBlend * 0.85);
    } else {
      color.copy(cMeadowRich).lerp(cMeadowLight, smoothstep(0.28, 0.72, patch));
      const highT = smoothstep(1.9, 3.6, elev);
      color.lerp(cHighland, highT * 0.65);

      const cliffT = smoothstep(0.20, 0.40, slope);
      color.lerp(cCliff, cliffT * 0.88);
    }

    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.28,
  });

  terrainMat.customProgramCacheKey = () => 'cartoon-island-v7';
  const islandUniforms = {
    uTime: { value: 0 },
    uNightMix: { value: 0 },
    uWindStrength: { value: 1.0 },
    uMistColor: { value: new THREE.Color('#d8eff8') },
    uSeaLevel: { value: SEA_LEVEL },
    uIslandCenter: { value: ISLAND_CENTER },
    uTownCenter: { value: TOWN_CENTER },
    uRoadPts: { value: roadSamples },
    uAveX: { value: AVE_X },
    uCrossZ: { value: CROSS_Z },
    uEntryX: { value: ENTRY_X },
  };

  terrainMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, islandUniforms);

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vIslandWorldPos;
      varying vec3 vIslandWorldNorm;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vIslandWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vIslandWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform float uNightMix;
      uniform vec3 uMistColor;
      uniform float uSeaLevel;
      uniform vec2 uIslandCenter;
      uniform vec2 uTownCenter;
      uniform vec2 uRoadPts[12];
      uniform float uAveX;
      uniform float uCrossZ;
      uniform float uEntryX;
      varying vec3 vIslandWorldPos;
      varying vec3 vIslandWorldNorm;

      float iHash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float iNoise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(iHash21(i), iHash21(i + vec2(1.0, 0.0)), f.x),
          mix(iHash21(i + vec2(0.0, 1.0)), iHash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float iFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * iNoise2(p);
          p *= 2.07;
          a *= 0.5;
        }
        return v;
      }

      float distToRoad(vec2 p) {
        float minD2 = 1e6;
        for (int i = 0; i < 11; i++) {
          vec2 a = uRoadPts[i];
          vec2 b = uRoadPts[i + 1];
          vec2 ab = b - a;
          float l2 = dot(ab, ab);
          float t = l2 > 1e-5 ? clamp(dot(p - a, ab) / l2, 0.0, 1.0) : 0.0;
          vec2 d = p - (a + ab * t);
          minD2 = min(minD2, dot(d, d));
        }
        return sqrt(minD2);
      }`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 wpXZ = vIslandWorldPos.xz;
      float localSeaY = uSeaLevel - dot(wpXZ, wpXZ) / 480.0;
      float heightAboveSea = vIslandWorldPos.y - localSeaY;
      float slopeF = 1.0 - clamp(vIslandWorldNorm.y, 0.0, 1.0);

      // Per-pixel micro-detail noise for soil grain, grass mottling & sandy beach variation
      float microGrain = iFbm(wpXZ * 4.5);
      float fineDetail = iFbm(wpXZ * 1.4);

      if (heightAboveSea > 0.55 && slopeF < 0.22) {
        // Lush meadow color micro-variation (in linear sRGB)
        diffuseColor.rgb *= mix(0.84, 1.10, fineDetail);

        // Winding dirt road with rich warm-earth linear sRGB soil grain & worn center ruts
        float roadD = distToRoad(wpXZ) + (fineDetail - 0.5) * 0.24;
        float roadMask = 1.0 - smoothstep(0.68, 1.02, roadD);
        float rutDarken = 1.0 - smoothstep(0.10, 0.42, abs(roadD - 0.28)) * 0.22;
        vec3 dirtCol = mix(vec3(0.28, 0.17, 0.08), vec3(0.48, 0.31, 0.15), microGrain) * rutDarken;
        diffuseColor.rgb = mix(diffuseColor.rgb, dirtCol, roadMask * 0.96);

        // Town cobblestone square around TOWN_CENTER (linear sRGB warm flagstone)
        float plazaDist = length((wpXZ - uTownCenter) / vec2(3.6, 3.0));
        float plazaMask = 1.0 - smoothstep(0.76, 1.05, plazaDist + (fineDetail - 0.5) * 0.14);
        float cobbleGrid = abs(sin(wpXZ.x * 6.5 + microGrain * 2.0) * sin(wpXZ.y * 6.5));
        vec3 cobbleCol = mix(vec3(0.26, 0.24, 0.20), vec3(0.46, 0.42, 0.34), smoothstep(0.15, 0.55, cobbleGrid));
        diffuseColor.rgb = mix(diffuseColor.rgb, cobbleCol, plazaMask * 0.92);

        // Main 4-Lane Asphalt Boulevard, Cross-Street Intersection & Hero Entry Driveway
        float dAve = abs(wpXZ.x - uAveX);
        float aveSpan = step(-23.5, wpXZ.y) * (1.0 - step(-3.0, wpXZ.y));
        float aveMask = (1.0 - smoothstep(1.70, 1.78, dAve)) * aveSpan;

        float dCross = abs(wpXZ.y - uCrossZ);
        float crossSpan = step(-4.2, wpXZ.x) * (1.0 - step(16.5, wpXZ.x));
        float crossMask = (1.0 - smoothstep(1.20, 1.28, dCross)) * crossSpan;

        float dEntry = abs(wpXZ.x - uEntryX);
        float entrySpan = step(-10.5, wpXZ.y) * (1.0 - step(-3.6, wpXZ.y));
        float entryMask = (1.0 - smoothstep(1.65, 1.74, dEntry)) * entrySpan;

        // West Visitor Parking Area (x in [-4.2, -0.35], z in [-16.6, -10.3])
        float parkXMask = smoothstep(-4.26, -4.16, wpXZ.x) * (1.0 - smoothstep(-0.42, -0.32, wpXZ.x));
        float parkZMask = smoothstep(-16.68, -16.58, wpXZ.y) * (1.0 - smoothstep(-10.35, -10.25, wpXZ.y));
        float parkingMask = parkXMask * parkZMask;

        float asphaltMask = max(max(aveMask, crossMask), max(entryMask, parkingMask));
        if (asphaltMask > 0.01) {
          vec3 asphaltCol = mix(vec3(0.016, 0.020, 0.028), vec3(0.028, 0.034, 0.046), microGrain);
          float inIntersection = step(dAve, 1.95) * step(dCross, 1.45);
          float inEntryJct = step(dEntry, 1.75) * step(dCross, 1.45);

          // Exact double solid yellow center lines (symmetric around dAve = 0)
          float yellowLine = step(0.045, dAve) * (1.0 - step(0.105, dAve)) * aveMask * (1.0 - inIntersection);

          // Dashed white lane dividers on Main Avenue + Cross-Street + Entry Driveway + solid edge lines
          float dashZ = step(0.45, fract(wpXZ.y * 0.9));
          float aveLaneDash = (1.0 - step(0.035, abs(dAve - 0.88))) * dashZ * aveMask * (1.0 - inIntersection);
          float aveEdge = (1.0 - step(0.04, abs(dAve - 1.56))) * aveMask * (1.0 - inIntersection);

          float dashX = step(0.45, fract(wpXZ.x * 0.9));
          float crossDash = (1.0 - step(0.035, dCross)) * dashX * crossMask * (1.0 - inIntersection);
          float crossEdge = (1.0 - step(0.04, abs(dCross - 1.08))) * crossMask * (1.0 - inIntersection) * (1.0 - inEntryJct);

          float entryDash = (1.0 - step(0.04, dEntry)) * dashZ * entryMask * (1.0 - inEntryJct);
          float entryEdge = (1.0 - step(0.04, abs(dEntry - 1.52))) * entryMask * (1.0 - inEntryJct);

          // Painted white parking stall lines in the West Parking Area
          float inStallCol = step(0.75, abs(wpXZ.x + 2.30)) * step(wpXZ.y, -11.9) * step(-16.0, wpXZ.y);
          float stallDivider = (1.0 - step(0.032, abs(mod(wpXZ.y + 12.1, 1.8) - 0.9))) * inStallCol * parkingMask;

          // Crosswalk zebra stripes at the intersection approaches
          float xwalkAve = (1.0 - step(0.32, abs(dCross - 1.55))) * step(0.42, fract(wpXZ.x * 2.2)) * aveMask;
          float xwalkCross = (1.0 - step(0.32, abs(dAve - 2.05))) * step(0.42, fract(wpXZ.y * 2.2)) * crossMask;

          float whiteLines = clamp(aveLaneDash + aveEdge + crossDash + crossEdge + entryDash + entryEdge + stallDivider + xwalkAve + xwalkCross, 0.0, 1.0);
          asphaltCol = mix(asphaltCol, vec3(0.88, 0.60, 0.04), yellowLine * 0.96);
          asphaltCol = mix(asphaltCol, vec3(0.78, 0.82, 0.88), whiteLines * 0.92);

          // Focused warm golden streetlamp light pools along the avenue curbs & West Parking Area at night
          float lampSpacing = abs(fract((wpXZ.y + 1.0) / 3.2) - 0.5) * 3.2;
          float lampSideDist = min(abs(wpXZ.x - (uAveX - 1.55)), abs(wpXZ.x - (uAveX + 1.55)));
          float lampPool = exp(-(lampSpacing * lampSpacing * 1.15 + lampSideDist * lampSideDist * 1.45));
          vec2 pL1 = wpXZ - vec2(-3.75, -12.6);
          vec2 pL2 = wpXZ - vec2(-3.75, -15.4);
          float parkPool = exp(-dot(pL1, pL1) * 0.55) + exp(-dot(pL2, pL2) * 0.55);
          asphaltCol += vec3(0.34, 0.19, 0.05) * clamp(lampPool + parkPool, 0.0, 1.3) * uNightMix;

          diffuseColor.rgb = mix(diffuseColor.rgb, asphaltCol, asphaltMask);
        }
      } else if (heightAboveSea > -0.05 && heightAboveSea <= 0.55) {
        diffuseColor.rgb *= mix(0.94, 1.04, microGrain);
      }

      // Synchronized physical wet-sand swash memory
      vec2 iD = wpXZ - uIslandCenter;
      float iTh = atan(iD.y, iD.x);
      float swashWave = uTime * 1.35 + sin(uTime * 1.35) * 0.35 + 1.15 * sin(3.0 * iTh + 0.5);
      float instantSwash = 0.13 + 0.12 * sin(swashWave);
      float dampCap = max(0.23, instantSwash + 0.03);
      float wetMask = (1.0 - smoothstep(dampCap - 0.04, dampCap + 0.14, heightAboveSea)) *
                      smoothstep(-0.12, 0.02, heightAboveSea);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.70, 0.63, 0.54), wetMask * 0.78);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      // The moving wet edge controls both albedo and gloss.
      roughnessFactor = mix(0.78 + microGrain * 0.2, 0.13 + microGrain * 0.08, wetMask);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      float dist = length(vIslandWorldPos.xz);
      float midHaze = smoothstep(38.0, 130.0, dist);
      vec3 mistTarget = mix(uMistColor, vec3(0.14, 0.12, 0.30), uNightMix);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, mistTarget, midHaze * mix(0.40, 0.65, uNightMix));`
    );
  };

  const terrainMesh = new THREE.Mesh(geom, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  scene.add(terrainMesh);

  const dummy = new THREE.Object3D();

  // 1. Sculpted smooth rounded coastal boulders + roadside border curbstones
  const boulderGeom = createOrganicBoulderGeometry();
  const boulderMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8c9098'),
    roughness: 0.78,
    metalness: 0.02,
  });
  await progress('Placing coastal rocks…');
  const totalBoulderCount = 185;
  const boulderInst = new THREE.InstancedMesh(boulderGeom, boulderMat, totalBoulderCount);
  boulderInst.castShadow = true;
  boulderInst.receiveShadow = true;
  const boulderCol = new THREE.Color();
  let bouldersPlaced = 0;

  // Coastal shoreline boulders
  for (let attempt = 0; attempt < 2600 && bouldersPlaced < 85; attempt++) {
    const u1 = hash2(attempt * 1.71, 41.3);
    const u2 = hash2(attempt * 2.93, 13.7);
    const theta = u1 * Math.PI * 2.0;
    const coastR = getIslandCoastRadius(Math.cos(theta), Math.sin(theta));
    const r = coastR * (0.74 + u2 * 0.22);
    const wx = ISLAND_CENTER.x + Math.cos(theta) * r;
    const wz = ISLAND_CENTER.y + Math.sin(theta) * r;
    const elev = evalIslandElevation(wx, wz);
    if (elev < 0.06 || elev > 0.85) continue;

    const wy = evalEarthCurvatureY(wx, wz) + elev;
    const isLargeSlab = attempt % 4 === 0;
    const sx = isLargeSlab ? 0.95 + hash2(attempt, 5.1) * 0.85 : 0.42 + hash2(attempt, 5.1) * 0.45;
    const sy = isLargeSlab ? 0.55 + hash2(attempt, 8.9) * 0.35 : 0.35 + hash2(attempt, 8.9) * 0.32;
    const sz = isLargeSlab ? 0.85 + hash2(attempt, 12.3) * 0.75 : 0.42 + hash2(attempt, 12.3) * 0.45;

    dummy.position.set(wx, wy + sy * 0.18, wz);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set((u2 - 0.5) * 0.18, theta + u1, (u1 - 0.5) * 0.18);
    dummy.updateMatrix();
    boulderInst.setMatrixAt(bouldersPlaced, dummy.matrix);

    boulderCol.setHSL(0.08, isLargeSlab ? 0.06 : 0.18, 0.52 + hash2(attempt, 27.1) * 0.14);
    boulderInst.setColorAt(bouldersPlaced, boulderCol);
    bouldersPlaced++;
  }

  // Roadside curbstones lining both verges of the winding path (matching reference image!)
  for (let i = 1; i < roadDensePts.length - 3 && bouldersPlaced < totalBoulderCount; i++) {
    const p = roadDensePts[i];
    const pNext = roadDensePts[i + 1];
    const tx = pNext.x - p.x;
    const tz = pNext.y - p.y;
    const tLen = Math.hypot(tx, tz) || 1;
    const nx = -tz / tLen;
    const nz = tx / tLen;

    for (const side of [-1, 1]) {
      if (bouldersPlaced >= totalBoulderCount) break;
      if (hash2(i * 3.1, side * 7.2) < 0.25) continue;
      const offset = side * (0.98 + hash2(i, side * 11.4) * 0.14);
      const wx = p.x + nx * offset;
      const wz = p.y + nz * offset;
      // Keep town plaza & Modern City / Hero Entry district clean of roadside curbstones
      if (Math.hypot((wx - TOWN_CENTER.x) / 3.9, (wz - TOWN_CENTER.y) / 3.3) < 1.05) continue;
      if (wx > -4.6 && wz > -24.5 && wz < -2.2) continue;
      const elev = evalIslandElevation(wx, wz);
      if (elev < 0.7) continue;

      const wy = evalEarthCurvatureY(wx, wz) + elev;
      const sx = 0.17 + hash2(i * 2.1, side) * 0.11;
      const sy = 0.10 + hash2(i * 5.3, side) * 0.06;
      const sz = 0.26 + hash2(i * 7.7, side) * 0.14;

      dummy.position.set(wx, wy + sy * 0.22, wz);
      dummy.scale.set(sx, sy, sz);
      dummy.rotation.set(0, Math.atan2(tx, tz) + (hash2(i, side) - 0.5) * 0.3, 0);
      dummy.updateMatrix();
      boulderInst.setMatrixAt(bouldersPlaced, dummy.matrix);

      boulderCol.setHSL(0.60, 0.06, 0.54 + hash2(i, side * 3.3) * 0.12);
      boulderInst.setColorAt(bouldersPlaced, boulderCol);
      bouldersPlaced++;
    }
  }
  boulderInst.count = bouldersPlaced;
  boulderInst.instanceMatrix.needsUpdate = true;
  if (boulderInst.instanceColor) boulderInst.instanceColor.needsUpdate = true;
  scene.add(boulderInst);

  // 2. Smooth beach pebbles AND winding dirt-road stones (matching reference road pebbles!)
  const pebbleCount = 380;
  const rawPebble = new THREE.IcosahedronGeometry(0.14, 2);
  rawPebble.deleteAttribute('normal');
  rawPebble.deleteAttribute('uv');
  const pebbleGeom = mergeVertices(rawPebble, 1e-4);
  rawPebble.dispose();
  pebbleGeom.computeVertexNormals();

  const pebbleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b09980'),
    roughness: 0.78,
    metalness: 0.02,
  });
  const pebbleInst = new THREE.InstancedMesh(pebbleGeom, pebbleMat, pebbleCount);
  pebbleInst.castShadow = false;
  pebbleInst.receiveShadow = true;
  const pebbleColor = new THREE.Color();
  let pebblesPlaced = 0;

  // Shore pebbles
  for (let attempt = 0; attempt < 2400 && pebblesPlaced < 210; attempt++) {
    const u1 = hash2(attempt * 1.37, 61.1);
    const u2 = hash2(attempt * 2.83, 29.5);
    const theta = u1 * Math.PI * 2.0;
    const coastR = getIslandCoastRadius(Math.cos(theta), Math.sin(theta));
    const r = coastR * (0.76 + u2 * 0.21);
    const wx = ISLAND_CENTER.x + Math.cos(theta) * r;
    const wz = ISLAND_CENTER.y + Math.sin(theta) * r;
    const elev = evalIslandElevation(wx, wz);
    if (elev < 0.08 || elev > 0.52) continue;

    const wy = evalEarthCurvatureY(wx, wz) + elev;
    const s = 0.55 + hash2(attempt, 71.3) * 1.35;
    dummy.position.set(wx, wy + 0.03 * s, wz);
    dummy.scale.set(s * 1.25, s * 0.58, s);
    dummy.rotation.set(u2 * 0.25, theta, u1 * 0.25);
    dummy.updateMatrix();
    pebbleInst.setMatrixAt(pebblesPlaced, dummy.matrix);

    pebbleColor.setHSL(0.08 + hash2(attempt, 15.2) * 0.05, 0.22, 0.48 + hash2(attempt, 44.1) * 0.22);
    pebbleInst.setColorAt(pebblesPlaced, pebbleColor);
    pebblesPlaced++;
  }

  // Smooth embedded stones & pebbles scattered along the dirt road surface
  for (let attempt = 0; attempt < 1600 && pebblesPlaced < pebbleCount; attempt++) {
    const seg = Math.floor(hash2(attempt * 1.7, 9.1) * (roadDensePts.length - 1));
    const p = roadDensePts[seg];
    const spreadX = (hash2(attempt * 3.1, 2.3) - 0.5) * 1.55;
    const spreadZ = (hash2(attempt * 4.7, 8.9) - 0.5) * 1.55;
    const wx = p.x + spreadX;
    const wz = p.y + spreadZ;
    if (distToPolyline2D(wx, wz, roadSamples) > 0.70) continue;
    if (Math.hypot((wx - TOWN_CENTER.x) / 3.6, (wz - TOWN_CENTER.y) / 3.0) < 1.02) continue;
    if (wx > -4.6 && wz > -24.5 && wz < -2.2) continue;
    const elev = evalIslandElevation(wx, wz);
    if (elev < 0.7) continue;

    const wy = evalEarthCurvatureY(wx, wz) + elev;
    const isSteppingStone = attempt % 5 === 0;
    const s = isSteppingStone ? 0.72 + hash2(attempt, 3.7) * 0.55 : 0.28 + hash2(attempt, 7.1) * 0.42;
    dummy.position.set(wx, wy + 0.025 * s, wz);
    dummy.scale.set(s * 1.35, s * 0.42, s * 1.05);
    dummy.rotation.set(0, hash2(attempt, 19.3) * Math.PI * 2, 0);
    dummy.updateMatrix();
    pebbleInst.setMatrixAt(pebblesPlaced, dummy.matrix);

    pebbleColor.setHSL(0.08 + hash2(attempt, 11.1) * 0.04, isSteppingStone ? 0.10 : 0.24, 0.50 + hash2(attempt, 29.7) * 0.20);
    pebbleInst.setColorAt(pebblesPlaced, pebbleColor);
    pebblesPlaced++;
  }
  pebbleInst.count = pebblesPlaced;
  pebbleInst.instanceMatrix.needsUpdate = true;
  if (pebbleInst.instanceColor) pebbleInst.instanceColor.needsUpdate = true;
  scene.add(pebbleInst);

  // 3. Dense carpet of swaying 7-blade grass tufts with root-to-tip AO (9,000 tufts, 1 draw call)
  await progress('Growing meadows…');
  const grassCount = software ? 450 : 9000;
  const grassGeom = createGrassTuftGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  grassMat.customProgramCacheKey = () => 'coastal-grass-sway-v4';
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = islandUniforms.uTime;
    shader.uniforms.uWindStrength = islandUniforms.uWindStrength;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform float uWindStrength;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float windScale = 0.65 + uWindStrength * 0.40;
      float sway = (sin(uTime * 0.85 + instanceMatrix[3][0] * 0.45 + instanceMatrix[3][2] * 0.35) * 0.030
                 + sin(uTime * 0.42 - instanceMatrix[3][2] * 0.25) * 0.012) * windScale;
      transformed.x += sway * clamp(transformed.y / 0.32, 0.0, 1.0);`
    );
  };
  const grassInst = new THREE.InstancedMesh(grassGeom, grassMat, grassCount);
  const grassColor = new THREE.Color();
  let grassPlaced = 0;

  for (let attempt = 0; attempt < 32000 && grassPlaced < grassCount; attempt++) {
    const u1 = hash2(attempt * 1.91, 83.4);
    const u2 = hash2(attempt * 3.17, 47.9);
    const theta = u1 * Math.PI * 2.0;
    const coastR = getIslandCoastRadius(Math.cos(theta), Math.sin(theta));
    const r = coastR * (0.12 + u2 * 0.74);
    const wx = ISLAND_CENTER.x + Math.cos(theta) * r;
    const wz = ISLAND_CENTER.y + Math.sin(theta) * r;

    const roadD = distToPolyline2D(wx, wz, roadSamples);
    if (roadD < 0.94) continue;
    const plazaDist = Math.hypot((wx - TOWN_CENTER.x) / 3.8, (wz - TOWN_CENTER.y) / 3.2);
    if (plazaDist < 1.0) continue;
    // Exclude Modern City avenue, cross-street, entry driveway, courtyard, buildings, and gate fences
    if (Math.abs(wx - AVE_X) < 2.95 && wz > -24.5 && wz < -2.4) continue;
    if (Math.abs(wz - CROSS_Z) < 2.25 && wx > -4.6 && wx < 17.2) continue;
    if (wx > -4.5 && wx < 0.2 && wz > -17.2 && wz < -9.2) continue;
    if (Math.abs(wx - ENTRY_X) < 2.2 && wz > -11.8 && wz < -3.0) continue;
    if (wx > 0.2 && wx < 10.6 && wz > -19.8 && wz < -11.4) continue;
    if (wx > 0.6 && wx < 10.0 && wz > -9.2 && wz < -7.7) continue;
    if (wx > 1.8 && wx < 14.5 && wz > -24.5 && wz < -19.5) continue;
    if (wx > 12.1 && wx < 13.8 && wz > -20.5 && wz < -2.6) continue;

    const elev = evalIslandElevation(wx, wz);
    if (elev < 0.65 || elev > 4.2) continue;

    const hx = evalIslandElevation(wx + 0.3, wz) - elev;
    const hz = evalIslandElevation(wx, wz + 0.3) - elev;
    if (Math.hypot(hx, hz) > 0.38) continue;

    const wy = evalEarthCurvatureY(wx, wz) + elev;
    const nearVerge = roadD < 2.2 ? 1.06 : 1.0;
    const s = (0.42 + hash2(attempt, 91.2) * 0.34) * nearVerge;
    dummy.position.set(wx, wy - 0.02, wz);
    dummy.scale.set(s, s * 0.72, s);
    dummy.rotation.set((u2 - 0.5) * 0.18, u1 * Math.PI * 2, (u1 - 0.5) * 0.18);
    dummy.updateMatrix();
    grassInst.setMatrixAt(grassPlaced, dummy.matrix);

    grassColor.setHSL(0.25 + (hash2(attempt, 21.8) - 0.5) * 0.04, 0.25, 0.85 + hash2(attempt, 63.4) * 0.22);
    grassInst.setColorAt(grassPlaced, grassColor);
    grassPlaced++;
  }
  grassInst.count = grassPlaced;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  scene.add(grassInst);

  // 4. Colorful Wildflowers dotting the road verges & sunny meadows (blue, yellow, coral-red)
  const flowerCount = 340;
  const flowerGeom = createWildflowerGeometry();
  const flowerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.62,
    metalness: 0.0,
  });
  const flowerInst = new THREE.InstancedMesh(flowerGeom, flowerMat, flowerCount);
  const flowerPalette = [
    new THREE.Color('#56b8ff'),
    new THREE.Color('#ffe14d'),
    new THREE.Color('#ff6e54'),
  ];
  let flowersPlaced = 0;

  for (let attempt = 0; attempt < 4500 && flowersPlaced < flowerCount; attempt++) {
    const seg = Math.floor(hash2(attempt * 2.1, 14.3) * (roadDensePts.length - 1));
    const p = roadDensePts[seg];
    const side = attempt % 2 === 0 ? 1 : -1;
    const radial = 1.02 + hash2(attempt * 3.7, 5.2) * 2.6;
    const ang = hash2(attempt * 5.9, 17.1) * Math.PI * 2;
    const wx = p.x + Math.cos(ang) * radial * side;
    const wz = p.y + Math.sin(ang) * radial;

    if (distToPolyline2D(wx, wz, roadSamples) < 0.96) continue;
    if (Math.hypot((wx - TOWN_CENTER.x) / 3.9, (wz - TOWN_CENTER.y) / 3.3) < 1.04) continue;
    const elev = evalIslandElevation(wx, wz);
    if (elev < 0.70 || elev > 3.5) continue;

    const wy = evalEarthCurvatureY(wx, wz) + elev;
    const s = 0.75 + hash2(attempt, 41.9) * 0.75;
    dummy.position.set(wx, wy + 0.02, wz);
    dummy.scale.set(s, s, s);
    dummy.rotation.set(0, ang, 0);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(flowersPlaced, dummy.matrix);
    flowerInst.setColorAt(flowersPlaced, flowerPalette[flowersPlaced % flowerPalette.length]);
    flowersPlaced++;
  }
  flowerInst.count = flowersPlaced;
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  scene.add(flowerInst);

  // 5. Lush leafy rosette shrubs under trees & flanking the road fences
  const shrubCount = 210;
  const shrubGeom = createLeafyShrubGeometry();
  const shrubMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  const shrubInst = new THREE.InstancedMesh(shrubGeom, shrubMat, shrubCount);
  shrubInst.castShadow = true;
  shrubInst.receiveShadow = true;
  const shrubCol = new THREE.Color();
  let shrubsPlaced = 0;

  for (let attempt = 0; attempt < 3600 && shrubsPlaced < shrubCount; attempt++) {
    const u1 = hash2(attempt * 1.43, 27.1);
    const u2 = hash2(attempt * 2.89, 63.8);
    const theta = u1 * Math.PI * 2.0;
    const coastR = getIslandCoastRadius(Math.cos(theta), Math.sin(theta));
    const r = coastR * (0.20 + u2 * 0.65);
    const wx = ISLAND_CENTER.x + Math.cos(theta) * r;
    const wz = ISLAND_CENTER.y + Math.sin(theta) * r;

    if (distToPolyline2D(wx, wz, roadSamples) < 1.15) continue;
    const plazaDist = Math.hypot((wx - TOWN_CENTER.x) / 4.2, (wz - TOWN_CENTER.y) / 3.5);
    if (plazaDist < 1.0) continue;
    if (Math.abs(wx - AVE_X) < 3.0 && wz > -24.5 && wz < -2.4) continue;
    if (Math.abs(wz - CROSS_Z) < 2.35 && wx > -4.6 && wx < 17.2) continue;
    if (wx > -4.6 && wx < 0.2 && wz > -17.2 && wz < -9.2) continue;
    if (Math.abs(wx - ENTRY_X) < 2.4 && wz > -11.8 && wz < -3.0) continue;
    if (wx > 0.1 && wx < 10.8 && wz > -20.0 && wz < -11.3) continue;
    if (wx > 0.5 && wx < 10.1 && wz > -9.3 && wz < -7.5) continue;
    if (wx > 1.6 && wx < 14.6 && wz > -24.5 && wz < -19.5) continue;
    if (wx > 12.0 && wx < 13.9 && wz > -20.6 && wz < -2.6) continue;

    const elev = evalIslandElevation(wx, wz);
    if (elev < 0.78 || elev > 3.6) continue;

    const wy = evalEarthCurvatureY(wx, wz) + elev;
    const s = 0.80 + hash2(attempt, 12.7) * 0.90;
    dummy.position.set(wx, wy - 0.04, wz);
    dummy.scale.set(s, s * 0.9, s);
    dummy.rotation.set(0, u1 * Math.PI * 2, 0);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(shrubsPlaced, dummy.matrix);

    shrubCol.setHSL(0.27 + (hash2(attempt, 8.1) - 0.5) * 0.04, 0.20, 0.84 + hash2(attempt, 3.4) * 0.20);
    shrubInst.setColorAt(shrubsPlaced, shrubCol);
    shrubsPlaced++;
  }
  shrubInst.count = shrubsPlaced;
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  scene.add(shrubInst);

  // 6. Sculpted Gnarled Oak & White-Bark Birch Trees with 3D leaf-cluster crowns & wind sway
  await progress('Planting trees…');
  const oakCount = 110;
  const birchCount = 38;
  const canopyGeom = createOakCanopyGeometry();
  const birchCanopyGeom = createBirchCanopyGeometry();

  const applyFoliageShader = (mat, key) => {
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = islandUniforms.uTime;
      shader.uniforms.uWindStrength = islandUniforms.uWindStrength;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        varying vec3 vLeafLocalPos;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLeafLocalPos = position;
        float leafPhase = instanceMatrix[3][0] * 0.7 + instanceMatrix[3][2] * 0.5;
        float windAmp = 0.65 + uWindStrength * 0.35;
        float heightMask = smoothstep(0.35, 1.15, position.y);
        float sway = sin(uTime * (1.25 + uWindStrength * 0.35) + leafPhase + position.y * 1.8) * 0.024 * windAmp * heightMask;
        float flutter = sin(uTime * (2.6 + uWindStrength * 0.8) + leafPhase + position.x * 11.0 + position.z * 9.0) * 0.008 * windAmp * heightMask;
        transformed.x += sway + flutter;
        transformed.z += sway * 0.6 + flutter * 0.5;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLeafLocalPos;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Subtle sunlit leaf variation so each 3D leaf catches warm golden-green light
        float leafMicro = sin(vLeafLocalPos.x * 28.0 + vLeafLocalPos.z * 24.0) * 0.5 + 0.5;
        diffuseColor.rgb *= mix(0.92, 1.10, leafMicro);`
      );
    };
  };

  const canopyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.76,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  applyFoliageShader(canopyMat, 'oak-foliage-v2');

  const birchCanopyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  applyFoliageShader(birchCanopyMat, 'birch-foliage-v2');

  const trunkGeom = createGnarledOakTrunkGeometry();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6b472b'),
    roughness: 0.92,
    metalness: 0.0,
  });
  trunkMat.customProgramCacheKey = () => 'oak-bark-v2';
  trunkMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vBarkPos;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vBarkPos = position;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vBarkPos;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float ang = atan(vBarkPos.z, vBarkPos.x);
      float barkFurrow = sin(ang * 12.0 + vBarkPos.y * 5.0) * 0.65 + sin(ang * 23.0 - vBarkPos.y * 14.0) * 0.35;
      diffuseColor.rgb *= mix(0.68, 1.18, smoothstep(-0.65, 0.75, barkFurrow));
      // Subtle mossy green accents near flared root buttresses
      float rootMoss = smoothstep(0.18, 0.01, vBarkPos.y) * smoothstep(-0.2, 0.55, sin(ang * 5.0 + vBarkPos.x * 12.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.42, 0.14), rootMoss * 0.65);`
    );
  };

  const birchTrunkGeom = createBirchTrunkGeometry();
  const birchTrunkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e8e2d4'),
    roughness: 0.84,
    metalness: 0.0,
  });
  birchTrunkMat.customProgramCacheKey = () => 'birch-bark-v1';
  birchTrunkMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vBirchPos;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vBirchPos = position;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vBirchPos;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // Characteristic dark horizontal birch-bark striations
      float band = sin(vBirchPos.y * 28.0 + sin(vBirchPos.x * 18.0) * 1.4);
      float darkStripe = smoothstep(0.58, 0.85, band);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.12, 0.10), darkStripe * 0.82);`
    );
  };

  const canopyInst = new THREE.InstancedMesh(canopyGeom, canopyMat, oakCount);
  const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, oakCount);
  const birchCanopyInst = new THREE.InstancedMesh(birchCanopyGeom, birchCanopyMat, birchCount);
  const birchTrunkInst = new THREE.InstancedMesh(birchTrunkGeom, birchTrunkMat, birchCount);
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = false;
  trunkInst.castShadow = true;
  birchCanopyInst.castShadow = true;
  birchCanopyInst.receiveShadow = false;
  birchTrunkInst.castShadow = true;

  const treeColor = new THREE.Color();
  let oaksPlaced = 0;
  let birchesPlaced = 0;

  for (let attempt = 0; attempt < 3400 && (oaksPlaced < oakCount || birchesPlaced < birchCount); attempt++) {
    const u1 = hash2(attempt * 1.13, 7.7);
    const u2 = hash2(attempt * 2.41, 19.3);
    const isOnIslet = attempt % 8 === 0;

    let wx;
    let wz;
    if (isOnIslet) {
      const target = attempt % 16 === 0 ? ISLET_2 : ISLET_1;
      const angle = u1 * Math.PI * 2.0;
      const rad = Math.sqrt(u2) * target.r * 0.72;
      wx = target.x + Math.cos(angle) * rad;
      wz = target.z + Math.sin(angle) * rad;
    } else {
      const angle = u1 * Math.PI * 2.0;
      const rad = Math.sqrt(u2) * ISLAND_BASE_RADIUS * 0.88;
      wx = ISLAND_CENTER.x + Math.cos(angle) * rad;
      wz = ISLAND_CENTER.y + Math.sin(angle) * rad;
    }

    const elev = evalIslandElevation(wx, wz);
    if (elev < 0.88 || elev > 4.2) continue;
    if (distToPolyline2D(wx, wz, roadSamples) < 1.85) continue;
    const townDist = Math.hypot((wx - TOWN_CENTER.x) / TOWN_RAD_X, (wz - TOWN_CENTER.y) / TOWN_RAD_Z);
    if (townDist < 0.94) continue;
    if (Math.abs(wx - AVE_X) < 3.0 && wz > -24.8 && wz < -2.2) continue;
    if (Math.abs(wz - CROSS_Z) < 2.5 && wx > -4.8 && wx < 17.4) continue;
    if (wx > -4.8 && wx < 0.2 && wz > -17.5 && wz < -9.0) continue;
    if (Math.abs(wx - ENTRY_X) < 2.6 && wz > -12.0 && wz < -2.2) continue;
    if (wx > -0.2 && wx < 10.6 && wz > -25.0 && wz < -11.2) continue;
    if (wx > 0.5 && wx < 10.2 && wz > -9.6 && wz < -7.4) continue;
    if (wx > 11.8 && wx < 14.2 && wz > -20.8 && wz < -2.7) continue;

    const hx = evalIslandElevation(wx + 0.4, wz) - elev;
    const hz = evalIslandElevation(wx, wz + 0.4) - elev;
    if (Math.hypot(hx, hz) > 0.36) continue;

    const wy = evalEarthCurvatureY(wx, wz) + elev;
    const scale = 0.90 + hash2(attempt, 33.1) * 0.78;
    const isBirch = attempt % 4 === 0 && birchesPlaced < birchCount;

    dummy.position.set(wx, wy - 0.05, wz);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.set(0, u1 * Math.PI * 2, 0);
    dummy.updateMatrix();

    treeColor.setHSL(0.25 + (hash2(attempt, 51.7) - 0.5) * 0.04, 0.25, 0.85 + hash2(attempt, 9.2) * 0.20);
    if (isBirch) {
      birchTrunkInst.setMatrixAt(birchesPlaced, dummy.matrix);
      birchCanopyInst.setMatrixAt(birchesPlaced, dummy.matrix);
      birchCanopyInst.setColorAt(birchesPlaced, treeColor);
      birchesPlaced++;
    } else if (oaksPlaced < oakCount) {
      trunkInst.setMatrixAt(oaksPlaced, dummy.matrix);
      canopyInst.setMatrixAt(oaksPlaced, dummy.matrix);
      canopyInst.setColorAt(oaksPlaced, treeColor);
      oaksPlaced++;
    }
  }
  canopyInst.count = oaksPlaced;
  trunkInst.count = oaksPlaced;
  canopyInst.instanceMatrix.needsUpdate = true;
  trunkInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  scene.add(trunkInst);
  scene.add(canopyInst);

  birchCanopyInst.count = birchesPlaced;
  birchTrunkInst.count = birchesPlaced;
  birchCanopyInst.instanceMatrix.needsUpdate = true;
  birchTrunkInst.instanceMatrix.needsUpdate = true;
  if (birchCanopyInst.instanceColor) birchCanopyInst.instanceColor.needsUpdate = true;
  scene.add(birchTrunkInst);
  scene.add(birchCanopyInst);

  // 7. Planed Coastal Town, Winding Roadside Wooden Fences, River Bridge & Warm Lanterns
  const cottageSpecs = [
    [-14.6, -7.8, 1.15, '#cc5239', 1.05],
    [-14.4, -10.3, 0.85, '#d68c3a', 0.95],
    [-9.2, -10.8, -0.45, '#486b99', 1.0],
    [-8.6, -7.6, -1.25, '#cc5239', 0.92],
    [-13.5, -5.8, 2.25, '#d68c3a', 0.95],
    [-9.8, -5.6, -2.35, '#cc5239', 1.0],
    [-3.5, -24.5, -0.4, '#486b99', 1.0],
  ];
  const cottageItems = [];
  await progress('Building the village…');
  const townPropGroup = new THREE.Group();
  const lanternLights = [];
  const lanternMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffe8a3'),
    emissive: new THREE.Color('#ffaa33'),
    emissiveIntensity: 0.2,
    roughness: 0.3,
  });
  const lanternGeom = new THREE.SphereGeometry(0.08, 10, 8);
  const fencePostGeom = new THREE.BoxGeometry(0.075, 0.34, 0.075);
  const fenceRailGeom = new THREE.BoxGeometry(0.04, 0.045, 1.0);
  const fenceMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#96633a'),
    roughness: 0.86,
  });
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.86 });
  const awningRedMat = new THREE.MeshStandardMaterial({ color: '#d44d3b', roughness: 0.78 });
  const awningTealMat = new THREE.MeshStandardMaterial({ color: '#2ea8a8', roughness: 0.78 });
  const fountainWaterMat = new THREE.MeshStandardMaterial({ color: '#4dc9e0', roughness: 0.15 });
  const fenceGroup = new THREE.Group();

  // Town Hall Clocktower
  const thX = TOWN_CENTER.x;
  const thZ = TOWN_CENTER.y - 3.0;
  const thY = evalEarthCurvatureY(thX, thZ) + evalIslandElevation(thX, thZ);
  const townHall = createTownClockTower(thX, thY, thZ);
  scene.add(townHall.group);
  cottageItems.push(townHall);

  // Central Town Plaza Stone Well / Fountain (interactive)
  const wellY = evalEarthCurvatureY(TOWN_CENTER.x, TOWN_CENTER.y) + evalIslandElevation(TOWN_CENTER.x, TOWN_CENTER.y);
  const wellInfo = { type: 'well', x: TOWN_CENTER.x, y: wellY, z: TOWN_CENTER.y };
  const wellBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.28, 14), stoneMat);
  wellBase.position.set(TOWN_CENTER.x, wellY + 0.12, TOWN_CENTER.y);
  wellBase.receiveShadow = true;
  wellBase.castShadow = true;
  wellBase.userData.villageInteract = wellInfo;
  townPropGroup.add(wellBase);

  const wellWater = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, 0.04, 14), fountainWaterMat);
  wellWater.position.set(TOWN_CENTER.x, wellY + 0.25, TOWN_CENTER.y);
  wellWater.userData.villageInteract = wellInfo;
  townPropGroup.add(wellWater);

  const wellCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.42, 10), stoneMat);
  wellCenter.position.set(TOWN_CENTER.x, wellY + 0.34, TOWN_CENTER.y);
  wellCenter.userData.villageInteract = wellInfo;
  townPropGroup.add(wellCenter);

  // Market stalls near the plaza
  const stallSpecs = [
    [TOWN_CENTER.x - 1.5, TOWN_CENTER.y - 1.2, 0.3, awningRedMat],
    [TOWN_CENTER.x + 1.55, TOWN_CENTER.y - 1.1, -0.35, awningTealMat],
  ];
  for (const [sx, sz, srot, smat] of stallSpecs) {
    const sy = evalEarthCurvatureY(sx, sz) + evalIslandElevation(sx, sz);
    const stall = new THREE.Group();
    stall.position.set(sx, sy, sz);
    stall.rotation.y = srot;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.24, 0.42), fenceMat);
    counter.position.y = 0.12;
    counter.castShadow = true;
    stall.add(counter);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.54), smat);
    roof.position.y = 0.54;
    roof.rotation.x = 0.14;
    roof.castShadow = true;
    stall.add(roof);
    for (const px of [-0.34, 0.34]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.54, 0.05), fenceMat);
      p.position.set(px, 0.27, -0.18);
      stall.add(p);
    }
    townPropGroup.add(stall);
  }

  // Wooden footbridge crossing the winding river east of town (interactive)
  const bridgeY = evalEarthCurvatureY(bridgeX, bridgeZ) + Math.max(evalIslandElevation(bridgeX, bridgeZ), 0.35);
  const bridgeInfo = { type: 'bridge', x: bridgeX, y: bridgeY + 0.28, z: bridgeZ };
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.88), fenceMat);
  bridgeDeck.position.set(bridgeX, bridgeY + 0.28, bridgeZ);
  bridgeDeck.castShadow = true;
  bridgeDeck.receiveShadow = true;
  bridgeDeck.userData.villageInteract = bridgeInfo;
  townPropGroup.add(bridgeDeck);
  for (const bzOff of [-0.38, 0.38]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.05), fenceMat);
    rail.position.set(bridgeX, bridgeY + 0.54, bridgeZ + bzOff);
    rail.userData.villageInteract = bridgeInfo;
    townPropGroup.add(rail);
    for (const bxOff of [-1.05, -0.35, 0.35, 1.05]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.055), fenceMat);
      post.position.set(bridgeX + bxOff, bridgeY + 0.42, bridgeZ + bzOff);
      post.userData.villageInteract = bridgeInfo;
      townPropGroup.add(post);
    }
  }

  scene.add(townPropGroup);

  const smokeGeom = new THREE.IcosahedronGeometry(0.09, 1);
  const smokeMat = new THREE.MeshStandardMaterial({
    color: '#e8eef5',
    transparent: true,
    opacity: 0.48,
    roughness: 0.95,
  });
  const smokeSystems = [];
  let villageLanternBoost = 0;

  for (const [cx, cz, rot, roofHex, cScale] of cottageSpecs) {
    const elev = evalIslandElevation(cx, cz);
    if (elev > 0.7) {
      const cy = evalEarthCurvatureY(cx, cz) + elev;
      const item = createCoastalCottage(cx, cy, cz, rot, roofHex, cScale);
      scene.add(item.group);
      cottageItems.push(item);

      // Lightweight 3-puff chimney smoke system per cottage (toggleable via double-click)
      const puffs = [];
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(smokeGeom, smokeMat);
        puff.position.set(cx + 0.22 * cScale, cy + 0.92 * cScale, cz - 0.16 * cScale);
        scene.add(puff);
        puffs.push({ mesh: puff, phase: p / 3 });
      }
      const smokeEntry = {
        active: true,
        baseX: cx + 0.22 * cScale,
        baseY: cy + 0.92 * cScale,
        baseZ: cz - 0.16 * cScale,
        puffs,
      };
      smokeSystems.push(smokeEntry);

      const cottageInfo = { type: 'cottage', x: cx, y: cy, z: cz, item, smokeEntry };
      item.group.traverse((obj) => {
        if (obj.isMesh) obj.userData.villageInteract = cottageInfo;
      });

      const lx = cx + Math.cos(rot) * 0.85;
      const lz = cz - Math.sin(rot) * 0.85;
      const ly = evalEarthCurvatureY(lx, lz) + evalIslandElevation(lx, lz);
      const post = new THREE.Mesh(fencePostGeom, fenceMat);
      post.position.set(lx, ly + 0.24, lz);
      post.scale.set(1.1, 1.5, 1.1);
      fenceGroup.add(post);

      const bulb = new THREE.Mesh(lanternGeom, lanternMat);
      bulb.position.set(lx, ly + 0.50, lz);
      fenceGroup.add(bulb);

      if (cottageItems.length % 2 === 1) {
        const pLight = new THREE.PointLight('#ffb84d', 0, 10.5, 1.5);
        pLight.position.set(lx, ly + 0.62, lz);
        scene.add(pLight);
        lanternLights.push(pLight);
      }
    }
  }

  // Continuous post-and-rail wooden fences hugging both sides of the winding road (matching reference!)
  const fencePts = roadCurve.getSpacedPoints(26).map((p) => new THREE.Vector2(p.x, p.z));
  for (const side of [-1, 1]) {
    let prevPost = null;
    for (let i = 0; i < fencePts.length; i++) {
      const p = fencePts[i];
      const pRef = i < fencePts.length - 1 ? fencePts[i + 1] : fencePts[i - 1];
      const tx = i < fencePts.length - 1 ? pRef.x - p.x : p.x - pRef.x;
      const tz = i < fencePts.length - 1 ? pRef.y - p.y : p.y - pRef.y;
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;

      const fx = p.x + nx * side * 1.18;
      const fz = p.y + nz * side * 1.18;
      // Leave town plaza & Modern City district unobstructed
      if (Math.hypot((fx - TOWN_CENTER.x) / 3.6, (fz - TOWN_CENTER.y) / 3.0) < 1.0) {
        prevPost = null;
        continue;
      }
      if (fx > -4.6 && fz > -24.5 && fz < -2.2) {
        prevPost = null;
        continue;
      }
      const fe = evalIslandElevation(fx, fz);
      if (fe < 0.75) {
        prevPost = null;
        continue;
      }
      const fy = evalEarthCurvatureY(fx, fz) + fe;
      const isStonePillar = i % 3 === 0;
      const fp = new THREE.Mesh(fencePostGeom, isStonePillar ? stoneMat : fenceMat);
      fp.position.set(fx, fy + (isStonePillar ? 0.18 : 0.16), fz);
      if (isStonePillar) fp.scale.set(1.85, 1.15, 1.85);
      fenceGroup.add(fp);

      const curPos = new THREE.Vector3(fx, fy, fz);
      if (prevPost) {
        const segLen = curPos.distanceTo(prevPost);
        if (segLen > 0.1 && segLen < 2.2) {
          const mid = new THREE.Vector3().addVectors(prevPost, curPos).multiplyScalar(0.5);
          for (const hOff of [0.13, 0.25]) {
            const rail = new THREE.Mesh(fenceRailGeom, fenceMat);
            rail.position.set(mid.x, mid.y + hOff, mid.z);
            rail.scale.set(1, 1, segLen);
            rail.lookAt(curPos.x, curPos.y + hOff, curPos.z);
            fenceGroup.add(rail);
          }
        }
      }
      prevPost = curPos;
    }
  }
  scene.add(fenceGroup);

  // 8. Sculpted Hollow Moored Wooden Skiff with Archimedes Buoyancy & Catenary Mooring Rope
  const boatX = -13.0;
  const boatZ = 15.5;
  const boatGroup = new THREE.Group();
  boatGroup.position.set(boatX, SEA_LEVEL, boatZ);
  boatGroup.rotation.order = 'YXZ';
  boatGroup.rotation.y = 0.45;

  const hullOuterShape = new THREE.Shape();
  hullOuterShape.moveTo(0, -0.92);
  hullOuterShape.bezierCurveTo(0.28, -0.58, 0.38, -0.10, 0.35, 0.34);
  hullOuterShape.lineTo(0.26, 0.72);
  hullOuterShape.lineTo(-0.26, 0.72);
  hullOuterShape.lineTo(-0.35, 0.34);
  hullOuterShape.bezierCurveTo(-0.38, -0.10, -0.28, -0.58, 0, -0.92);

  const hullFloorGeom = new THREE.ExtrudeGeometry(hullOuterShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 14,
  });
  hullFloorGeom.rotateX(-Math.PI * 0.5);
  const hullFloorMesh = new THREE.Mesh(hullFloorGeom, fenceMat);
  hullFloorMesh.position.y = -0.02;
  hullFloorMesh.castShadow = true;
  hullFloorMesh.receiveShadow = true;
  boatGroup.add(hullFloorMesh);

  const hullWallShape = hullOuterShape.clone();
  const cockpitHole = new THREE.Path();
  cockpitHole.moveTo(0, -0.74);
  cockpitHole.bezierCurveTo(0.20, -0.46, 0.29, -0.06, 0.27, 0.32);
  cockpitHole.lineTo(0.19, 0.64);
  cockpitHole.lineTo(-0.19, 0.64);
  cockpitHole.lineTo(-0.27, 0.32);
  cockpitHole.bezierCurveTo(-0.29, -0.06, -0.20, -0.46, 0, -0.74);
  hullWallShape.holes.push(cockpitHole);

  const hullWallGeom = new THREE.ExtrudeGeometry(hullWallShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 14,
  });
  hullWallGeom.rotateX(-Math.PI * 0.5);
  const hullWallMesh = new THREE.Mesh(hullWallGeom, fenceMat);
  hullWallMesh.position.y = 0.03;
  hullWallMesh.castShadow = true;
  hullWallMesh.receiveShadow = true;
  boatGroup.add(hullWallMesh);

  for (const [tz, tw] of [
    [-0.32, 0.46],
    [0.16, 0.54],
  ]) {
    const thwart = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.035, 0.13), stoneMat);
    thwart.position.set(0, 0.19, tz);
    thwart.castShadow = true;
    boatGroup.add(thwart);
  }
  const boatMast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.58, 6), fenceMat);
  boatMast.position.set(0, 0.38, 0.42);
  const boatLantern = new THREE.Mesh(lanternGeom, lanternMat);
  boatLantern.position.set(0, 0.68, 0.42);
  boatGroup.add(boatMast, boatLantern);
  scene.add(boatGroup);

  const postX = -11.4;
  const postZ = 12.2;
  const postY = evalEarthCurvatureY(postX, postZ) + evalIslandElevation(postX, postZ);
  const mooringPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.65, 8), fenceMat);
  mooringPost.position.set(postX, postY + 0.25, postZ);
  mooringPost.castShadow = true;
  scene.add(mooringPost);

  // Catenary mooring rope connecting boat bow cleat to mooring post (zero-GC in-place buffer)
  const ropeSegs = 16;
  const ropePositions = new Float32Array(ropeSegs * 3);
  const ropeGeom = new THREE.BufferGeometry();
  ropeGeom.setAttribute('position', new THREE.BufferAttribute(ropePositions, 3));
  const ropeMat = new THREE.LineBasicMaterial({ color: '#c8a878' });
  const mooringRope = new THREE.Line(ropeGeom, ropeMat);
  scene.add(mooringRope);
  const _ropeBowWorld = new THREE.Vector3();
  const _ropePostWorld = new THREE.Vector3(postX, postY + 0.46, postZ);

  // 9. Modern City District (Skyscrapers, Hero Civic Building, Parking Area, Lamps & Traffic)
  await progress('Opening downtown…');
  const modernCity = createModernCityDistrict(scene, evalIslandElevation, evalEarthCurvatureY);
  for (const instances of [trunkInst, birchTrunkInst, boulderInst]) {
    for (let i = 0; i < instances.count; i++) {
      instances.getMatrixAt(i, dummy.matrix);
      dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
      const radius = instances === boulderInst ? Math.max(dummy.scale.x, dummy.scale.z) * 0.8 : 0.15;
      modernCity.trafficSystem.addObstacle(dummy.position.x, dummy.position.z, radius);
    }
  }

  const toggleVillageDetails = (info) => {
    if (!info) return;
    if (info.type === 'cottage' && info.smokeEntry) {
      info.smokeEntry.active = !info.smokeEntry.active;
      for (const p of info.smokeEntry.puffs) {
        p.mesh.visible = info.smokeEntry.active;
      }
    } else if (info.type === 'well') {
      villageLanternBoost = villageLanternBoost > 0.5 ? 0 : 1.4;
    }
  };

  const update = (elapsed, nightMix = 0, dt = 0.016, windStrength = 1.0, camPos = null) => {
    islandUniforms.uTime.value = elapsed;
    islandUniforms.uNightMix.value = nightMix;
    islandUniforms.uWindStrength.value = windStrength;
    lanternMat.emissiveIntensity = 0.15 + nightMix * 3.2 + villageLanternBoost;
    for (const item of cottageItems) {
      item.winMat.emissiveIntensity = 0.35 + nightMix * 2.85 + villageLanternBoost * 0.6;
    }
    for (const pLight of lanternLights) {
      pLight.intensity = nightMix * 2.6 + villageLanternBoost * 0.85;
    }

    // Distance-based animation culling for village chimney smoke & offshore boat buoyancy
    const nearTown = !camPos || ((camPos.x - TOWN_CENTER.x) ** 2 + (camPos.z - TOWN_CENTER.y) ** 2) < 34 * 34;
    if (nearTown) {
      const windSmoke = 0.7 + windStrength * 0.45;
      for (let s = 0; s < smokeSystems.length; s++) {
        const sys = smokeSystems[s];
        if (!sys.active) continue;
        for (let i = 0; i < sys.puffs.length; i++) {
          const p = sys.puffs[i];
          const t = (elapsed * 0.24 + p.phase + s * 0.17) % 1;
          p.mesh.position.set(
            sys.baseX + Math.sin(elapsed * 0.8 + t * 4.0) * 0.12 * windSmoke + t * 0.18 * windSmoke,
            sys.baseY + t * 0.85,
            sys.baseZ + Math.cos(elapsed * 0.6 + t * 3.0) * 0.08
          );
          const fadeEnv = Math.sin(t * Math.PI);
          p.mesh.scale.setScalar((0.45 + t * 0.85) * fadeEnv);
        }
      }
    }

    const nearBoat = !camPos || ((camPos.x - boatX) ** 2 + (camPos.z - boatZ) ** 2) < 46 * 46;
    if (nearBoat) {
      // Archimedes buoyancy heave, pitch & roll sampled from oceanSurface.js wave equations
      const yBow = evalOceanWaveHeight(boatX, boatZ + 0.45, elapsed, windStrength);
      const yStern = evalOceanWaveHeight(boatX, boatZ - 0.45, elapsed, windStrength);
      const yPort = evalOceanWaveHeight(boatX - 0.24, boatZ, elapsed, windStrength);
      const yStbd = evalOceanWaveHeight(boatX + 0.24, boatZ, elapsed, windStrength);
      boatGroup.position.y = (yBow + yStern + yPort + yStbd) * 0.25 - 0.04;
      boatGroup.rotation.x = Math.atan2(yStern - yBow, 0.90);
      boatGroup.rotation.z = Math.atan2(yPort - yStbd, 0.48);
      boatGroup.updateMatrixWorld();

      // Update catenary mooring rope between bow cleat and shoreline mooring post
      _ropeBowWorld.set(0, 0.25, 0.88).applyMatrix4(boatGroup.matrixWorld);
      for (let i = 0; i < ropeSegs; i++) {
        const t = i / (ropeSegs - 1);
        const sag = -0.22 * Math.sin(t * Math.PI);
        ropePositions[i * 3] = _ropeBowWorld.x + (_ropePostWorld.x - _ropeBowWorld.x) * t;
        ropePositions[i * 3 + 1] = _ropeBowWorld.y + (_ropePostWorld.y - _ropeBowWorld.y) * t + sag;
        ropePositions[i * 3 + 2] = _ropeBowWorld.z + (_ropePostWorld.z - _ropeBowWorld.z) * t;
      }
      ropeGeom.attributes.position.needsUpdate = true;
    }

    modernCity.update(elapsed, nightMix, dt, windStrength, camPos);
  };

  const dispose = () => {
    modernCity.dispose();
    geom.dispose();
    terrainMat.dispose();
    boulderGeom.dispose();
    boulderMat.dispose();
    pebbleGeom.dispose();
    pebbleMat.dispose();
    grassGeom.dispose();
    grassMat.dispose();
    flowerGeom.dispose();
    flowerMat.dispose();
    shrubGeom.dispose();
    shrubMat.dispose();
    canopyGeom.dispose();
    canopyMat.dispose();
    trunkGeom.dispose();
    trunkMat.dispose();
    birchCanopyGeom.dispose();
    birchCanopyMat.dispose();
    birchTrunkGeom.dispose();
    birchTrunkMat.dispose();
    lanternGeom.dispose();
    lanternMat.dispose();
    fencePostGeom.dispose();
    fenceRailGeom.dispose();
    fenceMat.dispose();
    stoneMat.dispose();
    awningRedMat.dispose();
    awningTealMat.dispose();
    fountainWaterMat.dispose();
    smokeGeom.dispose();
    smokeMat.dispose();
    boatGroup.traverse((child) => {
      if (child.isMesh && child.geometry) child.geometry.dispose();
    });
    mooringPost.geometry.dispose();
    ropeGeom.dispose();
    ropeMat.dispose();
    townPropGroup.traverse((child) => {
      if (child.isMesh && child.geometry) child.geometry.dispose();
    });
    for (const item of cottageItems) {
      if (item.materials.length > 0) {
        item.group.traverse((child) => {
          if (child.isMesh && child.geometry) child.geometry.dispose();
        });
        item.materials.forEach((m) => m.dispose());
      }
    }
    if (_cottageResources.wallMat) {
      _cottageResources.wallMat.dispose();
      _cottageResources.woodMat.dispose();
      _cottageResources.winMat.dispose();
      _cottageResources.roofMats.forEach((m) => m.dispose());
      _cottageResources.roofMats.clear();
      _cottageResources.bodyGeom.dispose();
      _cottageResources.roofGeom.dispose();
      _cottageResources.chimneyGeom.dispose();
      _cottageResources.doorGeom.dispose();
      _cottageResources.winGeom.dispose();
      _cottageResources.wallMat = null;
    }
  };

  const villageTargets = [townPropGroup, ...cottageItems.map((c) => c.group)];
  return {
    setDetail({ grass, flowers, shrubs }) {
      if (software) {
        grassInst.count=Math.min(360,grassPlaced);
        flowerInst.count=44;
        shrubInst.count=12;
        pebbleInst.count=40;
        return;
      }
      grassInst.count = Math.round(grassPlaced * grass);
      flowerInst.count = Math.round(flowersPlaced * flowers);
      shrubInst.count = Math.round(shrubsPlaced * shrubs);
    },
    terrainMesh,
    cityGroup: modernCity.group,
    trafficSystem: modernCity.trafficSystem,
    villageTargets,
    toggleVillageDetails,
    update,
    dispose,
  };
}
