// Procedural textures painted on canvases. Everything here is tileable unless noted.
import * as THREE from 'three';

// ---------- noise ----------
function hash2(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// value noise, tileable with the given period. Hashing is inlined (same values as hash2): this
// runs millions of times while the street is built.
export function vnoise(x, y, period, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const p = period >= 0.5 ? Math.round(period) : 1;
  let x0 = xi % p; if (x0 < 0) x0 += p;
  let y0 = yi % p; if (y0 < 0) y0 += p;
  const x1 = x0 + 1 === p ? 0 : x0 + 1, y1 = y0 + 1 === p ? 0 : y0 + 1;
  const sx0 = Math.imul(x0, 374761393), sx1 = Math.imul(x1, 374761393);
  const sy0 = Math.imul(y0, 668265263), sy1 = Math.imul(y1, 668265263);
  const ss = Math.imul(seed, 982451653);
  let h;
  h = (sx0 + sy0 + ss) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const a = (h >>> 0) * 2.3283064365386963e-10;
  h = (sx1 + sy0 + ss) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const b = (h >>> 0) * 2.3283064365386963e-10;
  h = (sx0 + sy1 + ss) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const c = (h >>> 0) * 2.3283064365386963e-10;
  h = (sx1 + sy1 + ss) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; const d = (h >>> 0) * 2.3283064365386963e-10;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// u, v in [0,1); base = lattice cells across the tile
export function fbm(u, v, base, oct = 5, seed = 0, gain = 0.5) {
  let s = 0, amp = 0.5, f = base, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(u * f, v * f, f, seed + i * 31);
    norm += amp; amp *= gain; f *= 2;
  }
  return s / norm;
}

export function rng(seed = 1) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// fill a canvas pixel by pixel; fn(u, v, x, y) returns [r,g,b] in 0..1 and may write height[]
function field(w, h, fn) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h).fill(-1);
  const out = { h: 0, r: -1, a: 1 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      out.h = 0; out.r = -1; out.a = 1;
      const col = fn(x / w, y / h, out, x, y);
      const i = y * w + x, o = i * 4;
      d[o] = clamp01(col[0]) * 255;
      d[o + 1] = clamp01(col[1]) * 255;
      d[o + 2] = clamp01(col[2]) * 255;
      d[o + 3] = clamp01(out.a) * 255;
      height[i] = out.h;
      rough[i] = out.r;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, ctx, height, rough, w, h };
}

function normalCanvas(height, w, h, strength = 2) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = height[y * w + ((x - 1 + w) % w)], r = height[y * w + ((x + 1) % w)];
      const t = height[((y - 1 + h) % h) * w + x], b = height[((y + 1) % h) * w + x];
      let nx = (l - r) * strength, ny = (b - t) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const o = (y * w + x) * 4;
      d[o] = (nx * 0.5 + 0.5) * 255;
      d[o + 1] = (ny * 0.5 + 0.5) * 255;
      d[o + 2] = (nz * 0.5 + 0.5) * 255;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function roughCanvas(rough, w, h, fallback = 0.85) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < w * h; i++) {
    const v = (rough[i] < 0 ? fallback : rough[i]) * 255;
    d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

let maxAniso = 8;
export function setMaxAnisotropy(v) { maxAniso = Math.min(8, v || 1); }

export function toTexture(c, { srgb = true, repeat = [1, 1], clamp = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

function pbr(f, { normalStrength = 2, rough = 0.85 } = {}) {
  return {
    map: toTexture(f.canvas),
    normalMap: toTexture(normalCanvas(f.height, f.w, f.h, normalStrength), { srgb: false }),
    roughnessMap: toTexture(roughCanvas(f.rough, f.w, f.h, rough), { srgb: false }),
  };
}

const cache = new Map();
// what was painted and how long it took (ms), for load profiling: __ll.textureLog
export const textureLog = [];
function memo(key, make) {
  if (!cache.has(key)) {
    const t = performance.now();
    cache.set(key, make());
    textureLog.push([key, Math.round(performance.now() - t)]);
  }
  return cache.get(key);
}

const hexRgb = hex => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

// ---------- surfaces ----------

// Road: u along the road, v across it. lines: [{v, w, color:[r,g,b], dash:0|period}]
export function road(key, lines = [], { size = 1024, wear = 1 } = {}) {
  return memo('road:' + key, () => {
    const r = rng(11);
    const f = field(size, size, (u, v, out) => {
      const n = fbm(u, v, 6, 5, 3);
      const patch = smooth(0.6, 0.63, fbm(u, v, 3, 3, 9));
      const grit = hash2(Math.floor(u * size), Math.floor(v * size), 5);
      const edge = Math.min(v, 1 - v);
      let g = 0.13 + n * 0.07 + (grit - 0.5) * 0.06;
      g = mix(g, 0.085 + n * 0.03, patch * 0.9);
      g *= mix(0.75, 1, smooth(0, 0.08, edge));
      // puddles near the gutters
      const wet = smooth(0.62, 0.7, fbm(u, v, 4, 4, 21)) * (1 - smooth(0.05, 0.2, edge)) * wear;
      out.r = mix(0.88 - patch * 0.05, 0.12, wet);
      g *= 1 - wet * 0.35;
      out.h = grit * 0.35 + n * 0.4 - wet * 0.3;
      let col = [g * 1.02, g, g * 0.98];
      for (const L of lines) {
        const d = Math.abs(v - L.v);
        if (d < L.w / 2) {
          const dashOn = !L.dash || ((u * L.dash) % 1) < 0.5;
          if (dashOn) {
            const worn = smooth(0.25, 0.65, fbm(u, v, 24, 3, 40) + grit * 0.25);
            const a = 0.85 * worn;
            col = [mix(col[0], L.color[0], a), mix(col[1], L.color[1], a), mix(col[2], L.color[2], a)];
            out.h += 0.15 * a;
            out.r = Math.max(out.r, 0.7);
          }
        }
      }
      return col;
    });
    // cracks
    const ctx = f.ctx;
    ctx.strokeStyle = 'rgba(8,8,8,0.75)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 26 * wear; i++) {
      let x = r() * size, y = r() * size;
      let a = r() * Math.PI * 2;
      ctx.lineWidth = 0.6 + r() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = 10 + r() * 40;
      for (let s = 0; s < steps; s++) {
        a += (r() - 0.5) * 1.1;
        x += Math.cos(a) * 6; y += Math.sin(a) * 6;
        ctx.lineTo(x, y);
        if (r() < 0.06) { ctx.moveTo(x, y); a += (r() - 0.5) * 2.5; }
      }
      ctx.stroke();
    }
    return pbr(f, { normalStrength: 3 });
  });
}

export function concrete(key = 'slab', { seams = true, tone = 0.58 } = {}) {
  return memo('concrete:' + key, () => {
    const size = 512;
    const f = field(size, size, (u, v, out, x, y) => {
      const n = fbm(u, v, 5, 5, 7);
      const stain = smooth(0.55, 0.8, fbm(u, v, 3, 4, 13));
      const grit = hash2(x, y, 2);
      let g = tone + (n - 0.5) * 0.12 + (grit - 0.5) * 0.05 - stain * 0.14;
      let h = n * 0.3 + grit * 0.2;
      if (seams) {
        const e = Math.min(u, 1 - u, v, 1 - v);
        if (e < 0.006) { g *= 0.45; h -= 0.8; }
      }
      out.h = h;
      out.r = 0.9 - stain * 0.1;
      return [g * 1.0, g * 0.99, g * 0.96];
    });
    return pbr(f, { normalStrength: 2.2 });
  });
}

export function siding(hex) {
  return memo('siding:' + hex, () => {
    const base = hexRgb(hex);
    const size = 512, boards = 12;
    const f = field(size, size, (u, v, out, x, y) => {
      const t = (v * boards) % 1;
      const board = Math.floor(v * boards);
      const lip = t > 0.92 ? 0.55 : mix(0.82, 1.0, smooth(0, 0.9, t));
      const grain = fbm(u, v * 0.2 + board * 0.37, 16, 3, 5 + board);
      const dirt = smooth(0.45, 0.9, fbm(u, v, 4, 4, 77)) * 0.25 + smooth(0.6, 1, v) * 0.12;
      const peel = smooth(0.74, 0.76, fbm(u, v, 8, 4, 91));
      let s = lip * (0.92 + grain * 0.1) * (1 - dirt);
      let c = [base[0] * s, base[1] * s, base[2] * s];
      if (peel > 0) c = c.map((ch, i) => mix(ch, [0.36, 0.33, 0.29][i] * lip, peel));
      out.h = t * 0.9 + grain * 0.1 - (t > 0.92 ? 0.6 : 0);
      out.r = 0.8;
      return c;
    });
    return pbr(f, { normalStrength: 4 });
  });
}

export function shingles(hex) {
  return memo('shingles:' + hex, () => {
    const base = hexRgb(hex);
    const size = 512, rows = 16, tabs = 8;
    const f = field(size, size, (u, v, out, x, y) => {
      const row = Math.floor(v * rows);
      const t = (v * rows) % 1;
      const uo = (u * tabs + (row % 2) * 0.5) % tabs;
      const tab = Math.floor(uo);
      const tu = uo % 1;
      const tone = 0.75 + hash2(tab, row, 3) * 0.4;
      const gran = hash2(x, y, 9);
      const moss = smooth(0.62, 0.8, fbm(u, v, 4, 4, 55));
      let s = tone * (0.85 + gran * 0.3) * mix(0.6, 1, t);
      const gap = tu < 0.03 || t < 0.06;
      if (gap) s *= 0.35;
      out.h = (gap ? 0 : 0.3 + t * 0.7) + gran * 0.1;
      out.r = 0.92;
      return [mix(base[0] * s, 0.16 * s, moss * 0.6), mix(base[1] * s, 0.2 * s, moss * 0.6), mix(base[2] * s, 0.1 * s, moss * 0.6)];
    });
    return pbr(f, { normalStrength: 3 });
  });
}

export function brick(key = 'red') {
  return memo('brick:' + key, () => {
    const size = 512, rows = 16, cols = 4;
    const f = field(size, size, (u, v, out, x, y) => {
      const row = Math.floor(v * rows);
      const t = (v * rows) % 1;
      const bu = (u * cols + (row % 2) * 0.5) % cols;
      const b = Math.floor(bu), tu = bu % 1;
      const mortar = t < 0.1 || tu < 0.04;
      const tone = 0.7 + hash2(b, row, 17) * 0.45;
      const n = fbm(u, v, 16, 3, 3);
      out.h = mortar ? 0 : 0.6 + n * 0.3;
      out.r = 0.9;
      if (mortar) return [0.42, 0.4, 0.37];
      return [0.42 * tone + n * 0.08, 0.2 * tone + n * 0.04, 0.15 * tone];
    });
    return pbr(f, { normalStrength: 3 });
  });
}

export function bark(key = 'oak') {
  return memo('bark:' + key, () => {
    const w = 256, h = 512;
    const f = field(w, h, (u, v, out) => {
      const n = fbm(u, v, 6, 5, 4);
      const ridge = Math.abs(Math.sin((u * 14 + n * 3.5) * Math.PI));
      const s = 0.18 + ridge * 0.12 + n * 0.08;
      out.h = ridge * 0.8 + n * 0.2;
      out.r = 0.95;
      return [s * 1.05, s * 0.92, s * 0.8];
    });
    return pbr(f, { normalStrength: 4 });
  });
}

export function wood(key = 'plank', hex = '#6b5a45') {
  return memo('wood:' + key, () => {
    const base = hexRgb(hex);
    const size = 256;
    const f = field(size, size, (u, v, out) => {
      const n = fbm(u, v, 4, 4, 8);
      const grain = Math.sin((v * 40 + n * 6) * Math.PI) * 0.5 + 0.5;
      const s = 0.75 + grain * 0.2 + n * 0.15;
      out.h = grain * 0.4;
      out.r = 0.85;
      return [base[0] * s, base[1] * s, base[2] * s];
    });
    return pbr(f, { normalStrength: 1.5 });
  });
}

// turned garden soil: fine crumb over a broad damp/dry mottle, with round grey pebbles (one
// jittered point per cell; the cells wrap so the tile stays seamless)
export function soil() {
  return memo('soil', () => {
    const size = 256, cells = 40;
    const f = field(size, size, (u, v, out) => {
      const n = fbm(u, v, 6, 5, 12);
      const crumb = fbm(u, v, 48, 3, 19);
      const cx = Math.floor(u * cells), cy = Math.floor(v * cells);
      let peb = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const gx = cx + ox, gy = cy + oy;
        const wx = ((gx % cells) + cells) % cells, wy = ((gy % cells) + cells) % cells;
        if (hash2(wx, wy, 4) < 0.82) continue;
        const px = (gx + hash2(wx, wy, 5)) / cells, py = (gy + hash2(wx, wy, 6)) / cells;
        const r = (0.18 + hash2(wx, wy, 7) * 0.3) / cells;
        const d = Math.hypot(u - px, v - py) / r;
        if (d < 1) peb = Math.max(peb, 1 - d * d);
      }
      const s = 0.13 + n * 0.12 + (crumb - 0.5) * 0.08 + (peb > 0 ? 0.08 + peb * 0.06 : 0);
      out.h = n * 0.5 + crumb * 0.3 + peb * 0.7;
      out.r = peb > 0 ? 0.7 : 0.97;
      return peb > 0 ? [s * 0.95, s * 0.92, s * 0.86] : [s * 1.08, s * 0.86, s * 0.66];
    });
    return pbr(f, { normalStrength: 3 });
  });
}

export function turf(key = 'lawn', { dry = 0.3 } = {}) {
  return memo('turf:' + key, () => {
    const size = 512;
    const f = field(size, size, (u, v, out, x, y) => {
      const n = fbm(u, v, 8, 5, 31);
      const d = smooth(0.45, 0.75, fbm(u, v, 3, 4, 41)) * dry;
      const bare = smooth(0.7, 0.8, fbm(u, v, 5, 4, 51)) * dry;
      const gr = hash2(x, y, 6);
      const g = [0.09 + n * 0.06, 0.15 + n * 0.08, 0.05 + n * 0.03];
      const dr = [0.27, 0.23, 0.12];
      const dirt = [0.18, 0.14, 0.09];
      let c = g.map((ch, i) => mix(ch, dr[i] * (0.8 + n * 0.4), d));
      c = c.map((ch, i) => mix(ch, dirt[i], bare));
      c = c.map(ch => ch * (0.85 + gr * 0.3));
      out.h = n * 0.5 + gr * 0.5;
      out.r = 0.95;
      return c;
    });
    return pbr(f, { normalStrength: 2 });
  });
}

// zombie skin: decayed, mottled, veined
export function skin(key, toneHex = '#8c8a74', { decay = 1 } = {}) {
  return memo('skin:' + key, () => {
    const base = hexRgb(toneHex);
    const size = 512;
    const f = field(size, size, (u, v, out, x, y) => {
      const n = fbm(u, v, 4, 5, 61);
      const bruise = smooth(0.5, 0.78, fbm(u, v, 3, 4, 71)) * decay;
      const rot = smooth(0.58, 0.8, fbm(u, v, 6, 4, 81)) * decay;
      const vein = 1 - Math.abs(fbm(u, v, 5, 5, 91) * 2 - 1);
      const veinLine = smooth(0.9, 0.97, vein) * decay;
      const sore = smooth(0.78, 0.86, fbm(u, v, 12, 3, 101)) * decay;
      const fine = hash2(x, y, 7);
      let c = base.map(ch => ch * (0.85 + n * 0.3));
      c = c.map((ch, i) => mix(ch, [0.36, 0.3, 0.36][i], bruise * 0.42));
      c = c.map((ch, i) => mix(ch, [0.46, 0.47, 0.3][i], rot * 0.32));
      c = c.map((ch, i) => mix(ch, [0.26, 0.26, 0.36][i], veinLine * 0.5));
      c = c.map((ch, i) => mix(ch, [0.3, 0.07, 0.06][i], sore * 0.8));
      c = c.map(ch => ch * (0.95 + fine * 0.1));
      out.h = n * 0.4 + veinLine * 0.35 - sore * 0.6 + fine * 0.15;
      out.r = mix(0.86, 0.42, sore);   // dry, dusty skin; only the open sores are wet
      return c;
    });
    return pbr(f, { normalStrength: 3.5, rough: 0.6 });
  });
}

// cloth: neutral light weave, tinted by vertex colors; dark stains
export function cloth(key = 'cloth') {
  return memo('cloth:' + key, () => {
    const size = 512;
    const f = field(size, size, (u, v, out, x, y) => {
      const weave = (Math.sin(x * 1.7) * Math.sin(y * 1.7)) * 0.5 + 0.5;
      const n = fbm(u, v, 6, 5, 111);
      const stain = smooth(0.5, 0.8, fbm(u, v, 3, 5, 121));
      const blood = smooth(0.68, 0.8, fbm(u, v, 4, 5, 131));
      const grime = smooth(0.2, 0.9, fbm(u, v, 2, 4, 141));
      let s = 0.76 + weave * 0.1 + n * 0.12 - grime * 0.16;
      let c = [s, s * 0.98, s * 0.94];
      // faint sweat/dirt stains only; blood is painted per garment where it belongs
      c = c.map((ch, i) => mix(ch, [0.52, 0.46, 0.36][i] * s, stain * 0.28));
      void blood;
      out.h = weave * 0.3 + n * 0.3;
      out.r = 0.96;
      return c;
    });
    return pbr(f, { normalStrength: 2.5, rough: 0.92 });
  });
}

export function metalPaint(hex, key) {
  return memo('paint:' + key + hex, () => {
    const base = hexRgb(hex);
    const size = 256;
    const f = field(size, size, (u, v, out) => {
      const n = fbm(u, v, 4, 4, 5);
      const rust = smooth(0.66, 0.8, fbm(u, v, 6, 4, 15));
      const dirt = smooth(0.4, 1, fbm(u, v, 2, 3, 25)) * 0.4;
      let c = base.map(ch => ch * (0.9 + n * 0.15) * (1 - dirt));
      c = c.map((ch, i) => mix(ch, [0.3, 0.14, 0.06][i], rust));
      out.r = mix(0.35, 0.9, Math.max(rust, dirt));
      out.h = rust * 0.5;
      return c;
    });
    return pbr(f, { normalStrength: 1.5 });
  });
}

// ---------- alpha cards ----------

export function leafCard(kind) {
  return memo('leaf:' + kind, () => {
    const size = 256;
    const c = canvas(size);
    const ctx = c.getContext('2d');
    const r = rng(kind.length * 97 + 3);
    const shapes = {
      bramble: { col: ['#2c3d1c', '#3b4f22', '#26331a'], lobes: 0, serr: 14, w: 0.42 },
      squash: { col: ['#334a1f', '#3f5a25', '#2a3b19'], lobes: 5, serr: 6, w: 0.9 },
      hogweed: { col: ['#36481e', '#43572a', '#2b3a18'], lobes: 7, serr: 22, w: 0.8 },
      box: { col: ['#1f3216', '#27401b', '#1a2b12'], lobes: 0, serr: 0, w: 0.55 },
      oak: { col: ['#6b4a1c', '#7d5a20', '#5a3f1a'], lobes: 0, serr: 0, w: 0.5 },
    }[kind];
    const cx = size / 2;
    ctx.translate(cx, size);
    const pts = [];
    const N = 120;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const a = t * Math.PI;
      let rad = Math.sin(a) * shapes.w * 0.5;
      if (shapes.lobes) rad *= 0.65 + 0.35 * Math.abs(Math.sin(a * shapes.lobes));
      if (shapes.serr) rad *= 0.92 + 0.08 * Math.abs(Math.sin(a * shapes.serr * 2));
      const len = 1 - 0.15 * Math.cos(a);
      pts.push([Math.cos(a) * rad * size, -Math.sin(a) * 0.0 - t * 0 , len]);
    }
    // draw as outline around the midrib (y from 0 up to -size)
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const a = t * Math.PI;
      let w = Math.sin(a) * shapes.w * 0.5;
      if (shapes.lobes) w *= 0.6 + 0.4 * Math.abs(Math.sin(a * shapes.lobes * 0.5 * 2));
      if (shapes.serr) w *= 0.9 + 0.1 * ((i % 4) < 2 ? 1 : 0);
      const y = -t * size * 0.96;
      ctx.lineTo(w * size, y);
    }
    for (let i = N; i >= 0; i--) {
      const t = i / N;
      const a = t * Math.PI;
      let w = Math.sin(a) * shapes.w * 0.5;
      if (shapes.lobes) w *= 0.6 + 0.4 * Math.abs(Math.sin(a * shapes.lobes * 0.5 * 2));
      if (shapes.serr) w *= 0.9 + 0.1 * ((i % 4) < 2 ? 1 : 0);
      const y = -t * size * 0.96;
      ctx.lineTo(-w * size, y);
    }
    ctx.closePath();
    const grad = ctx.createLinearGradient(-size / 2, 0, size / 2, -size);
    grad.addColorStop(0, shapes.col[0]);
    grad.addColorStop(0.5, shapes.col[1]);
    grad.addColorStop(1, shapes.col[2]);
    ctx.fillStyle = grad;
    ctx.fill();
    // blotches
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(${r() < 0.5 ? '20,24,10' : '90,80,30'},${0.08 + r() * 0.12})`;
      ctx.beginPath();
      ctx.arc((r() - 0.5) * size * 0.8, -r() * size, 4 + r() * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    // veins
    ctx.strokeStyle = 'rgba(150,160,90,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -size * 0.95); ctx.stroke();
    ctx.lineWidth = 1.2;
    for (let i = 1; i < 9; i++) {
      const y = -size * i / 10;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size * 0.3, y - size * 0.12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(-size * 0.3, y - size * 0.12); ctx.stroke();
    }
    ctx.restore();
    void pts;
    const t = toTexture(c, { clamp: true });
    return t;
  });
}

export function softSprite(key = 'soft') {
  return memo('sprite:' + key, () => {
    const size = 128;
    const c = canvas(size);
    const ctx = c.getContext('2d');
    if (key === 'smoke') {
      const f = field(size, size, (u, v, out) => {
        const d = Math.hypot(u - 0.5, v - 0.5) * 2;
        const n = fbm(u, v, 4, 5, 202);
        out.a = clamp01((1 - d) * 1.4) * smooth(0.25, 0.75, n + (1 - d) * 0.35);
        return [0.6, 0.58, 0.56];
      });
      return toTexture(f.canvas, { clamp: true });
    }
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    if (key === 'fire') {
      g.addColorStop(0, 'rgba(255,240,200,1)');
      g.addColorStop(0.3, 'rgba(255,160,60,0.8)');
      g.addColorStop(0.7, 'rgba(180,50,10,0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return toTexture(c, { clamp: true });
  });
}

// ---------- signs and decals ----------

export function textPanel(key, draw, w = 512, h = 256) {
  return memo('panel:' + key, () => {
    const c = canvas(w, h);
    draw(c.getContext('2d'), w, h);
    return toTexture(c, { clamp: true });
  });
}

export function windowInterior(key, { lit = true, curtain = '#7a3b2a', seed = 1 } = {}) {
  return memo('win:' + key, () => {
    const w = 128, h = 192;
    const r = rng(seed);
    const c = canvas(w, h);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(w * 0.5, h * 0.35, 5, w * 0.5, h * 0.4, h * 0.8);
    if (lit) {
      g.addColorStop(0, '#ffd9a0');
      g.addColorStop(0.5, '#d98b45');
      g.addColorStop(1, '#5a3018');
    } else {
      g.addColorStop(0, '#20242a');
      g.addColorStop(1, '#0a0c0f');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // curtains with folds
    const cc = new THREE.Color(curtain);
    for (const side of [0, 1]) {
      const cw = w * (0.22 + r() * 0.15);
      for (let x = 0; x < cw; x++) {
        const fold = 0.6 + 0.4 * Math.sin(x * 0.55 + side * 2);
        const k = lit ? 1 : 0.15;
        ctx.fillStyle = `rgb(${cc.r * 255 * fold * k},${cc.g * 255 * fold * k},${cc.b * 255 * fold * k})`;
        ctx.fillRect(side ? w - 1 - x : x, 0, 1, h);
      }
    }
    if (lit && r() < 0.5) {
      // a silhouette: someone is still inside
      ctx.fillStyle = 'rgba(40,20,10,0.55)';
      const sx = w * (0.4 + r() * 0.2);
      ctx.beginPath(); ctx.arc(sx, h * 0.42, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(sx - 18, h * 0.5, 36, h * 0.5);
    }
    return toTexture(c, { clamp: true });
  });
}

export function boards() {
  return memo('boards', () => {
    const w = 128, h = 192;
    const c = canvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0b0b0c';
    ctx.fillRect(0, 0, w, h);
    const r = rng(77);
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(w / 2, 20 + i * 48);
      ctx.rotate((r() - 0.5) * 0.4);
      const t = 120 + r() * 40;
      ctx.fillStyle = `rgb(${t * 0.75},${t * 0.6},${t * 0.42})`;
      ctx.fillRect(-w * 0.62, -14, w * 1.24, 28);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (let k = 0; k < 6; k++) ctx.fillRect(-w * 0.6, -12 + k * 5, w * 1.2, 1);
      ctx.restore();
    }
    return toTexture(c, { clamp: true });
  });
}
