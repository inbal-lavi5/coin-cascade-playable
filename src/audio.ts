// All sounds are synthesized with Web Audio: no audio files, tiny size, and it respects the iOS mute switch
// (ad networks require Web Audio as the main sound path for exactly that reason).

let ctx: AudioContext | null = null;
let master: GainNode;
let verb: GainNode;      // send to a generated reverb, for the big moments
let musicBus: GainNode;  // background music, ducked under the big win

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    // Reverb: an impulse response made of decaying noise (no audio files needed).
    const conv = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    conv.buffer = ir;
    verb = ctx.createGain(); verb.gain.value = 0.35;
    verb.connect(conv).connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.5;
    musicBus.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function setAudioPaused(paused: boolean) {
  if (!ctx) return;
  if (paused) ctx.suspend(); else ctx.resume();
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number, bend = 1, out?: AudioNode, wet = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * bend, start + dur);
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  g.connect(out ?? master);
  if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(verb); }
  o.connect(g);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function noise(start: number, dur: number, vol: number, from: number, to: number, type: BiquadFilterType = 'lowpass', out?: AudioNode) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, start);
  f.frequency.exponentialRampToValueAtTime(to, start + dur);
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(out ?? master);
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
  if (world === 'sea') bloop();
}

/** Bubble "bloop" for the underwater world. */
export function bloop() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(320 + Math.random() * 120, t, 0.14, 'sine', 0.22, 2.6, undefined, 0.3);
}

/** A peg being hit on the peg board: notes climb a pentatonic scale as the coin falls. */
export function ping(row: number) {
  if (!ctx) return;
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];
  const f = scale[Math.max(0, Math.min(scale.length - 1, row))];
  tone(f, ctx.currentTime, 0.18, 'triangle', 0.09, 1, undefined, 0.25);
  tone(f * 2, ctx.currentTime, 0.08, 'sine', 0.04);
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


// ---------------------------------------------------------------------------
// Big-moment sounds
// ---------------------------------------------------------------------------

/** Rising tension sweep for the slow-motion moment, timed to end on the impact. */
export function riser(dur = 0.55) {
  if (!ctx) return;
  const t = ctx.currentTime;
  noise(t, dur, 0.5, 400, 9000, 'bandpass');
  tone(110, t, dur, 'sawtooth', 0.12, 4, undefined, 0.3);
  tone(165, t, dur, 'sawtooth', 0.08, 4, undefined, 0.3);
}

/** Crash cymbal: bright noise with a long tail. */
export function crash(vol = 0.35) {
  if (!ctx) return;
  const t = ctx.currentTime;
  noise(t, 1.8, vol, 9000, 3000, 'highpass');
  const w = ctx.createGain(); w.gain.value = 1;
  noise(t, 1.8, vol * 0.6, 8000, 2500, 'highpass', verb);
}

/** Brassy stinger chord for each win tier; tier 0, 1, 2 climb in pitch. */
export function stinger(tier: number) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const root = [261.63, 329.63, 392][tier] ?? 392;
  for (const r of [1, 1.26, 1.5, 2]) {
    const f = root * r;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f * 1.006;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(400, t); lp.frequency.exponentialRampToValueAtTime(4200, t + 0.12); lp.frequency.exponentialRampToValueAtTime(1200, t + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(master);
    if (world === 'sea') { o.type = 'triangle'; o2.type = 'triangle'; }
    const w = ctx.createGain(); w.gain.value = 0.6; g.connect(w).connect(verb);
    o.start(t); o2.start(t); o.stop(t + 1.5); o2.stop(t + 1.5);
  }
  tone(root / 4, t, 0.8, 'sine', 0.5, 0.5);
  crash(0.25 + tier * 0.08);
}

/** Cannon shot: low thump plus a burst of air. */
export function cannon() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(90, t, 0.25, 'sine', 0.7, 0.4);
  noise(t, 0.3, 0.5, 2500, 300);
}

/** Continuous sand pour: returns a stop function. */
export function pour(): () => void {
  if (!ctx) return () => {};
  const c = ctx;
  const len = c.sampleRate * 2;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.7;
  const g = c.createGain(); g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.18, c.currentTime + 0.2);
  src.connect(f).connect(g).connect(master);
  src.start();
  return () => { g.gain.linearRampToValueAtTime(0, c.currentTime + 0.3); src.stop(c.currentTime + 0.35); };
}

// ---------------------------------------------------------------------------
// Background music: a small step sequencer (kick, hats, bass, plucked arpeggio)
// ---------------------------------------------------------------------------
let musicTimer = 0;
let world: 'casino' | 'sea' = 'casino';
let muted = false;

export function setWorld(w: 'casino' | 'sea') { world = w; }

/** Mute button: silences everything (music and effects) without stopping the game. */
export function setMuted(m: boolean) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.03);
}
export function isMuted() { return muted; }

/** Underwater music: soft pads, a marimba-like pattern and a shaker, no hard kick. */
function scheduleSea(s16: number, chord: number[], t: number) {
  if (s16 === 0) chord.forEach(f => tone(f / 2, t, 2.2, 'sine', party ? 0.07 : 0.05, 1, musicBus, 0.5));
  if (s16 % 4 === 0) tone(70, t, 0.3, 'sine', party ? 0.35 : 0.2, 0.6, musicBus);
  if (s16 % 2 === 1) noise(t, 0.05, party ? 0.1 : 0.06, 6000, 4000, 'bandpass', musicBus);
  const pattern = [0, 2, 1, 2, 0, 1, 2, 1];
  if (s16 % 2 === 0) tone(chord[pattern[s16 / 2]] * 2, t, 0.35, 'triangle', party ? 0.09 : 0.06, 1, musicBus, 0.35);
}
let nextNote = 0;
let step = 0;
let party = false;
const BPM = { casino: 118, sea: 92 };
// casino: C - Am - F - G (bright). sea: Am - F - C - Em (dreamy).
const CHORDS = {
  casino: [[261.63, 329.63, 392], [220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66]],
  sea: [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [164.81, 196, 246.94]],
};

function scheduleStep(i: number, t: number) {
  const bar = Math.floor(i / 16) % 4, s16 = i % 16;
  const chord = CHORDS[world][bar];
  if (world === 'sea') { scheduleSea(s16, chord, t); return; }
  // kick on every beat
  if (s16 % 4 === 0) tone(120, t, 0.22, 'sine', party ? 0.55 : 0.4, 0.35, musicBus);
  // clap on 2 and 4 when partying
  if (party && (s16 === 4 || s16 === 12)) noise(t, 0.15, 0.25, 3000, 1200, 'bandpass', musicBus);
  // offbeat hats
  if (s16 % 4 === 2 || (party && s16 % 2 === 1)) noise(t, 0.04, 0.12, 9000, 7000, 'highpass', musicBus);
  // bass on the 1 and the "and" of 3
  if (s16 === 0 || s16 === 10) tone(chord[0] / 4, t, 0.3, 'triangle', 0.3, 1, musicBus);
  // pluck arpeggio
  if (s16 % 2 === 0) {
    const n = chord[(s16 / 2) % 3] * (s16 >= 8 ? 2 : 1);
    tone(n * 2, t, 0.16, 'square', party ? 0.04 : 0.025, 1, musicBus, 0.15);
  }
}

export function startMusic() {
  if (!ctx || musicTimer) return;
  nextNote = ctx.currentTime + 0.05;
  musicTimer = window.setInterval(() => {
    if (!ctx || ctx.state !== 'running') return;
    const spb = 60 / BPM[world] / 4;
    while (nextNote < ctx.currentTime + 0.12) { scheduleStep(step++, nextNote); nextNote += spb; }
  }, 25);
}

/** Switch the music to its louder, busier "party" version for the big win. */
export function setParty(on: boolean) { party = on; }

/** Duck the music briefly (for the impact) and bring it back. */
export function duckMusic(depth = 0.1, back = 1.2) {
  if (!ctx) return;
  const t = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setValueAtTime(depth, t);
  musicBus.gain.linearRampToValueAtTime(0.6, t + back);
}
