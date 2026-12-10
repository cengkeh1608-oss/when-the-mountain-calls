// combat.js — turn resolution: the adventurer acts, telegraphs resolve, terrain bites.
// The tactical heart: enemies declare their move, the adventurer answers it with
// position, terrain, gear, or nerve (brace), and only then does the blow land.

import { T, isWalkable, blocksSight, regionAt, MAP_W, MAP_H } from './world.js';
import { attackPower, sightRadius } from './gear.js';
import { ENEMY_KINDS, makeEnemy, spawnReturnWolves } from './enemies.js';
import { randInt } from './rng.js';

export const DIRS = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0], NW: [-1, -1], NE: [1, -1], SW: [-1, 1], SE: [1, 1] };
const CARDINALS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

export function key(x, y) { return x + ',' + y; }
export function dist(a, b) { return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); }
export function enemyAt(state, x, y) { return state.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y); }

export function log(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.shift();
}

/** Bresenham line of sight; rock, pine canopy and rubble block it. */
export function hasLos(state, x1, y1, x2, y2) {
  let dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
  const sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1;
  let err = dx - dy, x = x1, y = y1;
  for (let guard = 0; guard < 200; guard++) {
    if (x === x2 && y === y2) return true;
    if (!(x === x1 && y === y1) && blocksSight(state.world.get(x, y))) return false;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return false;
}

export function tileVisible(state, x, y) {
  const p = state.player;
  const radius = sightRadius(p, regionAt(p.x, p.y), state.storm);
  return Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= radius && hasLos(state, p.x, p.y, x, y);
}

/** BFS next step from (sx,sy) toward (tx,ty); passable(x,y) decides. Returns [dx,dy] or null. */
export function bfsStep(state, sx, sy, tx, ty, passable) {
  if (sx === tx && sy === ty) return null;
  const prev = new Map([[key(sx, sy), null]]);
  const queue = [[sx, sy]];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of [...CARDINALS, [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (prev.has(k)) continue;
      if (!(nx === tx && ny === ty) && !passable(nx, ny)) continue;
      prev.set(k, [x, y]);
      if (nx === tx && ny === ty) {
        let cx = nx, cy = ny;
        while (prev.get(key(cx, cy)) && !(prev.get(key(cx, cy))[0] === sx && prev.get(key(cx, cy))[1] === sy)) {
          [cx, cy] = prev.get(key(cx, cy));
        }
        return [cx - sx, cy - sy];
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}

function groundPassable(state, x, y, flyer) {
  const t = state.world.get(x, y);
  if (flyer) return t !== T.ROCK && t !== T.RUBBLE;
  return isWalkable(t);
}

function damagePlayer(state, amount, cause) {
  const p = state.player;
  let dmg = amount;
  if (state.world.get(p.x, p.y) === T.HIGH) dmg = Math.max(0, dmg - 1);
  if (p.braced) dmg = Math.floor(dmg / 2);
  p.hp -= dmg;
  state.lastCause = cause;
  if (p.hp <= 0 && !state.over) {
    p.hp = 0;
    state.over = 'dead';
    state.cause = cause;
    log(state, `You fall. ${cause}`);
  }
  return dmg;
}

function gainXp(state, amount) {
  const p = state.player;
  p.xp += amount;
  const level = 1 + Math.floor(p.xp / 5);
  if (level > p.level) {
    p.level = level;
    p.levelBonus = level - 1;
    p.maxHp += 4;
    p.hp = Math.min(p.maxHp, p.hp + 4);
    log(state, `Level ${level}! The mountain hardens you (+4 max HP, +1 attack).`);
  }
}

function killEnemy(state, enemy, how) {
  enemy.hp = 0;
  state.kills++;
  gainXp(state, ENEMY_KINDS[enemy.kind].xp);
  log(state, `${ENEMY_KINDS[enemy.kind].name} ${how} (+${ENEMY_KINDS[enemy.kind].xp} XP).`);
  if (enemy.kind === 'alpha') {
    for (const e of state.enemies) if (e.kind === 'wolf' && e.hp > 0) { e.fleeing = 3; e.intent = null; }
    log(state, 'The pack breaks — the wolves flee without their alpha!');
  }
  if (enemy.kind === 'beast' && state.quest.type === 'beast' && state.quest.state === 'seeking') {
    completeQuest(state);
  }
}

function damageEnemy(state, enemy, amount, how) {
  enemy.hp -= amount;
  if (enemy.hp <= 0) { killEnemy(state, enemy, how || 'falls'); return true; }
  if (enemy.kind === 'beast' && enemy.hp <= 5 && state.quest.type === 'beast' && state.quest.state === 'seeking') {
    enemy.fleeing = 99;
    log(state, 'Wounded past bearing, the Great Beast flees the pass!');
    completeQuest(state);
  }
  return false;
}

/** Slide on ice: keep going while on ice and the way is clear. Returns tiles slid. */
function slideOnIce(state, actor, dx, dy, isPlayer) {
  let slid = 0;
  while (state.world.get(actor.x, actor.y) === T.ICE) {
    const nx = actor.x + dx, ny = actor.y + dy;
    const t = state.world.get(nx, ny);
    if (!isWalkable(t)) break;
    if (isPlayer && enemyAt(state, nx, ny)) break;
    if (!isPlayer && state.player.x === nx && state.player.y === ny) break;
    actor.x = nx; actor.y = ny; slid++;
    if (slid > 12) break;
  }
  return slid;
}

function tryMovePlayer(state, dx, dy) {
  const p = state.player;
  const nx = p.x + dx, ny = p.y + dy;
  const target = enemyAt(state, nx, ny);
  if (target) { bumpAttack(state, target, dx, dy); return true; }
  const t = state.world.get(nx, ny);
  if (t === T.CHASM) {
    if (!p.gear.has('rope')) {
      log(state, 'The chasm yawns black. Without a rope, that step is death. (Rope lies in the low regions.)');
      return false;
    }
    p.x = nx; p.y = ny;
    log(state, 'You cross on your rope, hand over hand.');
    return true;
  }
  if (!isWalkable(t)) {
    if (t === T.RUBBLE) log(state, 'Avalanche rubble seals this pass. Find another way.');
    return false;
  }
  p.x = nx; p.y = ny;
  if (t === T.ICE && !p.gear.has('crampons')) {
    const slid = slideOnIce(state, p, dx, dy, true);
    if (slid > 0) log(state, 'The ice takes your feet — you slide! (Crampons would hold.)');
  }
  onPlayerTile(state);
  return true;
}

function bumpAttack(state, enemy, dx, dy) {
  const p = state.player;
  let dmg = attackPower(p, enemy.kind);
  const notes = [];
  if (state.world.get(p.x, p.y) === T.HIGH) { dmg += 1; notes.push('high ground'); }
  if (p.gear.has('crampons') && state.world.get(p.x, p.y) === T.ICE) { dmg += 1; notes.push('sure footing'); }
  if (p.focus >= 3) { dmg += 3; p.focus = 0; notes.push('focused strike'); }
  if (enemy.kind === 'warden') {
    // Armored front: the side it faces shrugs off blows; its back does not.
    const fx = enemy.facing.dx, fy = enemy.facing.dy;
    if (dx === fx && dy === fy) { dmg = 1; notes.push('its stone front shrugs you off — flank it!'); }
    else if (dx === -fx && dy === -fy) { dmg += 2; notes.push('into its unarmored back!'); }
  }
  const behind = { x: enemy.x + dx, y: enemy.y + dy };
  const behindT = state.world.get(behind.x, behind.y);
  const died = damageEnemy(state, enemy, dmg, 'falls');
  if (!died) {
    log(state, `You hit the ${ENEMY_KINDS[enemy.kind].name} for ${dmg}${notes.length ? ' (' + notes.join(', ') + ')' : ''}.`);
    if (behindT === T.CHASM && (enemy.kind !== 'beast' || enemy.hp <= 8)) {
      log(state, `The blow tips the ${ENEMY_KINDS[enemy.kind].name} into the chasm!`);
      killEnemy(state, enemy, 'plunges into the chasm');
    } else if (behindT === T.CHASM && enemy.kind === 'beast') {
      log(state, 'The beast is too heavy to tip while it is fresh. Wound it first.');
    }
  }
}

function onPlayerTile(state) {
  const p = state.player;
  const region = regionAt(p.x, p.y);
  if (!state.visited.has(region)) {
    state.visited.add(region);
    const r = state.regions[region - 1];
    log(state, `— ${r.name} (region ${region}/9): ${r.flavor}.`);
  }
  // Pickups.
  for (const item of state.items) {
    if (!item.taken && item.x === p.x && item.y === p.y) {
      item.taken = true;
      if (item.id === 'ration') { p.rations++; log(state, 'Picked up a Ration. [e] eat +6 HP, [t] throw to distract a crow.'); }
      else { p.gear.add(item.id); log(state, `Picked up: ${item.id === 'ward' ? 'Ward Charm' : item.id[0].toUpperCase() + item.id.slice(1)}.`); }
    }
  }
  const lm = state.world.landmarks.find((l) => l.x === p.x && l.y === p.y);
  if (lm) log(state, `Landmark: ${lm.name}. The clue speaks of this place.`);
  // Relic.
  if (state.quest.type === 'relic' && state.quest.state === 'seeking' &&
      p.x === state.quest.target.x && p.y === state.quest.target.y) {
    state.quest.state = 'carried';
    log(state, 'The Sun Relic! Warm as a held coal. Quest done — now get home.');
    completeQuest(state);
  }
  // Home.
  if (state.world.get(p.x, p.y) === T.HOME && state.quest.state !== 'seeking') {
    state.over = 'won';
    log(state, 'The Trailhead. Lamplight, soup, and the mountain behind you. You made it home.');
  }
}

export function completeQuest(state) {
  if (state.quest.state === 'done') return;
  state.quest.state = 'done';
  state.storm = true;
  log(state, 'THE MOUNTAIN ANSWERS. Storm rolls over the pass — it will not be the way back you came.');
  // Seal one pass on the player's shortest region route home; the grid keeps another way.
  const sealed = sealReturnPass(state);
  if (sealed) log(state, `An avalanche seals the pass between ${state.regions[sealed.a - 1].name} and ${state.regions[sealed.b - 1].name}!`);
  const taken = new Set(state.enemies.filter((e) => e.hp > 0).map((e) => key(e.x, e.y)));
  state.enemies.push(...spawnReturnWolves(state.rng, state.world, taken));
  log(state, 'Wolves descend into the low regions. Mist creeps over the Pine Steps.');
  log(state, 'RETURN: reach the Trailhead (region 1).');
}

function regionPath(state, from, to, bannedEdge) {
  const adj = new Map();
  for (const pass of state.world.passes) {
    if (pass.sealed) continue;
    const ek = [Math.min(pass.a, pass.b), Math.max(pass.a, pass.b)].join('-');
    if (ek === bannedEdge) continue;
    if (!adj.has(pass.a)) adj.set(pass.a, []);
    if (!adj.has(pass.b)) adj.set(pass.b, []);
    adj.get(pass.a).push(pass.b); adj.get(pass.b).push(pass.a);
  }
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === to) {
      const path = [];
      let c = cur;
      while (c !== null) { path.unshift(c); c = prev.get(c); }
      return path;
    }
    for (const nb of adj.get(cur) || []) if (!prev.has(nb)) { prev.set(nb, cur); queue.push(nb); }
  }
  return null;
}

function sealReturnPass(state) {
  const from = regionAt(state.player.x, state.player.y);
  const path = regionPath(state, from, 1, null);
  if (!path || path.length < 2) return null;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const ek = [Math.min(a, b), Math.max(a, b)].join('-');
    if (!regionPath(state, from, 1, ek)) continue; // keep a way home
    for (const pass of state.world.passes) {
      const pk = [Math.min(pass.a, pass.b), Math.max(pass.a, pass.b)].join('-');
      if (pk === ek && !pass.sealed) {
        pass.sealed = true;
        state.world.set(pass.x, pass.y, T.RUBBLE);
      }
    }
    return { a, b };
  }
  return null;
}

// ---- enemy phase ----

function resolveCharge(state, enemy) {
  const p = state.player;
  const { dx, dy } = enemy.intent;
  const dmg = enemy.kind === 'beast' ? 6 : 4;
  let steps = 0;
  while (steps++ < 8) {
    const nx = enemy.x + dx, ny = enemy.y + dy;
    if (nx === p.x && ny === p.y) {
      if (p.braced && p.gear.has('spear')) {
        log(state, `You set your spear — the ${ENEMY_KINDS[enemy.kind].name} charges onto it!`);
        damageEnemy(state, enemy, 3, 'impales itself');
        return;
      }
      const dealt = damagePlayer(state, dmg, `Trampled by the ${ENEMY_KINDS[enemy.kind].name}.`);
      log(state, `The ${ENEMY_KINDS[enemy.kind].name} slams into you for ${dealt}!`);
      const kx = p.x + dx, ky = p.y + dy;
      if (isWalkable(state.world.get(kx, ky)) && !enemyAt(state, kx, ky)) { p.x = kx; p.y = ky; onPlayerTile(state); }
      return;
    }
    const t = state.world.get(nx, ny);
    if (t === T.CHASM) {
      enemy.x = nx; enemy.y = ny;
      killEnemy(state, enemy, 'charges straight into the chasm');
      return;
    }
    if (!isWalkable(t)) {
      enemy.stunned = 2;
      log(state, `The ${ENEMY_KINDS[enemy.kind].name} crashes into rock and staggers, stunned!`);
      damageEnemy(state, enemy, 2, 'breaks itself on the rock');
      return;
    }
    enemy.x = nx; enemy.y = ny;
    if (t === T.ICE) slideOnIce(state, enemy, dx, dy, false);
  }
}

function resolveIntent(state, enemy) {
  const p = state.player;
  const intent = enemy.intent;
  if (!intent) return;
  const d = dist(enemy, p);
  if (intent.type === 'charge') { resolveCharge(state, enemy); return; }
  if (intent.type === 'lunge') {
    if (d <= 3 && hasLos(state, enemy.x, enemy.y, p.x, p.y)) {
      const step = bfsStep(state, enemy.x, enemy.y, p.x, p.y, (x, y) => groundPassable(state, x, y, false));
      if (step && !(enemy.x + step[0] === p.x && enemy.y + step[1] === p.y)) { enemy.x += step[0]; enemy.y += step[1]; }
      if (dist(enemy, p) <= 1) {
        const dealt = damagePlayer(state, 3, 'Brought down by wolves.');
        log(state, `The ${ENEMY_KINDS[enemy.kind].name} lunges and bites for ${dealt}!`);
      } else log(state, `The ${ENEMY_KINDS[enemy.kind].name} lunges — and misses its range.`);
    }
    return;
  }
  if (intent.type === 'bite') {
    if (d <= 1) {
      const dmg = enemy.kind === 'beast' ? 4 : enemy.kind === 'alpha' ? 3 : 2;
      const dealt = damagePlayer(state, dmg, `Mauled by the ${ENEMY_KINDS[enemy.kind].name}.`);
      log(state, `The ${ENEMY_KINDS[enemy.kind].name} bites for ${dealt}.`);
    }
    return;
  }
  if (intent.type === 'slam') {
    const tx = enemy.x + enemy.facing.dx, ty = enemy.y + enemy.facing.dy;
    if (p.x === tx && p.y === ty) {
      const dealt = damagePlayer(state, 5, 'Crushed by the Stone Warden.');
      log(state, `The Stone Warden slams its fist down — ${dealt} damage!`);
    } else log(state, 'The Stone Warden slams empty stone. You read it well.');
    return;
  }
  if (intent.type === 'drain') {
    if (d <= 1) {
      const dealt = damagePlayer(state, 2, 'Drained by a Mist Wraith.');
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + 1);
      log(state, `Cold fingers — the wraith drains ${dealt} HP and feeds.`);
    }
    return;
  }
  if (intent.type === 'steal') {
    const thrown = state.thrown[0];
    if (thrown && dist(enemy, thrown) <= 6) {
      enemy.x = thrown.x; enemy.y = thrown.y;
      state.thrown.shift();
      enemy.cooldown = 6;
      log(state, 'The crow snatches the thrown ration and flaps off, delighted.');
      return;
    }
    if (d <= 1) {
      if (p.rations > 0) {
        p.rations--;
        log(state, 'The crow steals a ration from your pack!');
      } else {
        const stealable = [...p.gear].filter((g) => g !== 'spear');
        if (stealable.length) {
          const g = stealable[0];
          p.gear.delete(g);
          const drop = { id: g, x: Math.min(MAP_W - 2, p.x + 3), y: p.y, taken: false };
          if (!isWalkable(state.world.get(drop.x, drop.y))) { drop.x = p.x; drop.y = Math.min(MAP_H - 2, p.y + 3); }
          state.items.push(drop);
          log(state, `The crow snatches your ${g} and drops it nearby!`);
        } else log(state, 'The crow pecks at your pack and finds nothing worth taking.');
      }
      enemy.cooldown = 5;
    }
    return;
  }
}

function moveEnemy(state, enemy) {
  const p = state.player;
  const flyer = enemy.kind === 'crow' || enemy.kind === 'wraith';
  const passable = (x, y) => groundPassable(state, x, y, flyer) && !enemyAt(state, x, y);
  if (enemy.fleeing > 0) {
    // Run away from the player.
    let best = null, bestD = -1;
    for (const [dx, dy] of CARDINALS) {
      const nx = enemy.x + dx, ny = enemy.y + dy;
      if (!passable(nx, ny)) continue;
      const d = Math.abs(nx - p.x) + Math.abs(ny - p.y);
      if (d > bestD) { bestD = d; best = [dx, dy]; }
    }
    if (best) { enemy.x += best[0]; enemy.y += best[1]; }
    if (enemy.kind === 'beast' && dist(enemy, p) > 10) enemy.hp = 0; // gone from the pass
    return;
  }
  const playerHidden = state.world.get(p.x, p.y) === T.PINE && dist(enemy, p) > 1 &&
    (enemy.kind === 'wolf' || enemy.kind === 'alpha' || enemy.kind === 'crow');
  const sees = !playerHidden && dist(enemy, p) <= 8 && hasLos(state, enemy.x, enemy.y, p.x, p.y);
  const smells = enemy.kind === 'wraith' && dist(enemy, p) <= 4;
  if (sees || smells) {
    const step = bfsStep(state, enemy.x, enemy.y, p.x, p.y, passable);
    if (step && !(enemy.x + step[0] === p.x && enemy.y + step[1] === p.y)) {
      enemy.x += step[0]; enemy.y += step[1];
      if (!flyer && state.world.get(enemy.x, enemy.y) === T.ICE) slideOnIce(state, enemy, step[0], step[1], false);
    }
  } else if (state.rng() < 0.4) {
    const [dx, dy] = CARDINALS[randInt(state.rng, 0, 3)];
    const nx = enemy.x + dx, ny = enemy.y + dy;
    if (passable(nx, ny) && !(nx === p.x && ny === p.y)) { enemy.x = nx; enemy.y = ny; }
  }
}

function setIntent(state, enemy) {
  const p = state.player;
  enemy.intent = null;
  if (enemy.stunned > 0 || enemy.fleeing > 0 || enemy.cooldown > 0) return;
  const d = dist(enemy, p);
  const los = hasLos(state, enemy.x, enemy.y, p.x, p.y);
  const aligned = enemy.x === p.x || enemy.y === p.y;
  const dirTo = { dx: Math.sign(p.x - enemy.x), dy: Math.sign(p.y - enemy.y) };

  if (enemy.kind === 'ram' || enemy.kind === 'beast') {
    if (d <= 1) enemy.intent = { type: 'bite' };
    else if (aligned && d <= 5 && los) {
      enemy.intent = { type: 'charge', dx: dirTo.dx, dy: dirTo.dy };
      log(state, `The ${ENEMY_KINDS[enemy.kind].name} lowers its horns — it will charge straight. Sidestep, brace [Space], or set a spear.`);
    }
  } else if (enemy.kind === 'wolf' || enemy.kind === 'alpha') {
    if (d <= 1) enemy.intent = { type: 'bite' };
    else if (d <= 3 && los) {
      enemy.intent = { type: 'lunge' };
      log(state, `The ${ENEMY_KINDS[enemy.kind].name} circles, ready to lunge. Brace, step back, or strike first.`);
    }
  } else if (enemy.kind === 'crow') {
    if (d <= 4) {
      enemy.intent = { type: 'steal' };
      if (d <= 2) log(state, 'The crow eyes your pack — it will steal. Throw a ration [t] or drive it off.');
    }
  } else if (enemy.kind === 'warden') {
    // Turn one step toward the player, then telegraph the slam on the facing tile.
    if (d <= 3 && los) {
      if (Math.abs(p.x - enemy.x) >= Math.abs(p.y - enemy.y)) enemy.facing = { dx: Math.sign(p.x - enemy.x) || 1, dy: 0 };
      else enemy.facing = { dx: 0, dy: Math.sign(p.y - enemy.y) || 1 };
      if (enemy.x + enemy.facing.dx === p.x && enemy.y + enemy.facing.dy === p.y) {
        enemy.intent = { type: 'slam' };
        log(state, 'The Stone Warden raises its fist over you — step aside, then flank it!');
      }
    }
  } else if (enemy.kind === 'wraith') {
    if (d <= 1) enemy.intent = { type: 'drain' };
  }
}

function enemyPhase(state) {
  const p = state.player;
  for (const enemy of state.enemies) {
    if (state.over) return;
    if (enemy.hp <= 0) continue;
    if (enemy.stunned > 0) { enemy.stunned--; enemy.intent = null; continue; }
    if (enemy.cooldown > 0) enemy.cooldown--;
    resolveIntent(state, enemy);
    if (enemy.hp > 0 && !state.over) moveEnemy(state, enemy);
    if (enemy.hp > 0) setIntent(state, enemy);
  }
  // Lantern light burns wraiths.
  if (p.gear.has('lantern')) {
    for (const enemy of state.enemies) {
      if (enemy.kind === 'wraith' && enemy.hp > 0 && dist(enemy, p) <= 4 && hasLos(state, p.x, p.y, enemy.x, enemy.y)) {
        log(state, 'Your lantern light burns the wraith!');
        damageEnemy(state, enemy, 1, 'burns away in the light');
      }
    }
  }
  // Mist warning for unseen wraiths.
  const unseen = state.enemies.some((e) => e.kind === 'wraith' && e.hp > 0 && dist(e, p) <= 3 && !tileVisible(state, e.x, e.y));
  if (unseen && state.turn % 3 === 0) log(state, 'Something breathes in the mist, close. A lantern would show it.');
}

function endTurn(state) {
  const p = state.player;
  state.turn++;
  if (p.shoutCooldown > 0) p.shoutCooldown--;
  // The shrine curse.
  if (regionAt(p.x, p.y) === 7 && !p.gear.has('ward') && !state.over) {
    damagePlayer(state, 1, 'Gnawed away by the shrine curse.');
    log(state, 'The curse gnaws at you (-1 HP). A ward charm would silence it.');
  }
  p.braced = false;
  state.enemies = state.enemies.filter((e) => e.hp > 0 || e.kind === 'beast');
  // Refresh explored memory.
  const radius = sightRadius(p, regionAt(p.x, p.y), state.storm);
  for (let y = p.y - radius; y <= p.y + radius; y++) {
    for (let x = p.x - radius; x <= p.x + radius; x++) {
      if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && tileVisible(state, x, y)) state.seen.add(key(x, y));
    }
  }
}

/** One full turn: player action, then the pass answers. Returns true if a turn was spent. */
export function doAction(state, action) {
  if (state.over) return false;
  const p = state.player;
  let spent = false;
  if (action.type === 'move') {
    spent = tryMovePlayer(state, action.dx, action.dy);
  } else if (action.type === 'brace') {
    p.braced = true;
    p.focus = Math.min(3, p.focus + 1);
    log(state, `You brace${p.gear.has('spear') ? ', spear set' : ''} (Focus ${p.focus}/3).`);
    spent = true;
  } else if (action.type === 'wait') {
    spent = true;
  } else if (action.type === 'eat') {
    if (p.rations > 0) {
      p.rations--;
      p.hp = Math.min(p.maxHp, p.hp + 6);
      log(state, `You eat a ration (+6 HP → ${p.hp}).`);
      spent = true;
    } else log(state, 'No rations left.');
  } else if (action.type === 'throw') {
    if (p.rations > 0) {
      p.rations--;
      const tx = p.x + action.dx * 2, ty = p.y + action.dy * 2;
      state.thrown.push({ x: tx, y: ty });
      log(state, 'You toss a ration aside. Something with wings will want that.');
      spent = true;
    } else log(state, 'No rations to throw.');
  } else if (action.type === 'shout') {
    if (p.shoutCooldown <= 0) {
      p.shoutCooldown = 5;
      let scared = 0;
      for (const e of state.enemies) {
        if ((e.kind === 'wolf' || e.kind === 'alpha' || e.kind === 'crow') && dist(e, p) <= 3) {
          e.fleeing = Math.max(e.fleeing, 1); e.intent = null; scared++;
        }
      }
      log(state, scared ? 'You shout — wings and paws scatter!' : 'You shout at the mountain. It does not shout back.');
      spent = true;
    } else log(state, 'Your throat needs a rest.');
  } else if (action.type === 'ritual') {
    if (state.quest.type === 'curse' && state.quest.state === 'seeking' &&
        p.x === state.world.altar.x && p.y === state.world.altar.y) {
      if (!p.gear.has('ward')) {
        log(state, 'The curse throws you back from the altar. You need a ward charm to hold this ground.');
      } else {
        state.quest.ritual++;
        log(state, `You hold the altar and speak the old words (${state.quest.ritual}/3). The mist stirs…`);
        const s = { x: p.x + 2, y: p.y };
        if (isWalkable(state.world.get(s.x, s.y)) && !enemyAt(state, s.x, s.y)) {
          state.enemies.push(makeEnemy('wraith', s.x, s.y));
        }
        if (state.quest.ritual >= 3) {
          log(state, 'The curse breaks like ice on a lake!');
          completeQuest(state);
        }
        spent = true;
      }
    } else log(state, 'Nothing to do here. (The ritual needs the shrine altar.)');
  }
  if (spent && !state.over) {
    enemyPhase(state);
    if (!state.over) endTurn(state);
  }
  return spent;
}
