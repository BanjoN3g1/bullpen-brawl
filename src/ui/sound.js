// Tiny synthesized sound effects, no audio files needed.
let ctx = null;
let master = null;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.35; master.connect(ctx.destination);
  } catch (e) { ctx = null; }
}
function tone(freq, dur, type = 'square', vol = 0.3, slide = 0) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
}
function noise(dur, vol = 0.3, hp = 800) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master); src.start(t);
}
export const sfx = {
  hit: (dmg) => { noise(0.08 + dmg * 0.006, 0.25 + dmg * 0.02, 600); tone(180 - dmg * 4, 0.12, 'square', 0.15, 0.5); },
  zap: () => { tone(900, 0.1, 'sawtooth', 0.12, 0.3); noise(0.06, 0.12, 3000); },
  jump: () => tone(330, 0.12, 'triangle', 0.2, 1.8),
  land: () => noise(0.05, 0.1, 300),
  ko: () => { noise(0.6, 0.4, 200); tone(120, 0.6, 'sawtooth', 0.3, 0.25); },
  shatter: () => { noise(0.35, 0.35, 2500); },
  pickup: () => { tone(660, 0.08, 'triangle', 0.2); setTimeout(() => tone(990, 0.1, 'triangle', 0.2), 70); },
  bad: () => { tone(220, 0.25, 'square', 0.2, 0.6); },
  email: () => { tone(880, 0.07, 'sine', 0.25); setTimeout(() => tone(1320, 0.12, 'sine', 0.25), 90); },
  super: () => { tone(110, 0.8, 'sawtooth', 0.25, 4); noise(0.8, 0.2, 1000); },
  count: () => tone(520, 0.15, 'square', 0.2),
  go: () => { tone(780, 0.3, 'square', 0.25); tone(1040, 0.3, 'square', 0.15); },
  block: () => tone(1200, 0.05, 'sine', 0.15),
  cash: () => { tone(1500, 0.05, 'square', 0.12); setTimeout(() => tone(2000, 0.08, 'square', 0.12), 50); },
  ope: () => { tone(500, 0.08, 'sine', 0.25, 1.4); setTimeout(() => tone(420, 0.12, 'sine', 0.25, 0.8), 90); },
};
