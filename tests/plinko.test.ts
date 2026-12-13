import { describe, it, expect, vi, afterEach } from 'vitest';
import { PlinkoSim, BINS, binAt } from '../src/sim/plinkoSim';
import { rng } from '../src/sim/scenario';

// The board adds a little random chaos on each peg hit. Seed it so the tests give the same result every run.
afterEach(() => vi.restoreAllMocks());

describe('plinko', () => {
  it('every dropped ball lands in a bin', () => {
    const sim = new PlinkoSim();
    const landed: number[] = [];
    sim.onBin = bin => landed.push(bin);
    for (let i = 0; i < 20; i++) sim.drop(-4 + (i % 9));
    for (let t = 0; t < 600; t++) sim.step(1 / 60);
    expect(landed.length).toBe(20);
    landed.forEach(b => expect(b).toBeGreaterThanOrEqual(0));
    landed.forEach(b => expect(b).toBeLessThan(BINS.length));
  });

  it('a fully guided ball reaches the jackpot bin', () => {
    vi.spyOn(Math, 'random').mockImplementation(rng(7));
    let hits = 0;
    for (let k = 0; k < 20; k++) {
      const sim = new PlinkoSim();
      sim.onBin = bin => { if (BINS[bin] === 0) hits++; };
      sim.drop(k % 2 ? -3.5 : 3.5, 1);
      for (let t = 0; t < 600; t++) sim.step(1 / 60);
    }
    expect(hits).toBeGreaterThanOrEqual(18);
  });

  it('maps x to bins', () => {
    expect(binAt(-4.9)).toBe(0);
    expect(binAt(0)).toBe(2);
    expect(binAt(4.9)).toBe(4);
  });
});
