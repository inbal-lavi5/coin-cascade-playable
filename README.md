# Coin Cascade: playable ad

**▶ Play it in your browser: [itsinb5.itch.io/coin-cascade](https://itsinb5.itch.io/coin-cascade)**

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

![Epic win in the base ad](docs/images/base-epic-win.png)

| Sea world | Coin cannon | Peg board |
| --- | --- | --- |
| ![Environment variant](docs/images/sea-epic-win.png) | ![Mechanic variant](docs/images/cannon-aim.png) | ![Mini game variant](docs/images/peg-board.png) |

## Run it

```
npm install
npm run dev        # local dev server (add ?variant=mechanic etc.)
npm test           # physics, peg board and tower pacing tests
npm run build      # builds one variant to dist/index.html
npm run build:all  # builds every variant to dist/ads/*.html plus a gallery page (dist/ads/index.html), the same build that runs on itch.io
```

## Where things live

A visual map of every file, with what it does and why it exists, is in
`docs/FILES.html`. How the game works, with the code behind each part, is in
`docs/GUIDE.html`. In short:

| File | What it does |
|---|---|
| `src/main.ts` | Entry: picks the variant, starts PixiJS and the game |
| `src/config.ts` | Everything a variant changes: colours, world, mechanic, mini game, copy, store links |
| `src/constants.ts` | Tuning numbers (perspective, physics step, timeout, win amounts) |
| `src/game.ts` | The Game: scene layers, state, frame loop, fake perspective, tap-to-drop, the tower |
| `src/view/world.ts` | Background, bokeh or bubbles, cabinet and sign, table, sea decoration |
| `src/view/fx.ts` | Falling coins into the tray, pop-up numbers, sparkles, shockwave, flash, coin rain |
| `src/view/winMoment.ts` | The big moment: anticipation, topple, BIG / MEGA / EPIC tiers |
| `src/view/textures.ts` | Every picture, drawn in code and baked into textures |
| `src/view/util.ts` | Text style, colour blend, safe destroy |
| `src/modes/cannon.ts` | "Coin Cannon" variant: aim and fire a coin cannon |
| `src/modes/plinko.ts` | "Peg Board" variant: side-view peg board and the camera tilt |
| `src/ui/hud.ts` | Sign text, hint and hand, mute button, end card and store button |
| `src/sim/physics.ts` | Small top-down disc physics: coins, pusher, walls, the front edge |
| `src/sim/scenario.ts` | The starting board (seeded, so the first frame is always the same) |
| `src/sim/plinkoSim.ts` | Side-view peg board simulation |
| `src/audio.ts` | Synthesized sound effects, music sequencer, reverb |
| `src/mraid.ts` | Ad container hooks (ready, viewable, open store) |
| `src/analytics.ts`, `src/debug.ts` | Event log and debug panel |
| `tools/build-all.mjs` | Builds all variants, checks each is under 5 MB, writes the gallery |
| `tools/art.html`, `tools/art.ts` | Renders the itch.io cover, banner and backgrounds with the game's own drawing code (`npm run dev`, then open `/tools/art.html?kind=cover&s=2`) |
| `tests/` | Physics, peg board, and tower pacing (falls in 4 to 8 taps) |
| `docs/` | `PROCESS.md` (process log, Hebrew), `GUIDE.html`, `FILES.html`, `RESEARCH.md`, `theme.css`, `process/` (log images), `images/` (README images) |
| `itch/` | itch.io page texts, cover and screenshots. The upload zip is built locally and not in git |

Stack: TypeScript, PixiJS 8, GSAP, Vite with vite-plugin-singlefile, Vitest. All free.

See `docs/PROCESS.md` for how the project evolved with feedback, and `docs/RESEARCH.md` for the playable-ad research behind the design.
