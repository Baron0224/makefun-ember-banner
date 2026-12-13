// Tiny synthesized sound effects with WebAudio — no audio files, nothing loaded.
// Every function is a safe no-op outside a browser (tests import game logic in Node).

let audioContext = null;
let muted = false;

/** Toggle mute (M key); returns the new muted flag. */
export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

function ensureContext() {
  if (typeof window === 'undefined' || muted) return null;
  try {
    if (!audioContext) audioContext = new window.AudioContext();
    if (audioContext.state === 'suspended') audioContext.resume();
    return audioContext;
  } catch {
    return null;
  }
}

function tone(freqFrom, freqTo, seconds, type, gainPeak, delay = 0) {
  const ctx = ensureContext();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), start + seconds);
  gain.gain.setValueAtTime(gainPeak, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
}

function noiseBurst(seconds, filterFrom, filterTo, gainPeak, delay = 0) {
  const ctx = ensureContext();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFrom, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterTo), start + seconds);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainPeak, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(start);
}

/** Short tick when a unit steps or is selected. */
export function playMoveTick() {
  tone(620, 520, 0.06, 'triangle', 0.08);
}

/** Solid thump for a landed hit; brighter and higher for a crit. */
export function playHit(crit = false) {
  noiseBurst(0.12, 900, 300, 0.22);
  tone(crit ? 340 : 210, 90, 0.14, 'square', 0.12);
  if (crit) tone(880, 1320, 0.12, 'triangle', 0.1, 0.03);
}

/** Airy whoosh for a miss — the sound of a shot going wide. */
export function playMissWhoosh() {
  noiseBurst(0.22, 2400, 500, 0.14);
}

/** Descending groan when a unit falls. */
export function playDeath() {
  tone(300, 60, 0.4, 'sawtooth', 0.12);
}

/** Warm chime for heal, guard and pin. */
export function playSupport() {
  tone(660, 990, 0.16, 'sine', 0.12);
}

/** Low boom for the Sapper's blast. */
export function playBlast() {
  noiseBurst(0.3, 400, 80, 0.3);
  tone(120, 40, 0.3, 'sine', 0.25);
}

/** Three-note victory jingle. */
export function playVictoryJingle() {
  tone(523, 523, 0.14, 'triangle', 0.14, 0);
  tone(659, 659, 0.14, 'triangle', 0.14, 0.14);
  tone(784, 1046, 0.28, 'triangle', 0.16, 0.28);
}

/** Two low notes for defeat. */
export function playDefeatTone() {
  tone(330, 330, 0.2, 'triangle', 0.12, 0);
  tone(262, 196, 0.35, 'triangle', 0.12, 0.2);
}
