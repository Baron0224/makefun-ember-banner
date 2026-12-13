// Deterministic seeded random numbers (mulberry32): the same seed always plays the same game,
// which is what makes tests, replays and screenshot scenes repeatable.

/** Create a random-number function from a seed. Each call returns a float in [0, 1). */
export function createSeededRandom(seed) {
  let state = seed | 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roll a percentage chance (0-100) against the seeded generator. */
export function rollPercent(random, chancePercent) {
  return random() * 100 < chancePercent;
}

/** Pick an integer damage value inside [min, max] with the seeded generator. */
export function rollDamage(random, min, max) {
  if (max <= min) return min;
  return min + Math.floor(random() * (max - min + 1));
}
