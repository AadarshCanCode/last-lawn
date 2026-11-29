// What you see from the air: tree lines along the interstate, scrub woods behind
// the houses, and the median light poles. All instanced; cheap at a distance.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, rng, toTexture } from '../engine/textures.js';

// grey leafy canopy (tinted per tree by instance color) + a matching normal map
let CANOPY = null;
function canopy() {
  if (CANOPY) return CANOPY;
  const size = 256, r = rng(515);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d');
  const h = document.createElement('canvas'); h.width = h.height = size;
  const hx = h.getContext('2d');
  x.fillStyle = '#3a3a3a'; x.fillRect(0, 0, size, size);
  hx.fillStyle = '#000'; hx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const px = r() * size, py = r() * size, l = 3 + r() * 5, a = r() * Math.PI, k = 60 + r() * 150;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (px + ox < -12 || px + ox > size + 12 || py + oy < -12 || py + oy > size + 12) continue;
      x.fillStyle = `rgb(${k},${k},${k})`;
      x.beginPath(); x.ellipse(px + ox, py + oy, l, l * 0.55, a, 0, 6.283); x.fill();
      hx.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.3})`;
      hx.beginPath(); hx.ellipse(px + ox, py + oy, l, l * 0.55, a, 0, 6.283); hx.fill();
    }
  }
  const hd = hx.getImageData(0, 0, size, size).data;
  const n = document.createElement('canvas'); n.width = n.height = size;
  const nx = n.getContext('2d'), img = nx.createImageData(size, size);
  const H = (a, b) => hd[(((b + size) % size) * size + ((a + size) % size)) * 4] / 255;
  for (let b = 0; b < size; b++) for (let a = 0; a < size; a++) {
    const dx = (H(a - 1, b) - H(a + 1, b)) * 2.5, dy = (H(a, b + 1) - H(a, b - 1)) * 2.5, len = Math.hypot(dx, dy, 1), o = (b * size + a) * 4;
    img.data[o] = (dx / len * 0.5 + 0.5) * 255; img.data[o + 1] = (dy / len * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / len * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  nx.putImageData(img, 0, 0);
  CANOPY = { map: toTexture(c, { repeat: [3, 2] }), normalMap: toTexture(n, { srgb: false, repeat: [3, 2] }) };
  return CANOPY;
}
import { HWY } from './highway.js';

function crownGeometry(seed) {
  const r = rng(seed);
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const s = 0.45 + r() * 0.5;
    g.scale(s * (0.9 + r() * 0.3), s * (0.7 + r() * 0.4), s * (0.9 + r() * 0.3));
    const a = r() * 6.28, d = i === 0 ? 0 : 0.35 + r() * 0.55;
    g.translate(Math.cos(a) * d, 0.5 + r() * 1.0 + (i === 0 ? 0.6 : 0), Math.sin(a) * d);
    parts.push(g);
  }
  const g = mergeGeometries(parts);
  const p = g.attributes.position, v = new THREE.Vector3();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 1.3 + 3, v.y * 1.3 + v.z * 0.9 + 3, 1, 3, seed + 5);
    v.multiplyScalar(0.84 + n * 0.36);
    p.setXYZ(i, v.x, v.y, v.z);
    const k = 0.45 + n * 0.55 + v.y * 0.1; // lighter on top, darker in the hollows
    col.set([k, k, k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.translate(0, 1.4, 0);
  return g;
}

// dense clumps of trees, instanced; spots = [[x, z, size]]
function trees(parent, spots, seed) {
  const r = rng(seed);
  const crown = crownGeometry(seed);
  const trunk = new THREE.CylinderGeometry(0.1, 0.18, 2.2, 5).translate(0, 1.1, 0);
  const crowns = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ ...canopy(), vertexColors: true, roughness: 0.95, color: '#ffffff' }), spots.length);
  const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: '#2f2822', roughness: 1 }), spots.length);
  const palette = ['#4a4a26', '#5a4824', '#6a4220', '#3c4424', '#5e5a30', '#2f3a22', '#74512a', '#45391f'].map(c => new THREE.Color(c));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  spots.forEach(([x, z, k], i) => {
    const H = 5.5 * k + r() * 2.5, sc = H / 4.6;   // crown geometry is ~4.6 m tall at scale 1
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
    p.set(x, -0.05, z);
    s.set(sc * (0.85 + r() * 0.35), sc, sc * (0.85 + r() * 0.35));
    m.compose(p, q, s); crowns.setMatrixAt(i, m);
    s.set(sc * 0.9, sc * 0.8, sc * 0.9);
    m.compose(p, q, s); trunks.setMatrixAt(i, m);
    c.copy(palette[Math.floor(r() * palette.length)]).multiplyScalar(1.9 + r() * 0.8);   // the canopy map is mid-grey
    crowns.setColorAt(i, c);
  });
  crowns.castShadow = true; crowns.receiveShadow = true;
  trunks.castShadow = true;
  parent.add(crowns, trunks);
  return crowns;
}

function clumps(r, n, region, accept) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const cx = region.x0 + r() * (region.x1 - region.x0), cz = region.z0 + r() * (region.z1 - region.z0);
    const rad = 6 + r() * 18, count = 6 + Math.floor(r() * 26);
    for (let j = 0; j < count; j++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * rad;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (accept(x, z)) out.push([x, z, 0.8 + r() * 0.7]);
    }
  }
  return out;
}

export function buildOutskirts(near, far) {
  const r = rng(77);
  const clear = (x, z) => {
    if (x > HWY.x0 - 8 && x < HWY.x1 + 8) return false;       // the deck
    if (z > -75 && z < 34 && x > 48 && x < 101) return false;  // the ramp and its landing
    if (z > -42 && z < 34 && x > -75 && x < 60) return false;  // Alder Street and the lots
    return true;
  };
  // tree lines along the interstate (only ever seen from the cinematics)
  const corridor = [
    ...clumps(r, 26, { x0: 30, x1: HWY.x0 - 10, z0: -400, z1: -60 }, clear),
    ...clumps(r, 26, { x0: HWY.x1 + 10, x1: 190, z0: -400, z1: 40 }, clear),
  ];
  trees(far, corridor, 5);
  // scrub woods behind the houses and past the far end of the street
  const woods = [
    ...clumps(r, 16, { x0: -110, x1: 70, z0: -140, z1: -48 }, clear),
    ...clumps(r, 6, { x0: -150, x1: -85, z0: -40, z1: 50 }, clear),
  ];
  trees(near, woods, 9);

  const q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), m = new THREE.Matrix4();
  // median light poles on the interstate (sodium heads, mostly dead)
  const poleMat = new THREE.MeshStandardMaterial({ color: '#6b6a66', roughness: 0.6, metalness: 0.6 });
  const headOn = new THREE.MeshStandardMaterial({ color: '#2a2622', emissive: '#ffae5a', emissiveIntensity: 3 });
  const headOff = new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.6 });
  const pole = new THREE.CylinderGeometry(0.09, 0.14, 11, 6).translate(0, 5.5, 0);
  const arm = new THREE.BoxGeometry(2.6, 0.12, 0.12).translate(1.2, 10.9, 0);
  const head = new THREE.BoxGeometry(0.7, 0.16, 0.32).translate(2.4, 10.8, 0);
  const poleGeo = mergeGeometries([pole, arm]);
  const n = Math.floor((HWY.z1 - HWY.z0) / 48);
  const pm = new THREE.InstancedMesh(poleGeo, poleMat, n * 2);
  const hm = new THREE.InstancedMesh(head, headOff, n * 2);
  const hmOn = new THREE.InstancedMesh(head, headOn, n * 2);
  let k = 0, on = 0, off = 0;
  for (let i = 0; i < n; i++) {
    const z = HWY.z0 + 24 + i * 48;
    for (const side of [-1, 1]) {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), side < 0 ? Math.PI : 0);
      m.compose(p.set(HWY.xc, HWY.y + 0.8, z), q, s.set(1, 1, 1));
      pm.setMatrixAt(k++, m);
      if (r() < 0.3) hmOn.setMatrixAt(on++, m); else hm.setMatrixAt(off++, m);
    }
  }
  pm.count = k; hm.count = off; hmOn.count = on;
  pm.castShadow = true;
  far.add(pm, hm, hmOn);
  return { corridor: corridor.length, woods: woods.length };
}
