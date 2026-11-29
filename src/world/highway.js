// Elevated interstate east of town, the exit 14 off-ramp, and the route the herd takes.
import * as THREE from 'three';
import { Batch, boxAt, mat4, std, sweep, BOX, CYL } from './build.js';
import { road, concrete, textPanel } from '../engine/textures.js';
import { buildCar } from './props.js';

export const HWY = { x0: 101.5, x1: 118.5, xc: 110, y: 7.0, z0: -360, z1: 260 };

// herd route: north on the west carriageway, off at exit 14, down onto Alder Street
export const RAMP_POINTS = [
  new THREE.Vector3(105.5, 7.0, -112),
  new THREE.Vector3(102.6, 7.0, -78),
  new THREE.Vector3(99.4, 6.6, -52),
  new THREE.Vector3(95.4, 5.4, -30),
  new THREE.Vector3(90.2, 3.7, -13),
  new THREE.Vector3(84.4, 1.9, -1.5),
  new THREE.Vector3(78.6, 0.55, 5.0),
  new THREE.Vector3(72.0, 0.0, 6.5),
];

export function herdPath() {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(105.5, 7.0, -330),
    new THREE.Vector3(105.6, 7.0, -230),
    new THREE.Vector3(105.6, 7.0, -150),
    ...RAMP_POINTS,
    new THREE.Vector3(55, 0, 6.5),
    new THREE.Vector3(34, 0, 6.5),
    new THREE.Vector3(16, 0, 6.5),
    new THREE.Vector3(-10, 0, 6.5),
    new THREE.Vector3(-40, 0, 6.5),
    new THREE.Vector3(-70, 0, 6.5),   // on past the three lots, so a shot can hold the horde in front of them
  ], false, 'centripetal');
}

function jersey(len) {
  const s = new THREE.Shape();
  s.moveTo(-0.3, 0); s.lineTo(-0.24, 0.08); s.lineTo(-0.11, 0.34); s.lineTo(-0.08, 0.82);
  s.lineTo(0.08, 0.82); s.lineTo(0.11, 0.34); s.lineTo(0.24, 0.08); s.lineTo(0.3, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  return g;
}

export function buildHighway(root, { seed = 9 } = {}) {
  const b = new Batch();
  const W = HWY.x1 - HWY.x0;
  const hwyTex = road('hwy', [
    { v: 0.035, w: 0.008, color: [0.85, 0.85, 0.8] },
    { v: 0.255, w: 0.006, color: [0.85, 0.85, 0.8], dash: 0.75 },
    { v: 0.465, w: 0.008, color: [0.8, 0.62, 0.2] },
    { v: 0.535, w: 0.008, color: [0.8, 0.62, 0.2] },
    { v: 0.745, w: 0.006, color: [0.85, 0.85, 0.8], dash: 0.75 },
    { v: 0.965, w: 0.008, color: [0.85, 0.85, 0.8] },
  ], { wear: 0.6 });
  const hwyMat = std({ ...hwyTex, color: '#ffffff', roughness: 1 });
  hwyMat.normalScale = new THREE.Vector2(0.12, 0.12);   // baked lane lines force one 17 m tile: keep the bumps subtle up close
  const conc = concrete('bridge', { seams: false, tone: 0.55 });
  const concMat = std({ ...conc, color: '#cfc8bc' });
  const stainMat = std({ ...concrete('pier', { seams: false, tone: 0.45 }), color: '#b8b0a2' });

  // deck
  const len = HWY.z1 - HWY.z0;
  for (const t of [hwyTex.map, hwyTex.normalMap, hwyTex.roughnessMap]) t.repeat.set(len / W, 1);
  const top = null;
  b.add(new THREE.PlaneGeometry(len, W).rotateX(-Math.PI / 2), hwyMat,
    new THREE.Matrix4().makeRotationY(-Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(HWY.xc, HWY.y + 0.01, (HWY.z0 + HWY.z1) / 2)), { cast: false });
  void top;
  boxAt(b, concMat, HWY.x0 - 0.4, HWY.y - 1.25, HWY.z0, HWY.x1 + 0.4, HWY.y, HWY.z1, { uv: { scale: 4 } });
  // girders under the deck
  for (const gx of [HWY.x0 + 2, HWY.xc - 3, HWY.xc + 3, HWY.x1 - 2]) boxAt(b, stainMat, gx - 0.35, HWY.y - 2.1, HWY.z0, gx + 0.35, HWY.y - 1.2, HWY.z1, { uv: { scale: 4 } });
  // barriers: both edges + median
  const jg = jersey(len);
  for (const bx of [HWY.x0 + 0.1, HWY.xc, HWY.x1 - 0.1]) b.add(jg, concMat, mat4(bx, HWY.y, HWY.z0), { uv: { scale: 3 } });
  // piers
  for (let z = HWY.z0 + 20; z < HWY.z1; z += 26) {
    for (const px of [HWY.x0 + 3.5, HWY.x1 - 3.5]) b.add(CYL, stainMat, mat4(px, (HWY.y - 2.1) / 2, z, 0, 0, 0, 1.5, HWY.y - 2.1, 1.5), { uv: { scale: 3 } });
    boxAt(b, stainMat, HWY.x0 - 0.2, HWY.y - 3.1, z - 0.9, HWY.x1 + 0.2, HWY.y - 2.0, z + 0.9, { uv: { scale: 3 } });
  }

  // off-ramp: deck surface, sides, barriers and supports
  const rampCurve = new THREE.CatmullRomCurve3(RAMP_POINTS, false, 'centripetal');
  const rw = 3.6;
  const rampTex = road('ramp', [
    { v: 0.06, w: 0.02, color: [0.85, 0.85, 0.8] },
    { v: 0.94, w: 0.02, color: [0.85, 0.85, 0.8] },
  ], { wear: 0.8 });
  const rampMat = std({ ...rampTex, color: '#ffffff', roughness: 1 });
  rampMat.normalScale = new THREE.Vector2(0.4, 0.4);
  b.add(sweep(rampCurve, [[-rw, 0.02], [rw, 0.02]], { segments: 120, uLength: 7.2 }), rampMat, null, { cast: false });
  b.add(sweep(rampCurve, [[rw + 0.35, 0.02], [rw + 0.35, -1.0], [-rw - 0.35, -1.0], [-rw - 0.35, 0.02]], { segments: 120, uLength: 4, vScale: 4 }), concMat, null);
  const jProfile = [[-0.3, 0], [-0.24, 0.08], [-0.11, 0.34], [-0.08, 0.82], [0.08, 0.82], [0.11, 0.34], [0.24, 0.08], [0.3, 0]];
  for (const side of [-1, 1]) {
    b.add(sweep(rampCurve, jProfile.map(([l, h]) => [l + side * (rw + 0.05), h]), { segments: 120, uLength: 3, vScale: 3 }), concMat, null);
  }
  const N = 14;
  for (let i = 1; i < N; i++) {
    const p = rampCurve.getPoint(i / N);
    if (p.y < 1.6) continue;
    b.add(CYL, stainMat, mat4(p.x, (p.y - 1.0) / 2, p.z, 0, 0, 0, 1.1, p.y - 1.0, 1.1), { uv: { scale: 3 } });
  }
  b.build(root, 'highway');

  // exit sign gantry over the west carriageway
  const signZ = -150;
  const gb = new Batch();
  const steel = std({ color: '#6b6e70', roughness: 0.5, metalness: 0.8 });
  for (const sx of [HWY.x0 - 0.6, HWY.xc]) gb.add(CYL, steel, mat4(sx, HWY.y + 3.4, signZ, 0, 0, 0, 0.35, 6.8, 0.35));
  boxAt(gb, steel, HWY.x0 - 0.8, HWY.y + 6.6, signZ - 0.25, HWY.xc + 0.2, HWY.y + 7.0, signZ + 0.25);
  gb.build(root, 'gantry');
  const tex = textPanel('exit14', (ctx, w, h) => {
    ctx.fillStyle = '#0f5a35'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e8e8e2'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#ecece6'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = '600 74px "Arial Narrow", Arial, sans-serif'; ctx.fillText('Alder St', 46, 120);
    ctx.font = '600 52px "Arial Narrow", Arial, sans-serif'; ctx.fillText('Maple Heights', 46, 186);
    ctx.font = '600 40px "Arial Narrow", Arial, sans-serif'; ctx.fillText('1/2 MILE', 46, 238);
    ctx.save(); ctx.translate(w - 120, 150); ctx.rotate(-Math.PI / 4);
    ctx.fillRect(-10, -40, 20, 90); ctx.beginPath(); ctx.moveTo(-34, -30); ctx.lineTo(0, -72); ctx.lineTo(34, -30); ctx.fill(); ctx.restore();
  }, 640, 280);
  const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.08 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.8), signMat);
  sign.position.set((HWY.x0 + HWY.xc) / 2 - 0.3, HWY.y + 5.2, signZ - 0.3);
  sign.rotation.y = Math.PI; // faces oncoming (+z travelling) traffic
  root.add(sign);
  const tabTex = textPanel('exit14tab', (ctx, w, h) => {
    ctx.fillStyle = '#0f5a35'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e8e8e2'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#ecece6'; ctx.font = '600 64px "Arial Narrow", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('EXIT 14', w / 2, h / 2 + 4);
  }, 320, 110);
  const tab = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.9), new THREE.MeshStandardMaterial({ map: tabTex, roughness: 0.45 }));
  tab.position.set(sign.position.x + 1.6, sign.position.y + 1.85, signZ - 0.3);
  tab.rotation.y = Math.PI;
  root.add(tab);
  // galvanised backs, stiffener ribs and hangers: the gantry is seen from behind in the intro
  {
    const sb = new Batch();
    const galv = std({ color: '#5d6062', roughness: 0.6, metalness: 0.7 });
    const sx = sign.position.x, sy = sign.position.y, zb = signZ - 0.3 + 0.01;
    boxAt(sb, galv, sx - 3.22, sy - 1.42, zb, sx + 3.22, sy + 1.42, zb + 0.06);
    boxAt(sb, galv, tab.position.x - 1.32, tab.position.y - 0.47, zb, tab.position.x + 1.32, tab.position.y + 0.47, zb + 0.05);
    for (const ry of [-0.9, 0, 0.9]) boxAt(sb, steel, sx - 3.1, sy + ry - 0.06, zb + 0.06, sx + 3.1, sy + ry + 0.06, zb + 0.16);
    for (const hx of [-2.2, 0, 2.2]) boxAt(sb, steel, sx + hx - 0.05, sy + 1.3, zb + 0.06, sx + hx + 0.05, HWY.y + 6.65, zb + 0.14);
    sb.build(root, 'sign-back');
  }

  // abandoned traffic
  const r = (() => { let a = seed; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  const colors = ['#4b545c', '#6e2a22', '#2d3a4a', '#8a8a86', '#c9c4b8', '#2a2c2b', '#5d5136', '#3b4b3d'];
  const wrecks = [], obstacles = [];
  for (let i = 0; i < 16; i++) {
    const z = -300 + i * 17 + r() * 8;
    const west = r() < 0.7;
    const burnt = i === 9;
    // the burning one sits under the exit sign, against the median, so the herd files past it
    const x = burnt ? HWY.xc - 2.3 : west ? HWY.x0 + 2 + r() * 5.5 : HWY.xc + 1.5 + r() * 6;
    obstacles.push({ x, z, r: 2.7 });
    buildCar(root, { x, z, y: HWY.y, ry: (west ? 0 : Math.PI) + Math.PI / 2 * (r() < 0.5 ? 1 : -1) * 0 + (r() - 0.5) * 0.9 - Math.PI / 2, color: colors[i % colors.length], burnt, doorOpen: r() < 0.4 });
    if (burnt) wrecks.push(new THREE.Vector3(x, HWY.y + 1.0, z));
  }
  buildCar(root, { x: 97.5, z: -36, y: 5.75, ry: -0.6 - Math.PI / 2, color: '#6e2a22', doorOpen: true, tilt: 0.04 });
  obstacles.push({ x: 97.5, z: -36, r: 2.7 });
  void BOX;
  return { rampCurve, sign, signZ, wrecks, obstacles };
}
