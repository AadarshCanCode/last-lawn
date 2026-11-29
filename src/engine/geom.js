// Small geometry helpers shared by the procedural models.

// Average the normals of vertices that share a position, so parts built from separate faces or
// rings (a lathe's seam, a box's edges) shade as one smooth surface instead of showing a crack.
export function weldNormals(g) {
  const P = g.attributes.position, N = g.attributes.normal, groups = new Map();
  for (let i = 0; i < P.count; i++) {
    const key = `${Math.round(P.getX(i) * 1e5)},${Math.round(P.getY(i) * 1e5)},${Math.round(P.getZ(i) * 1e5)}`;
    const ids = groups.get(key);
    if (ids) ids.push(i); else groups.set(key, [i]);
  }
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    let x = 0, y = 0, z = 0;
    for (const i of ids) { x += N.getX(i); y += N.getY(i); z += N.getZ(i); }
    const l = Math.hypot(x, y, z) || 1;
    for (const i of ids) N.setXYZ(i, x / l, y / l, z / l);
  }
  N.needsUpdate = true;
}
