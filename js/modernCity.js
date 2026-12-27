import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { southGround, southRegion } from './south.js';
import { TrafficSystem } from './trafficSystem.js';

export const CITY_CENTER = new THREE.Vector2(7.4, -13.0);
export const CITY_RAD_X = 11.8;
export const CITY_RAD_Z = 11.2;
export const CITY_HEIGHT = 3.85;
export const AVE_X = 10.6;
export const CROSS_Z = -10.3;
export const HERO_X = 4.65;
export const HERO_Z = -17.3;
export const ENTRY_X = 4.65;

export const SIDEWALKS = [
  [8.32, -5.8, 1.05, 6.4],
  [12.90, -15.8, 1.15, 8.0],
  [14.65, -12.18, 3.60, 1.05],
  [12.90, -5.8, 1.15, 6.4],
  [14.65, -8.62, 3.60, 1.05],
];

export const HERO_BOUNDS = {
  lobbyFloor: { minX: 1.15, maxX: 8.15, minZ: -18.75, maxZ: -15.25 },
  lobbyWalk: { minX: 1.55, maxX: 7.75, minZ: -18.42, frontZ: -15.88 },
  rooftop: { minX: HERO_X - 3.25, maxX: HERO_X + 3.25, minZ: HERO_Z - 1.35, maxZ: HERO_Z + 1.25 },
  courtyard: { minX: 0.25, maxX: 9.05, minZ: -15.80, maxZ: -11.40 },
  leftPlanter: { minX: HERO_X - 3.72, maxX: HERO_X - 1.85, minZ: -15.75, maxZ: -14.28 },
  rightPlanter: { minX: HERO_X + 1.45, maxX: HERO_X + 3.60, minZ: -15.75, maxZ: -14.28 },
};

/**
 * Procedural stone-paving / cobblestone shader for courtyard, terrace & masonry planter walls.
 */
function createStonePavingMaterial(baseHex = '#9a8e7a', scale = 4.2, relief = 0.25, nightUniform = null) {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHex),
    roughness: 0.86,
    metalness: 0.03,
  });

  mat.customProgramCacheKey = () => `stone-paving-${baseHex}-${scale}-${nightUniform ? 'lit' : 'std'}`;
  mat.onBeforeCompile = (shader) => {
    if (nightUniform) {
      shader.uniforms.uNightMix = nightUniform;
    }
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vStonePos;
      varying vec3 vStoneNorm;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vStonePos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vStoneNorm = normalize(mat3(modelMatrix) * objectNormal);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      ${nightUniform ? 'uniform float uNightMix;' : ''}
      varying vec3 vStonePos;
      varying vec3 vStoneNorm;
      float sHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 uvStone = abs(vStoneNorm.y) > 0.65
        ? vStonePos.xz * ${scale.toFixed(2)}
        : vec2((vStonePos.x + vStonePos.z) * ${(scale * 1.35).toFixed(2)}, vStonePos.y * ${(scale * 2.2).toFixed(2)});
      vec2 rowIdx = floor(uvStone);
      uvStone.x += mod(rowIdx.y, 2.0) * 0.45;
      vec2 cell = floor(uvStone);
      vec2 f = fract(uvStone);
      float h = sHash(cell);
      float mortar = smoothstep(0.0, 0.09, min(f.x, f.y)) * smoothstep(0.0, 0.09, min(1.0 - f.x, 1.0 - f.y));
      vec3 tint = mix(vec3(0.76, 0.72, 0.66), vec3(1.16, 1.10, 1.00), h);
      diffuseColor.rgb *= tint;
      diffuseColor.rgb = mix(diffuseColor.rgb * ${(1.0 - relief).toFixed(2)}, diffuseColor.rgb, mortar);${
        nightUniform
          ? `
      if (vStoneNorm.y > 0.5) {
        vec2 dL1 = vStonePos.xz - vec2(1.25, -13.6);
        vec2 dL2 = vStonePos.xz - vec2(1.65, -12.6);
        vec2 dL3 = vStonePos.xz - vec2(7.85, -13.5);
        vec2 dL4 = vStonePos.xz - vec2(7.65, -12.3);
        float cPool = exp(-dot(dL1, dL1) * 0.75) + exp(-dot(dL2, dL2) * 0.75) + exp(-dot(dL3, dL3) * 0.75) + exp(-dot(dL4, dL4) * 0.75);
        diffuseColor.rgb += vec3(0.32, 0.18, 0.05) * clamp(cPool, 0.0, 1.25) * uNightMix;
      }`
          : ''
      }`
    );
  };
  return mat;
}

function createContactAOTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
  grad.addColorStop(0.0, 'rgba(8, 12, 18, 0.72)');
  grad.addColorStop(0.55, 'rgba(8, 12, 18, 0.34)');
  grad.addColorStop(1.0, 'rgba(8, 12, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createElevatorSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#182433';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#ffcf70';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = '#fff5dc';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ELEVATOR ↑', 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Architectural glass curtain-wall material matching the patchwork light/slate-blue panes
 * and warm interior illumination at night.
 */
function createCurtainWallMaterial(nightUniform, seed = 1.0, tintHex = '#487ea8', daytimeWarm = 0.08) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(tintHex),
    roughness: 0.12,
    metalness: 0.04,
    reflectivity: 0.88,
    envMapIntensity: 0.92,
  });

  mat.customProgramCacheKey = () => `civic-glass-${seed}-${tintHex}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightMix = nightUniform;
    shader.uniforms.uSeed = { value: seed };
    shader.uniforms.uDayWarm = { value: daytimeWarm };

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vGlassWorldPos;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vGlassWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uNightMix;
      uniform float uSeed;
      uniform float uDayWarm;
      varying vec3 vGlassWorldPos;

      float gHash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec3 gridCoord = vec3(vGlassWorldPos.x * 2.5, vGlassWorldPos.y * 2.2, vGlassWorldPos.z * 2.5);
      vec3 cellFrac = fract(gridCoord);
      vec3 cellId = floor(gridCoord);
      float isMullion = step(0.89, max(cellFrac.x, cellFrac.z)) + step(0.87, cellFrac.y);
      isMullion = clamp(isMullion, 0.0, 1.0);
      float paneRand = gHash(cellId + vec3(uSeed * 3.1));
      vec3 paneTint = mix(vec3(0.55, 0.72, 0.86), vec3(0.18, 0.36, 0.56), step(0.52, paneRand));
      vec3 dayGlass = diffuseColor.rgb * 0.36 + paneTint * 0.38;
      vec3 nightGlass = mix(vec3(0.03, 0.06, 0.12), vec3(0.06, 0.11, 0.20), step(0.52, paneRand));
      vec3 glassBody = mix(dayGlass, nightGlass, uNightMix * 0.90);
      diffuseColor.rgb = mix(glassBody, vec3(0.18, 0.21, 0.25), isMullion * 0.90);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor = mix(0.075 + paneRand * 0.085, 0.58, isMullion);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 gCoord = vec3(vGlassWorldPos.x * 2.5, vGlassWorldPos.y * 2.2, vGlassWorldPos.z * 2.5);
      vec3 cFrac = fract(gCoord);
      vec3 cId = floor(gCoord);
      float mullion = clamp(step(0.89, max(cFrac.x, cFrac.z)) + step(0.87, cFrac.y), 0.0, 1.0);
      float roomHash = gHash(cId + vec3(uSeed * 7.3));
      float litRoom = step(0.62, roomHash) * (1.0 - mullion);
      vec3 warmRoom = mix(vec3(1.0, 0.72, 0.32), vec3(1.0, 0.88, 0.60), fract(roomHash * 13.7));
      totalEmissiveRadiance += warmRoom * litRoom * (uDayWarm + uNightMix * 1.45);`
    );
  };

  return mat;
}

/**
 * Creates a crisp 192x128 procedural CanvasTexture for the Indian National Flag (Tiranga)
 * featuring Saffron, White, India Green bands and the 24-spoke Navy Blue Ashoka Chakra.
 */
function createIndianFlagTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const bandH = 128 / 3;
  ctx.fillStyle = '#FF9933';
  ctx.fillRect(0, 0, 192, bandH + 0.5);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, bandH, 192, bandH + 0.5);
  ctx.fillStyle = '#138808';
  ctx.fillRect(0, bandH * 2, 192, bandH + 1);

  const cx = 96;
  const cy = 64;
  const r = 17;
  ctx.strokeStyle = '#000080';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#000080';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 1.25;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 3.0, cy + Math.sin(a) * 3.0);
    ctx.lineTo(cx + Math.cos(a) * (r - 1.2), cy + Math.sin(a) * (r - 1.2));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Adds a miniature 3D recessed furnished office interior visible behind an open upper window bay.
 */
function buildFurnishedWindowAlcove(x, y, z, w, h, mats) {
  const alcove = new THREE.Group();
  alcove.position.set(x, y, z);

  // Dark recessed shadow frame so the alcove reads with real architectural depth
  const frameDepth = 0.24;
  const frameThick = 0.035;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, frameThick, frameDepth), mats.darkSlate);
  topBar.position.set(0, h * 0.5 - frameThick * 0.5, -frameDepth * 0.35);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(w, frameThick, frameDepth), mats.darkSlate);
  botBar.position.set(0, -h * 0.5 + frameThick * 0.5, -frameDepth * 0.35);
  alcove.add(topBar, botBar);

  const backRoom = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.10), mats.interiorWarm);
  backRoom.position.z = -0.18;
  alcove.add(backRoom);

  const desk = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, 0.14, 0.18), mats.wood);
  desk.position.set(0, -h * 0.28, -0.10);
  alcove.add(desk);

  const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.07, 8), mats.lampBulb);
  lampShade.position.set(0, h * 0.24, -0.09);
  alcove.add(lampShade);

  for (const s of [-1, 1]) {
    const drape = new THREE.Mesh(new THREE.BoxGeometry(0.08, h * 0.90, 0.05), mats.wood);
    drape.position.set(s * (w * 0.41), 0, -0.04);
    alcove.add(drape);
  }

  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mats.alcoveGlass);
  pane.position.z = 0.02;
  alcove.add(pane);

  return alcove;
}

/**
 * Builds the Hero 3-Bay Symmetric Corporate/Civic Building with stepped 5th-floor center hall,
 * recessed furnished office windows, glazed lobby interior, revolving door, ornate filigree canopy,
 * rooftop HVAC/piping/railings, and security cameras.
 */
function buildHeroCivicBuilding(terraceY, mats) {
  const bldg = new THREE.Group();
  bldg.position.set(0, terraceY, 0);

  // Deep limestone foundation plinth grounding into curved Earth surface
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.05, 0.72, 3.35), mats.sandstone);
  plinth.position.set(0, -0.36, 0);
  plinth.receiveShadow = true;
  bldg.add(plinth);

  const addRoofRailing = (rx, ry, rz, rw, rd) => {
    const railGroup = new THREE.Group();
    railGroup.position.set(rx, ry, rz);
    const barH = 0.24;
    const midH = 0.12;
    const thick = 0.025;

    for (const zSign of [-1, 1]) {
      for (const hOff of [barH, midH]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(rw, thick, thick), mats.iron);
        bar.position.set(0, hOff, zSign * (rd * 0.5));
        railGroup.add(bar);
      }
      const steps = Math.max(2, Math.round(rw / 0.38));
      for (let i = 0; i <= steps; i++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(thick, barH, thick), mats.iron);
        post.position.set(-rw * 0.5 + (i / steps) * rw, barH * 0.5, zSign * (rd * 0.5));
        railGroup.add(post);
      }
    }
    for (const xSign of [-1, 1]) {
      for (const hOff of [barH, midH]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, rd), mats.iron);
        bar.position.set(xSign * (rw * 0.5), hOff, 0);
        railGroup.add(bar);
      }
      const steps = Math.max(2, Math.round(rd / 0.42));
      for (let i = 1; i < steps; i++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(thick, barH, thick), mats.iron);
        post.position.set(xSign * (rw * 0.5), barH * 0.5, -rd * 0.5 + (i / steps) * rd);
        railGroup.add(post);
      }
    }
    bldg.add(railGroup);
  };

  // --- Left & Right 4-Story Projecting Wings ---
  const wingH = 3.72;
  const wingW = 2.18;
  const wingD = 3.05;

  for (const side of [-1, 1]) {
    const wx = side * 2.34;
    // Raise opaque wing core above ground floor (y >= 0.96) so the entire ground lobby is open & walkable inside
    const wingCore = new THREE.Mesh(new THREE.BoxGeometry(wingW, wingH - 0.96, wingD), mats.sandstone);
    wingCore.position.set(wx, 0.96 + (wingH - 0.96) * 0.5, 0.06);
    wingCore.castShadow = true;
    wingCore.receiveShadow = true;
    bldg.add(wingCore);

    const wingGlass = new THREE.Mesh(
      new THREE.BoxGeometry(wingW + 0.03, wingH - 1.08, wingD + 0.04),
      mats.civicGlass
    );
    wingGlass.position.set(wx, 0.96 + (wingH - 0.96) * 0.5, 0.06);
    bldg.add(wingGlass);

    // Clear ground-floor storefront glass on wing front & rear so daylight fills the indoor lounges
    const groundGlassFront = new THREE.Mesh(new THREE.BoxGeometry(wingW - 0.08, 0.94, 0.04), mats.clearGlass);
    groundGlassFront.position.set(wx, 0.47, 1.50);
    bldg.add(groundGlassFront);
    const groundGlassSide = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.94, wingD - 0.16), mats.clearGlass);
    groundGlassSide.position.set(wx + side * (wingW * 0.5 - 0.03), 0.47, 0.06);
    bldg.add(groundGlassSide);

    // 4 limestone vertical structural pilasters: full depth above y=0.96, slim facade columns on ground floor
    for (const pxOff of [-0.98, -0.33, 0.33, 0.98]) {
      const upperCol = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, wingH - 0.94, wingD + 0.10),
        mats.sandstone
      );
      upperCol.position.set(wx + pxOff, 0.96 + (wingH - 0.94) * 0.5, 0.06);
      upperCol.castShadow = true;
      bldg.add(upperCol);

      for (const zFace of [1.54, -1.42]) {
        const groundCol = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.98, 0.18), mats.sandstone);
        groundCol.position.set(wx + pxOff, 0.49, zFace);
        groundCol.castShadow = true;
        bldg.add(groundCol);
      }
    }

    // Horizontal limestone spandrel bands per floor
    for (let fl = 1; fl <= 4; fl++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(wingW + 0.08, 0.14, wingD + 0.12), mats.sandstone);
      band.position.set(wx, fl * 0.92 - 0.04, 0.06);
      band.castShadow = true;
      bldg.add(band);
    }

    // Dark slate cornice rim & rooftop perimeter railing
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(wingW + 0.18, 0.10, wingD + 0.18), mats.darkSlate);
    cornice.position.set(wx, wingH + 0.03, 0.06);
    cornice.castShadow = true;
    bldg.add(cornice);
    addRoofRailing(wx, wingH + 0.08, 0.06, wingW - 0.06, wingD - 0.06);

    // Rooftop chiller box
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.54), mats.metalTrim);
    hvac.position.set(wx - side * 0.35, wingH + 0.18, -0.25);
    hvac.castShadow = true;
    bldg.add(hvac);
  }

  // Open furnished 3D window bays on upper wings (reproducing visible desks/lamps/curtains)
  bldg.add(buildFurnishedWindowAlcove(-2.34, 2.34, 1.59, 0.44, 0.62, mats));
  bldg.add(buildFurnishedWindowAlcove(-1.69, 2.34, 1.59, 0.44, 0.62, mats));
  bldg.add(buildFurnishedWindowAlcove(-2.34, 1.42, 1.59, 0.44, 0.62, mats));
  bldg.add(buildFurnishedWindowAlcove(2.34, 2.34, 1.59, 0.44, 0.62, mats));
  bldg.add(buildFurnishedWindowAlcove(2.34, 1.42, 1.59, 0.44, 0.62, mats));

  // --- Central 5-Story Tower Hall (with 5th-story penthouse setback & open glazed lobby) ---
  const centerH = 3.92;
  const centerW = 2.66;
  const centerD = 2.86;

  // Upper 3 floors (above ground lobby)
  const centerUpper = new THREE.Mesh(new THREE.BoxGeometry(centerW, centerH - 0.96, centerD), mats.sandstone);
  centerUpper.position.set(0, 0.96 + (centerH - 0.96) * 0.5, -0.02);
  centerUpper.castShadow = true;
  centerUpper.receiveShadow = true;
  bldg.add(centerUpper);

  const centerGlass = new THREE.Mesh(
    new THREE.BoxGeometry(centerW + 0.03, centerH - 1.08, centerD + 0.04),
    mats.civicGlass
  );
  centerGlass.position.set(0, 0.96 + (centerH - 0.96) * 0.5, -0.02);
  bldg.add(centerGlass);

  // Structural center pilasters: full depth above lobby ceiling (y >= 0.96), slim outer facade columns on ground floor
  for (const px of [-1.25, -0.44, 0.44, 1.25]) {
    const upperCol = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, centerH - 0.94, centerD + 0.08),
      mats.sandstone
    );
    upperCol.position.set(px, 0.96 + (centerH - 0.94) * 0.5, -0.02);
    upperCol.castShadow = true;
    bldg.add(upperCol);
  }
  for (const px of [-1.25, 1.25]) {
    const frontCol = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.98, 0.18), mats.sandstone);
    frontCol.position.set(px, 0.49, 1.38);
    frontCol.castShadow = true;
    bldg.add(frontCol);
  }
  for (const fy of [0.96, 1.92, 2.86, 3.84]) {
    const spandrel = new THREE.Mesh(new THREE.BoxGeometry(centerW + 0.06, 0.13, centerD + 0.10), mats.sandstone);
    spandrel.position.set(0, fy, -0.02);
    bldg.add(spandrel);
  }
  bldg.add(buildFurnishedWindowAlcove(0.0, 2.38, 1.43, 0.62, 0.68, mats));

  // 5th-Story Stepped Penthouse Level + Rooftop HVAC Units, Pipes, Mast & Railings
  const pentH = 0.86;
  const pentCore = new THREE.Mesh(new THREE.BoxGeometry(centerW + 0.12, pentH, centerD - 0.35), mats.sandstone);
  pentCore.position.set(0, centerH + pentH * 0.5, -0.15);
  pentCore.castShadow = true;
  bldg.add(pentCore);

  const pentGlass = new THREE.Mesh(new THREE.BoxGeometry(centerW + 0.15, pentH * 0.72, centerD - 0.31), mats.civicGlass);
  pentGlass.position.set(0, centerH + pentH * 0.5, -0.15);
  bldg.add(pentGlass);

  for (const px of [-1.25, -0.44, 0.44, 1.25]) {
    const pCol = new THREE.Mesh(new THREE.BoxGeometry(0.16, pentH, centerD - 0.28), mats.sandstone);
    pCol.position.set(px, centerH + pentH * 0.5, -0.15);
    bldg.add(pCol);
  }

  const pentCornice = new THREE.Mesh(new THREE.BoxGeometry(centerW + 0.26, 0.10, centerD - 0.18), mats.darkSlate);
  pentCornice.position.set(0, centerH + pentH + 0.03, -0.15);
  bldg.add(pentCornice);
  addRoofRailing(0, centerH + 0.04, -0.02, centerW + 0.05, centerD - 0.04);
  addRoofRailing(0, centerH + pentH + 0.08, -0.15, centerW + 0.10, centerD - 0.36);

  // Rooftop mechanical chillers with twin fans, ducts & communications antenna mast
  const mainChiller = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 0.75), mats.metalTrim);
  mainChiller.position.set(-0.22, centerH + pentH + 0.25, -0.15);
  mainChiller.castShadow = true;
  bldg.add(mainChiller);

  for (const fx of [-0.46, -0.18]) {
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12), mats.iron);
    fan.rotation.x = Math.PI / 2;
    fan.position.set(fx, centerH + pentH + 0.27, 0.23);
    bldg.add(fan);
  }

  const pipeRun = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 8), mats.metalTrim);
  pipeRun.rotation.z = Math.PI / 2;
  pipeRun.position.set(-1.12, centerH + 0.22, -0.15);
  bldg.add(pipeRun);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 1.35, 8), mats.metalTrim);
  mast.position.set(1.18, centerH + pentH + 0.65, -0.25);
  bldg.add(mast);
  for (const dishY of [centerH + pentH + 0.65, centerH + pentH + 0.95]) {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.04, 0.06, 12), mats.sandstone);
    dish.rotation.x = Math.PI / 2;
    dish.position.set(1.22, dishY, -0.18);
    bldg.add(dish);
  }

  // --- Spacious 3D Ground-Floor Interior Grand Lobby, Lounges, Elevators & Revolving Door ---
  const lobbyBack = new THREE.Mesh(new THREE.BoxGeometry(6.72, 0.96, 0.14), mats.lobbyWall);
  lobbyBack.position.set(0, 0.48, -1.26);
  bldg.add(lobbyBack);

  const lobbyFloor = new THREE.Mesh(new THREE.BoxGeometry(6.64, 0.04, 2.74), mats.marbleFloor);
  lobbyFloor.position.set(0, 0.02, 0.09);
  lobbyFloor.receiveShadow = true;
  bldg.add(lobbyFloor);

  const lobbyRunner = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.046, 2.55), mats.graniteFloor);
  lobbyRunner.position.set(0, 0.021, 0.14);
  lobbyRunner.receiveShadow = true;
  bldg.add(lobbyRunner);

  // Coffered lobby ceiling + 6 glowing recessed architectural LED panels
  const lobbyCeiling = new THREE.Mesh(new THREE.BoxGeometry(6.64, 0.06, 2.74), mats.lobbyWall);
  lobbyCeiling.position.set(0, 0.96, 0.09);
  bldg.add(lobbyCeiling);
  for (const lx of [-2.15, 0.0, 2.15]) {
    for (const lz of [-0.45, 0.58]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.03, 0.42), mats.ledPanel);
      led.position.set(lx, 0.935, lz);
      bldg.add(led);
    }
  }

  // Wood-slat feature wall behind central reception + glowing geometric corporate emblem + framed artworks
  const featureWall = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.90, 0.06), mats.woodSlat);
  featureWall.position.set(0, 0.46, -1.16);
  bldg.add(featureWall);

  const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 8, 18), mats.ledPanel);
  emblem.position.set(0, 0.62, -1.12);
  bldg.add(emblem);

  for (const ax of [-0.72, 0.72]) {
    const art = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.30, 0.04), mats.wood);
    art.position.set(ax, 0.56, -1.12);
    const canvasInner = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.05), mats.blueRoof);
    canvasInner.position.copy(art.position);
    bldg.add(art, canvasInner);
  }

  // Central Oak & Marble Reception Desk + Monitors + Receptionist Figure (clickable for World Directory)
  const deskMain = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.30, 0.36), mats.wood);
  deskMain.position.set(0.0, 0.17, -0.38);
  deskMain.userData.isReceptionDesk = true;
  const deskCounter = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.42), mats.marbleFloor);
  deskCounter.position.set(0.0, 0.33, -0.38);
  deskCounter.userData.isReceptionDesk = true;
  bldg.add(deskMain, deskCounter);

  for (const mx of [-0.30, 0.28]) {
    const mon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.025), mats.darkSlate);
    mon.position.set(mx, 0.42, -0.36);
    mon.userData.isReceptionDesk = true;
    bldg.add(mon);
  }
  const recTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.22, 8), mats.darkSlate);
  recTorso.position.set(0.0, 0.38, -0.66);
  const recHead = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), mats.sandstone);
  recHead.position.set(0.0, 0.53, -0.66);
  bldg.add(recTorso, recHead);

  // Left Wing Lounge: 2 Brushed-Steel Elevator Doors (double-click to access Rooftop Terrace)
  for (const ex of [-2.65, -1.95]) {
    const elevFrame = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.78, 0.06), mats.darkSlate);
    elevFrame.position.set(ex, 0.41, -1.16);
    elevFrame.userData.isElevator = true;
    const elevDoor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.72, 0.07), mats.steelElevator);
    elevDoor.position.set(ex, 0.39, -1.16);
    elevDoor.userData.isElevator = true;
    const elevLight = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, 0.07), mats.ledPanel);
    elevLight.position.set(ex, 0.83, -1.15);
    elevLight.userData.isElevator = true;
    bldg.add(elevFrame, elevDoor, elevLight);
  }
  const elevSign = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.12), mats.elevatorSign);
  elevSign.position.set(-2.30, 0.87, -1.11);
  elevSign.userData.isElevator = true;
  bldg.add(elevSign);

  const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.14, 0.38), mats.leatherSofa);
  sofaBase.position.set(-2.30, 0.11, 0.18);
  const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, 0.10), mats.leatherSofa);
  sofaBack.position.set(-2.30, 0.23, 0.04);
  const coffeeTable = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.32), mats.clearGlass);
  coffeeTable.position.set(-2.30, 0.11, 0.68);
  bldg.add(sofaBase, sofaBack, coffeeTable);

  // Right Wing Café / Meeting Lounge: 2 Round Tables with Chairs + Potted Indoor Plants
  for (const [tx, tz] of [
    [2.05, -0.25],
    [2.55, 0.52],
  ]) {
    const tblTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 14), mats.wood);
    tblTop.position.set(tx, 0.28, tz);
    const tblLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.26, 8), mats.iron);
    tblLeg.position.set(tx, 0.14, tz);
    bldg.add(tblTop, tblLeg);
    for (const cSign of [-1, 1]) {
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.14), mats.leatherSofa);
      ch.position.set(tx + cSign * 0.28, 0.13, tz);
      bldg.add(ch);
    }
  }

  for (const [px, pz] of [
    [1.12, 0.96],
    [2.95, -0.88],
    [-1.12, 0.96],
    [-2.98, -0.88],
  ]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.14, 8), mats.terracotta);
    pot.position.set(px, 0.09, pz);
    bldg.add(pot);
    const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), mats.foliageBright);
    leaves.position.set(px, 0.25, pz);
    bldg.add(leaves);
  }

  // Revolving Glass Door Assembly in center of glazed storefront (tagged as Entry Gate for double-click entry)
  const entryDoorGroup = new THREE.Group();
  bldg.add(entryDoorGroup);

  const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.10, 0.16), mats.iron);
  doorHeader.position.set(0, 0.88, 1.44);
  entryDoorGroup.add(doorHeader);

  for (const side of [-1, 1]) {
    const sidelight = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.82, 0.04), mats.clearGlass);
    sidelight.position.set(side * 0.78, 0.43, 1.44);
    entryDoorGroup.add(sidelight);
  }

  const drumCapTop = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.06, 18), mats.metalTrim);
  drumCapTop.position.set(0, 0.82, 1.46);
  entryDoorGroup.add(drumCapTop);

  const drumGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.33, 0.33, 0.78, 18, 1, true),
    mats.clearGlass
  );
  drumGlass.position.set(0, 0.41, 1.46);
  entryDoorGroup.add(drumGlass);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(0, 0.41, 1.46);
  const wingPane1 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.72, 0.025), mats.clearGlass);
  const wingPane2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.72, 0.58), mats.clearGlass);
  const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.76, 8), mats.metalTrim);
  doorPivot.add(wingPane1, wingPane2, spindle);
  entryDoorGroup.add(doorPivot);

  entryDoorGroup.traverse((obj) => {
    if (obj.isMesh) obj.userData.isEntryGate = true;
  });

  // --- Ornate Filigree Steel & Coffered-Glass Cantilevered Entry Canopy ---
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 1.00, 1.94);

  const canopyFrame = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.06, 1.02), mats.iron);
  canopyGroup.add(canopyFrame);

  const canopyGlass = new THREE.Mesh(new THREE.BoxGeometry(2.60, 0.03, 0.90), mats.clearGlass);
  canopyGlass.position.y = 0.025;
  canopyGroup.add(canopyGlass);

  // Coffered steel grid ribs on the canopy roof
  for (let gx = -1.04; gx <= 1.05; gx += 0.52) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.96), mats.iron);
    rib.position.set(gx, 0.02, 0);
    canopyGroup.add(rib);
  }
  for (const gz of [-0.22, 0.22]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.04, 0.03), mats.iron);
    rib.position.set(0, 0.02, gz);
    canopyGroup.add(rib);
  }

  // Ornate decorative filigree truss rings along front & side fascia
  const filigreeRingGeom = new THREE.TorusGeometry(0.045, 0.011, 6, 12);
  for (let fx = -1.24; fx <= 1.25; fx += 0.14) {
    const ring = new THREE.Mesh(filigreeRingGeom, mats.iron);
    ring.position.set(fx, -0.055, 0.50);
    canopyGroup.add(ring);
  }
  const bottomTrim = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.025, 0.03), mats.iron);
  bottomTrim.position.set(0, -0.10, 0.50);
  canopyGroup.add(bottomTrim);

  // Two diagonal steel tension tie-rods anchoring front corners back to 2nd-story facade
  for (const side of [-1, 1]) {
    const start = new THREE.Vector3(side * 1.15, 0.03, 0.42);
    const end = new THREE.Vector3(side * 1.24, 0.88, -0.44);
    const rodLen = start.distanceTo(end);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, rodLen, 6), mats.metalTrim);
    rod.position.copy(start).add(end).multiplyScalar(0.5);
    rod.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3().subVectors(end, start).normalize()
    );
    canopyGroup.add(rod);
  }
  bldg.add(canopyGroup);

  // --- Corner Mounted CCTV Security Cameras ---
  for (const [cx, cy, cz, yaw] of [
    [-1.42, 3.05, 1.56, 0.35],
    [1.42, 2.02, 1.58, -0.35],
    [-3.25, 2.02, 1.58, 0.45],
    [3.25, 1.25, 1.58, -0.45],
  ]) {
    const camGroup = new THREE.Group();
    camGroup.position.set(cx, cy, cz);
    camGroup.rotation.y = yaw;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.14), mats.sandstone);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.14), mats.whitePlastic);
    body.position.set(0, -0.02, 0.09);
    body.rotation.x = 0.45;
    camGroup.add(arm, body);
    bldg.add(camGroup);
  }

  return { group: bldg, doorPivot };
}

/**
 * Builds the Entry Path, Concrete Stairs, Parallel ADA Wheelchair Ramp with Metallic Handrails,
 * Stone-Walled Flower/Shrub Planter Beds, Flagstone Courtyard, Guard Booth, Animated Barrier Gates,
 * Wrought-Iron Perimeter Fence, and Courtyard Park Amenities.
 */
function buildEntryForecourtAndGate(patioY, gateY, mats) {
  const entryGroup = new THREE.Group();
  const terraceH = 0.36;

  // 1. Stone-paved Courtyard Plaza & Raised Terrace Platform
  const courtyard = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.36, 4.4), mats.flagstone);
  courtyard.position.set(0, patioY - 0.14, 3.55);
  courtyard.receiveShadow = true;
  entryGroup.add(courtyard);

  const terrace = new THREE.Mesh(new THREE.BoxGeometry(7.2, terraceH, 1.15), mats.concrete);
  terrace.position.set(0, patioY + 0.04 + terraceH * 0.5, 1.52);
  terrace.receiveShadow = true;
  terrace.castShadow = true;
  entryGroup.add(terrace);

  // Wide Front Curb Apron at street edge (z = +5.55 relative to HERO_Z -> world z = -11.75)
  const streetApron = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.24, 0.72), mats.concrete);
  streetApron.position.set(0, patioY - 0.06, 5.55);
  streetApron.receiveShadow = true;
  entryGroup.add(streetApron);

  // 2. Broad 4-Step Concrete Entry Staircase (center-right)
  const stepCount = 4;
  const stairW = 1.72;
  const stairCenterX = 0.52;
  for (let i = 0; i < stepCount; i++) {
    const frac = (i + 1) / stepCount;
    const sh = terraceH * frac;
    const sd = 1.05 - i * 0.24;
    const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(stairW, sh, sd), mats.concrete);
    stepMesh.position.set(stairCenterX, patioY + 0.04 + sh * 0.5, 2.10 + sd * 0.5);
    stepMesh.castShadow = true;
    stepMesh.receiveShadow = true;
    entryGroup.add(stepMesh);
  }

  // 3. Parallel ADA Wheelchair Access Ramp (left of stairs) + Sleek Metallic Handrails
  const rampW = 1.55;
  const rampZ = 2.48;
  const rampGeo = new THREE.BoxGeometry(rampW, 0.10, 0.68);
  const rampSlab = new THREE.Mesh(rampGeo, mats.concrete);
  const rampSlopeAngle = Math.atan2(terraceH, rampW);
  rampSlab.position.set(-1.12, patioY + 0.04 + terraceH * 0.5 - 0.03, rampZ);
  rampSlab.rotation.z = rampSlopeAngle;
  rampSlab.castShadow = true;
  rampSlab.receiveShadow = true;
  entryGroup.add(rampSlab);

  // Ramp solid triangular wedge underfill
  const wedgeGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.66, 3);
  wedgeGeo.dispose();
  const rampUnder = new THREE.Mesh(new THREE.BoxGeometry(rampW * 0.85, terraceH * 0.55, 0.64), mats.concrete);
  rampUnder.position.set(-0.98, patioY + 0.04 + terraceH * 0.25, rampZ);
  entryGroup.add(rampUnder);

  const addHandrailRun = (x0, y0, z0, x1, y1, z1) => {
    const p0 = new THREE.Vector3(x0, y0, z0);
    const p1 = new THREE.Vector3(x1, y1, z1);
    const len = p0.distanceTo(p1);
    for (const hOff of [0.16, 0.28]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len, 8), mats.metalTrim);
      rail.position.copy(p0).add(p1).multiplyScalar(0.5);
      rail.position.y += hOff;
      rail.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3().subVectors(p1, p0).normalize()
      );
      entryGroup.add(rail);
    }
    for (const t of [0, 0.5, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.30, 8), mats.metalTrim);
      post.position.lerpVectors(p0, p1, t);
      post.position.y += 0.14;
      entryGroup.add(post);
    }
  };

  const baseRampY = patioY + 0.04;
  const topRampY = baseRampY + terraceH;
  addHandrailRun(-1.88, baseRampY, 2.80, -0.36, topRampY, 2.80);
  addHandrailRun(-1.88, baseRampY, 2.15, -0.36, topRampY, 2.15);
  addHandrailRun(1.38, topRampY, 2.08, 1.38, baseRampY, 3.10);

  // 4. Left & Right Raised Stone-Masonry Planter Beds with Shrubs, Grass & Flowers
  const planterSpecs = [
    [-2.78, 2.28, 1.78, 1.38],
    [2.52, 2.28, 2.08, 1.38],
  ];
  const shrubGeom = new THREE.IcosahedronGeometry(0.22, 1);
  const flowerHeadGeom = new THREE.SphereGeometry(0.055, 6, 6);
  const bladeGeom = new THREE.ConeGeometry(0.04, 0.24, 4);
  const flowerColors = ['#ff4d6d', '#ffd43b', '#c77dff', '#ffffff'];

  for (const [px, pz, pw, pd] of planterSpecs) {
    const planterH = 0.38;
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(pw, planterH, pd), mats.cobbleWall);
    baseWall.position.set(px, patioY + 0.04 + planterH * 0.5, pz);
    baseWall.castShadow = true;
    baseWall.receiveShadow = true;
    entryGroup.add(baseWall);

    const coping = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.08, 0.06, pd + 0.08), mats.sandstone);
    coping.position.set(px, patioY + 0.04 + planterH + 0.02, pz);
    coping.castShadow = true;
    entryGroup.add(coping);

    const soil = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.16, 0.08, pd - 0.16), mats.soil);
    soil.position.set(px, patioY + 0.04 + planterH + 0.01, pz);
    entryGroup.add(soil);

    // Multi-lobed leafy green shrubs + spiky grass + bright blossoms
    const bedTopY = patioY + 0.04 + planterH + 0.05;
    for (let s = 0; s < 8; s++) {
      const ox = px + (((s * 37) % 100) / 100 - 0.5) * (pw - 0.45);
      const oz = pz + (((s * 59) % 100) / 100 - 0.5) * (pd - 0.42);
      const scale = 0.58 + ((s * 23) % 10) * 0.05;
      for (const [dx, dy, dz] of [
        [0, 0.12, 0],
        [0.10, 0.06, 0.06],
        [-0.09, 0.07, -0.05],
      ]) {
        const bush = new THREE.Mesh(shrubGeom, s % 2 === 0 ? mats.foliage : mats.foliageMid);
        bush.position.set(ox + dx, bedTopY + dy * scale, oz + dz);
        bush.scale.set(scale * 0.85, scale * 0.78, scale * 0.85);
        bush.castShadow = true;
        entryGroup.add(bush);
      }
    }
    for (let g = 0; g < 16; g++) {
      const ox = px + (((g * 43 + 11) % 100) / 100 - 0.5) * (pw - 0.30);
      const oz = pz + (((g * 71 + 19) % 100) / 100 - 0.5) * (pd - 0.30);
      const blade = new THREE.Mesh(bladeGeom, mats.foliageBright);
      blade.position.set(ox, bedTopY + 0.09, oz);
      blade.rotation.set(((g % 3) - 1) * 0.22, g * 0.8, ((g % 5) - 2) * 0.12);
      entryGroup.add(blade);
    }
    for (let f = 0; f < 10; f++) {
      const ox = px + (((f * 61 + 17) % 100) / 100 - 0.5) * (pw - 0.35);
      const oz = pz + (((f * 83 + 29) % 100) / 100 - 0.5) * (pd - 0.35);
      const flMat = mats.flowerMats[f % flowerColors.length];
      const blossom = new THREE.Mesh(flowerHeadGeom, flMat);
      blossom.position.set(ox, bedTopY + 0.18 + (f % 3) * 0.03, oz);
      entryGroup.add(blossom);
    }
  }

  // 5. Left & Right Courtyard Benches, Bins, Utility Boxes, Bike Racks & Waving Flagpole
  const addParkBench = (bx, bz, rotY) => {
    const bench = new THREE.Group();
    bench.position.set(bx, patioY + 0.04, bz);
    bench.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.24), mats.wood);
    seat.position.y = 0.22;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.20, 0.04), mats.wood);
    back.position.set(0, 0.34, -0.10);
    back.rotation.x = -0.15;
    for (const lx of [-0.28, 0.28]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.22), mats.iron);
      leg.position.set(lx, 0.11, 0);
      bench.add(leg);
    }
    bench.add(seat, back);
    const benchAO = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.42), mats.contactAO);
    benchAO.rotation.x = -Math.PI * 0.5;
    benchAO.position.y = 0.008;
    bench.add(benchAO);
    entryGroup.add(bench);
  };

  const addTrashBin = (tx, tz) => {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.28, 10), mats.metalTrim);
    bin.position.set(tx, patioY + 0.18, tz);
    bin.castShadow = true;
    const binAO = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), mats.contactAO);
    binAO.rotation.x = -Math.PI * 0.5;
    binAO.position.set(tx, patioY + 0.048, tz);
    entryGroup.add(bin, binAO);
  };

  // Left Patio: two benches, litter bins, utility transformer boxes
  addParkBench(-3.85, 3.35, Math.PI * 0.35);
  addParkBench(-3.55, 2.25, Math.PI * 0.15);
  addTrashBin(-3.35, 3.05);
  addTrashBin(-3.65, 3.65);

  for (const ux of [-4.02, -3.62]) {
    const utilBox = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.42, 0.26), mats.metalTrim);
    utilBox.position.set(ux, patioY + 0.25, 1.55);
    utilBox.castShadow = true;
    entryGroup.add(utilBox);
  }

  // Right Patio: park bench, trash bin, bicycle racks, tall waving Flagpole
  addParkBench(3.62, 3.15, -Math.PI * 0.45);
  addTrashBin(3.55, 2.55);
  for (let b = 0; b < 4; b++) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 6, 12, Math.PI), mats.metalTrim);
    loop.position.set(3.40 + b * 0.18, patioY + 0.04, 3.95);
    loop.rotation.y = Math.PI * 0.5;
    entryGroup.add(loop);
  }

  // Tall Flagpole + Animated Vertex-Wave Striped Flag
  const poleX = 3.15;
  const poleZ = 2.85;
  const flagpole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 2.15, 8), mats.metalTrim);
  flagpole.position.set(poleX, patioY + 1.12, poleZ);
  entryGroup.add(flagpole);

  const flagGeom = new THREE.PlaneGeometry(0.54, 0.32, 12, 4);
  flagGeom.translate(0.27, 0, 0);
  const flagBasePos = Float32Array.from(flagGeom.attributes.position.array);
  const flagMesh = new THREE.Mesh(flagGeom, mats.flagMat);
  flagMesh.position.set(poleX, patioY + 1.98, poleZ);
  entryGroup.add(flagMesh);

  // Low trimmed side hedges framing left & right edges of the courtyard
  for (const [hx, hz, hw, hd] of [
    [-4.22, 3.25, 0.48, 3.8],
    [4.22, 3.25, 0.48, 3.8],
  ]) {
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(hw, 0.48, hd), mats.foliage);
    hedge.position.set(hx, patioY + 0.28, hz);
    hedge.castShadow = true;
    entryGroup.add(hedge);
  }

  // 6. South Entry Driveway Gate, Guard Booth, Animated Boom Barriers & Stone-Pier Iron Fence
  // Positioned across Entry Driveway along world z = -8.65 (relative z = +8.65 from HERO_Z = -17.3)
  const gateRelZ = 8.65;
  const gateGroup = new THREE.Group();
  gateGroup.position.set(0, gateY, gateRelZ);
  entryGroup.add(gateGroup);

  // Raised concrete center median island
  const median = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 2.15), mats.concrete);
  median.position.set(0, 0.07, 0);
  median.receiveShadow = true;
  gateGroup.add(median);

  // Square Security Guard Booth with Ribbed Blue Pyramidal Roof & Guard Silhouette inside
  const boothW = 0.66;
  const boothBase = new THREE.Mesh(new THREE.BoxGeometry(boothW, 0.42, boothW), mats.sandstone);
  boothBase.position.set(0, 0.35, -0.05);
  boothBase.castShadow = true;
  gateGroup.add(boothBase);

  const boothGlass = new THREE.Mesh(new THREE.BoxGeometry(boothW - 0.06, 0.38, boothW - 0.06), mats.clearGlass);
  boothGlass.position.set(0, 0.72, -0.05);
  gateGroup.add(boothGlass);

  for (const cx of [-0.28, 0.28]) {
    for (const cz of [-0.33, 0.23]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.06), mats.sandstone);
      post.position.set(cx, 0.72, cz);
      gateGroup.add(post);
    }
  }

  const guardTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 0.22, 8), mats.darkSlate);
  guardTorso.position.set(0, 0.64, -0.05);
  const guardHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), mats.sandstone);
  guardHead.position.set(0, 0.80, -0.05);
  gateGroup.add(guardTorso, guardHead);

  const boothRoof = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.36, 4), mats.blueRoof);
  boothRoof.rotation.y = Math.PI * 0.25;
  boothRoof.position.set(0, 1.11, -0.05);
  boothRoof.castShadow = true;
  gateGroup.add(boothRoof);

  // Two Animated Boom Barrier Gates (Left incoming lane & Right outgoing lane)
  const buildBoomBarrier = (pedX, dir) => {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.18), mats.orangeSafety);
    ped.position.set(pedX, 0.34, 0.56);
    ped.castShadow = true;
    gateGroup.add(ped);

    const pivot = new THREE.Group();
    pivot.position.set(pedX, 0.48, 0.56);

    const armLen = 1.28;
    const segments = 8;
    const segLen = armLen / segments;
    for (let i = 0; i < segments; i++) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, 0.045, 0.03),
        i % 2 === 0 ? mats.barrierRed : mats.whitePlastic
      );
      seg.position.set(dir * (0.08 + (i + 0.5) * segLen), 0, 0);
      seg.castShadow = true;
      pivot.add(seg);
    }
    gateGroup.add(pivot);

    // Outer curb catch post
    const catchPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.40, 0.14), mats.orangeSafety);
    catchPost.position.set(pedX + dir * 1.44, 0.20, 0.56);
    gateGroup.add(catchPost);

    return pivot;
  };

  const leftArmPivot = buildBoomBarrier(-0.28, -1);
  const rightArmPivot = buildBoomBarrier(0.28, 1);

  // East-West Stone Masonry Piers + Wrought-Iron Picket Fence flanking the Entry Driveway
  const buildFenceSpan = (xStart, xEnd, pierCount) => {
    const spanLen = xEnd - xStart;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 0.035, 0.035), mats.iron);
    topRail.position.set((xStart + xEnd) * 0.5, 0.62, 0.35);
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 0.035, 0.035), mats.iron);
    botRail.position.set((xStart + xEnd) * 0.5, 0.18, 0.35);
    gateGroup.add(topRail, botRail);

    const picketCount = Math.floor(spanLen / 0.10);
    for (let i = 0; i <= picketCount; i++) {
      const picket = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.52, 0.02), mats.iron);
      picket.position.set(xStart + (i / picketCount) * spanLen, 0.38, 0.35);
      gateGroup.add(picket);
    }

    for (let p = 0; p < pierCount; p++) {
      const px = xStart + (p / Math.max(1, pierCount - 1)) * spanLen;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.74, 0.28), mats.cobbleWall);
      pier.position.set(px, 0.37, 0.35);
      pier.castShadow = true;
      gateGroup.add(pier);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34), mats.sandstone);
      cap.position.set(px, 0.77, 0.35);
      gateGroup.add(cap);
    }
  };

  buildFenceSpan(-4.45, -1.85, 3);
  buildFenceSpan(1.85, 4.25, 3);

  // Foreground utility cabinets framing bottom-left of entry driveway (matching reference!)
  for (const [ux, uz] of [
    [-3.65, 2.15],
    [-3.15, 2.35],
  ]) {
    const fgBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.30), mats.sandstone);
    fgBox.position.set(ux, 0.22, uz);
    fgBox.castShadow = true;
    gateGroup.add(fgBox);
    const fgCap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.32), mats.foliage);
    fgCap.position.set(ux, 0.46, uz);
    gateGroup.add(fgCap);
  }

  // Tag outer security gate booth & boom barriers so double-clicking the entry gate also enters the building
  gateGroup.traverse((obj) => {
    if (obj.isMesh) obj.userData.isEntryGate = true;
  });

  return { entryGroup, flagGeom, flagBasePos, flagMesh, leftArmPivot, rightArmPivot };
}

/**
 * Builds sleek commercial glass office towers with neon accents for the avenue skyline.
 */
function buildNeonOfficeBuilding(x, groundY, z, w, h, d, neonMat, mats) {
  const group = new THREE.Group();
  group.position.set(x, groundY, z);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.darkSlate);
  body.position.y = h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h * 0.86, d + 0.04), mats.civicGlass);
  glass.position.y = h * 0.5;
  group.add(glass);

  const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.10, d + 0.14), neonMat);
  neonStrip.position.y = h - 0.12;
  group.add(neonStrip);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.10, 0.14, d + 0.10), mats.darkSlate);
  roof.position.y = h + 0.02;
  group.add(roof);

  return group;
}

/**
 * Builds shared, reference-accurate 3D retro-compact car geometries once for reuse across all cars.
 */
function createRetroCarGeometries() {
  // Side-view 3-box retro silhouette in (z, y), extruded along X with rounded bevels
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.30, 0.062);
  bodyShape.lineTo(-0.275, 0.062);
  // Rear wheel arch cutout centered at z = -0.205
  bodyShape.absarc(-0.205, 0.068, 0.078, Math.PI, 0, true);
  bodyShape.lineTo(0.127, 0.062);
  // Front wheel arch cutout centered at z = +0.205
  bodyShape.absarc(0.205, 0.068, 0.078, Math.PI, 0, true);
  bodyShape.lineTo(0.305, 0.062);
  bodyShape.quadraticCurveTo(0.322, 0.095, 0.316, 0.145);
  // Gently rounded front hood
  bodyShape.quadraticCurveTo(0.312, 0.182, 0.255, 0.188);
  bodyShape.lineTo(0.135, 0.198);
  // Raked A-pillar & tall retro greenhouse
  bodyShape.lineTo(0.068, 0.328);
  bodyShape.quadraticCurveTo(0.055, 0.342, 0.032, 0.342);
  bodyShape.lineTo(-0.138, 0.342);
  bodyShape.quadraticCurveTo(-0.160, 0.342, -0.172, 0.325);
  // C-pillar & short rounded trunk deck
  bodyShape.lineTo(-0.228, 0.198);
  bodyShape.lineTo(-0.285, 0.188);
  bodyShape.quadraticCurveTo(-0.318, 0.178, -0.316, 0.125);
  bodyShape.lineTo(-0.30, 0.062);

  const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.276,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.020,
    bevelSegments: 4,
    curveSegments: 14,
  });
  // Extrude is along +Z in shape space; rotate so shape X -> +Z (forward), shape Y -> +Y (up), extrude Z -> X (width)
  bodyGeom.translate(0, 0, -0.138);
  bodyGeom.rotateY(-Math.PI * 0.5);
  bodyGeom.computeVertexNormals();

  const tireGeom = new THREE.CylinderGeometry(0.068, 0.068, 0.048, 18);
  tireGeom.rotateZ(Math.PI * 0.5);
  const rimGeom = new THREE.CylinderGeometry(0.044, 0.044, 0.052, 16);
  rimGeom.rotateZ(Math.PI * 0.5);
  const hubGeom = new THREE.CylinderGeometry(0.022, 0.026, 0.057, 12);
  hubGeom.rotateZ(Math.PI * 0.5);

  const headRimGeom = new THREE.CylinderGeometry(0.036, 0.036, 0.022, 16);
  headRimGeom.rotateX(Math.PI * 0.5);
  const headLensGeom = new THREE.CylinderGeometry(0.027, 0.027, 0.026, 14);
  headLensGeom.rotateX(Math.PI * 0.5);

  return {
    bodyGeom,
    tireGeom,
    rimGeom,
    hubGeom,
    headRimGeom,
    headLensGeom,
    bumperGeom: new THREE.BoxGeometry(0.352, 0.026, 0.032),
    plateGeom: new THREE.BoxGeometry(0.076, 0.032, 0.010),
    grilleFrameGeom: new THREE.BoxGeometry(0.132, 0.054, 0.016),
    grilleSlatGeom: new THREE.BoxGeometry(0.114, 0.006, 0.020),
    turnSignalGeom: new THREE.SphereGeometry(0.013, 8, 6),
    frontGlassGeom: new THREE.BoxGeometry(0.268, 0.118, 0.012),
    rearGlassGeom: new THREE.BoxGeometry(0.264, 0.112, 0.012),
    sideGlassGeom: new THREE.BoxGeometry(0.326, 0.106, 0.228),
    bPillarGeom: new THREE.BoxGeometry(0.334, 0.120, 0.024),
    seatGeom: new THREE.BoxGeometry(0.085, 0.095, 0.075),
    mirrorGeom: new THREE.SphereGeometry(0.019, 10, 8),
    handleGeom: new THREE.BoxGeometry(0.008, 0.010, 0.038),
    wiperGeom: new THREE.BoxGeometry(0.068, 0.006, 0.006),
    tailRedGeom: new THREE.BoxGeometry(0.048, 0.034, 0.018),
    tailAmberGeom: new THREE.BoxGeometry(0.024, 0.034, 0.018),
    exhaustGeom: new THREE.CylinderGeometry(0.010, 0.010, 0.035, 8),
    dispose() {
      Object.values(this).forEach((v) => {
        if (v && v.isBufferGeometry) v.dispose();
      });
    },
  };
}

/**
 * Builds a stylized 3D bus or reference-accurate retro-compact 2-door city car.
 */
function buildVehicle(isBus, bodyHex, mats, carGeoms = null) {
  const g = new THREE.Group();
  const bodyMat = isBus
    ? new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.42, metalness: 0.12 })
    : new THREE.MeshPhysicalMaterial({
        color: bodyHex,
        roughness: 0.34,
        metalness: 0.08,
        clearcoat: 0.65,
        clearcoatRoughness: 0.18,
      });
  const taillightMat = mats.taillight.clone();
  g.userData.taillightMat = taillightMat;
  g.userData.wheels = [];
  g.userData.wheelRadius = isBus ? 0.08 : 0.068;

  if (isBus) {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 1.05), bodyMat);
    chassis.position.y = 0.24;
    chassis.castShadow = true;
    g.add(chassis);

    const win = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.15, 0.92), mats.windshield);
    win.position.y = 0.31;
    g.add(win);

    for (const wz of [-0.32, 0.32]) {
      for (const wx of [-0.19, 0.19]) {
        const wGroup = new THREE.Group();
        wGroup.position.set(wx, 0.08, wz);
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12), mats.tire);
        wh.rotation.z = Math.PI / 2;
        wGroup.add(wh);
        g.add(wGroup);
        g.userData.wheels.push(wGroup);
      }
    }
    for (const lx of [-0.13, 0.13]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.03), mats.headlight);
      hl.position.set(lx, 0.14, 0.53);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.03), taillightMat);
      tl.position.set(lx, 0.16, -0.53);
      g.add(tl);
    }
  } else {
    // 1. Sculpted 3-box rounded retro body shell
    const bodyMesh = new THREE.Mesh(carGeoms.bodyGeom, bodyMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    g.add(bodyMesh);

    // 2. Dark interior cabin + 2 front seats visible through tinted windows
    for (const sx of [-0.062, 0.062]) {
      const seat = new THREE.Mesh(carGeoms.seatGeom, mats.carInterior);
      seat.position.set(sx, 0.215, -0.025);
      seat.rotation.x = -0.14;
      g.add(seat);
    }

    // 3. Tinted greenhouse glass (raked windshield, rear window, side windows + B-pillar)
    const frontGlass = new THREE.Mesh(carGeoms.frontGlassGeom, mats.carGlass);
    frontGlass.position.set(0, 0.266, 0.115);
    frontGlass.rotation.x = -0.46;
    g.add(frontGlass);

    const rearGlass = new THREE.Mesh(carGeoms.rearGlassGeom, mats.carGlass);
    rearGlass.position.set(0, 0.266, -0.205);
    rearGlass.rotation.x = 0.42;
    g.add(rearGlass);

    const sideGlass = new THREE.Mesh(carGeoms.sideGlassGeom, mats.carGlass);
    sideGlass.position.set(0, 0.264, -0.045);
    g.add(sideGlass);

    const bPillar = new THREE.Mesh(carGeoms.bPillarGeom, bodyMat);
    bPillar.position.set(0, 0.265, -0.055);
    g.add(bPillar);

    // Windshield wipers
    for (const wx of [-0.055, 0.055]) {
      const wiper = new THREE.Mesh(carGeoms.wiperGeom, mats.tire);
      wiper.position.set(wx, 0.210, 0.145);
      wiper.rotation.z = 0.16;
      g.add(wiper);
    }

    // 4. Side mirrors & chrome door handles
    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(carGeoms.mirrorGeom, bodyMat);
      mirror.scale.set(0.85, 0.80, 1.15);
      mirror.position.set(side * 0.185, 0.212, 0.095);
      g.add(mirror);

      const handle = new THREE.Mesh(carGeoms.handleGeom, mats.chrome);
      handle.position.set(side * 0.175, 0.170, -0.025);
      g.add(handle);
    }

    // 5. 4 Rotating Wheels with rubber tires, silver steel dishes & chrome center hubcaps
    for (const wz of [-0.205, 0.205]) {
      for (const wx of [-0.158, 0.158]) {
        const wGroup = new THREE.Group();
        wGroup.position.set(wx, 0.068, wz);
        const tire = new THREE.Mesh(carGeoms.tireGeom, mats.tire);
        tire.castShadow = true;
        const rim = new THREE.Mesh(carGeoms.rimGeom, mats.hubcap);
        const hub = new THREE.Mesh(carGeoms.hubGeom, mats.chrome);
        wGroup.add(tire, rim, hub);
        g.add(wGroup);
        g.userData.wheels.push(wGroup);
      }
    }

    // 6. Front Fascia: chrome-ringed round headlights, horizontal-slat grille, amber signals, bumper & plate
    for (const lx of [-0.114, 0.114]) {
      const rim = new THREE.Mesh(carGeoms.headRimGeom, mats.chrome);
      rim.position.set(lx, 0.140, 0.326);
      const lens = new THREE.Mesh(carGeoms.headLensGeom, mats.headlight);
      lens.position.set(lx, 0.140, 0.328);
      const sig = new THREE.Mesh(carGeoms.turnSignalGeom, mats.amberSignal);
      sig.position.set(lx, 0.095, 0.328);
      g.add(rim, lens, sig);
    }

    const grilleFrame = new THREE.Mesh(carGeoms.grilleFrameGeom, mats.chrome);
    grilleFrame.position.set(0, 0.124, 0.330);
    g.add(grilleFrame);
    for (const gy of [0.112, 0.124, 0.136]) {
      const slat = new THREE.Mesh(carGeoms.grilleSlatGeom, mats.darkSlate);
      slat.position.set(0, gy, 0.334);
      g.add(slat);
    }

    const frontBumper = new THREE.Mesh(carGeoms.bumperGeom, mats.chrome);
    frontBumper.position.set(0, 0.070, 0.346);
    const frontPlate = new THREE.Mesh(carGeoms.plateGeom, mats.whitePlastic);
    frontPlate.position.set(0, 0.048, 0.352);
    g.add(frontBumper, frontPlate);

    // 7. Rear Fascia: chrome bumper, two-tone red/amber taillights, rear plate & exhaust pipe
    const rearBumper = new THREE.Mesh(carGeoms.bumperGeom, mats.chrome);
    rearBumper.position.set(0, 0.070, -0.346);
    const rearPlate = new THREE.Mesh(carGeoms.plateGeom, mats.whitePlastic);
    rearPlate.position.set(0, 0.125, -0.332);
    const exhaust = new THREE.Mesh(carGeoms.exhaustGeom, mats.chrome);
    exhaust.rotation.x = Math.PI * 0.5;
    exhaust.position.set(-0.095, 0.042, -0.352);
    g.add(rearBumper, rearPlate, exhaust);

    for (const side of [-1, 1]) {
      const tailRed = new THREE.Mesh(carGeoms.tailRedGeom, taillightMat);
      tailRed.position.set(side * 0.118, 0.136, -0.328);
      const tailAmb = new THREE.Mesh(carGeoms.tailAmberGeom, mats.amberSignal);
      tailAmb.position.set(side * 0.084, 0.136, -0.328);
      g.add(tailRed, tailAmb);
    }
  }

  const carAO = new THREE.Mesh(
    new THREE.PlaneGeometry(isBus ? 0.56 : 0.48, isBus ? 1.22 : 0.80),
    mats.contactAO
  );
  carAO.rotation.x = -Math.PI * 0.5;
  carAO.position.y = 0.008;
  g.add(carAO);

  return { group: g, bodyMat, taillightMat };
}

/**
 * Builds the complete Modern City District anchored around the Hero Civic/Corporate Building
 * and its grand Entry Path, Gated Security Checkpoint, Avenue Sidewalks, Lamps, Skyline, and Traffic.
 */
export function createModernCityDistrict(scene, evalElevation, evalEarthY) {
  const cityGroup = new THREE.Group();
  scene.add(cityGroup);

  const uNightMix = { value: 0 };

  const flagTexture = createIndianFlagTexture();
  const contactAOTexture = createContactAOTexture();
  const elevatorSignTexture = createElevatorSignTexture();

  const mats = {
    sandstone: new THREE.MeshStandardMaterial({ color: '#cfbe9d', roughness: 0.82, metalness: 0.04 }),
    concrete: new THREE.MeshStandardMaterial({ color: '#a5aab2', roughness: 0.86, metalness: 0.03 }),
    darkSlate: new THREE.MeshStandardMaterial({ color: '#2b3342', roughness: 0.68, metalness: 0.22 }),
    iron: new THREE.MeshStandardMaterial({ color: '#323842', roughness: 0.52, metalness: 0.55 }),
    metalTrim: new THREE.MeshStandardMaterial({ color: '#9aa4b2', roughness: 0.36, metalness: 0.72 }),
    pole: new THREE.MeshStandardMaterial({ color: '#5c6473', roughness: 0.48, metalness: 0.58 }),
    wood: new THREE.MeshStandardMaterial({ color: '#8f6038', roughness: 0.76, metalness: 0.02 }),
    woodSlat: new THREE.MeshStandardMaterial({ color: '#9c6b41', roughness: 0.72, metalness: 0.04 }),
    soil: new THREE.MeshStandardMaterial({ color: '#3b2b1d', roughness: 0.94 }),
    terracotta: new THREE.MeshStandardMaterial({ color: '#b55d3d', roughness: 0.82 }),
    foliage: new THREE.MeshStandardMaterial({ color: '#3d7a24', roughness: 0.78 }),
    foliageMid: new THREE.MeshStandardMaterial({ color: '#559c2f', roughness: 0.74 }),
    foliageBright: new THREE.MeshStandardMaterial({ color: '#6cb536', roughness: 0.72 }),
    lobbyWall: new THREE.MeshStandardMaterial({
      color: '#eed8b0',
      emissive: '#ffcf80',
      emissiveIntensity: 0.20,
      roughness: 0.78,
    }),
    interiorWarm: new THREE.MeshStandardMaterial({
      color: '#d4a66a',
      emissive: '#ffb85c',
      emissiveIntensity: 0.16,
      roughness: 0.82,
    }),
    marbleFloor: new THREE.MeshStandardMaterial({ color: '#d8c9ae', roughness: 0.34, metalness: 0.10 }),
    graniteFloor: new THREE.MeshStandardMaterial({ color: '#474c56', roughness: 0.38, metalness: 0.12 }),
    leatherSofa: new THREE.MeshStandardMaterial({ color: '#7a4b32', roughness: 0.62, metalness: 0.06 }),
    steelElevator: new THREE.MeshStandardMaterial({ color: '#b6c0cc', roughness: 0.28, metalness: 0.78 }),
    ledPanel: new THREE.MeshStandardMaterial({
      color: '#fff8e8',
      emissive: '#ffdf9e',
      emissiveIntensity: 0.95,
      roughness: 0.25,
    }),
    blueRoof: new THREE.MeshStandardMaterial({ color: '#2e699c', roughness: 0.44, metalness: 0.28 }),
    orangeSafety: new THREE.MeshStandardMaterial({ color: '#f06a24', roughness: 0.45, metalness: 0.16 }),
    barrierRed: new THREE.MeshStandardMaterial({ color: '#d93636', roughness: 0.42 }),
    whitePlastic: new THREE.MeshStandardMaterial({ color: '#f2f4f7', roughness: 0.48 }),
    flagMat: new THREE.MeshStandardMaterial({
      map: flagTexture,
      side: THREE.DoubleSide,
      roughness: 0.65,
    }),
    contactAO: new THREE.MeshBasicMaterial({
      map: contactAOTexture,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    elevatorSign: new THREE.MeshBasicMaterial({
      map: elevatorSignTexture,
    }),
    flagstone: createStonePavingMaterial('#9e927f', 3.4, 0.28, uNightMix),
    cobbleWall: createStonePavingMaterial('#9b8d79', 5.2, 0.34),
    civicGlass: createCurtainWallMaterial(uNightMix, 2.3, '#2d628c', 0.02),
    alcoveGlass: new THREE.MeshPhysicalMaterial({
      color: '#cce6fa',
      transparent: true,
      opacity: 0.14,
      roughness: 0.08,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
    clearGlass: new THREE.MeshPhysicalMaterial({
      color: '#d9eefc',
      transparent: true,
      opacity: 0.32,
      roughness: 0.08,
      metalness: 0.10,
      reflectivity: 0.9,
      side: THREE.DoubleSide,
    }),
    flowerMats: [
      new THREE.MeshStandardMaterial({ color: '#ff4d6d', roughness: 0.65 }),
      new THREE.MeshStandardMaterial({ color: '#ffd43b', roughness: 0.65 }),
      new THREE.MeshStandardMaterial({ color: '#c77dff', roughness: 0.65 }),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.65 }),
    ],
    neonCyan: new THREE.MeshStandardMaterial({
      color: '#5ef2ff',
      emissive: '#1fd6ff',
      emissiveIntensity: 0.4,
      roughness: 0.3,
    }),
    neonPurple: new THREE.MeshStandardMaterial({
      color: '#c299ff',
      emissive: '#8f4dff',
      emissiveIntensity: 0.4,
      roughness: 0.3,
    }),
    lampBulb: new THREE.MeshStandardMaterial({
      color: '#ffeec2',
      emissive: '#ffbe55',
      emissiveIntensity: 0.35,
      roughness: 0.2,
    }),
    windshield: new THREE.MeshStandardMaterial({ color: '#1b2b44', roughness: 0.15, metalness: 0.3 }),
    carGlass: new THREE.MeshPhysicalMaterial({
      color: '#1b2938',
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 0.85,
      transparent: true,
      opacity: 0.62,
    }),
    carInterior: new THREE.MeshStandardMaterial({ color: '#2b2a29', roughness: 0.88 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#d8dee6', roughness: 0.20, metalness: 0.85 }),
    hubcap: new THREE.MeshStandardMaterial({ color: '#b4bcc6', roughness: 0.30, metalness: 0.75 }),
    amberSignal: new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#d97706',
      emissiveIntensity: 0.25,
      roughness: 0.35,
    }),
    tire: new THREE.MeshStandardMaterial({ color: '#1d2026', roughness: 0.88 }),
    headlight: new THREE.MeshStandardMaterial({
      color: '#fff6d6',
      emissive: '#ffe699',
      emissiveIntensity: 0.4,
    }),
    taillight: new THREE.MeshStandardMaterial({
      color: '#ff5252',
      emissive: '#ff2b2b',
      emissiveIntensity: 0.4,
    }),
  };

  const groundAt = (x, z) => southRegion(x,z) ? southGround(x,z) : evalEarthY(x, z) + evalElevation(x, z);

  // 1. Hero Corporate/Civic Building + Entry Path + Gated Forecourt Complex
  const heroComplex = new THREE.Group();
  const courtyardBaseY = groundAt(HERO_X, -12.6);
  heroComplex.position.set(HERO_X, 0, HERO_Z);
  cityGroup.add(heroComplex);

  const terraceY = courtyardBaseY + 0.04 + 0.36;
  const gateBaseY = groundAt(ENTRY_X, -8.65);

  const { group: buildingGroup, doorPivot } = buildHeroCivicBuilding(terraceY, mats);
  heroComplex.add(buildingGroup);

  const { entryGroup, flagGeom, flagBasePos, flagMesh, leftArmPivot, rightArmPivot } = buildEntryForecourtAndGate(
    courtyardBaseY,
    gateBaseY,
    mats
  );
  heroComplex.add(entryGroup);

  // Warm Interior Lobby Light (wide reach across 3-bay ground floor) & Canopy Downlight
  const lobbyLight = new THREE.PointLight('#ffd28a', 1.8, 8.5, 1.3);
  lobbyLight.position.set(HERO_X, terraceY + 0.78, HERO_Z + 0.25);
  cityGroup.add(lobbyLight);

  const canopyLight = new THREE.PointLight('#ffe0a8', 0.9, 6.0, 1.5);
  canopyLight.position.set(HERO_X, terraceY + 0.90, HERO_Z + 2.25);
  cityGroup.add(canopyLight);

  // 2. Raised 3D Concrete Sidewalk Curbs along Main Avenue (AVE_X) & East Cross-Street
  for (const [sx, sz, sw, sd] of SIDEWALKS) {
    const sy = groundAt(sx, sz);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.36, sd), mats.concrete);
    slab.position.set(sx, sy - 0.08, sz);
    slab.receiveShadow = true;
    slab.castShadow = true;
    cityGroup.add(slab);
  }

  // 3. Background Skyline Office Towers & Lattice Telecom Mast behind the Tree Line
  const cyanOfficeY = groundAt(5.5, -21.8);
  cityGroup.add(buildNeonOfficeBuilding(5.5, cyanOfficeY + 0.06, -21.8, 2.8, 3.8, 2.0, mats.neonCyan, mats));

  const purpleOfficeY = groundAt(8.4, -22.2);
  cityGroup.add(buildNeonOfficeBuilding(8.4, purpleOfficeY + 0.06, -22.2, 2.2, 4.4, 1.9, mats.neonPurple, mats));

  const farTowerY = groundAt(12.2, -23.0);
  const farTower = buildNeonOfficeBuilding(12.2, farTowerY + 0.06, -23.0, 2.0, 4.9, 2.0, mats.neonCyan, mats);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 1.2, 6), mats.pole);
  spire.position.y = 5.5;
  farTower.add(spire);
  cityGroup.add(farTower);

  // Tapered lattice telecom/radio mast on the NE horizon (matching top-right of reference)
  const mastBaseY = groundAt(14.8, -21.8);
  const telecomMast = new THREE.Group();
  telecomMast.position.set(14.8, mastBaseY, -21.8);
  for (const [cx, cz] of [
    [-0.22, -0.22],
    [0.22, -0.22],
    [-0.22, 0.22],
    [0.22, 0.22],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 5.2, 6), mats.metalTrim);
    leg.position.set(cx * 0.65, 2.6, cz * 0.65);
    leg.rotation.z = cx * 0.14;
    leg.rotation.x = -cz * 0.14;
    telecomMast.add(leg);
  }
  for (let tier = 0.8; tier <= 4.4; tier += 0.9) {
    const wTier = 0.44 * (1.0 - tier / 7.5);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(wTier, 0.04, wTier), mats.metalTrim);
    ring.position.y = tier;
    telecomMast.add(ring);
  }
  const antTop = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 1.1, 6), mats.metalTrim);
  antTop.position.y = 5.45;
  telecomMast.add(antTop);
  cityGroup.add(telecomMast);

  // 4. Streetlamps framing Courtyard Walkway, Entry Gate & Main Avenue
  const poleGeom = new THREE.CylinderGeometry(0.032, 0.050, 1.35, 8);
  const armGeom = new THREE.BoxGeometry(0.38, 0.042, 0.042);
  const headGeom = new THREE.BoxGeometry(0.18, 0.038, 0.10);

  const roadside = [];
  const addStreetlamp = (lx, lz, rotY) => {
    const ly = groundAt(lx, lz) + 0.06;
    const lamp = new THREE.Group();
    roadside.push([lx, lz, 0.14]);
    lamp.position.set(lx, ly, lz);
    lamp.rotation.y = rotY;

    const pole = new THREE.Mesh(poleGeom, mats.pole);
    pole.position.y = 0.675;
    pole.castShadow = true;
    lamp.add(pole);

    const arm = new THREE.Mesh(armGeom, mats.pole);
    arm.position.set(0.18, 1.33, 0);
    lamp.add(arm);

    const head = new THREE.Mesh(headGeom, mats.lampBulb);
    head.position.set(0.34, 1.30, 0);
    lamp.add(head);

    cityGroup.add(lamp);
  };

  // Courtyard pedestrian lamps (left & right patio corners matching reference)
  addStreetlamp(0.95, -13.6, 0);
  addStreetlamp(1.35, -12.6, -Math.PI * 0.15);
  addStreetlamp(8.15, -13.5, Math.PI);
  addStreetlamp(7.95, -12.3, Math.PI * 0.9);

  // Perimeter canopy trees framing left & right flanks of the Hero Building Complex
  const addPerimeterTree = (tx, tz, scale) => {
    const ty = groundAt(tx, tz);
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, ty, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.18 * scale, 0.95 * scale, 7), mats.wood);
    trunk.position.y = 0.45 * scale;
    trunk.castShadow = true;
    tGroup.add(trunk);
    for (const [cx, cy, cz, r] of [
      [0, 1.35, 0, 0.68],
      [-0.36, 1.08, 0.22, 0.48],
      [0.34, 1.12, -0.18, 0.50],
      [0.10, 1.62, 0.16, 0.46],
    ]) {
      const leaf = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r * scale, 1),
        (cx + cz) > 0 ? mats.foliageMid : mats.foliage
      );
      leaf.position.set(cx * scale, cy * scale, cz * scale);
      leaf.castShadow = true;
      tGroup.add(leaf);
    }
    cityGroup.add(tGroup);
  };
  for (const [tx, tz, sc] of [
    [-4.75, -13.2, 1.15],
    [-4.85, -15.8, 1.35],
    [-2.20, -17.6, 1.25],
    [0.15, -18.2, 1.25],
    [9.45, -15.8, 1.20],
    [13.3, -14.8, 1.35],
    [13.8, -17.6, 1.45],
  ]) {
    roadside.push([tx, tz, 0.19]);
    addPerimeterTree(tx, tz, sc);
  }

  // West Visitor Parking Area (x in [-4.2, -0.35], z in [-16.6, -11.4]):
  // Perimeter curbs, wheel-stop bumpers at all 4 stalls, "P" parking sign, and trimmed border hedge
  const parkCurbMat = mats.concrete;
  for (const [cx, cz, cw, cd] of [
    [-4.18, -14.0, 0.16, 5.2],
    [-2.25, -16.62, 3.9, 0.16],
    [-0.36, -14.0, 0.16, 5.2],
  ]) {
    const cy = groundAt(cx, cz);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.14, cd), parkCurbMat);
    curb.position.set(cx, cy + 0.05, cz);
    curb.receiveShadow = true;
    cityGroup.add(curb);
  }
  for (const [sx, sz] of [
    [-3.72, -13.0],
    [-3.72, -14.8],
    [-0.98, -13.0],
    [-0.98, -14.8],
  ]) {
    const sy = groundAt(sx, sz);
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, 0.42), mats.sandstone);
    bumper.position.set(sx, sy + 0.04, sz);
    cityGroup.add(bumper);
  }
  const signBaseY = groundAt(-3.95, -11.6);
  const pPost = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6), mats.metalTrim);
  pPost.position.set(-3.95, signBaseY + 0.48, -11.6);
  const pBoard = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.30, 0.04), mats.blueRoof);
  pBoard.position.set(-3.95, signBaseY + 0.88, -11.6);
  const pBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.05), mats.whitePlastic);
  pBar.position.set(-3.99, signBaseY + 0.88, -11.6);
  const pLoop = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.05), mats.whitePlastic);
  pLoop.position.set(-3.93, signBaseY + 0.92, -11.6);
  cityGroup.add(pPost, pBoard, pBar, pLoop);

  // West Parking Area streetlamps
  addStreetlamp(-4.15, -12.6, 0);
  addStreetlamp(-4.15, -15.4, 0);

  // Main Avenue lamps along AVE_X
  for (let z = -21.0; z <= -4.5; z += 3.2) {
    if (Math.abs(z - CROSS_Z) < 1.8) continue;
    addStreetlamp(AVE_X - 1.92, z, 0);
    addStreetlamp(AVE_X + 1.92, z, Math.PI);
  }

  // Nighttime pooled avenue/courtyard lights (2 wide-range lights for fast shader loops)
  const intersectionLights = [];
  for (const [ix, iz] of [
    [HERO_X + 2.2, -11.8],
    [10.6, -12.5],
  ]) {
    const iy = groundAt(ix, iz) + 1.85;
    const pl = new THREE.PointLight('#ffbf66', 0, 14.5, 1.4);
    pl.position.set(ix, iy, iz);
    cityGroup.add(pl);
    intersectionLights.push(pl);
  }

  // 5. Intelligent Coordinated Traffic System (Headway, Intersection Reservation, Gate Sync & Parking)
  const vehicles = [];
  const vehicleMaterials = [];
  const trafficSystem = new TrafficSystem({
    aveX: AVE_X,
    crossZ: CROSS_Z,
    entryX: ENTRY_X,
    gateZ: HERO_Z + 8.65,
    leftArmPivot,
    rightArmPivot,
    groundAt,
  });

  for (const obstacle of roadside) trafficSystem.addObstacle(...obstacle);
  const carGeoms = createRetroCarGeometries();
  // Keep player cars out of the static batch and the automated lane controller.
  for (const [name, color, x, z, yaw] of [
    ['Ember', '#ef4826', AVE_X + 1.58, -5.85, Math.PI],
    ['Citrine', '#eaa02a', 4, 52, Math.PI],
    ['Lagoon', '#06a6be', AVE_X - 1.58, -13.2, 0],
  ]) {
    const car = buildVehicle(false, color, mats, carGeoms);
    cityGroup.add(car.group);
    vehicles.push(car.group);
    vehicleMaterials.push(car.bodyMat, car.taillightMat);
    trafficSystem.addDriveCar(car.group, name, x, z, yaw);
  }
  const spawnArterial = (isBus, colorHex, axis, laneId, fixedCoord, minT, maxT, dir, speed, startT) => {
    const v = buildVehicle(isBus, colorHex, mats, carGeoms);
    cityGroup.add(v.group);
    vehicleMaterials.push(v.bodyMat, v.taillightMat);
    vehicles.push(v.group);
    trafficSystem.addArterialVehicle(v.group, {
      axis,
      laneId,
      fixedCoord,
      minT,
      maxT,
      dir,
      desiredSpeed: speed,
      isBus,
      startT,
    });
  };

  // Main Avenue (AVE_X) Northbound & Southbound multi-lane traffic
  spawnArterial(true, '#eef2f7', 'z', 'AVE_NB_INNER', AVE_X - 0.55, -22.5, -3.5, 1, 2.1, -19.0);
  spawnArterial(true, '#d9d4f2', 'z', 'AVE_NB_INNER', AVE_X - 0.55, -22.5, -3.5, 1, 2.1, -9.0);
  spawnArterial(false, '#f08a4b', 'z', 'AVE_SB_INNER', AVE_X + 0.55, -22.5, -3.5, -1, 2.5, -6.5);
  spawnArterial(false, '#6e8ee0', 'z', 'AVE_SB_INNER', AVE_X + 0.55, -22.5, -3.5, -1, 2.5, -16.5);
  spawnArterial(false, '#eef2f7', 'z', 'AVE_NB_OUTER', AVE_X - 1.15, -22.5, -3.5, 1, 2.4, -14.0);
  spawnArterial(false, '#74c67a', 'z', 'AVE_SB_OUTER', AVE_X + 1.15, -22.5, -3.5, -1, 2.3, -12.0);

  // Cross-Street (CROSS_Z) East-West traffic yielding safely at AVE_X x CROSS_Z
  spawnArterial(false, '#5a94d6', 'x', 'CROSS_EB', CROSS_Z + 0.42, 0.2, 16.2, 1, 2.2, 2.5);
  spawnArterial(false, '#b6a8e8', 'x', 'CROSS_WB', CROSS_Z - 0.42, 0.2, 16.2, -1, 2.0, 13.8);

  // Visitor Cars entering via Security Gate (ENTRY_X) -> West Parking Area -> Exit Gate
  for (const [colorHex, speed, delay] of [
    ['#f2cf88', 1.95, 0.2],
    ['#2eb8a6', 1.90, 4.4],
    ['#eb6b56', 1.85, 8.8],
  ]) {
    const v = buildVehicle(false, colorHex, mats, carGeoms);
    cityGroup.add(v.group);
    vehicleMaterials.push(v.bodyMat, v.taillightMat);
    vehicles.push(v.group);
    trafficSystem.addVisitorVehicle(v.group, { desiredSpeed: speed, startDelay: delay });
  }

  // Batch static city meshes by (material, isEntryGate, castShadow, receiveShadow)
  // reducing ~440 individual draw calls down to ~22 batched draw calls without altering geometry or animations.
  const dynamicRoots = new Set([
    doorPivot,
    leftArmPivot,
    rightArmPivot,
    flagMesh,
    ...vehicles,
  ]);
  const isUnderDynamicRoot = (node) => {
    let cur = node;
    while (cur) {
      if (dynamicRoots.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  cityGroup.updateMatrixWorld(true);
  const batches = new Map();
  const staticMeshes = [];
  cityGroup.traverse((child) => {
    if (child.isMesh && !isUnderDynamicRoot(child) && !Array.isArray(child.material)) {
      staticMeshes.push(child);
    }
  });

  const nonShadowMats = new Set([
    mats.iron,
    mats.metalTrim,
    mats.foliageBright,
    ...mats.flowerMats,
  ]);
  for (const mesh of staticMeshes) {
    if (nonShadowMats.has(mesh.material)) {
      mesh.castShadow = false;
    }
    const isGate = mesh.userData && mesh.userData.isEntryGate ? '1' : '0';
    const isElev = mesh.userData && mesh.userData.isElevator ? '1' : '0';
    const isDesk = mesh.userData && mesh.userData.isReceptionDesk ? '1' : '0';
    const cast = mesh.castShadow ? '1' : '0';
    const recv = mesh.receiveShadow ? '1' : '0';
    const key = `${mesh.material.uuid}|${isGate}|${isElev}|${isDesk}|${cast}|${recv}`;
    if (!batches.has(key)) {
      batches.set(key, {
        material: mesh.material,
        isEntryGate: isGate === '1',
        isElevator: isElev === '1',
        isReceptionDesk: isDesk === '1',
        castShadow: cast === '1',
        receiveShadow: recv === '1',
        meshes: [],
      });
    }
    batches.get(key).meshes.push(mesh);
  }

  for (const batch of batches.values()) {
    if (batch.meshes.length < 2) continue;
    const geoms = [];
    for (const m of batch.meshes) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.deleteAttribute('uv');
      g.applyMatrix4(m.matrixWorld);
      geoms.push(g);
      if (m.parent) m.parent.remove(m);
      m.geometry.dispose();
    }
    const merged = mergeGeometries(geoms, false);
    geoms.forEach((g) => g.dispose());
    if (merged) {
      const batchedMesh = new THREE.Mesh(merged, batch.material);
      batchedMesh.castShadow = batch.castShadow;
      batchedMesh.receiveShadow = batch.receiveShadow;
      batchedMesh.matrixAutoUpdate = false;
      batchedMesh.updateMatrix();
      if (batch.isEntryGate) batchedMesh.userData.isEntryGate = true;
      if (batch.isElevator) batchedMesh.userData.isElevator = true;
      if (batch.isReceptionDesk) batchedMesh.userData.isReceptionDesk = true;
      cityGroup.add(batchedMesh);
    }
  }

  const update = (elapsed, nightMix = 0, dt = 0.016, windStrength = 1.0, camPos = null) => {
    uNightMix.value = nightMix;
    mats.civicGlass.envMapIntensity = 0.92 - 0.60 * nightMix;

    const neonIntensity = 0.35 + nightMix * 2.2;
    mats.neonCyan.emissiveIntensity = neonIntensity;
    mats.neonPurple.emissiveIntensity = neonIntensity;
    mats.lampBulb.emissiveIntensity = 0.30 + nightMix * 3.0;
    mats.lobbyWall.emissiveIntensity = 0.20 + nightMix * 0.65;
    mats.ledPanel.emissiveIntensity = 0.95 + nightMix * 1.4;
    mats.headlight.emissiveIntensity = 0.25 + nightMix * 3.2;
    mats.taillight.emissiveIntensity = 0.25 + nightMix * 2.8;

    // Distance-based culling for close-up interior lights & CPU per-vertex flag wave
    const distHero = camPos
      ? Math.hypot(camPos.x - HERO_X, camPos.y - terraceY, camPos.z - (HERO_Z + 1.5))
      : 0;
    const heroLightFade = 1.0 - THREE.MathUtils.smoothstep(distHero, 22, 30);
    lobbyLight.intensity = (1.8 + nightMix * 2.4) * heroLightFade;
    canopyLight.intensity = (0.9 + nightMix * 2.1) * heroLightFade;

    for (const pl of intersectionLights) {
      pl.intensity = nightMix * 3.0;
    }

    // Continuous revolving glass door rotation
    doorPivot.rotation.y = elapsed * 0.72;

    if (distHero < 30) {
      // Continuous vertex wind wave along the courtyard Indian flag scaled by coupled windStrength
      const posAttr = flagGeom.attributes.position;
      const windAmp = 0.65 + windStrength * 0.42;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = flagBasePos[i * 3];
        const by = flagBasePos[i * 3 + 1];
        const flutterAmt = Math.min(1, bx / 0.54) * windAmp;
        const wave =
          Math.sin(elapsed * (3.6 + windStrength * 0.8) - bx * 11.0 + by * 3.0) * 0.045 * flutterAmt +
          Math.cos(elapsed * 2.3 - bx * 6.0) * 0.018 * flutterAmt;
        posAttr.setZ(i, flagBasePos[i * 3 + 2] + wave);
      }
      posAttr.needsUpdate = true;
      flagGeom.computeVertexNormals();
    }

    // Update coordinated traffic simulation (headway, intersection reservation, gate sync & parking)
    trafficSystem.update(dt, nightMix);
  };

  const dispose = () => {
    carGeoms.dispose();
    flagTexture.dispose();
    contactAOTexture.dispose();
    elevatorSignTexture.dispose();
    cityGroup.traverse((child) => {
      if (child.isMesh && child.geometry) child.geometry.dispose();
    });
    Object.values(mats).forEach((m) => {
      if (Array.isArray(m)) m.forEach((sub) => sub.dispose());
      else m.dispose();
    });
    vehicleMaterials.forEach((m) => m.dispose());
  };

  return { group: cityGroup, trafficSystem, update, dispose };
}
