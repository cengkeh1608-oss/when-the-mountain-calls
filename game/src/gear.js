// gear.js — the gear found in the pass, and how it gates danger.
// Every hazard in the pass has a gear answer placed before it: the chasm wants a rope,
// the mist a lantern, the ice crampons, the curse a ward charm, the beast a spear.

import { pick } from './rng.js';
import { freeTileIn } from './world.js';

export const GEAR = {
  rope:      { id: 'rope',      glyph: 'r', name: 'Rope',        effect: 'cross chasms safely' },
  lantern:   { id: 'lantern',   glyph: 'l', name: 'Lantern',     effect: 'mist sight 5; wraiths burn in its light' },
  crampons:  { id: 'crampons',  glyph: 'c', name: 'Crampons',    effect: 'no sliding on ice; +1 damage on ice' },
  ward:      { id: 'ward',      glyph: 'w', name: 'Ward Charm',  effect: 'the shrine curse cannot gnaw you' },
  spear:     { id: 'spear',     glyph: 's', name: 'Spear',       effect: 'attack 5 (7 vs the beast); set it against a charge' },
  ration:    { id: 'ration',    glyph: 'o', name: 'Ration',      effect: 'eat +6 HP [e], or throw [t] to distract a crow' },
};

// Where each piece may lie: always reachable before the danger it answers.
const PLACEMENT = {
  rope: [2, 3],
  lantern: [2, 3],
  crampons: [3, 5],
  ward: [6, 8],
  spear: [3, 8],
};

export function placeGear(rng, world) {
  const taken = new Set();
  const items = [];
  for (const id of ['rope', 'lantern', 'crampons', 'ward', 'spear']) {
    const region = pick(rng, PLACEMENT[id]);
    const spot = freeTileIn(rng, world, region, taken);
    taken.add(spot.x + ',' + spot.y);
    items.push({ id, x: spot.x, y: spot.y, region });
  }
  // Rations: one near the start so the first crow is a choice, not a tax.
  for (const region of [2, 3, 4, 6, 8]) {
    const spot = freeTileIn(rng, world, region, taken);
    taken.add(spot.x + ',' + spot.y);
    items.push({ id: 'ration', x: spot.x, y: spot.y, region });
  }
  return items;
}

/** Sight radius: the mist is the lantern's whole argument. */
export function sightRadius(player, region, stormMist) {
  const misty = region === 5 || (stormMist && region === 2);
  if (!misty) return 7;
  return player.gear.has('lantern') ? 5 : 1;
}

/** Damage the adventurer deals with a bump attack. */
export function attackPower(player, targetKind) {
  let dmg = 3 + player.levelBonus;
  if (player.gear.has('spear')) dmg = (targetKind === 'beast' ? 7 : 5) + player.levelBonus;
  return dmg;
}
