// The big moment: anticipation, the tower toppling, and the BIG / MEGA / EPIC win tiers.
import { Graphics, Text } from 'pixi.js';
import gsap from 'gsap';
import { TABLE } from '../sim/physics';
import * as sfx from '../audio';
import { track } from '../analytics';
import { TIER_WIN } from '../constants';
import { kill, textStyle } from './util';
import { burst, colorFlash, rain, shockwave } from './fx';
import { showEnd, showHand } from '../ui/hud';
import type { Game } from '../game';

export function bigWin(game: Game) {
  if (game.state !== 'play') return;
  game.state = 'win';
  track('tower_fall', { taps: game.taps });
  showHand(game, false);
  game.aiming = false; game.aimG.clear();
  game.frozen = true;
  // 1) Anticipation: physics freezes, the camera pushes in on the tower, a riser builds and the music drops out.
  sfx.heartbeat();
  sfx.riser(0.6);
  sfx.duckMusic(0.05, 1.4);
  gsap.to(game.camState, { zoom: 1.3, fx: game.tower.x, fy: game.tower.y - game.u * 10, duration: 0.5, ease: 'power2.out' });
  gsap.delayedCall(0.6, () => topple(game));
}

export function topple(game: Game) {
  const u = game.u;
  // 2) The stack tips over the lip: every coin becomes a falling coin, top ones fly further.
  game.towerCoins.forEach((s, i) => {
    const gx = game.tower.x + s.x, gy = game.tower.y + s.y;
    game.tower.removeChild(s);
    s.position.set(gx, gy);
    game.fx.addChild(s);
    const f = i / game.towerCoins.length;
    game.particles.push({ s, vx: (Math.random() - 0.5) * u * 60 + Math.sin(i) * u * 20 * f, vy: -u * (10 + 70 * f * Math.random()), spin: 4 + Math.random() * 10, life: 0, mode: 'tray', bounced: false, settled: false });
  });
  game.towerCoins = [];
  game.tower.visible = false;
  game.frozen = false;
  // 3) Release: camera punches out past normal and settles, shockwave, boom, crash, and the whole front spills.
  gsap.to(game.camState, { zoom: 0.94, fx: game.w / 2, fy: game.h / 2, duration: 0.25, ease: 'power3.out' });
  gsap.to(game.camState, { zoom: 1, duration: 0.6, delay: 0.25, ease: 'elastic.out(1, 0.5)' });
  sfx.boom();
  sfx.collapse();
  sfx.crash(0.4);
  sfx.setParty(true);
  game.shakeAmt = u * 7;
  colorFlash(game, game.cfg.theme.coinLight, 0.55);
  shockwave(game, game.tower.x, game.tower.y);
  for (const c of game.board.world.discs) if (!c.fallen && c.y > TABLE.L - 7) c.vy += 7 + Math.random() * 12 * (c.y / TABLE.L);
  burst(game, game.tower.x, game.tower.y, 90);
  game.fountainUntil = game.clock + 3;
  gsap.delayedCall(0.7, () => showTier(game, 0));
  gsap.delayedCall(1.9, () => showTier(game, 1));
  gsap.delayedCall(3.1, () => showTier(game, 2));
  gsap.delayedCall(6.4, () => showEnd(game));
}

/** Win tiers climb like a slot machine: BIG, MEGA, EPIC. Each one is bigger, louder and adds to the counter. */
export function showTier(game: Game, tier: number, add = TIER_WIN[tier]) {
  const c = game.cfg.theme, u = game.u;
  sfx.stinger(tier);
  if (!game.rays) {
    const rays = new Graphics();
    const R = Math.max(game.w, game.h) * 0.75;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, b = a + Math.PI / 24;
      rays.poly([0, 0, Math.cos(a) * R, Math.sin(a) * R, Math.cos(b) * R, Math.sin(b) * R]).fill({ color: c.coinLight, alpha: 0.14 });
    }
    rays.position.set(game.w / 2, game.h * 0.45);
    rays.alpha = 0;
    game.hud.addChildAt(rays, 0);
    gsap.to(rays, { alpha: 1, duration: 0.3 });
    gsap.to(rays, { rotation: Math.PI * 2, duration: 12, ease: 'none', repeat: -1 });
    game.rays = rays;
  }
  gsap.fromTo(game.rays.scale, { x: 0.6, y: 0.6 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(2)' });
  if (game.banner) { const old = game.banner; gsap.to(old.scale, { x: 0, y: 0, duration: 0.15, onComplete: () => kill(old) }); }
  const size = Math.min(u * (14 + tier * 3), game.w / (6.2 - tier * 0.3));
  const fills = [c.coin, c.hot, c.accent];
  const t = new Text({ text: game.cfg.copy.bigWin[tier] ?? 'WIN!', style: textStyle(size, fills[tier] ?? c.coin, c.coinDark) });
  t.anchor.set(0.5);
  t.position.set(game.w / 2, game.h * 0.45);
  t.scale.set(0);
  game.hud.addChild(t);
  game.banner = t;
  gsap.to(t.scale, { x: 1, y: 1, duration: 0.7, ease: 'elastic.out(1, 0.4)' });
  gsap.to(t, { rotation: 0.05, yoyo: true, repeat: -1, duration: 0.3, ease: 'sine.inOut' });
  game.shakeAmt = Math.max(game.shakeAmt, u * (2 + tier * 1.5));
  colorFlash(game, fills[tier] ?? c.coin, 0.25);
  burst(game, game.w / 2, game.sy(TABLE.L), 25 + tier * 15);
  rain(game, 25 + tier * 20);
  let last = 0;
  gsap.to(game.win, {
    value: game.win.value + add, duration: 1.1, ease: 'power2.out',
    onUpdate: () => { if (game.clock - last > 0.045) { last = game.clock; sfx.tick(); } },
  });
  gsap.fromTo(game.winText.scale, { x: 1.6, y: 1.6 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(2)' });
}
