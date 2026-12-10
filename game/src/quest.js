// quest.js — the seed's one quest, and its true clue.
// The clue is generated from the finished map: it names the landmark nearest the
// quest target and the true compass direction to it, so it never lies.

import { pick } from './rng.js';
import { compass, freeTileIn, REGIONS } from './world.js';

export const QUEST_TYPES = {
  relic: { verb: 'Recover the Sun Relic', done: 'The Sun Relic is yours. Now get home.' },
  curse: { verb: 'Break the Shrine Curse', done: 'The curse breaks like ice on a lake. Now get home.' },
  beast: { verb: 'Drive Out the Great Beast', done: 'The beast is gone from the pass. Now get home.' },
};

export function makeQuest(rng, world) {
  const type = pick(rng, ['relic', 'curse', 'beast']);
  let target, region;
  if (type === 'curse') {
    target = { x: world.altar.x, y: world.altar.y };
    region = 7;
  } else {
    region = pick(rng, type === 'relic' ? [7, 8, 9] : [8, 9]);
    target = freeTileIn(rng, world, region, new Set());
  }

  // Nearest landmark to the target anchors the clue.
  let best = null, bestD = Infinity;
  for (const lm of world.landmarks) {
    const d = Math.abs(lm.x - target.x) + Math.abs(lm.y - target.y);
    if (d < bestD) { bestD = d; best = lm; }
  }
  const dir = compass(target.x - best.x, target.y - best.y);
  const regionName = REGIONS[region - 1].name;
  const subjects = {
    relic: 'The Sun Relic sleeps',
    curse: 'The curse is anchored at the altar',
    beast: 'The Great Beast dens',
  };
  const where = dir === 'beside' ? `beside ${best.name}` : `${dir} of ${best.name}`;
  const clue = `${subjects[type]} ${where}, in ${regionName}.`;
  return { type, region, target, landmark: best, clue, state: 'seeking', ritual: 0 };
}

/** Panel line for the quest's current state. */
export function questStatus(quest) {
  if (quest.state === 'done') return 'DONE — return to the Trailhead';
  if (quest.type === 'relic' && quest.state === 'carried') return 'Relic carried — return to the Trailhead';
  if (quest.type === 'curse' && quest.ritual > 0) return `Ritual: ${quest.ritual}/3 turns held`;
  return 'Seeking';
}
