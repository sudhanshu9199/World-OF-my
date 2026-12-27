import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

import FONT_URL from 'three/examples/fonts/helvetiker_bold.typeface.json?url';

/**
 * Watertight adaptive edge-split subdivision for an indexed BufferGeometry.
 * Splits only edges longer than maxEdgeLength so flat caps gain dense vertices
 * without bloating already-dense bevels, and produces zero T-junctions.
 */
function subdivideLargeEdges(geometry, maxEdgeLength = 0.14, passes = 3) {
  let geom = geometry;

  for (let pass = 0; pass < passes; pass++) {
    const posAttr = geom.attributes.position;
    const indexAttr = geom.index;
    if (!indexAttr) break;

    const positions = Array.from(posAttr.array);
    const indices = indexAttr.array;
    const edgeMidpoints = new Map();

    const getMidpoint = (a, b) => {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = `${lo}_${hi}`;
      if (edgeMidpoints.has(key)) return edgeMidpoints.get(key);

      const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
      const bx = positions[b * 3], by = positions[b * 3 + 1], bz = positions[b * 3 + 2];
      const dx = bx - ax, dy = by - ay, dz = bz - az;

      if (dx * dx + dy * dy + dz * dz <= maxEdgeLength * maxEdgeLength) {
        return -1;
      }

      const midIndex = positions.length / 3;
      positions.push((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      edgeMidpoints.set(key, midIndex);
      return midIndex;
    };

    const newIndices = [];
    for (let i = 0; i < indices.length; i += 3) {
      const i0 = indices[i];
      const i1 = indices[i + 1];
      const i2 = indices[i + 2];

      const m01 = getMidpoint(i0, i1);
      const m12 = getMidpoint(i1, i2);
      const m20 = getMidpoint(i2, i0);

      const mask = (m01 >= 0 ? 1 : 0) | (m12 >= 0 ? 2 : 0) | (m20 >= 0 ? 4 : 0);

      switch (mask) {
        case 0:
          newIndices.push(i0, i1, i2);
          break;
        case 1:
          newIndices.push(i0, m01, i2, m01, i1, i2);
          break;
        case 2:
          newIndices.push(i0, i1, m12, i0, m12, i2);
          break;
        case 4:
          newIndices.push(i0, i1, m20, m20, i1, i2);
          break;
        case 3:
          newIndices.push(i0, m01, i2, m01, i1, m12, m01, m12, i2);
          break;
        case 5:
          newIndices.push(i0, m01, m20, m01, i1, i2, m01, i2, m20);
          break;
        case 6:
          newIndices.push(i0, i1, m12, i0, m12, m20, m20, m12, i2);
          break;
        case 7:
          newIndices.push(
            i0, m01, m20,
            m01, i1, m12,
            m20, m12, i2,
            m01, m12, m20
          );
          break;
      }
    }

    if (edgeMidpoints.size === 0) break;

    const nextGeom = new THREE.BufferGeometry();
    nextGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    nextGeom.setIndex(newIndices);
    geom.dispose();
    geom = nextGeom;
  }

  return geom;
}

/**
 * Applies Taubin smoothing (alternating positive/negative Laplacian steps)
 * to round sharp corners into soft organic surfaces without shrinking volume.
 */
function applyTaubinSmoothing(geometry, iterations = 4, lambda = 0.42, mu = -0.40) {
  const posAttr = geometry.attributes.position;
  const indexAttr = geometry.index;
  if (!indexAttr) return;

  const vertexCount = posAttr.count;
  const neighbors = Array.from({ length: vertexCount }, () => new Set());
  const indices = indexAttr.array;

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    neighbors[a].add(b).add(c);
    neighbors[b].add(a).add(c);
    neighbors[c].add(a).add(b);
  }

  const pos = posAttr.array;
  const scratch = new Float32Array(pos.length);

  const laplacianStep = (weight) => {
    for (let v = 0; v < vertexCount; v++) {
      const nbrs = neighbors[v];
      if (nbrs.size === 0) {
        scratch[v * 3] = pos[v * 3];
        scratch[v * 3 + 1] = pos[v * 3 + 1];
        scratch[v * 3 + 2] = pos[v * 3 + 2];
        continue;
      }

      let ax = 0, ay = 0, az = 0;
      for (const n of nbrs) {
        ax += pos[n * 3];
        ay += pos[n * 3 + 1];
        az += pos[n * 3 + 2];
      }
      const inv = 1 / nbrs.size;
      const vx = pos[v * 3];
      const vy = pos[v * 3 + 1];
      const vz = pos[v * 3 + 2];

      scratch[v * 3] = vx + weight * (ax * inv - vx);
      scratch[v * 3 + 1] = vy + weight * (ay * inv - vy);
      scratch[v * 3 + 2] = vz + weight * (az * inv - vz);
    }
    pos.set(scratch);
  };

  for (let iter = 0; iter < iterations; iter++) {
    laplacianStep(lambda);
    laplacianStep(mu);
  }

  posAttr.needsUpdate = true;
}

/**
 * Inflates vertices gently along smooth normals, giving flat faces a plump,
 * pillowy gelatin dome.
 */
function applyPillowInflation(geometry, amount = 0.032) {
  geometry.computeVertexNormals();
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;

  for (let i = 0; i < pos.count; i++) {
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    const frontWeight = 0.45 + 0.55 * Math.abs(nz);
    const offset = amount * frontWeight;

    pos.setXYZ(
      i,
      pos.getX(i) + nx * offset,
      pos.getY(i) + ny * offset,
      pos.getZ(i) + nz * offset
    );
  }

  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

/**
 * Loads the typeface font and builds inflated, organic 3D letter geometries
 * for the word "SUDHANSHU", centered at the world origin.
 */
export async function buildJellyWordGeometries(word = 'SUDHANSHU', compact = false) {
  const loader = new FontLoader();
  const font = await new Promise((resolve, reject) => {
    loader.load(FONT_URL, resolve, undefined, reject);
  });

  const letterSpacing = 0.16;
  const rawLetters = [];
  let totalWidth = 0;

  for (let i = 0; i < word.length; i++) {
    const char = word[i];
    const existing = rawLetters.find(letter => letter.char === char);
    if (existing) {
      rawLetters.push({ ...existing, index: i });
      totalWidth += existing.width + (i < word.length - 1 ? letterSpacing : 0);
      continue;
    }
    const baseGeom = new TextGeometry(char, {
      font,
      size: 1.38,
      depth: 0.46,
      curveSegments: compact ? 6 : 22,
      bevelEnabled: true,
      bevelThickness: 0.25,
      bevelSize: 0.14,
      bevelOffset: 0.015,
      bevelSegments: compact ? 3 : 12,
    });

    // Weld duplicate vertices for watertight subdivision & smoothing
    baseGeom.deleteAttribute('normal');
    baseGeom.deleteAttribute('uv');
    const welded = mergeVertices(baseGeom, 1e-4);
    baseGeom.dispose();

    const subdivided = subdivideLargeEdges(welded, compact ? .32 : .11, compact ? 1 : 4);
    applyTaubinSmoothing(subdivided, 4, 0.42, -0.40);
    applyPillowInflation(subdivided, 0.036);
    // Final smoothing pass melts away any triangulation creases into a glass-smooth surface
    applyTaubinSmoothing(subdivided, 3, 0.38, -0.36);
    subdivided.computeVertexNormals();

    subdivided.computeBoundingBox();
    const box = subdivided.boundingBox;
    const width = box.max.x - box.min.x;
    const height = box.max.y - box.min.y;
    const centerX = (box.min.x + box.max.x) * 0.5;
    const centerY = (box.min.y + box.max.y) * 0.5;
    const centerZ = (box.min.z + box.max.z) * 0.5;

    // Center each letter geometry around its own origin for clean local deformation
    subdivided.translate(-centerX, -centerY, -centerZ);
    subdivided.computeBoundingBox();

    rawLetters.push({
      char,
      index: i,
      geometry: subdivided,
      width,
      height,
    });

    totalWidth += width + (i < word.length - 1 ? letterSpacing : 0);
  }

  // Compute centered X positions for each letter across the word
  let cursorX = -totalWidth * 0.5;
  for (const item of rawLetters) {
    item.x = cursorX + item.width * 0.5;
    cursorX += item.width + letterSpacing;
  }

  return {
    letters: rawLetters,
    totalWidth,
    maxHeight: Math.max(...rawLetters.map((l) => l.height)),
  };
}
