// render.js — draws the pass on canvas and keeps the side panel honest.
// The panel always names the seed, region, quest, clue and gear, and lists every
// visible threat with its telegraph — the map and the choice read at a glance.

import { T, MAP_W, MAP_H, REGIONS, regionAt, regionOrigin } from './world.js';
import { GEAR } from './gear.js';
import { ENEMY_KINDS, intentText } from './enemies.js';
import { questStatus } from './quest.js';
import { tileVisible, key } from './combat.js';

export const TILE = 22;

const TILE_STYLE = {
  [T.FLOOR]: ['.', '#8a7f63'],
  [T.ROCK]: ['#', '#6b7280'],
  [T.PINE]: ['T', '#3f7d4e'],
  [T.HIGH]: ['^', '#c9a86a'],
  [T.CHASM]: ['~', '#38bdf8'],
  [T.ICE]: ['*', '#a5d8f5'],
  [T.PASS]: ['+', '#d6c48f'],
  [T.HOME]: ['H', '#fbbf24'],
  [T.ALTAR]: ['A', '#c084fc'],
  [T.LANDMARK]: ['!', '#e7e5e4'],
  [T.RUBBLE]: ['%', '#a16207'],
  [T.WATER]: ['=', '#60a5fa'],
};
const REGION_TINT = ['#171512', '#131a12', '#1a140e', '#10161c', '#12141a', '#101820', '#171221', '#141a10', '#181a20'];

export function drawGame(state, ctx) {
  const { world, player } = state;
  ctx.fillStyle = '#0c0a09';
  ctx.fillRect(0, 0, MAP_W * TILE, MAP_H * TILE);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Region tints + names, so the nine regions read as places, not noise.
  for (const r of REGIONS) {
    const o = regionOrigin(r.n);
    ctx.fillStyle = REGION_TINT[r.n - 1];
    ctx.fillRect(o.x * TILE, o.y * TILE, 15 * TILE, 11 * TILE);
  }

  // Charge paths first (under everything): the ram's straight line of danger.
  for (const e of state.enemies) {
    if (e.hp <= 0 || !e.intent || e.intent.type !== 'charge') continue;
    ctx.fillStyle = 'rgba(239,68,68,0.28)';
    let x = e.x, y = e.y;
    for (let i = 0; i < 8; i++) {
      x += e.intent.dx; y += e.intent.dy;
      const t = world.get(x, y);
      if (t === T.ROCK || t === T.RUBBLE) break;
      ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      if (t === T.CHASM) break;
    }
  }

  ctx.font = `bold ${TILE - 3}px Consolas, "DejaVu Sans Mono", monospace`;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const visible = tileVisible(state, x, y);
      const seen = state.seen.has(key(x, y));
      if (!visible && !seen) continue;
      const t = world.get(x, y);
      const [glyph, color] = TILE_STYLE[t] || ['?', '#fff'];
      ctx.globalAlpha = visible ? 1 : 0.32;
      ctx.fillStyle = color;
      ctx.fillText(glyph, x * TILE + TILE / 2, y * TILE + TILE / 2 + 1);
    }
  }
  ctx.globalAlpha = 1;

  // Region name labels.
  ctx.font = `bold 11px Consolas, "DejaVu Sans Mono", monospace`;
  ctx.textAlign = 'left';
  for (const r of REGIONS) {
    const o = regionOrigin(r.n);
    if (!state.seen.has(key(o.x + 7, o.y + 5))) continue;
    ctx.fillStyle = 'rgba(231,229,228,0.55)';
    ctx.fillText(`${r.n} ${r.name.toUpperCase()}`, o.x * TILE + 6, o.y * TILE + 10);
  }
  ctx.textAlign = 'center';

  // Items, thrown rations, the relic.
  ctx.font = `bold ${TILE - 3}px Consolas, "DejaVu Sans Mono", monospace`;
  for (const item of state.items) {
    if (item.taken || !tileVisible(state, item.x, item.y)) continue;
    ctx.fillStyle = '#fde68a';
    ctx.fillText(GEAR[item.id].glyph, item.x * TILE + TILE / 2, item.y * TILE + TILE / 2 + 1);
  }
  for (const th of state.thrown) {
    if (!tileVisible(state, th.x, th.y)) continue;
    ctx.fillStyle = '#fca5a5';
    ctx.fillText('o', th.x * TILE + TILE / 2, th.y * TILE + TILE / 2 + 1);
  }
  if (state.quest.type === 'relic' && state.quest.state === 'seeking') {
    const q = state.quest.target;
    if (tileVisible(state, q.x, q.y)) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('&', q.x * TILE + TILE / 2, q.y * TILE + TILE / 2 + 1);
    }
  }

  // Enemies; a telegraphing enemy wears a red '!' and its glyph burns brighter.
  for (const e of state.enemies) {
    if (e.hp <= 0 || !tileVisible(state, e.x, e.y)) continue;
    const kind = ENEMY_KINDS[e.kind];
    ctx.fillStyle = e.intent ? '#f87171' : '#e7e5e4';
    if (e.kind === 'beast') ctx.fillStyle = '#ef4444';
    if (e.kind === 'wraith') ctx.fillStyle = '#a5b4fc';
    ctx.fillText(kind.glyph, e.x * TILE + TILE / 2, e.y * TILE + TILE / 2 + 1);
    if (e.intent) {
      ctx.font = `bold 12px Consolas, monospace`;
      ctx.fillStyle = '#ef4444';
      ctx.fillText('!', e.x * TILE + TILE - 4, e.y * TILE + 6);
      ctx.font = `bold ${TILE - 3}px Consolas, "DejaVu Sans Mono", monospace`;
    }
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#44403c';
      ctx.fillRect(e.x * TILE + 2, e.y * TILE + TILE - 4, TILE - 4, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(e.x * TILE + 2, e.y * TILE + TILE - 4, (TILE - 4) * (e.hp / e.maxHp), 3);
    }
  }

  // The adventurer.
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('@', player.x * TILE + TILE / 2, player.y * TILE + TILE / 2 + 1);
  ctx.strokeStyle = 'rgba(251,191,36,0.5)';
  ctx.strokeRect(player.x * TILE + 1.5, player.y * TILE + 1.5, TILE - 3, TILE - 3);

  // Storm dressing on the return: slanted rain over explored ground.
  if (state.storm) {
    ctx.strokeStyle = 'rgba(147,197,253,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const rx = ((i * 137 + state.turn * 31) % (MAP_W * TILE));
      const ry = ((i * 89 + state.turn * 47) % (MAP_H * TILE));
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 9);
    }
    ctx.stroke();
  }
}

function hpBar(hp, maxHp) {
  const filled = Math.round((hp / maxHp) * 12);
  return '[' + '#'.repeat(Math.max(0, filled)) + '-'.repeat(Math.max(0, 12 - filled)) + ']';
}

export function updatePanel(state, els) {
  const p = state.player;
  const region = REGIONS[regionAt(p.x, p.y) - 1];
  els.seed.textContent = `SEED ${state.seed}`;
  els.region.textContent = `REGION ${region.n}/9 — ${region.name}`;
  els.quest.textContent = `QUEST: ${state.questText}`;
  els.questStatus.textContent = questStatus(state.quest);
  els.clue.textContent = `CLUE: ${state.quest.clue}`;
  els.hp.innerHTML = `HP ${hpBar(p.hp, p.maxHp)} ${p.hp}/${p.maxHp}<br>Level ${p.level} · Focus ${p.focus}/3 · XP ${p.xp}`;
  const gearList = [...p.gear].map((g) => `${GEAR[g].name} (${GEAR[g].effect})`);
  gearList.push(`Rations x${p.rations}`);
  els.gear.innerHTML = gearList.map((g) => `<div>${g}</div>`).join('');
  const threats = state.enemies
    .filter((e) => e.hp > 0 && tileVisible(state, e.x, e.y))
    .map((e) => intentText(e));
  els.threats.innerHTML = threats.length
    ? threats.map((t) => `<div class="threat">${t}</div>`).join('')
    : '<div class="calm">No threat in sight.</div>';
  els.log.innerHTML = state.log.slice(-5).map((l) => `<div>${l}</div>`).join('');
  els.turn.textContent = `Turn ${state.turn} · Regions seen ${state.visited.size}/9 · Kills ${state.kills}${state.storm ? ' · STORM' : ''}`;
}
