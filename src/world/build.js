// Geometry batching: collect transformed pieces and merge them per material,
// so a whole house or a stretch of highway costs a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _n = new THREE.Vector3();

function boxUV(g, scale, offset = [0, 0]) {
  const pos = g.attributes.position, nor = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    _n.fromBufferAttribute(nor, i);
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; }
    else if (ax >= az) { u = z * Math.sign(_n.x || 1); v = y; }
    else { u = -x * Math.sign(_n.z || 1); v = y; }
    uv[i * 2] = u / scale + offset[0];
    uv[i * 2 + 1] = v / scale + offset[1];
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export class Batch {
  constructor() { this.groups = new Map(); }

  add(geo, material, matrix, { uv = null, cast = true, receive = true } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    if (uv) boxUV(g, uv.scale, uv.offset);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const key = material.uuid + (cast ? 'c' : '') + (receive ? 'r' : '');
    if (!this.groups.has(key)) this.groups.set(key, { material, cast, receive, geos: [] });
    this.groups.get(key).geos.push(g);
    return this;
  }

  build(parent, name = 'batch') {
    const meshes = [];
    for (const { material, cast, receive, geos } of this.groups.values()) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      const m = new THREE.Mesh(merged, material);
      m.castShadow = cast;
      m.receiveShadow = receive;
      m.name = name;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      parent.add(m);
      meshes.push(m);
    }
    this.groups.clear();
    return meshes;
  }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export function mat4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return _m.clone().compose(_p, _q, _s);
}

// shared unit primitives (cloned on add)
export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1);
export const CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1);
export const SPH = new THREE.SphereGeometry(0.5, 14, 10);
export const PLANE = new THREE.PlaneGeometry(1, 1);

// box from min/max corners
export function boxAt(batch, mat, x0, y0, z0, x1, y1, z1, opts) {
  return batch.add(BOX, mat, mat4((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)), opts);
}

// a ribbon / swept profile along a curve. profile: [[lateral, height], ...] closed or open.
export function sweep(curve, profile, { segments = 80, uLength = 9, closed = false, vScale = null } = {}) {
  const pts = curve.getSpacedPoints(segments);
  const pos = [], uv = [], idx = [];
  const up = new THREE.Vector3(0, 1, 0);
  let dist = 0;
  const lateral = new THREE.Vector3(), tan = new THREE.Vector3();
  const pc = profile.length;
  // cumulative profile length for v
  const pv = [0];
  for (let j = 1; j < pc; j++) pv.push(pv[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
  const pTotal = pv[pc - 1] || 1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) dist += p.distanceTo(pts[i - 1]);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    tan.subVectors(b, a); tan.y = 0; tan.normalize();
    lateral.crossVectors(up, tan).normalize();
    for (let j = 0; j < pc; j++) {
      const [l, h] = profile[j];
      pos.push(p.x + lateral.x * l, p.y + h, p.z + lateral.z * l);
      uv.push(dist / uLength, vScale ? pv[j] / vScale : pv[j] / pTotal);
    }
  }
  const ring = pc;
  const segs = closed ? pc : pc - 1;
  for (let i = 0; i < pts.length - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % pc;
      const a = i * ring + j, b = i * ring + j2, c = (i + 1) * ring + j, d = (i + 1) * ring + j2;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function std(params) {
  return new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...params });
}
