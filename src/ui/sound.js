// Synthesized sound effects and a music loop. No audio files: everything is built with Web Audio.
let ctx = null;
let master = null, sfxBus = null, musicBus = null, comp = null;
let noiseBuf = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
    master = ctx.createGain(); master.gain.value = 0.7;
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.85;
    musicBus = ctx.createGain(); musicBus.gain.value = 0.0;
    sfxBus.connect(comp); musicBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
}

function env(g, t, a, peak, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function tone(freq, dur, type = 'square', vol = 0.3, slide = 0, when = 0, bus = sfxBus, attack = 0.004) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  env(g, t, attack, vol, dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
}
// filtered noise burst. f0 -> f1 sweeps the filter (whooshes), q sharpens it
function noise(dur, vol = 0.3, type = 'highpass', f0 = 800, f1 = 0, q = 0.7, when = 0, bus = sfxBus, attack = 0.003) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); env(g, t, attack, vol, dur);
  src.connect(f); f.connect(g); g.connect(bus); src.start(t, Math.random()); src.stop(t + dur + 0.02);
}
const thump = (f, dur, vol, when = 0) => tone(f, dur, 'sine', vol, 0.35, when);

export const sfx = {
  // a punch: sharp crack, body thump, and a longer tail the harder it lands
  hit: (dmg) => {
    const p = Math.min(1, dmg / 18);
    noise(0.05 + p * 0.05, 0.5 + p * 0.3, 'bandpass', 2400 - p * 900, 500, 0.9);
    thump(190 - p * 80, 0.12 + p * 0.14, 0.55 + p * 0.3);
    if (p > 0.45) { noise(0.22, 0.3 * p, 'lowpass', 900, 120, 0.5, 0.02); tone(70, 0.3, 'sine', 0.5 * p, 0.5, 0.01); }
    if (p > 0.8) tone(1400, 0.09, 'square', 0.12, 0.4);
  },
  bigHit: () => { noise(0.35, 0.6, 'lowpass', 1800, 90, 0.6); tone(55, 0.5, 'sine', 0.8, 0.5); tone(880, 0.12, 'sawtooth', 0.16, 0.25); },
  swing: (heavy) => noise(heavy ? 0.2 : 0.11, heavy ? 0.22 : 0.13, 'bandpass', heavy ? 500 : 900, heavy ? 2600 : 3200, 1.6, 0, sfxBus, 0.03),
  zap: () => { tone(1300, 0.09, 'sawtooth', 0.1, 0.3); noise(0.07, 0.14, 'highpass', 3500); tone(2100, 0.05, 'square', 0.05, 0.5, 0.03); },
  jump: () => { tone(300, 0.13, 'triangle', 0.22, 2.1); noise(0.08, 0.08, 'bandpass', 700, 2200, 1.2); },
  djump: () => { tone(430, 0.16, 'triangle', 0.24, 2.3); noise(0.12, 0.1, 'bandpass', 900, 3000, 1.2); },
  dash: () => noise(0.12, 0.12, 'bandpass', 1500, 500, 0.8),
  land: () => { noise(0.06, 0.2, 'lowpass', 500); thump(110, 0.08, 0.3); },
  dodge: () => noise(0.16, 0.14, 'bandpass', 2600, 800, 2),
  ledge: () => { tone(900, 0.04, 'square', 0.12); thump(160, 0.06, 0.25); },
  ko: () => {
    noise(0.9, 0.7, 'lowpass', 3000, 60, 0.5); tone(60, 0.9, 'sine', 0.9, 0.4);
    tone(1760, 0.5, 'sawtooth', 0.12, 0.12); tone(880, 0.7, 'square', 0.1, 0.1, 0.02);
    noise(0.5, 0.25, 'highpass', 5000, 0, 0.7, 0.05);
  },
  shatter: () => { noise(0.3, 0.3, 'highpass', 4200); for (let i = 0; i < 5; i++) tone(2200 + Math.random() * 2600, 0.08, 'triangle', 0.08, 0.7, 0.03 + i * 0.035); },
  pickup: () => { tone(660, 0.08, 'triangle', 0.22); tone(990, 0.1, 'triangle', 0.22, 0, 0.07); tone(1320, 0.14, 'triangle', 0.18, 0, 0.14); },
  bad: () => { tone(220, 0.25, 'square', 0.16, 0.6); tone(165, 0.3, 'square', 0.14, 0.6, 0.12); },
  email: () => { tone(880, 0.07, 'sine', 0.25); tone(1320, 0.14, 'sine', 0.25, 0, 0.09); },
  ui: () => tone(1100, 0.04, 'triangle', 0.16),
  super: () => { tone(110, 0.9, 'sawtooth', 0.22, 4); noise(0.9, 0.22, 'bandpass', 400, 5000, 1.5); tone(220, 0.9, 'square', 0.1, 4, 0.05); },
  charge: () => tone(180, 0.5, 'sawtooth', 0.06, 2.4),
  count: () => { tone(440, 0.16, 'square', 0.16); tone(220, 0.16, 'triangle', 0.2); },
  go: () => { tone(880, 0.5, 'square', 0.16); tone(1108, 0.5, 'square', 0.12); tone(1318, 0.5, 'square', 0.1); noise(0.4, 0.14, 'highpass', 5000); },
  block: () => { tone(1500, 0.05, 'sine', 0.2); noise(0.04, 0.16, 'bandpass', 3200, 0, 3); },
  cash: () => { tone(1500, 0.05, 'square', 0.1); tone(2000, 0.08, 'square', 0.1, 0, 0.05); },
  ope: () => { tone(500, 0.08, 'sine', 0.25, 1.4); tone(420, 0.12, 'sine', 0.25, 0.8, 0.09); },
  win: () => { [523, 659, 784, 1046].forEach((f, i) => { tone(f, 0.22, 'square', 0.14, 0, i * 0.12); tone(f / 2, 0.22, 'triangle', 0.18, 0, i * 0.12); }); tone(1046, 0.7, 'square', 0.14, 0, 0.5); tone(784, 0.7, 'triangle', 0.16, 0, 0.5); },
};

// ---------------- music: a driving loop, scheduled a little ahead of the clock ----------------
const BPM = 132, STEP = 60 / BPM / 4;
// A minor groove. Notes are semitones from A1.
const BASS = [0, 0, 12, 0, 0, 10, 0, 12, 3, 3, 15, 3, 5, 5, 17, 7];
const CHORDS = [[12, 15, 19], [12, 15, 19], [15, 19, 22], [17, 20, 24]];
const LEAD = [24, -1, 27, -1, 31, -1, 27, 24, -1, 22, -1, 24, 27, -1, 29, -1, 31, -1, 34, -1, 31, -1, 27, 24, -1, 22, 24, -1, 19, -1, 22, -1];
const hz = (n) => 55 * Math.pow(2, n / 12);
let music = { on: false, step: 0, next: 0, timer: null, intense: 0 };

function schedule() {
  if (!ctx || !music.on) return;
  while (music.next < ctx.currentTime + 0.15) {
    const s = music.step, t = music.next - ctx.currentTime, b = s % 16, bar = Math.floor(s / 16) % 4;
    // drums
    if (b % 4 === 0) { tone(120, 0.14, 'sine', 0.7, 0.3, t, musicBus); }
    if (b % 8 === 4) { noise(0.12, 0.34, 'bandpass', 1800, 0, 0.8, t, musicBus); tone(190, 0.08, 'triangle', 0.2, 0.6, t, musicBus); }
    noise(0.03, b % 2 ? 0.07 : 0.13, 'highpass', 7000, 0, 0.7, t, musicBus);
    // bass
    const bn = BASS[b] + (bar === 2 ? 3 : bar === 3 ? 5 : 0) - (bar >= 2 ? 0 : 0);
    if (b % 2 === 0 || b === 15) tone(hz(bn), STEP * 1.6, 'sawtooth', 0.2, 0, t, musicBus, 0.006);
    // chord stabs
    if (b === 2 || b === 7 || b === 10) for (const n of CHORDS[bar]) tone(hz(n + 12), STEP * 1.2, 'square', 0.035, 0, t, musicBus);
    // lead, every other four bars
    if (Math.floor(s / 64) % 2 === 1 || music.intense) {
      const ln = LEAD[s % 32];
      if (ln >= 0) tone(hz(ln + 12), STEP * 1.8, 'triangle', 0.1, 0, t, musicBus, 0.01);
    }
    music.step++; music.next += STEP;
  }
}
export function startMusic() {
  if (!ctx || music.on) return;
  music.on = true; music.step = 0; music.next = ctx.currentTime + 0.05;
  musicBus.gain.cancelScheduledValues(ctx.currentTime);
  musicBus.gain.setValueAtTime(0.0001, ctx.currentTime); musicBus.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.4);
  music.timer = setInterval(schedule, 50);
}
export function stopMusic() {
  if (!ctx || !music.on) return;
  music.on = false; clearInterval(music.timer);
  musicBus.gain.cancelScheduledValues(ctx.currentTime);
  musicBus.gain.setValueAtTime(musicBus.gain.value, ctx.currentTime); musicBus.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
}
export function musicIntense(v) { music.intense = v ? 1 : 0; }
export function setMusicVolume(v) { if (musicBus && music.on) musicBus.gain.setTargetAtTime(v, ctx.currentTime, 0.1); }
