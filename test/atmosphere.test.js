import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { twilight, detailBudget } from '../js/atmosphere.js';
import { createOceanSurface } from '../js/oceanSurface.js';

test('dusk peaks halfway through both day and night transitions', () => {
  assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map(twilight), [0, 0.75, 1, 0.75, 0]);
});

test('quality changes reuse ocean geometry and restore detail', () => {
  const scene = new Scene();
  const ocean = createOceanSurface(scene, new Vector3(1, 1, 0), new Vector3(-1, 1, 0));
  const [mesh] = scene.children;
  const original = mesh.geometry;
  for (const level of [0, 1, 2, 3]) {
    const budget = detailBudget(level);
    ocean.setDetail(level, budget.fineWaves);
    assert.equal(mesh.geometry.parameters.widthSegments, [70, 100, 140, 140][level]);
    assert.equal(mesh.material.uniforms.uFineWaves.value, level >= 2);
    assert.ok(budget.grass > 0 && budget.grass <= 1);
  }
  assert.equal(mesh.geometry, original);
  ocean.update(4, 0.5, 1, twilight(0.5));
  assert.equal(mesh.material.uniforms.uDusk.value, 1);
  ocean.dispose();
});
