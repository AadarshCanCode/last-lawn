import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardExposure, BOARD_LIFT } from '../src/camera/exposure.js';

test('the low game cameras keep the tuned exposure', () => {
  assert.equal(boardExposure(1.5), 1);    // a door close-up
  assert.equal(boardExposure(3.3), 1);    // Street
  assert.equal(boardExposure(6), 1);
});

test('the overhead board view is lifted (dusk light barely reaches flat lawns seen from above)', () => {
  assert.equal(boardExposure(29), 1 + BOARD_LIFT);
  assert.equal(boardExposure(40), 1 + BOARD_LIFT);
  assert.ok(BOARD_LIFT > 0.1 && BOARD_LIFT < 0.3);
});

test('a camera move between views changes exposure smoothly, never jumping', () => {
  let prev = boardExposure(3);
  for (let h = 3.1; h <= 30; h += 0.1) {
    const e = boardExposure(h);
    assert.ok(e >= prev, `exposure fell at ${h.toFixed(1)} m`);
    assert.ok(e - prev < 0.01, `exposure jumped at ${h.toFixed(1)} m`);
    prev = e;
  }
});
