import test from 'node:test';
import assert from 'node:assert/strict';
import { qualityController } from '../js/performance.ts';

test('isolated stalls do not reduce quality', () => {
  const vote = qualityController(2);
  assert.deepEqual([12,60,20,22].map(vote), [2,2,2,1]);
});

test('recovery requires six consecutive fast windows', () => {
  const vote = qualityController(0);
  assert.deepEqual([60,60,30,60,60,60,60,60,60].map(vote), [0,0,0,0,0,0,0,0,1]);
});

test('levels stay within preset bounds', () => {
  const vote = qualityController(2);
  for (let i = 0; i < 20; i++) vote(120);
  assert.equal(vote(120), 3);
  for (let i = 0; i < 20; i++) vote(10);
  assert.equal(vote(10), 0);
});
