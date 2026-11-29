import * as THREE from 'three';
import { createRenderer } from './engine/renderer.js';
import { createEnvironment } from './world/environment.js';
import { buildWorld, LAWN_Y } from './world/index.js';
import { createParticles } from './fx/particles.js';
import { createAudio } from './fx/audio.js';
import { createGameCameras } from './camera/gameCameras.js';
import { boardExposure } from './camera/exposure.js';
import { createActorView } from './actors/actorView.js';
import { createZombie, createResident, prebuildZombies, ZOMBIE_VARIANTS } from './actors/zombieModel.js';
import { createGhost, createPlant, renderPlantIcon } from './actors/plantModels.js';
import { createHud } from './ui/hud.js';
import { createCinematics } from './camera/cinematic.js';
import { createSim, stars as starsOf, totalFunds } from './game/sim.js';
import { LEVELS, PLANTS, ZOMBIES, BREATHER } from './game/config.js';
import { normalizeSpeed, toggleSpeed } from './game/speed.js';
import { whatsNext } from './game/progression.js';
import { TILE, ROWS, LOT_W, lotStart, worldToTile, tileCenter } from './game/layout.js';
import { loadProgress, saveResult, markIntroSeen } from './game/save.js';

const params = new URLSearchParams(location.search);
const loading = document.getElementById('loading');
const bar = loading.querySelector('.load-bar i');
const ltext = loading.querySelector('.load-text');
const progress = (p, msg) => { bar.style.width = `${Math.round(p * 100)}%`; if (msg) { ltext.textContent = msg + '…'; performance.mark('load:' + msg); } };
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
const PREF = 'lastlawn.prefs.v1';
const prefs = (() => { try { return { quality: 'high', sound: true, speed: 1, ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch { return { quality: 'high', sound: true, speed: 1 }; } })();
const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch {} };

async function boot() {
  const R = createRenderer(document.getElementById('view'));
  await nextFrame();
  progress(0.05, 'Mixing the dusk');
  const env = createEnvironment(R.scene, R.renderer, prefs.quality);
  await nextFrame();
  const world = buildWorld(R.scene, { quality: 'high', onProgress: progress });
  if (params.has('debug') || params.has('view')) return debugBoot(R, env, world);

  progress(0.9, 'Waking the neighbourhood');
  await nextFrame();
  const particles = createParticles(R.scene);
  for (const f of world.fires) { particles.addFire(f.pos, 1.3); particles.addPlume(f.pos.clone().add(new THREE.Vector3(0, 3, 0)), 0.5); }
  particles.addPlume(new THREE.Vector3(-150, 0, -260), 2.4);
  particles.addPlume(new THREE.Vector3(230, 0, -180), 1.8);
  particles.addMotes(new THREE.Vector3(0, 0, -5), 16);
  const audio = createAudio();
  audio.setMuted(!prefs.sound);
  const cameras = createGameCameras(R.camera);
  const actors = createActorView(R.scene, world, { particles, audio, cameras });

  const icons = {};
  for (const t of Object.keys(PLANTS)) icons[t] = renderPlantIcon(R.renderer, t);

  // ---- game state ----
  const G = {
    mode: 'title', sim: null, levelIndex: 0, selected: null, paused: false,
    // ?speed= stays a free debug override; otherwise the player's saved 1x / 1.5x choice
    speed: +params.get('speed') || normalizeSpeed(prefs.speed), endTimer: 0, ended: null, t: 0, fade: 1,
  };

  const hud = createHud({
    play() {
      click();
      const p = loadProgress();
      if (!p.introSeen) runIntro(true); else openLevels();
    },
    intro() { click(); runIntro(false); },
    levels() { click(); openLevels(); },
    back() { click(); openTitle(); },
    pickLevel(i) { click(); startLevel(i); },
    quality() { click(); setQuality(prefs.quality === 'high' ? 'low' : 'high'); },
    sound() { prefs.sound = !prefs.sound; savePrefs(); audio.setMuted(!prefs.sound); hud.setSound(prefs.sound); click(); },
    cam(n) { setCam(n); },
    card(t) { selectCard(t); },
    grab(t, x, y) { grab(t, x, y); },
    go() { goWave(); },
    pause() { setPaused(true); },
    speed() { click(); setSpeed(toggleSpeed(G.speed)); },
    resume() { setPaused(false); },
    restart() { click(); startLevel(G.levelIndex); },
    quit() { click(); openLevels(); },
    retry() { click(); startLevel(G.levelIndex); },
    next() { click(); startLevel(Math.min(LEVELS.length - 1, G.levelIndex + 1)); },
    skip() { cine.skip(); },
  });
  hud.setQuality(prefs.quality);
  hud.setSound(prefs.sound);
  hud.setSpeed(G.speed);

  // 1.5x scales the whole night (spawns, walking, plants, timers); cameras and cinematics stay real-time
  function setSpeed(s) {
    G.speed = s;
    prefs.speed = s; savePrefs();
    hud.setSpeed(s);
  }

  const cine = createCinematics({ R, world, particles, audio, hud, cameras, actors });

  function click() { audio.play('click'); }

  function setQuality(q) {
    prefs.quality = q; savePrefs();
    R.setQuality(q); env.setQuality(q);
    world.lawnGrass.userData.setDensity(q === 'high' ? 1 : 0.4);
    world.wildGrass.userData.setDensity(q === 'high' ? 1 : 0.3);
    hud.setQuality(q);
  }
  setQuality(prefs.quality);

  // ---- placement helpers: tile grid, cursor tile, ghost ----
  const overlay = new THREE.Group();
  overlay.renderOrder = 20;
  R.scene.add(overlay);
  const gridPts = [];
  for (let lot = 0; lot < 3; lot++) {
    const x0 = lotStart(lot), x1 = x0 + LOT_W, z0 = 0, z1 = -ROWS * TILE;
    for (let c = 0; c <= 3; c++) gridPts.push(x0 + c * TILE, 0, z0, x0 + c * TILE, 0, z1);
    for (let r = 0; r <= ROWS; r++) gridPts.push(x0, 0, -r * TILE, x1, 0, -r * TILE);
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
  const grid = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: '#efe6d0', transparent: true, opacity: 0.16, depthTest: false }));
  grid.position.y = LAWN_Y + 0.02;
  grid.renderOrder = 20;
  grid.visible = false;
  overlay.add(grid);
  const markTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.strokeStyle = 'rgba(255,255,255,1)'; x.lineWidth = 6;
    x.beginPath(); x.roundRect(8, 8, 112, 112, 14); x.stroke();
    x.fillStyle = 'rgba(255,255,255,0.22)'; x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const marker = new THREE.Mesh(new THREE.PlaneGeometry(TILE * 0.96, TILE * 0.96).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: markTex, color: '#b4e08a', transparent: true, opacity: 0.75, depthTest: false, depthWrite: false }));
  marker.renderOrder = 21;
  marker.visible = false;
  overlay.add(marker);
  const ghosts = {};
  let ghost = null;

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const lawnPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LAWN_Y);
  const hit = new THREE.Vector3();
  let pointer = null;
  let hoverTile = null;

  function pickTile() {
    if (!pointer) return null;
    ndc.set((pointer.x / innerWidth) * 2 - 1, -(pointer.y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, R.camera);
    if (!ray.ray.intersectPlane(lawnPlane, hit)) return null;
    return worldToTile(hit.x, hit.z);
  }

  function updatePlacement(dt) {
    const placing = G.mode === 'play' && !G.paused && G.selected;
    const digging = placing && G.selected === 'shovel';
    document.body.classList.toggle('placing', !!placing);
    grid.visible = !!placing;
    hoverTile = placing ? pickTile() : null;
    G.refund = null;
    if (ghost && (!placing || digging || ghost.type !== G.selected)) { ghost.g.root.visible = false; ghost = null; }
    if (!placing || !hoverTile) { marker.visible = false; if (ghost) ghost.g.root.visible = false; return; }
    const c = tileCenter(hoverTile.col, hoverTile.row);
    marker.visible = true;
    marker.position.set(c.x, LAWN_Y + 0.03, c.z);
    if (digging) {
      // the shovel: amber over a plant (the card shows what it would give back), grey elsewhere
      const p = G.sim.plantAt(hoverTile.col, hoverTile.row);
      marker.material.color.set(p ? '#e6a24a' : '#7d7a72');
      if (p) G.refund = G.sim.refundFor(p.type);
      return;
    }
    const ok = G.sim.canPlace(G.selected, hoverTile.col, hoverTile.row).ok;
    marker.material.color.set(ok ? '#b4e08a' : '#e0675a');
    if (!ghost) {
      const t = G.selected;
      if (!ghosts[t]) { ghosts[t] = createGhost(t); R.scene.add(ghosts[t].root); }
      ghost = { type: t, g: ghosts[t] };
    }
    ghost.g.root.visible = G.sim.plantAt(hoverTile.col, hoverTile.row) == null;
    ghost.g.root.position.set(c.x, LAWN_Y, c.z);
    ghost.g.setValid(ok);
    ghost.g.update(dt);
  }

  function tryDig(tile, shift) {
    const p = G.sim.plantAt(tile.col, tile.row);
    if (!p) { audio.play('deny'); return; }
    const name = PLANTS[p.type].name;
    const refund = G.sim.dig(tile.col, tile.row);
    const c = tileCenter(tile.col, tile.row);
    audio.play('dig', { at: new THREE.Vector3(c.x, LAWN_Y, c.z) });
    hud.toast(`+$${refund}`, `${name} dug up`, 1300);
    if (!shift) G.selected = null;
  }

  function tryPlace(shift) {
    const tile = pickTile();
    if (!tile || !G.selected) return;
    if (G.selected === 'shovel') return tryDig(tile, shift);
    const res = G.sim.canPlace(G.selected, tile.col, tile.row);
    if (!res.ok) {
      audio.play('deny');
      if (res.reason === 'budget') { hud.flashBudget(); hud.toast('Not enough budget', `${PLANTS[G.selected].name} costs $${PLANTS[G.selected].cost}. Hold a wave to earn more.`, 1800); }
      else if (res.reason === 'occupied') hud.toast('Already planted', 'One plant per tile. The shovel digs one up.', 1500);
      return;
    }
    G.sim.place(G.selected, tile.col, tile.row);
    const left = G.sim.state.budget;
    if (!shift || left < PLANTS[G.selected].cost) G.selected = null;
  }

  function selectCard(t) {
    if (G.mode !== 'play' || G.paused || !G.sim) return;
    if (t !== 'shovel' && !G.sim.state.level.plants.includes(t)) return;
    G.selected = G.selected === t ? null : t;
    if (G.selected && t !== 'shovel' && G.sim.state.budget < PLANTS[t].cost) { hud.flashBudget(); audio.play('deny'); }
    else click();
  }

  // drag and drop: press a card, drag it onto the lawn, let go. A press without a drag
  // just selects the card for click-to-plant (pressing a selected card again drops it).
  let drag = null;
  function grab(t, x, y) {
    if (G.mode !== 'play' || G.paused || !G.sim) return;
    if (t !== 'shovel' && !G.sim.state.level.plants.includes(t)) return;
    const was = G.selected === t;
    if (!was) selectCard(t);
    drag = { t, x0: x, y0: y, moved: false, was };
  }
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    pointer = { x: e.clientX, y: e.clientY };
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 10) { drag.moved = true; document.body.classList.add('dragging'); }
  });
  window.addEventListener('pointerup', e => {
    if (!drag) return;
    const d = drag;
    drag = null;
    document.body.classList.remove('dragging');
    if (G.mode !== 'play' || G.paused) return;
    if (d.moved) {
      pointer = { x: e.clientX, y: e.clientY };
      const overHud = document.elementFromPoint(e.clientX, e.clientY)?.closest('#ui .hit');
      if (!overHud && G.selected === d.t) tryPlace(false);
      G.selected = null;
    } else if (d.was) { G.selected = null; audio.play('click', { freq: 700 }); }
  });
  window.addEventListener('pointercancel', () => { drag = null; document.body.classList.remove('dragging'); });

  function setCam(n) {
    if (G.mode !== 'play' && G.mode !== 'ending') return;
    cameras.set(n);
    hud.setCam(n);
    audio.play('click', { freq: 900 });
  }

  function goWave() {
    if (G.mode !== 'play' || G.paused || !G.sim) return;
    const s = G.sim.state;
    if (s.phase === 'prep') { G.sim.startWaves(); click(); }
    else if (s.phase === 'breather') { G.sim.callNextWave(); click(); }
  }

  function setPaused(p) {
    if (G.mode !== 'play') return;
    G.paused = p;
    hud.show(...(p ? ['hud', 'pause'] : ['hud']));
    click();
  }

  // ---- screens ----
  function clearLevel() {
    actors.clear();
    world.relight();
    G.sim = null; G.selected = null; G.paused = false; G.ended = null;
  }

  function openTitle() {
    clearLevel();
    G.mode = 'title';
    hud.show('title');
    audio.drone(false);
  }

  function openLevels() {
    clearLevel();
    G.mode = 'levels';
    hud.setProgress(loadProgress());
    hud.show('levels');
    audio.drone(false);
  }

  // each cinematic hand-off carries a token, so a sequence that was skipped and replaced
  // can't resolve late and yank the player somewhere else
  let cineSeq = 0;
  async function startLevel(i, { flyover = true } = {}) {
    const seq = ++cineSeq;
    clearLevel();
    G.levelIndex = i;
    const level = LEVELS[i];
    menuWalkers.forEach(w => { w.m.root.visible = false; });
    if (flyover && !params.has('noflyover')) {
      G.mode = 'cine';
      hud.show('cine');
      await cine.playFlyover(i);
      if (seq !== cineSeq) return;
      // cut (on black) to high over the street, then glide down into Tactical
      R.camera.position.set(16, 30, 34);
      R.camera.lookAt(0, 0, -5);
      G.fade = 0;
    }
    G.sim = createSim({ levelIndex: i });
    G.mode = 'play';
    hud.setLevel(level, i, icons);
    hud.setCam(1);
    hud.show('hud');
    cameras.set(1, { duration: 2.2 });
    R.setCinematic({ letterbox: 0, dof: false });
    audio.drone(false);
    hud.toast(`Evening ${i + 1}`, level.name, 3200);
  }

  async function runIntro(thenPlay, from = 0) {
    const seq = ++cineSeq;
    G.fade = 1;
    clearLevel();
    G.mode = 'cine';
    menuWalkers.forEach(w => { w.m.root.visible = false; });
    hud.show('cine');
    await cine.playIntro(from);
    if (seq !== cineSeq) return;
    markIntroSeen();
    if (thenPlay) startLevel(0, { flyover: false });
    else openTitle();
  }

  function onGameEvents(events) {
    for (const e of events) {
      if (e.t === 'wave') {
        const lastWave = e.index === G.sim.state.waveCount - 1;
        if (e.huge) hud.toast('A huge wave is coming', lastWave ? 'The last of them, all at once' : 'The whole off-ramp is moving', 3200);
        else hud.toast(`Wave ${e.index + 1}`, lastWave ? 'The last of them' : 'Coming down the off-ramp', 2600);
        audio.play('sting', { vol: e.huge ? 1.4 : 1 });
        if (lastWave || e.huge) audio.drone(true);
      } else if (e.t === 'cleared') {
        // a timed-out wave pays too, but the next wave's own warning follows at once
        const next = G.sim.state.level.waves[e.index + 1];
        audio.drone(false);
        if (!e.late) hud.toast(`Wave held · +$${e.pay}`, next?.huge ? `A huge wave is next, in ${BREATHER}s` : `Next wave in ${BREATHER}s`, 2600);
      } else if (e.t === 'won') {
        G.ended = { won: true };
        G.endTimer = 3.4;
        G.mode = 'ending';
        G.selected = null;
        audio.drone(false);
        audio.play('win');
        hud.toast('Alder Street holds', 'The last of them is down', 3200);
      } else if (e.t === 'lost') {
        G.ended = { won: false, house: e.house };
        G.endTimer = 4.2;
        G.mode = 'ending';
        G.selected = null;
        audio.drone(false);
        audio.play('hit', { vol: 1 });
        R.flash(0.28);
        const d = actors.doorPos(e.house);
        cameras.focusOn(new THREE.Vector3(d.x + 3.2, 2.4, d.z + 7.5), new THREE.Vector3(d.x, 1.2, d.z + 0.5), 40, 2.2);
        setTimeout(() => world.darken(e.house), 1400);
      }
    }
  }

  function finish() {
    const s = G.sim.state;
    const won = G.ended.won;
    const stars = starsOf(s);
    if (won) saveResult(G.levelIndex, stars);
    // a win reveals what the next evening brings, and leads straight into it
    const n = won ? whatsNext(G.levelIndex) : null;
    const next = n && {
      ...n,
      plants: n.plants.map(t => ({ name: PLANTS[t].name, desc: PLANTS[t].desc, icon: icons[t] })),
      zombies: n.zombies.map(t => ({ name: ZOMBIES[t].plural, desc: ZOMBIES[t].desc })),
    };
    hud.result({ won, stars, spent: s.spent, total: totalFunds(s.level), par: s.level.par, house: G.ended.house, hasNext: G.levelIndex < LEVELS.length - 1, next });
    hud.show('result');
    G.mode = 'result';
  }

  // ---- input ----
  const canvas = R.renderer.domElement;
  let audioStarted = false;
  const startAudio = () => {
    audio.resume();
    if (!audioStarted) { audioStarted = true; audio.ambience(true); }
  };
  window.addEventListener('pointerdown', startAudio);
  window.addEventListener('keydown', startAudio);
  canvas.addEventListener('pointermove', e => { pointer = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    pointer = { x: e.clientX, y: e.clientY };
    if (G.mode !== 'play' || G.paused) return;
    if (e.button === 2) { if (G.selected) { G.selected = null; audio.play('click', { freq: 700 }); } return; }
    if (e.button === 0) tryPlace(e.shiftKey);
  });
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    const k = e.key;
    if (G.mode === 'cine') { if (k === ' ' || k === 'Escape' || k === 'Enter') { e.preventDefault(); cine.skip(); } return; }
    if (G.mode === 'play' || G.mode === 'ending') {
      if (k === '1' || k === '2' || k === '3') return setCam(+k);
      if (k === 'f' || k === 'F') { click(); return setSpeed(toggleSpeed(G.speed)); }
    }
    // on the result screen Enter takes the highlighted way on: next evening after a win, try again after a loss
    if (G.mode === 'result') { if (k === 'Enter') { e.preventDefault(); hud.resultPrimary(); } return; }
    if (G.mode !== 'play') return;
    if (k === 's' || k === 'S') return selectCard('shovel');
    const ci = hud.CARD_KEYS.indexOf(k.toUpperCase());
    if (ci >= 0 && G.sim.state.level.plants[ci]) return selectCard(G.sim.state.level.plants[ci]);
    if (k === 'Escape') { if (G.selected && !G.paused) { G.selected = null; return; } return setPaused(!G.paused); }
    if (k === ' ') { e.preventDefault(); return setPaused(!G.paused); }
    if (k === 'Enter') return goWave();
  });
  window.addEventListener('blur', () => { if (G.mode === 'play' && !G.paused) setPaused(true); });

  // ---- a few walkers already on Alder Street behind the menus ----
  const menuWalkers = [];
  for (let i = 0; i < 5; i++) {
    const m = createZombie('walker', 0.21 + i * 0.173);
    m.root.position.set(-40 + i * 19 + Math.random() * 6, 0, 5 + Math.random() * 4);
    m.root.rotation.y = -Math.PI / 2;
    R.scene.add(m.root);
    menuWalkers.push({ m, speed: 0.55 + Math.random() * 0.2 });
  }
  const menuLook = new THREE.Vector3();
  function menuCamera(t, dt) {
    const s = Math.sin(t * 0.035);
    R.camera.position.set(-6 + s * 9, 1.55 + Math.sin(t * 0.21) * 0.05, 13.6);
    menuLook.set(R.camera.position.x * 0.55 + 2, 2.6, -12);
    R.camera.lookAt(menuLook);
    if (R.camera.fov !== 46) { R.camera.fov = 46; R.camera.updateProjectionMatrix(); }
    for (const w of menuWalkers) {
      w.m.root.visible = true;
      w.m.root.position.x -= w.speed * 1.4 * dt;
      if (w.m.root.position.x < -48) { w.m.root.position.x = 48; w.m.root.position.z = 5 + Math.random() * 4; }
      w.m.update(dt, { moving: true, speed: w.speed });
    }
  }

  // ---- porch labels ----
  const tagPos = new THREE.Vector3();
  function porchTags() {
    const list = [0, 1, 2].map(h => {
      actors.doorPos(h, tagPos);
      tagPos.y = 3.75; tagPos.z = -11.4;
      tagPos.project(R.camera);
      const vis = tagPos.z < 1 && Math.abs(tagPos.x) < 1.1 && Math.abs(tagPos.y) < 1.1;
      return { x: (tagPos.x * 0.5 + 0.5) * innerWidth, y: (-tagPos.y * 0.5 + 0.5) * innerHeight, hp: G.sim.state.doors[h] / 400, show: vis && G.mode !== 'result' };
    });
    hud.tags(list);
  }

  function stepGame(sdt) {
    G.sim.step(sdt);
    const events = G.sim.drainEvents();
    onGameEvents(events);
    actors.handle(events);
    actors.sync(G.sim.state, sdt);
    particles.update(sdt, R.camera);
  }

  // ---- debug hooks for playtesting from the console ----
  // advance(sec): run the game in fixed 1/30 s steps without rendering (works with the tab hidden)
  const advance = (sec) => {
    if (G.mode === 'cine') { world.setFar(true); for (let t = 0; t < sec && cine.active; t += 1 / 30) { cine.update(1 / 30); particles.update(1 / 30, R.camera); world.update(1 / 30); } env.update(cine.focus); return { mode: G.mode }; }
    for (let t = 0; t < sec && G.sim; t += 1 / 30) {
      if (G.mode === 'play' || G.mode === 'ending') stepGame(1 / 30);
      if (G.mode === 'ending') { G.endTimer -= 1 / 30; if (G.endTimer <= 0) finish(); }
      cameras.update(1 / 30);
      world.update(1 / 30);
      if (G.fade < 1) { G.fade = Math.min(1, G.fade + 1 / 30 / 0.9); R.setFade(G.fade); }
    }
    return G.sim && { phase: G.sim.state.phase, wave: G.sim.state.waveIndex, budget: G.sim.state.budget, doors: G.sim.state.doors.map(Math.round), zombies: G.sim.state.zombies.length, plants: G.sim.state.plants.length, mode: G.mode };
  };
  window.__ll = { R, env, world, actors, cameras, audio, particles, hud, G, THREE, startLevel, openLevels, setQuality, advance, setCam, cine, runIntro };

  // Warm-up, behind the loading screen: compile every shader the night will need (each zombie and
  // plant, the placement ghosts, shadows and post passes, with the interstate lights both on and
  // off) so the first cinematic frame, the first spawn and the first card pick don't stall.
  progress(0.92, 'Gathering the dead');
  await nextFrame();
  await prebuildZombies(p => progress(0.92 + p * 0.05), nextFrame);
  createZombie('walker', 0.777, { unique: true });   // the intro's close-up walker
  createResident(0.62);                              // and No. 14's resident
  progress(0.97, 'Rehearsing');
  await nextFrame();
  {
    const temp = [];
    // one of every shared body, so each one's geometry is on the GPU before a horde needs it
    const samples = Object.entries(ZOMBIE_VARIANTS).flatMap(([t, n]) => [...Array(n).keys()].map(v => createZombie(t, 0.5, { variant: v })));
    samples.push(createZombie('walker', 0.777, { unique: true }), createResident(0.62));
    samples.forEach((z, i) => {
      z.root.position.set(-8 + (i % 9) * 2, LAWN_Y, -4 - Math.floor(i / 9) * 2);
      R.scene.add(z.root); temp.push(z);
    });
    Object.keys(PLANTS).forEach((t, i) => {
      const p = createPlant(t, 0.4 + i * 0.1);
      p.root.position.set(-6 + i * 3, LAWN_Y, -8);
      R.scene.add(p.root); temp.push(p);
      if (!ghosts[t]) { ghosts[t] = createGhost(t); R.scene.add(ghosts[t].root); }
      ghosts[t].root.position.set(-6 + i * 3, LAWN_Y, -2);
      ghosts[t].root.visible = true;
    });
    grid.visible = marker.visible = true;
    // upload every texture now: the GPU only gets one when something using it is first drawn,
    // and most of the interstate is off-screen from here
    world.setFar(true);
    const texs = new Set();
    R.scene.traverse(o => {
      for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    });
    for (const t of texs) R.renderer.initTexture(t);
    await nextFrame();
    // then draw from the cinematic's viewpoints (their shadows and depth of field) and the board
    const views = [
      [true, [152, 56, -300], [107, 5, -226]],     // over the interstate
      [true, [102.9, 8.2, -137], [105.6, 11, -150]], // under the exit sign
      [true, [73.8, 1.25, 11.2], [86, 3, -5]],     // foot of the off-ramp
      [false, [0, 30, 14], [0, 0, -6]],            // the board
    ];
    const look = new THREE.Vector3();
    for (const [far, pos, at] of views) {
      world.setFar(far);
      R.setCinematic({ dof: far });
      R.camera.position.set(...pos);
      R.camera.lookAt(look.set(...at));
      env.update(look);
      try { await R.renderer.compileAsync(R.scene, R.camera); } catch { /* older drivers: the render below compiles anyway */ }
      R.render(1 / 60);
      await nextFrame();
    }
    for (const o of temp) { R.scene.remove(o.root); o.dispose?.(); }
    for (const g of Object.values(ghosts)) g.root.visible = false;
    grid.visible = marker.visible = false;
    R.setCinematic({ dof: false });
  }

  loading.classList.add('gone');
  if (params.has('level')) startLevel(Math.max(0, Math.min(4, +params.get('level') - 1)), { flyover: !params.has('noflyover') });
  else openTitle();

  const clock = new THREE.Clock();
  const focus = new THREE.Vector3(0, 0, -5);
  let fpsAcc = 0, fpsN = 0;
  function frame() {
    const raw = Math.min(clock.getDelta(), 0.1);
    const dt = raw;
    G.t += dt;
    fpsAcc += raw; fpsN++;
    if (fpsAcc > 1) { window.__ll.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }

    if (G.mode === 'play' || G.mode === 'ending' || G.mode === 'result') {
      if (!G.paused && !G.freeze) stepGame(dt * G.speed);
      if (G.mode === 'ending') { G.endTimer -= dt; if (G.endTimer <= 0) finish(); }
      cameras.update(dt);
      focus.copy(cameras.look);
      R.renderer.toneMappingExposure = boardExposure(R.camera.position.y);
      updatePlacement(dt);
      if (G.sim) { hud.update(G.sim.state, { selected: G.selected, refund: G.refund }); porchTags(); }
    } else if (G.mode === 'cine') {
      R.renderer.toneMappingExposure = 1;
      if (!G.freeze) cine.update(dt);
      particles.update(dt, R.camera);
      focus.copy(cine.focus);
    } else {
      R.renderer.toneMappingExposure = 1;
      menuCamera(G.t, dt);
      particles.update(dt, R.camera);
      focus.copy(menuLook).setY(0);
    }
    if (G.fade < 1 && G.mode !== 'cine') { G.fade = Math.min(1, G.fade + dt / 0.9); R.setFade(G.fade); }
    world.setFar(G.mode === 'cine');
    world.update(dt);
    env.update(focus);
    audio.setListener(R.camera.position);
    R.render(dt);
    requestAnimationFrame(frame);
  }
  frame();
}

// ---------- debug views (?view=…, ?debug=zombies|plants) ----------
async function debugBoot(R, env, world) {
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  progress(1, 'Ready');
  window.__ll = { R, env, world, THREE };
  const controls = new OrbitControls(R.camera, R.renderer.domElement);
  const views = {
    lawn: [[0, 30, 14], [0, 0, -6]],
    street: [[6, 2.0, 15], [-2, 0.8, -6]],
    corner: [[26, 9, 18], [-2, 0, -5]],
    ramp: [[60, 4, 20], [92, 4, -20]],
    highway: [[130, 40, -230], [106, 7, -150]],
    zombies: [[0, 1.5, -1.2], [0, 1.0, -6]],
  };
  const v = views[params.get('view') || (params.get('debug') === 'zombies' ? 'zombies' : 'lawn')];
  R.camera.position.set(...v[0]);
  controls.target.set(...v[1]);
  controls.update();

  const lineup = [];
  if (params.get('debug') === 'zombies') {
    const types = ['walker', 'crawler', 'runner', 'riot', 'bloater', 'walker', 'walker'];
    types.forEach((t, i) => {
      const z = createZombie(t, i * 0.137 + 0.01);
      z.root.position.set(-3.6 + i * 1.2, 0.13, -6);
      R.scene.add(z.root);
      lineup.push(z);
    });
    window.__ll.lineup = lineup;
  }
  const plants = [];
  if (params.get('debug') === 'plants') {

    ['bramble', 'hedge', 'burrpod', 'strangle', 'hogweed'].forEach((t, i) => {
      const p = createPlant(t, 0.3 + i * 0.1);
      p.root.position.set(-12 + i * 2.2 + (i > 2 ? 3.2 : 0), 0.13, -5.5);
      R.scene.add(p.root);
      plants.push(p);
    });
    R.camera.position.set(-6.5, 2.6, 1.5);
    controls.target.set(-6.5, 0.6, -5.5);
    controls.update();
    window.__ll.plants = plants;
    window.__ll.icon = (t) => renderPlantIcon(R.renderer, t);
    // a walker paces along the line so the faces have something to watch
    const w = createZombie('walker', 0.31);
    w.root.position.set(-13, 0.13, -2.8);
    R.scene.add(w.root);
    lineup.push(w);
    const watch = new THREE.Vector3();
    let dir = 1;
    window.__ll.walker = w;
    plants.watch = (dt) => {
      w.root.position.x += dir * dt * 0.55;
      if (w.root.position.x > 1 || w.root.position.x < -13) dir = -dir;
      w.root.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      watch.copy(w.root.position).setY(1.6);
      for (const p of plants) {
        const d = p.root.position.distanceTo(w.root.position);
        p.sense(watch, Math.max(0, Math.min(1, 1 - (d - 2) / 6)));
      }
    };
    if (!params.has('calm')) setInterval(() => plants.forEach(p => p.attack([new THREE.Vector3(0.3, 0, 1.2)])), 2500);
  }

  loading.classList.add('gone');
  const clock = new THREE.Clock();
  const focus = new THREE.Vector3();
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1);
    plants.watch?.(dt);
    for (const p of plants) p.update(dt);
    for (const z of lineup) z.update(dt, { moving: params.get('still') ? false : true, speed: z.type === 'runner' ? 1.25 : 0.5, attacking: params.get('attack') === '1' });
    world.update(dt);
    focus.copy(controls.target);
    env.update(focus);
    R.render(dt);
    requestAnimationFrame(frame);
  }
  frame();
}

boot().catch(err => {
  console.error(err);
  ltext.textContent = 'Something went wrong: ' + err.message;
});
