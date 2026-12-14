// Ember Banner — every tuning number, colour and class stat in one place.
// The playfield is a fixed 1280x800 logical canvas; the renderer scales it to the window,
// so no rule below depends on the screen size.

export const CANVAS = { width: 1280, height: 800 };
export const BOARD = { cols: 12, rows: 9, tile: 62, originX: 16, originY: 76 };
export const PANEL = { x: 772, width: 492 };

export const TERRAIN = {
  plain: { key: 'plain', name: 'Plain', moveCost: 1, hitBonus: 0, damageBonus: 0, cover: 0 },
  high: { key: 'high', name: 'High ground', moveCost: 1, hitBonus: 15, damageBonus: 1, cover: 0 },
  forest: { key: 'forest', name: 'Pine forest', moveCost: 2, hitBonus: 0, damageBonus: 0, cover: 20 },
  river: { key: 'river', name: 'River', moveCost: Infinity, hitBonus: 0, damageBonus: 0, cover: 0 },
  bridge: { key: 'bridge', name: 'Bridge', moveCost: 1, hitBonus: 0, damageBonus: 0, cover: 0 },
  ember: { key: 'ember', name: 'Ember ground', moveCost: 1, hitBonus: 0, damageBonus: 0, cover: 0 },
};

export const COMBAT = {
  baseHit: 85,
  highGroundHit: 15,
  forestCover: 20,
  maxRangePenalty: 10,
  critChance: 10,
  critMultiplier: 1.5,
  counterDamageScale: 0.5,
  chargeTiles: 3,
  chargeDamage: 3,
  blastDamage: 3,
  mendHeal: 4,
  markDamage: 2,
  armorReduction: 2,
  knockbackCollision: 2,
  overwatchHit: 75,
  overwatchDamage: 5,
  emberDamage: 3,
};

export const PLAYER_CLASSES = {
  lancer: {
    key: 'lancer', name: 'Lancer', letter: 'L', maxHp: 26, move: 5, rangeMin: 1, rangeMax: 1,
    damage: 9, color: '#e8a33d', dark: '#8a5a17', initiative: 3,
    ability: 'Charge', abilityText: 'Charge: +3 dmg after moving 3+ tiles',
  },
  archer: {
    key: 'archer', name: 'Archer', letter: 'A', maxHp: 20, move: 4, rangeMin: 2, rangeMax: 3,
    damage: 8, color: '#4fb286', dark: '#1f6b4a', initiative: 4,
    ability: 'Pin + Mark', abilityText: 'Pin: root a foe · Mark: +2 dmg taken',
  },
  warden: {
    key: 'warden', name: 'Warden', letter: 'W', maxHp: 30, move: 4, rangeMin: 1, rangeMax: 1,
    damage: 7, color: '#5b8dd9', dark: '#2c4f86', initiative: 2,
    ability: 'Guard + Mend + Overwatch', abilityText: 'Guard shield · Mend 4 · Overwatch shot',
  },
  sapper: {
    key: 'sapper', name: 'Sapper', letter: 'S', maxHp: 22, move: 4, rangeMin: 1, rangeMax: 2,
    damage: 7, color: '#c96bd8', dark: '#74358a', initiative: 1,
    ability: 'Blast + Knockback', abilityText: 'Blast: 3x3, 3 dmg + shove (x2)',
  },
};

export const ENEMY_CLASSES = {
  brute: {
    key: 'brute', name: 'Ash Brute', letter: 'B', maxHp: 24, move: 4, rangeMin: 1, rangeMax: 1,
    damage: 7, color: '#b0543f', dark: '#6e2a1d', initiative: 1,
  },
  slinger: {
    key: 'slinger', name: 'Ash Slinger', letter: 'G', maxHp: 15, move: 4, rangeMin: 2, rangeMax: 3,
    damage: 5, color: '#9a7b4f', dark: '#5f4726', initiative: 3,
  },
  runner: {
    key: 'runner', name: 'Ash Runner', letter: 'R', maxHp: 13, move: 6, rangeMin: 1, rangeMax: 1,
    damage: 5, color: '#c2b280', dark: '#7a6c3f', initiative: 4,
  },
  captain: {
    key: 'captain', name: 'Ash Captain', letter: 'C', maxHp: 30, move: 4, rangeMin: 1, rangeMax: 1,
    damage: 8, color: '#8e2f45', dark: '#521827', initiative: 2,
  },
  hexer: {
    key: 'hexer', name: 'Ash Hexer', letter: 'X', maxHp: 16, move: 4, rangeMin: 2, rangeMax: 3,
    damage: 4, color: '#7a4fa3', dark: '#462a63', initiative: 3,
  },
  bulwark: {
    key: 'bulwark', name: 'Ash Bulwark', letter: 'K', maxHp: 34, move: 3, rangeMin: 1, rangeMax: 1,
    damage: 6, color: '#6b7280', dark: '#3a4048', initiative: 1,
  },
};

export const PALETTE = {
  backdrop: '#171a21',
  header: '#1f232e',
  panel: '#232936',
  panelEdge: '#39415a',
  text: '#f2f4f8',
  muted: '#a7b0c4',
  accent: '#f2c94c',
  plain: '#7d9b5a',
  plainAlt: '#759254',
  high: '#c2ab72',
  forest: '#3d6b40',
  river: '#3f6f9e',
  bridge: '#9a7a52',
  ember: '#4a3a34',
  moveFill: 'rgba(70,155,255,0.58)',
  moveEdge: 'rgba(190,225,255,1)',
  attackEdge: '#ff5a4e',
  pathLine: '#ffe27a',
  danger: '#ff5a4e',
  good: '#63d68a',
};

export const FONT = 'system-ui, "Segoe UI", sans-serif';
export const SAVE_KEY = 'ember-banner.unlocked';
