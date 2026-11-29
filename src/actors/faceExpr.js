// Who each defender is, and how its face moves. Pure numbers with no Three.js, so the
// expressions can be tested. plantFace.js turns them into eyes, lids, brows and a mouth.
//
// Rest values describe the face with nothing happening. The atk*, pain*, widen and alert*
// values say how far a strike, a hit, or the dead coming near pull the face from rest.
//   lid/lower  0 = shut, 1 = wide open (upper / lower lid)
//   slant      + = angry (inner corners down), - = worried
//   brow       + = lowered and furrowed
//   curve      + = smile, - = frown;   open, smirk (one corner up), pucker  0..1
export const PERSONALITIES = {
  // Bramblewhip: a hot-headed brawler. A permanent scowl, restless amber eyes, thorn teeth bared.
  bramble: {
    iris: '#e8a23a', pupil: 'round', pupilSize: 0.3, sclera: '#d9cdb0',
    lid: 0.62, lower: 0.18, eyeBias: [0, 0], widen: 0.3, atkSquint: 0.32,
    slant: 0.34, alertSlant: 0.16, brow: [0, 0],
    curve: -0.5, open: 0.14, smirk: 0, pucker: 0,
    atkOpen: 0.85, atkCurve: -0.35, atkSmirk: 0, atkPucker: 0, painOpen: 0.35,
    mutter: 0.14, blink: [1.4, 3.4], gazeSpeed: 24, wander: 0.45, fidget: 1,
  },
  // Boxwood Hedge: the stoic old guard. Half-lidded and unmoved; it takes the hit and holds.
  hedge: {
    iris: '#9aa84a', pupil: 'round', pupilSize: 0.36, sclera: '#d4cfb4',
    lid: 0.42, lower: 0.2, eyeBias: [0, 0], widen: 0.14, atkSquint: 0,
    slant: 0.1, alertSlant: 0.08, brow: [0.1, 0.1],
    curve: -0.18, open: 0, smirk: 0, pucker: 0,
    atkOpen: 0, atkCurve: 0, atkSmirk: 0, atkPucker: 0, painOpen: 0.3,
    mutter: 0, blink: [4, 8], gazeSpeed: 6, wander: 0.2, fidget: 0,
  },
  // Burrpod Mortar: a gruff gunner. One eye screwed shut to sight the lane, lips pursed, always chewing.
  burrpod: {
    iris: '#e0662a', pupil: 'round', pupilSize: 0.34, sclera: '#dcd2b2',
    lid: 0.66, lower: 0.15, eyeBias: [-0.34, 0.1], widen: 0.18, atkSquint: 0.3,
    slant: 0.16, alertSlant: 0.12, brow: [0.25, -0.2],
    curve: -0.2, open: 0.04, smirk: 0, pucker: 0.4,
    atkOpen: 0.6, atkCurve: 0, atkSmirk: 0, atkPucker: 0.6, painOpen: 0.3,
    mutter: 0.08, blink: [2.5, 5], gazeSpeed: 14, wander: 0.3, fidget: 0.3,
  },
  // Stranglevine: a sly lurker. Slit eyes and slit pupils, a crooked grin that widens as it grabs.
  strangle: {
    iris: '#c4d243', pupil: 'slit', pupilSize: 0.4, sclera: '#cfc7a0',
    lid: 0.32, lower: 0.3, eyeBias: [0, 0.06], widen: 0.16, atkSquint: 0,
    slant: 0.22, alertSlant: 0.1, brow: [0.2, -0.15],
    curve: 0.1, open: 0.05, smirk: 0.75, pucker: 0,
    atkOpen: 0.45, atkCurve: 0.2, atkSmirk: 0.3, atkPucker: 0, painOpen: 0.25,
    mutter: 0, blink: [3, 7], gazeSpeed: 10, wander: 0.5, fidget: 0.2,
  },
  // Hogweed: a grumpy elder. Droopy milky eyes under bushy white brows, a deep toothless frown; it spits.
  hogweed: {
    iris: '#a7bfc6', pupil: 'round', pupilSize: 0.3, sclera: '#d6ccb0',
    lid: 0.38, lower: 0.12, eyeBias: [0.04, 0], widen: 0.22, atkSquint: 0.2,
    slant: -0.14, alertSlant: 0.12, brow: [0.3, 0.3],
    curve: -0.65, open: 0.06, smirk: 0, pucker: 0,
    atkOpen: 0.95, atkCurve: 0.3, atkSmirk: 0, atkPucker: 0.5, painOpen: 0.3,
    mutter: 0.13, blink: [3, 6], gazeSpeed: 8, wander: 0.25, fidget: 0.1,
  },
};

const BLINK = 0.16;
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

export function newFaceState() {
  return {
    t: 0, alert: 0, alertGoal: 0, atk: 0, pain: 0, hp: 1, dead: 0, dying: false,
    blinkIn: 0.6 + Math.random() * 2, blinkT: 0, sacIn: 0.5, sacX: 0, sacY: 0,
  };
}

// advance timers: blinks, glances, and the strike/hit flashes fading
export function stepFace(P, S, dt, rand = Math.random) {
  S.t += dt;
  S.alert += (S.alertGoal - S.alert) * Math.min(1, dt * 3);
  S.atk = Math.max(0, S.atk - dt * 1.6);
  S.pain = Math.max(0, S.pain - dt * 2.2);
  if (S.dying) S.dead = Math.min(1, S.dead + dt * 2.5);
  if (S.blinkT > 0) S.blinkT = Math.max(0, S.blinkT - dt);
  S.blinkIn -= dt;
  if (S.blinkIn <= 0 && !S.dying) {
    S.blinkT = BLINK;
    // the dead coming close makes everyone blink less; now and then a double blink
    const [a, b] = P.blink;
    S.blinkIn = rand() < 0.18 ? 0.3 : (a + (b - a) * rand()) * (1 + S.alert * 0.6);
  }
  S.sacIn -= dt;
  if (S.sacIn <= 0) {
    S.sacIn = 0.4 + rand() * 1.8 * (1 - S.alert * 0.5);
    S.sacX = (rand() - 0.5) * P.wander * 1.6;
    S.sacY = (rand() - 0.5) * P.wander * 0.5;
  }
}

export function blinkClosure(S) {
  return S.blinkT > 0 ? Math.sin(Math.PI * (1 - S.blinkT / BLINK)) : 0;
}

// the face to draw this frame
// Where the lids' edges sit on the eye's face (-1 bottom .. 1 top; the pupil is at 0). Openness
// is eased so a heavy-lidded rest still clears the pupil while a blink shuts all the way.
export function lidEdges(E, i) {
  const lo = -0.12 - 0.74 * E.lower[i];
  const shut = lo - 0.06;
  return { up: shut + (0.85 - shut) * Math.sqrt(Math.max(0, E.open[i])), lo };
}

export function expression(P, S) {
  const a = S.alert, k = S.atk, p = S.pain, weary = 1 - S.hp, d = S.dead;
  const shut = blinkClosure(S);
  const base = P.lid + a * P.widen - k * P.atkSquint - p * 0.75 - weary * 0.3;
  const open = [0, 1].map(i => clamp01(base + P.eyeBias[i]) * (1 - shut) * (1 - d));
  const lower = [0, 1].map(i => clamp01(1 - P.lower - k * 0.25 - p * 0.3 - (i === 0 ? Math.max(0, -P.eyeBias[0]) * 0.5 : 0)));
  const slant = P.slant + a * P.alertSlant + k * 0.2 - p * 0.55 - weary * 0.15;
  const brow = [0, 1].map(i => P.brow[i] + a * 0.35 + k * 0.45 - p * 0.3);
  const mutter = P.mutter * Math.max(0, Math.sin(S.t * 7.3) * Math.sin(S.t * 1.7)) * (1 - k);
  return {
    open, lower, slant, brow, shut,
    mouth: {
      curve: clamp(P.curve + k * P.atkCurve - p * 0.5 - weary * 0.2, -1, 1),
      open: clamp01(P.open + k * P.atkOpen + p * P.painOpen + mutter + d * 0.4),
      smirk: clamp01(P.smirk + k * P.atkSmirk - p * 0.5),
      pucker: clamp01((P.pucker + k * P.atkPucker) * (1 - p)),
    },
  };
}
