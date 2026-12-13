// "Peg Board" variant: a side-view peg board whose jackpot tilts the camera onto the pusher.
import { Sprite, Text } from 'pixi.js';
import gsap from 'gsap';
import { PlinkoSim, BOARD, BINS, dividers, Ball } from '../sim/plinkoSim';
import * as sfx from '../audio';
import { track } from '../analytics';
import { kill, textStyle } from '../view/util';
import { colorFlash, glint, popText, sparkles } from '../view/fx';
import { showHand } from '../ui/hud';
import type { Game } from '../game';

export function setupPlinko(game: Game) {
  game.phase = 'plinko';
  game.plinko = new PlinkoSim();
  game.tableGroup.visible = false;
  game.plinko.onPeg = (p, _b, row) => {
    sfx.ping(row);
    if (Math.random() < 0.4) glint(game, game.board2.x + p.x * game.board2.s, game.board2.y + p.y * game.board2.s, game.u * 1.6);
  };
  game.plinko.onBin = (bin, b) => plinkoBin(game, bin, b);
}

export function bx(game: Game, x: number) { return game.board2.x + x * game.board2.s; }

export function by(game: Game, y: number) { return game.board2.y + y * game.board2.s; }

export function layoutPlinko(game: Game) {
  const u = game.u, c = game.cfg.theme;
  const top = game.sign.y + game.sign.h + u * 3;
  const bottom = game.tray.floor + u * 2;
  const width = game.tray.right - game.tray.left;
  const s = Math.min(width / 10.8, (bottom - top) / 14.8);
  game.board2 = { x: game.w / 2, y: top + ((bottom - top) - 14 * s) / 2, s };
  const g = game.boardG;
  g.clear();
  const x0 = bx(game, -5.4), y0 = by(game, -0.4), bw = 10.8 * s, bh = 14.8 * s;
  g.roundRect(x0 - u, y0 - u, bw + u * 2, bh + u * 2, u * 3).fill(c.coinDark);
  g.roundRect(x0, y0, bw, bh, u * 2.5).fill(c.bg2);
  g.roundRect(x0 + u, y0 + u, bw - u * 2, bh - u * 2, u * 2).fill({ color: 0x000000, alpha: 0.35 });
  // drop zone glow at the top
  g.roundRect(bx(game, -5), by(game, 0.2), 10 * s, 0.9 * s, s * 0.4).fill({ color: c.accent, alpha: 0.15 });
  // bins
  const bw2 = BOARD.W / BINS.length;
  BINS.forEach((v, i) => {
    const x = -BOARD.W / 2 + i * bw2;
    const jack = v === 0;
    g.rect(bx(game, x), by(game, BOARD.binTop), bw2 * s, (BOARD.H - BOARD.binTop) * s).fill({ color: jack ? c.hot : c.accent, alpha: jack ? 0.55 : 0.18 });
  });
  for (const d of dividers()) g.rect(bx(game, d) - s * 0.06, by(game, BOARD.binTop), s * 0.12, (BOARD.H - BOARD.binTop) * s).fill(c.coin);
  g.rect(bx(game, -5), by(game, BOARD.H), 10 * s, s * 0.15).fill(c.coin);
  game.binLabels.removeChildren().forEach(o => o.destroy());
  BINS.forEach((v, i) => {
    const x = -BOARD.W / 2 + (i + 0.5) * bw2;
    const t = new Text({ text: v === 0 ? 'JACK\nPOT' : `x${v}`, style: { ...textStyle(s * (v === 0 ? 0.42 : 0.55), v === 0 ? c.coin : 0xffffff), lineHeight: s * 0.45 } });
    t.anchor.set(0.5);
    t.position.set(bx(game, x), by(game, (BOARD.binTop + BOARD.H) / 2));
    game.binLabels.addChild(t);
  });
  for (const [id, sp] of game.ballSprites) {
    const b = game.plinko!.balls.find(o => o.id === id);
    if (b) sp.scale.set((2 * b.r * s) / game.tex.face.width);
  }
}

export function dropPlinko(game: Game, px: number) {
  if (game.state !== 'play' || !game.plinko) return;
  if (game.clock - game.lastDrop < 0.2) return;
  game.lastDrop = game.clock;
  game.taps++; game.drops++;
  game.lastTap = game.clock;
  if (game.taps === 1) track('first_tap'); else track('tap', { n: game.taps });
  showHand(game, false);
  gsap.to(game.hook, { alpha: 0, duration: 0.3 });
  // From the third drop on, coins are guided toward the jackpot, so every player reaches the payoff.
  const steer = game.drops >= 3 ? 1 : game.drops === 2 ? 0.35 : 0;
  const b = game.plinko.drop((px - game.board2.x) / game.board2.s, steer);
  const sp = new Sprite(game.tex.face);
  sp.anchor.set(0.5);
  sp.scale.set((2 * b.r * game.board2.s) / game.tex.face.width);
  game.plinkoLayer.addChild(sp);
  game.ballSprites.set(b.id, sp);
  sfx.whoosh();
}

export function updatePlinko(game: Game, dt: number) {
  const sim = game.plinko;
  if (!sim) return;
  if (game.phase === 'plinko') for (let i = 0; i < 3; i++) sim.step(dt / 3);
  for (const b of sim.balls) {
    const sp = game.ballSprites.get(b.id);
    if (!sp) continue;
    sp.position.set(bx(game, b.x), by(game, b.y));
    if (!b.done) sp.rotation += b.vx * dt * 0.8;
  }
  const g = game.pegG, c = game.cfg.theme, s = game.board2.s;
  g.clear();
  for (const p of sim.pegs) {
    if (p.lit > 0) g.circle(bx(game, p.x), by(game, p.y), s * (0.3 + p.lit * 0.25)).fill({ color: c.accent, alpha: 0.5 * p.lit });
    g.circle(bx(game, p.x), by(game, p.y), s * 0.15).fill(p.lit > 0.3 ? 0xffffff : c.coinLight);
    g.circle(bx(game, p.x), by(game, p.y) + s * 0.04, s * 0.15).stroke({ width: s * 0.04, color: c.coinDark, alpha: 0.6 });
  }
  // pulse on the jackpot bin
  const jx = bx(game, -1), jy = by(game, BOARD.binTop);
  g.rect(jx, jy, 2 * s, (BOARD.H - BOARD.binTop) * s).fill({ color: c.coin, alpha: 0.12 + 0.12 * Math.sin(game.clock * 6) });
}

export function plinkoBin(game: Game, bin: number, b: Ball) {
  const v = BINS[bin];
  const sp = game.ballSprites.get(b.id);
  track('peg_bin', { bin });
  if (sp) gsap.fromTo(sp.scale, { y: sp.scale.y * 0.6 }, { y: sp.scale.y, duration: 0.3, ease: 'back.out(3)' });
  if (game.phase !== 'plinko') return;
  const x = bx(game, b.x), y = by(game, b.y);
  if (v === 0) { jackpot(game); return; }
  const amount = v * 10;
  gsap.to(game.win, { value: game.win.value + amount, duration: 0.3 });
  track('coin_win', { amount });
  sfx.smallWin(); sfx.clink(0.6);
  popText(game, `x${v}  +${amount}`, x, y - game.u * 6, game.cfg.theme.coinLight, 5);
  sparkles(game, x, y, 5);
  gsap.fromTo(game.winText.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
}

/** Jackpot: the camera tilts from the front-on peg board down onto the pusher table, where the payoff happens. */
export function jackpot(game: Game) {
  if (game.phase !== 'plinko') return;
  game.phase = 'transition';
  track('jackpot');
  showHand(game, false);
  sfx.stinger(0); sfx.crash(0.3);
  colorFlash(game, game.cfg.theme.coin, 0.35);
  game.shakeAmt = game.u * 3;
  const jt = new Text({ text: 'JACKPOT!', style: textStyle(Math.min(game.u * 16, game.w / 6), game.cfg.theme.coin, game.cfg.theme.coinDark) });
  jt.anchor.set(0.5);
  jt.position.set(game.w / 2, game.h * 0.42);
  jt.scale.set(0);
  game.hud.addChild(jt);
  gsap.to(jt.scale, { x: 1, y: 1, duration: 0.6, ease: 'elastic.out(1, 0.45)' });
  gsap.to(jt, { alpha: 0, duration: 0.3, delay: 1.4, onComplete: () => kill(jt) });
  gsap.to(game.win, { value: game.win.value + 1000, duration: 0.8 });
  // camera tilt: the board folds away from the top, the table unfolds from its back edge
  const pb = by(game, BOARD.H);
  game.plinkoLayer.pivot.set(game.w / 2, pb);
  game.plinkoLayer.position.set(game.w / 2, pb);
  gsap.to(game.plinkoLayer.scale, { y: 0.04, duration: 0.5, delay: 1.0, ease: 'power2.in' });
  gsap.to(game.plinkoLayer, { alpha: 0, duration: 0.2, delay: 1.35 });
  gsap.delayedCall(1.3, () => {
    sfx.whoosh();
    const tg = game.tableGroup;
    tg.visible = true;
    tg.pivot.set(game.w / 2, game.sy(0));
    tg.position.set(game.w / 2, game.sy(0));
    tg.scale.y = 0.04;
    gsap.to(tg.scale, { y: 1, duration: 0.7, ease: 'back.out(1.3)', onComplete: () => {
      tg.pivot.set(0, 0); tg.position.set(0, 0);
      game.plinkoLayer.visible = false;
      game.phase = 'pusher';
      // three jackpot coins rain onto the tower and knock it over the edge
      const tx = game.board.tower.x;
      [0, 0.18, 0.36].forEach((d, i) => gsap.delayedCall(d, () => game.dropCoinAt(tx + (i - 1) * 1.2, false)));
      gsap.delayedCall(0.5, () => { if (!game.board.tower.fallen) game.board.tower.vy += 5; });
    } });
  });
}
