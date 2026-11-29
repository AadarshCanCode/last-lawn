// Game data. All numbers are tuning values.

export const DOOR_HP = 400;
export const STREET_SPEED_MUL = 1.6;   // walkers move a little faster on open asphalt
// Waves come on their own, the way the genre does it: the next wave follows a short breather
// once the current one is broken (most of its health gone), or after a timeout either way.
export const BREATHER = 8;             // seconds from a wave breaking to the next one
export const WAVE_BREAK = 0.35;        // a wave is broken once this share of its health is left
export const WAVE_TIMEOUT = 30;        // seconds after a wave's last spawn before the next comes regardless
export const PREP = 25;                // seconds to plant before the first wave, unless it is called early
export const REFUND_LIVE = 0.5;        // what the shovel gives back once the night has started
export const MAX_SUBSTEP = 1 / 30;

export const PLANTS = {
  bramble: {
    name: 'Bramblewhip', cost: 50, hp: 300,
    damage: 20, cooldown: 1.0, reach: 1.5, lowMul: 0.35,
    desc: 'Thorned canes lash anything up to a tile and a half in front, even over a hedge. Crawlers slip under them.',
  },
  hedge: {
    name: 'Boxwood Hedge', cost: 40, hp: 1400,
    desc: 'Dense clipped boxwood. Walkers have to tear through it.',
  },
  burrpod: {
    name: 'Burrpod Mortar', cost: 100, hp: 240,
    damage: 48, splash: 22, splashRadius: 0.8, range: 5.5, cooldown: 2.4, flight: 0.9,
    desc: 'Your shooter. A heavy gourd that lobs burrs at the first one coming up its column, anywhere on the lawn.',
  },
  strangle: {
    name: 'Stranglevine', cost: 75, hp: 320,
    radius: 1.8, slow: 0.4, dps: 8,
    desc: 'Roots erupt and drag at anything nearby, slowing it.',
  },
  hogweed: {
    name: 'Hogweed', cost: 125, hp: 260,
    damage: 28, burnDps: 9, burnTime: 3, reachRows: 2, cooldown: 2.6, caustic: true,
    desc: 'Sprays caustic sap two tiles forward. It eats straight through riot armour.',
  },
};

export const ZOMBIES = {
  walker:  { name: 'Walker',  plural: 'Walkers',  hp: 130, armor: 0,   speed: 0.5,  dps: 22,
    desc: 'Slow, steady and never alone.' },
  crawler: { name: 'Crawler', plural: 'Crawlers', hp: 70,  armor: 0,   speed: 0.32, dps: 12, low: true,
    desc: 'They drag themselves through the grass, too low for a bramble to catch.' },
  runner:  { name: 'Runner',  plural: 'Runners',  hp: 95,  armor: 0,   speed: 1.25, dps: 18,
    desc: 'Fresh ones. They still remember how to run, and reach a porch twice as fast.' },
  riot:    { name: 'Riot',    plural: 'Riot-gear dead',    hp: 140, armor: 170, speed: 0.42, dps: 26,
    desc: 'Still in their riot gear. Burrs and thorns break on the armour before they reach flesh.' },
  bloater: { name: 'Bloater', plural: 'Bloaters', hp: 420, armor: 0,   speed: 0.3,  dps: 30, burstDamage: 220, burstRadius: 1.3,
    desc: 'Swollen and slow. When one bursts, the plants beside it go with it.' },
};

// group: a run of one zombie type. cols limits which lawns it walks to (all of them by default)
const g = (type, count, interval, delay = 0, cols) => ({ type, count, interval, delay, cols });
const MID = [3, 4, 5];   // No. 14's lawn

// Each evening hands over one new plant and sends one new kind of zombie, the way the
// genre teaches: the shooter alone on one lawn first, then a melee plant, a wall, an
// armour-breaker and crowd control. The budget starts small and grows with every wave held.
// Every evening ends on a huge wave; the long ones have a second huge wave halfway.
export const LEVELS = [
  {
    id: 1, name: 'First Sightings', budget: 300, pay: 100, prep: 30, par: { three: 400, two: 500 },
    plants: ['burrpod'],
    blurb: 'A few of them wandered off the highway toward No. 14. Plant burrpods in their path.',
    waves: [
      { groups: [g('walker', 1, 1, 0, [4])] },
      { groups: [g('walker', 2, 8, 0, MID)] },
      { groups: [g('walker', 2, 5, 0, MID)] },
      { groups: [g('walker', 3, 5, 0, MID)] },
      { groups: [g('walker', 6, 2.6, 0, MID)], huge: true },
    ],
  },
  {
    id: 2, name: 'The Off-Ramp', budget: 250, pay: 75, par: { three: 500, two: 575 },
    plants: ['burrpod', 'bramble'],
    blurb: 'All three lawns now. Bramblewhips lash anything close, but the ones that crawl slip under them.',
    waves: [
      { groups: [g('walker', 2, 7)] },
      { groups: [g('walker', 3, 5)] },
      { groups: [g('walker', 3, 4), g('crawler', 1, 1, 7)] },
      { groups: [g('walker', 4, 4), g('crawler', 2, 4, 4)] },
      { groups: [g('walker', 5, 3), g('crawler', 2, 3, 6)] },
      { groups: [g('walker', 8, 1.8), g('crawler', 4, 2, 3)], huge: true },
    ],
  },
  {
    id: 3, name: 'Rush Hour', budget: 300, pay: 75, par: { three: 600, two: 700 },
    plants: ['burrpod', 'bramble', 'hedge'],
    blurb: 'Fresh ones. They still remember how to run. A hedge holds them where the whips can reach.',
    waves: [
      { groups: [g('walker', 3, 5)] },
      { groups: [g('walker', 3, 4), g('runner', 1, 1, 8)] },
      { groups: [g('walker', 3, 4), g('crawler', 2, 3, 3), g('runner', 2, 5, 6)] },
      { groups: [g('runner', 3, 4), g('walker', 4, 3)] },
      { groups: [g('walker', 5, 3), g('crawler', 3, 3, 4), g('runner', 3, 4, 6)] },
      { groups: [g('runner', 4, 3), g('walker', 6, 2.5), g('crawler', 3, 2)] },
      { groups: [g('walker', 10, 1.5), g('runner', 6, 2, 4), g('crawler', 5, 2, 8)], huge: true },
    ],
  },
  {
    id: 4, name: 'Riot Line', budget: 350, pay: 100, par: { three: 850, two: 950 },
    plants: ['burrpod', 'bramble', 'hedge', 'hogweed'],
    blurb: 'The police line on the interstate fell, and its officers are coming home in their armour. Hogweed sap eats through it.',
    waves: [
      { groups: [g('walker', 4, 4)] },
      { groups: [g('walker', 3, 4), g('riot', 1, 1, 6)] },
      { groups: [g('runner', 3, 4), g('riot', 1, 1, 8)] },
      { groups: [g('walker', 5, 3), g('crawler', 3, 3), g('riot', 2, 6, 4)] },
      { groups: [g('walker', 8, 1.5), g('riot', 3, 4, 4), g('runner', 3, 3, 6)], huge: true },
      { groups: [g('runner', 4, 3), g('riot', 2, 5)] },
      { groups: [g('crawler', 6, 1.5), g('walker', 5, 2.5), g('riot', 2, 5, 4)] },
      { groups: [g('walker', 12, 1.2), g('runner', 6, 2, 4), g('riot', 5, 3, 6), g('crawler', 5, 2, 8)], huge: true },
    ],
  },
  {
    id: 5, name: 'The Herd', budget: 400, pay: 100, par: { three: 900, two: 1080 },
    plants: ['burrpod', 'bramble', 'hedge', 'hogweed', 'strangle'],
    blurb: 'The whole highway is moving. The swollen ones burst. Stranglevine drags the herd to a crawl.',
    waves: [
      { groups: [g('walker', 5, 3)] },
      { groups: [g('walker', 4, 3), g('bloater', 1, 1, 8)] },
      { groups: [g('runner', 4, 3), g('crawler', 4, 2), g('riot', 1, 1, 6)] },
      { groups: [g('walker', 6, 2.5), g('riot', 2, 5, 3), g('bloater', 1, 1, 10)] },
      { groups: [g('walker', 12, 1.2), g('runner', 5, 2.5, 4), g('riot', 3, 4, 6), g('bloater', 1, 1, 12)], huge: true },
      { groups: [g('crawler', 8, 1.5), g('runner', 4, 3, 3)] },
      { groups: [g('riot', 4, 4), g('walker', 6, 2), g('bloater', 2, 8, 6)] },
      { groups: [g('walker', 16, 1), g('runner', 8, 1.8, 4), g('riot', 5, 3, 6), g('bloater', 3, 6, 10), g('crawler', 8, 1.5, 3)], huge: true },
    ],
  },
];
