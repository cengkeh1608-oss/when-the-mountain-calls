// screens.js — title, help and outcome overlays.
// The outcome screen is the run's report: outcome, seed, quest, cause, and the
// numbers that say how the climb went. Credits live here and on the title.

const MOUNTAIN_ART = [
  '                    /\\',
  '                   /  \\        *',
  '                  / /\\ \\',
  '                 / /  \\ \\   *',
  '           *    / / /\\ \\ \\',
  '               / / /  \\ \\ \\',
  '              / / / /\\ \\ \\ \\',
  '             /_/_/_/  \\_\\_\\_\\',
  '            /  @   /    \\   \\',
  '           /______/______\\___\\',
].join('\n');

export function showTitle(els, state) {
  els.overlay.innerHTML = `
    <div class="screen">
      <pre class="art">${MOUNTAIN_ART}</pre>
      <h1>WHEN THE MOUNTAIN CALLS</h1>
      <p class="tag">An ASCII roguelike of the Ninefold Pass</p>
      <p>One seed, one quest, nine regions. Read the true clue, gather the gear
      that gates each danger, do the deed — then come home through a pass the
      storm has changed. Death ends the run.</p>
      <p class="seedline">SEED ${state.seed} · QUEST: ${state.questText}</p>
      <p class="clue">${state.quest.clue}</p>
      <p class="begin">Press <b>Enter</b> to climb · <b>H</b> for help</p>
      <p class="credits">ASCII art &amp; code: original work drawn for this game. No external art assets.</p>
    </div>`;
  els.overlay.style.display = 'flex';
}

export function showHelp(els) {
  els.overlay.innerHTML = `
    <div class="screen">
      <h1>HOW TO CLIMB</h1>
      <table class="keys">
        <tr><td>Arrows / WASD</td><td>move · bump an enemy to attack</td></tr>
        <tr><td>Q Z C</td><td>diagonal moves</td></tr>
        <tr><td>Space</td><td>brace — halve damage, +1 Focus (3 Focus = +3 strike; a set spear wounds chargers)</td></tr>
        <tr><td>.</td><td>wait a turn</td></tr>
        <tr><td>E</td><td>eat a ration (+6 HP)</td></tr>
        <tr><td>T + arrow</td><td>throw a ration — crows chase it instead of your pack</td></tr>
        <tr><td>Y</td><td>shout — scatter wolves and crows nearby</td></tr>
        <tr><td>Enter</td><td>hold the shrine altar (curse quest, needs the ward charm)</td></tr>
      </table>
      <p>Enemies telegraph their next move with a red <b>!</b> and a line in the THREATS panel:
      rams charge straight (sidestep them into rock or chasm), wolves lunge (brace or step back),
      crows steal (throw a ration), wardens slam their facing tile (step aside, flank the back),
      wraiths drain in the mist (lantern light burns them). High ground ^ helps you;
      pines T hide you from wolves; ice * slides everyone; chasms ~ swallow the pushed.</p>
      <p>Gear gates danger: rope for chasms, lantern for mist, crampons for ice,
      ward charm for the curse, spear for the beast. Finish the quest, then return
      to the Trailhead — the storm will have changed the pass.</p>
      <p class="begin">Press <b>Enter</b> to climb</p>
      <p class="credits">ASCII art &amp; code: original work drawn for this game. No external art assets.</p>
    </div>`;
  els.overlay.style.display = 'flex';
}

export function scoreOf(state) {
  const won = state.over === 'won';
  return (won ? 1000 : 0) + state.visited.size * 40 + state.kills * 25 +
    state.player.level * 50 + state.player.hp * 5 - state.turn;
}

export function showOutcome(els, state) {
  const p = state.player;
  const won = state.over === 'won';
  const gear = [...p.gear].join(', ') || 'none';
  els.overlay.innerHTML = `
    <div class="screen">
      <h1>${won ? 'THE MOUNTAIN LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU'}</h1>
      <p class="tag">${won ? 'Quest done, and home before the storm took the trail.' : state.cause}</p>
      <table class="report">
        <tr><td>Outcome</td><td>${won ? 'VICTORY — returned to the Trailhead' : 'DEATH in the pass'}</td></tr>
        <tr><td>Seed</td><td>${state.seed}</td></tr>
        <tr><td>Quest</td><td>${state.questText} — ${state.quest.state === 'done' || state.quest.state === 'carried' ? 'completed' : 'unfinished'}</td></tr>
        <tr><td>Turns</td><td>${state.turn}</td></tr>
        <tr><td>Regions visited</td><td>${state.visited.size}/9</td></tr>
        <tr><td>Enemies defeated</td><td>${state.kills}</td></tr>
        <tr><td>Level</td><td>${p.level} (XP ${p.xp})</td></tr>
        <tr><td>Gear carried</td><td>${gear} · rations x${p.rations}</td></tr>
        <tr><td>Score</td><td>${scoreOf(state)}</td></tr>
      </table>
      <p class="begin"><b>R</b> climb this seed again · <b>N</b> a new mountain</p>
      <p class="credits">WHEN THE MOUNTAIN CALLS — ASCII art &amp; code: original work drawn for this game. No external art assets.</p>
    </div>`;
  els.overlay.style.display = 'flex';
}

export function hideOverlay(els) {
  els.overlay.style.display = 'none';
  els.overlay.innerHTML = '';
}
