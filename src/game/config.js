// Game data. All numbers are tuning values.

export const DOOR_HP = 400;
export const STREET_SPEED_MUL = 1.6;   // walkers move a little faster on open asphalt
export const BREATHER = 10;            // seconds between waves
export const MAX_SUBSTEP = 1 / 30;

export const PLANTS = {
  bramble: {
    name: 'Bramblewhip', cost: 50, hp: 300,
    damage: 20, cooldown: 1.0, reach: 1, lowMul: 0.35,
    desc: 'Thorned canes lash everything on and around its tile. Crawlers slip under them.',
  },
  hedge: {
    name: 'Boxwood Hedge', cost: 40, hp: 1400,
    desc: 'Dense clipped boxwood. Walkers have to tear through it.',
  },
  burrpod: {
    name: 'Burrpod Mortar', cost: 100, hp: 240,
    damage: 48, splash: 22, splashRadius: 0.8, range: 4, cooldown: 2.4, flight: 0.9,
    desc: 'A heavy gourd that lobs seed pods toward the street.',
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
  walker:  { name: 'Walker',  hp: 130, armor: 0,   speed: 0.5,  dps: 22 },
  crawler: { name: 'Crawler', hp: 70,  armor: 0,   speed: 0.32, dps: 12, low: true },
  runner:  { name: 'Runner',  hp: 95,  armor: 0,   speed: 1.25, dps: 18 },
  riot:    { name: 'Riot',    hp: 140, armor: 170, speed: 0.42, dps: 26 },
  bloater: { name: 'Bloater', hp: 420, armor: 0,   speed: 0.3,  dps: 30, burstDamage: 220, burstRadius: 1.3 },
};

const g = (type, count, interval, delay = 0) => ({ type, count, interval, delay });

export const LEVELS = [
  {
    id: 1, name: 'First Sightings', budget: 300, par: { three: 150, two: 225 },
    plants: ['bramble', 'hedge'],
    blurb: 'A few of them wandered off the highway. Hold the lawns.',
    waves: [
      { groups: [g('walker', 4, 6)] },
      { groups: [g('walker', 6, 4.5)] },
      { groups: [g('walker', 10, 3)] },
    ],
  },
  {
    id: 2, name: 'The Off-Ramp', budget: 400, par: { three: 200, two: 300 },
    plants: ['bramble', 'hedge', 'burrpod'],
    blurb: 'The ones that lost their legs still crawl. Burrpods can reach them early.',
    waves: [
      { groups: [g('walker', 5, 5)] },
      { groups: [g('walker', 5, 5), g('crawler', 4, 4, 6)] },
      { groups: [g('walker', 7, 3), g('crawler', 6, 2.5, 4)] },
    ],
  },
  {
    id: 3, name: 'Rush Hour', budget: 450, par: { three: 280, two: 360 },
    plants: ['bramble', 'hedge', 'burrpod', 'strangle'],
    blurb: 'Fresh ones. They still remember how to run.',
    waves: [
      { groups: [g('walker', 6, 4)] },
      { groups: [g('walker', 6, 4), g('runner', 3, 6, 10)] },
      { groups: [g('crawler', 8, 2), g('runner', 5, 4)] },
      { groups: [g('walker', 10, 2.5), g('runner', 6, 3, 8), g('crawler', 6, 2, 15)] },
    ],
  },
  {
    id: 4, name: 'Riot Line', budget: 600, par: { three: 440, two: 520 },
    plants: ['bramble', 'hedge', 'burrpod', 'strangle', 'hogweed'],
    blurb: 'The police line on the interstate fell. Its officers are coming home.',
    waves: [
      { groups: [g('walker', 6, 4), g('riot', 2, 8, 8)] },
      { groups: [g('runner', 5, 3), g('riot', 3, 6)] },
      { groups: [g('crawler', 10, 1.5), g('riot', 4, 5, 5)] },
      { groups: [g('walker', 10, 2), g('runner', 6, 3), g('riot', 5, 4, 6)] },
    ],
  },
  {
    id: 5, name: 'The Herd', budget: 720, par: { three: 600, two: 670 },
    plants: ['bramble', 'hedge', 'burrpod', 'strangle', 'hogweed'],
    blurb: 'The whole highway is moving. This is the herd.',
    waves: [
      { groups: [g('walker', 8, 3), g('crawler', 5, 2)] },
      { groups: [g('runner', 6, 3), g('bloater', 1, 1, 10)] },
      { groups: [g('riot', 4, 5), g('walker', 8, 2.5), g('bloater', 2, 12, 6)] },
      { groups: [g('runner', 8, 2), g('crawler', 10, 1.5), g('riot', 4, 5)] },
      { groups: [g('walker', 16, 1.2), g('runner', 8, 2, 5), g('riot', 5, 4, 8), g('bloater', 3, 8, 10), g('crawler', 10, 1.5, 3)] },
    ],
  },
];
