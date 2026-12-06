const KEY = 'lastlawn.progress.v1';

// Progress for this visit. Storage can be missing, or refuse writes (a private window, or the
// sandboxed frame of a Claude artifact); then this copy carries the player through the visit.
let visit = null;

function store() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

export function loadProgress() {
  const s = store();
  const fallback = { unlocked: 1, stars: [0, 0, 0, 0, 0], introSeen: false };
  let v = null;
  if (s) { try { v = JSON.parse(s.getItem(KEY)); } catch { v = null; } }
  if (v && Array.isArray(v.stars)) return { ...fallback, ...v };
  return visit ? JSON.parse(JSON.stringify(visit)) : fallback;
}

function write(p) {
  visit = JSON.parse(JSON.stringify(p));
  const s = store();
  if (!s) return;
  try { s.setItem(KEY, JSON.stringify(p)); } catch { /* refused: progress lasts this visit only */ }
}

export function saveResult(levelIndex, stars) {
  const p = loadProgress();
  p.stars[levelIndex] = Math.max(p.stars[levelIndex] || 0, stars);
  if (stars > 0) p.unlocked = Math.max(p.unlocked, Math.min(5, levelIndex + 2));
  write(p);
  return p;
}

export function markIntroSeen() {
  const p = loadProgress();
  p.introSeen = true;
  write(p);
}
