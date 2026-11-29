import * as THREE from 'three';
import { buildStreet, groundY, LAWN_Y } from './street.js';
import { buildHouses, FRONT_Z } from './houses.js';
import { buildGrass, setWindTime } from './grass.js';
import { setSkyTime } from './environment.js';
import { buildHighway, herdPath, HWY } from './highway.js';
import { buildCar, buildTree, buildStreetlights, buildPowerLine, buildClutter } from './props.js';
import { buildOutskirts } from './outskirts.js';
import { lotStart, LOT_W, SPAN } from '../game/layout.js';

export { groundY, LAWN_Y, FRONT_Z, HWY };

export function buildWorld(scene, { quality = 'high', onProgress = () => {} } = {}) {
  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);

  onProgress(0.1, 'Paving Alder Street');
  buildStreet(root);

  onProgress(0.3, 'Raising the houses');
  const { houses, across } = buildHouses(root);

  onProgress(0.45, 'Growing the lawns');
  const lawnRegions = [0, 1, 2].map(l => ({ x0: lotStart(l), x1: lotStart(l) + LOT_W, z0: -13.2, z1: -0.05, density: 240, hMin: 0.1, hMax: 0.3, dry: 0.25 }));
  const lawnGrass = buildGrass(root, lawnRegions, { budget: quality === 'high' ? 60000 : 20000, seed: 3 });
  const wild = [
    { x0: -40, x1: -SPAN / 2, z0: -34, z1: -0.1, density: 30, hMin: 0.25, hMax: 0.7, dry: 0.6 },
    { x0: SPAN / 2, x1: 40, z0: -34, z1: -0.1, density: 30, hMin: 0.25, hMax: 0.7, dry: 0.6 },
    { x0: -55, x1: 72, z0: 13.3, z1: 22, density: 22, hMin: 0.3, hMax: 0.8, dry: 0.75 },
    { x0: 74, x1: 101, z0: -60, z1: 30, density: 12, hMin: 0.35, hMax: 1.0, dry: 0.9 },
  ];
  const wildGrass = buildGrass(root, wild, { budget: quality === 'high' ? 34000 : 9000, seed: 8, y: 0.1 });

  onProgress(0.6, 'Stranding the traffic');
  // everything only the cinematics see (interstate, its tree lines, wreck fires) lives in `far`,
  // hidden during play to save draw calls and lights
  const far = new THREE.Group();
  far.name = 'far';
  root.add(far);
  const hw = buildHighway(far);
  buildOutskirts(root, far);

  // street cars
  buildCar(root, { x: -24, z: 10.0, ry: Math.PI, color: '#8a8a86' });
  buildCar(root, { x: 27, z: 9.6, ry: 0.35, color: '#2d3a4a', doorOpen: true });
  buildCar(root, { x: 44, z: 3.4, ry: 2.6, color: '#5d5136' });
  buildCar(root, { x: -9.6, z: -14.5, ry: Math.PI / 2, color: '#3b4b3d' });   // in house 12's driveway
  buildCar(root, { x: 2, z: 19.5, ry: Math.PI / 2 + 0.1, color: '#6e2a22' }); // across the street

  onProgress(0.72, 'Planting trees');
  const treeSpecs = [
    { x: -17.5, z: -6, height: 10, seed: 3, tint: '#c88a4a' },
    { x: 18.5, z: -21, height: 9, seed: 4, tint: '#d29c52' },
    { x: -12, z: -31, height: 12, seed: 5, tint: '#9a7a3a' },
    { x: 4, z: -33, height: 13, seed: 6, tint: '#b7843f' },
    { x: 15, z: -30, height: 11, seed: 7, bare: true },
    { x: -26, z: 17, height: 9, seed: 8, bare: true },
    { x: -9, z: 16.5, height: 10, seed: 9, tint: '#a66d33' },
    { x: 8, z: 17, height: 8, seed: 10, bare: true },
    { x: 22, z: 16, height: 10, seed: 11, tint: '#c0904d' },
    { x: 39, z: 17, height: 9, seed: 12, bare: true },
    { x: 60, z: 15, height: 8, seed: 13, bare: true },
    { x: 66, z: -8, height: 9, seed: 14, bare: true },
    { x: 80, z: -20, height: 8, seed: 15, bare: true },
    { x: -38, z: -8, height: 11, seed: 16, tint: '#8f6a35' },
  ];
  const trees = treeSpecs.map(t => buildTree(root, t));

  onProgress(0.8, 'Hanging the wires');
  const streetlights = buildStreetlights(root, [
    { x: -16, z: 1.45, side: 1 },
    { x: -4.9, z: 1.45, side: 1 },
    { x: 4.9, z: 1.45, side: 1, flicker: true },
    { x: 16, z: 1.45, side: 1 },
    { x: -30, z: 11.6, side: -1, light: false },
    { x: 34, z: 11.6, side: -1 },
    { x: 60, z: 11.6, side: -1, flicker: true },
    { x: 70.5, z: 1.45, side: 1, flicker: true },
  ]);
  // a sodium lamp on the lower curve of the off-ramp (cinematics only): the horde walks down into it
  streetlights.push(...buildStreetlights(far, [{ x: 82, z: 8.6, side: -1, flicker: true, cone: 'wide' }]));
  buildPowerLine(root, { x0: -62, x1: 78, z: 12.7 });
  buildClutter(root);

  // burning wreck on the interstate
  const fires = hw.wrecks.map(p => {
    const l = new THREE.PointLight('#ff7a2a', 40, 30, 1.8);
    l.position.copy(p).add(new THREE.Vector3(0, 1.2, 0));
    far.add(l);
    return { pos: p, light: l };
  });

  const path = herdPath();
  const windows = houses.flatMap(h => h.windows);

  let t = 0;
  function update(dt) {
    t += dt;
    setWindTime(t);
    setSkyTime(t);
    for (const s of streetlights) {
      if (!s.flicker) continue;
      const on = Math.sin(t * 23.0) + Math.sin(t * 7.3) * 0.8 + Math.sin(t * 1.3) > -0.6 ? 1 : 0.08;
      s.light.intensity = s.base * on;
      s.head.material.emissiveIntensity = 4 * on;
    }
    for (const f of fires) f.light.intensity = 30 + Math.sin(t * 17) * 6 + Math.sin(t * 29) * 5 + Math.sin(t * 5) * 4;
    for (const h of houses) {
      if (h.light && !h.dark) h.light.intensity = 5 + Math.sin(t * 40 + h.group.position.x) * 0.15;
    }
  }

  // turn a house's lights off (used by the intro and when a house falls)
  function darken(i) {
    const h = houses[i];
    h.dark = true;
    if (h.light) h.light.intensity = 0;
    if (h.lantern) h.lantern.material.emissiveIntensity = 0;
    for (const m of h.winMats) if (m) m.emissiveIntensity = 0;
  }
  function relight() {
    for (const h of houses) {
      h.dark = false;
      if (h.lantern) h.lantern.material.emissiveIntensity = 3;
      for (const m of h.winMats) if (m && m.userData.lit !== false) m.emissiveIntensity = m.userData.base ?? m.emissiveIntensity;
    }
  }
  for (const h of houses) for (const m of h.winMats) if (m) m.userData.base = m.emissiveIntensity;

  return {
    root, houses, across, trees, streetlights, fires, path, windows, rampCurve: hw.rampCurve, sign: hw.sign, signZ: hw.signZ, obstacles: hw.obstacles,
    lawnGrass, wildGrass, update, darken, relight, far,
    setFar(on) { far.visible = on; },
    doors: houses.map(h => h.door),
  };
}
