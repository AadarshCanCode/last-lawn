const KEY = 'lastlawn.progress.v1';

function store() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

export function loadProgress() {
  const s = store();
  const fallback = { unlocked: 1, stars: [0, 0, 0, 0, 0], introSeen: false };
  if (!s) return fallback;
  try {
    const v = JSON.parse(s.getItem(KEY));
    return v && Array.isArray(v.stars) ? { ...fallback, ...v } : fallback;
  } catch { return fallback; }
}

export function saveResult(levelIndex, stars) {
  const s = store();
  const p = loadProgress();
  p.stars[levelIndex] = Math.max(p.stars[levelIndex] || 0, stars);
  if (stars > 0) p.unlocked = Math.max(p.unlocked, Math.min(5, levelIndex + 2));
  if (s) s.setItem(KEY, JSON.stringify(p));
  return p;
}

export function markIntroSeen() {
  const s = store();
  const p = loadProgress();
  p.introSeen = true;
  if (s) s.setItem(KEY, JSON.stringify(p));
}
