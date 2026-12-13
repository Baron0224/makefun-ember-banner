// The two hand-made maps of Ember Banner: terrain layouts plus where every unit starts.
// Legend: '.' plain · '^' high ground · 'F' pine forest · '~' river · '=' bridge.

const CHAR_TO_TERRAIN = { '.': 'plain', '^': 'high', F: 'forest', '~': 'river', '=': 'bridge' };

function parseTerrainRows(rows) {
  return rows.map((row) => [...row].map((ch) => CHAR_TO_TERRAIN[ch]));
}

export const MAPS = [
  {
    name: 'Map 1 · Lantern Ford',
    intro: 'Ash raiders cross the river at the ford. Hold the bridge and the high bank.',
    terrain: parseTerrainRows([
      '..F....^....',
      '.F...~~..^..',
      '....F~~.....',
      '..^..==..F..',
      '.....~~...^.',
      '.F...~~..F..',
      '....F~~.....',
      '..^..~~..^..',
      '....F.......',
    ]),
    playerStarts: [
      { cls: 'lancer', x: 1, y: 4 },
      { cls: 'archer', x: 2, y: 3 },
      { cls: 'warden', x: 1, y: 5 },
      { cls: 'sapper', x: 0, y: 4 },
    ],
    enemyStarts: [
      { cls: 'brute', x: 9, y: 3 },
      { cls: 'brute', x: 10, y: 5 },
      { cls: 'slinger', x: 9, y: 1 },
      { cls: 'slinger', x: 10, y: 7 },
      { cls: 'runner', x: 8, y: 4 },
      { cls: 'runner', x: 11, y: 2 },
      { cls: 'runner', x: 11, y: 6 },
    ],
  },
  {
    name: 'Map 2 · Twin Terraces',
    intro: 'Two rivers, two bridges, and the Ash Captain on the far terrace. Cross in force.',
    terrain: parseTerrainRows([
      '.^....F...^.',
      '....F....F..',
      '.F....^.....',
      '~~~~==~~~~~~',
      '....^....F..',
      '..F....^....',
      '~~~~~~==~~~~',
      '.^..F....^..',
      '....^....F..',
    ]),
    playerStarts: [
      { cls: 'lancer', x: 5, y: 7 },
      { cls: 'archer', x: 4, y: 8 },
      { cls: 'warden', x: 6, y: 8 },
      { cls: 'sapper', x: 7, y: 7 },
    ],
    enemyStarts: [
      { cls: 'captain', x: 5, y: 1 },
      { cls: 'brute', x: 3, y: 2, hp: 20 },
      { cls: 'brute', x: 8, y: 1, hp: 20 },
      { cls: 'slinger', x: 2, y: 0, hp: 12 },
      { cls: 'slinger', x: 9, y: 2, hp: 12 },
      { cls: 'slinger', x: 6, y: 2, hp: 12 },
      { cls: 'runner', x: 10, y: 0 },
      { cls: 'runner', x: 1, y: 2 },
      { cls: 'runner', x: 10, y: 5 },
    ],
  },
];

/** Terrain key at a board position, or null outside the board. */
export function terrainAt(map, x, y) {
  if (y < 0 || y >= map.terrain.length || x < 0 || x >= map.terrain[0].length) return null;
  return map.terrain[y][x];
}
