// Building units from class stats and answering small questions about them.
import { ENEMY_CLASSES, PLAYER_CLASSES } from './config.js';

let nextUnitId = 1;

/** Create one unit of a class ('lancer', 'brute', ...) on a side ('player' or 'enemy'). */
export function createUnit(cls, side, x, y) {
  const stats = side === 'player' ? PLAYER_CLASSES[cls] : ENEMY_CLASSES[cls];
  const unit = {
    id: nextUnitId++,
    cls,
    side,
    name: stats.name,
    letter: stats.letter,
    x,
    y,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    move: stats.move,
    rangeMin: stats.rangeMin,
    rangeMax: stats.rangeMax,
    damage: stats.damage,
    color: stats.color,
    dark: stats.dark,
    initiative: stats.initiative,
    ability: stats.ability ?? '',
    abilityText: stats.abilityText ?? '',
    alive: true,
    hasMoved: false,
    hasActed: false,
    movedTiles: 0,
    rooted: false,
    shielded: false,
    marked: false,
    overwatch: false,
    armor: cls === 'bulwark' ? 2 : 0,
    mendUses: cls === 'warden' ? 2 : 0,
    blastUses: cls === 'sapper' ? 2 : 0,
    startX: x,
    startY: y,
  };
  return unit;
}

/** Build the full unit list for a map: the four lantern-keepers plus the ash raiders. */
export function createUnitsForMap(map) {
  const players = map.playerStarts.map((s) => createUnit(s.cls, 'player', s.x, s.y));
  const enemies = map.enemyStarts.map((s) => {
    const unit = createUnit(s.cls, 'enemy', s.x, s.y);
    if (s.hp) {
      unit.hp = s.hp;
      unit.maxHp = s.hp;
    }
    return unit;
  });
  return [...players, ...enemies];
}

/** Manhattan distance between two board positions (tactics movement is 4-directional). */
export function manhattanDistance(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/** True when the target distance falls inside the unit's weapon range band. */
export function isDistanceInRange(unit, distance) {
  return distance >= unit.rangeMin && distance <= unit.rangeMax;
}

/** The living unit standing on a tile, or null. */
export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) ?? null;
}

/** All living units of one side. */
export function livingUnits(units, side) {
  return units.filter((u) => u.alive && u.side === side);
}

/** Reset a unit for its side's new phase: fresh move and action, marks and overwatch spent. */
export function resetUnitForPhase(unit) {
  unit.hasMoved = false;
  unit.hasActed = false;
  unit.movedTiles = 0;
  unit.marked = false;
  unit.overwatch = false;
  unit.startX = unit.x;
  unit.startY = unit.y;
}
