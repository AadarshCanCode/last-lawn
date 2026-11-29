import * as THREE from 'three';
import { Batch, boxAt, mat4, std, BOX, PLANE } from './build.js';
import { road, concrete, turf, fbm } from '../engine/textures.js';

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
import { STREET, LOT_W, DRIVE_W, SPAN, lotStart, TILE, ROWS } from '../game/layout.js';

export const LAWN_Y = 0.13;   // lawns and sidewalks sit a curb above the road
export const ROAD_Y = 0.0;

export function groundY(x, z) {
  if (z > 2.05 && z < STREET.farCurb - 0.05 && x > STREET.xMin - 70) return ROAD_Y;
  return LAWN_Y;
}

export function buildStreet(root) {
  const b = new Batch();
  const W = STREET.farCurb - STREET.sidewalkFar; // 9 m

  const asphalt = road('alder', [
    { v: 0.485, w: 0.012, color: [0.78, 0.6, 0.18] },
    { v: 0.515, w: 0.012, color: [0.78, 0.6, 0.18] },
  ]);
  const roadMat = std({ ...asphalt, roughness: 1, color: '#ffffff' });
  roadMat.normalScale = new THREE.Vector2(0.8, 0.8);

  const slab = concrete('slab');
  const walkMat = std({ ...slab, color: '#d8d4cc' });
  const curbTex = concrete('curb', { seams: false, tone: 0.5 });
  const curbMat = std({ ...curbTex, color: '#bdb8ae' });
  const drive = concrete('drive', { seams: true, tone: 0.5 });
  const driveMat = std({ ...drive, color: '#c4bfb5' });

  const lawnT = turf('lawn', { dry: 0.35 });
  const lawnMat = std({ ...lawnT, color: '#ffffff' });
  const fieldT = turf('field', { dry: 0.85 });
  const fieldMat = std({ ...fieldT, color: '#d8d0bf' });

  // street: from the far west fog to where the off-ramp lands
  const x0 = STREET.xMin - 70, x1 = STREET.xMax + 4;
  const roadGeo = new THREE.PlaneGeometry(x1 - x0, W, 1, 1).rotateX(-Math.PI / 2);
  b.add(roadGeo, roadMat, mat4((x0 + x1) / 2, ROAD_Y, STREET.sidewalkFar + W / 2), { uv: { scale: W, offset: [0, -STREET.sidewalkFar / W] }, cast: false });

  // near sidewalk + curb
  boxAt(b, walkMat, x0, LAWN_Y - 0.3, 0, x1, LAWN_Y + 0.02, 1.86, { uv: { scale: 1.5 }, cast: false });
  boxAt(b, curbMat, x0, ROAD_Y - 0.3, 1.86, x1, LAWN_Y + 0.03, 2.06, { uv: { scale: 3 } });
  // far sidewalk + curb
  boxAt(b, curbMat, x0, ROAD_Y - 0.3, STREET.farCurb - 0.06, x1, LAWN_Y + 0.03, STREET.farCurb + 0.14, { uv: { scale: 3 } });
  boxAt(b, walkMat, x0, LAWN_Y - 0.3, STREET.farCurb + 0.14, x1, LAWN_Y + 0.02, STREET.farSidewalk, { uv: { scale: 1.5 }, cast: false });

  // the three defended lawns + driveways between them, out to the porches
  const back = -(ROWS * TILE) - 2.2;
  for (let lot = 0; lot < 3; lot++) {
    const lx = lotStart(lot);
    const g = new THREE.PlaneGeometry(LOT_W, -back, 1, 1).rotateX(-Math.PI / 2);
    b.add(g, lawnMat, mat4(lx + LOT_W / 2, LAWN_Y, back / 2), { uv: { scale: 5.5 }, cast: false });
  }
  for (let d = 0; d < 2; d++) {
    const dx = lotStart(d) + LOT_W;
    boxAt(b, driveMat, dx + 0.15, LAWN_Y - 0.2, back - 8, dx + DRIVE_W - 0.15, LAWN_Y + 0.025, 1.87, { uv: { scale: 3.2 }, cast: false });
  }
  // side yards beyond the outer lots
  const outerL = -SPAN / 2, outerR = SPAN / 2;
  for (const [a, c] of [[x0, outerL], [outerR, x1]]) {
    const g = new THREE.PlaneGeometry(c - a, 60, 1, 1).rotateX(-Math.PI / 2);
    b.add(g, lawnMat, mat4((a + c) / 2, LAWN_Y - 0.005, -30), { uv: { scale: 6 }, cast: false });
  }
  // backyards
  {
    const g = new THREE.PlaneGeometry(SPAN, 60, 1, 1).rotateX(-Math.PI / 2);
    b.add(g, lawnMat, mat4(0, LAWN_Y - 0.005, back - 30), { uv: { scale: 6 }, cast: false });
  }
  // across the street
  {
    const g = new THREE.PlaneGeometry(x1 - x0, 60, 1, 1).rotateX(-Math.PI / 2);
    b.add(g, fieldMat, mat4((x0 + x1) / 2, LAWN_Y - 0.005, STREET.farSidewalk + 30), { uv: { scale: 7 }, cast: false });
  }

  // storm drains and manholes
  const grate = std({ color: '#1a1a1a', roughness: 0.6, metalness: 0.6 });
  for (const x of [-20, 8, 36, 60]) boxAt(b, grate, x - 0.45, ROAD_Y - 0.02, 2.06, x + 0.45, ROAD_Y + 0.012, 2.45, { cast: false });
  const manhole = new THREE.CylinderGeometry(0.33, 0.33, 0.02, 20);
  for (const x of [-6, 26, 52]) b.add(manhole, grate, mat4(x, ROAD_Y + 0.005, 8.2), { cast: false });

  b.build(root, 'street');

  // the wide world: dry fields to the horizon
  // the wider land: large-scale patches of dry grass, dark scrub and bare dirt (reads from the air)
  const groundGeo = new THREE.PlaneGeometry(1600, 1600, 220, 220).rotateX(-Math.PI / 2);
  {
    const p = groundGeo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    const dry = new THREE.Color('#b8a070'), scrub = new THREE.Color('#5a5a3a'), dirt = new THREE.Color('#7a6650'), base = new THREE.Color('#9a9270');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const a = fbm(x * 0.0035 + 0.3, z * 0.0035 + 0.7, 1, 4, 61);
      const b = fbm(x * 0.009 + 0.1, z * 0.009 + 0.2, 1, 3, 62);
      const d = fbm(x * 0.02 + 0.5, z * 0.02 + 0.9, 1, 3, 63);
      c.copy(base).lerp(dry, smoothstep(0.45, 0.7, a)).lerp(scrub, smoothstep(0.5, 0.75, b) * 0.85).lerp(dirt, smoothstep(0.68, 0.8, d) * 0.6);
      c.multiplyScalar(0.8 + d * 0.35);
      col.set([c.r, c.g, c.b], i * 3);
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const ground = new THREE.Mesh(groundGeo, fieldMat.clone());
  ground.material.vertexColors = true;
  ground.material.color.set('#ffffff');
  ground.material.map = fieldT.map.clone();
  ground.material.map.repeat.set(200, 200);
  ground.material.normalMap = fieldT.normalMap.clone();
  ground.material.normalMap.repeat.set(200, 200);
  ground.material.roughnessMap = null;
  ground.material.map.needsUpdate = ground.material.normalMap.needsUpdate = true;
  ground.position.set(0, ROAD_Y - 0.06, 0);
  ground.receiveShadow = true;
  root.add(ground);

  void BOX; void PLANE;
  return { roadMat, walkMat, lawnMat };
}
