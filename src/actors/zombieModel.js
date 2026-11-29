// Procedural walkers: one SkinnedMesh per zombie (3 shared materials). Bodies are built
// from finely subdivided lathe profiles (tapered limbs, ribcage, shoulders), a sculpted
// head with a hinged jaw, and torn clothing shells. Animation is fully procedural.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { skin as skinTex, cloth as clothTex, rng } from '../engine/textures.js';

// ---------- noise ----------
function h3(x, y, z, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440670441) + Math.imul(s, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function n3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => h3(xi + dx, yi + dy, zi + dz, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- shared materials ----------
// pale and cold, so they still read as dead under warm porch and sodium light
const SKIN_TONES = [
  { key: 'grey', hex: '#a4a699', decay: 1 },
  { key: 'yellow', hex: '#aaa385', decay: 1 },
  { key: 'blue', hex: '#97a1a6', decay: 1 },
  { key: 'fresh', hex: '#b9a395', decay: 0.45 },
  { key: 'bloat', hex: '#8f9372', decay: 1.2 },
];
let MATS = null;
function materials() {
  if (MATS) return MATS;
  const skins = {};
  for (const t of SKIN_TONES) {
    const tx = skinTex(t.key, t.hex, { decay: t.decay });
    for (const tex of [tx.map, tx.normalMap, tx.roughnessMap]) tex.repeat.set(2, 2);
    // roughness comes from the map (dry skin ~0.86, wet sores ~0.4): don't scale it down into plastic
    skins[t.key] = new THREE.MeshStandardMaterial({ ...tx, color: '#ffffff', vertexColors: true, roughness: 1, envMapIntensity: 0.65 });
    skins[t.key].normalScale = new THREE.Vector2(0.6, 0.6);
  }
  const ct = clothTex('zcloth');
  for (const tex of [ct.map, ct.normalMap, ct.roughnessMap]) tex.repeat.set(2, 3);
  const clothM = new THREE.MeshStandardMaterial({ ...ct, color: '#ffffff', vertexColors: true, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  const misc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 });
  MATS = { skins, cloth: clothM, misc };
  return MATS;
}
// warm, living skin for the intro's resident (no rot, sores or veins)
let LIVE = null;
function livingSkin() {
  if (LIVE) return LIVE;
  const tx = skinTex('living', '#d6a98e', { decay: 0 });
  for (const tex of [tx.map, tx.normalMap, tx.roughnessMap]) tex.repeat.set(2, 2);
  LIVE = new THREE.MeshStandardMaterial({ ...tx, color: '#ffffff', vertexColors: true, roughness: 0.74, envMapIntensity: 0.65 });
  LIVE.normalScale = new THREE.Vector2(0.3, 0.3);
  return LIVE;
}

// ---------- skeleton ----------
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw',
  'shoulderL', 'armL', 'foreL', 'handL', 'shoulderR', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', jaw: 'head', shoulderL: 'chest', armL: 'shoulderL', foreL: 'armL', handL: 'foreL', shoulderR: 'chest', armR: 'shoulderR', foreR: 'armR', handR: 'foreR', thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };

function restPose(k) {
  const ax = 0.205 * k;
  return {
    hips: [0, 0.97, 0], spine: [0, 1.06, 0], chest: [0, 1.25, 0], neck: [0, 1.5, 0.0], head: [0, 1.58, 0.01], jaw: [0, 1.62, 0.02],
    shoulderL: [0.14 * k, 1.44, 0], armL: [ax, 1.43, 0], foreL: [ax, 1.15, 0], handL: [ax, 0.9, 0.01],
    shoulderR: [-0.14 * k, 1.44, 0], armR: [-ax, 1.43, 0], foreR: [-ax, 1.15, 0], handR: [-ax, 0.9, 0.01],
    thighL: [0.095 * k, 0.93, 0], shinL: [0.1 * k, 0.5, 0.0], footL: [0.1 * k, 0.08, 0],
    thighR: [-0.095 * k, 0.93, 0], shinR: [-0.1 * k, 0.5, 0.0], footR: [-0.1 * k, 0.08, 0],
  };
}

// ---------- geometry helpers ----------
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color(), _bl = new THREE.Color();

// profile: [[radius, height], ...] bottom to top; refined so rows are ≤ step apart
function lathe(profile, { segs = 22, step = 0.014 } = {}) {
  const pts = [];
  for (let i = 0; i < profile.length; i++) {
    const [r, y] = profile[i];
    if (i > 0) {
      const [r0, y0] = profile[i - 1];
      const n = Math.max(1, Math.ceil(Math.hypot(r - r0, y - y0) / step));
      for (let j = 1; j < n; j++) { const t = j / n; pts.push(new THREE.Vector2(r0 + (r - r0) * t, y0 + (y - y0) * t)); }
    }
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, segs);
}
function ellipsoid(rx, ry, rz, ws = 18, hs = 14) { return new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz); }
function capsule(r, len, rs = 8) { return new THREE.CapsuleGeometry(r, len, 3, rs); }

// Lathes and spheres repeat the vertices along their seam (for the texture wrap). Averaging the
// normals of vertices that share a position makes both sides of a seam move together under the
// noise displacement and shade alike, instead of opening a thin crack down the front of a shirt.
function weldNormals(g) {
  const P = g.attributes.position, N = g.attributes.normal, groups = new Map();
  for (let i = 0; i < P.count; i++) {
    const key = `${Math.round(P.getX(i) * 1e5)},${Math.round(P.getY(i) * 1e5)},${Math.round(P.getZ(i) * 1e5)}`;
    const ids = groups.get(key);
    if (ids) ids.push(i); else groups.set(key, [i]);
  }
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    let x = 0, y = 0, z = 0;
    for (const i of ids) { x += N.getX(i); y += N.getY(i); z += N.getZ(i); }
    const l = Math.hypot(x, y, z) || 1;
    for (const i of ids) N.setXYZ(i, x / l, y / l, z / l);
  }
}

class PartSet {
  constructor(seed) { this.seed = seed; this.skin = []; this.cloth = []; this.misc = []; }
  // hem: [y, length] ragged bottom edge of hanging strips (noise around the garment, so no seam);
  // rips: [{ a, y, w, h }] jagged holes at angle a (radians around axis) and height y;
  // axis: [x, z] the garment's centre line, for limbs that sit off the body's centre
  // folds: { n, amp, top, bottom } vertical folds round the axis, from nothing at `top` to full
  // depth at `bottom`, so loose cloth hangs in irregular pleats instead of a smooth tube
  add(kind, geo, bone, { at = [0, 0, 0], rot = [0, 0, 0], color = '#ffffff', amp = 0.004, freq = 24, wrinkle = 0, folds = null, tear = 0, tearBottom = null, tearTop = null, hem = null, rips = null, axis = [0, 0], shape = null, weights = null } = {}) {
    const g = geo.clone();
    g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]);
    g.translate(at[0], at[1], at[2]);
    const pos = g.attributes.position;
    g.computeVertexNormals();
    weldNormals(g);
    const nor = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i);
      _n.fromBufferAttribute(nor, i);
      if (shape) shape(_v, _n);
      let d = (n3(_v.x * freq, _v.y * freq, _v.z * freq, this.seed) - 0.5) * 2 * amp
        + (n3(_v.x * freq * 3.1, _v.y * freq * 3.1, _v.z * freq * 3.1, this.seed + 3) - 0.5) * amp * 0.6;
      if (wrinkle) d += (n3(_v.x * 14, _v.y * 70, _v.z * 14, this.seed + 11) - 0.5) * wrinkle; // horizontal folds
      if (folds) {
        const ang = Math.atan2(_v.x - axis[0], _v.z - axis[1]);
        const wob = n3(Math.cos(ang) * 1.6 + 5, Math.sin(ang) * 1.6 + 5, _v.y * 2.5, this.seed + 41) * 6;
        d += Math.sin(ang * folds.n + wob) * folds.amp * sstep(folds.top, folds.bottom, _v.y);
      }
      _v.addScaledVector(_n, d);
      pos.setXYZ(i, _v.x, _v.y, _v.z);
    }
    g.computeVertexNormals();
    weldNormals(g);
    // stay indexed: each vertex is painted once and shared by its triangles (a fifth of the
    // vertices a triangle soup needs); tearing just leaves triangles out of the index
    const ng = g;
    const P = ng.attributes.position;
    if (!ng.index) { const idx = new Uint32Array(P.count); for (let i = 0; i < idx.length; i++) idx[i] = i; ng.setIndex(new THREE.BufferAttribute(idx, 1)); }
    const col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i);
      if (typeof color === 'function') color(_v, _c); else _c.set(color);
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (tear > 0 || tearBottom || tearTop || hem || rips) {
      const keep = [], I = ng.index.array;
      for (let t = 0; t < I.length; t += 3) {
        let cx = 0, cy = 0, cz = 0;
        for (let q = 0; q < 3; q++) { const k = I[t + q]; cx += P.getX(k); cy += P.getY(k); cz += P.getZ(k); }
        cx /= 3; cy /= 3; cz /= 3;
        const nz = n3(cx * 16, cy * 16, cz * 16, this.seed + 7) * 0.65 + n3(cx * 60, cy * 60, cz * 60, this.seed + 9) * 0.35;
        let drop = tear > 0 && nz > 1 - tear;
        if (tearBottom && cy < tearBottom[0] + nz * tearBottom[1]) drop = true;
        if (tearTop && cy > tearTop[0] - nz * tearTop[1]) drop = true;
        const ang = Math.atan2(cx - axis[0], cz - axis[1]);
        if (hem) {
          // sample noise on a circle: strips of different lengths, wider tatters and narrow threads
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const strip = n3(ca * 2.2 + 9, sa * 2.2 + 9, 0.5, this.seed + 21) * 0.55 + n3(ca * 7.5 + 3, sa * 7.5 + 3, 0.5, this.seed + 23) * 0.45;
          if (cy < hem[0] + Math.pow(strip, 1.6) * hem[1]) drop = true;
        }
        if (rips) for (const rp of rips) {
          let da = Math.abs(ang - rp.a); if (da > Math.PI) da = 2 * Math.PI - da;
          const e = (da / rp.w) ** 2 + ((cy - rp.y) / rp.h) ** 2;
          if (e < 0.75 + (n3(cx * 55, cy * 55, cz * 55, this.seed + 31) - 0.5) * 0.9) drop = true;
        }
        if (!drop) keep.push(I[t], I[t + 1], I[t + 2]);
      }
      ng.setIndex(keep);
    }
    const n = ng.attributes.position.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const PP = ng.attributes.position;
    for (let i = 0; i < n; i++) {
      if (weights) {
        _v.fromBufferAttribute(PP, i);
        const w = weights(_v);
        si[i * 4] = BI[w[0]]; sw[i * 4] = 1 - w[2];
        si[i * 4 + 1] = BI[w[1]]; sw[i * 4 + 1] = w[2];
      } else { si[i * 4] = BI[bone]; sw[i * 4] = 1; }
    }
    ng.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    ng.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    for (const key of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'].includes(key)) ng.deleteAttribute(key);
    this[kind].push(ng);
  }
}

// blend two bones across a band of heights (for knees, elbows, waist, neck)
const band = (lowBone, highBone, y0, y1) => (v) => [lowBone, highBone, sstep(y0, y1, v.y)];

const SHIRTS = ['#3b4a5e', '#5e2c27', '#4a5538', '#6b665a', '#2f2f33', '#776c5a', '#4f3a4e', '#7d705b', '#3c5560', '#857e6e'];
const PANTS = ['#2b3a50', '#353537', '#564c39', '#29292a', '#454a52', '#5f5846'];
// greys kept dark and dirty: pale clumps read as spikes against the skull under a porch lamp
const HAIR = ['#1d1812', '#3b2a1c', '#4a443c', '#2a2520', '#575047'];
const CARDIGANS = ['#6e5a48', '#7b6f5f', '#5b6a73', '#8a5f4c'];

// ---------- the zombie ----------
// Building and painting a body costs 100–500 ms, far too much to do when one spawns. Bodies are
// built once per look variant and shared; every zombie still gets its own skeleton, size and gait.
export const ZOMBIE_VARIANTS = { walker: 6, crawler: 3, runner: 3, riot: 3, bloater: 2 };
const VARIANTS = ZOMBIE_VARIANTS;
const TYPE_I = { walker: 0, crawler: 1, runner: 2, riot: 3, bloater: 4 };
const bodies = new Map();

function bodyFor(type, seed, unique, forced) {
  const variant = unique ? 'u' + seed : forced ?? Math.floor(rng(Math.floor(seed * 1e6) + 5)() * (VARIANTS[type] || 3));
  const key = type + ':' + variant;
  let b = bodies.get(key);
  if (!b) { b = buildBody(type, unique ? seed : 0.05 + variant * 0.173 + (TYPE_I[type] || 0) * 0.031); bodies.set(key, b); }
  return b;
}

// build every shared body up front (loading screen), yielding between them
export async function prebuildZombies(onStep = () => {}, yieldFn = () => Promise.resolve()) {
  const all = Object.entries(VARIANTS).flatMap(([t, n]) => [...Array(n).keys()].map(v => [t, v]));
  for (let i = 0; i < all.length; i++) {
    const [t, v] = all[i], key = t + ':' + v;
    if (!bodies.has(key)) bodies.set(key, buildBody(t, 0.05 + v * 0.173 + TYPE_I[t] * 0.031));
    onStep((i + 1) / all.length);
    await yieldFn();
  }
}

function buildBody(type, seed) {
  const r = rng(Math.floor(seed * 1e6) + 17);
  const isRiot = type === 'riot', isBloat = type === 'bloater', isCrawl = type === 'crawler', isRun = type === 'runner';
  const isLive = type === 'living';
  const k = isBloat ? 1.16 : 0.97 + r() * 0.06;
  const S = isBloat ? 1.02 : 0.93 + r() * 0.13;
  const tone = isLive ? 'living' : isRun ? 'fresh' : isBloat ? 'bloat' : ['grey', 'yellow', 'blue'][Math.floor(r() * 3)];
  const shirt = isLive ? new THREE.Color(CARDIGANS[Math.floor(r() * CARDIGANS.length)]) : new THREE.Color(SHIRTS[Math.floor(r() * SHIRTS.length)]).multiplyScalar(0.75 + r() * 0.3);
  const pants = isLive ? new THREE.Color('#34353b') : new THREE.Color(PANTS[Math.floor(r() * PANTS.length)]);
  const hair = isLive ? ['#3b2e25', '#4a3b2f', '#2e2a27'][Math.floor(r() * 3)] : HAIR[Math.floor(r() * HAIR.length)];
  const longSleeve = isLive || r() < 0.5 || isRiot;
  const ps = new PartSet(Math.floor(r() * 1e5));
  const R = restPose(k);
  const belly = isBloat ? 1.55 : 1;
  const wear = isLive ? 0 : isRun ? 0.35 : isBloat ? 1 : 0.55 + r() * 0.45;   // how far gone the clothes are
  // where the shirt is ripped open, with the wound under it: angle round the body, height, size
  const rips = [];
  const nRips = isLive || isRiot ? 0 : isRun ? (r() < 0.5 ? 1 : 0) : 1 + Math.floor(r() * (isBloat ? 3 : 2.4));
  for (let i = 0; i < nRips; i++) rips.push({ a: (r() - 0.5) * 2 * Math.PI, y: 1.05 + r() * 0.28, w: 0.16 + r() * 0.28, h: 0.03 + r() * 0.055 });
  const BITES = { neck: [0.045, 1.52, 0.02, 0.035], shoulder: [0.16, 1.43, 0.03, 0.05], fore: [0.205, 1.0, 0.035, 0.04] };
  const biteAt = isLive ? null : r() < 0.6 ? BITES[['neck', 'shoulder', 'fore'][Math.floor(r() * 3)]] : null;
  const biteSide = r() < 0.5 ? 1 : -1;
  const bloodBib = isLive ? 0 : isRun ? 0.35 : 0.45 + r() * 0.55;   // how much has run down from the mouth

  // --- painters ---
  const ripHit = (v, grow) => {
    const ang = Math.atan2(v.x, v.z);
    let best = 9;
    for (const rp of rips) {
      let da = Math.abs(ang - rp.a); if (da > Math.PI) da = 2 * Math.PI - da;
      best = Math.min(best, (da / (rp.w * grow)) ** 2 + ((v.y - rp.y) / (rp.h * grow)) ** 2);
    }
    return best;
  };
  // living skin: even tone, a flush on the cheeks, lips, soft shade round the eyes
  const liveSkin = (v, c) => {
    const n = n3(v.x * 7, v.y * 7, v.z * 7, ps.seed), m = n3(v.x * 23, v.y * 23, v.z * 23, ps.seed + 4);
    c.setRGB(0.95 + n * 0.08, 0.92 + n * 0.06, 0.9 + n * 0.05).multiplyScalar(0.95 + m * 0.07);
    if (v.y > 1.55 && v.z > 0.03) {
      for (const sx of [1, -1]) {
        const d = Math.hypot(v.x - sx * 0.033, (v.y - 1.684) * 1.3);
        if (d < 0.03) c.multiplyScalar(1 - (1 - d / 0.03) * 0.22);
        const ch = Math.hypot(v.x - sx * 0.05, v.y - 1.64);
        if (ch < 0.032) c.lerp(_bl.set('#e09a88'), (1 - ch / 0.032) * 0.3);
      }
      const lip = Math.hypot(v.x * 1.15, (v.y - 1.619) * 2.4);
      if (lip < 0.032 && v.z > 0.07) c.lerp(_bl.set('#a35d54'), Math.min(1, (0.032 - lip) * 70) * 0.7);
    }
    if (v.y < 0.93 && v.y > 0.74 && Math.abs(v.x) > 0.15) c.lerp(_bl.set('#e7b49f'), 0.15);
  };
  const skinCol = (v, c) => {
    if (isLive) return liveSkin(v, c);
    const n = n3(v.x * 7, v.y * 7, v.z * 7, ps.seed);
    const m = n3(v.x * 23, v.y * 23, v.z * 23, ps.seed + 4);
    c.setRGB(0.88 + n * 0.2, 0.88 + n * 0.16, 0.9 + n * 0.12).multiplyScalar(0.92 + m * 0.12);
    if (v.y > 1.55) {
      // sunken, bruised eye sockets
      for (const sx of [1, -1]) {
        const d = Math.hypot(v.x - sx * 0.033, (v.y - 1.676) * 1.15);
        if (d < 0.046 && v.z > 0.035) c.lerp(_bl.set('#3b2d35'), (1 - d / 0.046) * 0.7);
      }
      // grey lips, gore round the mouth, a run of it down the chin
      const mouth = Math.hypot(v.x * 1.25, (v.y - 1.62), (v.z - 0.09) * 1.1);
      if (mouth < 0.078 && v.z > 0.03) c.lerp(_bl.set('#3d0806'), Math.min(1, (0.078 - mouth) * 26) * 0.95);
      const chin = Math.abs(v.x) < 0.05 && v.z > 0.035 && v.y < 1.615 ? n3(v.x * 40, v.y * 9, 0, ps.seed + 8) : 0;
      if (chin > 0.42) c.lerp(_bl.set('#4a0b08'), Math.min(0.9, (chin - 0.42) * 3.2 * bloodBib));
      // temples and throat: veins showing through
      const vein = 1 - Math.abs(n3(v.x * 26, v.y * 26, v.z * 26, ps.seed + 19) * 2 - 1);
      if (vein > 0.93 && Math.abs(v.x) > 0.06) c.lerp(_bl.set('#3a3d52'), (vein - 0.93) * 9);
    }
    // filthy hands and feet, dirt worked into the knuckles and nails, and what they last ate
    if (v.y < 0.93 && v.y > 0.74 && Math.abs(v.x) > 0.15) {
      c.multiplyScalar(0.62 + n * 0.22 - (v.y < 0.83 ? 0.12 : 0));
      const gore = n3(v.x * 18, v.y * 18, v.z * 18, ps.seed + 27);
      if (gore > 0.55) c.lerp(_bl.set('#3a0b08'), Math.min(0.85, (gore - 0.55) * 3));
    }
    // legs (seen through torn trousers): road grime, scrapes and old bruising, never clean skin
    if (v.y < 0.98 && v.y > 0.12 && Math.abs(v.x) < 0.17) {
      c.multiplyScalar(0.58 + n * 0.22);
      const scrape = n3(v.x * 70, v.y * 9, v.z * 70, ps.seed + 33);
      if (scrape > 0.7) c.lerp(_bl.set('#4d120d'), Math.min(0.8, (scrape - 0.7) * 3.5));
      const bruise = n3(v.x * 8, v.y * 8, v.z * 8, ps.seed + 35);
      if (bruise > 0.68) c.lerp(_bl.set('#3a2c3c'), (bruise - 0.68) * 2);
    }
    if (v.y < 0.15) c.multiplyScalar(0.5 + n * 0.2);
    // the bite that turned them
    if (biteAt) {
      const d = Math.hypot(v.x - biteSide * biteAt[0], v.y - biteAt[1], v.z - biteAt[2]) / biteAt[3];
      if (d < 1.6) c.lerp(_bl.set(d < 0.7 ? '#1e0302' : '#5d120d'), d < 0.7 ? 0.95 : Math.max(0, 1.6 - d) * 0.85);
    }
    // open wounds where the shirt is ripped
    if (rips.length && v.y > 1.0 && v.y < 1.44) {
      const e = ripHit(v, 0.9);
      if (e < 1) c.lerp(_bl.set(e < 0.35 ? '#2a0504' : '#6a1712'), e < 0.35 ? 0.92 : (1 - e) * 1.2);
    }
    const gash = n3(v.x * 11, v.y * 11, v.z * 11, ps.seed + 13);
    if (gash > 0.8) c.lerp(_bl.set('#470d0a'), (gash - 0.8) * 4);
  };
  const clothCol = (base, { bib = false, soak = false } = {}) => (v, c) => {
    const n = n3(v.x * 9, v.y * 9, v.z * 9, ps.seed + 2);
    const fine = n3(v.x * 40, v.y * 40, v.z * 40, ps.seed + 12);
    c.copy(base).multiplyScalar(0.8 + n * 0.24 + fine * 0.08);
    if (v.y > 1.36) c.lerp(_bl.copy(base).multiplyScalar(1.3), 0.22);        // sun-bleached shoulders
    c.lerp(_bl.set('#2a231b'), sstep(0.62, 0.04, v.y) * 0.6 * wear);         // mud and grime toward the ground
    if (!isLive) {
      // days of sweat and dirt: a dark collar, stained armpits, a filthy hem
      const collar = sstep(1.42, 1.5, v.y) * sstep(0.12, 0.05, Math.abs(v.x));
      const pit = sstep(0.06, 0.0, Math.abs(v.y - 1.3)) * sstep(0.12, 0.17, Math.abs(v.x));
      const grime = (collar + pit) * (0.5 + n * 0.5) + sstep(0.98, 0.86, v.y) * 0.35 * (0.6 + n * 0.4) * (v.y > 0.8 ? 1 : 0);
      if (grime > 0) c.lerp(_bl.set('#221b13'), Math.min(0.7, grime * wear));
    }
    c.lerp(_bl.set('#2a231b'), sstep(0.3, 0.0, Math.abs(v.y - 0.5)) * 0.3 * wear * (v.z > 0 ? 1 : 0.3)); // knees
    if (bib && v.z > 0.02) {
      // dried blood run down the front from the mouth: a bib, streaked, not blotches
      const w = (0.05 + (1.5 - v.y) * 0.22) * bloodBib;
      const run = Math.abs(v.x + Math.sin(v.y * 13 + ps.seed) * 0.02) < w ? sstep(0.98, 1.42, v.y) : 0;
      const b = run * (0.5 + n3(v.x * 32, v.y * 4, 0, ps.seed + 6) * 0.7);
      if (b > 0.32) c.lerp(_bl.set('#32100c'), Math.min(0.9, (b - 0.32) * 2.4));
    }
    if (soak && rips.length) {
      const e = ripHit(v, 1.9);
      if (e < 1) c.lerp(_bl.set('#3a0b08'), (1 - e) * 0.85);
    }
    if (!isLive && n3(v.x * 70, v.y * 70, v.z * 70, ps.seed + 17) > 0.83) c.lerp(_bl.set('#3a0d09'), 0.6);   // fine spatter
  };
  const dark = (hex) => (v, c) => { c.set(hex).multiplyScalar(0.85 + n3(v.x * 30, v.y * 30, v.z * 30, ps.seed) * 0.3); };

  // --- torso: pelvis, abdomen, ribcage+shoulders (lathe, flattened front-to-back) ---
  const torsoShape = (v) => {
    const sh = sstep(1.32, 1.43, v.y);
    v.x *= (1 + 0.2 * sh) * k;
    v.z *= 0.66 * (1 - 0.12 * sh) * (v.z > 0 && v.y < 1.2 && v.y > 0.98 ? belly : 1) * k;
    if (!isLive && v.z > 0 && v.y > 1.16 && v.y < 1.36) v.z += Math.max(0, Math.sin(v.y * 140)) * 0.0025; // ribs through skin
    if (v.y > 1.36) v.z -= sstep(1.36, 1.5, v.y) * 0.01;
  };
  const torsoP = [[0.0, 0.86], [0.07, 0.87], [0.15, 0.92], [0.165, 0.98], [0.15, 1.04], [0.128, 1.1], [0.135, 1.17], [0.158, 1.24], [0.172, 1.32], [0.176, 1.38], [0.165, 1.44], [0.1, 1.49], [0.055, 1.51], [0.0, 1.52]];
  const torsoW = (v) => v.y < 1.03 ? ['hips', 'spine', sstep(0.96, 1.03, v.y)] : ['spine', 'chest', sstep(1.16, 1.26, v.y)];
  ps.add('skin', lathe(torsoP, { segs: 26 }), 'spine', { color: skinCol, amp: 0.004, shape: torsoShape, weights: torsoW });
  // shirt: drapes from the chest (loose over the waist), flares at a ragged hem of hanging strips
  // the dead's shirts hang loose and untucked, stretched out of shape: wider below the chest and
  // longer, pleated into vertical folds, torn off in strips at the hem
  const loose = isLive ? 0.35 : 0.38 + wear * 0.14;
  const drape = (rr, y) => rr <= 0 ? 0 : y < 1.3 ? Math.max(rr + 0.016, 0.17) + Math.max(0, 1.03 - y) * loose + sstep(1.3, 1.1, y) * 0.012 * loose : rr + 0.015;
  const shirtP = torsoP.filter(([, y]) => y > 0.95).map(([rr, y]) => [drape(rr, y), y]);
  const hemY = isLive ? 0.9 : 0.86;
  ps.add('cloth', lathe([[drape(0.16, hemY), hemY], [drape(0.16, 0.92), 0.92], ...shirtP], { segs: 36 }), 'spine', { color: clothCol(shirt, { bib: true, soak: true }), amp: 0.006, wrinkle: 0.011, folds: isLive ? null : { n: 7, amp: 0.01 + wear * 0.006, top: 1.3, bottom: 0.92 }, shape: torsoShape, weights: torsoW, hem: [hemY, (isLive ? 0.16 : 0.2) * wear], rips, tearTop: isLive ? null : [1.505, 0.02] });
  // pants top, closed underneath so nothing shows between the legs
  ps.add('cloth', lathe([[0, 0.8], [0.05, 0.805], [0.11, 0.84], [0.165, 0.9], [0.18, 0.99], [0.165, 1.05], [0.15, 1.07]], { segs: 26 }), 'hips', { color: clothCol(pants), amp: 0.004, wrinkle: 0.005, shape: torsoShape, weights: torsoW });
  if (isRiot) {
    const vestP = [[0.17, 1.06], [0.15, 1.12], [0.17, 1.24], [0.19, 1.32], [0.19, 1.4], [0.15, 1.46], [0.11, 1.48]];
    ps.add('misc', lathe(vestP, { segs: 24 }), 'chest', { color: dark('#1b1d20'), amp: 0.002, shape: torsoShape, weights: torsoW });
  }

  // --- neck + head ---
  ps.add('skin', lathe([[0.0, 1.47], [0.052, 1.48], [0.046, 1.53], [0.044, 1.58], [0.05, 1.62], [0, 1.64]], { segs: 16 }), 'neck', { at: [0, 0, 0.005], color: skinCol, amp: 0.003, weights: band('neck', 'head', 1.56, 1.6) });
  const HC = new THREE.Vector3(0, 1.665, 0.012);
  const eye = (sx) => new THREE.Vector3(sx * 0.033, 1.678, 0.088);
  const headShape = (v) => {
    const x = v.x - HC.x, y = v.y - HC.y, z = v.z - HC.z;
    let dx = 0, dy = 0, dz = 0;
    // eye sockets
    for (const sx of [1, -1]) {
      const d = Math.hypot(x - sx * 0.033, (y - 0.013) * 1.2);
      if (z > 0.04 && d < 0.028) dz -= Math.pow(1 - d / 0.028, 1.5) * (isLive ? 0.005 : 0.023);
    }
    // brow ridge
    if (z > 0.05 && y > 0.026 && y < 0.045) dz += (isLive ? 0.006 : 0.009) * (1 - Math.abs(y - 0.035) / 0.01);
    // nose
    if (z > 0.06 && Math.abs(x) < 0.015 && y > -0.03 && y < 0.018) dz += (1 - Math.abs(x) / 0.015) * ((isLive ? 0.016 : 0.023) * sstep(0.018, -0.022, y));
    // cheekbones and gaunt hollows
    for (const sx of [1, -1]) {
      const dc = Math.hypot(x - sx * 0.052, y + 0.004);
      if (dc < 0.02 && z > 0.02) { dx += sx * 0.004; dz += 0.004; }
      const dh = Math.hypot(x - sx * 0.046, y + 0.035);
      if (!isLive && dh < 0.028 && z > 0.0) { dx -= sx * (1 - dh / 0.028) * 0.018; dz -= (1 - dh / 0.028) * 0.006; }
    }
    // mouth pulled open
    if (z > 0.05 && Math.abs(x) < 0.028 && y > -0.058 && y < -0.036) dz -= (isLive ? 0.0035 : 0.01) * (1 - Math.abs(x) / 0.028);
    // jawline and chin
    if (y < -0.06) { dx -= x * 0.12; dz += z > 0 ? 0.004 : 0; }
    if (z < -0.02) dz -= 0.008 * sstep(-0.02, -0.09, z);
    v.x += dx; v.y += dy; v.z += dz;
  };
  const headW = (v) => {
    const y = v.y - HC.y, z = v.z - HC.z;
    const j = z > -0.03 ? sstep(-0.04, -0.06, y) : 0;
    return ['head', 'jaw', j];
  };
  ps.add('skin', ellipsoid(0.092, 0.117, 0.104, isLive ? 72 : 56, isLive ? 56 : 42), 'head', { at: [HC.x, HC.y, HC.z], color: skinCol, amp: isLive ? 0.0012 : 0.003, freq: 34, shape: headShape, weights: headW });
  for (const sx of [1, -1]) {
    const e = eye(sx);
    if (isLive) {
      // white, iris, pupil, set just proud of the skin; worried brows, inner ends raised
      ps.add('misc', ellipsoid(0.0145, 0.0095, 0.012, 18, 12), 'head', { at: [e.x, e.y, 0.096], color: '#e6e0d6', amp: 0 });
      ps.add('misc', ellipsoid(0.0062, 0.0062, 0.0025, 14, 8), 'head', { at: [e.x, e.y, 0.1068], color: '#4a3526', amp: 0 });
      ps.add('misc', ellipsoid(0.0029, 0.0029, 0.001, 10, 6), 'head', { at: [e.x, e.y, 0.1089], color: '#050404', amp: 0 });
      ps.add('misc', capsule(0.0032, 0.022, 6), 'head', { at: [e.x + sx * 0.002, e.y + 0.019, 0.1035], rot: [0, 0, Math.PI / 2 - sx * 0.22], color: dark(hair), amp: 0 });
      ps.add('skin', ellipsoid(0.011, 0.024, 0.017, 10, 8), 'head', { at: [sx * 0.091, 1.665, 0.002], color: skinCol, amp: 0.002 });
      continue;
    }
    ps.add('misc', ellipsoid(0.017, 0.012, 0.01, 12, 8), 'head', { at: [e.x, e.y, e.z - 0.008], color: '#120a08', amp: 0 });
    // clouded, milky eyes that catch the light: a pale ball, a washed-out grey iris, bloodshot rims
    ps.add('misc', ellipsoid(0.0108, 0.0104, 0.0098, 14, 10), 'head', { at: [e.x, e.y, e.z - 0.0015], color: (v, c) => {
      const rim = Math.hypot(v.x - e.x, v.y - e.y) / 0.0108;
      c.set('#c6c0ac').lerp(_bl.set('#8a3a30'), sstep(0.7, 1.0, rim) * 0.55);
    }, amp: 0 });
    ps.add('misc', ellipsoid(0.0056, 0.0056, 0.0012, 12, 6), 'head', { at: [e.x + sx * 0.0008, e.y - 0.0006, e.z + 0.0078], color: '#9a978c', amp: 0 });
    ps.add('skin', ellipsoid(0.011, 0.024, 0.017, 10, 8), 'head', { at: [sx * 0.091, 1.665, 0.002], color: skinCol, amp: 0.002 });
  }
  if (isLive) {
    ps.add('misc', ellipsoid(0.021, 0.009, 0.016, 12, 8), 'head', { at: [0, 1.618, 0.088], color: '#2a0d0a', amp: 0 });
    ps.add('misc', new THREE.BoxGeometry(0.034, 0.006, 0.008, 4, 1, 1), 'head', { at: [0, 1.6235, 0.0985], color: '#d9d2c2', amp: 0 });
  } else {
    ps.add('misc', ellipsoid(0.026, 0.014, 0.02, 12, 8), 'head', { at: [0, 1.618, 0.082], color: '#160504', amp: 0 });
    ps.add('misc', new THREE.BoxGeometry(0.042, 0.008, 0.01, 4, 1, 1), 'head', { at: [0, 1.625, 0.096], color: dark('#a0966f'), amp: 0.0012, freq: 200 });
    ps.add('misc', new THREE.BoxGeometry(0.038, 0.007, 0.01, 4, 1, 1), 'jaw', { at: [0, 1.611, 0.094], color: dark('#958a66'), amp: 0.0012, freq: 200 });
  }
  if (isRiot) {
    ps.add('misc', new THREE.SphereGeometry(0.128, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), 'head', { at: [0, 1.672, 0.0], color: dark('#15171a'), amp: 0 });
    ps.add('misc', new THREE.SphereGeometry(0.132, 18, 8, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.36, Math.PI * 0.2), 'head', { at: [0, 1.672, 0.004], color: '#262b30', amp: 0 });
  } else {
    const bald = isLive ? false : r() < 0.22;
    if (isLive) {
      // a tidy head of hair: a cap shaped to the skull, hairline high on the brow, down to the nape
      const cap = new THREE.SphereGeometry(1, 44, 22, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(-0.65).scale(0.099, 0.125, 0.111);
      ps.add('misc', cap, 'head', { at: [HC.x, HC.y + 0.002, HC.z - 0.003], color: dark(hair), amp: 0.0035, freq: 110, wrinkle: 0.004 });
    } else if (!bald) ps.add('misc', new THREE.SphereGeometry(0.099, 30, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), 'head', { at: [0, 1.672, -0.004], rot: [-0.3, 0, 0], color: dark(hair), amp: 0.004, tear: 0.22 });
    // lank, matted hair hanging from the sides and back of the scalp: rooted at or just above the
    // ear line and falling with gravity, so it never stands off the skull like a crown of wires
    const up = new THREE.Vector3(0, -1, 0), q = new THREE.Quaternion();
    const nStr = isLive ? 0 : bald ? 3 + Math.floor(r() * 3) : 22 + Math.floor(r() * 14);
    for (let i = 0; i < nStr; i++) {
      const ph = r() * Math.PI * 2;
      if (Math.cos(ph) > 0.35) continue;                    // keep the face clear
      const th = 1.05 + r() * 0.5;
      const sx = Math.sin(th) * Math.sin(ph), sz = Math.sin(th) * Math.cos(ph);
      const at = [HC.x + sx * 0.097, HC.y + Math.cos(th) * 0.115, HC.z + sz * 0.1 - 0.006];
      const out = new THREE.Vector3(Math.sin(ph), 0, Math.cos(ph));
      const dir = new THREE.Vector3(0, -1, 0).addScaledVector(out, 0.12 + Math.max(0, Math.PI / 2 - th) * 0.9 + r() * 0.08).normalize();
      const back = Math.cos(ph) < -0.3;
      const len = (back ? 0.07 : 0.05) + r() * (back ? 0.09 : 0.05);
      const rad = 0.004 + r() * 0.004;
      const g = new THREE.CylinderGeometry(rad, rad * 0.3, len, 5, 3).translate(0, -len / 2, 0);
      g.applyQuaternion(q.setFromUnitVectors(up, dir));
      ps.add('misc', g, 'head', { at, color: dark(hair), amp: 0.002, freq: 70 });
    }
  }

  // --- arms (lathe limbs) ---
  const upperP = [[0, 1.12], [0.03, 1.125], [0.038, 1.15], [0.043, 1.22], [0.049, 1.3], [0.054, 1.38], [0.056, 1.43], [0.042, 1.47], [0, 1.485]];
  const foreP = [[0, 0.875], [0.021, 0.88], [0.025, 0.9], [0.03, 0.96], [0.039, 1.05], [0.041, 1.11], [0.036, 1.16], [0, 1.18]];
  const thin = isBloat ? 1.22 : 1;
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    const ax = s * 0.205 * k;
    const limb = (v) => { v.x = ax + (v.x) * thin; v.z *= thin * 0.92; };
    ps.add('skin', lathe(upperP, { segs: 20 }), 'arm' + L, { color: skinCol, amp: 0.003, shape: limb, weights: band('fore' + L, 'arm' + L, 1.13, 1.19) });
    const sleeveP = upperP.map(([rr, y]) => [rr > 0 ? rr + 0.01 : 0, y]);
    ps.add('cloth', lathe(sleeveP, { segs: 20 }), 'arm' + L, { color: clothCol(shirt), amp: 0.004, wrinkle: 0.007, shape: limb, weights: band('fore' + L, 'arm' + L, 1.13, 1.19), axis: [ax, 0], hem: longSleeve ? [1.11, 0.02] : [1.26, 0.09 * wear] });
    ps.add('skin', lathe(foreP, { segs: 18 }), 'fore' + L, { at: [0, 0, 0.004], color: skinCol, amp: 0.003, shape: limb, weights: band('hand' + L, 'fore' + L, 0.88, 0.91) });
    if (longSleeve) ps.add('cloth', lathe(foreP.map(([rr, y]) => [rr > 0 ? Math.max(rr + 0.01, 0.038) + Math.max(0, 1.0 - y) * 0.12 : 0, y]).filter(([, y]) => y > 0.93), { segs: 14 }), 'fore' + L, { at: [0, 0, 0.004], color: clothCol(shirt), amp: 0.004, wrinkle: 0.007, shape: limb, axis: [ax, 0.004], hem: [0.93, 0.11 * wear] });
    // hand: a flat, broad palm (thin across, wide front to back, as it hangs palm-in) and four
    // two-jointed fingers that curl in toward the palm; the dead's are hooked into claws
    const hx = ax;
    ps.add('skin', ellipsoid(0.017, 0.047, 0.037, 14, 12), 'hand' + L, { at: [hx, 0.858, 0.012], color: skinCol, amp: 0.0015 });
    const down = new THREE.Vector3(0, -1, 0), fq = new THREE.Quaternion(), fd = new THREE.Vector3();
    const finger = (start, bend, len, rad, tint) => {
      fd.set(-s * Math.sin(bend), -Math.cos(bend), 0);
      const g = capsule(rad, len, 6).applyQuaternion(fq.setFromUnitVectors(down, fd));
      ps.add('skin', g, 'hand' + L, { at: [start.x + fd.x * len * 0.5, start.y + fd.y * len * 0.5, start.z], color: (v, c) => { skinCol(v, c); c.multiplyScalar(tint); }, amp: 0.0006 });
      return start.clone().addScaledVector(fd, len);
    };
    for (let f = 0; f < 4; f++) {
      const knuckle = new THREE.Vector3(hx - s * 0.002, 0.814 + Math.abs(f - 1.5) * 0.004, 0.039 - f * 0.018);
      const len = [0.044, 0.05, 0.047, 0.037][f];
      const b1 = isLive ? 0.12 + f * 0.03 : 0.3 + f * 0.06 + r() * 0.15;
      const tip = finger(knuckle, b1, len * 0.55, 0.0086 - f * 0.0004, isLive ? 0.97 : 0.78);
      finger(tip, b1 + (isLive ? 0.25 : 0.75 + r() * 0.3), len * 0.45, 0.0078 - f * 0.0004, isLive ? 0.95 : 0.6);
    }
    // thumb: off the front edge of the palm, folded across it
    const thumb = finger(new THREE.Vector3(hx - s * 0.006, 0.85, 0.046), 0.55, 0.026, 0.0095, isLive ? 0.97 : 0.8);
    finger(thumb, 0.95, 0.022, 0.0085, isLive ? 0.95 : 0.65);
  }

  // --- legs ---
  const thighP = [[0, 0.47], [0.03, 0.476], [0.05, 0.5], [0.056, 0.56], [0.065, 0.64], [0.073, 0.74], [0.079, 0.84], [0.078, 0.92], [0.06, 0.97], [0, 0.99]];
  const shinP = [[0, 0.06], [0.03, 0.07], [0.034, 0.12], [0.039, 0.2], [0.05, 0.3], [0.056, 0.37], [0.05, 0.45], [0.047, 0.51], [0.03, 0.535], [0, 0.54]];
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R';
    const lx = s * 0.1 * k;
    const thick = isBloat ? 1.3 : 1;
    const limb = (v) => { v.x = lx + v.x * thick; v.z *= thick * 0.95; };
    if (isCrawl) {
      ps.add('cloth', lathe([[0, 0.72], [0.06, 0.73], [0.08, 0.8], [0.082, 0.92], [0.06, 0.97], [0, 0.99]], { segs: 18 }), 'thigh' + L, { color: clothCol(pants), amp: 0.008, shape: limb, tearBottom: [0.76, 0.06] });
      ps.add('skin', ellipsoid(0.068, 0.045, 0.066, 14, 10), 'thigh' + L, { at: [lx, 0.76, 0], color: (v, c) => c.set('#521310'), amp: 0.012 });
      continue;
    }
    ps.add('skin', lathe(thighP, { segs: 22 }), 'thigh' + L, { color: skinCol, amp: 0.003, shape: limb, weights: band('shin' + L, 'thigh' + L, 0.47, 0.55) });
    ps.add('cloth', lathe(thighP.map(([rr, y]) => [rr > 0 ? rr + 0.019 : 0, y]), { segs: 22 }), 'thigh' + L, { color: clothCol(pants), amp: 0.005, wrinkle: 0.009, shape: limb, weights: band('shin' + L, 'thigh' + L, 0.47, 0.55), axis: [lx, 0], rips: r() < 0.3 * wear ? [{ a: (r() - 0.5) * 2, y: 0.62 + r() * 0.2, w: 0.5, h: 0.04 }] : null });
    ps.add('skin', lathe(shinP, { segs: 20 }), 'shin' + L, { color: skinCol, amp: 0.003, shape: limb, weights: band('foot' + L, 'shin' + L, 0.07, 0.11) });
    const legP = shinP.slice(1).map(([rr, y]) => [rr > 0 ? Math.max(rr + 0.017, 0.058) + Math.max(0, 0.2 - y) * 0.06 : 0, y]);
    ps.add('cloth', lathe([[legP[0][0] + 0.004, 0.045], ...legP], { segs: 22 }), 'shin' + L, { color: clothCol(pants), amp: 0.006, wrinkle: 0.012, shape: limb, axis: [lx, 0], hem: [0.045, (0.05 + r() * 0.1) * wear], rips: r() < 0.35 * wear ? [{ a: Math.PI + (r() - 0.5) * 2, y: 0.25 + r() * 0.15, w: 0.45, h: 0.05 }] : null });
    if (isRiot) ps.add('misc', ellipsoid(0.07, 0.11, 0.05, 14, 10), 'shin' + L, { at: [lx, 0.4, 0.05], color: dark('#1b1d1f'), amp: 0 });
    const shoe = isRiot ? '#111214' : ['#2a2622', '#3b3530', '#4a443e', '#1c1c1c', '#5a4e42', '#6b6a66'][Math.floor(r() * 6)];
    if (!isLive && !isRiot && !isRun && r() < 0.16) {
      // lost a shoe somewhere on the interstate: a filthy bare foot
      ps.add('skin', ellipsoid(0.043, 0.032, 0.112, 16, 10), 'foot' + L, { at: [lx, 0.034, 0.05], color: skinCol, amp: 0.003, shape: (v) => { if (v.y < 0.012) v.y = 0.006 + (v.y - 0.006) * 0.2; } });
      for (let t = 0; t < 5; t++) ps.add('skin', ellipsoid(0.0095 - t * 0.0008, 0.009, 0.014, 8, 6), 'foot' + L, { at: [lx + s * (0.026 - t * 0.012), 0.016, 0.152 - t * 0.006], color: skinCol, amp: 0.001 });
    } else {
      const toe = (v) => { if (v.z > 0.08) v.y -= (v.z - 0.08) * 0.22; if (v.z < 0) v.x *= 0.88; if (v.y < 0.024) v.y = 0.024; };
      ps.add('misc', ellipsoid(0.052, 0.012, 0.135, 18, 6), 'foot' + L, { at: [lx, 0.012, 0.048], color: dark(isRiot ? '#0d0d0e' : '#1b1a18'), amp: 0.001, shape: (v) => { if (v.y < 0.004) v.y = 0.004; } });
      ps.add('misc', ellipsoid(0.048, 0.046, 0.122, 18, 10), 'foot' + L, { at: [lx, 0.046, 0.054], color: dark(shoe), amp: 0.0025, freq: 40, shape: toe });
      ps.add('misc', lathe([[0.045, 0.06], [0.046, isRiot ? 0.2 : 0.1], [0.043, isRiot ? 0.21 : 0.11]], { segs: 16 }), 'foot' + L, { at: [lx, 0, -0.01], color: dark(shoe), amp: 0.002 });
    }
  }

  // ---------- assemble ----------
  const merge = (arr) => mergeGeometries(arr, false);
  const geo = mergeGeometries([merge(ps.skin), merge(ps.cloth), merge(ps.misc)], true);
  geo.scale(S, S, S);
  geo.computeBoundingSphere();
  return { geo, tone, S, R };
}

// opts.unique: build a one-off body for this seed (the intro's close-up walker)
// opts.variant: use that shared body (the loading screen draws each once)
function rigMesh(geo, S, R, mats) {
  const bones = BONES.map(name => { const b = new THREE.Bone(); b.name = name; return b; });
  for (const name of BONES) {
    const b = bones[BI[name]];
    const p = R[name];
    const par = PARENT[name];
    if (par) {
      const pp = R[par];
      b.position.set((p[0] - pp[0]) * S, (p[1] - pp[1]) * S, (p[2] - pp[2]) * S);
      bones[BI[par]].add(b);
    } else {
      b.position.set(p[0] * S, p[1] * S, p[2] * S);
    }
  }
  const mesh = new THREE.SkinnedMesh(geo, mats);
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  // a fixed bound for draw sorting: otherwise three skins every vertex on the CPU to find one (~50 ms)
  mesh.boundingSphere = geo.boundingSphere.clone();
  mesh.boundingSphere.radius *= 1.35;
  return { mesh, B: Object.fromEntries(BONES.map(n => [n, bones[BI[n]]])) };
}

export function createZombie(type = 'walker', seed = 1, { unique = false, variant } = {}) {
  const { geo, tone, S, R } = bodyFor(type, seed, unique, variant);
  const r = rng(Math.floor(seed * 1e6) + 91);
  const M = materials();
  const isRiot = type === 'riot', isBloat = type === 'bloater', isCrawl = type === 'crawler', isRun = type === 'runner';
  const { mesh, B } = rigMesh(geo, S, R, [M.skins[tone], M.cloth, M.misc]);
  const root = new THREE.Group();
  if (!isBloat) root.scale.setScalar(0.96 + r() * 0.08);
  root.add(mesh);
  const hipsY = B.hips.position.y;

  // ---------- animation ----------
  const A = {
    phase: r() * Math.PI * 2, t: r() * 100,
    limp: r() < 0.5 ? 1 : -1, reach: r() < 0.5 ? 1 : -1,
    freqMul: 0.85 + r() * 0.3, loll: (r() - 0.5) * 0.6,
    twitch: 0, twitchT: 2 + r() * 5,
    attack: 0, flinch: 0, dead: 0, dying: false, deadDir: r() < 0.5 ? 1 : -1,
    stride: isRun ? 1.05 : isBloat ? 0.5 : 0.62,
  };
  // gait personality: no two of them move the same way
  const armRoll = r();
  const GT = {
    hunch: isRiot ? r() * 0.15 : isRun ? r() * 0.25 : isBloat ? r() * 0.2 : r() * 0.6,
    drag: isRun || isBloat || isRiot ? 0 : r() < 0.45 ? 0.5 + r() * 0.5 : 0,
    // 0 one arm reaching · 1 both hanging · 2 both reaching · 3 one arm broken and swinging · 4 flailing (runners)
    arms: isRiot ? 2 : isRun ? (armRoll < 0.55 ? 4 : 2) : isBloat ? (armRoll < 0.5 ? 1 : 0)
      : armRoll < 0.34 ? 0 : armRoll < 0.6 ? 1 : armRoll < 0.8 ? 2 : 3,
    broken: r() < 0.5 ? 1 : -1,
    sway: (isBloat ? 0.09 : 0.02) + r() * 0.06,
    shDrop: (r() - 0.5) * 0.22,
    toe: (r() - 0.5) * 0.35,
    lurchT: 2 + r() * 6, lurchP: 1,
  };
  const set = (b, x, y, z) => B[b].rotation.set(x, y, z);

  function pose(dt, { moving = true, speed = 0.5, attacking = false, high = false } = {}) {
    A.t += dt;
    const t = A.t;
    A.attack += ((attacking ? 1 : 0) - A.attack) * Math.min(1, dt * 6);
    A.flinch *= Math.exp(-dt * 7);
    A.twitchT -= dt;
    if (A.twitchT < 0) { A.twitch = (r() - 0.5) * 2; A.twitchT = 2 + r() * 6; }
    A.twitch *= Math.exp(-dt * 9);
    const freq = moving ? Math.max(0.25, speed / A.stride) * A.freqMul : 0;
    A.phase += dt * freq * Math.PI * 2;
    const ph = A.phase, s = Math.sin(ph), c = Math.cos(ph);
    const mv = moving ? 1 : 0;
    const a = A.attack;
    const lim = A.limp;
    const idle = Math.sin(t * 1.1) * 0.03;

    if (isCrawl) {
      const pull = Math.sin(ph);
      B.hips.position.y = 0.17 * S + Math.max(0, pull) * 0.02;
      set('hips', 1.45, Math.sin(ph) * 0.08, Math.sin(ph) * 0.1);
      set('spine', -0.1 + Math.cos(ph) * 0.05, 0, 0);
      set('chest', -0.14, Math.sin(ph) * 0.12, 0);
      set('neck', -0.7 + A.twitch * 0.2, A.loll * 0.3, 0);
      set('head', -0.45 + idle, A.twitch * 0.4, A.loll * 0.4);
      set('jaw', 0.25 + Math.sin(t * 3) * 0.15 + a * 0.2, 0, 0);
      for (const sd of [1, -1]) {
        const L = sd > 0 ? 'L' : 'R';
        const q = sd > 0 ? pull : -pull;
        set('shoulder' + L, 0, 0, 0);
        set('arm' + L, -2.5 - q * 0.45 * mv, sd * 0.2, sd * (0.3 + q * 0.1));
        set('fore' + L, -1.0 + q * 0.6 * mv, 0, 0);
        set('hand' + L, 0.7, 0, 0);
      }
      set('thighL', 0.1 + GT.toe * 0.3, GT.toe, 0.1 + GT.sway); set('thighR', 0.15, -GT.toe * 0.5, -0.1 - GT.shDrop * 0.5);
      return;
    }

    // a stumble every few seconds: the body pitches forward and catches itself
    GT.lurchT -= dt * mv;
    if (GT.lurchT < 0) { GT.lurchP = 0; GT.lurchT = 3 + r() * 8; }
    GT.lurchP = Math.min(1, GT.lurchP + dt / 1.1);
    const lu = Math.sin(Math.PI * GT.lurchP) * (isRiot ? 0.4 : 1) * mv;
    const hu = GT.hunch;

    const bob = Math.abs(s) * 0.035 * mv;
    const dip = (Math.sin(ph + (lim > 0 ? 0 : Math.PI)) > 0.6 ? 0.025 + GT.drag * 0.02 : 0) * mv;
    const lean = (isRun ? 0.4 : isBloat ? 0.05 : 0.22) + a * 0.25 + lu * 0.22;
    B.hips.position.y = hipsY - bob - dip - a * 0.04 + (isRun ? -0.03 : 0) - hu * 0.035 - lu * 0.035;
    const hike = GT.drag * Math.max(0, lim > 0 ? s : -s) * 0.09 * mv;   // hip hitches up to swing the dead leg through
    set('hips', 0.05 + a * 0.1 + hu * 0.08, s * 0.12 * mv, s * (0.04 + GT.sway) * mv + lim * (0.05 + hike));
    set('spine', lean * 0.6 + hu * 0.32 - A.flinch * 0.5, -s * 0.08 * mv, -s * 0.05 * mv - lim * 0.06);
    set('chest', lean * 0.5 + hu * 0.26 + idle - A.flinch * 0.3, -s * 0.07 * mv + A.twitch * 0.1, lim * 0.04 + GT.shDrop);
    set('neck', 0.18 + (isRun ? 0.25 : 0) - a * 0.1 - hu * 0.12, A.loll * 0.25, A.loll * 0.3);
    set('head', -0.42 - (isRun ? 0.2 : 0) + Math.sin(t * 1.3) * 0.06 - A.flinch * 0.4 - a * 0.15 - hu * 0.32 + lu * 0.2, A.twitch * 0.6 + Math.sin(t * 0.5) * 0.12, A.loll + Math.sin(t * 0.7) * 0.08 - GT.shDrop * 0.6);
    set('jaw', 0.1 + Math.max(0, Math.sin(t * 2.1)) * 0.2 + a * (0.2 + Math.max(0, Math.sin(t * 9)) * 0.25), 0, 0);

    const amp = isRun ? 0.62 : isBloat ? 0.26 : 0.4;
    for (const sd of [1, -1]) {
      const L = sd > 0 ? 'L' : 'R';
      const bad = (sd === lim) && !isRun;
      const drag = bad ? GT.drag : 0;
      const sp = sd > 0 ? s : -s;
      const cp = sd > 0 ? c : -c;
      const swing = (bad ? 0.55 - drag * 0.2 : 1) * amp * mv;
      const th = -(sp * swing + 0.06) - (isRun ? 0.15 : 0) + a * 0.1 - hu * 0.12 - lu * 0.12;
      const knee = (Math.max(0, cp) * (bad ? 0.25 * (1 - drag * 0.7) : isRun ? 1.4 : 0.85) * mv + 0.1 + (isRun ? 0.15 : 0)) + a * 0.15 + hu * 0.16 + lu * 0.2;
      set('thigh' + L, th, bad ? GT.toe * (1 + drag) : -GT.toe * 0.3, sd * (isBloat ? 0.12 : 0.03));
      set('shin' + L, knee, 0, 0);
      // a dragged foot stays toe-down and scuffs along the asphalt
      set('foot' + L, bad ? 0.35 + drag * 0.45 : -(th + knee) * 0.6, 0, 0);
    }

    for (const sd of [1, -1]) {
      const L = sd > 0 ? 'L' : 'R';
      const style = GT.arms;
      const reaching = style === 2 || (style === 0 && sd === A.reach);
      const broken = style === 3 && sd === GT.broken;
      const sp = sd > 0 ? -s : s;
      let sx, sy = 0, sz, fx, hx = 0.35;
      if (style === 4) {
        // flailing: arms pumping out of time, hands clawing
        sx = -0.55 + sp * 0.85 * mv + Math.sin(t * 2.3 + sd) * 0.1;
        sz = sd * 0.28;
        fx = -1.05 + Math.sin(ph * 2 + sd) * 0.25;
      } else if (reaching) {
        sx = (isRun ? -1.25 : -0.95) + Math.sin(t * 0.9 + sd) * 0.12 + sp * 0.1 * mv;
        sz = sd * 0.12;
        fx = -0.35 + Math.sin(t * 1.7 + sd) * 0.1;
      } else if (broken) {
        // snapped at the elbow: hangs back, twisted, swinging loose a beat behind the body
        sx = 0.18 + Math.sin(ph - 1.1) * 0.16 * mv;
        sy = sd * 0.55;
        sz = sd * 0.06;
        fx = 0.16 + Math.sin(ph - 1.6) * 0.1 * mv;
        hx = 0.7;
      } else {
        // dead weight: swings like a pendulum, lagging the shoulders
        const lag = style === 1 ? 0.7 : 0;
        sx = Math.sin(ph + (sd > 0 ? Math.PI : 0) - lag) * (style === 1 ? 0.2 : 0.28) * mv + 0.05 + hu * 0.25 + lu * 0.3;
        sz = sd * (isBloat ? 0.4 : style === 1 ? 0.05 : 0.1);
        fx = -0.12 - Math.max(0, sp) * 0.2 * (style === 1 ? 0.5 : 1);
        hx = style === 1 ? 0.5 : 0.35;
      }
      const claw = Math.sin(t * 6.5 + (sd > 0 ? 0 : Math.PI));
      const ax2 = high ? -1.7 + claw * 0.5 : -1.1 + claw * 0.55;
      const af = high ? -0.5 - Math.max(0, claw) * 0.6 : -0.7 - Math.max(0, claw) * 0.5;
      // a broken arm stays useless even in a fight
      const aa = broken ? a * 0.25 : a;
      set('shoulder' + L, 0, 0, sd * 0.05 + (sd * GT.shDrop > 0 ? -GT.shDrop * 0.8 : 0));
      set('arm' + L, sx + (ax2 - sx) * aa, sy * (1 - aa), sz * (1 - aa) + sd * 0.15 * aa);
      set('fore' + L, fx + (af - fx) * aa, 0, 0);
      set('hand' + L, hx, 0, 0);
    }
  }

  function deathPose(dt) {
    A.dead = Math.min(1, A.dead + dt / 1.2);
    const e = 1 - Math.pow(1 - A.dead, 3);
    const dir = A.deadDir;
    if (isCrawl) {
      B.hips.position.y = 0.17 * S - e * 0.06;
      set('neck', -0.7 * (1 - e) + 0.2 * e, 0, 0);
      set('head', -0.45 * (1 - e), 0, dir * 0.6 * e);
      return;
    }
    const knees = Math.min(1, A.dead * 2.2);
    B.hips.position.y = hipsY * (1 - e) + 0.16 * S * e - knees * 0.15 * (1 - e);
    set('hips', dir * 1.5 * e, 0, A.loll * 0.4 * e);
    set('spine', 0.1 * e, 0, 0);
    set('chest', 0.1 * e, 0, 0);
    set('neck', 0.2, 0, A.loll);
    set('head', 0.3 * e, A.loll * 0.8, A.loll);
    for (const sd of [1, -1]) {
      const L = sd > 0 ? 'L' : 'R';
      set('arm' + L, -dir * 1.2 * e, 0, sd * (0.4 + 0.6 * e));
      set('fore' + L, -0.5 * e, 0, 0);
      set('thigh' + L, -dir * 0.15 * e - knees * 0.6 * (1 - e), 0, sd * 0.1 * e);
      set('shin' + L, knees * 1.2 * (1 - e) + 0.15 * e, 0, 0);
      set('foot' + L, 0.4 * e, 0, 0);
    }
  }

  let deathResolve = null;
  const api = {
    root, mesh, type, bones: B,
    update(dt, opts) {
      if (A.dying) {
        deathPose(dt);
        if (A.dead >= 1 && deathResolve) { deathResolve(); deathResolve = null; }
      } else pose(dt, opts);
    },
    hit(power = 1) { A.flinch = Math.min(1.4, A.flinch + 0.6 * power); },
    die() { A.dying = true; return new Promise(res => { deathResolve = res; }); },
    get dying() { return A.dying; },
    headWorld(out = new THREE.Vector3()) { return B.head.getWorldPosition(out); },
    dispose() { /* the body geometry is shared between zombies and stays cached */ },
  };
  pose(0, { moving: false });
  return api;
}

// ---------- the living ----------
// No. 14's resident in the intro: the same body pipeline with nothing rotten in it, and an
// upright, breathing pose the shot steers: where to look, how afraid, a gasp, the left hand at
// the collar, the right reaching out, and a walk (a negative speed backs away).
export function createResident(seed = 0.62) {
  const key = 'living:' + seed;
  let body = bodies.get(key);
  if (!body) { body = buildBody('living', seed); bodies.set(key, body); }
  const { geo, S, R } = body;
  const M = materials();
  const { mesh, B } = rigMesh(geo, S, R, [livingSkin(), M.cloth, M.misc]);
  const root = new THREE.Group();
  root.add(mesh);
  const hipsY = B.hips.position.y;
  const set = (b, x, y, z) => B[b].rotation.set(x, y, z);
  const mix = (a, b, t) => a + (b - a) * t;
  const A = { t: 0, ph: 0, fear: 0, gasp: 0, clutch: 0, reach: 0, yaw: 0, pitch: 0, walk: 0 };
  const ease = (k, goal, rate, dt) => { A[k] += ((goal ?? 0) - A[k]) * Math.min(1, dt * rate); };

  function update(dt, o = {}) {
    A.t += dt;
    ease('fear', o.fear, 3, dt); ease('gasp', o.gasp, 10, dt); ease('clutch', o.clutch, 5, dt);
    ease('reach', o.reach, 7, dt); ease('yaw', o.yaw, o.snap ? 16 : 5, dt); ease('pitch', o.pitch, 6, dt);
    ease('walk', o.walk, 9, dt);
    const t = A.t, f = A.fear, w = A.walk;
    A.ph += dt * (w / 1.3) * Math.PI * 2;
    const s = Math.sin(A.ph), c = Math.cos(A.ph), mv = Math.min(1, Math.abs(w) * 1.5);
    const breath = Math.sin(t * (1.7 + f * 3.4));
    B.hips.position.y = hipsY - 0.008 - f * 0.018 - Math.abs(s) * 0.022 * mv;
    set('hips', 0.02, s * 0.08 * mv, Math.sin(t * 0.6) * 0.012 * (1 - mv));
    set('spine', 0.03 - f * 0.05 + 0.04 * mv, A.yaw * 0.12 - s * 0.05 * mv, 0);
    set('chest', 0.02 - f * 0.05 + breath * (0.01 + f * 0.014), A.yaw * 0.16, 0);
    set('neck', 0.05 + A.pitch * 0.4 - f * 0.03, A.yaw * 0.32, 0);
    set('head', A.pitch * 0.6 - f * 0.07 - A.gasp * 0.06, A.yaw * 0.5, Math.sin(t * 0.7) * 0.02 * (1 - f));
    set('jaw', 0.015 + A.gasp * 0.2 + f * 0.03, 0, 0);
    for (const sd of [1, -1]) {
      const L = sd > 0 ? 'L' : 'R';
      const sp = sd > 0 ? s : -s;
      set('shoulder' + L, 0, 0, sd * (0.02 + f * 0.09 + breath * 0.006));
      let ax = 0.04 + sp * 0.3 * mv, ay = 0, az = sd * 0.08, fx = -0.2 - mv * 0.2, hx = 0.12;
      if (sd > 0) { ax = mix(ax, -0.5, A.clutch); ay = mix(ay, 0.35, A.clutch); az = mix(az, -0.22, A.clutch); fx = mix(fx, -2.15, A.clutch); hx = mix(hx, 0.4, A.clutch); }
      else { ax = mix(ax, -1.25, A.reach); az = mix(az, 0.25, A.reach); fx = mix(fx, -0.25, A.reach); hx = mix(hx, -0.2, A.reach); }
      set('arm' + L, ax, ay, az);
      set('fore' + L, fx, 0, 0);
      set('hand' + L, hx, 0, 0);
      // an easy stance with the weight on one leg, or a walk
      const th = -sp * 0.38 * mv + (sd > 0 ? -0.03 : 0.02) * (1 - mv) - f * 0.04;
      const knee = Math.max(0, sd > 0 ? c : -c) * 0.7 * mv + 0.05 + f * 0.05;
      set('thigh' + L, th, sd * 0.06 * (1 - mv), sd * 0.02);
      set('shin' + L, knee, 0, 0);
      set('foot' + L, -(th + knee) * 0.5, 0, 0);
    }
  }
  update(0);
  return {
    root, mesh, bones: B, update,
    headWorld(out = new THREE.Vector3()) { return B.head.getWorldPosition(out); },
    // between the eyes (the head bone itself sits down at the jaw hinge)
    faceWorld(out = new THREE.Vector3()) { B.head.updateWorldMatrix(true, false); return B.head.localToWorld(out.set(0, 0.098 * S, 0.08 * S)); },
  };
}
