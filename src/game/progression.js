import { LEVELS } from './config.js';

const zombieTypes = level => [...new Set(level.waves.flatMap(w => w.groups.map(g => g.type)))];

// What the evening after `index` brings that this one did not: the reveal on the win screen.
export function whatsNext(index) {
  const cur = LEVELS[index], next = LEVELS[index + 1];
  if (!cur || !next) return null;
  const seen = new Set(zombieTypes(cur));
  return {
    index: index + 1,
    name: next.name,
    plants: next.plants.filter(p => !cur.plants.includes(p)),
    zombies: zombieTypes(next).filter(z => !seen.has(z)),
  };
}
