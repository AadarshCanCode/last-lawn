import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERSONALITIES, newFaceState, stepFace, expression, lidEdges } from '../src/actors/faceExpr.js';
import { PLANTS } from '../src/game/config.js';

const steady = () => 0.5;   // a deterministic stand-in for Math.random

function settled(type, patch = {}, secs = 0.6) {
  const P = PERSONALITIES[type];
  const S = newFaceState();
  S.blinkIn = 99;           // keep blinks out of the comparison
  Object.assign(S, patch);
  for (let t = 0; t < secs; t += 1 / 60) stepFace(P, S, 1 / 60, steady);
  return expression(P, S);
}

test('every defender has a face of its own', () => {
  assert.deepEqual(Object.keys(PERSONALITIES).sort(), Object.keys(PLANTS).sort());
  const irises = new Set(Object.values(PERSONALITIES).map(p => p.iris));
  assert.equal(irises.size, Object.keys(PLANTS).length);
});

test('a blink shuts both eyes and they open again', () => {
  const P = PERSONALITIES.hedge;
  const S = newFaceState();
  S.blinkIn = 0.05;
  let shut = 1;
  for (let t = 0; t < 0.3; t += 1 / 120) { stepFace(P, S, 1 / 120, steady); shut = Math.min(shut, Math.max(...expression(P, S).open)); }
  assert.ok(shut < 0.08, `eyes only closed to ${shut}`);
  for (let t = 0; t < 0.4; t += 1 / 120) stepFace(P, S, 1 / 120, steady);
  const e = expression(P, S);
  assert.ok(e.open[0] > P.lid * 0.9 && e.open[1] > P.lid * 0.9);
});

test('striking narrows the brawler\'s eyes and bares its mouth', () => {
  const rest = settled('bramble');
  const P = PERSONALITIES.bramble, S = newFaceState();
  S.blinkIn = 99;
  stepFace(P, S, 1 / 60, steady);
  S.atk = 1;
  const hit = expression(P, S);
  assert.ok(hit.open[0] < rest.open[0]);
  assert.ok(hit.mouth.open > rest.mouth.open + 0.4);
  assert.ok(hit.slant > rest.slant);
});

test('a hit makes a face wince with worried brows', () => {
  const P = PERSONALITIES.hedge, S = newFaceState();
  S.blinkIn = 99;
  const rest = expression(P, S);
  S.pain = 1;
  const ouch = expression(P, S);
  assert.ok(ouch.open[0] < rest.open[0] - 0.3);
  assert.ok(ouch.slant < rest.slant);
  assert.ok(ouch.mouth.curve < rest.mouth.curve);
});

test('a badly hurt plant looks weary', () => {
  const fresh = settled('hogweed', { hp: 1 });
  const worn = settled('hogweed', { hp: 0.15 });
  assert.ok(worn.open[0] < fresh.open[0]);
});

test('the gunner sights with one eye', () => {
  const e = settled('burrpod');
  assert.ok(e.open[0] < e.open[1] - 0.2);
});

test('the lurker\'s crooked grin widens when it grabs', () => {
  const rest = settled('strangle');
  const P = PERSONALITIES.strangle, S = newFaceState();
  S.blinkIn = 99; S.atk = 1;
  const grab = expression(P, S);
  assert.ok(rest.mouth.smirk > 0.4);
  assert.ok(grab.mouth.smirk > rest.mouth.smirk && grab.mouth.open > rest.mouth.open);
});

test('the dead coming close puts a face on alert', () => {
  const calm = settled('bramble', { alertGoal: 0 }, 1.5);
  const P = PERSONALITIES.bramble, S = newFaceState();
  S.blinkIn = 99; S.alertGoal = 1;
  for (let t = 0; t < 1.5; t += 1 / 60) stepFace(P, S, 1 / 60, steady);
  assert.ok(S.alert > 0.8);
  const e = expression(P, S);
  assert.ok(e.open[0] > calm.open[0] && e.brow[0] > calm.brow[0]);
});

test('hurt and strike flashes fade back to the resting face', () => {
  const rest = settled('burrpod');
  const after = settled('burrpod', { atk: 1, pain: 1 }, 2);
  assert.ok(Math.abs(after.open[1] - rest.open[1]) < 0.02);
  assert.ok(Math.abs(after.mouth.open - rest.mouth.open) < 0.13);   // the gunner keeps chewing
});

test('a dying plant closes its eyes', () => {
  const e = settled('bramble', { dead: 1 });
  assert.ok(e.open[0] < 0.02 && e.open[1] < 0.02);
});

test('expressions stay in range whatever happens at once', () => {
  for (const type of Object.keys(PERSONALITIES)) {
    const e = settled(type, { atk: 1, pain: 1, hp: 0, alertGoal: 1 }, 0.05);
    for (const v of [...e.open, ...e.lower, e.mouth.open, e.mouth.smirk, e.mouth.pucker]) assert.ok(v >= 0 && v <= 1, `${type}: ${v}`);
    assert.ok(e.mouth.curve >= -1 && e.mouth.curve <= 1);
  }
});

// lid edges are heights on the eye's face (-1 bottom .. 1 top); the pupil sits at 0
test('a resting eye, however heavy-lidded, still shows its pupil', () => {
  for (const type of Object.keys(PERSONALITIES)) {
    const E = settled(type);
    for (let i = 0; i < 2; i++) {
      const { up, lo } = lidEdges(E, i);
      assert.ok(up > 0.05, `${type} eye ${i}: upper lid at ${up.toFixed(2)} covers the pupil`);
      assert.ok(lo < -0.3, `${type} eye ${i}: lower lid at ${lo.toFixed(2)} rides too high`);
    }
  }
});

test('a shut eye closes the upper lid onto the lower one', () => {
  const { up, lo } = lidEdges({ open: [0, 0], lower: [0.8, 0.8] }, 0);
  assert.ok(up < lo, `upper ${up} should pass the lower ${lo}`);
});

test('an alarmed eye opens wider than a resting one', () => {
  for (const type of Object.keys(PERSONALITIES)) {
    const rest = lidEdges(settled(type), 1).up;
    const alarmed = lidEdges(settled(type, { alertGoal: 1, alert: 1 }), 1).up;
    assert.ok(alarmed > rest, `${type}: alarmed ${alarmed} vs resting ${rest}`);
  }
});
