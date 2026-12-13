// Tiny top-down disc physics for the coin pusher.
// Table units: x runs from -W/2 to W/2 (left to right), y runs from 0 (back wall) to L (front edge).
// Coins are discs that slide on the table with heavy friction; the pusher is a wall that moves back and forth.

export const TABLE = { W: 10, L: 14 };

export interface Disc {
  id: number;
  x: number; y: number;
  vx: number; vy: number;
  r: number;
  mass: number;
  kind: 'coin' | 'tower';
  gem?: boolean;          // a coloured gem: looks different and is worth more
  fallen: boolean;
}

export interface PusherState { front: number; vel: number }

/** Pusher front edge position over time: eases between `min` and `max` with period `T` seconds. */
export function pusherAt(t: number, min = 3, max = 5.4, T = 2.4): PusherState {
  const w = (2 * Math.PI) / T;
  const a = (max - min) / 2;
  return { front: min + a * (1 - Math.cos(w * t)), vel: a * w * Math.sin(w * t) };
}

export class World {
  discs: Disc[] = [];
  time = 0;
  pusher: PusherState = pusherAt(0);
  private nextId = 1;
  /** Called once per disc when it slides past the front edge. */
  onFall: (d: Disc) => void = () => {};

  add(x: number, y: number, kind: Disc['kind'] = 'coin'): Disc {
    const big = kind === 'tower';
    const d: Disc = { id: this.nextId++, x, y, vx: 0, vy: 0, r: big ? 1.15 : 0.55, mass: big ? 7 : 1, kind, fallen: false };
    this.discs.push(d);
    return d;
  }

  step(dt: number) {
    this.time += dt;
    this.pusher = pusherAt(this.time);
    const { W, L } = TABLE;
    const drag = Math.exp(-6 * dt); // table friction
    const live = this.discs.filter(d => !d.fallen);

    for (const d of live) {
      d.vx *= drag; d.vy *= drag;
      d.x += d.vx * dt; d.y += d.vy * dt;
    }

    for (let it = 0; it < 6; it++) {
      // Pusher wall: nothing may sit behind its front edge.
      for (const d of live) {
        const minY = this.pusher.front + d.r;
        if (d.y < minY) {
          d.y = minY;
          if (this.pusher.vel > 0) d.vy = Math.max(d.vy, this.pusher.vel);
        }
      }
      // Disc against disc: separate overlaps, weighted by mass.
      for (let i = 0; i < live.length; i++) {
        const a = live[i];
        for (let j = i + 1; j < live.length; j++) {
          const b = live[j];
          let dx = b.x - a.x, dy = b.y - a.y;
          const min = a.r + b.r;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          let dist = Math.sqrt(d2);
          if (dist < 1e-6) { dx = 0.01; dy = 0; dist = 0.01; }
          const nx = dx / dist, ny = dy / dist;
          const push = min - dist;
          const ia = 1 / a.mass, ib = 1 / b.mass, sum = ia + ib;
          a.x -= nx * push * ia / sum; a.y -= ny * push * ia / sum;
          b.x += nx * push * ib / sum; b.y += ny * push * ib / sum;
          // Inelastic: remove approaching velocity along the normal.
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            const j2 = -rel / sum;
            a.vx -= nx * j2 * ia; a.vy -= ny * j2 * ia;
            b.vx += nx * j2 * ib; b.vy += ny * j2 * ib;
          }
        }
      }
      // Side walls.
      for (const d of live) {
        const lim = W / 2 - d.r;
        if (d.x < -lim) { d.x = -lim; d.vx = Math.abs(d.vx) * 0.2; }
        if (d.x > lim) { d.x = lim; d.vx = -Math.abs(d.vx) * 0.2; }
      }
    }

    // Front edge: a disc falls once its centre passes the lip.
    for (const d of live) {
      if (d.y > L) { d.fallen = true; this.onFall(d); }
    }
  }
}
