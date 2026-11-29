// CPU-simulated, GPU-drawn particles: blood, dust, sap, spores, smoke, fire, splinters.
import * as THREE from 'three';
import { softSprite } from '../engine/textures.js';

const VERT = /* glsl */`
  attribute float size;
  attribute float alpha;
  attribute float rot;
  attribute vec3 color;
  uniform float uScale;
  varying float vAlpha;
  varying float vRot;
  varying vec3 vColor;
  #include <fog_pars_vertex>
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = size * uScale / max(0.1, -mvPosition.z);
    vAlpha = alpha; vRot = rot; vColor = color;
    #include <fog_vertex>
  }
`;
const FRAG = /* glsl */`
  uniform sampler2D map;
  varying float vAlpha;
  varying float vRot;
  varying vec3 vColor;
  #include <fog_pars_fragment>
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float s = sin(vRot), co = cos(vRot);
    c = mat2(co, -s, s, co) * c + 0.5;
    vec4 t = texture2D(map, c);
    gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
    if (gl_FragColor.a < 0.004) discard;
    #include <fog_fragment>
  }
`;

class System {
  constructor(scene, max, texture, blending) {
    this.max = max;
    this.n = 0;
    this.p = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('rot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: texture }, uScale: { value: 600 } }]),
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, blending, fog: true,
    });
    this.mat.uniforms.map.value = texture;
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);
    this.geo = g;
  }
  emit(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({
      x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      life: 0, max: o.life || 1, s0: o.size || 0.2, s1: o.size1 ?? (o.size || 0.2),
      r: o.r ?? 1, g: o.g ?? 1, b: o.b ?? 1, a0: o.alpha ?? 1, grav: o.grav ?? 0, drag: o.drag ?? 0,
      rot: o.rot ?? Math.random() * 6.28, spin: o.spin ?? (Math.random() - 0.5), floor: o.floor ?? -100, fadeIn: o.fadeIn ?? 0.05,
    });
  }
  update(dt) {
    const keep = [];
    for (const q of this.p) {
      q.life += dt;
      if (q.life >= q.max) continue;
      q.vy -= q.grav * dt;
      const d = Math.exp(-q.drag * dt);
      q.vx *= d; q.vy *= d; q.vz *= d;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < q.floor) { q.y = q.floor; q.vy *= -0.2; q.vx *= 0.5; q.vz *= 0.5; }
      q.rot += q.spin * dt;
      keep.push(q);
    }
    this.p = keep;
    const n = Math.min(keep.length, this.max);
    for (let i = 0; i < n; i++) {
      const q = keep[i];
      const t = q.life / q.max;
      this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z;
      this.col[i * 3] = q.r; this.col[i * 3 + 1] = q.g; this.col[i * 3 + 2] = q.b;
      this.size[i] = q.s0 + (q.s1 - q.s0) * t;
      const fin = Math.min(1, q.life / q.fadeIn);
      this.alpha[i] = q.a0 * fin * (1 - t) * (1 - t * 0.3);
      this.rot[i] = q.rot;
    }
    this.geo.setDrawRange(0, n);
    for (const k of ['position', 'color', 'size', 'alpha', 'rot']) this.geo.attributes[k].needsUpdate = true;
  }
}

const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;

export function createParticles(scene) {
  const smoke = new System(scene, 1400, softSprite('smoke'), THREE.NormalBlending);
  const soft = new System(scene, 1600, softSprite('soft'), THREE.NormalBlending);
  const glow = new System(scene, 700, softSprite('fire'), THREE.AdditiveBlending);
  const emitters = [];

  const kinds = {
    blood(p, n = 1) {
      for (let i = 0; i < 12 * n; i++) soft.emit({ x: p.x, y: p.y, z: p.z, vx: rnd(1.4), vy: 0.6 + Math.random() * 1.8, vz: rnd(1.4), life: 0.7 + Math.random() * 0.5, size: 0.05 + Math.random() * 0.04, r: 0.22, g: 0.02, b: 0.015, grav: 9, floor: 0.14, alpha: 0.95 });
      for (let i = 0; i < 3 * n; i++) smoke.emit({ x: p.x + rnd(0.1), y: p.y, z: p.z + rnd(0.1), vx: rnd(0.3), vy: 0.2, vz: rnd(0.3), life: 0.8, size: 0.25, size1: 0.6, r: 0.3, g: 0.05, b: 0.04, alpha: 0.35, drag: 2 });
    },
    dust(p, n = 1) {
      for (let i = 0; i < 6 * n; i++) smoke.emit({ x: p.x + rnd(0.3), y: p.y + 0.05, z: p.z + rnd(0.3), vx: rnd(0.6), vy: 0.15 + Math.random() * 0.3, vz: rnd(0.6), life: 1.4 + Math.random(), size: 0.4, size1: 1.3, r: 0.42, g: 0.37, b: 0.3, alpha: 0.32, drag: 1.5 });
    },
    soil(p) {
      for (let i = 0; i < 18; i++) soft.emit({ x: p.x + rnd(0.3), y: p.y + 0.1, z: p.z + rnd(0.3), vx: rnd(1.6), vy: 1 + Math.random() * 2.2, vz: rnd(1.6), life: 0.9, size: 0.06 + Math.random() * 0.06, r: 0.16, g: 0.11, b: 0.07, grav: 9, floor: 0.14 });
      kinds.dust(p, 1.5);
    },
    sap(p, dir) {
      for (let i = 0; i < 46; i++) {
        const sp = 3 + Math.random() * 3.5;
        soft.emit({ x: p.x, y: p.y, z: p.z, vx: dir.x * sp + rnd(1.2), vy: dir.y * sp + 0.6 + rnd(0.8), vz: dir.z * sp + rnd(1.2), life: 0.8 + Math.random() * 0.5, size: 0.05 + Math.random() * 0.05, r: 0.72, g: 0.74, b: 0.25, grav: 7, floor: 0.14, alpha: 0.85 });
      }
      for (let i = 0; i < 10; i++) smoke.emit({ x: p.x, y: p.y, z: p.z, vx: dir.x * 2 + rnd(0.6), vy: dir.y * 2 + rnd(0.3), vz: dir.z * 2 + rnd(0.6), life: 1.4, size: 0.3, size1: 1.4, r: 0.62, g: 0.66, b: 0.3, alpha: 0.28, drag: 1.8 });
    },
    burn(p) {
      soft.emit({ x: p.x + rnd(0.15), y: p.y + Math.random() * 0.8, z: p.z + rnd(0.15), vx: rnd(0.1), vy: 0.4, vz: rnd(0.1), life: 0.6, size: 0.12, size1: 0.3, r: 0.6, g: 0.65, b: 0.25, alpha: 0.4, drag: 1 });
    },
    pod(p) {
      for (let i = 0; i < 22; i++) soft.emit({ x: p.x, y: p.y, z: p.z, vx: rnd(2.5), vy: 1 + Math.random() * 2.5, vz: rnd(2.5), life: 0.8, size: 0.05 + Math.random() * 0.05, r: 0.3, g: 0.28, b: 0.12, grav: 9, floor: 0.14 });
      for (let i = 0; i < 9; i++) smoke.emit({ x: p.x + rnd(0.2), y: p.y, z: p.z + rnd(0.2), vx: rnd(1), vy: 0.4 + Math.random() * 0.6, vz: rnd(1), life: 1.6, size: 0.4, size1: 1.6, r: 0.48, g: 0.46, b: 0.3, alpha: 0.4, drag: 2.2 });
    },
    gas(p) {
      for (let i = 0; i < 26; i++) smoke.emit({ x: p.x + rnd(0.4), y: p.y + Math.random() * 0.6, z: p.z + rnd(0.4), vx: rnd(1.4), vy: 0.2 + Math.random() * 0.7, vz: rnd(1.4), life: 3 + Math.random() * 2, size: 0.6, size1: 2.6, r: 0.4, g: 0.42, b: 0.22, alpha: 0.42, drag: 1.4 });
      kinds.blood(p, 2.5);
    },
    splinter(p) {
      for (let i = 0; i < 10; i++) soft.emit({ x: p.x + rnd(0.3), y: p.y + rnd(0.4), z: p.z, vx: rnd(1.5), vy: 0.6 + Math.random() * 1.5, vz: 0.5 + Math.random() * 1.5, life: 0.9, size: 0.04 + Math.random() * 0.04, r: 0.5, g: 0.36, b: 0.22, grav: 9, floor: 0.14 });
      kinds.dust({ x: p.x, y: p.y - 0.8, z: p.z + 0.3 }, 0.5);
    },
    leaves(p) {
      for (let i = 0; i < 8; i++) soft.emit({ x: p.x + rnd(0.4), y: p.y + 0.4 + Math.random() * 0.5, z: p.z + rnd(0.4), vx: rnd(0.7), vy: 0.3 + Math.random() * 0.8, vz: rnd(0.7), life: 1.4, size: 0.06, r: 0.2, g: 0.3, b: 0.1, grav: 2.5, drag: 1.5, floor: 0.14 });
    },
  };

  // continuous emitters: wreck fires, distant smoke, dust motes in the light
  function addFire(pos, scale = 1) { emitters.push({ kind: 'fire', pos: pos.clone(), scale, acc: 0 }); }
  function addPlume(pos, scale = 1) { emitters.push({ kind: 'plume', pos: pos.clone(), scale, acc: 0 }); }
  function addMotes(center, radius) { emitters.push({ kind: 'motes', pos: center.clone(), radius, acc: 0 }); }

  function update(dt, camera) {
    const h = window.innerHeight;
    const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    smoke.mat.uniforms.uScale.value = soft.mat.uniforms.uScale.value = glow.mat.uniforms.uScale.value = scale;
    for (const e of emitters) {
      e.acc += dt;
      if (e.kind === 'fire') {
        while (e.acc > 0.012) {
          e.acc -= 0.012;
          const k = e.scale, hot = Math.random() < 0.35;
          // a dense low core, plus licking tongues that rise, shrink and redden
          if (hot) glow.emit({ x: e.pos.x + rnd(0.45 * k), y: e.pos.y + Math.random() * 0.2, z: e.pos.z + rnd(0.8 * k), vx: rnd(0.1), vy: 0.5 + Math.random() * 0.5, vz: rnd(0.1), life: 0.35 + Math.random() * 0.25, size: 0.75 * k, size1: 0.35 * k, r: 1.0, g: 0.78, b: 0.42, alpha: 0.9, fadeIn: 0.04 });
          else glow.emit({ x: e.pos.x + rnd(0.55 * k), y: e.pos.y + 0.1 + Math.random() * 0.3, z: e.pos.z + rnd(0.9 * k), vx: rnd(0.25) + 0.15, vy: 1.4 + Math.random() * 1.6, vz: rnd(0.25), life: 0.45 + Math.random() * 0.55, size: 0.6 * k, size1: 0.1, r: 1.0, g: 0.45 + Math.random() * 0.15, b: 0.12, alpha: 0.75, fadeIn: 0.05 });
          if (Math.random() < 0.06) glow.emit({ x: e.pos.x + rnd(0.6), y: e.pos.y + 0.6, z: e.pos.z + rnd(0.8), vx: rnd(0.8) + 0.3, vy: 2.5 + Math.random() * 2.5, vz: rnd(0.8), life: 1.6 + Math.random(), size: 0.05, size1: 0.02, r: 1, g: 0.6, b: 0.25, alpha: 1, fadeIn: 0.02 });
          if (Math.random() > 0.25) continue;
          smoke.emit({ x: e.pos.x + rnd(0.5), y: e.pos.y + 1.2, z: e.pos.z + rnd(0.6), vx: 0.6 + rnd(0.3), vy: 1.4 + Math.random(), vz: rnd(0.3), life: 7, size: 1.4 * e.scale, size1: 7 * e.scale, r: 0.14, g: 0.13, b: 0.13, alpha: 0.5, drag: 0.15, fadeIn: 0.4 });
        }
      } else if (e.kind === 'plume') {
        while (e.acc > 0.25) {
          e.acc -= 0.25;
          smoke.emit({ x: e.pos.x + rnd(3), y: e.pos.y, z: e.pos.z + rnd(3), vx: 1.2 + rnd(0.5), vy: 2.5 + Math.random(), vz: rnd(0.5), life: 22, size: 8 * e.scale, size1: 30 * e.scale, r: 0.2, g: 0.19, b: 0.19, alpha: 0.4, drag: 0.05, fadeIn: 2 });
        }
      } else if (e.kind === 'motes') {
        while (e.acc > 0.08) {
          e.acc -= 0.08;
          glow.emit({ x: e.pos.x + rnd(e.radius), y: 0.3 + Math.random() * 2.5, z: e.pos.z + rnd(e.radius * 0.5), vx: rnd(0.08), vy: 0.03, vz: rnd(0.08), life: 6, size: 0.025, r: 1, g: 0.8, b: 0.55, alpha: 0.5, fadeIn: 1.5 });
        }
      }
    }
    smoke.update(dt); soft.update(dt); glow.update(dt);
  }

  function burst(kind, pos, arg) { (kinds[kind] || kinds.dust)(pos, arg); }

  function clear() { smoke.p = []; soft.p = []; glow.p = []; }

  return { burst, update, addFire, addPlume, addMotes, clear };
}
