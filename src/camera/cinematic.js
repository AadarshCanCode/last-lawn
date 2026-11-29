// Shot sequencer for the intro and the per-level flyovers. Drives the camera directly,
// owns a scripted horde that walks the herd path (highway → off-ramp → Alder Street).
import * as THREE from 'three';
import { createZombie } from '../actors/zombieModel.js';
import { introShots, flyoverShots } from './shots.js';

export function createCinematics(ctx) {
  const { R, world, hud, audio } = ctx;
  const cam = R.camera;
  const path = world.path;
  const L = path.getLength();
  const focus = new THREE.Vector3(0, 0, -5);
  const tmpP = new THREE.Vector3(), tmpT = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const extras = [];   // scene objects a shot added (plants, hero zombies) — removed on cleanup
  let horde = [];
  let run = null;

  // arc-length position along the path of the first point that satisfies `pred`
  function sWhere(pred, from = 0) {
    for (let i = Math.floor(from * 4000); i <= 4000; i++) {
      const u = i / 4000;
      if (pred(path.getPointAt(u, tmpP))) return u * L;
    }
    return L;
  }
  const marks = {
    L,
    signZ: world.signZ,
    sign: sWhere(p => p.z >= world.signZ),
    rampTop: sWhere(p => p.z >= -112),
    street: sWhere(p => p.x <= 72.2 && p.z > 0),
  };
  marks.streetX = x => marks.street + (72 - x);   // the last stretch runs straight down Alder Street (-x)

  // ---- the horde ----
  const state = { lead: 0, speed: 0.72 };
  function makeHorde(types, n, seed = 1) {
    clearHorde();
    let a = seed * 9301 + 49297;
    const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const type = i === 0 ? 'walker' : types[Math.floor(rnd() * types.length)];
      const m = createZombie(type, 0.05 + i * 0.0731 + rnd() * 0.01);
      R.scene.add(m.root);
      const row = Math.floor(Math.sqrt(i) * 1.7);
      horde.push({
        m, type,
        back: i === 0 ? 0 : 1.6 + row * 1.45 + rnd() * 1.6,
        lat: i === 0 ? 0 : (rnd() - 0.5) * 2,
        speed: type === 'runner' ? 1.15 : type === 'crawler' ? 0.5 : 0.55 + rnd() * 0.3,
        ph: rnd() * 6.28,
      });
    }
    return horde;
  }
  function clearHorde() {
    for (const z of horde) { R.scene.remove(z.m.root); z.m.dispose(); }
    horde = [];
  }
  function hordeVisible(v) { for (const z of horde) z.m.root.visible = v; }

  // place everyone along the path; the lead sets the pace, stragglers drift in and out,
  // and the crowd parts around the abandoned cars instead of walking through them
  const obstacles = world.obstacles || [];
  function stepHorde(dt, t) {
    state.lead += state.speed * dt;
    for (const z of horde) {
      if (!z.m.root.visible) continue;
      const s = state.lead - z.back + Math.sin(t * 0.21 + z.ph) * 0.6;
      const u = THREE.MathUtils.clamp(s / L, 0, 1);
      path.getPointAt(u, tmpP);
      path.getTangentAt(u, tmpT);
      const tl = Math.hypot(tmpT.x, tmpT.z) || 1, tx = tmpT.x / tl, tz = tmpT.z / tl;
      const nx = tz, nz = -tx;
      const width = tmpP.y > 5 ? 2.5 : tmpP.y > 0.3 ? 1.8 : 2.2;
      let lat = z.lat * width + Math.sin(t * 0.13 + z.ph * 2) * 0.25;
      for (const o of obstacles) {
        const dx = o.x - tmpP.x, dz = o.z - tmpP.z;
        const along = dx * tx + dz * tz;
        if (along * along >= o.r * o.r) continue;
        const side = dx * nx + dz * nz;                 // the car's offset from the path centre
        const clear = Math.sqrt(o.r * o.r - along * along) + 0.3;
        const d = lat - side;
        if (Math.abs(d) >= clear) continue;
        let dir = d >= 0 ? 1 : -1;                       // round on the side they're already on…
        if (Math.abs(side + dir * clear) > width + 1.3) dir = -dir;   // …unless that's the barrier
        lat = side + dir * clear;
      }
      if (z.latS === undefined) z.latS = lat;
      const prev = z.latS;
      z.latS += (lat - z.latS) * Math.min(1, dt * 2.2);
      const dl = dt > 0 ? THREE.MathUtils.clamp((z.latS - prev) / dt, -0.6, 0.6) : 0;
      z.m.root.position.set(tmpP.x + nx * z.latS, tmpP.y, tmpP.z + nz * z.latS);
      const sp = Math.max(0.3, state.speed);
      z.m.root.rotation.y = Math.atan2(tx * sp + nx * dl, tz * sp + nz * dl) + Math.sin(t * 0.4 + z.ph) * 0.12;
      z.m.update(dt, { moving: true, speed: z.speed });
    }
  }
  function hordePoint(back = 0, out = new THREE.Vector3()) {
    const u = THREE.MathUtils.clamp((state.lead - back) / L, 0, 1);
    return path.getPointAt(u, out);
  }

  // ---- camera helpers for shots ----
  const look = new THREE.Vector3();
  const ease = t => t * t * (3 - 2 * t);
  function rig(k, p0, p1, l0, l1, fov) {
    const e = ease(THREE.MathUtils.clamp(k, 0, 1));
    cam.position.lerpVectors(p0, p1, e);
    look.lerpVectors(l0, l1, e);
    cam.lookAt(look);
    if (fov && cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    focus.copy(look);
  }
  function aim(pos, at, fov) {
    cam.position.copy(pos);
    look.copy(at);
    cam.lookAt(look);
    if (fov && cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    focus.copy(look);
  }
  function letterbox(on) {
    const a = cam.aspect;
    R.setCinematic({ letterbox: on ? Math.min(0.28, Math.max(0.12, 1 - a / 2.39)) : 0 });
  }
  function dof(on, focusDist = 10, aperture = 0.0022, maxblur = 0.01) {
    R.setCinematic({ dof: on, focus: focusDist, aperture, maxblur });
  }

  const api = {
    focus, marks, state, horde: () => horde, makeHorde, clearHorde, hordeVisible, hordePoint, rig, aim, letterbox, dof, extras,
    // timers owned by the running sequence (dropped on skip)
    later(sec, fn) { if (run) run.timers.push({ at: run.total + sec, fn }); },
    R, world, hud, audio, particles: ctx.particles,
  };

  function play(shots, from = 0) {
    if (run) finish();   // never leave a replaced sequence's horde and props behind
    return new Promise(resolve => {
      run = { shots, i: -1, t: 0, total: 0, timers: [], resolve };
      hud.caption('');
      hud.titlecard(false);
      hud.skipVisible(true);
      letterbox(true);
      // debug: jump to a later shot, running the earlier shots' setup only
      for (let i = 0; i < from; i++) shots[i].enter?.(api);
      run.timers.length = 0;   // their captions and cues belong to shots we skipped
      run.i = from - 1;
      R.setFade(1);
      next();
    });
  }
  function next() {
    run.i++;
    run.t = 0;
    const s = run.shots[run.i];
    if (!s) return finish();
    s.enter?.(api);
  }
  function finish() {
    if (!run) return;
    const r = run;
    run = null;
    for (const s of r.shots) s.cleanup?.(api);
    for (const o of extras) o.parent?.remove(o);
    extras.length = 0;
    clearHorde();
    hud.caption('');
    hud.titlecard(false);
    letterbox(false);
    dof(false);
    R.setFade(1);
    world.relight();
    r.resolve();
  }

  return {
    focus,
    get active() { return !!run; },
    update(dt) {
      if (!run) return;
      const s = run.shots[run.i];
      run.t += dt;
      s.update?.(api, run.t, dt);
      stepHorde(dt, run.total += dt);
      for (let i = run.timers.length - 1; i >= 0; i--) if (run.timers[i].at <= run.total) { const f = run.timers[i].fn; run.timers.splice(i, 1); f(); if (!run) return; }
      if (run.t >= s.dur) next();
    },
    playIntro(from = 0) { audio.drone(true); return play(introShots(api), from).then(() => audio.drone(false)); },
    playFlyover(levelIndex) { return play(flyoverShots(api, levelIndex)); },
    skip() { if (run) { audio.play('click'); finish(); } },
  };
}
