import * as THREE from 'three';
import { Batch, boxAt, mat4, std, BOX, SPH, CYL } from './build.js';
import { siding, shingles, brick, wood, windowInterior, boards, textPanel, concrete } from '../engine/textures.js';
import { houseCenterX, TILE, ROWS } from '../game/layout.js';

export const FRONT_Z = -(ROWS * TILE) - 2.0; // -13: front wall of the defended houses

const W = 8.4, D = 10, FOUND = 0.5, STORY = 2.8;

function gable(depth, rise) {
  const s = new THREE.Shape();
  s.moveTo(-depth / 2, 0); s.lineTo(depth / 2, 0); s.lineTo(0, rise); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false });
  g.rotateY(Math.PI / 2);
  return g;
}

const trimMat = std({ color: '#e4dfd3', roughness: 0.7 });
const darkTrim = std({ color: '#2b2b2a', roughness: 0.8 });
const glassFrame = std({ color: '#d9d4c8', roughness: 0.6 });

function windowMaterial(lit, seed, curtain) {
  const tex = windowInterior(`w${lit ? 1 : 0}-${seed}`, { lit, seed, curtain });
  return new THREE.MeshStandardMaterial({
    map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: lit ? 1.4 : 0, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.4,
  });
}

// spec: { siding, roof, number, abandoned, seed, doorColor }
export function buildHouse(spec) {
  const group = new THREE.Group();
  const b = new Batch();
  const rnd = (() => { let a = spec.seed * 9301 + 49297; return () => ((a = (a * 9301 + 49297) % 233280) / 233280); })();

  const sidingMat = std({ ...siding(spec.siding), color: '#ffffff' });
  sidingMat.normalScale = new THREE.Vector2(1.2, 1.2);
  const roofMat = std({ ...shingles(spec.roof), color: '#ffffff', roughness: 1 });
  const brickMat = std({ ...brick('red'), color: '#ffffff' });
  const deckMat = std({ ...wood('deck', '#5d4a38'), color: '#ffffff' });
  const stepMat = std({ ...concrete('step', { seams: false, tone: 0.5 }), color: '#ffffff' });

  const wallTop = FOUND + STORY * 2;
  // foundation + walls. The front is built round a short entry hall, so the door opens on a
  // hallway rather than a solid wall (the intro's resident backs into it; a broken door shows it)
  const HALL = 1.3, hx = 0.58, hy = FOUND + 2.3;
  const sUV = { uv: { scale: 2.4 } };
  boxAt(b, brickMat, -W / 2 - 0.05, 0, -D - 0.05, W / 2 + 0.05, FOUND, 0.05, { uv: { scale: 2 } });
  boxAt(b, sidingMat, -W / 2, FOUND, -D, W / 2, wallTop, -HALL, sUV);
  boxAt(b, sidingMat, -W / 2, FOUND, -HALL, -hx, wallTop, 0, sUV);
  boxAt(b, sidingMat, hx, FOUND, -HALL, W / 2, wallTop, 0, sUV);
  boxAt(b, sidingMat, -hx, hy, -HALL, hx, wallTop, 0, sUV);
  // corner boards + frieze
  for (const sx of [-1, 1]) boxAt(b, trimMat, sx * W / 2 - 0.09, FOUND, -0.06, sx * W / 2 + 0.09, wallTop, 0.06);
  boxAt(b, trimMat, -W / 2 - 0.05, wallTop - 0.22, -0.03, W / 2 + 0.05, wallTop, 0.08);
  boxAt(b, trimMat, -W / 2 - 0.05, FOUND + STORY - 0.08, -0.02, W / 2 + 0.05, FOUND + STORY + 0.08, 0.05);

  // roof (ridge parallel to the street)
  const rise = 2.7, over = 0.45;
  const half = D / 2 + over;
  const slope = Math.hypot(half, rise);
  const ang = Math.atan2(rise, half);
  const zc = -D / 2;
  for (const side of [1, -1]) {
    const cz = zc + side * half / 2;
    const cy = wallTop + rise / 2 - 0.05;
    b.add(BOX, roofMat, mat4(0, cy, cz, side * ang, 0, 0, W + 0.9, 0.14, slope + 0.05), { uv: { scale: 2.6 } });
    // gutter
    b.add(CYL, darkTrim, mat4(0, wallTop - 0.05, zc + side * (half + 0.02), 0, 0, Math.PI / 2, 0.12, W + 0.9, 0.12));
  }
  for (const sx of [-1, 1]) b.add(gable(D, rise), sidingMat, mat4(sx * (W / 2) - (sx > 0 ? 0.12 : 0), wallTop, zc), { uv: { scale: 2.4 } });
  // chimney
  const cx = spec.seed % 2 ? W / 2 - 1.3 : -W / 2 + 1.3;
  boxAt(b, brickMat, cx - 0.5, FOUND, -D * 0.55 - 0.5, cx + 0.5, wallTop + rise + 1.1, -D * 0.55 + 0.5, { uv: { scale: 2 } });
  boxAt(b, darkTrim, cx - 0.56, wallTop + rise + 1.1, -D * 0.55 - 0.56, cx + 0.56, wallTop + rise + 1.22, -D * 0.55 + 0.56);

  // windows
  const windows = [];
  const lit = !spec.abandoned;
  const curtains = ['#7a3b2a', '#5d5a3a', '#3e4a5a', '#6a5546'];
  const winMats = [0, 1, 2].map(i => spec.abandoned ? null : windowMaterial(rnd() < 0.75, spec.seed * 10 + i, curtains[(spec.seed + i) % 4]));
  const boardMat = std({ map: boards(), roughness: 0.9 });
  function addWindow(x, y, z, ry, w = 1.1, h = 1.5) {
    const m = new THREE.Matrix4().makeRotationY(ry);
    const place = (geoM) => new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().makeTranslation(x, y, z).multiply(m), geoM);
    // casing
    for (const [dx, dy, sw, sh] of [[-w / 2 - 0.06, 0, 0.12, h + 0.24], [w / 2 + 0.06, 0, 0.12, h + 0.24], [0, h / 2 + 0.06, w + 0.24, 0.12], [0, -h / 2 - 0.08, w + 0.36, 0.1]]) {
      b.add(BOX, trimMat, place(mat4(dx, dy, 0.05, 0, 0, 0, sw, sh, 0.1)));
    }
    // muntins
    b.add(BOX, glassFrame, place(mat4(0, 0, 0.035, 0, 0, 0, 0.04, h, 0.03)), { cast: false });
    b.add(BOX, glassFrame, place(mat4(0, 0.05, 0.035, 0, 0, 0, w, 0.04, 0.03)), { cast: false });
    const glassGeo = new THREE.PlaneGeometry(w, h);
    let mat;
    if (spec.abandoned || rnd() < 0.12) mat = boardMat;
    else mat = winMats[Math.floor(rnd() * 3)];
    const mesh = new THREE.Mesh(glassGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.translateZ(0.012);
    group.add(mesh);
    windows.push(mesh);
    // shutters
    if (spec.shutters) for (const sx of [-1, 1]) b.add(BOX, darkTrim, place(mat4(sx * (w / 2 + 0.42), 0, 0.04, 0, 0, 0, 0.46, h + 0.1, 0.05)));
  }
  const y1 = FOUND + 1.55, y2 = FOUND + STORY + 1.45;
  addWindow(-2.6, y1, 0, 0); addWindow(2.6, y1, 0, 0);
  addWindow(-2.6, y2, 0, 0); addWindow(0, y2, 0, 0, 0.9, 1.3); addWindow(2.6, y2, 0, 0);
  for (const sx of [-1, 1]) for (const zz of [-2.6, -7]) for (const yy of [y1, y2]) addWindow(sx * W / 2, yy, zz, sx * Math.PI / 2, 1.0, 1.4);

  // porch
  const pw = 4.2, pd = 1.9, ph = FOUND;
  boxAt(b, deckMat, -pw / 2, 0, 0, pw / 2, ph, pd, { uv: { scale: 1.6 } });
  boxAt(b, stepMat, -0.9, 0, pd, 0.9, ph * 0.66, pd + 0.32, { uv: { scale: 1 } });
  boxAt(b, stepMat, -0.9, 0, pd + 0.32, 0.9, ph * 0.33, pd + 0.64, { uv: { scale: 1 } });
  for (const sx of [-1, 1]) {
    boxAt(b, trimMat, sx * (pw / 2 - 0.12) - 0.08, ph, pd - 0.28, sx * (pw / 2 - 0.12) + 0.08, ph + 2.55, pd - 0.12);
    // railings
    boxAt(b, trimMat, sx * (pw / 2 - 0.12) - 0.04, ph + 0.9, 0, sx * (pw / 2 - 0.12) + 0.04, ph + 0.97, pd - 0.2);
    for (let z = 0.15; z < pd - 0.25; z += 0.16) boxAt(b, trimMat, sx * (pw / 2 - 0.12) - 0.02, ph, z - 0.02, sx * (pw / 2 - 0.12) + 0.02, ph + 0.9, z + 0.02, { cast: false });
    // front rail beside the steps
    boxAt(b, trimMat, sx * 1.0, ph + 0.9, pd - 0.24, sx * (pw / 2 - 0.12), ph + 0.97, pd - 0.16);
    for (let x = 1.05; x < pw / 2 - 0.2; x += 0.16) boxAt(b, trimMat, sx * x - 0.02, ph, pd - 0.22, sx * x + 0.02, ph + 0.9, pd - 0.18, { cast: false });
  }
  b.add(BOX, roofMat, mat4(0, ph + 2.62, pd / 2 + 0.05, 0.12, 0, 0, pw + 0.5, 0.12, pd + 0.6), { uv: { scale: 2.6 } });
  boxAt(b, trimMat, -pw / 2 - 0.2, ph + 2.45, pd - 0.05, pw / 2 + 0.2, ph + 2.6, pd + 0.32);

  // door frame
  const dw = 1.0, dh = 2.1;
  boxAt(b, trimMat, -dw / 2 - 0.14, ph, -0.02, -dw / 2, ph + dh + 0.14, 0.08);
  boxAt(b, trimMat, dw / 2, ph, -0.02, dw / 2 + 0.14, ph + dh + 0.14, 0.08);
  boxAt(b, trimMat, -dw / 2 - 0.14, ph + dh, -0.02, dw / 2 + 0.14, ph + dh + 0.18, 0.08);

  // the hall: papered walls, boards and a runner, a picture, a lamp at the far end. Its glow is
  // emissive (no extra light), and goes out with the windows when the house is darkened.
  const hallLit = !spec.abandoned;
  const glow = (color, hex, k) => std({ color: hallLit ? color : '#2c2822', roughness: 0.9, emissive: hex, emissiveIntensity: hallLit ? k : 0 });
  const hallWall = glow('#b39c78', '#ffad62', 0.3), hallBack = glow('#c2a57b', '#ffb86e', 0.5);
  const hallFloor = std({ ...wood('hall', '#4a3324'), color: '#ffffff', emissive: '#ff9c50', emissiveIntensity: hallLit ? 0.06 : 0 });
  const lampMat = std({ color: '#fff1d6', emissive: '#ffc27a', emissiveIntensity: hallLit ? 2.4 : 0, roughness: 0.4 });
  const flat = { cast: false };
  boxAt(b, hallWall, -hx, ph, -HALL, -hx + 0.02, hy, -0.02, flat);
  boxAt(b, hallWall, hx - 0.02, ph, -HALL, hx, hy, -0.02, flat);
  boxAt(b, hallWall, -hx, hy - 0.02, -HALL, hx, hy, -0.02, flat);
  boxAt(b, hallBack, -hx, ph, -HALL, hx, hy, -HALL + 0.02, flat);
  boxAt(b, hallFloor, -hx, ph, -HALL, hx, ph + 0.015, -0.02, { cast: false, uv: { scale: 1.2 } });
  boxAt(b, std({ color: '#5a211c', roughness: 1 }), -0.3, ph + 0.015, -HALL + 0.12, 0.3, ph + 0.022, -0.15, flat);
  boxAt(b, std({ color: '#3a281c', roughness: 0.6 }), -0.24, ph + 1.3, -HALL + 0.02, 0.24, ph + 1.72, -HALL + 0.045, flat);
  const picture = glow('#6f7d6a', '#ffcf9a', 0.25);
  boxAt(b, picture, -0.19, ph + 1.35, -HALL + 0.045, 0.19, ph + 1.67, -HALL + 0.05, flat);
  b.add(SPH, lampMat, mat4(0, hy - 0.2, -HALL + 0.45, 0, 0, 0, 0.17, 0.13, 0.17), flat);
  b.add(CYL, darkTrim, mat4(0, hy - 0.08, -HALL + 0.45, 0, 0, 0, 0.012, 0.16, 0.012), flat);
  if (hallLit) winMats.push(hallWall, hallBack, hallFloor, lampMat, picture);

  // house number
  if (spec.number) {
    const tex = textPanel('num' + spec.number, (ctx, w, h) => {
      ctx.fillStyle = '#1e1e1c'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#8b7a55'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#c9b27a'; ctx.font = 'bold 150px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(spec.number), w / 2, h / 2 + 8);
    }, 256, 192);
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.32), std({ map: tex, roughness: 0.5, metalness: 0.3 }));
    plaque.position.set(-dw / 2 - 0.5, ph + 1.75, 0.02);
    group.add(plaque);
  }

  b.build(group, 'house');

  // the door: a hinged pivot we can shake, splinter and break
  const doorMat = std({ ...wood('door' + spec.seed, spec.doorColor || '#5b2c22'), color: '#ffffff', roughness: 0.6 });
  const pivot = new THREE.Group();
  pivot.position.set(-dw / 2, ph, -0.03);
  const door = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.06), doorMat);
  door.position.set(dw / 2, dh / 2, 0);
  door.castShadow = true;
  pivot.add(door);
  const panelMat = std({ color: new THREE.Color(spec.doorColor || '#5b2c22').multiplyScalar(0.8), roughness: 0.6 });
  for (const [px, py] of [[0.28, 0.55], [0.72, 0.55], [0.28, 1.45], [0.72, 1.45]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.02), panelMat);
    p.position.set(px, py, 0.035);
    pivot.add(p);
  }
  const knob = new THREE.Mesh(SPH, std({ color: '#b08d4a', metalness: 0.9, roughness: 0.3 }));
  knob.scale.setScalar(0.07);
  knob.position.set(dw - 0.12, 1.0, 0.06);
  pivot.add(knob);
  group.add(pivot);

  // porch lantern
  let light = null, lantern = null;
  if (!spec.abandoned) {
    lantern = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.16), new THREE.MeshStandardMaterial({ color: '#2a2622', emissive: '#ffb45e', emissiveIntensity: 3 }));
    lantern.position.set(dw / 2 + 0.38, ph + 1.95, 0.12);
    group.add(lantern);
    light = new THREE.PointLight('#ffae5a', 5, 10, 2);
    light.position.set(dw / 2 + 0.38, ph + 1.85, 0.6);
    group.add(light);
  }

  return { group, door: pivot, doorMesh: door, windows, light, lantern, winMats };
}

export function buildHouses(root) {
  const specs = [
    { siding: '#6f7f86', roof: '#3a3634', number: 12, seed: 1, doorColor: '#3d4c3a', shutters: true },
    { siding: '#cfc5ac', roof: '#4a3f38', number: 14, seed: 2, doorColor: '#6b2a20' },
    { siding: '#6b5646', roof: '#2f3437', number: 16, seed: 3, doorColor: '#26303a', shutters: true },
  ];
  const houses = specs.map((s, i) => {
    const h = buildHouse(s);
    h.group.position.set(houseCenterX(i), 0, FRONT_Z);
    root.add(h.group);
    return h;
  });
  // across the street: dark, boarded, long abandoned
  const across = [];
  const xs = [-34, -18, -2, 14, 30, 46];
  const sidings = ['#5c5f5a', '#7a6e5c', '#4d5560', '#6e6a62', '#5a4e44', '#63676b'];
  xs.forEach((x, i) => {
    const h = buildHouse({ siding: sidings[i], roof: '#2e2c2b', seed: 10 + i, abandoned: true, shutters: i % 2 === 0, doorColor: '#2b2622' });
    h.group.position.set(x, 0, 25);
    h.group.rotation.y = Math.PI;
    root.add(h.group);
    across.push(h);
  });
  return { houses, across };
}

void SPH;
