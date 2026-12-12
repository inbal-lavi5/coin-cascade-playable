# Coin Cascade: playable ad

A playable-ad showcase: an original coin pusher mini game, built to the real ad-network rules.

- One base ad that will branch into three variants: new environment, new mechanic, new mini game.
- Ships as **one self-contained `index.html`** (all code, fonts and art inlined), currently ~0.7 MB (limit: 5 MB).
- Portrait and landscape from one responsive build.
- MRAID 3.0 aware: starts only when the ad is viewable, pauses and mutes when it is not,
  and opens the store with `mraid.open` only from the CTA button after gameplay.
- Sound is synthesized with Web Audio (no audio files; respects the iOS mute switch).
- No network requests at runtime.
- Event tracking (`ad_start`, `first_tap`, `tap`, `coin_win`, `tower_fall`, `endcard_shown`, `cta_click`);
  press **D** or add `?debug` to the URL to see them live.

## Run

```
npm install
npm run dev      # local dev server
npm test         # physics tests
npm run build    # builds dist/index.html and checks the 5 MB limit
```

## Code map

| File | What it does |
|---|---|
| `src/physics.ts` | Small top-down disc physics: coins, the moving pusher, side walls, the front edge |
| `src/scenario.ts` | The starting board (seeded, so the first frame is always the same) |
| `src/game.ts` | Rendering (PixiJS), fake perspective, tap-to-drop, tower, big win, end card |
| `src/audio.ts` | Synthesized sound effects |
| `src/config.ts` | Everything a variant changes: colours, copy, tuning, store links |
| `src/mraid.ts` | Ad container hooks (ready, viewable, open store) |
| `src/analytics.ts`, `src/debug.ts` | Event log and debug panel |
| `scripts/tune.ts` | Simulates a player tapping, to tune how many taps the tower takes |

Stack: TypeScript, PixiJS 8, GSAP, Vite with vite-plugin-singlefile, Vitest. All free.
