// Movement ranges and paths: a Dijkstra flood over terrain costs (forest costs 2,
// rivers block), where occupied tiles block both passing and stopping.
import { BOARD, TERRAIN } from './config.js';
import { terrainAt } from './maps.js';
import { unitAt } from './units.js';

const DIRECTIONS = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
];

export function tileKey(x, y) {
  return `${x},${y}`;
}

/** Cost to enter a tile, or Infinity when terrain or a unit blocks it. */
export function tileEnterCost(state, unit, x, y) {
  const terrain = terrainAt(state.map, x, y);
  if (terrain === null) return Infinity;
  const cost = TERRAIN[terrain].moveCost;
  if (!Number.isFinite(cost)) return Infinity;
  const occupant = unitAt(state.units, x, y);
  if (occupant && occupant.id !== unit.id) return Infinity;
  return cost;
}

/**
 * Every tile the unit can reach this turn.
 * Returns a Map from "x,y" to { x, y, cost, parentKey } so paths can be rebuilt.
 */
export function computeMoveRange(state, unit) {
  const reached = new Map();
  const startKey = tileKey(unit.x, unit.y);
  reached.set(startKey, { x: unit.x, y: unit.y, cost: 0, parentKey: null });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const current = frontier.shift();
    const currentNode = reached.get(tileKey(current.x, current.y));
    if (current.cost > currentNode.cost) continue;
    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= BOARD.cols || ny >= BOARD.rows) continue;
      const step = tileEnterCost(state, unit, nx, ny);
      if (!Number.isFinite(step)) continue;
      const total = current.cost + step;
      if (total > unit.move) continue;
      const key = tileKey(nx, ny);
      const known = reached.get(key);
      if (!known || total < known.cost) {
        reached.set(key, { x: nx, y: ny, cost: total, parentKey: tileKey(current.x, current.y) });
        frontier.push({ x: nx, y: ny, cost: total });
      }
    }
  }
  return reached;
}

/** Rebuild the step-by-step path from the unit's tile to a reached tile (start tile included). */
export function buildPathTo(moveRange, x, y) {
  const path = [];
  let node = moveRange.get(tileKey(x, y));
  if (!node) return path;
  while (node) {
    path.unshift({ x: node.x, y: node.y, cost: node.cost });
    node = node.parentKey ? moveRange.get(node.parentKey) : null;
  }
  return path;
}

/** Count the tiles actually walked along a path (steps, not movement points). */
export function countPathSteps(path) {
  return Math.max(0, path.length - 1);
}

/** Move a unit along a validated path; records tiles walked for the Lancer's Charge. */
export function moveUnitAlongPath(state, unit, path) {
  if (path.length === 0) return false;
  const destination = path[path.length - 1];
  unit.x = destination.x;
  unit.y = destination.y;
  unit.movedTiles = countPathSteps(path);
  unit.hasMoved = true;
  state.actionLog.push(`${unit.name} moves to ${destination.x},${destination.y}`);
  return true;
}

/** Undo a move that has not been followed by an action yet. */
export function undoUnitMove(unit) {
  if (!unit.hasMoved || unit.hasActed) return false;
  unit.x = unit.startX;
  unit.y = unit.startY;
  unit.hasMoved = false;
  unit.movedTiles = 0;
  return true;
}

/** Tiles from which the unit could attack a target at (tx,ty) after moving this turn. */
export function tilesThatCanAttackFrom(state, unit, tx, ty) {
  const range = computeMoveRange(state, unit);
  const tiles = [];
  for (const node of range.values()) {
    const distance = Math.abs(node.x - tx) + Math.abs(node.y - ty);
    if (distance >= unit.rangeMin && distance <= unit.rangeMax) tiles.push(node);
  }
  return tiles;
}
