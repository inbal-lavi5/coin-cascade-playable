// The starting layout of the table. Shared by the game and by the tuning script so both see the same board.
import { World, TABLE, Disc } from './physics';

export interface Board { world: World; tower: Disc }

/** Small seeded random so the opening frame always looks the same (important for an ad's first second). */
export function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function makeBoard(seed = 7): Board {
  const world = new World();
  const rand = rng(seed);
  const { W, L } = TABLE;
  // A packed field of coins, densest near the front so the edge looks "about to spill".
  for (let row = 0; row < 7; row++) {
    const y = 6.2 + row * 1.08;
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + 0.7 + i * ((W - 1.4) / (n - 1)) + (rand() - 0.5) * 0.3 + (row % 2) * 0.35;
      if (y > L - 1.3 && Math.abs(x) < 1.8) continue; // leave room for the tower
      world.add(Math.max(-4.4, Math.min(4.4, x)), y + (rand() - 0.5) * 0.25);
    }
  }
  // A few loose coins right at the lip: the first taps spill them, so the player wins something early.
  for (const x of [-3.9, -2.8, 2.9, 3.9]) world.add(x + (rand() - 0.5) * 0.3, L - 0.6);
  // Sprinkle a few gems through the field for colour and bigger rewards.
  const coins = world.discs.filter(d => d.kind === 'coin');
  for (let i = 0; i < 6; i++) coins[Math.floor(rand() * coins.length)].gem = true;
  const tower = world.add(0.2, L - 1.0, 'tower');
  // Let the pile settle so overlaps are gone before the first frame.
  for (let i = 0; i < 60; i++) world.step(0);
  world.time = 0;
  return { world, tower };
}
