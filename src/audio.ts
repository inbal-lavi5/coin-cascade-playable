// All sounds are synthesized with Web Audio: no audio files, tiny size, and it respects the iOS mute switch
// (ad networks require Web Audio as the main sound path for exactly that reason).

let ctx: AudioContext | null = null;
let master: GainNode;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function setAudioPaused(paused: boolean) {
  if (!ctx) return;
  if (paused) ctx.suspend(); else ctx.resume();
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number, bend = 1) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * bend, start + dur);
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function noise(start: number, dur: number, vol: number, from: number, to: number) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(from, start);
  f.frequency.exponentialRampToValueAtTime(to, start + dur);
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(start);
}

/** Metallic "clink": a few inharmonic partials that die fast, slightly varied each time. */
export function clink(intensity = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const base = 2200 + Math.random() * 900;
  for (const [ratio, v] of [[1, 0.18], [1.48, 0.12], [2.27, 0.08], [3.1, 0.05]] as const) {
    tone(base * ratio, t, 0.09 + Math.random() * 0.08, 'sine', v * intensity);
  }
}

/** Coin landing on the table: a soft thud under the clink. */
export function drop() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(180, t, 0.12, 'triangle', 0.25, 0.5);
  clink(0.8);
}

/** Small win when a single coin falls off the edge. */
export function smallWin() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(1320, t, 0.12, 'square', 0.05);
  tone(1760, t + 0.06, 0.16, 'square', 0.05);
}

/** The tower collapses: rumble + a shower of clinks. */
export function collapse() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(70, t, 0.9, 'sine', 0.6, 0.5);
  noise(t, 1.2, 0.5, 3000, 200);
  for (let i = 0; i < 26; i++) setTimeout(() => clink(0.6 + Math.random() * 0.4), i * 45 + Math.random() * 40);
}

/** Rising fanfare for the big win. */
export function fanfare() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  notes.forEach((f, i) => {
    tone(f, t + i * 0.09, 0.5, 'triangle', 0.18);
    tone(f / 2, t + i * 0.09, 0.4, 'sawtooth', 0.04);
  });
  [1046.5, 1318.5, 1568].forEach(f => tone(f, t + 0.5, 1.4, 'triangle', 0.12));
}

/** Short tick for the win counter. */
export function tick() {
  if (!ctx) return;
  tone(2600 + Math.random() * 300, ctx.currentTime, 0.03, 'square', 0.025);
}

export function ctaPop() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(880, t, 0.15, 'triangle', 0.2, 1.5);
}

/** Air whoosh as a coin drops in. */
export function whoosh() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * 0.25);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.Q.value = 2;
  f.frequency.setValueAtTime(600, t);
  f.frequency.exponentialRampToValueAtTime(3500, t + 0.22);
  const g = ctx.createGain(); g.gain.value = 0.12;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

/** Wooden creak: the tower is about to go. */
export function creak() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(95, t, 0.5, 'sawtooth', 0.08, 0.7);
  tone(140, t + 0.12, 0.4, 'sawtooth', 0.05, 0.8);
}

/** Heavy impact for the tower hitting the tray. */
export function boom() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(55, t, 1.1, 'sine', 0.8, 0.45);
  tone(110, t, 0.4, 'triangle', 0.3, 0.5);
  noise(t, 0.6, 0.6, 1800, 120);
}

/** Bright chime for a gem. */
export function gem() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [1568, 2093, 2637].forEach((f, i) => tone(f, t + i * 0.05, 0.5, 'sine', 0.12));
}

/** Heartbeat thump used during the slow-motion moment. */
export function heartbeat() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(60, t, 0.18, 'sine', 0.6, 0.6);
  tone(55, t + 0.2, 0.2, 'sine', 0.45, 0.6);
}

/** Coin landing in the tray pile: quieter clink with a little "chunk". */
export function pileClink() {
  if (!ctx) return;
  tone(300 + Math.random() * 80, ctx.currentTime, 0.05, 'triangle', 0.06, 0.6);
  clink(0.35);
}
