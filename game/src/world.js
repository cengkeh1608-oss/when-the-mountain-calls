// world.js — builds the Ninefold Pass: nine named regions in a 3x3 grid,
// rock borders with seeded pass openings, themed terrain, and named landmarks
// (the quest's true clue points at one of these, so they are placed first-class).

import { randInt, pick } from './rng.js';

export const REGION_W = 15;
export const REGION_H = 11;
export const MAP_W = REGION_W * 3; // 45
export const MAP_H = REGION_H * 3; // 33

// Region numbers run 1..9 south-west to north-east; number = ry*3 + rx + 1.
export const REGIONS = [
  { n: 1, name: 'Trailhead',        flavor: 'the warm low meadow where every climb begins' },
  { n: 2, name: 'Pine Steps',       flavor: 'tall pines; the trees break a wolf\u2019s line of sight' },
  { n: 3, name: 'The Scree',        flavor: 'loose red rock; rams rule the high ground' },
  { n: 4, name: 'Chasm Crossing',   flavor: 'a black cut in the mountain; a rope makes it a road' },
  { n: 5, name: 'Mist Hollow',      flavor: 'mist swallows sight; a lantern pushes it back' },
  { n: 6, name: 'The Ice Shelf',    flavor: 'glass ice; crampons keep your feet under you' },
  { n: 7, name: 'The Old Shrine',   flavor: 'a curse gnaws here; a ward charm silences it' },
  { n: 8, name: 'Wolf Den',         flavor: 'bones and dens; the pack hunts together' },
  { n: 9, name: 'The Summit',       flavor: 'wind, white stone, and the top of the world' },
];

export const T = {
  FLOOR: '.', ROCK: '#', PINE: 'T', HIGH: '^', CHASM: '~', ICE: '*',
  PASS: '+', HOME: 'H', ALTAR: 'A', LANDMARK: '!', RUBBLE: '%', WATER: '=',
};

export function regionAt(x, y) {
  const rx = Math.min(2, Math.floor(x / REGION_W));
  const ry = Math.min(2, Math.floor((MAP_H - 1 - y) / REGION_H)); // y grows downward on screen
  return ry * 3 + rx + 1;
}

export function regionOrigin(n) {
  const rx = (n - 1) % 3;
  const ry = Math.floor((n - 1) / 3);
  return { x: rx * REGION_W, y: MAP_H - (ry + 1) * REGION_H };
}

function idx(x, y) { return y * MAP_W + x; }

export function buildWorld(rng) {
  const tiles = new Array(MAP_W * MAP_H).fill(T.FLOOR);
  const landmarks = []; // {name, x, y, region}
  const passes = [];    // {x, y, a, b, sealed} — openings between regions a and b
  const set = (x, y, t) => { if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) tiles[idx(x, y)] = t; };
  const get = (x, y) => (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H ? tiles[idx(x, y)] : T.ROCK);

  // Outer rim and region borders are rock; passes are carved afterwards.
  for (let x = 0; x < MAP_W; x++) { set(x, 0, T.ROCK); set(x, MAP_H - 1, T.ROCK); }
  for (let y = 0; y < MAP_H; y++) { set(0, y, T.ROCK); set(MAP_W - 1, y, T.ROCK); }
  for (let rx = 1; rx < 3; rx++) for (let y = 0; y < MAP_H; y++) set(rx * REGION_W - 1, y, T.ROCK);
  for (let ry = 1; ry < 3; ry++) for (let x = 0; x < MAP_W; x++) set(x, ry * REGION_H - 1, T.ROCK);

  // Pass openings: 1-2 per shared edge, seeded position away from corners.
  const carvePass = (x, y, a, b) => { set(x, y, T.PASS); passes.push({ x, y, a, b, sealed: false }); };
  for (let ry = 0; ry < 3; ry++) {
    for (let rx = 0; rx < 2; rx++) { // vertical edges between rx and rx+1
      const bx = (rx + 1) * REGION_W - 1;
      const top = MAP_H - (ry + 1) * REGION_H;
      const count = rng() < 0.45 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const y = top + randInt(rng, 2, REGION_H - 3);
        carvePass(bx, y, ry * 3 + rx + 1, ry * 3 + rx + 2);
      }
    }
  }
  for (let ry = 0; ry < 2; ry++) {
    for (let rx = 0; rx < 3; rx++) { // horizontal edges between ry and ry+1
      const by = MAP_H - (ry + 1) * REGION_H - 1;
      const left = rx * REGION_W;
      const count = rng() < 0.45 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const x = left + randInt(rng, 2, REGION_W - 3);
        carvePass(x, by, ry * 3 + rx + 1, (ry + 1) * 3 + rx + 1);
      }
    }
  }

  const scatter = (region, tile, count, avoidEdges = true) => {
    const o = regionOrigin(region);
    let placed = 0, guard = 0;
    while (placed < count && guard++ < 400) {
      const x = o.x + randInt(rng, avoidEdges ? 1 : 0, REGION_W - 2);
      const y = o.y + randInt(rng, avoidEdges ? 1 : 0, REGION_H - 2);
      if (get(x, y) === T.FLOOR) { set(x, y, tile); placed++; }
    }
  };

  // Themed terrain per region.
  scatter(1, T.PINE, 3); scatter(1, T.HIGH, 2);
  scatter(2, T.PINE, 16); scatter(2, T.HIGH, 3);
  scatter(3, T.HIGH, 10); scatter(3, T.ROCK, 6); scatter(3, T.PINE, 2);
  scatter(5, T.PINE, 5); scatter(5, T.WATER, 4);
  scatter(6, T.ICE, 34); scatter(6, T.ROCK, 5); scatter(6, T.HIGH, 3);
  scatter(7, T.ROCK, 8); scatter(7, T.HIGH, 2);
  scatter(8, T.PINE, 6); scatter(8, T.ROCK, 5); scatter(8, T.HIGH, 2);
  scatter(9, T.HIGH, 8); scatter(9, T.ROCK, 7); scatter(9, T.ICE, 6);

  // Chasm Crossing: a chasm band splits region 4 west/east with one narrow natural lip.
  {
    const o = regionOrigin(4);
    const cx = o.x + 7;
    const lipY = o.y + randInt(rng, 3, REGION_H - 4);
    for (let y = o.y + 1; y < o.y + REGION_H - 1; y++) {
      if (Math.abs(y - lipY) > 0) { set(cx, y, T.CHASM); set(cx + 1, y, T.CHASM); }
    }
    set(cx, lipY, T.CHASM); set(cx + 1, lipY, T.CHASM); // even the lip needs a rope
    scatter(4, T.ROCK, 4); scatter(4, T.HIGH, 2);
  }

  // Home hut at the Trailhead, altar at the Shrine.
  const home = { x: regionOrigin(1).x + 3, y: regionOrigin(1).y + REGION_H - 4 };
  set(home.x, home.y, T.HOME);
  const altar = { x: regionOrigin(7).x + 7, y: regionOrigin(7).y + 5 };
  set(altar.x, altar.y, T.ALTAR);

  // Landmarks: one per region 2..9, named; the quest clue references the nearest one.
  const landmarkNames = {
    2: 'the twin pines', 3: 'the red scree', 4: 'the old rope bridge',
    5: 'the drowned bell', 6: 'the white shelf', 7: 'the shrine gate',
    8: 'the wolf bones', 9: 'the summit cairn',
  };
  for (let n = 2; n <= 9; n++) {
    const o = regionOrigin(n);
    let x = 0, y = 0, guard = 0;
    do {
      x = o.x + randInt(rng, 2, REGION_W - 3);
      y = o.y + randInt(rng, 2, REGION_H - 3);
    } while (get(x, y) !== T.FLOOR && guard++ < 200);
    set(x, y, T.LANDMARK);
    landmarks.push({ name: landmarkNames[n], x, y, region: n });
  }

  // A few stray rocks everywhere else for cover and charge-stoppers.
  for (let n = 1; n <= 9; n++) scatter(n, T.ROCK, 2);

  return { tiles, landmarks, passes, home, altar, get, set };
}

/** Tiles the adventurer can stand on (chasm handled by rope logic in combat). */
export function isWalkable(t) {
  return t === T.FLOOR || t === T.PINE || t === T.HIGH || t === T.PASS ||
         t === T.HOME || t === T.ALTAR || t === T.LANDMARK || t === T.ICE || t === T.WATER;
}

/** Tiles that block sight (rock, pine canopy, sealed rubble). */
export function blocksSight(t) {
  return t === T.ROCK || t === T.PINE || t === T.RUBBLE;
}

/** 8-way compass word from (x1,y1) to (x2,y2), screen coords (y down = south). */
export function compass(dx, dy) {
  const ns = dy < -1 ? 'north' : dy > 1 ? 'south' : '';
  const ew = dx < -1 ? 'west' : dx > 1 ? 'east' : '';
  if (ns && ew) return ns + ew;
  return ns || ew || 'beside';
}

/** A random floor-ish tile inside a region, for gear/enemy/quest placement. */
export function freeTileIn(rng, world, region, taken) {
  const o = regionOrigin(region);
  for (let guard = 0; guard < 300; guard++) {
    const x = o.x + randInt(rng, 1, REGION_W - 2);
    const y = o.y + randInt(rng, 1, REGION_H - 2);
    const t = world.get(x, y);
    if ((t === T.FLOOR || t === T.HIGH || t === T.PINE) && !taken.has(x + ',' + y)) return { x, y };
  }
  return { x: o.x + 7, y: o.y + 5 };
}
