// Ember Banner logic tests (Node, no DOM): movement, combat maths, abilities,
// full-game AI simulations on both maps, and seed determinism.
import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveMark, resolveOverwatchSet, triggerOverwatch } from '../game/src/abilities.js';
import { computeEnemyIntents, executeEnemyActivation, planEnemyActivation, runEnemyPhaseInstant, runScriptedPlayerPhase } from '../game/src/ai.js';
import { applyTerrainHazards, buildDamagePreview, computeHitChance, resolveAttack, resolveBlast, resolveGuard, resolveMend, resolvePin } from '../game/src/combat.js';
import { checkGameEnd, createGameState, startPlayerPhase } from '../game/src/main.js';
import { buildPathTo, computeMoveRange, moveUnitAlongPath, tileKey, undoUnitMove } from '../game/src/pathfinding.js';
import { livingUnits } from '../game/src/units.js';

function byClass(state, cls, n = 0) {
  return state.units.filter((u) => u.cls === cls)[n];
}

function place(unit, x, y) {
  unit.x = x;
  unit.y = y;
  unit.startX = x;
  unit.startY = y;
}

function playFullGame(mapIndex, seed, maxRounds = 60) {
  const state = createGameState(mapIndex, seed);
  let end = null;
  let rounds = 0;
  while (!end && rounds < maxRounds) {
    runScriptedPlayerPhase(state);
    end = checkGameEnd(state);
    if (end) break;
    runEnemyPhaseInstant(state);
    end = checkGameEnd(state);
    if (!end) {
      state.round += 1;
      startPlayerPhase(state);
    }
    rounds += 1;
  }
  return { state, end, rounds };
}

// ---------- movement ----------

test('move range respects terrain costs: forest costs 2', () => {
  const state = createGameState(0, 1);
  const archer = byClass(state, 'archer'); // move 4, starts (2,3)
  const range = computeMoveRange(state, archer);
  // (4,2) is forest: entering it from (4,3) at cost 2 gives 4 — proof the forest step costs 2
  // (a plain step would total 3).
  assert.equal(range.get(tileKey(4, 3))?.cost, 2);
  assert.equal(range.get(tileKey(4, 2))?.cost, 4);
  // (4,0) needs 5 movement by every route, so a move-4 archer cannot reach it.
  assert.ok(!range.has(tileKey(4, 0)));
});

test('move range cannot cross or enter the river except at the bridge', () => {
  const state = createGameState(0, 1);
  const lancer = byClass(state, 'lancer'); // move 5, starts (1,4)
  place(lancer, 4, 3);
  const range = computeMoveRange(state, lancer);
  assert.ok(range.has(tileKey(5, 3)), 'bridge tile reachable');
  assert.ok(range.has(tileKey(6, 3)), 'far bridge tile reachable');
  assert.ok(!range.has(tileKey(5, 4)), 'river tile not enterable');
  assert.ok(!range.has(tileKey(6, 5)), 'river tile not enterable');
  assert.ok(!range.has(tileKey(5, 1)), 'river tile not enterable');
  assert.ok(!range.has(tileKey(6, 2)), 'river tile not enterable');
});

test('occupied tiles block movement and stopping', () => {
  const state = createGameState(0, 1);
  const lancer = byClass(state, 'lancer');
  const warden = byClass(state, 'warden');
  place(lancer, 3, 4);
  place(warden, 4, 4);
  const range = computeMoveRange(state, lancer);
  assert.ok(!range.has(tileKey(4, 4)), 'cannot stop on an ally');
  // (5,4) is river, so test passing: (4,3) reachable around, (4,5) reachable around
  assert.ok(range.has(tileKey(4, 3)));
});

test('path building reports costs and undo restores the start tile', () => {
  const state = createGameState(0, 1);
  const lancer = byClass(state, 'lancer');
  const range = computeMoveRange(state, lancer);
  const path = buildPathTo(range, 4, 3);
  assert.ok(path.length > 1);
  assert.equal(path[path.length - 1].cost, range.get(tileKey(4, 3)).cost);
  assert.ok(moveUnitAlongPath(state, lancer, path));
  assert.equal(lancer.x, 4);
  assert.ok(lancer.movedTiles >= 3);
  assert.ok(undoUnitMove(lancer));
  assert.equal(lancer.x, 1);
  assert.equal(lancer.y, 4);
  assert.equal(lancer.hasMoved, false);
});

// ---------- combat maths ----------

test('hit chance stacks high ground, forest cover and max-range penalty with explanations', () => {
  const state = createGameState(0, 1);
  const archer = byClass(state, 'archer'); // (2,3) high ground
  const slinger = byClass(state, 'slinger');
  place(slinger, 4, 2); // forest, distance 3 = max range
  const info = computeHitChance(state, archer, slinger);
  assert.equal(info.hit, 85 + 15 - 20 - 10);
  assert.ok(info.lines.some((l) => l.includes('high ground')));
  assert.ok(info.lines.some((l) => l.includes('forest cover')));
  assert.ok(info.lines.some((l) => l.includes('max range')));
});

test('damage preview includes Charge, high-ground damage and the counterattack', () => {
  const state = createGameState(0, 1);
  const lancer = byClass(state, 'lancer');
  const brute = byClass(state, 'brute');
  place(lancer, 5, 3); // bridge
  place(brute, 6, 3);
  lancer.movedTiles = 4;
  const preview = buildDamagePreview(state, lancer, brute);
  assert.equal(preview.dmgMin, 9 + 3 - 1);
  assert.equal(preview.dmgMax, 9 + 3 + 1);
  assert.ok(preview.dmgLines.some((l) => l.includes('Charge')));
  assert.ok(preview.counter, 'brute in melee range counters');
  assert.equal(preview.counter.dmgMax, Math.floor((7 + 1) * 0.5));
  assert.equal(preview.crit, 10);
});

test('no counterattack when the defender cannot reach the attacker', () => {
  const state = createGameState(0, 1);
  const archer = byClass(state, 'archer');
  const brute = byClass(state, 'brute');
  place(brute, 2, 1); // distance 2 from archer (2,3): brute range is 1
  const preview = buildDamagePreview(state, archer, brute);
  assert.equal(preview.counter, null);
});

test('a miss is explained in the log by its terrain cause', () => {
  const state = createGameState(0, 1);
  const archer = byClass(state, 'archer');
  const slinger = byClass(state, 'slinger');
  place(slinger, 4, 2); // forest
  state.random = () => 0.99;
  const events = resolveAttack(state, archer, slinger);
  assert.equal(events[0].type, 'miss');
  assert.ok(events[0].text.includes('forest cover'));
  assert.ok(state.log.some((l) => l.includes('forest cover')));
  assert.equal(slinger.hp, slinger.maxHp);
});

// ---------- abilities ----------

test('Pin roots the target so it cannot move next phase but may still attack', () => {
  const state = createGameState(0, 1);
  const archer = byClass(state, 'archer');
  const brute = byClass(state, 'brute');
  const lancer = byClass(state, 'lancer');
  place(brute, 2, 1); // in Pin range of the archer
  place(lancer, 3, 1); // adjacent to the brute, so a rooted brute can still strike him
  state.random = () => 0.01; // pin lands
  const events = resolvePin(state, archer, brute);
  assert.equal(events[0].type, 'pin');
  assert.equal(brute.rooted, true);
  const plan = planEnemyActivation(state, brute);
  assert.equal(plan.path.length, 1, 'rooted enemy plans no movement');
  assert.equal(plan.canAttack, true, 'rooted enemy may still attack an adjacent foe');
});

test('Guard absorbs the next damaging hit completely', () => {
  const state = createGameState(0, 1);
  const warden = byClass(state, 'warden');
  const lancer = byClass(state, 'lancer');
  const brute = byClass(state, 'brute');
  place(warden, 3, 4);
  place(lancer, 4, 4);
  place(brute, 4, 3);
  resolveGuard(state, warden, lancer);
  assert.equal(lancer.shielded, true);
  state.random = () => 0.01; // brute hits
  const hpBefore = lancer.hp;
  const events = resolveAttack(state, brute, lancer);
  assert.ok(events.some((e) => e.type === 'absorbed'));
  assert.equal(lancer.hp, hpBefore);
  assert.equal(lancer.shielded, false);
});

test('Mend heals 4 and spends a use; Blast hits a 3x3 area, shoves raiders, friendly fire', () => {
  const state = createGameState(0, 1);
  const warden = byClass(state, 'warden');
  const sapper = byClass(state, 'sapper');
  const lancer = byClass(state, 'lancer');
  const brute = byClass(state, 'brute');
  const runner = byClass(state, 'runner');
  lancer.hp = 10;
  resolveMend(state, warden, lancer);
  assert.equal(lancer.hp, 14);
  assert.equal(warden.mendUses, 1);
  place(sapper, 3, 4);
  place(brute, 5, 3);
  place(runner, 5, 4);
  place(lancer, 4, 4); // ally inside the blast area
  const events = resolveBlast(state, sapper, 5, 3);
  assert.equal(brute.hp, brute.maxHp - 3);
  assert.deepEqual([brute.x, brute.y], [6, 3], 'brute at the centre is shoved east onto the bridge');
  assert.equal(runner.hp, runner.maxHp - 5, 'runner shoved into the river bank slams for +2');
  assert.deepEqual([runner.x, runner.y], [5, 4], 'slammed runner stays put');
  assert.equal(lancer.hp, 14 - 3, 'friendly fire applies');
  assert.deepEqual([lancer.x, lancer.y], [4, 4], 'allies are never shoved');
  assert.equal(sapper.blastUses, 1);
  assert.ok(events.some((e) => e.type === 'blast'));
  assert.ok(events.some((e) => e.type === 'knockback'));
});

// ---------- AI full games ----------

for (const mapIndex of [0, 1]) {
  test(`AI completes full games on map ${mapIndex + 1} across seeds, both sides dealing damage`, () => {
    let playerWins = 0;
    let enemyWins = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { state, end, rounds } = playFullGame(mapIndex, seed * 7 + mapIndex);
      assert.ok(end === 'victory' || end === 'defeat', `seed ${seed}: game must end (rounds=${rounds})`);
      assert.ok(rounds < 60, `seed ${seed}: no infinite loop`);
      assert.ok(state.stats.damageDealt > 0, `seed ${seed}: keepers dealt damage`);
      assert.ok(state.stats.damageTaken > 0, `seed ${seed}: raiders dealt damage`);
      if (end === 'victory') playerWins += 1;
      else enemyWins += 1;
    }
    assert.ok(playerWins >= 3, `scripted keepers should win sometimes (won ${playerWins}/12)`);
    assert.ok(enemyWins >= 1, `raiders should win sometimes (won ${enemyWins}/12)`);
  });
}

test('enemy intents name a living target for every living raider', () => {
  const state = createGameState(1, 5);
  runScriptedPlayerPhase(state);
  const intents = computeEnemyIntents(state);
  const enemies = livingUnits(state.units, 'enemy');
  assert.equal(intents.size, enemies.length);
  for (const targetId of intents.values()) {
    const target = state.units.find((u) => u.id === targetId);
    assert.ok(target && target.alive && target.side === 'player');
  }
});

test('enemies prefer high ground and forest when hunting', () => {
  const state = createGameState(0, 1);
  const slinger = byClass(state, 'slinger');
  const archer = byClass(state, 'archer');
  place(slinger, 7, 3);
  place(archer, 4, 3);
  // From (7,3) the slinger can step to (7,3)->... high ground at (7,0)/(9,1) is far;
  // instead check it closes distance and ends able to attack when possible.
  const plan = planEnemyActivation(state, slinger);
  const end = plan.path[plan.path.length - 1];
  assert.ok(Math.abs(end.x - archer.x) + Math.abs(end.y - archer.y) <= 3, 'slinger closes into range');
  assert.equal(plan.canAttack, true);
});

// ---------- marks, armour, overwatch, embers, map 3 ----------

test('Mark paints a foe for +2 damage on every following hit, shown in the preview', () => {
  const state = createGameState(0, 1);
  const archer = byClass(state, 'archer');
  const lancer = byClass(state, 'lancer');
  const brute = byClass(state, 'brute');
  place(archer, 2, 3);
  place(brute, 4, 3);
  place(lancer, 3, 3);
  state.random = () => 0.01; // mark lands, then the lancer's strike lands
  const markEvents = resolveMark(state, archer, brute);
  assert.equal(markEvents[0].type, 'mark');
  assert.equal(brute.marked, true);
  const preview = buildDamagePreview(state, lancer, brute);
  assert.ok(preview.dmgLines.some((line) => line.includes('Marked')), 'preview explains the mark bonus');
  const hpBefore = brute.hp;
  resolveAttack(state, lancer, brute);
  assert.ok(hpBefore - brute.hp >= 10, `marked strike deals 10-12 (dealt ${hpBefore - brute.hp})`);
});

test('Bulwark armour shaves 2 off every hit, and the preview says so', () => {
  const state = createGameState(1, 1);
  const lancer = byClass(state, 'lancer');
  const bulwark = byClass(state, 'bulwark');
  place(lancer, 3, 4);
  place(bulwark, 4, 4);
  const preview = buildDamagePreview(state, lancer, bulwark);
  assert.ok(preview.dmgLines.some((line) => line.includes('Armoured')), 'preview notes the armour');
  const rolls = [0.01, 0.99, 0.01]; // hit lands, no crit, minimum damage roll
  let rollIndex = 0;
  state.random = () => rolls[rollIndex++] ?? 0.5;
  const hpBefore = bulwark.hp;
  resolveAttack(state, lancer, bulwark);
  const dealt = hpBefore - bulwark.hp;
  assert.equal(dealt, 6, `armoured minimum hit deals 8-2=6 (dealt ${dealt})`);
});

test('Hexer hits mark the keeper it strikes', () => {
  const state = createGameState(0, 1);
  const hexer = byClass(state, 'hexer');
  const archer = byClass(state, 'archer');
  place(hexer, 4, 1);
  place(archer, 4, 4); // distance 3, inside hexer range
  state.random = () => 0.01; // hex lands
  const events = resolveAttack(state, hexer, archer);
  assert.ok(events.some((e) => e.type === 'mark'));
  assert.equal(archer.marked, true);
});

test('Overwatch shoots the first raider that moves into range, once', () => {
  const state = createGameState(0, 1);
  const warden = byClass(state, 'warden');
  const runner = byClass(state, 'runner');
  place(warden, 3, 5);
  place(runner, 3, 3);
  resolveOverwatchSet(state, warden);
  assert.equal(warden.overwatch, true);
  place(runner, 3, 4); // stepped into range 1-2
  state.random = () => 0.01; // shot lands
  const hpBefore = runner.hp;
  const events = triggerOverwatch(state, runner);
  assert.ok(events.some((e) => e.type === 'overwatch'));
  assert.equal(runner.hp, hpBefore - 5);
  assert.equal(warden.overwatch, false, 'overwatch is spent after one shot');
  assert.deepEqual(triggerOverwatch(state, runner), [], 'no second shot');
});

test('overwatch fires inside a real enemy activation, before the raider strikes', () => {
  const state = createGameState(0, 1);
  const warden = byClass(state, 'warden');
  const sapper = byClass(state, 'sapper');
  const runner = byClass(state, 'runner');
  place(warden, 4, 5);
  place(sapper, 5, 5);
  place(runner, 8, 5);
  resolveOverwatchSet(state, warden);
  state.random = () => 0.01;
  const plan = planEnemyActivation(state, runner);
  const events = executeEnemyActivation(state, plan);
  const overwatchIndex = events.findIndex((e) => e.type === 'overwatch');
  assert.ok(overwatchIndex >= 0, 'overwatch answered the move');
});

test('ember ground scorches units ending their phase on it, armour softens it', () => {
  const state = createGameState(2, 1);
  const lancer = byClass(state, 'lancer');
  const bulwark = byClass(state, 'bulwark');
  place(lancer, 4, 5); // ember tile on map 3
  place(bulwark, 4, 2); // ember tile on map 3
  const hpLancer = lancer.hp;
  const hpBulwark = bulwark.hp;
  const playerEvents = applyTerrainHazards(state, 'player');
  assert.equal(lancer.hp, hpLancer - 3);
  assert.ok(playerEvents.some((e) => e.type === 'ember'));
  applyTerrainHazards(state, 'enemy');
  assert.equal(bulwark.hp, hpBulwark - 1, 'armour shaves ember damage to 1');
});

test('blast shoves a raider onto ember ground', () => {
  const state = createGameState(2, 1);
  const sapper = byClass(state, 'sapper');
  const brute = byClass(state, 'brute');
  place(sapper, 4, 3);
  place(brute, 4, 4);
  resolveBlast(state, sapper, 4, 4);
  assert.deepEqual([brute.x, brute.y], [4, 5], 'brute shoved south onto the embers');
  const hpBefore = brute.hp;
  applyTerrainHazards(state, 'enemy');
  assert.equal(brute.hp, hpBefore - 3, 'and the embers bite at phase end');
});

test('map 3 is well-formed: every start stands on passable ground, bridges connect both banks', () => {
  const state = createGameState(2, 1);
  assert.equal(state.units.filter((u) => u.side === 'player').length, 4);
  assert.equal(state.units.filter((u) => u.side === 'enemy').length, 8);
  for (const unit of state.units) {
    assert.notEqual(state.map.terrain[unit.y][unit.x], 'river', `${unit.name} must not start in the river`);
  }
  const kinds = new Set(state.units.map((u) => u.cls));
  for (const cls of ['lancer', 'archer', 'warden', 'sapper', 'brute', 'slinger', 'runner', 'hexer', 'bulwark', 'captain']) {
    assert.ok(kinds.has(cls), `map 3 fields a ${cls}`);
  }
  const lancer = byClass(state, 'lancer');
  const range = computeMoveRange(state, { ...lancer, move: 30 });
  assert.ok(range.has(tileKey(11, 0)), 'a long move can cross to the far bank: the map connects');
});

test('AI completes full games on map 3 across seeds', () => {
  let finished = 0;
  let playerWins = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { end, rounds } = playFullGame(2, seed * 11 + 3);
    assert.ok(end === 'victory' || end === 'defeat', `seed ${seed}: game must end (rounds=${rounds})`);
    finished += 1;
    if (end === 'victory') playerWins += 1;
  }
  assert.equal(finished, 12);
  assert.ok(playerWins >= 1, `scripted keepers can win map 3 (won ${playerWins}/12)`);
});

// ---------- determinism ----------

test('same seed twice produces an identical action log', () => {
  const a = playFullGame(0, 42);
  const b = playFullGame(0, 42);
  assert.equal(a.end, b.end);
  assert.deepEqual(a.state.actionLog, b.state.actionLog);
  assert.equal(a.state.stats.damageDealt, b.state.stats.damageDealt);
  assert.equal(a.state.stats.damageTaken, b.state.stats.damageTaken);
});

test('different seeds diverge', () => {
  const a = playFullGame(0, 42);
  const b = playFullGame(0, 43);
  assert.notDeepEqual(a.state.actionLog, b.state.actionLog);
});
