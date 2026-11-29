// The intro (design §7) and the short per-level flyovers, as shot lists.
// Each shot: { dur, enter(api), update(api, t, dt), cleanup(api) }.
import * as THREE from 'three';
import { createZombie } from '../actors/zombieModel.js';
import { createPlant } from '../actors/plantModels.js';
import { LEVELS } from '../game/config.js';
import { LAWN_Y } from '../world/street.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HWY_Y = 7.0;

function fadeIn(api, t, dur = 0.8) { api.R.setFade(Math.min(1, t / dur)); }

export function introShots(api) {
  const { marks, state, audio, hud, world, R } = api;
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  let stepT = 0;
  const footsteps = (dt, at, rate = 0.22, vol = 0.25) => {
    stepT -= dt;
    if (stepT <= 0) { stepT = rate * (0.6 + Math.random() * 0.8); audio.play('step', { at, vol }); }
  };
  let window16 = null, windowMat = null;
  let bramble = null, hedge = null, hero = null;

  return [
    // 1. Aerial: a slow drone drift over the dusk interstate, wrecks and smoke
    {
      dur: 11,
      enter() {
        api.makeHorde(['walker', 'walker', 'walker', 'crawler', 'runner'], 36, 3);
        state.lead = marks.sign - 70; state.speed = 0.72;
        api.dof(false);
        R.setFade(0);
        api.later(1.2, () => hud.caption('Interstate, northbound · 6:52 pm', 4200));
      },
      update(api, t) {
        fadeIn(api, t, 2.5);
        api.rig(t / 11, V(152, 56, -300), V(137, 40, -236), V(107, 5, -226), V(105.5, 7, -168), 42);
      },
    },
    // 2. Ground level: tracking alongside shambling feet on the asphalt
    {
      dur: 9,
      enter() {
        state.lead = marks.sign - 40;
        api.dof(true, 3.2, 0.006, 0.014);
        audio.play('groan', { vol: 0.5, wet: 0.5 });
      },
      update(api, t, dt) {
        api.hordePoint(9, tmp);
        tmp2.set(101.9, HWY_Y + 0.42, tmp.z - 1.5 + t * 0.12);
        api.aim(tmp2, V(105.2, HWY_Y + 0.25, tmp.z + 1.6), 38);
        api.dof(true, 3.4);
        footsteps(dt, tmp2, 0.16, 0.35);
        if (Math.random() < dt * 0.25) audio.play('groan', { at: tmp, vol: 0.35, wet: 0.4 });
      },
    },
    // 3. The lead walker passes under the exit sign
    {
      dur: 10,
      enter() {
        state.lead = marks.sign - 3.6;
        state.speed = 0.62;
        audio.play('hit', { vol: 0.6 });
        api.later(2.6, () => hud.caption('Exit 14 · Alder St', 3600));
      },
      update(api, t, dt) {
        const head = api.horde()[0].m.headWorld(tmp2);
        // west shoulder, ahead of the gantry, easing back as the lead walker files past the burning car
        const cam = V(102.9, HWY_Y + 1.2, marks.signZ + 12.5 + t * 0.14);
        const k = Math.min(1, Math.max(0, (t - 4.5) / 5));
        const e = k * k * (3 - 2 * k);
        const at = V(105.6, HWY_Y + 4.2, marks.signZ).lerp(V(head.x, head.y + 0.05, head.z), e);
        api.aim(cam, at, 40);
        api.dof(true, Math.max(1.5, cam.distanceTo(head)), 0.003, 0.012);
        footsteps(dt, head, 0.55, 0.3);
        if (t > 3 && t - dt <= 3) audio.play('groan', { at: head, vol: 0.6, wet: 0.35, pitch: 0.9 });
      },
    },
    // 4. The off-ramp, from its foot: they crest the curve against the sky and pour down at us
    {
      dur: 10,
      enter() {
        state.lead = marks.street - 19;
        state.speed = 0.9;
        api.dof(true, 16, 0.0016, 0.008);
        audio.play('groan', { vol: 0.4, wet: 1.2, pitch: 0.85 });
      },
      update(api, t) {
        api.rig(t / 10, V(73.8, 1.25, 11.2), V(73.2, 1.15, 10.4), V(86, 3.0, -5), V(83, 2.1, -1), 40);
        api.hordePoint(0, tmp);
        api.dof(true, Math.max(6, api.R.camera.position.distanceTo(tmp)));
      },
    },
    // 5. Alder Street: they turn onto the street; a window goes dark in No. 16
    {
      dur: 10,
      enter() {
        state.lead = marks.streetX(23.5);   // just behind the lens: they walk past us into frame
        state.speed = 0.75;
        api.dof(true, 26, 0.0016, 0.008);
        audio.play('hit', { vol: 0.5 });
        const h = world.houses[2];
        window16 = h.windows.find(w => w.rotation.y === 0 && w.position.y > 3.5 && w.material.emissiveIntensity > 0.5) || null;
        if (window16) windowMat = window16.material;
        api.later(1.4, () => hud.caption('Alder Street', 3400));
      },
      update(api, t) {
        api.rig(t / 10, V(24, 1.7, 10.5), V(21.5, 1.65, 10.2), V(2, 2.8, -6), V(3, 2.6, -6.5), 44);
        // rack focus onto the lead as he walks past the lens toward the houses
        const lead = api.horde()[0].m.root.position;
        api.dof(true, THREE.MathUtils.clamp(api.R.camera.position.distanceTo(lead), 3, 26));
        if (window16 && t > 6.2 && window16.material === windowMat) {
          const dark = windowMat.clone();
          dark.emissiveIntensity = 0;
          window16.material = dark;
          window16.userData.dark = dark;
          audio.play('click', { freq: 380, vol: 0.25 });
        }
      },
      cleanup() {
        if (window16 && windowMat) { window16.userData.dark?.dispose(); window16.material = windowMat; }
      },
    },
    // 6. The lawns: low in the grass of No. 14; the plants stir
    {
      dur: 8,
      enter() {
        state.lead = marks.streetX(2);
        state.speed = 0.75;
        bramble = createPlant('bramble', 0.41);
        bramble.root.position.set(0.25, LAWN_Y, -1.2);
        hedge = createPlant('hedge', 0.6);
        hedge.root.position.set(-2.3, LAWN_Y, -1.3);
        R.scene.add(bramble.root, hedge.root);
        api.extras.push(bramble.root, hedge.root);
        world.lawnGrass.userData.flatten(0.25, -1.2, 0.78, true);
        world.lawnGrass.userData.flatten(-2.3, -1.3, 0.78, true);
        api.dof(true, 2.0, 0.005, 0.014);
        audio.play('rustle', { vol: 0.4 });
      },
      update(api, t, dt) {
        api.rig(t / 8, V(2.6, 0.55, -5.0), V(2.2, 0.6, -4.3), V(-0.4, 0.75, 3), V(0.4, 0.85, 5), 44);
        api.dof(true, 2.4 + t * 0.05);
        bramble.update(dt); hedge.update(dt);
        // the canes stir, as if sensing them
        bramble.inner.rotation.z = Math.sin(t * 2.3) * 0.03 * Math.min(1, t / 3);
        if (t > 4 && t - dt <= 4) { bramble.attack([V(0.1, 0, 0.4)]); audio.play('rustle', { vol: 0.5 }); }
      },
    },
    // 7. First contact: a walker steps onto the grass and the bramble lashes it
    {
      dur: 8,
      enter() {
        state.lead = marks.streetX(-4);
        hero = createZombie('walker', 0.777, { unique: true });
        hero.root.position.set(1.0, 0, 5.2);
        hero.root.rotation.y = Math.PI;
        R.scene.add(hero.root);
        api.extras.push(hero.root);
        api.dof(true, 4, 0.003, 0.01);
      },
      update(api, t, dt) {
        const k = Math.min(1, t / 5.2);
        const z = 5.2 - k * 5.0;
        hero.root.position.set(1.0 - k * 0.6, z < 2.05 ? LAWN_Y : 0, z);
        hero.update(dt, { moving: t < 5.6, speed: 0.6, attacking: t >= 5.6 });
        bramble.update(dt); hedge.update(dt);
        // side-on and low: he crosses the sidewalk from frame left, the canes take him on the right
        api.rig(t / 8, V(4.6, 0.95, 2.4), V(4.2, 0.9, 1.5), V(0.6, 1.0, 2.8), V(0.3, 1.0, 0.6), 40);
        const head = hero.headWorld(tmp);
        api.dof(true, api.R.camera.position.distanceTo(head));
        if (t < 5.2) footsteps(dt, head, 0.7, 0.3);
        if (t > 3.6 && t - dt <= 3.6) audio.play('groan', { at: head, vol: 0.7, wet: 0.3 });
        for (const lashAt of [5.0, 5.8]) {
          if (t > lashAt && t - dt <= lashAt) {
            const local = bramble.inner.worldToLocal(hero.root.position.clone());
            bramble.attack([local]);
            audio.play('whip', { at: head, vol: 0.8 });
            const at = head.clone().setY(head.y - 0.35);
            api.later(0.11, () => { hero.hit(1.2); api.particles.burst('blood', at, 1.5); });
          }
        }
        if (t > 6.6) api.R.setFade(Math.max(0, 1 - (t - 6.6) / 0.15));
        if (t > 6.6 && t - dt <= 6.6) audio.play('hit', { vol: 1 });
      },
      cleanup() {
        world.lawnGrass.userData.flatten(0.25, -1.2, 0.78, false);
        world.lawnGrass.userData.flatten(-2.3, -1.3, 0.78, false);
      },
    },
    // title card on black
    {
      dur: 5,
      enter() {
        R.setFade(0);
        api.hordeVisible(false);
        // clear the lawn (on black) so the glide lands on an empty board
        for (const o of api.extras) o.parent?.remove(o);
        api.extras.length = 0;
        world.lawnGrass.userData.flatten(0.25, -1.2, 0.78, false);
        world.lawnGrass.userData.flatten(-2.3, -1.3, 0.78, false);
        api.later(0.5, () => hud.titlecard(true));
        api.later(4.0, () => hud.titlecard(false));
      },
      update(api) { api.aim(V(0, 34, 24), V(0, 0, -4), 42); },
    },
    // fade up high over the street; main glides into the Tactical view from here
    {
      dur: 1.6,
      update(api, t) { api.aim(V(0, 34 - t * 0.6, 24 - t * 0.8), V(0, 0, -4), 42); api.R.setFade(Math.min(1, t / 1.2)); api.dof(false); api.letterbox(false); },
    },
  ];
}

// ~6 s over the highway showing tonight's horde
export function flyoverShots(api, levelIndex) {
  const { marks, state, hud, R } = api;
  const level = LEVELS[levelIndex];
  const types = [...new Set(level.waves.flatMap(w => w.groups.map(g => g.type)))];
  const count = Math.min(34, 14 + levelIndex * 5);
  return [
    {
      dur: 6.2,
      enter() {
        api.makeHorde(types, count, 11 + levelIndex);
        state.lead = marks.sign - 18; state.speed = 0.8;
        api.dof(true, 24, 0.0012, 0.006);
        R.setFade(0);
        hud.caption(`Evening ${levelIndex + 1} · ${level.name}`, 4600);
        api.audio.play('groan', { vol: 0.35, wet: 1.2 });
      },
      update(api, t) {
        fadeIn(api, t, 0.8);
        // low over the southbound lanes, past the abandoned cars, the horde filing toward the exit sign
        api.rig(t / 6.2, V(120.5, 10.2, -207), V(117.5, 8.6, -193), V(104.8, 7.4, -181), V(104.5, 7.8, -166), 40);
        if (t > 5.6) R.setFade(Math.max(0, 1 - (t - 5.6) / 0.5));
      },
    },
  ];
}
