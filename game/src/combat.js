// Combat maths and resolution: hit chances with explained modifiers, damage previews,
// counterattacks, marks and armour, blast knockback, ember-ground hazards, and the
// keeper abilities (Charge, Pin, Guard, Mend, Blast). Mark and Overwatch live in abilities.js.
import { COMBAT } from './config.js';
import { terrainAt } from './maps.js';
import { rollDamage, rollPercent } from './random.js';
import { isDistanceInRange, manhattanDistance } from './units.js';

/** Hit chance and its human-readable modifier lines for an attacker striking a defender. */
export function computeHitChance(state, attacker, defender) {
  const lines = [`Base ${COMBAT.baseHit}%`];
  let hit = COMBAT.baseHit;
  if (terrainAt(state.map, attacker.x, attacker.y) === 'high') {
    hit += COMBAT.highGroundHit;
    lines.push(`+${COMBAT.highGroundHit}% high ground`);
  }
  if (terrainAt(state.map, defender.x, defender.y) === 'forest') {
    hit -= COMBAT.forestCover;
    lines.push(`-${COMBAT.forestCover}% forest cover`);
  }
  const distance = manhattanDistance(attacker.x, attacker.y, defender.x, defender.y);
  if (attacker.rangeMax > 1 && distance === attacker.rangeMax) {
    hit -= COMBAT.maxRangePenalty;
    lines.push(`-${COMBAT.maxRangePenalty}% max range`);
  }
  return { hit: Math.max(5, Math.min(100, hit)), lines };
}

/** Damage range for an attack: high-ground, Charge and Marked bonuses, armour noted. */
export function computeDamageRange(state, attacker, defender = null) {
  const lines = [];
  let bonus = 0;
  if (terrainAt(state.map, attacker.x, attacker.y) === 'high') {
    bonus += 1;
    lines.push('+1 dmg high ground');
  }
  if (attacker.cls === 'lancer' && attacker.movedTiles >= COMBAT.chargeTiles) {
    bonus += COMBAT.chargeDamage;
    lines.push(`+${COMBAT.chargeDamage} dmg Charge (${attacker.movedTiles} tiles)`);
  }
  if (defender?.marked) {
    bonus += COMBAT.markDamage;
    lines.push(`+${COMBAT.markDamage} dmg Marked`);
  }
  if (defender?.armor) lines.push(`-${defender.armor} dmg Armoured`);
  const mid = attacker.damage + bonus;
  return { min: Math.max(1, mid - 1), max: mid + 1, lines };
}

/**
 * Full preview of an attack before the player commits: hit, damage, crit, every modifier
 * explained, and the counterattack the defender would answer with.
 */
export function buildDamagePreview(state, attacker, defender) {
  const distance = manhattanDistance(attacker.x, attacker.y, defender.x, defender.y);
  const hitInfo = computeHitChance(state, attacker, defender);
  const dmg = computeDamageRange(state, attacker, defender);
  const preview = {
    attackerId: attacker.id,
    defenderId: defender.id,
    inRange: isDistanceInRange(attacker, distance),
    distance,
    hit: hitInfo.hit,
    hitLines: hitInfo.lines,
    dmgMin: dmg.min,
    dmgMax: dmg.max,
    dmgLines: dmg.lines,
    crit: COMBAT.critChance,
    counter: null,
  };
  if (isDistanceInRange(defender, distance)) {
    const counterHit = computeHitChance(state, defender, attacker);
    const counterDmg = computeDamageRange(state, defender, attacker);
    preview.counter = {
      hit: counterHit.hit,
      dmgMin: Math.max(1, Math.floor(counterDmg.min * COMBAT.counterDamageScale)),
      dmgMax: Math.max(1, Math.floor(counterDmg.max * COMBAT.counterDamageScale)),
    };
  }
  return preview;
}

/** Apply damage to a unit, honouring a Warden shield and Bulwark armour; returns a result record. */
export function applyDamage(state, target, amount, sourceName) {
  if (target.shielded && amount > 0) {
    target.shielded = false;
    pushLog(state, `${target.name}'s shield absorbs the hit!`);
    state.actionLog.push(`${target.name} shield absorbs`);
    return { dealt: 0, absorbed: true, died: false };
  }
  if (target.armor > 0 && amount > 0) amount = Math.max(1, amount - target.armor);
  target.hp = Math.max(0, target.hp - amount);
  const died = target.hp === 0 && target.alive;
  if (died) target.alive = false;
  if (target.side === 'enemy') state.stats.damageDealt += amount;
  else state.stats.damageTaken += amount;
  state.actionLog.push(`${sourceName} deals ${amount} to ${target.name}`);
  return { dealt: amount, absorbed: false, died };
}

/** Append a line to the visible combat log (kept to the last 8; the panel shows 5). */
export function pushLog(state, text) {
  state.log.push(text);
  if (state.log.length > 8) state.log.shift();
}

/** Why a shot missed, in words: the biggest negative modifier, or plain bad luck. */
export function explainMiss(state, attacker, defender) {
  if (terrainAt(state.map, defender.x, defender.y) === 'forest') return 'forest cover';
  const distance = manhattanDistance(attacker.x, attacker.y, defender.x, defender.y);
  if (attacker.rangeMax > 1 && distance === attacker.rangeMax) return 'long shot';
  return 'wide of the mark';
}

/**
 * Resolve one attack (and the defender's counterattack when it survives in range).
 * Returns event records the renderer turns into floating text and sound.
 */
export function resolveAttack(state, attacker, defender) {
  const events = [];
  const preview = buildDamagePreview(state, attacker, defender);
  attacker.hasActed = true;
  if (!rollPercent(state.random, preview.hit)) {
    const reason = explainMiss(state, attacker, defender);
    pushLog(state, `${attacker.name} missed ${defender.name} — ${reason}.`);
    state.actionLog.push(`${attacker.name} misses ${defender.name}`);
    events.push({ type: 'miss', x: defender.x, y: defender.y, text: `Miss — ${reason}`, targetId: defender.id });
  } else {
    const crit = rollPercent(state.random, preview.crit);
    let amount = rollDamage(state.random, preview.dmgMin, preview.dmgMax);
    if (crit) amount = Math.floor(amount * COMBAT.critMultiplier);
    const result = applyDamage(state, defender, amount, attacker.name);
    if (result.absorbed) {
      events.push({ type: 'absorbed', x: defender.x, y: defender.y, text: 'Shielded!', targetId: defender.id });
    } else {
      pushLog(state, `${attacker.name} hit ${defender.name} for ${amount}${crit ? ' (crit!)' : ''}.`);
      events.push({ type: crit ? 'crit' : 'hit', x: defender.x, y: defender.y, text: `-${amount}`, targetId: defender.id });
      if (attacker.cls === 'hexer' && defender.alive && !defender.marked) {
        defender.marked = true;
        pushLog(state, `${attacker.name}'s hex marks ${defender.name} — +2 damage taken!`);
        events.push({ type: 'mark', x: defender.x, y: defender.y, text: 'Marked +2', targetId: defender.id });
      }
      if (result.died) {
        pushLog(state, `${defender.name} falls!`);
        events.push({ type: 'death', x: defender.x, y: defender.y, text: 'Fallen', targetId: defender.id });
      }
    }
  }
  if (defender.alive && preview.counter) {
    if (!rollPercent(state.random, preview.counter.hit)) {
      const reason = explainMiss(state, defender, attacker);
      pushLog(state, `${defender.name}'s counter missed — ${reason}.`);
      state.actionLog.push(`${defender.name} counter misses`);
      events.push({ type: 'miss', x: attacker.x, y: attacker.y, text: `Counter miss — ${reason}`, targetId: attacker.id });
    } else {
      const amount = rollDamage(state.random, preview.counter.dmgMin, preview.counter.dmgMax);
      const result = applyDamage(state, attacker, amount, defender.name);
      if (result.absorbed) {
        events.push({ type: 'absorbed', x: attacker.x, y: attacker.y, text: 'Shielded!', targetId: attacker.id });
      } else {
        pushLog(state, `${defender.name} countered ${attacker.name} for ${amount}.`);
        events.push({ type: 'hit', x: attacker.x, y: attacker.y, text: `-${amount}`, targetId: attacker.id });
        if (defender.cls === 'hexer' && attacker.alive && !attacker.marked) {
          attacker.marked = true;
          pushLog(state, `${defender.name}'s hex marks ${attacker.name} — +2 damage taken!`);
          events.push({ type: 'mark', x: attacker.x, y: attacker.y, text: 'Marked +2', targetId: attacker.id });
        }
        if (result.died) {
          pushLog(state, `${attacker.name} falls!`);
          events.push({ type: 'death', x: attacker.x, y: attacker.y, text: 'Fallen', targetId: attacker.id });
        }
      }
    }
  }
  return events;
}

/** Archer's Pin: root an enemy in range for its next phase (it may still attack). */
export function resolvePin(state, archer, target) {
  archer.hasActed = true;
  const hitInfo = computeHitChance(state, archer, target);
  if (!rollPercent(state.random, hitInfo.hit)) {
    const reason = explainMiss(state, archer, target);
    pushLog(state, `${archer.name}'s Pin missed ${target.name} — ${reason}.`);
    state.actionLog.push(`${archer.name} pin misses ${target.name}`);
    return [{ type: 'miss', x: target.x, y: target.y, text: `Pin miss — ${reason}`, targetId: target.id }];
  }
  target.rooted = true;
  pushLog(state, `${archer.name} pinned ${target.name} — rooted next turn!`);
  state.actionLog.push(`${archer.name} pins ${target.name}`);
  return [{ type: 'pin', x: target.x, y: target.y, text: 'Rooted!', targetId: target.id }];
}

/** Warden's Guard: shield an adjacent ally so the next damaging hit is absorbed. */
export function resolveGuard(state, warden, ally) {
  warden.hasActed = true;
  ally.shielded = true;
  pushLog(state, `${warden.name} guards ${ally.name} — next hit absorbed.`);
  state.actionLog.push(`${warden.name} guards ${ally.name}`);
  return [{ type: 'guard', x: ally.x, y: ally.y, text: 'Guarded', targetId: ally.id }];
}

/** Warden's Mend: heal an ally (or the Warden) for 4, limited uses. */
export function resolveMend(state, warden, ally) {
  if (warden.mendUses <= 0) return [];
  warden.hasActed = true;
  warden.mendUses -= 1;
  const healed = Math.min(COMBAT.mendHeal, ally.maxHp - ally.hp);
  ally.hp += healed;
  pushLog(state, `${warden.name} mends ${ally.name} for ${healed}.`);
  state.actionLog.push(`${warden.name} mends ${ally.name} +${healed}`);
  return [{ type: 'heal', x: ally.x, y: ally.y, text: `+${healed}`, targetId: ally.id }];
}

/** Shove a blasted raider one tile away from the blast centre; blocked shoves slam for +2. */
export function knockbackUnit(state, unit, centerX, centerY, sapper) {
  let dx = Math.sign(unit.x - centerX);
  let dy = Math.sign(unit.y - centerY);
  if (dx === 0 && dy === 0) {
    dx = Math.sign(centerX - sapper.x);
    dy = Math.sign(centerY - sapper.y);
  }
  if (dx !== 0 && dy !== 0) {
    if (Math.abs(unit.x - centerX) >= Math.abs(unit.y - centerY)) dy = 0;
    else dx = 0;
  }
  const nx = unit.x + dx;
  const ny = unit.y + dy;
  const terrain = terrainAt(state.map, nx, ny);
  const blocked = terrain === null || terrain === 'river'
    || state.units.some((u) => u.alive && u.id !== unit.id && u.x === nx && u.y === ny);
  if (blocked) {
    const result = applyDamage(state, unit, COMBAT.knockbackCollision, 'the blast slam');
    pushLog(state, `${unit.name} slams into the bank — +${result.dealt} damage!`);
    return { type: 'knockback', x: unit.x, y: unit.y, text: `Slam -${result.dealt}`, targetId: unit.id, died: result.died };
  }
  unit.x = nx;
  unit.y = ny;
  const ontoEmber = terrain === 'ember';
  pushLog(state, `${unit.name} is shoved ${ontoEmber ? 'onto the embers' : 'back'}!`);
  return { type: 'knockback', x: nx, y: ny, text: ontoEmber ? 'Shoved onto embers!' : 'Shoved!', targetId: unit.id, died: false };
}

/** Sapper's Blast: 3 damage in a 3x3 area (friends included), and raiders are shoved back. */
export function resolveBlast(state, sapper, centerX, centerY) {
  if (sapper.blastUses <= 0) return [];
  sapper.hasActed = true;
  sapper.blastUses -= 1;
  const events = [{ type: 'blast', x: centerX, y: centerY, text: 'BLAST', targetId: 0 }];
  const caught = state.units.filter(
    (u) => u.alive && Math.abs(u.x - centerX) <= 1 && Math.abs(u.y - centerY) <= 1,
  );
  pushLog(state, `${sapper.name} blasts (${centerX},${centerY}) — ${caught.length} caught!`);
  state.actionLog.push(`${sapper.name} blasts ${centerX},${centerY}`);
  for (const unit of caught) {
    const result = applyDamage(state, unit, COMBAT.blastDamage, sapper.name);
    if (result.absorbed) {
      events.push({ type: 'absorbed', x: unit.x, y: unit.y, text: 'Shielded!', targetId: unit.id });
    } else {
      events.push({ type: 'hit', x: unit.x, y: unit.y, text: `-${result.dealt}`, targetId: unit.id });
      if (result.died) {
        pushLog(state, `${unit.name} falls!`);
        events.push({ type: 'death', x: unit.x, y: unit.y, text: 'Fallen', targetId: unit.id });
      }
    }
    if (unit.alive && unit.side === 'enemy') {
      const shove = knockbackUnit(state, unit, centerX, centerY, sapper);
      events.push(shove);
      if (shove.died) {
        pushLog(state, `${unit.name} falls!`);
        events.push({ type: 'death', x: unit.x, y: unit.y, text: 'Fallen', targetId: unit.id });
      }
    }
  }
  return events;
}

/** Ember ground bites: every unit of `side` ending its phase on embers takes 3 damage. */
export function applyTerrainHazards(state, side) {
  const events = [];
  for (const unit of state.units) {
    if (!unit.alive || unit.side !== side) continue;
    if (terrainAt(state.map, unit.x, unit.y) !== 'ember') continue;
    const amount = Math.max(1, COMBAT.emberDamage - unit.armor);
    unit.hp = Math.max(0, unit.hp - amount);
    if (unit.side === 'enemy') state.stats.damageDealt += amount;
    else state.stats.damageTaken += amount;
    pushLog(state, `Embers scorch ${unit.name} for ${amount}!`);
    state.actionLog.push(`embers scorch ${unit.name}`);
    events.push({ type: 'ember', x: unit.x, y: unit.y, text: `Embers -${amount}`, targetId: unit.id });
    if (unit.hp === 0) {
      unit.alive = false;
      pushLog(state, `${unit.name} falls!`);
      events.push({ type: 'death', x: unit.x, y: unit.y, text: 'Fallen', targetId: unit.id });
    }
  }
  return events;
}
