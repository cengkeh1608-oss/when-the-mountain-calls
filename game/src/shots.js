// shots.js — a playtest bot that plays real runs through the same doAction API
// the keyboard uses, and the ?shot= scenes that freeze those runs for screenshots.
// The bot proves the game is winnable; the scenes show its real states.

import { T, isWalkable, regionAt, regionOrigin } from './world.js';
import { doAction, dist, enemyAt, tileVisible, key, hasLos } from './combat.js';

function passableFor(state, x, y) {
  const t = state.world.get(x, y);
  if (t === T.CHASM) return state.player.gear.has('rope');
  return isWalkable(t);
}

/** Full BFS path as a list of [dx,dy] steps, or null. Enemy tiles block (except target). */
function pathTo(state, tx, ty) {
  const p = state.player;
  const prev = new Map([[key(p.x, p.y), null]]);
  const queue = [[p.x, p.y]];
  while (queue.length) {
    const [x, y] = queue.shift();
    if (x === tx && y === ty) {
      const steps = [];
      let cx = x, cy = y;
      while (prev.get(key(cx, cy))) {
        const [px, py] = prev.get(key(cx, cy));
        steps.unshift([cx - px, cy - py]);
        cx = px; cy = py;
      }
      return steps;
    }
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (prev.has(k)) continue;
      if (!passableFor(state, nx, ny)) continue;
      if (enemyAt(state, nx, ny) && !(nx === tx && ny === ty)) continue;
      prev.set(k, [x, y]);
      queue.push([nx, ny]);
    }
  }
  return null;
}

function itemPos(state, id) {
  const item = state.items.find((i) => i.id === id && !i.taken);
  return item ? { x: item.x, y: item.y } : null;
}

function objective(state) {
  const p = state.player;
  const q = state.quest;
  if (q.state === 'done' || q.state === 'carried') return { x: state.world.home.x, y: state.world.home.y, kind: 'home' };
  if (!p.gear.has('rope')) { const s = itemPos(state, 'rope'); if (s) return { ...s, kind: 'gear' }; }
  if (!p.gear.has('lantern')) { const s = itemPos(state, 'lantern'); if (s) return { ...s, kind: 'gear' }; }
  if (q.type === 'curse' && !p.gear.has('ward')) { const s = itemPos(state, 'ward'); if (s) return { ...s, kind: 'gear' }; }
  if (q.region === 7 && !p.gear.has('ward')) { const s = itemPos(state, 'ward'); if (s) return { ...s, kind: 'gear' }; }
  if (q.type === 'beast' && !p.gear.has('spear')) { const s = itemPos(state, 'spear'); if (s) return { ...s, kind: 'gear' }; }
  if (q.type === 'relic') return { x: q.target.x, y: q.target.y, kind: 'relic' };
  if (q.type === 'curse') return { x: state.world.altar.x, y: state.world.altar.y, kind: 'altar' };
  const beast = state.enemies.find((e) => e.kind === 'beast' && e.hp > 0);
  return beast ? { x: beast.x, y: beast.y, kind: 'beast' } : { x: q.target.x, y: q.target.y, kind: 'beast' };
}

function sidestep(state, enemy) {
  const p = state.player;
  const { dx, dy } = enemy.intent;
  for (const [sx, sy] of [[dy, dx], [-dy, -dx], [dx, dy], [0, 0]]) {
    const nx = p.x + sx, ny = p.y + sy;
    if (sx === 0 && sy === 0) continue;
    if (passableFor(state, nx, ny) && !enemyAt(state, nx, ny)) {
      // Prefer a tile off the charge line.
      const onLine = (dx !== 0 && ny === enemy.y) || (dy !== 0 && nx === enemy.x);
      if (!onLine) return { type: 'move', dx: sx, dy: sy };
    }
  }
  return { type: 'brace' };
}

/** One bot turn. Returns the action taken. */
export function botStep(state) {
  const p = state.player;
  if (state.over) return null;
  // Answer telegraphs first — that is the game.
  for (const e of state.enemies) {
    if (e.hp <= 0 || !e.intent) continue;
    if (e.intent.type === 'charge') {
      const aligned = (e.intent.dx !== 0 && p.y === e.y) || (e.intent.dy !== 0 && p.x === e.x);
      if (aligned && dist(e, p) <= 6) {
        if (p.gear.has('spear') && dist(e, p) <= 2) return doAction(state, { type: 'brace' });
        return doAction(state, sidestep(state, e));
      }
    }
    if (e.intent.type === 'slam' && e.x + e.facing.dx === p.x && e.y + e.facing.dy === p.y) {
      return doAction(state, sidestep(state, { intent: { dx: e.facing.dx, dy: e.facing.dy } }));
    }
  }
  // Heal when hurt and safe-ish.
  const adjacent = state.enemies.filter((e) => e.hp > 0 && dist(e, p) <= 1);
  if (p.hp <= 7 && p.rations > 0 && adjacent.length === 0) return doAction(state, { type: 'eat' });
  // Outnumbered and hurt: fall back toward the Trailhead instead of trading blows.
  if (adjacent.length >= 2 && p.hp <= 12) {
    const steps = pathTo(state, state.world.home.x, state.world.home.y);
    if (steps && steps.length) return doAction(state, { type: 'move', dx: steps[0][0], dy: steps[0][1] });
  }
  // Fight what is adjacent (weakest first), flanking wardens by stepping around.
  if (adjacent.length) {
    adjacent.sort((a, b) => a.hp - b.hp);
    const target = adjacent[0];
    if (target.kind === 'warden') {
      const fx = target.facing.dx, fy = target.facing.dy;
      const attackingFront = (target.x - p.x === fx && target.y - p.y === fy);
      if (attackingFront) {
        // Step to its side instead of wasting the blow on stone.
        const side = { x: target.x + fy, y: target.y + fx };
        const step = pathTo(state, side.x, side.y);
        if (step && step.length) return doAction(state, { type: 'move', dx: step[0][0], dy: step[0][1] });
      }
    }
    return doAction(state, { type: 'move', dx: Math.sign(target.x - p.x), dy: Math.sign(target.y - p.y) });
  }
  // Ritual.
  const obj = objective(state);
  if (obj.kind === 'altar' && p.x === obj.x && p.y === obj.y) return doAction(state, { type: 'ritual' });
  // Walk the path.
  const steps = pathTo(state, obj.x, obj.y);
  if (steps && steps.length) return doAction(state, { type: 'move', dx: steps[0][0], dy: steps[0][1] });
  return doAction(state, { type: 'wait' });
}

/** Play a full run with the bot; returns the outcome summary (playtest evidence). */
export function botRun(state, maxTurns = 3000) {
  let turns = 0;
  while (!state.over && turns < maxTurns) { botStep(state); turns++; }
  return {
    over: state.over, turns: state.turn, visited: state.visited.size,
    kills: state.kills, quest: state.quest.state, hp: state.player.hp,
    gear: [...state.player.gear],
  };
}

function sealedPassVisible(state) {
  return state.world.passes.some((pass) => pass.sealed && tileVisible(state, pass.x, pass.y));
}

function moveToward(state, tx, ty) {
  const steps = pathTo(state, tx, ty);
  if (steps && steps.length) return doAction(state, { type: 'move', dx: steps[0][0], dy: steps[0][1] });
  return doAction(state, { type: 'wait' });
}

/** Encounter scene: stand in a ram's charge line and let it telegraph. */
function encounterScene(state) {
  const chargeVisible = () => state.enemies.some((e) => e.hp > 0 && e.intent && e.intent.type === 'charge' && tileVisible(state, e.x, e.y));
  // Phase A: climb to the Scree (region 3) via the Pine Steps, fighting only when cornered.
  let guard = 0;
  const o2 = regionOrigin(2), o3 = regionOrigin(3);
  const waypoints = [{ x: o2.x + 7, y: o2.y + 5 }, { x: o3.x + 7, y: o3.y + 5 }];
  for (const wp of waypoints) {
    while (dist(state.player, wp) > 2 && !state.over && guard++ < 400) {
      const p = state.player;
      const adjacent = state.enemies.some((e) => e.hp > 0 && dist(e, p) <= 1);
      if (adjacent || p.hp <= 8) botStep(state);
      else moveToward(state, wp.x, wp.y);
    }
  }
  // Phase B: align with a ram, defending on the way.
  guard = 0;
  while (!chargeVisible() && !state.over && guard++ < 400) {
    const p = state.player;
    if (p.hp <= 8 && p.rations > 0) { doAction(state, { type: 'eat' }); continue; }
    const rams = state.enemies.filter((e) => (e.kind === 'ram' || e.kind === 'beast') && e.hp > 0);
    if (!rams.length) { botStep(state); continue; }
    // Prefer a Scree ram: central framing, high ground in view.
    rams.sort((a, b) => (regionAt(a.x, a.y) === 3 ? 0 : 1) - (regionAt(b.x, b.y) === 3 ? 0 : 1) || dist(a, p) - dist(b, p));
    const ram = rams[0];
    if (dist(ram, p) <= 1) { botStep(state); continue; } // too close: fight or reposition via bot
    // A tile in the ram's row or column, 3-4 away, with a clear line of sight.
    let target = null;
    for (const d of [3, 4, 2, 5]) {
      for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
        const tx = ram.x + dx, ty = ram.y + dy;
        if (passableFor(state, tx, ty) && !enemyAt(state, tx, ty) && hasLos(state, ram.x, ram.y, tx, ty)) { target = { x: tx, y: ty }; break; }
      }
      if (target) break;
    }
    if (!target) { botStep(state); continue; }
    if (p.x === target.x && p.y === target.y) doAction(state, { type: 'wait' });
    else moveToward(state, target.x, target.y);
  }
}

export function runShot(state, shot, redraw) {
  if (shot === 'encounter') {
    encounterScene(state);
    state.shotInfo = { shot, turns: state.turn, over: state.over, quest: state.quest.state, visited: state.visited.size };
    redraw();
    return;
  }
  const stop = {
    cover: () => state.player.gear.size >= 3 && state.visited.size >= 5 && state.quest.state === 'seeking' &&
      state.enemies.some((e) => e.hp > 0 && e.intent && tileVisible(state, e.x, e.y)),
    return: () => state.quest.state === 'done' && sealedPassVisible(state),
    outcome: () => !!state.over,
  }[shot];
  let guard = 0;
  while (!stop() && !state.over && guard++ < 3000) botStep(state);
  if (shot === 'outcome') state.screen = 'outcome';
  state.shotInfo = { shot, turns: state.turn, over: state.over, quest: state.quest.state, visited: state.visited.size };
  redraw();
}
