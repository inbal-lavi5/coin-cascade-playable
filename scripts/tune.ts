// Simulates a player tapping, to tune how long the tower takes to fall.
import { makeBoard, rng } from '../src/scenario';
import { TABLE } from '../src/physics';
for (const tapEvery of [0.5, 0.8, 1.2]) {
  const res: string[] = [];
  for (let seed = 1; seed <= 5; seed++) {
    const { world, tower } = makeBoard();
    const r = rng(seed);
    let fallen = 0, t = 0, next = 0.6, taps = 0, towerAt = -1;
    world.onFall = d => { if (d.kind === 'tower') towerAt = t; else fallen++; };
    while (t < 40 && towerAt < 0) {
      if (t >= next) { const p = world.pusher.front; world.add((r() - 0.5) * 6, p + 0.7); taps++; tower.vy += 0.5; next += tapEvery; }
      world.step(1 / 60); t += 1 / 60;
    }
    res.push(`${towerAt.toFixed(1)}s/${taps}taps/${fallen}c ty=${tower.y.toFixed(2)}`);
  }
  console.log(tapEvery, res.join(' | '));
}
console.log('L', TABLE.L);
