// main.js — game state, boot, and the test hooks the screenshot bot drives.
// A run is one seed: world, quest, gear and enemies all derive from it.

import { makeRng } from './rng.js';
import { buildWorld, REGIONS, regionAt, regionOrigin } from './world.js';
import { placeGear } from './gear.js';
import { makeQuest, QUEST_TYPES } from './quest.js';
import { spawnEnemies } from './enemies.js';
import { doAction, key } from './combat.js';
import { drawGame, updatePanel } from './render.js';
import { attachInput } from './input.js';
import { showTitle, showHelp, showOutcome, hideOverlay } from './screens.js';
import { runShot } from './shots.js';

export function newRun(seed) {
  const rng = makeRng(seed);
  const world = buildWorld(rng);
  const quest = makeQuest(rng, world);
  const items = placeGear(rng, world);
  const enemies = spawnEnemies(rng, world, quest);
  const start = { x: world.home.x + 1, y: world.home.y };
  const state = {
    seed: String(seed), rng, world, quest, items, enemies,
    questText: QUEST_TYPES[quest.type].verb,
    regions: REGIONS,
    player: {
      x: start.x, y: start.y, hp: 20, maxHp: 20,
      gear: new Set(), rations: 2, xp: 0, level: 1, levelBonus: 0,
      focus: 0, braced: false, shoutCooldown: 0,
    },
    turn: 0, log: [], visited: new Set([1]), seen: new Set(),
    kills: 0, over: null, cause: '', lastCause: '', storm: false,
    thrown: [], screen: 'title',
  };
  state.log.push(`The mountain calls. Seed ${state.seed}.`);
  state.log.push(`Quest: ${state.questText}.`);
  state.log.push(`Clue: ${quest.clue}`);
  state.log.push('Gear gates danger: find rope, lantern, crampons, ward charm, spear.');
  // Mark the starting view as explored.
  for (let y = start.y - 7; y <= start.y + 7; y++) {
    for (let x = start.x - 7; x <= start.x + 7; x++) state.seen.add(key(x, y));
  }
  return state;
}

function boot() {
  const canvas = document.getElementById('map');
  const ctx = canvas.getContext('2d');
  const els = {
    overlay: document.getElementById('overlay'),
    seed: document.getElementById('p-seed'),
    region: document.getElementById('p-region'),
    quest: document.getElementById('p-quest'),
    questStatus: document.getElementById('p-quest-status'),
    clue: document.getElementById('p-clue'),
    hp: document.getElementById('p-hp'),
    gear: document.getElementById('p-gear'),
    threats: document.getElementById('p-threats'),
    log: document.getElementById('p-log'),
    turn: document.getElementById('p-turn'),
  };
  const params = new URLSearchParams(location.search);
  let state = newRun(params.get('seed') || '20261216');

  function redraw() {
    drawGame(state, ctx);
    updatePanel(state, els);
    if (state.screen === 'title') showTitle(els, state);
    else if (state.screen === 'help') showHelp(els);
    else if (state.screen === 'outcome') showOutcome(els, state);
    else hideOverlay(els);
  }
  function restart(seed) {
    state = newRun(seed);
    state.screen = 'game';
    window.__game.state = state;
    redraw();
  }
  attachInput(state, redraw, restart);

  // Screenshot scenes (?shot=cover|encounter|return|outcome) and playtest hooks.
  window.__game = {
    state, doAction, newRun,
    redraw,
    regionAt, regionOrigin,
    setState(next) { state = next; window.__game.state = next; redraw(); },
  };
  const shot = params.get('shot');
  if (shot) {
    state.screen = 'game';
    runShot(state, shot, redraw);
  }
  redraw();
}

boot();
