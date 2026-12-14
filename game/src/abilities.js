// The combining abilities: the Archer's Mark paints a foe for +2 damage from every
// hit, and the Warden's Overwatch answers the first raider that steps into range
// during the enemy phase. Both set up teammates' strikes — positioning plus combo.
import { COMBAT } from './config.js';
import { applyDamage, computeHitChance, explainMiss, pushLog } from './combat.js';
import { rollPercent } from './random.js';
import { manhattanDistance } from './units.js';

/** Archer's Mark: paint a foe in range; it takes +2 damage from every hit until its phase. */
export function resolveMark(state, archer, target) {
  archer.hasActed = true;
  const hitInfo = computeHitChance(state, archer, target);
  if (!rollPercent(state.random, hitInfo.hit)) {
    const reason = explainMiss(state, archer, target);
    pushLog(state, `${archer.name}'s Mark missed ${target.name} — ${reason}.`);
    state.actionLog.push(`${archer.name} mark misses ${target.name}`);
    return [{ type: 'miss', x: target.x, y: target.y, text: `Mark miss — ${reason}`, targetId: target.id }];
  }
  target.marked = true;
  pushLog(state, `${archer.name} marks ${target.name} — +2 damage taken from every hit!`);
  state.actionLog.push(`${archer.name} marks ${target.name}`);
  return [{ type: 'mark', x: target.x, y: target.y, text: 'Marked +2', targetId: target.id }];
}

/** Warden's Overwatch: hold position and shoot the first raider entering range 1-2. */
export function resolveOverwatchSet(state, warden) {
  warden.hasActed = true;
  warden.overwatch = true;
  pushLog(state, `${warden.name} takes Overwatch — first raider in range gets shot.`);
  state.actionLog.push(`${warden.name} overwatch`);
  return [{ type: 'overwatch', x: warden.x, y: warden.y, text: 'Overwatch!', targetId: warden.id }];
}

/** One overwatch reaction shot: 75% to hit for 5 damage (+2 more on a marked raider). */
export function resolveOverwatchShot(state, warden, enemy) {
  warden.overwatch = false;
  if (!rollPercent(state.random, COMBAT.overwatchHit)) {
    pushLog(state, `${warden.name}'s overwatch shot misses ${enemy.name} — wide of the mark.`);
    state.actionLog.push(`${warden.name} overwatch misses ${enemy.name}`);
    return [{ type: 'miss', x: enemy.x, y: enemy.y, text: 'Overwatch miss', targetId: enemy.id }];
  }
  const amount = COMBAT.overwatchDamage + (enemy.marked ? COMBAT.markDamage : 0);
  const result = applyDamage(state, enemy, amount, `${warden.name}'s overwatch`);
  if (result.absorbed) {
    return [{ type: 'absorbed', x: enemy.x, y: enemy.y, text: 'Shielded!', targetId: enemy.id }];
  }
  pushLog(state, `Overwatch! ${warden.name} hits ${enemy.name} for ${result.dealt}.`);
  const events = [{ type: 'overwatch', x: enemy.x, y: enemy.y, text: `Overwatch -${result.dealt}`, targetId: enemy.id }];
  if (result.died) {
    pushLog(state, `${enemy.name} falls!`);
    events.push({ type: 'death', x: enemy.x, y: enemy.y, text: 'Fallen', targetId: enemy.id });
  }
  return events;
}

/** Fire every ready overwatch at an enemy that just moved; returns the shot events. */
export function triggerOverwatch(state, enemy) {
  const events = [];
  for (const keeper of state.units) {
    if (!enemy.alive) break;
    if (!keeper.alive || keeper.side !== 'player' || !keeper.overwatch) continue;
    const distance = manhattanDistance(keeper.x, keeper.y, enemy.x, enemy.y);
    if (distance >= 1 && distance <= 2) events.push(...resolveOverwatchShot(state, keeper, enemy));
  }
  return events;
}
