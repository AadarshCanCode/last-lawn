// Instanced, wind-swayed grass blades.
import * as THREE from 'three';
import { fbm, rng } from '../engine/textures.js';

const windUniforms = { uTime: { value: 0 }, uWind: { value: 1 } };
export function setWindTime(t) { windUniforms.uTime.value = t; }

function bladeGeometry() {
  const segs = 4;
  const pos = [], col = [], nor = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = 0.5 * (1 - t * 0.92);
    const bend = t * t * 0.25;
    pos.push(-w, t, bend, w, t, bend);
    const c = 0.3 + 0.7 * t;
    col.push(c, c, c, c, c, c);
    nor.push(0, 0.85, 0.5, 0, 0.85, 0.5);
    if (i < segs) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

function grassMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWind = windUniforms.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wpos = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float h = position.y;
        float gust = sin(uTime * 0.6 + wpos.x * 0.08) * 0.5 + 0.5;
        float w = sin(uTime * 1.9 + wpos.x * 0.7 + wpos.z * 0.45) * 0.6 + sin(uTime * 3.3 + wpos.z * 1.7) * 0.25;
        float k = h * h * (0.18 + gust * 0.22) * uWind;
        transformed.x += w * k;
        transformed.z += (0.5 + 0.5 * w) * k * 0.6;`);
  };
  return m;
}

// regions: [{x0, x1, z0, z1, density (blades/m²), hMin, hMax, dry}]
export function buildGrass(root, regions, { budget = 70000, seed = 3, y = 0.13 } = {}) {
  const r = rng(seed);
  const geo = bladeGeometry();
  const mat = grassMaterial();
  let area = 0;
  for (const g of regions) area += (g.x1 - g.x0) * (g.z1 - g.z0) * g.density;
  const scale = Math.min(1, budget / area);
  const total = Math.floor(area * scale);
  const mesh = new THREE.InstancedMesh(geo, mat, total);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const c = new THREE.Color();
  // deeper, more varied greens and muted straw (the old set lit up as uniform yellow spikes in the low sun)
  const greens = [new THREE.Color('#3a5522'), new THREE.Color('#46642a'), new THREE.Color('#557034'), new THREE.Color('#2e4419'), new THREE.Color('#4b5c29'), new THREE.Color('#34502a')];
  const dries = [new THREE.Color('#7a6f47'), new THREE.Color('#665a38'), new THREE.Color('#857852'), new THREE.Color('#5a4a32')];
  let n = 0;
  for (const g of regions) {
    const count = Math.floor((g.x1 - g.x0) * (g.z1 - g.z0) * g.density * scale);
    for (let i = 0; i < count && n < total; i++) {
      const x = g.x0 + r() * (g.x1 - g.x0);
      const z = g.z0 + r() * (g.z1 - g.z0);
      const clump = fbm(x * 0.03 + 0.5, z * 0.03 + 0.5, 6, 3, 17);
      if (r() > 0.35 + clump * 0.9) continue;
      const h = g.hMin + (g.hMax - g.hMin) * (r() * 0.6 + clump * 0.6);
      e.set((r() - 0.5) * 0.7, r() * Math.PI * 2, (r() - 0.5) * 0.7);
      q.setFromEuler(e);
      const w = 0.024 + r() * 0.026;
      s.set(w, h, w);
      p.set(x, y, z);
      m.compose(p, q, s);
      mesh.setMatrixAt(n, m);
      const dryK = Math.min(1, g.dry + (fbm(x * 0.05 + 0.2, z * 0.05 + 0.7, 5, 3, 29) - 0.5) * 0.8);
      c.copy(greens[Math.floor(r() * greens.length)]).lerp(dries[Math.floor(r() * dries.length)], Math.max(0, dryK) * r());
      c.multiplyScalar(0.68 + r() * 0.46);
      mesh.setColorAt(n, c);
      n++;
    }
  }
  // shuffle instance order so lowering `count` thins the grass evenly (quality Low)
  {
    const M = mesh.instanceMatrix.array, C = mesh.instanceColor.array, tm = new Float32Array(16);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      tm.set(M.subarray(i * 16, i * 16 + 16)); M.copyWithin(i * 16, j * 16, j * 16 + 16); M.set(tm, j * 16);
      for (let k = 0; k < 3; k++) { const t = C[i * 3 + k]; C[i * 3 + k] = C[j * 3 + k]; C[j * 3 + k] = t; }
    }
  }
  mesh.count = n;
  mesh.userData.setDensity = k => { mesh.count = Math.max(1, Math.floor(n * k)); };
  // flatten / restore blades around a point (dug soil under a plant)
  const original = new Float32Array(mesh.instanceMatrix.array.subarray(0, n * 16));
  const flat = new Map();
  mesh.userData.flatten = (x, zc, radius, on) => {
    const key = x.toFixed(2) + ',' + zc.toFixed(2);
    const arr = mesh.instanceMatrix.array;
    if (on) {
      const list = [];
      for (let i = 0; i < n; i++) {
        const o = i * 16;
        const dx = original[o + 12] - x, dz = original[o + 14] - zc;
        if (dx * dx + dz * dz < radius * radius) {
          list.push(i);
          for (let k = 4; k < 8; k++) arr[o + k] = original[o + k] * 0.12;
        }
      }
      flat.set(key, list);
    } else {
      for (const i of flat.get(key) || []) for (let k = 4; k < 8; k++) arr[i * 16 + k] = original[i * 16 + k];
      flat.delete(key);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  root.add(mesh);
  return mesh;
}
