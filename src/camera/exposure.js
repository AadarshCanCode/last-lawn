// Exposure for the game cameras. The dusk sun is ~11 degrees up, so it rakes the houses and
// plants seen from the street but barely lights flat lawns seen from overhead: the Tactical view
// is lifted a little, the low cameras keep the tuned exposure, and a move between them eases.
export const BOARD_LIFT = 0.18;
const LOW = 6, HIGH = 24;   // camera heights (m): Street and door shots sit below LOW, Tactical above HIGH

export function boardExposure(height) {
  const t = Math.max(0, Math.min(1, (height - LOW) / (HIGH - LOW)));
  return 1 + BOARD_LIFT * t * t * (3 - 2 * t);
}
