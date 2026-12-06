import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProgress, saveResult, markIntroSeen } from '../src/game/save.js';

// A sandboxed frame (the Claude artifact the game is published as) or a private window can
// hand out a storage object whose writes throw. Saving must never break the game over it.
function withStorage(storage, fn) {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  try { fn(); } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had);
    else delete globalThis.localStorage;
  }
}

const refusing = { getItem: () => null, setItem() { throw new Error('SecurityError: storage refused'); } };

test('marking the intro seen does not throw when storage refuses writes', () => {
  withStorage(refusing, () => assert.doesNotThrow(() => markIntroSeen()));
});

test('a won evening still unlocks the next one for this visit when storage refuses writes', () => {
  withStorage(refusing, () => {
    let p;
    assert.doesNotThrow(() => { p = saveResult(0, 3); });
    assert.equal(p.stars[0], 3);
    assert.equal(loadProgress().unlocked, 2);
  });
});
