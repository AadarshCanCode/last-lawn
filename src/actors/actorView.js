// Mirrors the simulation in 3D: one zombie/plant model per sim entity, pods in flight,
// door damage, blood pools — and turns sim events into animation, particles and sound.
import * as THREE from 'three';
import { createZombie } from './zombieModel.js';
import { createPlant } from './plantModels.js';
import { TILE, colX, tileCenter, houseOfCol, houseCenterX } from '../game/layout.js';
import { ZOMBIES } from '../game/config.js';
import { groundY, LAWN_Y } from '../world/street.js';
import { softSprite } from '../engine/textures.js';

const DOOR_Z = -12.55;      // where a zombie stands to claw at the door
const STEP_Z = -10.25;      // foot of the porch steps
const PORCH_Y = 0.5;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angLerp = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };

export function createActorView(scene, world, { particles, audio, cameras }) {
  const root = new THREE.Group();
  root.name = 'actors';
  scene.add(root);

  const zombies = new Map();   // id -> view
  const plants = new Map();    // id -> view
  const pods = new Map();      // proj id -> view
  const corpses = [];
  const pools = [];
  const timers = [];
  const doorFx = [0, 1, 2].map(() => ({ shake: 0, broken: 0, ajar: 0 }));
  let last = { groan: 0, bite: 0, knock: 0 };
  let clock = 0;

  const later = (sec, fn) => timers.push({ at: clock + sec, fn });

  // ---- shared resources ----
  const podGeo = new THREE.IcosahedronGeometry(0.17, 2);
  {
    const p = podGeo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const ridge = 1 + Math.sin(Math.atan2(v.x, v.z) * 8) * 0.06;
      v.multiplyScalar(ridge); v.y *= 1.2;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    podGeo.computeVertexNormals();
  }
  const podMat = new THREE.MeshStandardMaterial({ color: '#5d5a2c', roughness: 0.55 });
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const poolTex = softSprite('soft');

  // ---- zombies ----
  function addZombie(z) {
    const model = createZombie(z.type, z.seed);
    root.add(model.root);
    const v = {
      id: z.id, type: z.type, model, sim: z,
      pos: new THREE.Vector3(), prev: new THREE.Vector3(), yaw: -Math.PI / 2,
      doorT: 0, doorLat: (z.col % 3 - 1) * 0.55 + (z.seed - 0.5) * 0.7, doorBack: z.seed * 0.5,
      dying: false, burnT: 0, hp: z.hp + z.armor,
    };
    target(v, z, v.pos);
    v.pos.y = groundY(v.pos.x, v.pos.z);
    v.prev.copy(v.pos);
    model.root.position.copy(v.pos);
    model.root.rotation.y = v.yaw;
    zombies.set(z.id, v);
    return v;
  }

  // where the sim says the zombie is, in world space
  function target(v, z, out) {
    if (z.phase === 'street') {
      out.set(z.x, groundY(z.x, z.lane), z.lane);
    } else if (z.phase === 'lawn' || z.phase === 'dead') {
      const wz = -z.y * TILE;
      const k = smooth(z.lane, 1.0, wz); // drift into the column offset while crossing the sidewalk
      const x = colX(z.col) + z.ox * k;
      out.set(x, groundY(x, wz), wz);
    } else if (z.phase === 'door') {
      const cx = houseCenterX(houseOfCol(z.col));
      const sx = colX(z.col) + z.ox, sz = -4.75 * TILE;
      const mx = cx + v.doorLat * 0.9, mz = STEP_Z;
      const ex = cx + v.doorLat * 0.55, ez = DOOR_Z + v.doorBack;
      const t = v.doorT;
      let x, zz;
      if (t < 0.35) { const k = t / 0.35; x = sx + (mx - sx) * k; zz = sz + (mz - sz) * k; }
      else { const k = (t - 0.35) / 0.65; x = mx + (ex - mx) * k; zz = mz + (ez - mz) * k; }
      out.set(x, LAWN_Y + (PORCH_Y - LAWN_Y) * smooth(-10.35, -11.2, zz), zz);
    }
    return out;
  }

  const tv = new THREE.Vector3();
  function syncZombie(v, z, dt) {
    const def = ZOMBIES[z.type];
    if (z.phase === 'door' && v.doorT < 1) v.doorT = Math.min(1, v.doorT + dt * Math.max(0.9, def.speed * 1.6) / 4.2);
    target(v, z, tv);
    const yTarget = tv.y;
    v.prev.copy(v.pos);
    v.pos.x = tv.x; v.pos.z = tv.z;
    v.pos.y += (yTarget - v.pos.y) * Math.min(1, dt * 9);
    const dx = v.pos.x - v.prev.x, dz = v.pos.z - v.prev.z;
    const moved = Math.hypot(dx, dz);
    const attacking = z.attacking != null || (z.phase === 'door' && v.doorT >= 1);
    let goalYaw = v.yaw;
    if (attacking) goalYaw = Math.PI;
    else if (moved > dt * 0.05) goalYaw = Math.atan2(dx, dz);
    v.yaw = angLerp(v.yaw, goalYaw, Math.min(1, dt * 4));
    const m = v.model;
    m.root.position.copy(v.pos);
    m.root.rotation.y = v.yaw;
    const speed = def.speed * z.slow * (z.phase === 'street' ? 1.6 : 1);
    m.update(dt, { moving: !attacking, speed, attacking, high: z.phase === 'door' });
    // burning sap
    if (z.burn > 0) {
      v.burnT -= dt;
      if (v.burnT <= 0) { v.burnT = 0.07; particles.burst('burn', v.pos); }
    }
    // armor or flesh feedback on damage we didn't get an event for (burn, roots)
    const hp = z.hp + z.armor;
    if (hp < v.hp - 6) { v.hp = hp; m.hit(0.25); }
  }

  function chest(v, out = new THREE.Vector3()) {
    v.model.headWorld(out);
    out.y -= v.type === 'crawler' ? 0.05 : 0.38;
    return out;
  }

  function hitZombie(id, power, kind = 'blood') {
    const v = zombies.get(id);
    if (!v) return;
    v.model.hit(power);
    const p = chest(v);
    if (v.sim.armor > 0) {
      particles.burst('dust', p, 0.4);
      audio.play('clank', { at: p, vol: 0.4 });
    } else if (kind === 'blood') particles.burst('blood', p, power);
  }

  function killZombie(id) {
    const v = zombies.get(id);
    if (!v || v.dying) return;
    v.dying = true;
    zombies.delete(id);
    // keep the last pose position; collapse, rest, then sink away
    v.model.die().then(() => { v.restT = 3.5; });
    corpses.push(v);
    later(0.6, () => addPool(v.pos, v.type === 'bloater' ? 1.6 : 0.8 + Math.random() * 0.5));
    if (Math.random() < 0.5) audio.play('groan', { at: v.pos, vol: 0.25, pitch: 0.7 });
  }

  function addPool(p, size) {
    const mat = new THREE.MeshStandardMaterial({
      color: '#3d0705', map: poolTex, transparent: true, opacity: 0.0, roughness: 0.25, metalness: 0.1,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const m = new THREE.Mesh(poolGeo, mat);
    m.position.set(p.x + (Math.random() - 0.5) * 0.3, groundY(p.x, p.z) + 0.012, p.z + (Math.random() - 0.5) * 0.3);
    m.rotation.y = Math.random() * 6.28;
    m.scale.set(size * (0.8 + Math.random() * 0.5), 1, size);
    m.receiveShadow = true;
    m.renderOrder = 2;
    root.add(m);
    pools.push({ m, t: 0, grow: size });
    if (pools.length > 40) { const o = pools.shift(); root.remove(o.m); o.m.material.dispose(); }
  }

  // ---- plants ----
  function addPlant(p) {
    const model = createPlant(p.type, Math.random());
    const slot = new THREE.Group();
    const c = tileCenter(p.col, p.row);
    slot.position.set(c.x + (Math.random() - 0.5) * 0.15, LAWN_Y, c.z + (Math.random() - 0.5) * 0.15);
    slot.rotation.y = (Math.random() - 0.5) * 0.5;
    slot.add(model.root);
    slot.scale.setScalar(0.05);
    root.add(slot);
    const v = { id: p.id, type: p.type, model, slot, sim: p, grow: 0, hp: p.hp, hurtT: 0, dying: false, x: c.x, z: c.z };
    plants.set(p.id, v);
    world.lawnGrass.userData.flatten(c.x, c.z, 0.78, true);
    particles.burst('soil', slot.position);
    audio.play('dig', { at: slot.position });
    return v;
  }

  function removePlant(id) {
    const v = plants.get(id);
    if (!v || v.dying) return;
    v.dying = true;
    plants.delete(id);
    particles.burst('leaves', v.slot.position);
    particles.burst('soil', v.slot.position);
    audio.play('rustle', { at: v.slot.position, vol: 0.5 });
    v.model.die().then(() => {
      root.remove(v.slot);
      world.lawnGrass.userData.flatten(v.x, v.z, 0.78, false);
    });
    corpses.push(v);
  }

  function syncPlant(v, dt) {
    if (v.grow < 1) {
      v.grow = Math.min(1, v.grow + dt / 0.55);
      const g = v.grow;
      const s = 1 - Math.pow(1 - g, 3) + Math.sin(g * Math.PI) * 0.12;
      v.slot.scale.set(s, s, s);
    }
    v.hurtT -= dt;
    if (v.sim.hp < v.hp - 1 && v.hurtT <= 0) {
      v.hp = v.sim.hp;
      v.hurtT = 0.32;
      v.model.hurt(v.sim.hp / v.sim.maxHp);
      if (Math.random() < 0.5) particles.burst('leaves', v.slot.position);
    }
    // the face watches the nearest of the dead, and gets more alarmed the closer it comes
    let best = null, bd = Infinity;
    for (const z of zombies.values()) {
      const d = (z.pos.x - v.x) ** 2 + (z.pos.z - v.z) ** 2;
      if (d < bd) { bd = d; best = z; }
    }
    const dist = Math.sqrt(bd);
    if (best && dist < 7 * TILE) {
      lookAt.set(best.pos.x, best.pos.y + (best.type === 'crawler' ? 0.45 : 1.5), best.pos.z);
      v.model.sense(lookAt, Math.max(0, Math.min(1, 1 - (dist - TILE) / (4 * TILE))));
    } else v.model.sense(null, 0);
    v.model.update(dt);
  }
  const lookAt = new THREE.Vector3();

  const lv = new THREE.Vector3();
  function localTargets(v, ids) {
    v.slot.updateMatrixWorld(true);
    const out = [];
    for (const id of ids) {
      const z = zombies.get(id);
      if (!z) continue;
      lv.set(z.pos.x, LAWN_Y, z.pos.z);
      out.push(v.model.inner.worldToLocal(lv.clone()));
    }
    return out;
  }

  // ---- pods in flight ----
  function addPod(proj, plantView) {
    const m = new THREE.Mesh(podGeo, podMat);
    m.castShadow = true;
    const from = plantView?.model.muzzle ? plantView.model.muzzle(new THREE.Vector3()) : new THREE.Vector3(colX(proj.col), 1.2, -proj.fromY * TILE);
    m.position.copy(from);
    root.add(m);
    pods.set(proj.id, { m, from, to: new THREE.Vector3(), proj, t: 0, spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0) });
  }

  function syncPods(dt) {
    for (const p of pods.values()) {
      p.t += dt;
      const z = zombies.get(p.proj.target);
      if (z) p.to.set(z.pos.x, LAWN_Y + 0.4, z.pos.z);
      else p.to.set(colX(p.proj.col), LAWN_Y + 0.2, -p.proj.ty * TILE);
      const k = Math.min(1, p.t / p.proj.flight);
      p.m.position.lerpVectors(p.from, p.to, k);
      p.m.position.y += Math.sin(Math.PI * k) * (1.6 + p.from.distanceTo(p.to) * 0.18);
      p.m.rotation.x += p.spin.x * dt; p.m.rotation.y += p.spin.y * dt;
    }
  }

  function podHit(e) {
    const p = pods.get(e.proj.id);
    const at = new THREE.Vector3(colX(e.col), LAWN_Y + 0.15, -e.y * TILE);
    if (p) { at.copy(p.m.position); at.y = Math.max(LAWN_Y + 0.1, at.y); root.remove(p.m); pods.delete(e.proj.id); }
    particles.burst('pod', at);
    audio.play('boom', { at, vol: 0.55 });
    cameras?.shake(0.12);
    hitZombie(e.proj.target, 1.0);
    for (const v of zombies.values()) {
      if (v.id !== e.proj.target && v.pos.distanceTo(at) < 0.9 * TILE) v.model.hit(0.5);
    }
  }

  // ---- doors ----
  function doorPos(h, out = new THREE.Vector3()) {
    return out.set(houseCenterX(h), PORCH_Y + 1.0, -13.0);
  }

  function syncDoors(state, dt) {
    for (let h = 0; h < 3; h++) {
      const f = doorFx[h];
      const pivot = world.doors[h];
      const k = 1 - state.doors[h] / 400;
      f.ajar += ((k * 0.22) - f.ajar) * Math.min(1, dt * 3);
      f.shake = Math.max(0, f.shake - dt * 3);
      if (f.broken > 0) {
        f.broken = Math.min(1, f.broken + dt * 1.6);
        const e = 1 - Math.pow(1 - f.broken, 3);
        pivot.rotation.set(-e * 0.25, 1.45 * e + 0.22 * (1 - e), 0);
        pivot.position.y = 0.5 - e * 0.08;
      } else {
        pivot.rotation.set(0, f.ajar + Math.sin(clock * 47 + h) * 0.05 * f.shake, Math.sin(clock * 31) * 0.01 * f.shake);
      }
    }
  }

  // ---- public ----
  function sync(state, dt) {
    clock += dt;
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= clock) { const t = timers[i]; timers.splice(i, 1); t.fn(); }
    const seen = new Set();
    for (const z of state.zombies) {
      if (z.phase === 'dead') continue;
      seen.add(z.id);
      const v = zombies.get(z.id) || addZombie(z);
      syncZombie(v, z, dt);
    }
    for (const id of [...zombies.keys()]) if (!seen.has(id)) killZombie(id);
    for (const p of state.plants) {
      const v = plants.get(p.id) || addPlant(p);
      syncPlant(v, dt);
    }
    for (const id of [...plants.keys()]) if (!state.plants.some(p => p.id === id)) removePlant(id);
    syncPods(dt);
    for (const id of [...pods.keys()]) if (!state.projectiles.some(p => p.id === id)) { root.remove(pods.get(id).m); pods.delete(id); }
    // the dead: zombies collapse, rest, then sink; plants wither
    for (let i = corpses.length - 1; i >= 0; i--) {
      const c = corpses[i];
      if (c.slot) { c.model.update(dt); if (!c.slot.parent) corpses.splice(i, 1); continue; }
      c.model.update(dt, {});
      if (c.restT !== undefined) {
        c.restT -= dt;
        if (c.restT < 0) {
          c.model.root.position.y -= dt * 0.35;
          if (c.restT < -2.2) { root.remove(c.model.root); c.model.dispose(); corpses.splice(i, 1); }
        }
      }
    }
    for (let i = pools.length - 1; i >= 0; i--) {
      const p = pools[i];
      p.t += dt;
      p.m.material.opacity = Math.min(0.85, p.t * 0.5) * (p.t > 40 ? Math.max(0, 1 - (p.t - 40) / 10) : 1);
      if (p.t > 50) { root.remove(p.m); p.m.material.dispose(); pools.splice(i, 1); }
    }
    syncDoors(state, dt);
    audio.crowd(Math.min(1, zombies.size / 14));
  }

  function handle(events) {
    for (const e of events) {
      switch (e.t) {
        case 'place': if (!plants.has(e.p.id)) addPlant(e.p); break;
        case 'pdie': removePlant(e.p.id); break;
        case 'spawn':
          if (clock - last.groan > 1.6 && Math.random() < 0.6) { last.groan = clock; later(0.5 + Math.random(), () => audio.play('groan', { at: new THREE.Vector3(e.z.x, 1.5, e.z.lane), vol: 0.35 })); }
          break;
        case 'zdie': killZombie(e.z.id); break;
        case 'burst': {
          const v = zombies.get(e.z.id) || corpses.find(c => c.id === e.z.id);
          const at = v ? v.pos.clone().setY(LAWN_Y + 0.8) : new THREE.Vector3(colX(e.z.col), 0.9, -e.z.y * TILE);
          particles.burst('gas', at);
          audio.play('splat', { at, vol: 1 });
          cameras?.shake(0.4);
          break;
        }
        case 'attack': {
          const v = plants.get(e.p.id);
          if (!v) break;
          if (e.p.type === 'bramble') {
            v.model.attack(localTargets(v, e.targets));
            audio.play('whip', { at: v.slot.position, vol: 0.55 });
            for (const id of e.targets) later(0.1 + Math.random() * 0.08, () => hitZombie(id, 0.8));
          } else if (e.p.type === 'strangle') {
            const near = [];
            for (const z of zombies.values()) {
              if (z.sim.phase !== 'street' && z.sim.y >= 0 && Math.hypot(z.pos.x - v.x, z.pos.z - v.z) <= 1.6 * TILE) near.push(z.id);
            }
            v.model.attack(localTargets(v, near));
            audio.play('roots', { at: v.slot.position, vol: 0.5 });
            for (const id of near) {
              const z = zombies.get(id);
              particles.burst('soil', z.pos);
              z.model.hit(0.3);
            }
          } else if (e.p.type === 'hogweed') {
            v.model.attack();
            const m = v.model.muzzle(new THREE.Vector3());
            const dir = new THREE.Vector3(0, -0.28, 1).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), v.slot.rotation.y * 0.3);
            particles.burst('sap', m, dir);
            audio.play('hiss', { at: m, vol: 0.55 });
            for (const id of e.targets) later(0.28, () => hitZombie(id, 0.6, 'sap'));
          }
          break;
        }
        case 'pod': {
          const v = plants.get(e.p.id);
          if (v) v.model.attack();
          later(0.12, () => {
            addPod(e.proj, plants.get(e.p.id));
            audio.play('thump', { at: v?.slot.position, vol: 0.6 });
          });
          break;
        }
        case 'podHit': podHit(e); break;
        case 'bite': {
          const v = plants.get(e.p.id);
          if (v) { v.model.hurt(v.sim.hp / v.sim.maxHp); particles.burst('leaves', v.slot.position); }
          if (clock - last.bite > 0.8) { last.bite = clock; const z = zombies.get(e.z.id); if (z) audio.play('groan', { at: z.pos, vol: 0.4, wet: 0.3 }); }
          break;
        }
        case 'door': {
          doorFx[e.house].shake = 1;
          const at = doorPos(e.house);
          particles.burst('splinter', at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, 0.15)));
          if (clock - last.knock > 0.25) { last.knock = clock; audio.play('knock', { at, vol: 0.7 }); }
          break;
        }
        case 'lost': {
          doorFx[e.house].broken = 0.01;
          const at = doorPos(e.house);
          for (let i = 0; i < 3; i++) particles.burst('splinter', at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.2, 0.2)));
          particles.burst('dust', at.clone().setY(0.6), 2);
          audio.play('crash', { at, vol: 1 });
          cameras?.shake(0.6);
          break;
        }
        default: break;
      }
    }
  }

  function clear() {
    for (const v of zombies.values()) { root.remove(v.model.root); v.model.dispose(); }
    for (const v of plants.values()) { root.remove(v.slot); world.lawnGrass.userData.flatten(v.x, v.z, 0.78, false); }
    for (const c of corpses) {
      if (c.slot) { root.remove(c.slot); world.lawnGrass.userData.flatten(c.x, c.z, 0.78, false); }
      else { root.remove(c.model.root); c.model.dispose(); }
    }
    for (const p of pods.values()) root.remove(p.m);
    for (const p of pools) { root.remove(p.m); p.m.material.dispose(); }
    zombies.clear(); plants.clear(); pods.clear();
    corpses.length = 0; pools.length = 0; timers.length = 0;
    for (let h = 0; h < 3; h++) {
      Object.assign(doorFx[h], { shake: 0, broken: 0, ajar: 0 });
      world.doors[h].rotation.set(0, 0, 0);
      world.doors[h].position.y = 0.5;
    }
  }

  return {
    root, sync, handle, clear, doorPos,
    zombieViews: zombies, plantViews: plants,
    get count() { return zombies.size; },
  };
}
