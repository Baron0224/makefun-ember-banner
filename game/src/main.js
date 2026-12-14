// Ember Banner — game state machine and turn flow.
// Player phase: each keeper moves and acts once, in any order, with undo before acting.
// Enemy phase: raiders activate one by one in initiative order, animated step by step.
// Pure state helpers are exported for tests; browser wiring runs only in a browser.
import { computeEnemyIntents, enemyActivationOrder, executeEnemyActivation, planEnemyActivation } from './ai.js';
import { isMuted, playBlast, playDeath, playDefeatTone, playHit, playMissWhoosh, playMoveTick, playSupport, playVictoryJingle, toggleMute } from './audio.js';
import { resolveMark, resolveOverwatchSet } from './abilities.js';
import { applyTerrainHazards, buildDamagePreview, pushLog, resolveAttack, resolveBlast, resolveGuard, resolveMend, resolvePin } from './combat.js';
import { SAVE_KEY } from './config.js';
import { createInput } from './input.js';
import { MAPS } from './maps.js';
import { buildPathTo, computeMoveRange, moveUnitAlongPath, undoUnitMove } from './pathfinding.js';
import { createSeededRandom } from './random.js';
import { buttonAtPixel, createRenderer, SCREEN_DEFEAT, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_VICTORY, tileAtPixel } from './render.js';
import { stageShotScene } from './shots.js';
import { createUnitsForMap, isDistanceInRange, livingUnits, manhattanDistance, resetUnitForPhase, unitAt } from './units.js';

/** Fresh game state for a map: units placed, round 1, player to move. */
export function createGameState(mapIndex, seed) {
  const map = MAPS[mapIndex];
  const state = {
    mapIndex,
    map,
    units: createUnitsForMap(map),
    round: 1,
    phase: 'player',
    random: createSeededRandom(seed),
    log: [`${map.name} — ${map.intro}`],
    actionLog: [],
    stats: { damageDealt: 0, damageTaken: 0 },
  };
  for (const unit of livingUnits(state.units, 'player')) resetUnitForPhase(unit);
  return state;
}

/** 'victory' when every raider is down, 'defeat' when every keeper is down, else null. */
export function checkGameEnd(state) {
  if (livingUnits(state.units, 'enemy').length === 0) return 'victory';
  if (livingUnits(state.units, 'player').length === 0) return 'defeat';
  return null;
}

/** Begin a fresh player phase: keepers refreshed, round counted. */
export function startPlayerPhase(state) {
  state.phase = 'player';
  for (const unit of livingUnits(state.units, 'player')) resetUnitForPhase(unit);
}

/** Star rating for a win: keepers standing and speed both count. */
export function computeStars(state) {
  const standing = livingUnits(state.units, 'player').length;
  let stars = 1;
  if (standing >= 3) stars = 2;
  if (standing === 4 && state.round <= 9) stars = 3;
  else if (standing === 4) stars = 2;
  return stars;
}

/** Foes the selected keeper can strike (or pin) from where it stands. */
export function attackableFoes(state, unit) {
  if (!unit || unit.hasActed) return [];
  return livingUnits(state.units, 'enemy').filter((foe) =>
    isDistanceInRange(unit, manhattanDistance(unit.x, unit.y, foe.x, foe.y)));
}

/** Valid targets for the current ability mode (guard/mend allies, blast tiles handled apart). */
export function abilityTargets(state, unit, mode) {
  if (!unit || unit.hasActed) return [];
  if (mode === 'attack' || mode === 'pin' || mode === 'mark') return attackableFoes(state, unit);
  if (mode === 'guard') {
    return livingUnits(state.units, 'player').filter((a) => a.id !== unit.id && manhattanDistance(unit.x, unit.y, a.x, a.y) === 1);
  }
  if (mode === 'mend') {
    return livingUnits(state.units, 'player').filter((a) => manhattanDistance(unit.x, unit.y, a.x, a.y) <= 1 && a.hp < a.maxHp);
  }
  return [];
}

const FLOATER_COLORS = {
  hit: '#ffd94d', crit: '#ff9a3d', miss: '#9fd8ff', death: '#ff5a4e',
  heal: '#63d68a', guard: '#7ac2ff', pin: '#ffd94d', absorbed: '#7ac2ff', blast: '#ff9a3d',
  mark: '#ff7ad9', overwatch: '#7ac2ff', knockback: '#ffd94d', ember: '#ff9a3d',
};

function eventsToFloaters(events) {
  return events.map((event) => ({
    x: event.x, y: event.y, text: event.text, age: 0,
    color: FLOATER_COLORS[event.type] ?? '#ffffff',
    big: event.type === 'crit' || event.type === 'blast' || event.type === 'death',
  }));
}

function playEventSounds(events) {
  for (const event of events) {
    if (event.type === 'hit') playHit(false);
    else if (event.type === 'crit') playHit(true);
    else if (event.type === 'miss') playMissWhoosh();
    else if (event.type === 'death') playDeath();
    else if (event.type === 'blast') playBlast();
    else if (event.type === 'heal' || event.type === 'guard' || event.type === 'pin' || event.type === 'absorbed' || event.type === 'mark' || event.type === 'overwatch') playSupport();
    else if (event.type === 'knockback' || event.type === 'ember') playHit(false);
  }
}

// ================= browser controller (never runs in Node tests) =================

/** Highest map count unlocked (1 = only Map 1); stored as a plain number string. */
function readUnlockedMaps() {
  try {
    const value = Number.parseInt(window.localStorage.getItem(SAVE_KEY) ?? '', 10);
    return Number.isInteger(value) ? Math.min(MAPS.length, Math.max(1, value)) : 1;
  } catch {
    return 1;
  }
}

function saveUnlockedMaps(count) {
  try {
    window.localStorage.setItem(SAVE_KEY, String(count));
  } catch {
    // storage may be off; the unlock then lasts this visit only
  }
}

function startBrowserGame() {
  const params = new URLSearchParams(window.location.search);
  const shotName = params.get('shot');
  const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
  const canvas = document.getElementById('game');
  const status = document.getElementById('status');
  const renderer = createRenderer(canvas);
  renderer.fitCanvas();
  window.addEventListener('resize', () => renderer.fitCanvas());

  const view = {
    screen: SCREEN_TITLE,
    state: createGameState(0, 1),
    selectedId: null,
    moveRange: null,
    hover: null,
    hoverPath: null,
    preview: null,
    previewLocked: false,
    abilityMode: 'attack',
    attackTargets: [],
    intents: new Map(),
    floaters: [],
    currentEnemyId: null,
    hint: '',
    stars: 0,
    muted: false,
    unlockedMaps: readUnlockedMaps(),
    time: 0,
  };
  let enemyQueue = [];
  let enemyTimer = 0;
  let activeEnemyPlan = null;
  let activeEnemyStep = 0;

  function announce(message) {
    status.textContent = message;
  }

  function selectedUnit() {
    return view.state.units.find((u) => u.id === view.selectedId) ?? null;
  }

  function refreshSelectionDerived() {
    const unit = selectedUnit();
    view.moveRange = unit && unit.alive && !unit.hasMoved && view.state.phase === 'player'
      ? computeMoveRange(view.state, unit)
      : null;
    view.attackTargets = unit && view.state.phase === 'player'
      ? abilityTargets(view.state, unit, view.abilityMode)
      : [];
    view.hoverPath = null;
    if (unit && view.moveRange && view.hover) {
      const key = `${view.hover.x},${view.hover.y}`;
      if (view.moveRange.has(key)) view.hoverPath = buildPathTo(view.moveRange, view.hover.x, view.hover.y);
    }
    if (unit) {
      view.hint = unit.hasActed && unit.hasMoved
        ? `${unit.name} is done. Pick another keeper or End Turn.`
        : `${unit.name}: ${unit.hasMoved ? 'moved' : 'click a blue tile to move'} · ${unit.hasActed ? 'acted' : 'click a red-ringed foe to preview an attack'}.`;
    } else {
      view.hint = 'Select a keeper to command them.';
    }
  }

  function refreshIntents() {
    view.intents = view.state.phase === 'player' ? computeEnemyIntents(view.state) : new Map();
  }

  function selectUnit(unit) {
    view.selectedId = unit ? unit.id : null;
    view.preview = null;
    view.previewLocked = false;
    view.abilityMode = 'attack';
    if (unit) playMoveTick();
    refreshSelectionDerived();
  }

  function selectNextUnfinished() {
    const next = livingUnits(view.state.units, 'player').find((u) => !(u.hasMoved && u.hasActed));
    selectUnit(next ?? null);
  }

  function afterPlayerAction(events) {
    view.floaters.push(...eventsToFloaters(events));
    playEventSounds(events);
    view.preview = null;
    view.previewLocked = false;
    view.abilityMode = 'attack';
    const end = checkGameEnd(view.state);
    if (end === 'victory') {
      view.stars = computeStars(view.state);
      view.screen = SCREEN_VICTORY;
      view.unlockedMaps = Math.min(MAPS.length, Math.max(view.unlockedMaps, view.state.mapIndex + 2));
      saveUnlockedMaps(view.unlockedMaps);
      playVictoryJingle();
      announce('Victory. The valley holds.');
      return;
    }
    if (end === 'defeat') {
      view.screen = SCREEN_DEFEAT;
      playDefeatTone();
      announce('Defeat. The lanterns fall.');
      return;
    }
    refreshIntents();
    const unit = selectedUnit();
    if (unit && unit.hasMoved && unit.hasActed) selectNextUnfinished();
    else refreshSelectionDerived();
  }

  function confirmPreviewedAttack() {
    const unit = selectedUnit();
    if (!unit || !view.preview) return;
    const target = view.state.units.find((u) => u.id === view.preview.defenderId);
    if (!target || !target.alive) return;
    const events = view.abilityMode === 'pin'
      ? resolvePin(view.state, unit, target)
      : view.abilityMode === 'mark'
        ? resolveMark(view.state, unit, target)
        : resolveAttack(view.state, unit, target);
    afterPlayerAction(events);
  }

  function startMap(mapIndex) {
    const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 1000000000);
    view.state = createGameState(mapIndex, seed);
    view.screen = SCREEN_PLAY;
    view.floaters = [];
    enemyQueue = [];
    activeEnemyPlan = null;
    refreshIntents();
    selectNextUnfinished();
    announce(`${view.state.map.name}. Your turn.`);
  }

  function beginEnemyPhase() {
    const hazardEvents = applyTerrainHazards(view.state, 'player');
    if (hazardEvents.length > 0) {
      view.floaters.push(...eventsToFloaters(hazardEvents));
      playEventSounds(hazardEvents);
      if (checkGameEnd(view.state) === 'defeat') {
        view.screen = SCREEN_DEFEAT;
        playDefeatTone();
        announce('Defeat. The lanterns fall.');
        return;
      }
    }
    view.state.phase = 'enemy';
    view.selectedId = null;
    view.preview = null;
    view.moveRange = null;
    view.attackTargets = [];
    view.intents = new Map();
    for (const enemy of livingUnits(view.state.units, 'enemy')) resetUnitForPhase(enemy);
    enemyQueue = enemyActivationOrder(view.state).map((e) => e.id);
    enemyTimer = 0.35;
    activeEnemyPlan = null;
    pushLog(view.state, '— Raiders move —');
    announce('Enemy turn.');
  }

  function finishEnemyPhase() {
    const hazardEvents = applyTerrainHazards(view.state, 'enemy');
    if (hazardEvents.length > 0) {
      view.floaters.push(...eventsToFloaters(hazardEvents));
      playEventSounds(hazardEvents);
    }
    const end = checkGameEnd(view.state);
    if (end === 'defeat') {
      view.screen = SCREEN_DEFEAT;
      playDefeatTone();
      announce('Defeat. The lanterns fall.');
      return;
    }
    if (end === 'victory') {
      view.stars = computeStars(view.state);
      view.screen = SCREEN_VICTORY;
      view.unlockedMaps = Math.min(MAPS.length, Math.max(view.unlockedMaps, view.state.mapIndex + 2));
      saveUnlockedMaps(view.unlockedMaps);
      playVictoryJingle();
      return;
    }
    view.state.round += 1;
    startPlayerPhase(view.state);
    refreshIntents();
    selectNextUnfinished();
    announce(`Round ${view.state.round}. Your turn.`);
  }

  function stepEnemyAnimation(dt) {
    if (view.state.phase !== 'enemy') return;
    enemyTimer -= dt;
    if (enemyTimer > 0) return;
    if (!activeEnemyPlan) {
      const nextId = enemyQueue.shift();
      if (nextId === undefined) {
        view.currentEnemyId = null;
        finishEnemyPhase();
        return;
      }
      const enemy = view.state.units.find((u) => u.id === nextId);
      if (!enemy || !enemy.alive) {
        enemyTimer = 0.05;
        return;
      }
      view.currentEnemyId = enemy.id;
      activeEnemyPlan = planEnemyActivation(view.state, enemy);
      activeEnemyStep = 0;
      enemyTimer = 0.25;
      return;
    }
    const enemy = view.state.units.find((u) => u.id === activeEnemyPlan.enemyId);
    if (!enemy || !enemy.alive) {
      activeEnemyPlan = null;
      enemyTimer = 0.1;
      return;
    }
    const path = activeEnemyPlan.path;
    if (activeEnemyStep < path.length - 1) {
      activeEnemyStep += 1;
      enemy.x = path[activeEnemyStep].x;
      enemy.y = path[activeEnemyStep].y;
      playMoveTick();
      enemyTimer = 0.13;
      return;
    }
    const events = executeEnemyActivation(view.state, { ...activeEnemyPlan, path: [path[path.length - 1]] });
    view.floaters.push(...eventsToFloaters(events));
    playEventSounds(events);
    activeEnemyPlan = null;
    enemyTimer = events.length > 0 ? 0.55 : 0.2;
    if (checkGameEnd(view.state)) {
      enemyQueue = [];
      enemyTimer = 0.6;
    }
  }

  function handleButton(button) {
    if (!button || !button.enabled) return;
    const unit = selectedUnit();
    switch (button.id) {
      case 'start-map-1': startMap(0); break;
      case 'start-map-2': startMap(1); break;
      case 'start-map-3': startMap(2); break;
      case 'next-map': startMap(Math.min(MAPS.length - 1, view.state.mapIndex + 1)); break;
      case 'restart-map': startMap(view.state.mapIndex); break;
      case 'quit-title': view.screen = SCREEN_TITLE; break;
      case 'resume': view.screen = SCREEN_PLAY; break;
      case 'open-menu': if (view.screen === SCREEN_PLAY) view.screen = SCREEN_PAUSED; break;
      case 'end-turn': if (view.state.phase === 'player') beginEnemyPhase(); break;
      case 'mode-attack': view.abilityMode = 'attack'; view.preview = null; refreshSelectionDerived(); break;
      case 'mode-pin': view.abilityMode = 'pin'; view.preview = null; refreshSelectionDerived(); break;
      case 'mode-mark': view.abilityMode = 'mark'; view.preview = null; refreshSelectionDerived(); break;
      case 'mode-overwatch':
        if (unit && !unit.hasActed) afterPlayerAction(resolveOverwatchSet(view.state, unit));
        break;
      case 'mode-guard': view.abilityMode = 'guard'; view.preview = null; refreshSelectionDerived(); break;
      case 'mode-mend': view.abilityMode = 'mend'; view.preview = null; refreshSelectionDerived(); break;
      case 'mode-blast': view.abilityMode = 'blast'; view.preview = null; refreshSelectionDerived(); break;
      case 'undo-move':
        if (unit && undoUnitMove(unit)) {
          playMoveTick();
          refreshIntents();
          refreshSelectionDerived();
        }
        break;
      case 'wait':
        if (unit) {
          unit.hasMoved = true;
          unit.hasActed = true;
          afterPlayerAction([]);
        }
        break;
      case 'confirm-attack': confirmPreviewedAttack(); break;
      case 'cancel-preview': view.preview = null; view.previewLocked = false; break;
      default: break;
    }
  }

  function handleTileClick(tile) {
    const state = view.state;
    if (view.screen !== SCREEN_PLAY || state.phase !== 'player' || !tile) return;
    const unit = selectedUnit();
    const clicked = unitAt(state.units, tile.x, tile.y);
    // Blast targeting: any tile in range 1-2 of the Sapper.
    if (unit && view.abilityMode === 'blast' && !unit.hasActed) {
      const distance = manhattanDistance(unit.x, unit.y, tile.x, tile.y);
      if (distance >= 1 && distance <= 2) {
        afterPlayerAction(resolveBlast(state, unit, tile.x, tile.y));
        return;
      }
    }
    // Guard / Mend targeting on allies.
    if (unit && (view.abilityMode === 'guard' || view.abilityMode === 'mend') && clicked?.side === 'player') {
      const valid = abilityTargets(state, unit, view.abilityMode).some((a) => a.id === clicked.id);
      if (valid) {
        afterPlayerAction(view.abilityMode === 'guard' ? resolveGuard(state, unit, clicked) : resolveMend(state, unit, clicked));
        return;
      }
    }
    // Attack / Pin targeting: first click previews, second click confirms.
    if (unit && clicked?.side === 'enemy' && (view.abilityMode === 'attack' || view.abilityMode === 'pin' || view.abilityMode === 'mark')) {
      const valid = attackableFoes(state, unit).some((f) => f.id === clicked.id);
      if (valid) {
        if (view.previewLocked && view.preview?.defenderId === clicked.id) {
          confirmPreviewedAttack();
        } else {
          view.preview = buildDamagePreview(state, unit, clicked);
          view.previewLocked = true;
          playMoveTick();
        }
        return;
      }
    }
    // Select a keeper.
    if (clicked?.side === 'player') {
      selectUnit(clicked);
      return;
    }
    // Move the selected keeper.
    if (unit && view.moveRange) {
      const key = `${tile.x},${tile.y}`;
      if (view.moveRange.has(key) && view.moveRange.get(key).cost > 0) {
        const path = buildPathTo(view.moveRange, tile.x, tile.y);
        moveUnitAlongPath(state, unit, path);
        playMoveTick();
        view.preview = null;
        view.previewLocked = false;
        refreshIntents();
        refreshSelectionDerived();
        return;
      }
    }
    view.preview = null;
    view.previewLocked = false;
  }

  function handlePointerMove(px, py) {
    view.hover = tileAtPixel(px, py);
    const unit = selectedUnit();
    if (view.screen === SCREEN_PLAY && view.state.phase === 'player' && unit) {
      refreshSelectionDerived();
      if (!view.previewLocked && (view.abilityMode === 'attack' || view.abilityMode === 'pin' || view.abilityMode === 'mark') && view.hover) {
        const hovered = unitAt(view.state.units, view.hover.x, view.hover.y);
        if (hovered?.side === 'enemy' && attackableFoes(view.state, unit).some((f) => f.id === hovered.id)) {
          view.preview = buildDamagePreview(view.state, unit, hovered);
        } else if (!view.previewLocked) {
          view.preview = null;
        }
      }
    }
  }

  function handlePointerDown(px, py) {
    const button = buttonAtPixel(renderer.buttons, px, py);
    if (button) {
      handleButton(button);
      return;
    }
    handleTileClick(tileAtPixel(px, py));
  }

  function handleKey(key) {
    if (key === 'm' || key === 'M') {
      view.muted = toggleMute();
      return;
    }
    if (view.screen === SCREEN_TITLE) {
      if (key === ' ' || key === 'Enter') startMap(0);
      return;
    }
    if (view.screen === SCREEN_PAUSED) {
      if (key === 'Escape') view.screen = SCREEN_PLAY;
      return;
    }
    if (view.screen !== SCREEN_PLAY) return;
    if (key === 'Escape') {
      if (view.preview) {
        view.preview = null;
        view.previewLocked = false;
      } else if (view.abilityMode !== 'attack') {
        view.abilityMode = 'attack';
        refreshSelectionDerived();
      } else {
        view.screen = SCREEN_PAUSED;
      }
      return;
    }
    if (view.state.phase !== 'player') return;
    if (key === ' ') {
      beginEnemyPhase();
    } else if (key === 'Tab') {
      const players = livingUnits(view.state.units, 'player');
      const unfinished = players.filter((u) => !(u.hasMoved && u.hasActed));
      const pool = unfinished.length > 0 ? unfinished : players;
      const index = pool.findIndex((u) => u.id === view.selectedId);
      selectUnit(pool[(index + 1) % pool.length]);
    } else if (key === 'Enter') {
      confirmPreviewedAttack();
    } else if (['1', '2', '3', '4'].includes(key)) {
      const players = view.state.units.filter((u) => u.side === 'player');
      const unit = players[Number(key) - 1];
      if (unit?.alive) selectUnit(unit);
    }
  }

  createInput(canvas, { onPointerMove: handlePointerMove, onPointerDown: handlePointerDown, onKey: handleKey });

  if (shotName) {
    const scene = stageShotScene(shotName, { createGameState, checkGameEnd, computeStars });
    Object.assign(view, scene.view);
    view.state = scene.state;
    view.screen = scene.screen;
    refreshSelectionDerived();
    if (scene.previewTargetId) {
      const unit = selectedUnit();
      const target = view.state.units.find((u) => u.id === scene.previewTargetId);
      if (unit && target) {
        view.preview = buildDamagePreview(view.state, unit, target);
        view.previewLocked = true;
      }
    }
    if (scene.view.hint) view.hint = scene.view.hint;
    view.attackTargets = abilityTargets(view.state, selectedUnit(), view.abilityMode);
    view.intents = scene.view.intents ?? (view.state.phase === 'player' ? computeEnemyIntents(view.state) : new Map());
    // Paint once synchronously so the frame exists even before the first animation tick,
    // then twice more across frames before signalling readiness.
    renderer.draw(view);
    let painted = 1;
    const paint = () => {
      renderer.draw(view);
      painted += 1;
      if (painted < 3) requestAnimationFrame(paint);
      else window.__shotReady = true;
    };
    requestAnimationFrame(paint);
    return;
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    view.time += dt;
    for (const floater of view.floaters) floater.age += dt;
    view.floaters = view.floaters.filter((f) => f.age < 1.6);
    if (view.screen === SCREEN_PLAY) stepEnemyAnimation(dt);
    renderer.draw(view);
  }
  announce('Ember Banner. Choose a map to begin.');
  requestAnimationFrame(frame);
}

if (typeof document !== 'undefined') {
  startBrowserGame();
}
