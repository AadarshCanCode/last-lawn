import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEEDS, toggleSpeed, normalizeSpeed } from '../src/game/speed.js';
import { whatsNext } from '../src/game/progression.js';

test('speed toggles between normal and one and a half', () => {
  assert.deepEqual(SPEEDS, [1, 1.5]);
  assert.equal(toggleSpeed(1), 1.5);
  assert.equal(toggleSpeed(1.5), 1);
});

test('a stored speed that is not offered falls back to normal', () => {
  assert.equal(normalizeSpeed(1.5), 1.5);
  assert.equal(normalizeSpeed('1.5'), 1.5);
  assert.equal(normalizeSpeed(2), 1);
  assert.equal(normalizeSpeed(undefined), 1);
  assert.equal(normalizeSpeed('fast'), 1);
});

test('winning an evening names the plant and the zombie the next one brings', () => {
  assert.deepEqual(whatsNext(0), { index: 1, name: 'The Off-Ramp', plants: ['bramble'], zombies: ['crawler'] });
  assert.deepEqual(whatsNext(1), { index: 2, name: 'Rush Hour', plants: ['hedge'], zombies: ['runner'] });
  assert.deepEqual(whatsNext(2), { index: 3, name: 'Riot Line', plants: ['hogweed'], zombies: ['riot'] });
  assert.deepEqual(whatsNext(3), { index: 4, name: 'The Herd', plants: ['strangle'], zombies: ['bloater'] });
});

test('the last evening has nothing after it', () => {
  assert.equal(whatsNext(4), null);
  assert.equal(whatsNext(99), null);
});
