import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILE, COLS, ROWS, colX, worldToTile, houseOfCol, streetDistance, SPAWN_X, boardToWorld } from '../src/game/layout.js';
import { PLANTS, ZOMBIES, LEVELS } from '../src/game/config.js';

test('column centers span the three lots symmetrically', () => {
  assert.equal(COLS, 9);
  assert.equal(ROWS, 5);
  assert.equal(colX(0), -12);
  assert.equal(colX(4), 0);
  assert.equal(colX(8), 12);
});

test('worldToTile maps lawn positions and rejects driveway and sidewalk', () => {
  assert.deepEqual(worldToTile(colX(5), -2.5 * TILE), { col: 5, row: 2 });
  assert.equal(worldToTile(-5, -1), null);   // driveway between lot 0 and lot 1
  assert.equal(worldToTile(0, 1), null);     // sidewalk
  assert.equal(worldToTile(0, -5.2 * TILE), null); // behind the porch line
});

test('boardToWorld puts row y on -z', () => {
  assert.deepEqual(boardToWorld(colX(2), 1), { x: colX(2), z: -TILE });
});

test('houses own three columns each', () => {
  assert.equal(houseOfCol(0), 0);
  assert.equal(houseOfCol(4), 1);
  assert.equal(houseOfCol(7), 2);
});

test('street distance is from spawn to column', () => {
  assert.equal(streetDistance(8), SPAWN_X - 12);
});

test('design costs, unlock order and level shape', () => {
  assert.equal(PLANTS.bramble.cost, 50);
  assert.equal(PLANTS.hedge.cost, 40);
  assert.equal(PLANTS.burrpod.cost, 100);
  assert.equal(PLANTS.strangle.cost, 75);
  assert.equal(PLANTS.hogweed.cost, 125);
  assert.deepEqual(Object.keys(ZOMBIES), ['walker', 'crawler', 'runner', 'riot', 'bloater']);
  assert.deepEqual(LEVELS.map(l => l.waves.length), [5, 6, 7, 8, 8]);
  // the shooter first, then one new plant each evening
  assert.deepEqual(LEVELS[0].plants, ['burrpod']);
  assert.equal(LEVELS[1].plants.at(-1), 'bramble');
  assert.equal(LEVELS[2].plants.at(-1), 'hedge');
  assert.equal(LEVELS[3].plants.at(-1), 'hogweed');
  assert.equal(LEVELS[4].plants.at(-1), 'strangle');
  // the first evening only walks to the middle house, like a one-lane tutorial
  assert.ok(LEVELS[0].waves.every(w => w.groups.every(g => g.cols && g.cols.every(c => c >= 3 && c <= 5))));
  // each level introduces its zombie type
  const typesIn = l => new Set(l.waves.flatMap(w => w.groups.map(g => g.type)));
  assert.ok(typesIn(LEVELS[0]).has('walker') && typesIn(LEVELS[0]).size === 1);
  assert.ok(typesIn(LEVELS[1]).has('crawler'));
  assert.ok(typesIn(LEVELS[2]).has('runner'));
  assert.ok(typesIn(LEVELS[3]).has('riot'));
  assert.ok(typesIn(LEVELS[4]).has('bloater'));
});
