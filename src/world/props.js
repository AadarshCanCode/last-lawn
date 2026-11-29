import * as THREE from 'three';
import { Batch, boxAt, mat4, std, BOX, CYL, SPH } from './build.js';
import { bark, leafCard, metalPaint, concrete, rng } from '../engine/textures.js';

// ---------- cars ----------
const carMats = new Map();
function carMat(hex) {
  if (!carMats.has(hex)) carMats.set(hex, std({ ...metalPaint(hex, 'car'), color: '#ffffff', metalness: 0.55, roughness: 0.5 }));
  return carMats.get(hex);
}
const glassMat = std({ color: '#0a0c0f', roughness: 0.06, metalness: 0.2, envMapIntensity: 1.6 });
const rubberMat = std({ color: '#121212', roughness: 0.9 });
const chromeMat = std({ color: '#8d8f92', roughness: 0.35, metalness: 0.9 });
const charMat = std({ color: '#191613', roughness: 1 });
const emberMat = std({ color: '#140a05', roughness: 1, emissive: '#ff6a1f', emissiveIntensity: 1.6 });
const lensMat = std({ color: '#d8d2c4', roughness: 0.2, metalness: 0.2 });
const tailMat = std({ color: '#5a0d0a', roughness: 0.3 });

function extrudeProfile(pts, depth, bevel = 0.04) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -depth / 2);
  return g;
}
const lowerGeo = extrudeProfile([[-2.3, 0.32], [2.25, 0.32], [2.33, 0.62], [2.1, 0.84], [0.95, 0.94], [-1.55, 0.97], [-2.22, 0.9], [-2.33, 0.62]], 1.7, 0.05);
const cabinGeo = extrudeProfile([[-1.5, 0.92], [1.0, 0.92], [0.42, 1.4], [-1.08, 1.42]], 1.52, 0.03);
const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 16).rotateX(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.25, 12).rotateX(Math.PI / 2);

export function buildCar(root, { x, z, ry = 0, y = 0, color = '#5a6670', burnt = false, doorOpen = false, tilt = 0 }) {
  const g = new THREE.Group();
  const b = new Batch();
  const body = burnt ? charMat : carMat(color);
  b.add(lowerGeo, body, null);
  if (burnt) {
    // burnt out: the glass is gone, so it's an open frame of pillars over a glowing ember bed
    const P = (x0, y0, x1, y1, zc) => {
      const len = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
      b.add(BOX, charMat, mat4((x0 + x1) / 2, (y0 + y1) / 2, zc, 0, 0, a, len, 0.08, 0.08));
    };
    for (const zc of [-0.72, 0.72]) { P(1.0, 0.92, 0.42, 1.4, zc); P(-0.3, 0.92, -0.3, 1.41, zc); P(-1.5, 0.92, -1.08, 1.42, zc); }
    b.add(BOX, charMat, mat4(-0.33, 1.38, 0, 0.03, 0, -0.025, 1.55, 0.05, 1.5));        // sagging roof
    for (const sx of [0.1, -0.85]) b.add(BOX, charMat, mat4(sx, 1.02, 0, 0, 0, -0.25, 0.55, 0.06, 1.3));   // seat frames
    b.add(BOX, emberMat, mat4(-0.3, 0.95, 0, 0, 0, 0, 2.2, 0.03, 1.45), { cast: false });
  } else {
    b.add(cabinGeo, glassMat, null);
  }
  if (!burnt) boxAt(b, body, -1.06, 1.4, -0.74, 0.42, 1.46, 0.74);
  for (const [wx, wz] of [[1.45, 0.82], [1.45, -0.82], [-1.45, 0.82], [-1.45, -0.82]]) {
    b.add(wheelGeo, burnt ? charMat : rubberMat, mat4(wx, 0.33, wz));
    if (!burnt) b.add(hubGeo, chromeMat, mat4(wx, 0.33, wz));
  }
  if (!burnt) {
    for (const s of [-1, 1]) {
      boxAt(b, lensMat, 2.28, 0.6, s * 0.62 - 0.17, 2.36, 0.72, s * 0.62 + 0.17, { cast: false });
      boxAt(b, tailMat, -2.37, 0.62, s * 0.6 - 0.16, -2.29, 0.76, s * 0.6 + 0.16, { cast: false });
    }
    boxAt(b, chromeMat, 2.3, 0.36, -0.8, 2.42, 0.5, 0.8);
    boxAt(b, chromeMat, -2.42, 0.36, -0.8, -2.3, 0.5, 0.8);
    if (doorOpen) b.add(BOX, body, mat4(0.65, 0.75, 1.25, 0, -0.95, 0, 1.1, 0.75, 0.06));
  }
  b.build(g, 'car');
  g.position.set(x, y, z);
  g.rotation.set(0, ry, tilt);
  root.add(g);
  return g;
}

// ---------- trees ----------
const leafMats = new Map();
function leafMat(kind, tint) {
  const k = kind + tint;
  if (!leafMats.has(k)) leafMats.set(k, std({ map: leafCard(kind), alphaTest: 0.45, side: THREE.DoubleSide, color: tint, roughness: 0.8 }));
  return leafMats.get(k);
}
const barkMat = (() => { const t = bark('oak'); return std({ ...t, color: '#ffffff' }); })();
const leafQuad = new THREE.PlaneGeometry(0.42, 0.42).translate(0, 0.2, 0);

export function buildTree(root, { x, z, y = 0.1, height = 9, seed = 1, bare = false, tint = '#ffffff', kind = 'oak', scale = 1 }) {
  const r = rng(seed);
  const b = new Batch();
  const lm = leafMat(kind, tint);
  function branch(start, dir, len, rad, depth) {
    const mid = start.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3((r() - 0.5) * len * 0.15, 0, (r() - 0.5) * len * 0.15));
    const end = start.clone().addScaledVector(dir, len);
    const curve = new THREE.CatmullRomCurve3([start, mid, end]);
    const tube = new THREE.TubeGeometry(curve, depth === 0 ? 6 : 3, rad, depth < 2 ? 7 : 5, false);
    b.add(tube, barkMat, null, { uv: null });
    if (depth >= 3 || len < 0.6) {
      if (!bare) {
        const n = 26;
        for (let i = 0; i < n; i++) {
          const p = end.clone().add(new THREE.Vector3((r() - 0.5) * 2.2, (r() - 0.3) * 1.6, (r() - 0.5) * 2.2));
          b.add(leafQuad, lm, mat4(p.x, p.y, p.z, r() * 6, r() * 6, r() * 6, 1 + r() * 0.6, 1 + r() * 0.6, 1));
        }
      }
      return;
    }
    const kids = depth === 0 ? 4 : 3;
    for (let k = 0; k < kids; k++) {
      const t = depth === 0 ? 0.55 + r() * 0.45 : 0.4 + r() * 0.6;
      const at = curve.getPoint(t);
      const yaw = r() * Math.PI * 2;
      const pitch = 0.45 + r() * 0.55;
      const nd = new THREE.Vector3(Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)).lerp(dir, 0.35).normalize();
      branch(at, nd, len * (0.55 + r() * 0.2), rad * 0.55, depth + 1);
    }
  }
  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3((r() - 0.5) * 0.12, 1, (r() - 0.5) * 0.12).normalize(), height * 0.55, 0.22 * (height / 9), 0);
  const g = new THREE.Group();
  b.build(g, 'tree');
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  g.rotation.y = r() * Math.PI * 2;
  root.add(g);
  return g;
}

// ---------- street furniture ----------
const poleMat = std({ color: '#5b5d5f', roughness: 0.5, metalness: 0.7 });
const woodPoleMat = std({ color: '#3b3127', roughness: 0.95 });
const wireMat = std({ color: '#0c0c0c', roughness: 0.6 });

export function buildStreetlights(root, positions) {
  const b = new Batch();
  const lights = [];
  const headMat = new THREE.MeshStandardMaterial({ color: '#d9c7a0', emissive: '#ffd08a', emissiveIntensity: 4 });
  // pool: a tight cone aimed under the head, so each lamp throws a pool you can see from the board;
  // wide: the old broad wash (the off-ramp's sodium lamp lights the whole curve the horde comes down)
  const CONES = { pool: { i: 70, dist: 24, angle: 0.66, pen: 0.55, reach: 2.3 }, wide: { i: 60, dist: 26, angle: 0.95, pen: 0.65, reach: 3.4 } };
  for (const { x, z, side = 1, light = true, flicker = false, cone = 'pool' } of positions) {
    b.add(CYL, poleMat, mat4(x, 3.6, z, 0, 0, 0, 0.16, 7.2, 0.16));
    b.add(CYL, poleMat, mat4(x, 7.15, z + side * 0.9, Math.PI / 2 - 0.12 * side, 0, 0, 0.09, 1.9, 0.09));
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.7), headMat.clone());
    head.position.set(x, 7.2, z + side * 1.85);
    head.castShadow = true;
    root.add(head);
    if (light) {
      const k = CONES[cone];
      const s = new THREE.SpotLight(cone === 'wide' ? '#ffcc85' : '#ffc27a', k.i, k.dist, k.angle, k.pen, 1.6);
      s.position.copy(head.position).add(new THREE.Vector3(0, -0.12, 0));
      s.target.position.set(x, 0, z + side * k.reach);
      root.add(s, s.target);
      lights.push({ light: s, head, base: k.i, flicker });
    } else {
      head.material.emissiveIntensity = 0;
    }
  }
  b.build(root, 'streetlights');
  return lights;
}

export function buildPowerLine(root, { x0, x1, z, every = 28 }) {
  const b = new Batch();
  const poles = [];
  for (let x = x0; x <= x1; x += every) poles.push(x);
  for (const x of poles) {
    b.add(CYL, woodPoleMat, mat4(x, 4.6, z, 0, 0, (Math.sin(x) * 0.03), 0.28, 9.2, 0.28));
    b.add(BOX, woodPoleMat, mat4(x, 8.6, z, 0, 0, 0, 0.14, 0.14, 2.2));
  }
  for (let i = 0; i < poles.length - 1; i++) {
    for (const off of [-0.95, 0, 0.95]) {
      const a = new THREE.Vector3(poles[i], 8.72, z + off), c = new THREE.Vector3(poles[i + 1], 8.72, z + off);
      const mid = a.clone().lerp(c, 0.5); mid.y -= 0.9;
      const curve = new THREE.QuadraticBezierCurve3(a, mid, c);
      b.add(new THREE.TubeGeometry(curve, 16, 0.014, 4, false), wireMat, null, { cast: false });
    }
  }
  b.build(root, 'powerline');
}

export function buildClutter(root, seed = 5) {
  const r = rng(seed);
  const b = new Batch();
  const canMat = std({ ...metalPaint('#3c4a3c', 'can'), color: '#ffffff', metalness: 0.4, roughness: 0.6 });
  const bagMat = std({ color: '#111213', roughness: 0.25, metalness: 0.1 });
  const boxMat = std({ color: '#66553f', roughness: 1 });
  const mailMat = std({ color: '#2d3035', roughness: 0.5, metalness: 0.5 });
  const hydMat = std({ color: '#8f2a1d', roughness: 0.5, metalness: 0.3 });
  // trash cans, some knocked over
  for (const [x, z, down] of [[-22, 12.4, true], [8.8, 12.3, false], [24, 12.5, true], [-6.2, 1.2, true], [17, 1.0, false]]) {
    if (down) b.add(CYL, canMat, mat4(x, 0.42, z, Math.PI / 2, r(), 0, 0.6, 0.95, 0.6));
    else b.add(CYL, canMat, mat4(x, 0.6, z, 0, 0, 0, 0.6, 0.95, 0.6));
  }
  for (let i = 0; i < 9; i++) {
    const x = -30 + r() * 70, z = r() < 0.5 ? 0.6 + r() * 1.0 : 11.6 + r() * 1.2;
    b.add(SPH, bagMat, mat4(x, 0.32, z, 0, r() * 3, 0, 0.6 + r() * 0.3, 0.45, 0.55));
  }
  // rain-soaked cardboard, half of it trodden flat
  for (let i = 0; i < 5; i++) {
    const flat = i % 2 === 1;
    if (flat) b.add(BOX, boxMat, mat4(-20 + r() * 50, 0.03, 2.6 + r() * 8, 0, r() * 3, 0.02, 0.78, 0.035, 0.56));
    else b.add(BOX, boxMat, mat4(-20 + r() * 50, 0.17, 2.6 + r() * 8, (r() - 0.5) * 0.2, r() * 3, 0.1, 0.5, 0.33, 0.4));
  }
  // mailboxes at each defended lot
  for (const x of [-12.6, -2.6, 7.0]) {
    b.add(BOX, woodPoleMat, mat4(x, 0.6, 1.55, 0, 0, 0, 0.09, 1.0, 0.09));
    b.add(BOX, mailMat, mat4(x, 1.18, 1.55, 0, 0, 0, 0.24, 0.24, 0.5));
  }
  b.add(CYL, hydMat, mat4(13.8, 0.45, 1.5, 0, 0, 0, 0.24, 0.65, 0.24));
  b.add(SPH, hydMat, mat4(13.8, 0.8, 1.5, 0, 0, 0, 0.26, 0.2, 0.26));
  b.build(root, 'clutter');
  void concrete;
}
