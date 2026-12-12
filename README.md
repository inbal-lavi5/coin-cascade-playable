# Coin Cascade: playable ad

A playable-ad showcase: an original coin pusher mini game, built to the real ad-network rules.

- One base ad and three variants, each changing one thing: new environment (a sunken ship under the sea), new mechanic (coin cannon), new mini game (a side-view peg board whose jackpot tilts the camera onto the pusher). All variants come from `src/config.ts`.
- Ships as **one self-contained `index.html`** (all code, fonts and art inlined), currently ~0.7 MB (limit: 5 MB).
- Portrait and landscape from one responsive build.
- MRAID 3.0 aware: starts only when the ad is viewable, pauses and mutes when it is not,
  and opens the store with `mraid.open` only from the CTA button after gameplay.
- Sound is synthesized with Web Audio (no audio files; respects the iOS mute switch). Mute button in the sign.
- Re-lays out instantly on rotation or resize.
- No network requests at runtime.
- Event tracking (`ad_start`, `first_tap`, `tap`, `coin_win`, `tower_fall`, `endcard_shown`, `cta_click`);
  press **D** or add `?debug` to the URL to see them live.

## Run

```
npm install
npm run dev        # local dev server (add ?variant=mechanic etc.)
npm test           # physics tests
npm run build      # builds dist/index.html and checks the 5 MB limit
npm run build:all  # builds every variant to dist/ads/*.html plus a gallery page (dist/ads/index.html)
```

## Code map

| File | What it does |
|---|---|
| `src/physics.ts` | Small top-down disc physics: coins, the moving pusher, side walls, the front edge |
| `src/scenario.ts` | The starting board (seeded, so the first frame is always the same) |
| `src/game.ts` | Rendering (PixiJS), fake perspective, tap-to-drop, tower, big win, end card |
| `src/audio.ts` | Synthesized sound effects, music sequencer, reverb |
| `src/plinkoSim.ts` | Side-view peg board simulation (Peg Board variant) |
| `scripts/build-all.mjs` | Builds all variants and the gallery |
| `src/config.ts` | Everything a variant changes: colours, copy, tuning, store links |
| `src/mraid.ts` | Ad container hooks (ready, viewable, open store) |
| `src/analytics.ts`, `src/debug.ts` | Event log and debug panel |
| `scripts/tune.ts` | Simulates a player tapping, to tune how many taps the tower takes |

Stack: TypeScript, PixiJS 8, GSAP, Vite with vite-plugin-singlefile, Vitest. All free.

See `docs/PROCESS.md` for how the project evolved with feedback, and `docs/ad-research.md` for the playable-ad research behind the design.
