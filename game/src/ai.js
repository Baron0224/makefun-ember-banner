// Enemy brains and the scripted lantern-keeper player used by tests and screenshot scenes.
// Both sides pathfind with a true distance field (so raiders route over bridges instead of
// pressing against a river bank), finish off the weakest reachable foe, step onto high
// ground or into forest when it is free, and raiders telegraph their next target as intent.
import { BOARD, TERRAIN } from './config.js';
import { resolveMark, resolveOverwatchSet, triggerOverwatch } from './abilities.js';
import { applyTerrainHazards, buildDamagePreview, resolveAttack, resolveBlast, resolveGuard, resolveMend, resolvePin } from './combat.js';
import { terrainAt } from './maps.js';
import { buildPathTo, computeMoveRange, moveUnitAlongPath, tileKey } from './pathfinding.js';
import { isDistanceInRange, livingUnits, manhattanDistance, resetUnitForPhase, unitAt } from './units.js';

/** Enemies act in initiative order (fastest first); ties keep squad order. */
export function enemyActivationOrder(state) {
  return livingUnits(state.units, 'enemy').sort((a, b) => b.initiative - a.initiative || a.id - b.id);
}

/**
 * True walking distance from every tile to (tx,ty), honouring terrain costs and blockers.
 * This is what lets a raider find the bridge instead of hugging the river bank.
 */
export function computeDistanceField(state, tx, ty, mover) {
  const field = new Map();
  field.set(tileKey(tx, ty), 0);
  const frontier = [{ x: tx, y: ty, cost: 0 }];
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const current = frontier.shift();
    if (current.cost > field.get(tileKey(current.x, current.y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      if (nx < 0 || ny < 0 || nx >= BOARD.cols || ny >= BOARD.rows) continue;
      const terrain = terrainAt(state.map, nx, ny);
      const step = TERRAIN[terrain].moveCost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(state.units, nx, ny);
      if (occupant && mover && occupant.id !== mover.id && !(nx === tx && ny === ty)) continue;
      const total = current.cost + step;
      const key = tileKey(nx, ny);
      if (!field.has(key) || total < field.get(key)) {
        field.set(key, total);
        frontier.push({ x: nx, y: ny, cost: total });
      }
    }
  }
  return field;
}

/** Terrain desirability of standing on a tile: high ground and forest tempt, embers repel. */
function terrainBonus(state, x, y) {
  const terrain = terrainAt(state.map, x, y);
  if (terrain === 'high') return 6;
  if (terrain === 'forest') return 6;
  if (terrain === 'ember') return -9;
  return 0;
}

/** The best tile `unit` can reach this turn for hunting `target`, with its path. */
function bestHuntingTile(state, unit, target, cautious = false) {
  const range = computeMoveRange(state, unit);
  const field = computeDistanceField(state, target.x, target.y, unit);
  const foes = cautious ? livingUnits(state.units, 'enemy') : [];
  let best = null;
  for (const node of range.values()) {
    const walkDistance = field.get(tileKey(node.x, node.y)) ?? 999;
    const strikeDistance = manhattanDistance(node.x, node.y, target.x, target.y);
    let score = -walkDistance * 5 - node.cost * 0.1 + terrainBonus(state, node.x, node.y);
    if (isDistanceInRange(unit, strikeDistance)) score += 40;
    if (unit.cls === 'slinger' && strikeDistance === 1) score -= 25;
    if (unit.cls === 'hexer' && strikeDistance === 1) score -= 25;
    if (unit.cls === 'archer' && strikeDistance === 1) score -= 25;
    if (cautious) {
      // Hold the chokepoint: a staging tile several raiders can strike is no staging tile.
      let threats = 0;
      for (const foe of foes) {
        if (manhattanDistance(node.x, node.y, foe.x, foe.y) <= foe.move + foe.rangeMax) threats += 1;
      }
      score -= Math.max(0, threats - 1) * 16;
    }
    if (!best || score > best.score) best = { node, score, path: buildPathTo(range, node.x, node.y) };
  }
  return best;
}

/** Expected damage of `unit` attacking `target` from its current tile (for target choice). */
function expectedDamage(state, unit, target) {
  const preview = buildDamagePreview(state, unit, target);
  return (preview.hit / 100) * ((preview.dmgMin + preview.dmgMax) / 2);
}

/**
 * Plan one enemy's whole activation: which lantern-keeper it hunts, where it steps,
 * and whether it gets to attack. Pure planning — execution is separate so the same
 * plan can drive both the animated enemy phase and the instant test simulation.
 */
export function planEnemyActivation(state, enemy) {
  const foes = livingUnits(state.units, 'player');
  if (foes.length === 0) return null;
  let bestPlan = null;
  for (const foe of foes) {
    const hunt = enemy.rooted
      ? { node: { x: enemy.x, y: enemy.y, cost: 0 }, path: [{ x: enemy.x, y: enemy.y, cost: 0 }], score: 0 }
      : bestHuntingTile(state, enemy, foe);
    const distance = manhattanDistance(hunt.node.x, hunt.node.y, foe.x, foe.y);
    const canAttack = isDistanceInRange(enemy, distance);
    let score = hunt.score;
    if (canAttack) {
      const expected = expectedDamage(state, enemy, foe);
      score += expected * 2;
      if (foe.hp <= expected + 2) score += 60; // finish the weakest reachable foe
      score += (foe.maxHp - foe.hp) * 0.8; // prefer wounded targets
    }
    if (!bestPlan || score > bestPlan.score) {
      bestPlan = { enemyId: enemy.id, targetId: foe.id, path: hunt.path, canAttack, score };
    }
  }
  return bestPlan;
}

/** Execute a planned enemy activation; overwatch fire answers its move before it strikes. */
export function executeEnemyActivation(state, plan) {
  const enemy = state.units.find((u) => u.id === plan.enemyId);
  const target = state.units.find((u) => u.id === plan.targetId);
  if (!enemy || !enemy.alive || !target || !target.alive) return [];
  const events = [];
  if (plan.path.length > 1) {
    moveUnitAlongPath(state, enemy, plan.path);
    events.push(...triggerOverwatch(state, enemy));
  }
  enemy.rooted = false;
  if (!enemy.alive) {
    enemy.hasActed = true;
    return events;
  }
  const distance = manhattanDistance(enemy.x, enemy.y, target.x, target.y);
  if (isDistanceInRange(enemy, distance)) events.push(...resolveAttack(state, enemy, target));
  else enemy.hasActed = true;
  return events;
}

/**
 * What every living enemy intends to do next phase, shown to the player as target markers:
 * a map from enemy id to the player-unit id it will hunt.
 */
export function computeEnemyIntents(state) {
  const intents = new Map();
  for (const enemy of livingUnits(state.units, 'enemy')) {
    const plan = planEnemyActivation(state, enemy);
    if (plan) intents.set(enemy.id, plan.targetId);
  }
  return intents;
}

/** Run the whole enemy phase at once (tests and screenshot staging); returns all events. */
export function runEnemyPhaseInstant(state) {
  const events = [];
  for (const enemy of livingUnits(state.units, 'enemy')) resetUnitForPhase(enemy);
  for (const enemy of enemyActivationOrder(state)) {
    if (!enemy.alive) continue;
    if (livingUnits(state.units, 'player').length === 0) break;
    const plan = planEnemyActivation(state, enemy);
    if (plan) events.push(...executeEnemyActivation(state, plan));
  }
  events.push(...applyTerrainHazards(state, 'enemy'));
  return events;
}

// ---------- The scripted lantern-keeper player (tests + screenshot staging) ----------

/**
 * The best move-and-strike a keeper can make: every reachable tile that puts a foe in
 * weapon range is scored — kills and focus fire first, Charge and terrain counted,
 * counterattack risk subtracted.
 */
/**
 * True threat count on a tile: raiders whose walking distance (bridges counted) reaches it.
 * Fields are terrain-only (mover null): units shuffle during the enemy phase, so a bridge
 * blocked right now will not stay blocked — conservative beats dead.
 */
function threatFields(state, foes) {
  return new Map(foes.map((foe) => [foe.id, computeDistanceField(state, foe.x, foe.y, null)]));
}

function threatCountOnTile(state, foes, fields, x, y, excludeId = -1) {
  let threats = 0;
  for (const foe of foes) {
    if (foe.id === excludeId) continue;
    const walk = fields.get(foe.id)?.get(tileKey(x, y)) ?? 999;
    if (walk <= foe.move + foe.rangeMax) threats += 1;
  }
  return threats;
}

function bestMoveAndStrike(state, unit) {
  const range = computeMoveRange(state, unit);
  const foes = livingUnits(state.units, 'enemy');
  const fields = threatFields(state, foes);
  let best = null;
  const realX = unit.x;
  const realY = unit.y;
  const realMoved = unit.movedTiles;
  for (const node of range.values()) {
    const path = buildPathTo(range, node.x, node.y);
    unit.x = node.x;
    unit.y = node.y;
    unit.movedTiles = Math.max(0, path.length - 1);
    for (const foe of foes) {
      const distance = manhattanDistance(node.x, node.y, foe.x, foe.y);
      if (!isDistanceInRange(unit, distance)) continue;
      const preview = buildDamagePreview(state, unit, foe);
      const effectiveMax = Math.max(1, preview.dmgMax - foe.armor);
      const expected = (preview.hit / 100) * Math.max(1, (preview.dmgMin + preview.dmgMax) / 2 - foe.armor);
      let score = expected * 2.2 - foe.hp * 0.35 + terrainBonus(state, node.x, node.y) * 0.6;
      if (foe.hp <= effectiveMax) score += 55; // a kill is a kill
      if (foe.hp <= foe.maxHp * 0.4) score += 12; // focus fire: finish the wounded
      score += (foe.maxHp - foe.hp) * 0.9; // wounded raiders die first, like they hunt ours
      if (foe.hp <= 9) score += 15; // set up the next keeper's kill
      if (foe.marked) score += 12; // cash in the Archer's Mark before it fades
      if (foe.cls === 'hexer') score += 8; // silence the marker early
      if (foe.cls === 'slinger') score += 5; // ranged raiders punish every crossing
      if (unit.cls === 'lancer' && unit.movedTiles >= 3) score += 8; // Charge is live
      if (preview.counter) score -= preview.counter.dmgMax * 0.45;
      // Exposure: standing where several raiders can strike next phase is a death sentence —
      // raiders focus the wounded, so a deep strike must be worth the beating it invites.
      const threats = threatCountOnTile(state, foes, fields, node.x, node.y, foe.id);
      score -= unit.rangeMax > 1 ? threats * 16 : threats * 20;
      if (threats >= 3) score -= 30;
      if (threats >= 4) score -= 25;
      if (unit.hp <= unit.maxHp * 0.45 && threats >= 2) score -= 15;
      if (unit.hp <= unit.maxHp * 0.45 && foe.hp > effectiveMax) score -= 22; // hurt keepers avoid trades
      if (!best || score > best.score) best = { foe, node, path, score, preview };
    }
  }
  unit.x = realX;
  unit.y = realY;
  unit.movedTiles = realMoved;
  return best;
}

/** Best Blast centre in reach: raiders caught and kills count, allies caught cost dearly. */
function bestBlastCentre(state, sapper) {
  let best = null;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const cx = sapper.x + dx;
      const cy = sapper.y + dy;
      const distance = Math.abs(dx) + Math.abs(dy);
      if (distance < 1 || distance > 2) continue;
      if (cx < 0 || cy < 0 || cx >= BOARD.cols || cy >= BOARD.rows) continue;
      const caught = state.units.filter((u) => u.alive && Math.abs(u.x - cx) <= 1 && Math.abs(u.y - cy) <= 1);
      const foes = caught.filter((u) => u.side === 'enemy');
      const allies = caught.filter((u) => u.side === 'player');
      if (foes.length === 0) continue;
      const kills = foes.filter((f) => f.hp <= 3).length;
      // Knockback value: a shove onto embers or a slam against the bank is worth extra.
      let shoveValue = 0;
      for (const foe of foes) {
        let dx = Math.sign(foe.x - cx);
        let dy = Math.sign(foe.y - cy);
        if (dx === 0 && dy === 0) { dx = Math.sign(cx - sapper.x); dy = Math.sign(cy - sapper.y); }
        if (dx !== 0 && dy !== 0) { if (Math.abs(foe.x - cx) >= Math.abs(foe.y - cy)) dy = 0; else dx = 0; }
        const dest = terrainAt(state.map, foe.x + dx, foe.y + dy);
        if (dest === 'ember') shoveValue += 5;
        else if (dest === null || dest === 'river') shoveValue += 3;
      }
      const score = foes.length * 3 + kills * 6 + shoveValue - allies.length * 5;
      if (!best || score > best.score) best = { cx, cy, score, foes: foes.length };
    }
  }
  return best;
}

/** Safest reachable tile for a badly hurt keeper: far from raiders, covered if possible. */
function safestRetreatTile(state, unit) {
  const range = computeMoveRange(state, unit);
  const foes = livingUnits(state.units, 'enemy');
  let best = null;
  for (const node of range.values()) {
    let nearest = 99;
    for (const foe of foes) nearest = Math.min(nearest, manhattanDistance(node.x, node.y, foe.x, foe.y));
    const score = nearest * 4 + terrainBonus(state, node.x, node.y);
    if (!best || score > best.score) best = { node, score, path: buildPathTo(range, node.x, node.y) };
  }
  return best;
}

/** One scripted player activation: strong abilities first, then the best move-and-strike. */
export function runScriptedUnitActivation(state, unit) {
  const events = [];
  if (!unit.alive) return events;
  // Sapper: blast a worthwhile cluster.
  if (unit.cls === 'sapper' && unit.blastUses > 0) {
    const blast = bestBlastCentre(state, unit);
    if (blast && blast.score >= 6) {
      events.push(...resolveBlast(state, unit, blast.cx, blast.cy));
      return events;
    }
  }
  // Archer: mark an armoured or captain-class raider the squad can actually focus this phase.
  if (unit.cls === 'archer') {
    const squadCanFocus = (foe) => livingUnits(state.units, 'player')
      .filter((ally) => ally.id !== unit.id && !ally.hasActed)
      .filter((ally) => {
        const range = computeMoveRange(state, ally);
        for (const node of range.values()) {
          if (isDistanceInRange(ally, manhattanDistance(node.x, node.y, foe.x, foe.y))) return true;
        }
        return false;
      }).length >= 2;
    const tough = livingUnits(state.units, 'enemy')
      .filter((foe) => !foe.marked && (foe.armor > 0 || foe.cls === 'captain') && foe.hp >= 14 && squadCanFocus(foe))
      .sort((a, b) => b.hp - a.hp)[0];
    const strikeFirst = bestMoveAndStrike(state, unit);
    const noKill = !strikeFirst || strikeFirst.foe.hp > strikeFirst.preview.dmgMax;
    if (tough && noKill) {
      const range = computeMoveRange(state, unit);
      for (const node of range.values()) {
        const distance = manhattanDistance(node.x, node.y, tough.x, tough.y);
        if (isDistanceInRange(unit, distance)) {
          const path = buildPathTo(range, node.x, node.y);
          if (path.length > 1) moveUnitAlongPath(state, unit, path);
          events.push(...resolveMark(state, unit, tough));
          return events;
        }
      }
    }
  }
  // Archer: pin a heavy hitter that threatens the squad this turn.
  if (unit.cls === 'archer') {
    const strike = bestMoveAndStrike(state, unit);
    const heavy = livingUnits(state.units, 'enemy')
      .filter((foe) => (foe.cls === 'brute' || foe.cls === 'captain' || foe.cls === 'bulwark') && !foe.rooted)
      // Pin only helps when rooting actually keeps the heavy off its target: it must
      // threaten a keeper it has not already reached.
      .filter((foe) => livingUnits(state.units, 'player').some((a) => {
        const d = manhattanDistance(foe.x, foe.y, a.x, a.y);
        return d >= 2 && d <= foe.move + 1;
      }))
      .sort((a, b) => b.damage - a.damage)[0];
    const pinKillsNothing = !strike || strike.foe.hp > strike.preview.dmgMax;
    if (heavy && pinKillsNothing) {
      const range = computeMoveRange(state, unit);
      for (const node of range.values()) {
        const distance = manhattanDistance(node.x, node.y, heavy.x, heavy.y);
        if (isDistanceInRange(unit, distance)) {
          const path = buildPathTo(range, node.x, node.y);
          if (path.length > 1) moveUnitAlongPath(state, unit, path);
          events.push(...resolvePin(state, unit, heavy));
          return events;
        }
      }
    }
  }
  // Warden: guard a focused, hurt ally before trading blows — a shield beats a scratch.
  if (unit.cls === 'warden') {
    const intents = computeEnemyIntents(state);
    const focusCount = new Map();
    for (const targetId of intents.values()) focusCount.set(targetId, (focusCount.get(targetId) ?? 0) + 1);
    const focused = livingUnits(state.units, 'player')
      .filter((a) => a.id !== unit.id && !a.shielded && a.hp <= a.maxHp * 0.6 && (focusCount.get(a.id) ?? 0) >= 2)
      .sort((a, b) => a.hp - b.hp)[0];
    if (focused) {
      if (manhattanDistance(unit.x, unit.y, focused.x, focused.y) === 1) {
        events.push(...resolveGuard(state, unit, focused));
        return events;
      }
      const range = computeMoveRange(state, unit);
      for (const node of range.values()) {
        if (manhattanDistance(node.x, node.y, focused.x, focused.y) === 1) {
          moveUnitAlongPath(state, unit, buildPathTo(range, node.x, node.y));
          events.push(...resolveGuard(state, unit, focused));
          return events;
        }
      }
    }
  }
  // Warden: mend a hurt ally in reach (stepping into reach first when needed).
  if (unit.cls === 'warden' && unit.mendUses > 0) {
    const hurt = livingUnits(state.units, 'player')
      .filter((a) => a.hp <= a.maxHp * 0.55)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) {
      if (manhattanDistance(unit.x, unit.y, hurt.x, hurt.y) <= 1) {
        events.push(...resolveMend(state, unit, hurt));
        return events;
      }
      const range = computeMoveRange(state, unit);
      for (const node of range.values()) {
        if (manhattanDistance(node.x, node.y, hurt.x, hurt.y) <= 1) {
          moveUnitAlongPath(state, unit, buildPathTo(range, node.x, node.y));
          events.push(...resolveMend(state, unit, hurt));
          return events;
        }
      }
    }
  }
  // The main line: best move-and-strike when it is not suicidal, else stage or retreat.
  const strike = bestMoveAndStrike(state, unit);
  if (strike && strike.score > -12) {
    if (strike.path.length > 1) moveUnitAlongPath(state, unit, strike.path);
    events.push(...resolveAttack(state, unit, strike.foe));
    return events;
  }
  if (unit.hp <= unit.maxHp * 0.45) {
    const retreat = safestRetreatTile(state, unit);
    if (retreat && retreat.path.length > 1) moveUnitAlongPath(state, unit, retreat.path);
  } else {
    const foes = livingUnits(state.units, 'enemy');
    if (foes.length > 0) {
      const nearest = foes.reduce((a, b) =>
        manhattanDistance(unit.x, unit.y, a.x, a.y) <= manhattanDistance(unit.x, unit.y, b.x, b.y) ? a : b);
      const hunt = bestHuntingTile(state, unit, nearest, true);
      // Stage at the chokepoint, never stroll into a focus-fire pocket: only advance
      // to a tile at most one raider can truly reach next phase.
      if (hunt && hunt.path.length > 1) {
        const fields = threatFields(state, foes);
        if (threatCountOnTile(state, foes, fields, hunt.node.x, hunt.node.y) <= 1) {
          moveUnitAlongPath(state, unit, hunt.path);
        }
      }
    }
  }
  // Warden with no strike guards the keeper the raiders intend to focus.
  if (unit.cls === 'warden') {
    const intents = computeEnemyIntents(state);
    const focusCount = new Map();
    for (const targetId of intents.values()) focusCount.set(targetId, (focusCount.get(targetId) ?? 0) + 1);
    const ally = livingUnits(state.units, 'player')
      .filter((a) => a.id !== unit.id && manhattanDistance(unit.x, unit.y, a.x, a.y) === 1 && !a.shielded)
      .sort((a, b) => (focusCount.get(b.id) ?? 0) - (focusCount.get(a.id) ?? 0) || a.hp - b.hp)[0];
    if (ally) {
      events.push(...resolveGuard(state, unit, ally));
      return events;
    }
    // No guard target: hold the line on overwatch instead of idling.
    events.push(...resolveOverwatchSet(state, unit));
    return events;
  }
  unit.hasActed = true;
  return events;
}

/** A whole scripted player phase: every lantern-keeper acts once. */
export function runScriptedPlayerPhase(state) {
  const events = [];
  for (const unit of livingUnits(state.units, 'player')) resetUnitForPhase(unit);
  // Squad order: Pin and Blast soften the field, the Lancer strikes, the Warden patches up last.
  const order = { archer: 0, sapper: 1, lancer: 2, warden: 3 };
  const squad = livingUnits(state.units, 'player').sort((a, b) => (order[a.cls] ?? 9) - (order[b.cls] ?? 9));
  for (const unit of squad) {
    if (livingUnits(state.units, 'enemy').length === 0) break;
    events.push(...runScriptedUnitActivation(state, unit));
  }
  events.push(...applyTerrainHazards(state, 'player'));
  return events;
}
