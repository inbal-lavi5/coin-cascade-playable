// Side-view peg board ("Peg Board" variant). Pure simulation, no drawing, so it can be tested.
// Board units: x from -5 to 5, y from 0 (top) to 14 (bin floor). Gravity pulls +y.

export const BOARD = { W: 10, H: 14, binTop: 12.4 };
export const BINS = [2, 5, 0, 5, 2]; // 0 marks the jackpot bin (centre)

export interface Peg { x: number; y: number; r: number; lit: number }
export interface Ball { id: number; x: number; y: number; vx: number; vy: number; r: number; done: boolean; steer: number }

export function makePegs(): Peg[] {
  const pegs: Peg[] = [];
  const rows = 9;
  for (let row = 0; row < rows; row++) {
    const n = row % 2 ? 8 : 9;
    const y = 2.2 + row * 1.05;
    for (let i = 0; i < n; i++) {
      const x = -4 + i * 1 + (row % 2 ? 0.5 : 0);
      pegs.push({ x, y, r: 0.13, lit: 0 });
    }
  }
  return pegs;
}

/** x position of each divider between bins */
export function dividers(): number[] {
  const w = BOARD.W / BINS.length;
  return Array.from({ length: BINS.length - 1 }, (_, i) => -BOARD.W / 2 + w * (i + 1));
}

export function binAt(x: number): number {
  const w = BOARD.W / BINS.length;
  return Math.max(0, Math.min(BINS.length - 1, Math.floor((x + BOARD.W / 2) / w)));
}

export class PlinkoSim {
  pegs = makePegs();
  balls: Ball[] = [];
  private id = 1;
  onPeg: (p: Peg, b: Ball, row: number) => void = () => {};
  onBin: (bin: number, b: Ball) => void = () => {};

  /** steer: 0..1, how strongly this ball is guided toward the jackpot (an ad must deliver its big moment). */
  drop(x: number, steer = 0): Ball {
    const b: Ball = { id: this.id++, x: Math.max(-4.4, Math.min(4.4, x)), y: 0.6, vx: (Math.random() - 0.5) * 0.4, vy: 0, r: 0.3, done: false, steer };
    this.balls.push(b);
    return b;
  }

  step(dt: number) {
    const g = 70;
    const divs = dividers();
    for (const b of this.balls) {
      if (b.done) continue;
      b.vy += g * dt;
      // guidance: a gentle pull toward the centre, stronger lower down
      if (b.steer > 0) {
        const k = b.y > 8.5 ? 30 : 9;
        b.vx += (-b.x) * b.steer * k * dt;
        b.vx *= Math.exp(-b.steer * (b.y > 8.5 ? 4 : 1.5) * dt);
      }
      b.vx *= Math.exp(-0.4 * dt);
      b.vx = Math.max(-4, Math.min(4, b.vx));
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      for (let i = 0; i < this.pegs.length; i++) {
        const p = this.pegs[i];
        const dx = b.x - p.x, dy = b.y - p.y, min = b.r + p.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d;
        b.x = p.x + nx * min; b.y = p.y + ny * min;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 1.3 * vn * nx; b.vy -= 1.3 * vn * ny;          // restitution 0.3: soft bounces, steady fall
          b.vx += (Math.random() - 0.5) * 0.6;                     // a little chaos
          if (Math.abs(nx) < 0.15) b.vx += Math.random() < 0.5 ? -1 : 1; // never balance on top of a peg
          if (p.lit <= 0) this.onPeg(p, b, Math.floor(i / 8.5));
          p.lit = 1;
        }
      }
      // side walls
      const lim = BOARD.W / 2 - b.r;
      if (b.x < -lim) { b.x = -lim; b.vx = Math.abs(b.vx) * 0.5; }
      if (b.x > lim) { b.x = lim; b.vx = -Math.abs(b.vx) * 0.5; }
      // bin dividers
      if (b.y > BOARD.binTop) {
        for (const dx of divs) {
          if (Math.abs(b.x - dx) < b.r + 0.06) { b.x = dx + Math.sign(b.x - dx || 1) * (b.r + 0.06); b.vx *= -0.4; }
        }
      }
      if (b.y > BOARD.H - b.r) { b.done = true; b.y = BOARD.H - b.r; this.onBin(binAt(b.x), b); }
    }
    for (const p of this.pegs) p.lit = Math.max(0, p.lit - dt * 3);
  }
}
