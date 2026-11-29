// Deterministic game simulation. No rendering, no DOM.
// Zombie lawn position `y` is in rows: y < 0 is sidewalk/street, 0..5 is lawn, 5 is the porch.

import { COLS, ROWS, TILE, DOOR_Y, SPAWN_X, STREET, colX, houseOfCol } from './layout.js';
import { PLANTS, ZOMBIES, LEVELS, DOOR_HP, STREET_SPEED_MUL, BREATHER, WAVE_BREAK, WAVE_TIMEOUT, PREP, REFUND_LIVE, MAX_SUBSTEP } from './config.js';

const DOOR_STOP = DOOR_Y - 0.25;
const BLOCK_AHEAD = 0.25;
const EPS = 1e-9;

// physical distance between columns in tiles (driveways make lots farther apart)
const dxT = (a, b) => (colX(a) - colX(b)) / TILE;
const stopY = row => Math.max(row - BLOCK_AHEAD, 0.02);

// a level's par: the most you can spend and still earn three / two stars
export function stars(s) {
  if (s.phase !== 'won') return 0;
  const par = s.level?.par;
  const spent = s.spent ?? (s.startBudget - s.budget);
  if (par) return spent <= par.three + EPS ? 3 : spent <= par.two + EPS ? 2 : 1;
  const r = s.budget / s.startBudget;
  return r >= 0.5 ? 3 : r >= 0.25 ? 2 : 1;
}

// what a wave pays out once it is held (nothing after the last one: the night is over)
export const wavePay = (level, i) => i >= level.waves.length - 1 ? 0 : (level.waves[i].pay ?? level.pay ?? 0);
// everything an evening can put in the player's hands: the starting budget plus every payout
export function totalFunds(level) {
  let t = level.budget;
  for (let i = 0; i < level.waves.length; i++) t += wavePay(level, i);
  return t;
}

export function createSim({ levelIndex = 0, level = LEVELS[levelIndex], rng = Math.random } = {}) {
  const state = {
    phase: 'prep', time: 0,
    budget: level.budget, startBudget: level.budget, spent: 0,
    prepLeft: level.prep ?? PREP,
    waveIndex: -1, waveCount: level.waves.length,
    zombies: [], plants: [], projectiles: [],
    doors: [DOOR_HP, DOOR_HP, DOOR_HP],
    breatherLeft: 0, spawnsLeft: 0,
    level, levelIndex,
  };
  const events = [];
  const emit = e => events.push(e);
  const grid = new Map();
  const key = (c, r) => c * 16 + r;
  let nextId = 1;
  let schedule = [];
  let waveTime = 0, waveHealth = 0, lastSpawnAt = 0;
  let lastCol = -1;

  const over = () => state.phase === 'won' || state.phase === 'lost';
  const alive = z => z.phase !== 'dead';
  const onLawn = z => alive(z) && z.y >= 0 && (z.phase === 'lawn' || z.phase === 'door');

  function canPlace(type, col, row) {
    if (over()) return { ok: false, reason: 'over' };
    if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= COLS || row < 0 || row >= ROWS) return { ok: false, reason: 'bounds' };
    if (!level.plants.includes(type) || !PLANTS[type]) return { ok: false, reason: 'locked' };
    if (grid.has(key(col, row))) return { ok: false, reason: 'occupied' };
    if (state.budget < PLANTS[type].cost) return { ok: false, reason: 'budget' };
    return { ok: true };
  }

  function place(type, col, row) {
    if (!canPlace(type, col, row).ok) return null;
    const def = PLANTS[type];
    const p = { id: nextId++, type, col, row, hp: def.hp, maxHp: def.hp, cooldown: 0, pulse: 0, removed: false };
    state.budget -= def.cost;
    state.spent += def.cost;
    grid.set(key(col, row), p);
    state.plants.push(p);
    emit({ t: 'place', p });
    return p;
  }

  // the shovel: dig a plant up for its whole cost before the night starts, half after
  function refundFor(type) {
    const cost = PLANTS[type].cost;
    return state.phase === 'prep' ? cost : Math.floor(cost * REFUND_LIVE / 5) * 5;
  }
  function dig(col, row) {
    const p = grid.get(key(col, row));
    if (!p || over()) return 0;
    const refund = refundFor(p.type);
    state.budget += refund;
    state.spent -= refund;
    emit({ t: 'dig', p, refund });
    removePlant(p);
    return refund;
  }

  function removePlant(p) {
    if (p.removed) return;
    p.removed = true;
    p.hp = 0;
    grid.delete(key(p.col, p.row));
    state.plants.splice(state.plants.indexOf(p), 1);
    for (const z of state.zombies) if (z.attacking === p.id) z.attacking = null;
    emit({ t: 'pdie', p });
  }

  function spawn(type, col, opts = {}) {
    const def = ZOMBIES[type];
    const lane = opts.lane ?? STREET.laneMin + rng() * (STREET.laneMax - STREET.laneMin);
    const z = {
      id: nextId++, type, col,
      hp: def.hp, maxHp: def.hp, armor: def.armor, maxArmor: def.armor,
      phase: opts.phase ?? 'street',
      x: opts.x ?? SPAWN_X + rng() * 3,
      lane, y: -lane / TILE,
      slow: 1, burn: 0, attacking: null,
      ox: (rng() - 0.5) * 0.6, seed: rng(), doorTimer: 0,
    };
    if (z.phase === 'lawn') { z.x = colX(col); z.y = opts.y ?? 0; }
    state.zombies.push(z);
    emit({ t: 'spawn', z });
    return z;
  }

  // pierce: caustic damage goes straight to the flesh, armour or not
  function damage(z, amount, pierce = false) {
    if (!alive(z) || amount <= 0) return;
    if (z.armor > 0 && !pierce) {
      const a = Math.min(z.armor, amount);
      z.armor -= a;
      amount -= a;
    }
    z.hp -= amount;
    if (z.hp <= 0) kill(z);
  }

  function kill(z) {
    z.phase = 'dead';
    z.hp = 0;
    z.attacking = null;
    emit({ t: 'zdie', z });
    const def = ZOMBIES[z.type];
    if (def.burstDamage) {
      emit({ t: 'burst', z });
      for (const p of [...state.plants]) {
        if (p.removed) continue;
        const d = Math.hypot(dxT(p.col, z.col), p.row + 0.5 - z.y);
        if (d <= def.burstRadius + EPS) {
          p.hp -= def.burstDamage;
          if (p.hp <= 0) removePlant(p);
        }
      }
    }
  }

  function pickCol(cols) {
    const pool = cols ?? [...Array(COLS).keys()];
    let c = pool[Math.floor(rng() * pool.length)];
    if (c === lastCol && pool.length > 1) c = pool[Math.floor(rng() * pool.length)];
    lastCol = c;
    return c;
  }

  function beginWave(i) {
    state.waveIndex = i;
    state.phase = 'wave';
    waveTime = 0;
    schedule = [];
    waveHealth = 0;
    for (const g of level.waves[i].groups) {
      for (let k = 0; k < g.count; k++) schedule.push({ at: (g.delay || 0) + k * g.interval, type: g.type, cols: g.cols });
      waveHealth += (ZOMBIES[g.type].hp + ZOMBIES[g.type].armor) * g.count;
    }
    schedule.sort((a, b) => a.at - b.at);
    lastSpawnAt = schedule.length ? schedule[schedule.length - 1].at : 0;
    state.spawnsLeft = schedule.length;
    emit({ t: 'wave', index: i, huge: !!level.waves[i].huge, last: i === state.waveCount - 1 });
  }

  function startWaves() {
    if (state.phase === 'prep') beginWave(0);
  }

  function callNextWave() {
    if (state.phase === 'breather') beginWave(state.waveIndex + 1);
  }

  // a wave is over for the player: pay out, then either breathe or (timed out) go straight on
  function hold(late) {
    const pay = wavePay(level, state.waveIndex);
    state.budget += pay;
    emit({ t: 'cleared', index: state.waveIndex, pay, late });
    if (late) { beginWave(state.waveIndex + 1); return; }
    state.phase = 'breather';
    state.breatherLeft = BREATHER;
  }

  function lose(house) {
    state.phase = 'lost';
    emit({ t: 'lost', house });
  }

  function stepWaves(dt) {
    if (state.phase === 'prep') {
      state.prepLeft -= dt;
      if (state.prepLeft <= EPS) beginWave(0);
    } else if (state.phase === 'wave') {
      waveTime += dt;
      while (schedule.length && schedule[0].at <= waveTime + EPS) {
        const s = schedule.shift();
        spawn(s.type, pickCol(s.cols));
      }
      state.spawnsLeft = schedule.length;
      if (schedule.length) return;
      const last = state.waveIndex >= state.waveCount - 1;
      let left = 0;
      for (const z of state.zombies) if (alive(z)) left += z.hp + z.armor;
      if (last) {
        if (left <= 0) { state.phase = 'won'; emit({ t: 'won' }); }
      } else if (left <= waveHealth * WAVE_BREAK + EPS) hold(false);
      else if (waveTime >= lastSpawnAt + WAVE_TIMEOUT - EPS) hold(true);
    } else if (state.phase === 'breather') {
      state.breatherLeft -= dt;
      if (state.breatherLeft <= 0) beginWave(state.waveIndex + 1);
    }
  }

  function stepPlants(dt) {
    const lawn = state.zombies.filter(onLawn);
    for (const p of [...state.plants]) {
      if (p.removed) continue;
      const def = PLANTS[p.type];
      const py = p.row + 0.5;
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.pulse = Math.max(0, p.pulse - dt);
      if (p.type === 'bramble') {
        if (p.cooldown > 0) continue;
        // reach is measured from the bush's front edge, so it lashes over a hedge planted in front
        const t = lawn.filter(z => alive(z) && Math.abs(dxT(z.col, p.col)) <= 1 + EPS && z.y >= p.row - def.reach - EPS && z.y <= py + 1.5);
        if (!t.length) continue;
        emit({ t: 'attack', p, targets: t.map(z => z.id) });
        for (const z of t) damage(z, def.damage * (ZOMBIES[z.type].low ? def.lowMul : 1));
        p.cooldown = def.cooldown;
      } else if (p.type === 'burrpod') {
        if (p.cooldown > 0) continue;
        let target = null;
        for (const z of lawn) {
          if (!alive(z) || z.col !== p.col || z.y >= py || py - z.y > def.range) continue;
          if (!target || z.y > target.y) target = z;
        }
        if (!target) continue;
        const proj = { id: nextId++, plant: p.id, col: p.col, fromY: py, target: target.id, ty: target.y, t: 0, flight: def.flight };
        state.projectiles.push(proj);
        emit({ t: 'pod', p, proj });
        p.cooldown = def.cooldown;
      } else if (p.type === 'strangle') {
        let any = false;
        for (const z of lawn) {
          if (!alive(z)) continue;
          if (Math.hypot(dxT(z.col, p.col), z.y - py) > def.radius + EPS) continue;
          any = true;
          z.slow = Math.min(z.slow, def.slow);
          damage(z, def.dps * dt);
        }
        if (any && p.pulse <= 0) {
          emit({ t: 'attack', p, targets: [] });
          p.pulse = 1.2;
        }
      } else if (p.type === 'hogweed') {
        if (p.cooldown > 0) continue;
        const t = lawn.filter(z => alive(z) && Math.abs(dxT(z.col, p.col)) <= 1 + EPS && z.y >= p.row - def.reachRows && z.y <= p.row + 1);
        if (!t.length) continue;
        emit({ t: 'attack', p, targets: t.map(z => z.id) });
        for (const z of t) { damage(z, def.damage, def.caustic); if (alive(z)) z.burn = def.burnTime; }
        p.cooldown = def.cooldown;
      }
    }
  }

  function stepProjectiles(dt) {
    for (const proj of [...state.projectiles]) {
      proj.t += dt;
      const target = state.zombies.find(z => z.id === proj.target);
      if (target && alive(target)) proj.ty = target.y;
      if (proj.t < proj.flight) continue;
      state.projectiles.splice(state.projectiles.indexOf(proj), 1);
      const def = PLANTS.burrpod;
      const iy = proj.ty;
      if (target && alive(target)) damage(target, def.damage);
      for (const z of state.zombies.filter(onLawn)) {
        if (z === target || !alive(z)) continue;
        if (Math.hypot(dxT(z.col, proj.col), z.y - iy) <= def.splashRadius + EPS) damage(z, def.splash);
      }
      emit({ t: 'podHit', col: proj.col, y: iy, proj });
    }
  }

  function stepZombies(dt) {
    for (const z of state.zombies) {
      if (!alive(z)) continue;
      const def = ZOMBIES[z.type];
      if (z.burn > 0) {
        z.burn = Math.max(0, z.burn - dt);
        damage(z, PLANTS.hogweed.burnDps * dt, PLANTS.hogweed.caustic);
        if (!alive(z)) continue;
      }
      const speed = def.speed * z.slow;
      if (z.phase === 'street') {
        z.x -= speed * STREET_SPEED_MUL * dt;
        const tx = colX(z.col);
        if (z.x <= tx) {
          z.x = tx;
          z.phase = 'lawn';
          z.y = -z.lane / TILE;
        }
      } else if (z.phase === 'lawn') {
        if (z.attacking != null) {
          const p = state.plants.find(q => q.id === z.attacking);
          if (!p) { z.attacking = null; }
          else {
            p.hp -= def.dps * dt;
            if (p.hp <= 0) removePlant(p);
            continue;
          }
        }
        let blocker = null;
        for (const p of state.plants) {
          if (p.col === z.col && z.y >= stopY(p.row) - EPS && z.y < p.row + 0.5) { blocker = p; break; }
        }
        if (blocker) {
          z.attacking = blocker.id;
          emit({ t: 'bite', z, p: blocker });
          continue;
        }
        let ny = z.y + (speed / TILE) * dt;
        // don't step past the stopping point of the next plant in this column
        for (const p of state.plants) {
          if (p.col === z.col && z.y < stopY(p.row) && ny > stopY(p.row)) ny = stopY(p.row);
        }
        z.y = ny;
        if (z.y >= DOOR_STOP) {
          z.y = DOOR_STOP;
          z.phase = 'door';
          z.doorTimer = 0;
        }
      } else if (z.phase === 'door') {
        const h = houseOfCol(z.col);
        state.doors[h] = Math.max(0, state.doors[h] - def.dps * dt);
        z.doorTimer -= dt;
        if (z.doorTimer <= 0) {
          emit({ t: 'door', house: h, hp: state.doors[h], z });
          z.doorTimer = 0.7;
        }
        if (state.doors[h] <= 0) { lose(h); return; }
      }
    }
  }

  function substep(dt) {
    state.time += dt;
    stepWaves(dt);
    if (over()) return;
    for (const z of state.zombies) z.slow = 1;
    stepPlants(dt);
    stepProjectiles(dt);
    stepZombies(dt);
    if (state.zombies.some(z => !alive(z))) state.zombies = state.zombies.filter(alive);
    if (state.phase === 'wave' && !schedule.length && !state.zombies.length) stepWaves(0);
  }

  function step(dt) {
    let remaining = dt;
    while (remaining > EPS && !over()) {
      const h = Math.min(MAX_SUBSTEP, remaining);
      substep(h);
      remaining -= h;
    }
  }

  function drainEvents() {
    return events.splice(0, events.length);
  }

  const plantAt = (col, row) => grid.get(key(col, row)) || null;

  return { state, canPlace, place, dig, refundFor, spawn, startWaves, callNextWave, step, drainEvents, plantAt };
}
