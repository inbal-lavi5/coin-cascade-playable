import { describe, it, expect } from 'vitest';
import { World, TABLE, pusherAt } from '../src/sim/physics';

describe('pusher', () => {
  it('moves between its limits', () => {
    expect(pusherAt(0).front).toBeCloseTo(3);
    expect(pusherAt(1.2).front).toBeCloseTo(5.4);
  });
});

describe('world', () => {
  it('keeps coins on the table and in front of the pusher', () => {
    const w = new World();
    for (let i = 0; i < 30; i++) w.add(-4 + (i % 8), 6 + Math.floor(i / 8));
    for (let i = 0; i < 300; i++) w.step(1 / 60);
    for (const d of w.discs.filter(d => !d.fallen)) {
      expect(Math.abs(d.x)).toBeLessThanOrEqual(TABLE.W / 2);
      expect(d.y).toBeGreaterThanOrEqual(w.pusher.front + d.r - 0.05);
    }
  });

  it('separates overlapping coins', () => {
    const w = new World();
    const a = w.add(0, 8), b = w.add(0.1, 8);
    for (let i = 0; i < 10; i++) w.step(1 / 60);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r - 0.05);
  });

  it('reports coins that slide off the front edge', () => {
    const w = new World();
    let fell = 0;
    w.onFall = () => fell++;
    const d = w.add(0, TABLE.L - 0.2);
    d.vy = 5;
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    expect(fell).toBe(1);
  });
});
