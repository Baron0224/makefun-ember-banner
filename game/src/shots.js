// Screenshot scenes behind ?shot=cover|preview|victory. Each scene drives the real game
// logic into a genuine mid-battle state — real moves, real resolved attacks, real previews —
// so the frame is exactly what a player would see, and the same seed gives the same frame.
import { runEnemyPhaseInstant, runScriptedPlayerPhase } from './ai.js';
import { resolveAttack, resolveGuard } from './combat.js';
import { SCREEN_PLAY, SCREEN_VICTORY } from './render.js';
import { livingUnits } from './units.js';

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

/** Cover: Map 1 mid-battle — Archer selected on high ground, move range + damage preview up. */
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
  // A battle already joined at the ford: keepers advanced, raiders pressing the bridge.
  placeUnit(lancer, 4, 3, 21);
  placeUnit(archer, 2, 3, 18); // on high ground, forest slinger at max range
  placeUnit(warden, 3, 5, 20);
  placeUnit(sapper, 2, 5, 17);
  placeUnit(bruteA, 5, 3, 19); // on the bridge
  placeUnit(bruteB, 9, 5, 26);
  placeUnit(slingerA, 4, 2, 13); // in pine forest
  placeUnit(runnerA, 4, 5, 9);
  state.round = 3;
  state.stats.damageDealt = 24;
  state.stats.damageTaken = 13;
  // Two real exchanges so the log and floaters are earned, not written.
  const events = [];
  events.push(...resolveAttack(state, bruteA, lancer));
  events.push(...resolveAttack(state, runnerA, warden));
  events.push(...resolveGuard(state, warden, lancer));
  warden.hasActed = false; // the guard was last round's work; keepers are fresh now
  lancer.hasActed = false;
  const floaters = events
    .filter((e) => e.type === 'hit' && e.targetId === warden.id)
    .map((e) => ({ x: e.x, y: e.y, text: e.text, age: 0.2, color: '#ffd94d', big: false }));
  return {
    state,
    screen: SCREEN_PLAY,
    previewTargetId: slingerA.id,
    view: {
      selectedId: archer.id,
      abilityMode: 'attack',
      hover: { x: slingerA.x, y: slingerA.y },
      floaters,
      hint: 'Archer on high ground: forest cover and max range cut her shot to 70%.',
      stars: 0,
    },
  };
}

/** Preview: Lancer's Charge readied on the bridge, intent markers up, a miss explained in the log. */
function stagePreviewScene(api) {
  const state = api.createGameState(0, 11);
  const lancer = findByClass(state, 'lancer');
  const archer = findByClass(state, 'archer');
  const warden = findByClass(state, 'warden');
  const sapper = findByClass(state, 'sapper');
  const bruteA = findByClass(state, 'brute', 0);
  const slingerA = findByClass(state, 'slinger', 0);
  const runnerA = findByClass(state, 'runner', 0);
  placeUnit(lancer, 5, 3, 22); // on the bridge, charged 4 tiles to get here
  placeUnit(archer, 2, 3, 18);
  placeUnit(warden, 4, 4, 24);
  placeUnit(sapper, 3, 6, 20);
  placeUnit(bruteA, 6, 3, 20); // far end of the bridge
  placeUnit(slingerA, 4, 2, 16); // in the pines
  placeUnit(runnerA, 7, 4, 14);
  lancer.movedTiles = 4;
  lancer.hasMoved = true;
  state.round = 4;
  state.stats.damageDealt = 31;
  state.stats.damageTaken = 9;
  // A real missed shot through the pines, so the log explains the miss in the game's own words.
  const realRandom = state.random;
  state.random = () => 0.99;
  const missEvents = resolveAttack(state, archer, slingerA);
  state.random = realRandom;
  archer.hasActed = false;
  const guardEvents = resolveGuard(state, warden, lancer);
  warden.hasActed = false;
  const floaters = [
    ...missEvents.map((e) => ({ x: e.x, y: e.y, text: e.text, age: 0.12, color: '#9fd8ff', big: false })),
    ...guardEvents.map((e) => ({ x: e.x, y: e.y, text: e.text, age: 0.62, color: '#7ac2ff', big: false })),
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
      hint: 'Charge ready: Lancer moved 4 tiles, so this strike deals +3 damage.',
      stars: 0,
    },
  };
}

/** Victory: a real scripted playthrough of Map 2, searched across seeds until the keepers win. */
function stageVictoryScene(api) {
  let firstWin = null;
  for (let seed = 1; seed <= 80; seed++) {
    const state = api.createGameState(1, seed);
    let end = null;
    for (let round = 0; round < 50 && !end; round++) {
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
  // Fallback (should not happen): Map 1 victory search.
  const state = api.createGameState(0, 3);
  for (let round = 0; round < 50; round++) {
    runScriptedPlayerPhase(state);
    if (api.checkGameEnd(state)) break;
    runEnemyPhaseInstant(state);
    if (api.checkGameEnd(state)) break;
    state.round += 1;
    state.phase = 'player';
  }
  state.phase = 'victory';
  return {
    state,
    screen: SCREEN_VICTORY,
    previewTargetId: null,
    view: { selectedId: null, abilityMode: 'attack', hover: null, floaters: [], hint: '', stars: api.computeStars(state) },
  };
}

/** Stage the named screenshot scene; unknown names fall back to the cover. */
export function stageShotScene(name, api) {
  if (name === 'preview') return stagePreviewScene(api);
  if (name === 'victory') return stageVictoryScene(api);
  return stageCoverScene(api);
}
