// enemies.js — the pass's dangers, each with a telegraphed intent.
// Every enemy declares its next move before the adventurer acts: a ram will charge
// straight, a wolf will lunge, a crow will steal, a warden will slam its facing tile.
// The choice that answers the telegraph is the game.

import { randInt } from './rng.js';
import { freeTileIn } from './world.js';

export const ENEMY_KINDS = {
  ram:    { glyph: 'R', name: 'Scree Ram',    hp: 8,  xp: 2 },
  wolf:   { glyph: 'w', name: 'Wolf',         hp: 5,  xp: 2 },
  alpha:  { glyph: 'W', name: 'Alpha Wolf',   hp: 9,  xp: 4 },
  crow:   { glyph: 'k', name: 'Thieving Crow', hp: 2, xp: 1 },
  warden: { glyph: 'G', name: 'Stone Warden', hp: 14, xp: 5 },
  wraith: { glyph: 'x', name: 'Mist Wraith',  hp: 4,  xp: 3 },
  beast:  { glyph: 'B', name: 'Great Beast',  hp: 18, xp: 8 },
};

let nextId = 1;
export function makeEnemy(kind, x, y) {
  const base = ENEMY_KINDS[kind];
  return {
    id: nextId++, kind, x, y, hp: base.hp, maxHp: base.hp,
    intent: null,       // {type:'charge'|'lunge'|'steal'|'slam'|'drain', dx, dy, text}
    stunned: 0, fleeing: 0, facing: { dx: 0, dy: 1 }, cooldown: 0,
  };
}

export function spawnEnemies(rng, world, quest) {
  const taken = new Set();
  const list = [];
  const add = (kind, region, count) => {
    for (let i = 0; i < count; i++) {
      const s = freeTileIn(rng, world, region, taken);
      taken.add(s.x + ',' + s.y);
      list.push(makeEnemy(kind, s.x, s.y));
    }
  };
  add('wolf', 2, 1);
  add('ram', 3, 2); add('crow', 3, 1);
  add('ram', 4, 1); add('crow', 4, 1);
  add('wraith', 5, 2);
  add('ram', 6, 1); add('wolf', 6, 1);
  add('warden', 7, 1); add('wraith', 7, 1);
  add('alpha', 8, 1); add('wolf', 8, 2);
  add('ram', 9, 1); add('warden', 9, 1); add('crow', 9, 1);
  if (quest.type === 'beast') {
    const beast = makeEnemy('beast', quest.target.x, quest.target.y);
    list.push(beast);
    quest.beastId = beast.id;
  }
  return list;
}

/** Wolves descend into the low regions when the mountain answers. */
export function spawnReturnWolves(rng, world, taken) {
  const list = [];
  for (const region of [2, 3]) {
    for (let i = 0; i < 2; i++) {
      const s = freeTileIn(rng, world, region, taken);
      taken.add(s.x + ',' + s.y);
      list.push(makeEnemy(i === 0 ? 'alpha' : 'wolf', s.x, s.y));
    }
  }
  return list;
}

/** The panel's threat line: what this enemy will do, and the answer to it. */
export function intentText(enemy) {
  if (enemy.stunned > 0) return `${ENEMY_KINDS[enemy.kind].name} — stunned (${enemy.stunned})`;
  if (enemy.fleeing > 0) return `${ENEMY_KINDS[enemy.kind].name} — fleeing`;
  if (!enemy.intent) return `${ENEMY_KINDS[enemy.kind].name} — watching you`;
  const name = ENEMY_KINDS[enemy.kind].name;
  switch (enemy.intent.type) {
    case 'charge': return `${name} — will CHARGE straight: sidestep, brace, or set a spear`;
    case 'lunge': return `${name} — will LUNGE: brace, step back, or strike first`;
    case 'steal': return `${name} — will STEAL: throw a ration [t] or drive it off`;
    case 'slam': return `${name} — will SLAM ahead: step aside, then flank it`;
    case 'drain': return `${name} — will DRAIN: lantern light burns it`;
    default: return `${name} — moving`;
  }
}
