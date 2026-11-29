// World layout shared by the simulation and the renderer. Pure JS, meters.
// +X points toward the highway end of Alder Street, -Z points into the lawns
// toward the houses, +Z is the street side.

export const TILE = 2.2;
export const COLS = 9;
export const ROWS = 5;
export const DOOR_Y = 5;          // porch line, in rows
export const LOT_W = 3 * TILE;    // 6.6 m
export const DRIVE_W = 3.2;
export const SPAN = 3 * LOT_W + 2 * DRIVE_W;
export const SPAWN_X = 30;        // where gameplay zombies appear on the street

export const STREET = {
  sidewalkFar: 2,   // sidewalk runs z 0..2 (curb at z = 2)
  laneMin: 4,       // zombies shamble down the street between these z values
  laneMax: 9,
  farCurb: 11,
  farSidewalk: 13,
  xMin: -48,
  xMax: 74,
};

const r3 = v => Math.round(v * 1000) / 1000;

export function lotStart(lot) {
  return r3(-SPAN / 2 + lot * (LOT_W + DRIVE_W));
}

export function colX(col) {
  return r3(lotStart(Math.floor(col / 3)) + ((col % 3) + 0.5) * TILE);
}

export function houseOfCol(col) {
  return Math.floor(col / 3);
}

export function boardToWorld(x, y) {
  return { x, z: y === 0 ? 0 : -y * TILE };
}

export function worldToTile(x, z) {
  const y = -z / TILE;
  if (!(y >= 0 && y < ROWS)) return null;
  for (let lot = 0; lot < 3; lot++) {
    const local = x - lotStart(lot);
    if (local >= 0 && local < LOT_W) {
      return { col: lot * 3 + Math.floor(local / TILE), row: Math.floor(y) };
    }
  }
  return null;
}

export function tileCenter(col, row) {
  return { x: colX(col), z: -(row + 0.5) * TILE };
}

export function streetDistance(col) {
  return SPAWN_X - colX(col);
}

export function houseCenterX(house) {
  return r3(lotStart(house) + LOT_W / 2);
}
