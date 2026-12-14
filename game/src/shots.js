// Screenshot scenes behind ?shot=cover|causeway|enemyphase|victory. Each scene drives
// the real game logic into a genuine mid-battle state — real marks, real overwatch
// shots, real resolved attacks — so the frame is exactly what a player would see,
// and the same seed gives the same frame.
import { resolveMark, resolveOverwatchSet, triggerOverwatch } from './abilities.js';
import { computeEnemyIntents, runEnemyPhaseInstant, runScriptedPlayerPhase } from './ai.js';
import { resolveAttack } from './combat.js';
import { SCREEN_PLAY, SCREEN_VICTORY } from './render.js';
import { livingUnits } from './units.js';

const FLOATER_COLORS = {
  hit: '#ffd94d', crit: '#ff9a3d', miss: '#9fd8ff', death: '#ff5a4e',
  heal: '#63d68a', guard: '#7ac2ff', pin: '#ffd94d', absorbed: '#7ac2ff', blast: '#ff9a3d',
  mark: '#ff7ad9', overwatch: '#7ac2ff', knockback: '#ffd94d', ember: '#ff9a3d',
};

function findByClass(state, cls, occurrence = 0) {
  return state.units.filter((u) => u.cls === cls)[occurrence];
}

function placeUnit(unit, x, y, hp) {
  unit.x = x;
  unit.y = y;
  unit.startX = x;
  unit.startY = y;
  if (hp !== undefined) unit.hp = hp;
}

function eventsToFloaters(events, age = 0.2) {
  return events.map((e) => ({
    x: e.x, y: e.y, text: e.text, age,
    color: FLOATER_COLORS[e.type] ?? '#ffffff',
    big: e.type === 'crit' || e.type === 'blast' || e.type === 'death',
  }));
}

/** Force the next random rolls to a scripted sequence, then restore the seeded stream. */
function withRolls(state, rolls, fn) {
  const real = state.random;
  let i = 0;
  state.random = () => (i < rolls.length ? rolls[i++] : 0.5);
  const out = fn();
  state.random = real;
  return out;
}

/**
 * Cover: Map 1 mid-battle in one frame — Lancer selected with move range and weapon
 * brackets up, damage preview against the Archer-marked Brute (+2 combo), Warden on
 * overwatch, intent arrows on every raider, turn-order strip overhead.
 */
function stageCoverScene(api) {
  const state = api.createGameState(0, 7);
  const lancer = findByClass(state, 'lancer');
  const archer = findByClass(state, 'archer');
  const warden = findByClass(state, 'warden');
  const sapper = findByClass(state, 'sapper');
  const bruteA = findByClass(state, 'brute', 0);
  const bruteB = findByClass(state, 'brute', 1);
  const slingerA = findByClass(state, 'slinger', 0);
  const runnerA = findByClass(state, 'runner', 0);
  placeUnit(lancer, 3, 3, 21);
  placeUnit(archer, 2, 3, 18); // high ground
  placeUnit(warden, 3, 5, 20);
  placeUnit(sapper, 2, 5, 17);
  placeUnit(bruteA, 4, 3, 19); // marked, in the Lancer's face
  placeUnit(bruteB, 9, 5, 22);
  placeUnit(slingerA, 4, 2, 13); // in pine forest
  placeUnit(runnerA, 4, 5, 9);
  state.round = 3;
  state.stats.damageDealt = 38;
  state.stats.damageTaken = 17;
  // Real combo setup: the Archer marks the Brute, the Warden takes overwatch,
  // and a Runner's real attack bloodies the Warden for the log.
  const events = [];
  events.push(...withRolls(state, [0.1], () => resolveMark(state, archer, bruteA)));
  events.push(...resolveOverwatchSet(state, warden));
  events.push(...withRolls(state, [0.2, 0.9, 0.5, 0.99], () => resolveAttack(state, runnerA, warden)));
  const floaters = [
    ...eventsToFloaters(events.filter((e) => e.type === 'mark'), 0.25),
    ...eventsToFloaters(events.filter((e) => e.type === 'hit' && e.targetId === warden.id), 0.5),
  ];
  return {
    state,
    screen: SCREEN_PLAY,
    previewTargetId: bruteA.id,
    view: {
      selectedId: lancer.id,
      abilityMode: 'attack',
      hover: { x: bruteA.x, y: bruteA.y },
      floaters,
      hint: 'Archer marked the Brute (+2 dmg): Lancer strikes for 10-12. Move 3+ tiles first to add Charge +3.',
      stars: 0,
    },
  };
}

/**
 * Causeway: Map 3 bridge fight — Sapper's blast area painted over a marked Bulwark
 * and a Brute standing one shove from the embers, Lancer charged on high ground.
 */
function stageCausewayScene(api) {
  const state = api.createGameState(2, 5);
  const lancer = findByClass(state, 'lancer');
  const archer = findByClass(state, 'archer');
  const warden = findByClass(state, 'warden');
  const sapper = findByClass(state, 'sapper');
  const bulwark = findByClass(state, 'bulwark');
  const bruteA = findByClass(state, 'brute', 0);
  placeUnit(lancer, 3, 3, 23); // high ground, charged
  placeUnit(archer, 2, 3, 19); // high ground
  placeUnit(warden, 3, 4, 26);
  placeUnit(sapper, 4, 3, 20);
  placeUnit(bulwark, 5, 3, 30); // on the bridge, marked
  placeUnit(bruteA, 4, 4, 17); // one shove south of the embers at (4,5)
  lancer.movedTiles = 4;
  lancer.hasMoved = true;
  state.round = 4;
  state.stats.damageDealt = 44;
  state.stats.damageTaken = 21;
  const events = [];
  events.push(...withRolls(state, [0.1], () => resolveMark(state, archer, bulwark)));
  events.push(...resolveOverwatchSet(state, warden));
  const floaters = eventsToFloaters(events.filter((e) => e.type === 'mark'), 0.3);
  return {
    state,
    screen: SCREEN_PLAY,
    previewTargetId: null,
    view: {
      selectedId: sapper.id,
      abilityMode: 'blast',
      hover: { x: 4, y: 4 },
      floaters,
      hint: 'Blast shoves raiders: the Brute lands on the embers, the marked Bulwark (+2) into the Lancer’s Charge.',
      stars: 0,
    },
  };
}

/**
 * Enemy phase: Map 2 under fire — the Warden's overwatch has just answered a Runner,
 * the Hexer has marked the Archer, a shot into the pines missed for forest cover,
 * and the arrows telegraph who hunts whom next.
 */
function stageEnemyPhaseScene(api) {
  const state = api.createGameState(1, 9);
  const lancer = findByClass(state, 'lancer');
  const archer = findByClass(state, 'archer');
  const warden = findByClass(state, 'warden');
  const sapper = findByClass(state, 'sapper');
  const hexer = findByClass(state, 'hexer');
  const runnerA = findByClass(state, 'runner', 0);
  const runnerB = findByClass(state, 'runner', 1);
  placeUnit(lancer, 5, 5, 20); // standing on ember ground
  placeUnit(archer, 4, 4, 16); // high ground
  placeUnit(warden, 6, 5, 24);
  placeUnit(sapper, 9, 4, 18); // in pine forest
  placeUnit(runnerA, 6, 4, 11); // just stepped into overwatch range
  placeUnit(runnerB, 9, 5, 13);
  state.round = 5;
  state.stats.damageDealt = 57;
  state.stats.damageTaken = 26;
  const events = [];
  events.push(...resolveOverwatchSet(state, warden));
  events.push(...withRolls(state, [0.1], () => triggerOverwatch(state, runnerA)));
  events.push(...withRolls(state, [0.2, 0.9, 0.5, 0.99], () => resolveAttack(state, hexer, archer)));
  events.push(...withRolls(state, [0.99], () => resolveAttack(state, runnerB, sapper)));
  state.phase = 'enemy';
  const floaters = [
    ...eventsToFloaters(events.filter((e) => e.type === 'overwatch' && e.targetId === runnerA.id), 0.15),
    ...eventsToFloaters(events.filter((e) => e.type === 'mark'), 0.35),
    ...eventsToFloaters(events.filter((e) => e.type === 'miss'), 0.5),
  ];
  return {
    state,
    screen: SCREEN_PLAY,
    previewTargetId: null,
    view: {
      selectedId: null,
      abilityMode: 'attack',
      hover: null,
      floaters,
      currentEnemyId: hexer.id,
      intents: computeEnemyIntents(state),
      hint: 'Enemy turn: Overwatch answers the Runner, the Hexer marks your Archer — mind the arrows and the embers.',
      stars: 0,
    },
  };
}

/** Victory: a real scripted playthrough, Map 3 first, searched across seeds for a win. */
function stageVictoryScene(api) {
  for (const mapIndex of [2, 1, 0]) {
    let firstWin = null;
    for (let seed = 1; seed <= 160; seed++) {
      const state = api.createGameState(mapIndex, seed);
      let end = null;
      for (let round = 0; round < 60 && !end; round++) {
        runScriptedPlayerPhase(state);
        end = api.checkGameEnd(state);
        if (end) break;
        runEnemyPhaseInstant(state);
        end = api.checkGameEnd(state);
        if (!end) {
          state.round += 1;
          state.phase = 'player';
        }
      }
      if (end === 'victory') {
        state.phase = 'victory';
        const scene = {
          state,
          screen: SCREEN_VICTORY,
          previewTargetId: null,
          view: {
            selectedId: livingUnits(state.units, 'player')[0]?.id ?? null,
            abilityMode: 'attack',
            hover: null,
            floaters: [],
            hint: '',
            stars: api.computeStars(state),
          },
        };
        if (scene.view.stars >= 2) return scene;
        if (!firstWin) firstWin = scene;
      }
    }
    if (firstWin) return firstWin;
  }
  // Fallback (should not happen): a fresh Map 1 state behind the victory panel.
  const state = api.createGameState(0, 3);
  state.phase = 'victory';
  return {
    state,
    screen: SCREEN_VICTORY,
    previewTargetId: null,
    view: { selectedId: null, abilityMode: 'attack', hover: null, floaters: [], hint: '', stars: 1 },
  };
}

/** Stage the named screenshot scene; unknown names fall back to the cover. */
export function stageShotScene(name, api) {
  if (name === 'causeway') return stageCausewayScene(api);
  if (name === 'enemyphase') return stageEnemyPhaseScene(api);
  if (name === 'victory') return stageVictoryScene(api);
  if (name === 'preview') return stageCoverScene(api);
  return stageCoverScene(api);
}
