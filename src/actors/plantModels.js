// The defenders: real plants, grown in code. Every plant faces +z (the street).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { leafCard, soil, bark, rng, fbm, toTexture } from '../engine/textures.js';
import { attachFace } from './plantFace.js';
import { weldNormals } from '../engine/geom.js';

// ---------- shared materials ----------
let MAT = null;
function mats() {
  if (MAT) return MAT;
  const soilT = soil();
  const barkT = bark('cane');
  MAT = {
    soil: new THREE.MeshStandardMaterial({ ...soilT, color: '#ffffff', roughness: 1, vertexColors: true }),
    cane: new THREE.MeshStandardMaterial({ color: '#4b2b2a', roughness: 0.55, metalness: 0.0 }),
    thorn: new THREE.MeshStandardMaterial({ color: '#b99a7a', roughness: 0.5 }),
    berry: new THREE.MeshStandardMaterial({ color: '#160b16', roughness: 0.18, metalness: 0.1 }),
    brambleLeaf: new THREE.MeshStandardMaterial({ map: leafCard('bramble'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 }),
    squashLeaf: new THREE.MeshStandardMaterial({ map: leafCard('squash'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 }),
    hogLeaf: new THREE.MeshStandardMaterial({ map: leafCard('hogweed'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 }),
    boxLeaf: new THREE.MeshStandardMaterial({ map: leafCard('box'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }),
    hedge: new THREE.MeshStandardMaterial({ ...foliage(), color: '#ffffff', roughness: 0.9 }),
    burl: new THREE.MeshStandardMaterial({ ...barkT, color: '#8a5a4e', roughness: 0.8 }),
    burr: new THREE.MeshStandardMaterial({ color: '#4c4724', roughness: 0.6 }),
    wood: new THREE.MeshStandardMaterial({ ...barkT, color: '#8a7a68' }),
    stalk: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
    gourd: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0.0 }),
    root: new THREE.MeshStandardMaterial({ ...barkT, color: '#6d5a48', roughness: 0.95 }),
    flower: new THREE.MeshStandardMaterial({ color: '#e9e3cf', roughness: 0.7, emissive: '#2a2618', emissiveIntensity: 0.3 }),
    pod: new THREE.MeshStandardMaterial({ color: '#5a5a2e', roughness: 0.6 }),
    // plain-coloured skins for face parts on plants whose own material is vertex-coloured
    gourdSkin: new THREE.MeshStandardMaterial({ color: '#33431f', roughness: 0.48 }),
    hogSkin: new THREE.MeshStandardMaterial({ color: '#56652f', roughness: 0.6 }),
    umbelRay: new THREE.MeshStandardMaterial({ color: '#55602e', roughness: 0.6 }),
  };
  // the hedge body is tinted per vertex; it gets its own copy so the face lids keep the plain one
  MAT.hedgeBody = MAT.hedge.clone();
  MAT.hedgeBody.vertexColors = true;
  return MAT;
}

// a gnarled lump for a face to sit in
function knot(rx, ry, rz, seed, mat) {
  const g = new THREE.SphereGeometry(1, 18, 12);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = fbm(x * 1.7 + 0.5, y * 1.7 + z + 0.5, 4, 2, seed);
    const k = 0.86 + n * 0.28;
    pos.setXYZ(i, x * rx * k, y * ry * k, z * rz * k);
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

// dense clipped-boxwood foliage texture
function foliage() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0d1608';
  ctx.fillRect(0, 0, size, size);
  const r = rng(404);
  const hc = document.createElement('canvas');
  hc.width = hc.height = size;
  const hx = hc.getContext('2d');
  hx.fillStyle = '#000';
  hx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5200; i++) {
    const x = r() * size, y = r() * size;
    const a = r() * Math.PI, l = 5 + r() * 7, w = l * 0.55;
    const g = 40 + r() * 60, tone = r();
    const col = `rgb(${18 + tone * 30},${g},${12 + tone * 14})`;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox < -20 || x + ox > size + 20 || y + oy < -20 || y + oy > size + 20) continue;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(x + ox, y + oy, l, w, a, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(160,190,90,0.18)';
      ctx.beginPath(); ctx.ellipse(x + ox - 1, y + oy - 1, l * 0.5, w * 0.4, a, 0, Math.PI * 2); ctx.fill();
      hx.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.2})`;
      hx.beginPath(); hx.ellipse(x + ox, y + oy, l, w, a, 0, Math.PI * 2); hx.fill();
    }
  }
  // derive a normal map from the height canvas
  const hd = hx.getImageData(0, 0, size, size).data;
  const nc = document.createElement('canvas');
  nc.width = nc.height = size;
  const nx = nc.getContext('2d');
  const img = nx.createImageData(size, size);
  const H = (x, y) => hd[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * 3, dy = (H(x, y + 1) - H(x, y - 1)) * 3;
    const len = Math.hypot(dx, dy, 1);
    const o = (y * size + x) * 4;
    img.data[o] = (dx / len * 0.5 + 0.5) * 255; img.data[o + 1] = (dy / len * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / len * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  nx.putImageData(img, 0, 0);
  const map = toTexture(c, { repeat: [2, 2] });
  const normalMap = toTexture(nc, { srgb: false, repeat: [2, 2] });
  return { map, normalMap };
}

// ---------- helpers ----------
function taperedTube(curve, segs, radius, radial = 7, taper = 0.75, base = 1, ridges = 0) {
  const g = new THREE.TubeGeometry(curve, segs, radius, radial, false);
  const pos = g.attributes.position;
  const p = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / (radial + 1));
    const t = ring / segs;
    const flute = ridges ? 1 + Math.cos((i % (radial + 1)) / radial * Math.PI * 2 * ridges) * 0.09 : 1;
    curve.getPointAt(t, c);
    p.fromBufferAttribute(pos, i).sub(c).multiplyScalar(base * (1 - taper * t) * flute).add(c);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}

// dug soil: top-down UVs (the dome's own UVs smeared the soil's grain into a woven band), damp
// turned earth in the middle drying to crumbs at the rim, and a scatter of clods
function mound(radius, height, seed) {
  const r = rng(seed + 31);
  const g = new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(radius, height, radius);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const n = fbm(x * 0.4 + 0.5, z * 0.4 + 0.5, 4, 3, seed);
    pos.setY(i, pos.getY(i) * (0.7 + n * 0.6));
    uv.setXY(i, x / 0.7, z / 0.7);
  }
  g.computeVertexNormals();
  colorize(g, (v, c) => {
    const d = Math.min(1, Math.hypot(v.x, v.z) / radius);
    const n = fbm(v.x * 1.3 + 0.5, v.z * 1.3 + 0.5, 4, 3, seed + 7);
    const k = Math.min(0.85, 0.4 + n * 0.28 + d * d * 0.28);
    c.setRGB(k * 0.9, k * 0.86, k * 0.8);
  });
  const clods = [];
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2, d = (0.3 + r() * 0.75) * radius, sz = (0.022 + r() * 0.03) * (radius / 0.6);
    const cg = new THREE.IcosahedronGeometry(1, 0);
    cg.scale(sz * (0.8 + r() * 0.5), sz * (0.45 + r() * 0.3), sz * (0.8 + r() * 0.5));
    cg.rotateY(r() * 3);
    cg.translate(Math.sin(a) * d, height * Math.sqrt(Math.max(0, 1 - (d / radius) ** 2)) * 0.8, Math.cos(a) * d);
    clods.push(cg);
  }
  const cm = mergeGeometries(clods);
  colorize(cm, (v, c) => { const k = 0.4 + fbm(v.x * 9 + 0.5, v.z * 9 + 0.5, 4, 2, seed) * 0.3; c.setRGB(k * 0.9, k * 0.85, k * 0.78); });
  const grp = new THREE.Group();
  const m = new THREE.Mesh(g, mats().soil), cl = new THREE.Mesh(cm, mats().soil);
  m.receiveShadow = cl.receiveShadow = true;
  grp.add(m, cl);
  return grp;
}

function shadowed(o) {
  o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return o;
}

// leaves with a little shape: cupped across the midrib and sagging at the tip (+z is the leaf's face)
function bentLeaf(cup, droop, sx = 3, sy = 5) {
  const g = new THREE.PlaneGeometry(1, 1, sx, sy).translate(0, 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, cup * x * x * 4 * (0.4 + y * 0.6) - droop * y * y);
  }
  g.computeVertexNormals();
  return g;
}
const leafPlane = bentLeaf(0.07, 0.16);        // face up: edges lift, the tip sags
const leafRosette = bentLeaf(-0.08, -0.24);    // a ground leaf tipped outward (face down): it arches over to the soil
const leafSmall = bentLeaf(0.06, 0.1, 1, 2);   // tiny cards (hedge fuzz): cheap

function colorize(g, fn) {
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    fn(v, c);
    c.convertSRGBToLinear();
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// a burr: a ridged seed pod with a dozen hooked spines (the mortar's ammunition; the pods in
// flight use it too)
export function burrGeometry(radius = 0.17) {
  const g = new THREE.IcosahedronGeometry(radius, 2);
  const p = g.attributes.position, v = new THREE.Vector3(), d = new THREE.Vector3();
  const phi = (1 + Math.sqrt(5)) / 2, tips = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) tips.push(new THREE.Vector3(0, a, b).normalize(), new THREE.Vector3(a, b, 0).normalize(), new THREE.Vector3(b, 0, a).normalize());
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    d.copy(v).normalize();
    const ridge = 1 + Math.sin(Math.atan2(v.x, v.z) * 8) * 0.06;
    const spike = tips.some(t => t.dot(d) > 0.999) ? 1.6 : 1;
    v.multiplyScalar(ridge * spike); v.y *= 1.2;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// spring helper for lashes and recoils
const spring = () => ({ x: 0, v: 0, step(target, dt, k = 120, d = 14) { const a = (target - this.x) * k - this.v * d; this.v += a * dt; this.x += this.v * dt; return this.x; } });

// ---------- Bramblewhip ----------
function bramble(seed) {
  const M = mats();
  const r = rng(seed);
  const root = new THREE.Group();
  root.add(mound(0.55, 0.16, seed));
  // a low dome of leaves so the bush has mass (and reads from overhead)
  {
    const leaves = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), basis = new THREE.Matrix4();
    for (let i = 0; i < 84; i++) {
      const az = r() * Math.PI * 2, d = 0.06 + Math.sqrt(r()) * 0.5;
      const pos = new THREE.Vector3(Math.sin(az) * d, 0.12 + (1 - d / 0.56) * 0.36 + r() * 0.08, Math.cos(az) * d);
      const len = new THREE.Vector3(Math.sin(az + (r() - 0.5) * 0.8), 0.25 + r() * 0.6, Math.cos(az + (r() - 0.5) * 0.8)).normalize();
      const nrm = up.clone().addScaledVector(len, -up.dot(len)).normalize().applyAxisAngle(len, (r() - 0.5) * 0.9);
      basis.makeBasis(new THREE.Vector3().crossVectors(len, nrm), len, nrm);
      q.setFromRotationMatrix(basis);
      const s = 0.2 + r() * 0.12;
      if (Math.cos(az) > 0.82 && d > 0.26) continue;     // keep the face clear
      leaves.push(leafPlane.clone().applyMatrix4(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(s, s, s))));
    }
    // a few short stubs of old cane inside the dome
    const stubs = [];
    for (let i = 0; i < 7; i++) {
      const az = r() * 6.28, hh = 0.3 + r() * 0.25;
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.sin(az) * 0.15, hh * 0.7, Math.cos(az) * 0.15), new THREE.Vector3(Math.sin(az) * 0.32, hh, Math.cos(az) * 0.32)]);
      stubs.push(taperedTube(c, 8, 0.018, 5, 0.6));
    }
    const dome = new THREE.Group();
    dome.add(new THREE.Mesh(mergeGeometries(leaves), M.brambleLeaf), new THREE.Mesh(mergeGeometries(stubs), M.cane));
    root.add(dome);
  }
  const canes = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const pivot = new THREE.Group();
    const yaw = (i / n) * Math.PI * 2 + r() * 0.5;
    pivot.rotation.y = yaw;
    pivot.position.set(Math.sin(yaw) * 0.08, 0.05, Math.cos(yaw) * 0.08);
    const h = 0.85 + r() * 0.5, out = 0.5 + r() * 0.5;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, h * 0.55, out * 0.15),
      new THREE.Vector3(0, h * 0.95, out * 0.5), new THREE.Vector3(0, h, out * 0.85),
      new THREE.Vector3(0, h * 0.75, out * 1.15),
    ]);
    const parts = [taperedTube(curve, 24, 0.022, 6, 0.7)];
    // thorns along the cane
    const thorns = [];
    const cone = new THREE.ConeGeometry(0.008, 0.035, 4).translate(0, 0.0175, 0);
    const frames = curve.computeFrenetFrames(40, false);
    for (let k = 2; k < 38; k++) {
      const t = k / 40;
      const p = curve.getPointAt(t);
      const ang = r() * Math.PI * 2;
      const dir = frames.normals[k].clone().multiplyScalar(Math.cos(ang)).addScaledVector(frames.binormals[k], Math.sin(ang));
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.add(frames.tangents[k].clone().multiplyScalar(-0.4)).normalize());
      const m = new THREE.Matrix4().compose(p.clone().addScaledVector(dir, 0.012), q, new THREE.Vector3(1, 1, 1));
      thorns.push(cone.clone().applyMatrix4(m));
    }
    const caneMesh = new THREE.Mesh(mergeGeometries(parts), M.cane);
    const thornMesh = new THREE.Mesh(mergeGeometries(thorns), M.thorn);
    // leaves (compound: three leaflets) and berries near the tip
    const leaves = [];
    for (let k = 0; k < 7; k++) {
      const t = 0.22 + k * 0.11 + r() * 0.05;
      const p = curve.getPointAt(Math.min(0.98, t));
      for (let l = 0; l < 3; l++) {
        const s = 0.16 + r() * 0.08;
        const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.6 + r() * 1.2, (l - 1) * 0.9 + r() * 6, 0.9 + r() * 0.8)), new THREE.Vector3(s, s, s));
        leaves.push(leafPlane.clone().applyMatrix4(m));
      }
    }
    const leafMesh = new THREE.Mesh(mergeGeometries(leaves), M.brambleLeaf);
    const berries = [];
    const tip = curve.getPointAt(0.93);
    for (let b = 0; b < 7; b++) berries.push(new THREE.SphereGeometry(0.018, 8, 6).translate(tip.x + (r() - 0.5) * 0.06, tip.y - 0.03 + (r() - 0.5) * 0.04, tip.z + (r() - 0.5) * 0.06));
    const berryMesh = new THREE.Mesh(mergeGeometries(berries), M.berry);
    pivot.add(caneMesh, thornMesh, leafMesh, berryMesh);
    root.add(pivot);
    // how far forward this cane's tip lands in a plain lash (pitched forward 1.15 rad)
    const natural = h * Math.sin(1.15) + out * 0.85 * Math.cos(1.15);
    canes.push({ pivot, yaw, base: pivot.rotation.clone(), sp: spring(), sy: spring(), delay: 0, active: 0, aim: 0, phase: r() * 6, natural, reach: 1 });
  }
  // a burl of old cane at the front of the mound: the brawler's face
  const burl = knot(0.19, 0.16, 0.13, seed + 5, M.burl);
  burl.position.set(0, 0.3, 0.42);
  root.add(burl);
  shadowed(root);
  const face = attachFace('bramble', root, {
    at: [0, 0.31, 0.54], tilt: -0.2, eyeR: 0.042, gap: 0.115, eyeY: 0.03, eyeZ: 0,
    mouthY: -0.072, mouthZ: -0.01, mouthW: 0.065, teeth: 'thorns', brow: 'thorn', lidMat: M.burl, seed,
  });
  let t = 0;
  return {
    root, face,
    update(dt) {
      t += dt;
      for (const c of canes) {
        if (c.delay > 0) { c.delay -= dt; if (c.delay <= 0) c.active = 0.16; }
        if (c.active > 0) c.active -= dt;
        const target = c.active > 0 ? 1 : 0;
        const lash = c.sp.step(target, dt, 260, 16);
        const yaw = c.sy.step(c.active > 0 ? c.aim : c.yaw, dt, 90, 12);
        c.pivot.rotation.set(Math.sin(t * 1.3 + c.phase) * 0.05 + lash * 1.15, yaw, Math.sin(t * 0.9 + c.phase) * 0.04);
        // a cane whipping at something far away (over a hedge) stretches out to reach it
        const s = 1 + (c.reach - 1) * Math.max(0, Math.min(1, lash));
        c.pivot.scale.set(1, s, s);
      }
    },
    attack(targetsLocal) {
      // every cane lashes toward the nearest target, staggered; the far ones reach out
      const tgt = targetsLocal[0] || new THREE.Vector3(0, 0, 1);
      const aim = Math.atan2(tgt.x, tgt.z);
      const dist = Math.hypot(tgt.x, tgt.z);
      canes.forEach((c, i) => {
        c.delay = 0.02 + i * 0.03 + Math.random() * 0.04;
        c.aim = aim + (Math.random() - 0.5) * (dist > 1.4 ? 0.35 : 0.8);
        c.reach = Math.max(1, Math.min(2.6, dist / c.natural)) * (i % 3 === 0 ? 1 : 0.85 + Math.random() * 0.15);
      });
    },
  };
}

// ---------- Boxwood Hedge ----------
function hedge(seed) {
  const M = mats();
  const r = rng(seed);
  const root = new THREE.Group();
  root.add(mound(0.95, 0.08, seed));
  const g = new THREE.BoxGeometry(1, 1, 1, 14, 10, 10);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const W = 1.65, H = 1.15, D = 1.05;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // rounded box: pull toward an inner box
    const inner = new THREE.Vector3(Math.max(-0.25, Math.min(0.25, v.x)), Math.max(-0.23, Math.min(0.23, v.y)), Math.max(-0.23, Math.min(0.23, v.z)));
    const d = v.clone().sub(inner);
    const len = d.length() || 1;
    v.copy(inner).addScaledVector(d, 0.27 / len);
    const face = v.z > 0.2 ? Math.exp(-((v.x / 0.25) ** 2 + ((v.y - 0.03) / 0.22) ** 2)) : 0;
    v.x *= W * 1.9; v.y *= H * 2; v.z *= D * 2;
    const n = fbm(v.x * 0.35 + 0.5, v.y * 0.35 + v.z * 0.2 + 0.5, 4, 4, seed);
    v.multiplyScalar(1 + (n - 0.5) * 0.24 * (1 - 0.75 * face));
    // it swells a little toward the top, the base is undercut where the foliage thins to bare
    // stems, and the crown has grown out in soft lumps since anyone last clipped it
    const ty = Math.max(0, Math.min(1, (v.y + H) / (2 * H)));
    const flare = 0.93 + 0.12 * ty - 0.16 * Math.max(0, 1 - ty / 0.16) ** 2;
    v.x *= flare; v.z *= flare;
    v.y += THREE.MathUtils.smoothstep(ty, 0.55, 0.95) * (fbm(v.x * 0.3 + 0.31, v.z * 0.3 + 0.17, 3, 3, seed + 11) - 0.45) * 0.8;
    v.y += H;
    pos.setXYZ(i, v.x * 0.5, v.y * 0.5 + 0.02, v.z * 0.5);
  }
  g.computeVertexNormals();
  weldNormals(g);   // the box's six faces are separate grids: weld them so the edges shade round
  // thin, shaded growth low down; sunlit new growth on the crown; a patch that has died back
  colorize(g, (p, c) => {
    const ty = Math.min(1.1, (p.y - 0.02) / (H + 0.05));
    const n = fbm(p.x * 0.2 + 0.23, p.y * 0.2 + p.z * 0.15 + 0.11, 4, 3, seed + 13);
    const shade = 0.55 + Math.min(1, ty) * 0.45;
    const fresh = THREE.MathUtils.smoothstep(ty, 0.82, 1.05);
    c.setRGB(shade * (1 + fresh * 0.16), shade * (1 + fresh * 0.2), shade * (1 - fresh * 0.12));
    const dead = THREE.MathUtils.smoothstep(n, 0.62, 0.7) * 0.75;
    c.r += (0.92 - c.r) * dead; c.g += (0.66 - c.g) * dead; c.b += (0.38 - c.b) * dead;
  });
  const body = new THREE.Mesh(g, M.hedgeBody);
  root.add(body);
  // fuzzy outer leaves
  const cards = [];
  for (let i = 0; i < 260; i++) {
    const i3 = Math.floor(r() * pos.count);
    v.fromBufferAttribute(pos, i3);
    const s = 0.07 + r() * 0.05;
    if (v.z > 0.3 && Math.abs(v.x) < 0.46 && v.y > 0.28 && v.y < 1.0) continue;   // keep the face clear
    cards.push(leafSmall.clone().applyMatrix4(new THREE.Matrix4().compose(v.clone().multiplyScalar(1.03), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(s, s, s))));
  }
  // stray shoots: a season's growth poking out of the crown and upper sides
  const twigs = [];
  {
    const P = new THREE.Vector3(), N = new THREE.Vector3(), nrm = g.attributes.normal;
    for (let i = 0, tries = 0; i < 40 && tries < 900; tries++) {
      const k = Math.floor(r() * pos.count);
      P.fromBufferAttribute(pos, k);
      N.fromBufferAttribute(nrm, k);
      if (P.y < 0.4) continue;
      if (P.z > 0.2 && Math.abs(P.x) < 0.52 && P.y < 1.08) continue;   // keep the face clear
      i++;
      const len = 0.12 + r() * 0.24;
      const dir = N.clone().multiplyScalar(0.7).add(new THREE.Vector3((r() - 0.5) * 0.6, 0.45 + r() * 0.45, (r() - 0.5) * 0.6)).normalize();
      const curve = new THREE.CatmullRomCurve3([
        P.clone().addScaledVector(N, -0.04), P.clone().addScaledVector(dir, len * 0.55),
        P.clone().addScaledVector(dir, len).add(new THREE.Vector3(0, -len * 0.2 * r(), 0)),
      ]);
      twigs.push(taperedTube(curve, 4, 0.006, 4, 0.7));
      for (let l = 0; l < 4; l++) {
        const s = 0.045 + r() * 0.03;
        cards.push(leafSmall.clone().applyMatrix4(new THREE.Matrix4().compose(curve.getPointAt(0.4 + l * 0.18), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(s, s, s))));
      }
    }
  }
  const fuzz = new THREE.Mesh(mergeGeometries(cards), M.boxLeaf);
  fuzz.add(new THREE.Mesh(mergeGeometries(twigs), M.wood));
  root.add(fuzz);
  // bare old stems show under the undercut
  for (let i = 0; i < 7; i++) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.034, 0.3, 6), M.wood);
    st.position.set((r() - 0.5) * 1.3, 0.12, (r() - 0.5) * 0.55);
    st.rotation.set((r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4);
    root.add(st);
  }
  shadowed(root);
  // the old guard's face sits in the clipped front, under one heavy brow; it rides the body's shake
  const face = attachFace('hedge', body, {
    at: [0, 0.66, 0.5], eyeR: 0.07, gap: 0.36, eyeY: 0, eyeZ: 0,
    mouthY: -0.24, mouthZ: -0.005, mouthW: 0.11, teeth: null, brow: 'ledge', lidMat: M.hedge, seed,
  });
  const shake = spring();
  let t = 0, hpK = 1;
  return {
    root, face,
    update(dt) {
      t += dt;
      const s = shake.step(0, dt, 160, 8);
      body.rotation.z = s * 0.05;
      fuzz.rotation.z = s * 0.06;
      const sc = 0.82 + 0.18 * hpK;
      body.scale.set(1, sc, 1); fuzz.scale.set(1, sc, 1);
    },
    hurt(k) { shake.v += 3; hpK = k; },
    attack() {},
  };
}

// ---------- Burrpod Mortar ----------
function burrpod(seed) {
  const M = mats();
  const r = rng(seed);
  const root = new THREE.Group();
  root.add(mound(0.6, 0.14, seed));
  // big lobed squash leaves at the base
  const leaves = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.4;
    const s = 0.55 + r() * 0.2;
    leaves.push(leafRosette.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * 0.1, 0.08, Math.cos(a) * 0.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(1.0 + r() * 0.3, a, 0, 'YXZ')), new THREE.Vector3(s, s, s))));
  }
  root.add(new THREE.Mesh(mergeGeometries(leaves), M.squashLeaf));
  // the stalk is a pivot so the head can recoil
  const arm = new THREE.Group();
  arm.position.set(0, 0.05, -0.05);
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.45, -0.05), new THREE.Vector3(0, 0.85, 0.05), new THREE.Vector3(0, 1.05, 0.22)]);
  const stalk = colorize(taperedTube(curve, 20, 0.065, 12, 0.35, 1, 6), (v, c) => c.setRGB(0.2 + v.y * 0.05, 0.27 + fbm(v.y * 2 + 0.3, 0.5, 4, 2, 9) * 0.1, 0.1));
  arm.add(new THREE.Mesh(stalk, M.stalk));
  // a squash tendril coiling off the stalk
  {
    const b = curve.getPointAt(0.42), pts = [];
    for (let k = 0; k <= 28; k++) {
      const t = k / 28, a = t * Math.PI * 7, rr = 0.045 * Math.min(1, t * 2.5) * (1 - t * 0.5);
      pts.push(new THREE.Vector3(b.x + 0.04 + t * 0.2 + Math.cos(a) * rr, b.y + 0.03 + t * 0.06 + Math.sin(a) * rr, b.z + 0.02 + Math.sin(a + 1) * rr * 0.7));
    }
    arm.add(new THREE.Mesh(taperedTube(new THREE.CatmullRomCurve3(pts), 56, 0.007, 4, 0.6), M.hogSkin));
  }
  // warty, ribbed gourd
  const head = new THREE.Group();
  head.position.copy(curve.getPointAt(1));
  const gg = new THREE.SphereGeometry(0.27, 32, 24);
  const gp = gg.attributes.position;
  const vv = new THREE.Vector3();
  const wartK = new Float32Array(gp.count);
  for (let i = 0; i < gp.count; i++) {
    vv.fromBufferAttribute(gp, i);
    const ang = Math.atan2(vv.x, vv.z);
    const rib = Math.abs(Math.sin(ang * 5)) * 0.035;
    const wart = Math.max(0, fbm(vv.x * 2 + 0.5, vv.y * 2 + vv.z + 0.5, 6, 2, seed) - 0.62) * 0.25;
    wartK[i] = wart;
    const len = vv.length();
    vv.multiplyScalar((len - rib + wart) / len);
    vv.y *= 1.25;
    gp.setXYZ(i, vv.x, vv.y, vv.z);
  }
  gg.computeVertexNormals();
  // dark bottle green, pale broken stripes down the ridges, tan warts (a pale yellow gourd on a
  // stalk read as a sunflower from the board)
  {
    const pale = new THREE.Color(0.42, 0.46, 0.28), wartC = new THREE.Color(0.5, 0.45, 0.3);
    let wi = 0;
    colorize(gg, (v, c) => {
      const n = fbm(v.x * 3 + 0.5, v.y * 3 + 0.5, 4, 4, seed + 3);
      const ridge = Math.pow(1 - Math.abs(Math.sin(Math.atan2(v.x, v.z) * 5)), 3);
      const fleck = fbm(v.x * 9 + 0.5, v.y * 9 + 0.5, 4, 3, seed + 4);
      c.setRGB(0.15 + n * 0.08, 0.23 + n * 0.08, 0.09 + n * 0.03);
      c.lerp(pale, Math.min(1, ridge * (0.25 + fleck * 0.7) + Math.max(0, fleck - 0.66) * 1.6) * 0.65);
      c.lerp(wartC, Math.min(1, wartK[wi++] * 18));
    });
  }
  gg.rotateX(0.9);
  const gourd = new THREE.Mesh(gg, M.gourd);
  gourd.position.set(0, 0.12, 0.1);
  head.add(gourd);
  // burrs ripening on the crown: what it lobs
  {
    const B = burrGeometry(0.17), burrs = [];
    for (const [x, y, z, s] of [[0, 0.37, -0.07, 0.48], [0.12, 0.33, -0.04, 0.4], [-0.12, 0.34, -0.05, 0.43], [0.04, 0.3, -0.17, 0.36]]) {
      burrs.push(B.clone().rotateY(x * 20).scale(s, s, s).translate(x, y, z));
    }
    head.add(new THREE.Mesh(mergeGeometries(burrs), M.burr));
  }
  arm.add(head);
  root.add(arm);
  shadowed(root);
  // the gunner's face is on the gourd; the head swings round to follow what its eyes track
  const face = attachFace('burrpod', head, {
    at: [0, 0.1, 0.39], tilt: -0.15, eyeR: 0.045, gap: 0.13, eyeY: 0.03, eyeZ: 0,
    mouthY: -0.075, mouthZ: -0.01, mouthW: 0.055, teeth: null, brow: 'ridge', lidMat: M.gourdSkin, seed,
  });
  const rec = spring();
  let t = 0, charge = 0, aimYaw = 0;
  return {
    root, face,
    update(dt) {
      t += dt;
      if (charge > 0) charge -= dt;
      const target = charge > 0.12 ? -0.45 : 0;
      const x = rec.step(target, dt, charge > 0 ? 70 : 220, charge > 0 ? 10 : 9);
      arm.rotation.x = x + Math.sin(t * 1.1) * 0.03;
      arm.rotation.z = Math.sin(t * 0.8) * 0.02;
      aimYaw = Math.max(-0.5, Math.min(0.5, (aimYaw + face.gaze.yaw * dt * 1.6) * (1 - dt * 0.15)));
      head.rotation.y = aimYaw;
    },
    attack() { charge = 0.35; },
    muzzle(out = new THREE.Vector3()) { return gourd.getWorldPosition(out); },
  };
}

// ---------- Stranglevine ----------
function strangle(seed) {
  const M = mats();
  const r = rng(seed);
  const root = new THREE.Group();
  root.add(mound(0.75, 0.12, seed));
  const roots = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r() * 0.4;
    const L = 0.6 + r() * 0.5;
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      pts.push(new THREE.Vector3(Math.sin(a + Math.sin(t * 4 + i) * 0.3) * L * t, 0.06 + Math.sin(t * Math.PI) * 0.12 + (r() - 0.5) * 0.04, Math.cos(a + Math.sin(t * 4 + i) * 0.3) * L * t));
    }
    roots.push(taperedTube(new THREE.CatmullRomCurve3(pts), 16, 0.045, 7, 0.8));
  }
  // knotted central stump
  const stump = new THREE.CylinderGeometry(0.09, 0.16, 0.42, 10, 6);
  const sp = stump.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
    const n = fbm(x * 3 + 0.5, y * 3 + z * 2 + 0.5, 4, 3, seed);
    sp.setXYZ(i, x * (0.8 + n * 0.5), y + 0.21, z * (0.8 + n * 0.5));
  }
  stump.computeVertexNormals();
  roots.push(stump);
  root.add(new THREE.Mesh(mergeGeometries(roots), M.root));
  const lv = [];
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = 0.1 + r() * 0.5, s = 0.16 + r() * 0.1;
    lv.push(leafRosette.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * d, 0.14, Math.cos(a) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9 + r() * 0.5, a, 0, 'YXZ')), new THREE.Vector3(s, s, s))));
  }
  root.add(new THREE.Mesh(mergeGeometries(lv), M.squashLeaf));
  // erupting tendrils: coil up around a target, then sink
  const tendrils = [];
  for (let i = 0; i < 4; i++) {
    const pts = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      pts.push(new THREE.Vector3(Math.cos(t * 9 + i) * 0.22 * (1 - t * 0.4), t * 1.0, Math.sin(t * 9 + i) * 0.22 * (1 - t * 0.4)));
    }
    const m = new THREE.Mesh(taperedTube(new THREE.CatmullRomCurve3(pts), 48, 0.035, 6, 0.85), M.root);
    m.visible = false;
    m.scale.set(1, 0.001, 1);
    root.add(m);
    tendrils.push({ m, life: 0 });
  }
  // the lurker peers out of a knot on the stump, swaying like something waiting
  const lump = new THREE.Group();
  lump.position.set(0, 0.3, 0.05);
  const k = knot(0.13, 0.14, 0.115, seed + 9, M.root);
  lump.add(k);
  root.add(lump);
  shadowed(root);
  const face = attachFace('strangle', lump, {
    at: [0, 0.01, 0.11], tilt: -0.25, eyeR: 0.032, gap: 0.09, eyeY: 0.02, eyeZ: 0,
    mouthY: -0.055, mouthZ: -0.008, mouthW: 0.048, teeth: 'pegs', brow: 'ridge', lidMat: M.root, seed,
  });
  let t = 0;
  return {
    root, face,
    update(dt) {
      t += dt;
      lump.rotation.z = Math.sin(t * 0.8) * 0.07;
      lump.rotation.y = face.gaze.yaw * 0.4;
      for (const td of tendrils) {
        if (td.life <= 0) { td.m.visible = false; continue; }
        td.life -= dt;
        const age = 1.1 - td.life;
        const k = age < 0.25 ? age / 0.25 : td.life < 0.3 ? td.life / 0.3 : 1;
        td.m.scale.set(1, Math.max(0.001, k), 1);
        td.m.rotation.y += dt * 0.6;
      }
    },
    attack(targetsLocal) {
      targetsLocal.slice(0, 4).forEach((p, i) => {
        const td = tendrils[i];
        td.m.position.set(p.x, 0.05, p.z);
        td.m.visible = true;
        td.life = 1.1;
      });
    },
  };
}

// ---------- Hogweed ----------
function hogweed(seed) {
  const M = mats();
  const r = rng(seed);
  const root = new THREE.Group();
  root.add(mound(0.6, 0.12, seed));
  const lv = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r() * 0.5, s = 0.75 + r() * 0.3;
    lv.push(leafRosette.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * 0.08, 0.06, Math.cos(a) * 0.08), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75 + r() * 0.3, a, 0, 'YXZ')), new THREE.Vector3(s, s * 1.2, s))));
  }
  root.add(new THREE.Mesh(mergeGeometries(lv), M.hogLeaf));
  const stem = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.03, 0.8, 0), new THREE.Vector3(-0.02, 1.6, 0.04), new THREE.Vector3(0, 2.15, 0.12)]);
  const sg = colorize(taperedTube(curve, 30, 0.05, 10, 0.45), (v, c) => {
    const blotch = fbm(v.x * 8 + 0.5, v.y * 3 + 0.5, 6, 3, seed) > 0.58;
    if (blotch) c.setRGB(0.32, 0.1, 0.2); else c.setRGB(0.3, 0.4, 0.16);
  });
  stem.add(new THREE.Mesh(sg, M.stalk));
  // compound umbel of tiny white flowers
  const top = curve.getPointAt(1);
  const umbel = new THREE.Group();
  umbel.position.copy(top);
  const flowers = [], rays = [];
  const rayGeo = new THREE.CylinderGeometry(0.004, 0.006, 1, 4).translate(0, 0.5, 0);
  const tiny = new THREE.SphereGeometry(0.011, 5, 4);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2, el = 0.5 + r() * 0.25, L = 0.3 + r() * 0.1;
    const dir = new THREE.Vector3(Math.sin(a) * Math.sin(el), Math.cos(el), Math.cos(a) * Math.sin(el));
    rays.push(rayGeo.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), new THREE.Vector3(1, L, 1))));
    const end = dir.clone().multiplyScalar(L);
    for (let f = 0; f < 14; f++) {
      const fa = r() * Math.PI * 2, fr = Math.sqrt(r()) * 0.07;
      flowers.push(tiny.clone().translate(end.x + Math.sin(fa) * fr, end.y + 0.02 + (r() - 0.5) * 0.015, end.z + Math.cos(fa) * fr));
    }
  }
  umbel.add(new THREE.Mesh(mergeGeometries(rays), M.umbelRay));
  umbel.add(new THREE.Mesh(mergeGeometries(flowers), M.flower));
  // the elder's face: a swollen node under the flower head, which hangs over it like white hair
  const bulb = knot(0.1, 0.12, 0.09, seed + 2, M.hogSkin);
  bulb.position.set(0, -0.07, 0);
  umbel.add(bulb);
  stem.add(umbel);
  root.add(stem);
  shadowed(root);
  const face = attachFace('hogweed', umbel, {
    at: [0, -0.07, 0.083], tilt: 0.25, eyeR: 0.03, gap: 0.075, eyeY: 0.025, eyeZ: 0,
    mouthY: -0.05, mouthZ: -0.006, mouthW: 0.04, teeth: null, brow: 'bushy', lidMat: M.hogSkin, browMat: M.flower, browScale: 0.9, seed,
  });
  const tilt = spring();
  let t = 0, spray = 0;
  return {
    root, face,
    update(dt) {
      t += dt;
      if (spray > 0) spray -= dt;
      const x = tilt.step(spray > 0 ? 0.55 : 0, dt, 60, 9);
      stem.rotation.x = x + Math.sin(t * 0.7) * 0.025;
      stem.rotation.z = Math.sin(t * 0.55) * 0.03;
    },
    attack() { spray = 0.7; },
    muzzle(out = new THREE.Vector3()) { return umbel.getWorldPosition(out); },
  };
}

const BUILDERS = { bramble, hedge, burrpod, strangle, hogweed };

export function createPlant(type, seed = Math.random()) {
  const p = BUILDERS[type](Math.floor(seed * 1e6) + 1);
  p.type = type;
  const SCALE = { bramble: 1.45, hedge: 1.12, burrpod: 1.4, strangle: 1.5, hogweed: 1.18 }[type];
  const holder = new THREE.Group();
  p.root.scale.setScalar(SCALE);
  holder.add(p.root);
  const inner = p.root;
  p.root = holder;
  p.inner = inner;
  const baseUpdate = p.update;
  const baseAttack = p.attack;
  const face = p.face;
  const hurtSpring = spring();
  let sink = 0, dying = false, resolve = null;
  p.attack = (...args) => { baseAttack(...args); face?.strike(); };
  // what the face watches: a world position (or null) and how close the danger is (0..1)
  p.sense = (worldPos, alert) => face?.sense(worldPos, alert);
  p.update = (dt) => {
    baseUpdate(dt);
    face?.update(dt);
    const s = hurtSpring.step(0, dt, 200, 10);
    p.root.rotation.z = s * 0.04;
    if (dying) {
      sink = Math.min(1, sink + dt / 1.1);
      p.root.scale.set(1 + sink * 0.1, Math.max(0.02, 1 - sink), 1 + sink * 0.1);
      p.root.rotation.x = sink * 0.3;
      if (sink >= 1 && resolve) { resolve(); resolve = null; }
    }
  };
  const baseHurt = p.hurt;
  p.hurt = (k = 1) => { hurtSpring.v += 2.5; if (baseHurt) baseHurt(k); face?.hurt(k); };
  p.die = () => { dying = true; face?.die(); return new Promise(res => { resolve = res; }); };
  // every plant's geometry is its own (merged from clones), except the face's shared eyes, lids
  // and mouth; all materials are shared. Free it once the plant has left the scene, or each one
  // ever planted stays on the GPU for the rest of the session.
  p.dispose = () => p.root.traverse(o => { if (o.isMesh && !o.geometry.userData.shared) o.geometry.dispose(); });
  return p;
}

// a translucent copy for placement preview
const ghostMat = new THREE.MeshStandardMaterial({ color: '#9fd27a', transparent: true, opacity: 0.42, depthWrite: false, roughness: 0.6 });
const ghostBad = new THREE.MeshStandardMaterial({ color: '#d2584a', transparent: true, opacity: 0.42, depthWrite: false, roughness: 0.6 });
export function createGhost(type) {
  const p = createPlant(type, 0.5);
  p.root.traverse(o => { if (o.isMesh) { o.material = ghostMat; o.castShadow = false; o.receiveShadow = false; } });
  return {
    root: p.root,
    setValid(ok) { p.root.traverse(o => { if (o.isMesh) o.material = ok ? ghostMat : ghostBad; }); },
    update: p.update,
  };
}

// render a portrait for the HUD card
export function renderPlantIcon(renderer, type) {
  const size = 224;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1.2, 0.1, 50);
  const p = createPlant(type, 0.42);
  p.update(0.016);
  scene.add(p.root);
  const box = new THREE.Box3().setFromObject(p.root);
  const c = box.getCenter(new THREE.Vector3());
  const h = Math.max(box.max.y - box.min.y, (box.max.x - box.min.x) * 0.7);
  cam.position.set(c.x + h * 0.9, c.y + h * 0.55, c.z + h * 2.1);
  cam.lookAt(c.x, c.y - h * 0.05, c.z);
  const key = new THREE.DirectionalLight('#ffc48a', 3.2);
  key.position.set(4, 3, 3);
  const fill = new THREE.HemisphereLight('#8aa0c0', '#2a2015', 1.1);
  scene.add(key, fill);
  const rt = new THREE.WebGLRenderTarget(Math.round(size * 1.2), size, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const prevTarget = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, cam);
  const w = rt.width, hh = rt.height;
  const buf = new Uint8Array(w * hh * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w, hh, buf);
  renderer.setRenderTarget(prevTarget);
  renderer.toneMapping = prevTone;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hh;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(w, hh);
  const enc = (x) => { const v = x / 255 * 1.35; const t = v / (1 + v * 0.35); return Math.min(255, Math.pow(t, 1 / 2.2) * 255); };
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((hh - 1 - y) * w + x) * 4, di = (y * w + x) * 4;
      img.data[di] = enc(buf[si]); img.data[di + 1] = enc(buf[si + 1]); img.data[di + 2] = enc(buf[si + 2]); img.data[di + 3] = buf[si + 3];
    }
  }
  ctx.putImageData(img, 0, 0);
  rt.dispose();
  p.dispose();
  return cv.toDataURL('image/png');
}
