// Game speed: normal, or a one-and-a-half-times fast-forward the player can toggle mid-evening.
export const SPEEDS = [1, 1.5];

export const toggleSpeed = s => (s === SPEEDS[1] ? SPEEDS[0] : SPEEDS[1]);

// a saved or URL-supplied speed is only trusted if it is one the game offers
export function normalizeSpeed(v) {
  const n = Number(v);
  return SPEEDS.includes(n) ? n : SPEEDS[0];
}
