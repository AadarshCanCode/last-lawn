import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSim, stars, totalFunds } from '../src/game/sim.js';
import { BREATHER, WAVE_TIMEOUT } from '../src/game/config.js';
import { colX } from '../src/game/layout.js';

function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALL = ['bramble', 'hedge', 'burrpod', 'strangle', 'hogweed'];
const level = (o = {}) => ({ id: 0, name: 'Test', budget: 500, plants: ALL, prep: 1e6, waves: [{ groups: [] }], ...o });
const make = (o) => createSim({ level: level(o), rng: seeded(7) });
const run = (sim, seconds, dt = 1 / 30, each) => {
  for (let t = 0; t < seconds; t += dt) { sim.step(dt); if (each) each(); }
};

test('place deducts cost; rejects occupied/budget/locked/bounds and leaves budget unchanged', () => {
  const sim = make({ budget: 100, plants: ['bramble', 'hedge'] });
  assert.ok(sim.place('bramble', 0, 0));
  assert.equal(sim.state.budget, 50);

  assert.equal(sim.canPlace('hedge', 0, 0).reason, 'occupied');
  assert.equal(sim.place('hedge', 0, 0), null);
  assert.equal(sim.canPlace('burrpod', 1, 0).reason, 'locked');
  assert.equal(sim.canPlace('bramble', 9, 0).reason, 'bounds');
  assert.equal(sim.canPlace('bramble', -1, 0).reason, 'bounds');
  assert.equal(sim.canPlace('bramble', 0, 5).reason, 'bounds');
  assert.equal(sim.state.budget, 50);

  assert.ok(sim.place('bramble', 1, 0));
  assert.equal(sim.state.budget, 0);
  assert.equal(sim.canPlace('hedge', 2, 0).reason, 'budget');
  assert.equal(sim.place('hedge', 2, 0), null);
  assert.equal(sim.state.budget, 0);
});

const W = (type, count, interval = 1, delay = 0) => ({ type, count, interval, delay });

test('the first wave comes on its own when the countdown runs out', () => {
  const sim = make({ prep: 5, waves: [{ groups: [W('walker', 1)] }] });
  run(sim, 4.8);
  assert.equal(sim.state.phase, 'prep');
  assert.ok(sim.state.prepLeft > 0 && sim.state.prepLeft < 0.3);
  run(sim, 0.4);
  assert.equal(sim.state.phase, 'wave');
});

test('the next wave comes once the current one is mostly dead, straggler or not', () => {
  const sim = make({ waves: [{ groups: [W('walker', 3, 0.1)] }, { groups: [W('walker', 1)] }] });
  sim.startWaves();
  run(sim, 0.5);
  const [a, b, c] = sim.state.zombies;
  a.hp = 1; b.hp = 1;                       // 132 of 390 left: the wave is broken
  run(sim, 0.1);
  assert.equal(sim.state.phase, 'breather');
  run(sim, BREATHER + 0.2);
  assert.equal(sim.state.waveIndex, 1);
  assert.notEqual(c.phase, 'dead');
});

test('a wave nobody breaks is overtaken by the next one on a timer', () => {
  const sim = make({ waves: [{ groups: [W('walker', 1)] }, { groups: [W('walker', 1)] }] });
  sim.startWaves();
  run(sim, WAVE_TIMEOUT - 1);
  assert.equal(sim.state.waveIndex, 0);
  run(sim, 2);
  assert.equal(sim.state.waveIndex, 1);
});

test('each wave held pays into the budget; a wave can set its own pay', () => {
  const sim = make({ budget: 100, pay: 60, waves: [{ groups: [W('walker', 1)] }, { groups: [W('walker', 1)], pay: 90 }, { groups: [W('walker', 1)] }] });
  sim.startWaves();
  run(sim, 0.2);
  sim.state.zombies[0].hp = 1;
  run(sim, 0.1);
  assert.equal(sim.state.budget, 160);
  assert.ok(sim.drainEvents().some(e => e.t === 'cleared' && e.pay === 60));
  run(sim, BREATHER + 0.3);
  assert.equal(sim.state.waveIndex, 1);
  for (const z of sim.state.zombies) z.hp = 1;
  run(sim, 0.1);
  assert.equal(sim.state.budget, 250);
});

test('the last wave has to be wiped out before the street is safe', () => {
  const sim = make({ waves: [{ groups: [W('walker', 2, 0.1)] }] });
  sim.startWaves();
  run(sim, 0.5);
  sim.state.zombies[0].hp = 1; sim.state.zombies[1].hp = 20;
  run(sim, 1);
  assert.equal(sim.state.phase, 'wave');
});

test('the shovel gives the whole cost back before the night starts', () => {
  const sim = make({ budget: 200 });
  sim.place('burrpod', 4, 2);
  assert.equal(sim.state.budget, 100);
  assert.equal(sim.dig(4, 2), 100);
  assert.equal(sim.state.budget, 200);
  assert.equal(sim.state.spent, 0);
  assert.equal(sim.plantAt(4, 2), null);
});

test('once the night starts the shovel gives half back', () => {
  const sim = make({ budget: 200, waves: [{ groups: [W('walker', 1)] }] });
  sim.place('burrpod', 4, 2);
  sim.startWaves();
  sim.drainEvents();
  assert.equal(sim.dig(4, 2), 50);
  assert.equal(sim.state.budget, 150);
  assert.equal(sim.state.spent, 50);
  const ev = sim.drainEvents().map(e => e.t);
  assert.ok(ev.includes('dig') && ev.includes('pdie'));
  assert.equal(sim.dig(4, 2), 0);
  assert.equal(sim.canPlace('bramble', 4, 2).ok, true);
});

test('the whip reaches over a hedge to the zombie chewing it', () => {
  const sim = make();
  sim.place('hedge', 4, 1);
  sim.place('bramble', 4, 2);
  const z = sim.spawn('walker', 4, { phase: 'lawn', y: 0.2 });
  run(sim, 3);
  assert.ok(z.attacking != null);
  assert.ok(z.hp < z.maxHp);
});

test('the whip reaches 1.5 tiles past the front of its bush and no further', () => {
  const sim = make();
  sim.place('bramble', 4, 3);
  const near = sim.spawn('walker', 4, { phase: 'lawn', y: 1.55 });
  const far = sim.spawn('walker', 5, { phase: 'lawn', y: 1.4 });
  sim.step(1 / 30);
  assert.ok(near.hp < near.maxHp);
  assert.equal(far.hp, far.maxHp);
});

test('zombie walks street then lawn; untouchable while y < 0', () => {
  const sim = make();
  sim.place('bramble', 4, 0);
  const z = sim.spawn('walker', 4);
  assert.equal(z.phase, 'street');
  let hitOffLawn = false, reachedLawn = false;
  run(sim, 80, 1 / 30, () => {
    if (z.phase === 'lawn') reachedLawn = true;
    if (z.y < 0 && z.hp < z.maxHp) hitOffLawn = true;
  });
  assert.ok(reachedLawn);
  assert.equal(hitOffLawn, false);
  assert.ok(z.hp < z.maxHp || z.phase === 'dead');
});

test('zombie stops at a plant and bites it; resumes when plant dies', () => {
  const sim = make();
  const hedge = sim.place('hedge', 4, 2);
  const a = sim.spawn('walker', 4, { phase: 'lawn', y: 0.2 });
  const b = sim.spawn('walker', 4, { phase: 'lawn', y: 0.0 });
  let passed = false;
  run(sim, 90, 1 / 30, () => {
    if (sim.state.plants.includes(hedge) && (a.y > 2 || b.y > 2)) passed = true;
  });
  assert.equal(passed, false, 'nobody walks through a living hedge');
  assert.ok(!sim.state.plants.includes(hedge), 'hedge was eaten');
  assert.equal(a.attacking, null);
  assert.equal(b.attacking, null);
  assert.ok(a.y > 2 && b.y > 2, 'both resumed walking');
});

test('large dt is substepped so zombies cannot tunnel through plants', () => {
  const sim = make();
  sim.place('hedge', 4, 1);
  const z = sim.spawn('walker', 4, { phase: 'lawn', y: 0 });
  sim.step(20);
  assert.ok(z.y < 1, `walker at y=${z.y} passed the hedge`);
  assert.ok(z.attacking !== null);
});

test('riot armor overflow carries into hp', () => {
  const sim = make();
  sim.place('bramble', 4, 1);
  const z = sim.spawn('riot', 4, { phase: 'lawn', y: 0.5 });
  z.armor = 10;
  sim.step(1 / 30);
  assert.equal(z.armor, 0);
  assert.equal(z.hp, z.maxHp - 10);
});

test('bramble reach stops at the driveway', () => {
  const sim = make();
  sim.place('bramble', 2, 1);              // last column of house 0
  const across = sim.spawn('walker', 3, { phase: 'lawn', y: 1.2 }); // first column of house 1
  sim.step(1 / 30);
  assert.equal(across.hp, across.maxHp);
});

test('bloater burst kills nearby plants and frees the tile', () => {
  const sim = make();
  const bramble = sim.place('bramble', 4, 2);
  bramble.hp = 100;
  const z = sim.spawn('bloater', 4, { phase: 'lawn', y: 1.6 });
  z.hp = 1;
  sim.step(1 / 30);
  assert.equal(z.phase, 'dead');
  assert.ok(!sim.state.plants.includes(bramble));
  const ev = sim.drainEvents().map(e => e.t);
  assert.ok(ev.includes('burst'));
  assert.ok(ev.includes('pdie'));
  assert.equal(sim.canPlace('bramble', 4, 2).ok, true);
});

test('burrpod lobs a pod that damages a lawn zombie in its column', () => {
  const sim = make();
  sim.place('burrpod', 6, 3);
  const z = sim.spawn('walker', 6, { phase: 'lawn', y: 0.4 });
  run(sim, 1.5);
  const ev = sim.drainEvents().map(e => e.t);
  assert.ok(ev.includes('pod'));
  assert.ok(ev.includes('podHit'));
  assert.ok(z.hp < z.maxHp);
});

test('stranglevine slows zombies nearby', () => {
  const sim = make();
  sim.place('strangle', 4, 2);
  const slowed = sim.spawn('walker', 4, { phase: 'lawn', y: 1.0 });
  const free = sim.spawn('walker', 1, { phase: 'lawn', y: 1.0 });
  run(sim, 1);
  assert.ok(slowed.y - 1.0 < (free.y - 1.0) * 0.6);
  assert.ok(slowed.hp < slowed.maxHp);
});

test('door breaking loses the level', () => {
  const sim = make();
  sim.spawn('walker', 0, { phase: 'lawn', y: 4.7 });
  sim.state.doors[0] = 10;
  run(sim, 5);
  assert.equal(sim.state.phase, 'lost');
  assert.ok(sim.drainEvents().some(e => e.t === 'lost' && e.house === 0));
  assert.equal(sim.canPlace('bramble', 4, 0).ok, false);
});

test('clearing all waves wins', () => {
  const sim = make({ waves: [{ groups: [{ type: 'walker', count: 2, interval: 2, delay: 0 }] }, { groups: [{ type: 'walker', count: 1, interval: 1, delay: 0 }] }] });
  sim.place('bramble', 1, 2); sim.place('bramble', 4, 2); sim.place('bramble', 7, 2);
  sim.startWaves();
  assert.equal(sim.state.phase, 'wave');
  run(sim, 300, 1 / 20);
  assert.equal(sim.state.phase, 'won');
  assert.equal(stars(sim.state), 3);
});

test('stars thresholds 1/2/3', () => {
  assert.equal(stars({ phase: 'won', budget: 50, startBudget: 100 }), 3);
  assert.equal(stars({ phase: 'won', budget: 25, startBudget: 100 }), 2);
  assert.equal(stars({ phase: 'won', budget: 24, startBudget: 100 }), 1);
  assert.equal(stars({ phase: 'lost', budget: 100, startBudget: 100 }), 0);
});

test('a level with spend limits grades stars by what was spent', () => {
  const par = { three: 280, two: 360 };
  const lvl = { budget: 450, par };
  assert.equal(stars({ phase: 'won', spent: 280, level: lvl }), 3);
  assert.equal(stars({ phase: 'won', spent: 281, level: lvl }), 2);
  assert.equal(stars({ phase: 'won', spent: 360, level: lvl }), 2);
  assert.equal(stars({ phase: 'won', spent: 361, level: lvl }), 1);
  assert.equal(stars({ phase: 'lost', spent: 0, level: lvl }), 0);
});

test('every evening has spend limits inside what it pays out, three stricter than two', async () => {
  const { LEVELS } = await import('../src/game/config.js');
  for (const l of LEVELS) {
    const total = totalFunds(l);
    assert.ok(l.par, `${l.name} has spend limits`);
    assert.ok(l.par.three < l.par.two && l.par.two < total, `${l.name}: ${l.par.three} < ${l.par.two} < ${total}`);
  }
});

test('each evening brings one new plant, starting with the shooter alone', async () => {
  const { LEVELS } = await import('../src/game/config.js');
  assert.deepEqual(LEVELS[0].plants, ['burrpod']);
  for (let i = 1; i < LEVELS.length; i++) {
    const added = LEVELS[i].plants.filter(t => !LEVELS[i - 1].plants.includes(t));
    assert.equal(added.length, 1, `evening ${i + 1} adds ${added}`);
    assert.ok(LEVELS[i - 1].plants.every(t => LEVELS[i].plants.includes(t)));
  }
});

test('every evening ends on its biggest wave, flagged huge', async () => {
  const { LEVELS } = await import('../src/game/config.js');
  const size = w => w.groups.reduce((a, g) => a + g.count, 0);
  for (const l of LEVELS) {
    const last = l.waves[l.waves.length - 1];
    assert.ok(last.huge, `${l.name} ends on a huge wave`);
    assert.ok(l.waves.every(w => size(w) <= size(last)));
  }
});

test('spawned street zombie turns at its column', () => {
  const sim = make();
  const z = sim.spawn('runner', 2);
  run(sim, 60);
  assert.equal(z.x, colX(2));
});

test('crawlers duck under bramble lashes and take reduced damage', () => {
  const sim = make();
  sim.place('bramble', 4, 1);
  const crawler = sim.spawn('crawler', 4, { phase: 'lawn', y: 0.5 });
  const walker = sim.spawn('walker', 3, { phase: 'lawn', y: 0.5 });
  sim.step(1 / 30);
  assert.equal(walker.maxHp - walker.hp, 20);
  assert.ok(Math.abs(crawler.maxHp - crawler.hp - 20 * 0.35) < 1e-9);
});

test('hogweed sap is caustic: it ignores riot armour, hit and burn alike', () => {
  const sim = make();
  sim.place('hogweed', 4, 2);
  const riot = sim.spawn('riot', 4, { phase: 'lawn', y: 1.0 });
  sim.step(1 / 30);
  assert.equal(riot.armor, riot.maxArmor);
  assert.ok(riot.hp <= riot.maxHp - 28 && riot.hp > riot.maxHp - 29);   // the hit, plus this tick of burn
  run(sim, 1);
  assert.equal(riot.armor, riot.maxArmor);
  assert.ok(riot.hp < riot.maxHp - 28 - 5);
});
