// Ember Banner — all sound is synthesized with WebAudio: sword swings, bow
// shots, fire, healing chimes and little victory/defeat stings. No audio files.
let ctx = null;
let muted = false;

function ensureCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function tone(freq, dur, { type = 'sine', gain = 0.16, slide = 0, delay = 0 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, { gain = 0.14, freq = 1200, delay = 0 } = {}) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, { type: 'triangle', gain: 0.08 }); },
  move() { noise(0.08, { gain: 0.05, freq: 500 }); },
  confirm() { tone(523, 0.09, { type: 'triangle' }); tone(784, 0.12, { type: 'triangle', delay: 0.07 }); },
  cancel() { tone(330, 0.09, { type: 'triangle', gain: 0.1 }); },
  sword() { noise(0.16, { gain: 0.18, freq: 2600 }); tone(180, 0.12, { type: 'sawtooth', gain: 0.06, slide: -90 }); },
  bow() { noise(0.12, { gain: 0.12, freq: 1800 }); tone(880, 0.14, { type: 'sine', gain: 0.07, slide: -420 }); },
  fire() { noise(0.4, { gain: 0.2, freq: 700 }); tone(140, 0.35, { type: 'sawtooth', gain: 0.08, slide: 160 }); },
  heal() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, { type: 'sine', gain: 0.09, delay: i * 0.08 })); },
  hit() { noise(0.14, { gain: 0.2, freq: 900 }); tone(110, 0.16, { type: 'square', gain: 0.1, slide: -50 }); },
  crit() { tone(1180, 0.2, { type: 'square', gain: 0.1, slide: 500 }); noise(0.25, { gain: 0.22, freq: 3200 }); },
  miss() { noise(0.18, { gain: 0.08, freq: 2400 }); },
  death() { tone(392, 0.3, { type: 'triangle', gain: 0.12, slide: -220 }); },
  banner() { tone(196, 0.25, { type: 'sawtooth', gain: 0.07 }); tone(294, 0.3, { type: 'sawtooth', gain: 0.07, delay: 0.12 }); },
  victory() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.34, { type: 'triangle', gain: 0.13, delay: i * 0.16 })); },
  defeat() { [392, 370, 349, 311].forEach((f, i) => tone(f, 0.45, { type: 'triangle', gain: 0.12, delay: i * 0.24 })); },
  // Status-effect voices: a dry crackle for burning ticks, a soft
  // chime when a target is marked, a warm swell for inspiration.
  burning() { noise(0.3, { gain: 0.1, freq: 1100 }); tone(220, 0.25, { type: 'sawtooth', gain: 0.04, slide: -80 }); },
  marked() { tone(1568, 0.16, { type: 'sine', gain: 0.08 }); tone(2093, 0.2, { type: 'sine', gain: 0.06, delay: 0.09 }); },
  inspired() { [659, 880, 1318].forEach((f, i) => tone(f, 0.3, { type: 'triangle', gain: 0.07, delay: i * 0.1 })); },
  threat() { tone(440, 0.1, { type: 'square', gain: 0.05 }); tone(440, 0.1, { type: 'square', gain: 0.05, delay: 0.14 }); },
};

// ---------------------------------------------------------------------------
// Procedural score. A slow ember-lit loop in D minor: a low drone root,
// a sparse plucked melody that never quite repeats the same bar twice,
// and a soft war-drum heartbeat under battle. Everything is scheduled
// a bar ahead with lookahead so timing never drifts, volume stays far
// under the effects, and muting stops the scheduler outright. The
// title screen gets the melody alone; battle adds the drum.
// ---------------------------------------------------------------------------
const SCALE = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46];
const BASS_LINE = [73.42, 73.42, 87.31, 65.41];
let musicTimer = null;
let musicBar = 0;
let musicMode = 'title';

function pluck(freq, when, gainValue) {
  const ac = ctx;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, when);
  g.gain.setValueAtTime(gainValue, when);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 1.4);
  osc.connect(g).connect(ac.destination);
  osc.start(when);
  osc.stop(when + 1.5);
}

function drum(when, gainValue) {
  const ac = ctx;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(96, when);
  osc.frequency.exponentialRampToValueAtTime(48, when + 0.22);
  g.gain.setValueAtTime(gainValue, when);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.3);
  osc.connect(g).connect(ac.destination);
  osc.start(when);
  osc.stop(when + 0.35);
}

function scheduleBar() {
  if (muted || !ctx) return;
  const barStart = ctx.currentTime + 0.08;
  const beat = 0.62;
  // Drone root for the whole bar, quiet enough to feel, not hear.
  pluck(BASS_LINE[musicBar % BASS_LINE.length] * 2, barStart, 0.035);
  // Melody: a seeded-feeling walk over the scale. The pattern is
  // derived from the bar number so consecutive bars differ but the
  // loop stays musical instead of random.
  const steps = [0, 2, 4, 3, 5, 4, 2, 1];
  for (let i = 0; i < steps.length; i++) {
    if ((musicBar + i) % 3 === 2) continue; // breathing room
    const degree = steps[(i + musicBar) % steps.length];
    pluck(SCALE[degree], barStart + i * beat * 0.5, 0.028);
  }
  if (musicMode === 'battle') {
    drum(barStart, 0.11);
    drum(barStart + beat * 2, 0.08);
    drum(barStart + beat * 3.5, 0.06);
  }
  musicBar += 1;
}

export function startMusic(mode = 'title') {
  musicMode = mode;
  if (muted) return;
  const ac = ensureCtx();
  if (!ac || musicTimer) return;
  scheduleBar();
  musicTimer = setInterval(scheduleBar, 2480);
}

export function setMusicMode(mode) {
  musicMode = mode;
}

export function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
}
