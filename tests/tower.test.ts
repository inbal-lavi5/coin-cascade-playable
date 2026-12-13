// The ad's pacing: a player who keeps tapping should topple the tower within a handful of taps.
// Mirrors the assist in Game.dropCoinAt (tower.vy += 7 / tapsToCollapse * 0.75 per tap).
import { describe, expect, it } from 'vitest';
import { makeBoard, rng } from '../src/sim/scenario';
import { variants } from '../src/config';

function tapsToFall(tapsToCollapse: number, seed: number, tapEvery = 0.6) {
  const { world, tower } = makeBoard();
  const r = rng(seed);
  let t = 0, next = 0.5, taps = 0, fell = false;
  world.onFall = d => { if (d.kind === 'tower') fell = true; };
  while (t < 30 && !fell) {
    if (t >= next) {
      world.add((r() - 0.5) * 6, world.pusher.front + 0.75);
      tower.vy += (7 / Math.max(3, tapsToCollapse)) * 0.75;
      taps++; next += tapEvery;
    }
    world.step(1 / 120); t += 1 / 120;
  }
  return fell ? taps : Infinity;
}

describe('tower pacing', () => {
  it('falls within 4 to 8 taps (design target: 6) for the tap variants', () => {
    for (const v of [variants.base, variants.environment]) {
      for (let seed = 1; seed <= 5; seed++) {
        const n = tapsToFall(v.tapsToCollapse, seed);
        expect(n).toBeGreaterThanOrEqual(4);
        expect(n).toBeLessThanOrEqual(8);
      }
    }
  });
});
