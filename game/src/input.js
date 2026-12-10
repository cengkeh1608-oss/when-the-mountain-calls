// input.js — keyboard turns. Arrows/WASD move (bump to attack), Space braces,
// and every verb the panel names has a key. Throw arms a direction prompt.

import { doAction } from './combat.js';

const MOVE_KEYS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  q: [-1, -1], z: [-1, 1], c: [1, 1],
  Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0],
  Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1],
};

export function attachInput(state, redraw, onRestart) {
  let throwArmed = false;
  window.addEventListener('keydown', (ev) => {
    if (state.screen !== 'game') {
      if (ev.key === 'Enter' && state.screen === 'title') { state.screen = 'game'; redraw(); }
      if ((ev.key === 'r' || ev.key === 'R') && state.screen === 'outcome') onRestart(state.seed);
      if ((ev.key === 'n' || ev.key === 'N') && state.screen === 'outcome') onRestart(String(Date.now() % 100000000));
      return;
    }
    const k = ev.key;
    if (throwArmed) {
      throwArmed = false;
      const dir = MOVE_KEYS[k];
      if (dir) { doAction(state, { type: 'throw', dx: dir[0], dy: dir[1] }); redraw(); }
      ev.preventDefault();
      return;
    }
    if (MOVE_KEYS[k] && k !== 'e') {
      doAction(state, { type: 'move', dx: MOVE_KEYS[k][0], dy: MOVE_KEYS[k][1] });
    } else if (k === ' ' || k === 'b') {
      doAction(state, { type: 'brace' });
    } else if (k === '.') {
      doAction(state, { type: 'wait' });
    } else if (k === 'e') {
      doAction(state, { type: 'eat' });
    } else if (k === 't') {
      throwArmed = true;
      state.log.push('Throw a ration which way? (arrow key)');
      redraw();
      ev.preventDefault();
      return;
    } else if (k === 'y') {
      doAction(state, { type: 'shout' });
    } else if (k === 'Enter' || k === '>') {
      doAction(state, { type: 'ritual' });
    } else if (k === 'h' || k === '?') {
      state.screen = 'help';
    } else {
      return;
    }
    if (state.over) state.screen = 'outcome';
    redraw();
    ev.preventDefault();
  });
}
