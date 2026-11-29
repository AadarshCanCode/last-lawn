// Headless balance check: plays every evening with scripted players across many seeds.
//   node tools/balance.mjs            all levels
//   node tools/balance.mjs 3          just evening 3
// For each level it reports how a careless player does (random full-budget layouts and
// lopsided ones), how a sensible hand-built defence does, and the cheapest layout a
// search can find that wins every seed (the skill ceiling: what a 3-star run costs).
import { createSim, stars } from '../src/game/sim.js';
import { LEVELS, PLANTS } from '../src/game/config.js';
import { COLS, ROWS } from '../src/game/layout.js';
import { pathToFileURL } from 'node:url';

const SEEDS = [11, 23, 37, 41, 59, 67, 73, 89];

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// a layout is a list of [type, col, row, wave] — wave is when the player buys it (0 = before the night)
// reactive: like a player watching the board, plant a bramble in the path of anything that
// is past the middle of a lawn with nothing left in front of it
function react(sim) {
  const s = sim.state;
  for (const z of s.zombies) {
    if (z.phase !== 'lawn' || z.y < 2) continue;
    const ahead = s.plants.some(p => Math.abs(p.col - z.col) <= 1 && p.row + 0.5 > z.y - 1 && (p.type !== 'hedge' || p.col === z.col));
    if (ahead) continue;
    const row = Math.min(4, Math.floor(z.y) + 1);
    if (sim.canPlace('bramble', z.col, row).ok) sim.place('bramble', z.col, row);
  }
}

export { mulberry32, SEEDS };
export function play(levelIndex, layout, seed, { maxTime = 1200, reactive = false } = {}) {
  const sim = createSim({ levelIndex, rng: mulberry32(seed) });
  const pending = [...layout].sort((a, b) => (a[3] || 0) - (b[3] || 0));
  const buy = wave => { while (pending.length && (pending[0][3] || 0) <= wave) { const [t, c, r] = pending.shift(); sim.place(t, c, r); } };
  buy(0);
  sim.startWaves();
  let lastWave = 0, kills = 0;
  while (sim.state.phase !== 'won' && sim.state.phase !== 'lost' && sim.state.time < maxTime) {
    sim.step(0.25);
    for (const e of sim.drainEvents()) if (e.t === 'zdie') kills++;
    if (sim.state.waveIndex > lastWave) { lastWave = sim.state.waveIndex; buy(lastWave); }
    if (reactive) react(sim);
  }
  const s = sim.state;
  const cleared = s.phase === 'won' ? s.waveCount : Math.max(0, s.waveIndex);
  return { won: s.phase === 'won', budget: s.budget, stars: stars(s), time: s.time, minDoor: Math.min(...s.doors), wave: s.waveIndex, cleared, kills, doorSum: s.doors.reduce((a, b) => a + b, 0) };
}

// how close a layout gets: wins first, then waves cleared, then door health left
function fitness(levelIndex, layout, seeds) {
  let f = 0;
  for (const sd of seeds) {
    const r = play(levelIndex, layout, sd);
    // kills, not survival time: a wall of hedges delays the loss without making progress
    f += r.won ? 10000 + r.doorSum : r.cleared * 600 + r.kills * 60 + r.doorSum * 0.2;
  }
  return f / seeds.length;
}

// constructive search: keep adding whichever single plant helps most, then prune
export function buildWinner(levelIndex, r) {
  const level = LEVELS[levelIndex];
  const seeds = SEEDS.slice(0, 4);
  let lay = [], budget = level.budget;
  for (let step = 0; step < 24; step++) {
    if (evaluate(levelIndex, lay).winRate === 1) break;
    let best = null;
    for (const t of level.plants) {
      if (PLANTS[t].cost > budget) continue;
      for (let c = 0; c < COLS; c++) for (let w = 0; w < ROWS; w++) {
        if (lay.some(p => p[1] === c && p[2] === w)) continue;
        const cand = [...lay, [t, c, w, 0]];
        const f = fitness(levelIndex, cand, seeds) - PLANTS[t].cost * 1.5;
        if (!best || f > best.f) best = { f, cand };
      }
    }
    if (!best) break;
    lay = best.cand;
    budget -= PLANTS[lay[lay.length - 1][0]].cost;
  }
  return lay;
}

export function evaluate(levelIndex, layout, seeds = SEEDS, opts = {}) {
  const runs = seeds.map(sd => play(levelIndex, layout, sd, opts));
  const wins = runs.filter(r => r.won);
  return {
    winRate: wins.length / runs.length,
    budget: runs[0].budget,
    stars: wins.length ? Math.min(...wins.map(r => r.stars)) : 0,
    time: runs.reduce((a, r) => a + r.time, 0) / runs.length,
    minDoor: Math.min(...runs.map(r => r.minDoor)),
    lostAtWave: runs.filter(r => !r.won).map(r => r.wave + 1),
  };
}

export const cost = layout => layout.reduce((a, [t]) => a + PLANTS[t].cost, 0);

export function randomLayout(level, r, { cols = null, rows = null } = {}) {
  const out = [], used = new Set();
  let budget = level.budget, fails = 0;
  const cheapest = Math.min(...level.plants.map(t => PLANTS[t].cost));
  while (budget >= cheapest && fails < 60) {
    const t = level.plants[Math.floor(r() * level.plants.length)];
    const c = cols ? cols[Math.floor(r() * cols.length)] : Math.floor(r() * COLS);
    const w = rows ? rows[Math.floor(r() * rows.length)] : Math.floor(r() * ROWS);
    if (PLANTS[t].cost > budget || used.has(c * 8 + w)) { fails++; continue; }
    used.add(c * 8 + w); out.push([t, c, w, 0]); budget -= PLANTS[t].cost;
  }
  return out;
}

// sensible defences a thoughtful first-time player might build (not optimal)
export const CAREFUL = [
  // 1: a bramble in the middle of each lawn, a hedge in front of each
  [['bramble', 1, 1], ['bramble', 4, 1], ['bramble', 7, 1], ['hedge', 1, 0], ['hedge', 4, 0], ['hedge', 7, 0]],
  // 2: same, plus mortars covering the middle lawn and one flank
  [['bramble', 1, 1], ['bramble', 4, 1], ['bramble', 7, 1], ['hedge', 4, 0], ['burrpod', 4, 3], ['burrpod', 1, 3]],
  // 3: brambles, a vine on each lot, hedges in front
  [['bramble', 1, 1], ['bramble', 4, 1], ['bramble', 7, 1], ['strangle', 1, 2], ['strangle', 4, 2], ['strangle', 7, 2], ['hedge', 4, 0]],
  // 4: the hedge-and-bramble front from evening 3, hogweed for the riots in the middle, vines on the flanks
  [['hedge', 1, 0], ['hedge', 4, 0], ['hedge', 7, 0], ['bramble', 1, 1], ['bramble', 4, 1], ['bramble', 7, 1], ['hogweed', 4, 2], ['strangle', 1, 2], ['strangle', 7, 2]],
  // 5: the same front with hogweed behind every lawn
  [['hedge', 1, 0], ['hedge', 4, 0], ['hedge', 7, 0], ['bramble', 1, 1], ['bramble', 4, 1], ['bramble', 7, 1], ['hogweed', 1, 2], ['hogweed', 4, 2], ['hogweed', 7, 2]],
].map(l => l.map(([t, c, r]) => [t, c, r, 0]));

// spend a third of the budget on each lawn, random plants on random tiles (covers every house, no plan)
export function noviceLayout(level, r) {
  const out = [];
  const cheapest = Math.min(...level.plants.map(t => PLANTS[t].cost));
  let left = level.budget;
  for (let lot = 0; lot < 3; lot++) {
    let share = lot === 2 ? left : Math.floor(level.budget / 3), fails = 0;
    while (share >= cheapest && fails < 40) {
      const t = level.plants[Math.floor(r() * level.plants.length)];
      const c = lot * 3 + Math.floor(r() * 3), w = Math.floor(r() * ROWS);
      if (PLANTS[t].cost > share || out.some(p => p[1] === c && p[2] === w)) { fails++; continue; }
      out.push([t, c, w, 0]); share -= PLANTS[t].cost; left -= PLANTS[t].cost;
    }
  }
  return out;
}

// cheapest layout that wins every seed: prune known winners, then hill-climb with moves and swaps
export function cheapestWinner(levelIndex, starts, r, climbs = 140) {
  const level = LEVELS[levelIndex];
  const wins = lay => evaluate(levelIndex, lay).winRate === 1;
  const prune = lay => {
    let improved = true;
    while (improved) {
      improved = false;
      const order = lay.map((p, k) => k).sort((a, b) => PLANTS[lay[b][0]].cost - PLANTS[lay[a][0]].cost || r() - 0.5);
      for (const k of order) {
        const cand = lay.filter((_, j) => j !== k);
        if (wins(cand)) { lay = cand; improved = true; break; }
      }
    }
    return lay;
  };
  let best = null;
  for (const s of starts) {
    if (!wins(s)) continue;
    const lay = prune(s);
    if (!best || cost(lay) < cost(best)) best = lay;
  }
  if (!best) return null;
  for (let i = 0; i < climbs; i++) {
    const cand = best.map(p => [...p]);
    const k = Math.floor(r() * cand.length);
    if (r() < 0.6) { cand[k][1] = Math.floor(r() * COLS); cand[k][2] = Math.floor(r() * ROWS); }
    else {
      const cheaper = level.plants.filter(t => PLANTS[t].cost < PLANTS[cand[k][0]].cost);
      if (!cheaper.length) continue;
      cand[k][0] = cheaper[Math.floor(r() * cheaper.length)];
    }
    if (new Set(cand.map(p => p[1] * 8 + p[2])).size < cand.length) continue;
    if (!wins(cand)) continue;
    const pr = prune(cand);
    if (cost(pr) <= cost(best)) best = pr;
  }
  return { lay: best, ev: evaluate(levelIndex, best) };
}

export function report(which) {
  const pct = v => `${Math.round(v * 100)}%`;

  for (const li of which) {
    const level = LEVELS[li];
    const r = mulberry32(1000 + li);
    console.log(`\n=== Evening ${li + 1}: ${level.name}  (budget $${level.budget}; ${level.plants.join(', ')})`);
    const none = evaluate(li, []);
    console.log(`  no plants          win ${pct(none.winRate)}  lost at wave ${none.lostAtWave.join(',')}`);

    const rnd = [], nov = [], novLays = [];
    for (let i = 0; i < 40; i++) rnd.push(evaluate(li, randomLayout(level, r)));
    for (let i = 0; i < 40; i++) { const l = noviceLayout(level, r); novLays.push(l); nov.push(evaluate(li, l)); }
    const summary = evs => `every-seed ${pct(evs.filter(e => e.winRate === 1).length / evs.length)} of layouts, mean ${pct(evs.reduce((a, e) => a + e.winRate, 0) / evs.length)} of nights`;
    console.log(`  careless (random)  ${summary(rnd)}`);
    console.log(`  novice (per lawn)  ${summary(nov)}`);
    const lop = evaluate(li, randomLayout(level, r, { cols: [0, 1, 2, 3, 4, 5] }));
    console.log(`  lopsided (2 lots)  win ${pct(lop.winRate)}`);
    const front = evaluate(li, randomLayout(level, r, { rows: [3, 4] }));
    console.log(`  porch-huggers      win ${pct(front.winRate)}`);

    const careful = CAREFUL[li].filter(([t]) => level.plants.includes(t));
    const line = (label, ev) => console.log(`  ${label.padEnd(18)} win ${pct(ev.winRate)}  stars ${ev.stars}  left $${ev.budget}  min door ${Math.round(ev.minDoor)}  ~${Math.round(ev.time)} s  ${ev.lostAtWave.length ? 'lost at ' + ev.lostAtWave.join(',') : ''}`);
    line(`careful ($${cost(careful)})`, evaluate(li, careful));
    line('careful + reacts', evaluate(li, careful, SEEDS, { reactive: true }));
    line('novice + reacts', evaluate(li, novLays[0], SEEDS, { reactive: true }));

    const built = buildWinner(li, r);
    line(`greedy ($${cost(built)})`, evaluate(li, built));
    const best = cheapestWinner(li, [built, careful, ...novLays.filter((_, i) => nov[i].winRate === 1)], r);
    if (best) {
      console.log(`  cheapest winner    $${cost(best.lay)} = ${pct(cost(best.lay) / level.budget)} of budget -> ${best.ev.stars} stars, min door ${Math.round(best.ev.minDoor)}, ~${Math.round(best.ev.time)} s`);
      console.log(`                     ${best.lay.map(([t, c, w]) => `${t}@${c},${w}`).join('  ')}`);
    } else console.log('  cheapest winner    none found');
  }

}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) report(process.argv[2] ? [+process.argv[2] - 1] : LEVELS.map((_, i) => i));
