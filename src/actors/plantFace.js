// The defenders' faces: wet eyes set into bark and leaf, lids that blink and scowl, brows,
// and a mouth that snarls, grins, purses or spits. faceExpr.js decides the expression; this
// file builds the parts and poses them. A face group looks down its local +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PERSONALITIES, newFaceState, stepFace, expression, lidEdges } from './faceExpr.js';
import { rng } from '../engine/textures.js';

// ---------- eyes ----------
// a sphere's UV seam puts its +z pole at u = 0.25, v = 0.5: the iris is painted there
const eyeTex = new Map();
function eyeMaterial(type) {
  if (eyeTex.has(type)) return eyeTex.get(type);
  const P = PERSONALITIES[type];
  const W = 256, H = 128, cx = W * 0.25, cy = H * 0.5, R = H * 0.17;
  const r = rng(type.length * 977 + 13);
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  const x = base.getContext('2d');
  // sclera: yellowed, darker and redder away from the iris, a few veins
  const sg = x.createRadialGradient(cx, cy, R, cx, cy, H * 0.75);
  sg.addColorStop(0, P.sclera); sg.addColorStop(0.55, '#b9a48a'); sg.addColorStop(1, '#6e4a3c');
  x.fillStyle = sg; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(140,38,28,0.45)'; x.lineWidth = 0.8;
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2, d0 = R * (2.6 + r() * 1.6);
    let px = cx + Math.cos(a) * d0, py = cy + Math.sin(a) * d0 * 0.8;
    x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 4; k++) {
      const toward = Math.atan2(cy - py, cx - px) + (r() - 0.5) * 1.4;
      px += Math.cos(toward) * R * 0.45; py += Math.sin(toward) * R * 0.45;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  // iris: radial fibres over a gradient, dark limbal ring
  const ig = x.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
  const c = new THREE.Color(P.iris);
  const light = c.clone().lerp(new THREE.Color('#fff4d6'), 0.35).getStyle();
  ig.addColorStop(0, light); ig.addColorStop(0.55, P.iris); ig.addColorStop(0.88, c.clone().multiplyScalar(0.45).getStyle()); ig.addColorStop(1, '#120a06');
  x.fillStyle = ig; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.fill();
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    x.strokeStyle = r() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,240,200,0.18)';
    x.lineWidth = 0.6;
    x.beginPath(); x.moveTo(cx + Math.cos(a) * R * 0.32, cy + Math.sin(a) * R * 0.32); x.lineTo(cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92); x.stroke();
  }
  // pupil
  const drawPupil = ctx => {
    ctx.fillStyle = '#050302';
    ctx.beginPath();
    if (P.pupil === 'slit') ctx.ellipse(cx, cy, R * 0.12, R * 0.86, 0, 0, Math.PI * 2);
    else ctx.arc(cx, cy, R * P.pupilSize, 0, Math.PI * 2);
    ctx.fill();
  };
  drawPupil(x);
  // emission: the iris alone, so eyes catch the porch light at dusk
  const em = document.createElement('canvas'); em.width = W; em.height = H;
  const e = em.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  const eg = e.createRadialGradient(cx, cy, R * 0.25, cx, cy, R);
  eg.addColorStop(0, P.iris); eg.addColorStop(0.8, c.clone().multiplyScalar(0.6).getStyle()); eg.addColorStop(1, '#000');
  e.fillStyle = eg; e.beginPath(); e.arc(cx, cy, R, 0, Math.PI * 2); e.fill();
  drawPupil(e);
  const map = new THREE.CanvasTexture(base); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(em); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshPhysicalMaterial({
    map, emissiveMap, emissive: '#ffffff', emissiveIntensity: 0.85,
    roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.04,
  });
  eyeTex.set(type, m);
  return m;
}

// eyes, lids and mouths are shared by every plant: marked so a plant's dispose() leaves them be
const EYE = new THREE.SphereGeometry(1, 22, 14);
const LID_UP = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const LID_LO = new THREE.SphereGeometry(1, 20, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
EYE.userData.shared = LID_UP.userData.shared = LID_LO.userData.shared = true;

// ---------- brows (in eye radii) ----------
function browGeometry(style, seed) {
  const r = rng(seed);
  if (style === 'thorn') {
    const parts = [new THREE.CylinderGeometry(0.2, 0.28, 2.5, 6).rotateZ(Math.PI / 2)];
    for (let i = 0; i < 3; i++) {
      const x = -0.9 + i * 0.9 + (r() - 0.5) * 0.2;
      parts.push(new THREE.ConeGeometry(0.11, 0.6, 4).translate(0, 0.3, 0).rotateZ((r() - 0.5) * 0.8 - 0.3).translate(x, 0.18, 0.05));
    }
    return mergeGeometries(parts.map(g => g.toNonIndexed()));
  }
  if (style === 'ledge') return new THREE.CapsuleGeometry(0.55, 1, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.75, 0.8);
  if (style === 'bushy') {
    const parts = [];
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      parts.push(new THREE.SphereGeometry(0.2 + r() * 0.12, 6, 5).translate(-1.3 + t * 2.6, Math.sin(t * Math.PI) * 0.25 + (r() - 0.3) * 0.25, (r() - 0.5) * 0.2));
    }
    return mergeGeometries(parts);
  }
  return new THREE.CapsuleGeometry(0.2, 1.9, 3, 8).rotateZ(Math.PI / 2);   // ridge
}

// ---------- mouth ----------
// One dark cavity (plus teeth) whose shapes are morph targets: open, curve (+smile/-frown),
// smirk (one corner up) and pucker. Teeth ride along with the lip they hang from.
const MOUTH_COLORS = { cavity: new THREE.Color('#1d0905'), deep: new THREE.Color('#070201'), thorn: new THREE.Color('#c9b48d'), peg: new THREE.Color('#8f7350') };
const mouthGeo = new Map();
function mouthGeometry(type, w, teeth) {
  const k = type + w + teeth;
  if (mouthGeo.has(k)) return mouthGeo.get(k);
  const parts = [];        // { geo, anchorY, color(v) }
  const cav = new THREE.SphereGeometry(1, 24, 12).scale(w, w * 0.16, w * 0.5);
  parts.push({ geo: cav, anchor: null, color: v => MOUTH_COLORS.cavity.clone().lerp(MOUTH_COLORS.deep, Math.min(1, Math.max(0, 0.5 - v.z / w))) });
  if (teeth) {
    const r = rng(w * 1e4);
    const n = teeth === 'thorns' ? 5 : 3;
    for (const side of [1, -1]) {
      if (teeth === 'pegs' && side < 0) continue;
      for (let i = 0; i < n; i++) {
        const tx = (-0.62 + (i / (n - 1)) * 1.24) * w + (r() - 0.5) * w * 0.08;
        const ay = side * w * 0.12;
        const geo = teeth === 'thorns'
          ? new THREE.ConeGeometry(w * 0.07, w * (0.26 + r() * 0.1), 4).rotateX(side > 0 ? Math.PI : 0).translate(tx, ay - side * w * 0.13, w * 0.32)
          : new THREE.BoxGeometry(w * 0.16, w * (0.16 + r() * 0.1), w * 0.1).translate(tx, ay - w * 0.08, w * 0.34);
        parts.push({ geo, anchor: ay, color: () => teeth === 'thorns' ? MOUTH_COLORS.thorn : MOUTH_COLORS.peg });
      }
    }
  }
  const geos = [];
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    const pos = g.attributes.position, n = pos.count;
    const col = new Float32Array(n * 3), open = new Float32Array(n * 3), curve = new Float32Array(n * 3), smirk = new Float32Array(n * 3), pucker = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i);
      const c = p.color(v); col.set([c.r, c.g, c.b], i * 3);
      const ay = p.anchor ?? v.y;               // teeth move with their lip, not by their own shape
      const u = Math.max(-1, Math.min(1, v.x / w));
      open[i * 3 + 1] = ay * 4.2 * (1 - u * u);
      curve[i * 3 + 1] = w * 0.42 * (u * u - 0.25);
      smirk[i * 3 + 1] = w * 0.5 * Math.max(0, u) ** 2;
      smirk[i * 3] = w * 0.08 * Math.max(0, u);
      pucker[i * 3] = -v.x * 0.5;
      pucker[i * 3 + 1] = ay * 1.4;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.morphAttributes.position = [open, curve, smirk, pucker].map(a => new THREE.BufferAttribute(a, 3));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false);
  merged.morphTargetsRelative = true;
  merged.computeBoundingSphere();
  merged.boundingSphere.radius *= 2;
  merged.userData.shared = true;
  mouthGeo.set(k, merged);
  return merged;
}
let mouthMat = null;
const mouthMaterial = () => mouthMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });

const tmp = new THREE.Vector3();

// build a face on `parent` at `at` (parent-local), looking down `tilt`-pitched +z
export function attachFace(type, parent, o) {
  const P = PERSONALITIES[type];
  const S = newFaceState();
  const group = new THREE.Group();
  group.position.set(...o.at);
  group.rotation.x = o.tilt || 0;
  parent.add(group);
  const eR = o.eyeR, half = o.gap / 2;
  const eyeMat = eyeMaterial(type);
  const eyes = [], lids = [], lowers = [], slants = [], brows = [];
  const browGeo = browGeometry(o.brow, o.seed || 7);
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const socket = new THREE.Group();
    socket.position.set(side * half, o.eyeY || 0, o.eyeZ || 0);
    group.add(socket);
    const eye = new THREE.Mesh(EYE, eyeMat);
    eye.scale.setScalar(eR);
    socket.add(eye);
    const slant = new THREE.Group();
    socket.add(slant);
    const lid = new THREE.Mesh(LID_UP, o.lidMat);
    lid.scale.setScalar(eR * 1.13);
    slant.add(lid);
    const lower = new THREE.Mesh(LID_LO, o.lidMat);
    lower.scale.setScalar(eR * 1.1);
    socket.add(lower);
    eyes.push(eye); lids.push(lid); lowers.push(lower); slants.push(slant);
    if (o.brow !== 'ledge') {
      const b = new THREE.Mesh(browGeo, o.browMat || o.lidMat);
      b.scale.setScalar(eR * (o.browScale || 1));
      if (side > 0) b.scale.x *= -1;
      socket.add(b);
      brows.push(b);
    }
  }
  let uni = null;
  if (o.brow === 'ledge') {
    uni = new THREE.Mesh(browGeo, o.browMat || o.lidMat);
    uni.scale.set((o.gap + eR * 2.6) / 2.1, eR, eR);    // the capsule is 2.1 units wide
    group.add(uni);
  }
  const mouth = new THREE.Mesh(mouthGeometry(type, o.mouthW, o.teeth), mouthMaterial());
  mouth.position.set(0, o.mouthY, o.mouthZ || 0);
  mouth.morphTargetInfluences = [0, 0, 0, 0];
  group.add(mouth);
  group.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = m.material !== eyeMat; } });

  let target = null;
  const gaze = { yaw: 0, pitch: 0 };
  const api = {
    group, gaze,
    // a world position to watch (or null to look about), and how alarmed to be (0..1)
    sense(worldPos, alert = 0) {
      S.alertGoal = alert;
      if (worldPos) target = (target || new THREE.Vector3()).copy(worldPos); else target = null;
    },
    strike() { S.atk = 1; },
    hurt(k = 1) { S.pain = 1; S.hp = k; },
    die() { S.dying = true; },
    update(dt) {
      stepFace(P, S, dt);
      const E = expression(P, S);
      // gaze: lock onto the watched zombie, otherwise glance about
      let gy = S.sacX, gp = S.sacY;
      if (target && group.parent) {
        group.worldToLocal(tmp.copy(target));
        gy = Math.atan2(tmp.x, Math.max(0.05, tmp.z));
        gp = Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z));
        gy += S.sacX * 0.15; gp += S.sacY * 0.15;
      }
      gy = Math.max(-0.7, Math.min(0.7, gy)); gp = Math.max(-0.45, Math.min(0.4, gp));
      const k = Math.min(1, dt * P.gazeSpeed);
      gaze.yaw += (gy - gaze.yaw) * k; gaze.pitch += (gp - gaze.pitch) * k;
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        eyes[i].rotation.set(-gaze.pitch, gaze.yaw - side * 0.04, 0);
        // the lower lid's edge sits at ylo on the eye's face; the upper closes down past it
        const { up: yup, lo: ylo } = lidEdges(E, i);
        lids[i].rotation.x = -Math.asin(Math.max(-0.99, Math.min(0.99, yup)));
        lowers[i].rotation.x = -Math.asin(Math.max(-0.99, Math.min(0.99, ylo)));
        // the lids follow the eye up and down a little, the way real ones do
        lids[i].rotation.x -= gaze.pitch * 0.35;
        // a scowl tilts the open lid; a shut lid lies level so no corner gapes
        slants[i].rotation.z = -side * E.slant * 0.9 * Math.min(1, 0.15 + E.open[i] * 1.6);
        if (brows[i]) {
          const b = brows[i];
          b.position.set(side * eR * 0.1, eR * (1.38 - E.brow[i] * 0.42), eR * 0.62);
          b.rotation.z = -side * (E.slant * 1.15 + E.brow[i] * 0.25);
        }
      }
      if (uni) {
        uni.position.set(0, (o.eyeY || 0) + eR * (1.3 - (E.brow[0] + E.brow[1]) * 0.2), (o.eyeZ || 0) + eR * 0.55);
        uni.rotation.z = 0;
      }
      const m = E.mouth;
      mouth.morphTargetInfluences[0] = m.open;
      mouth.morphTargetInfluences[1] = m.curve;
      mouth.morphTargetInfluences[2] = m.smirk;
      mouth.morphTargetInfluences[3] = m.pucker;
      // restless faces tremble when the dead are close; a strike pushes the face forward
      if (P.fidget) group.position.y = o.at[1] + Math.sin(S.t * 13) * 0.004 * P.fidget * S.alert;
      group.position.z = o.at[2] + S.atk * 0.02 * (P.fidget + 0.3);
    },
  };
  return api;
}
