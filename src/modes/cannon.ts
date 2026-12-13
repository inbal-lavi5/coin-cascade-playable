// "Coin Cannon" variant: drag to aim a coin cannon, release to fire.
import { Graphics, Sprite } from 'pixi.js';
import gsap from 'gsap';
import { TABLE } from '../sim/physics';
import * as sfx from '../audio';
import { track } from '../analytics';
import { dustRing, sparkles } from '../view/fx';
import { showHand } from '../ui/hud';
import type { Game } from '../game';

export function buildCannon(game: Game) {
  const c = game.cfg.theme;
  const base = new Graphics();
  base.ellipse(0, 22, 46, 16).fill({ color: 0x000000, alpha: 0.35 });
  base.roundRect(-40, 0, 80, 34, 14).fill(c.coinDark);
  base.circle(0, 4, 30).fill(c.bg2).stroke({ width: 6, color: c.coin });
  game.barrel.roundRect(-16, -86, 32, 92, 12).fill(c.coin).stroke({ width: 4, color: c.coinDark });
  game.barrel.roundRect(-22, -92, 44, 18, 8).fill(c.accent).stroke({ width: 4, color: c.coinDark });
  game.barrel.rect(-8, -80, 6, 70).fill({ color: 0xffffff, alpha: 0.45 });
  game.cannon.addChild(game.barrel, base);
}

export function setAim(game: Game, px: number, py: number) {
  const pf = game.board.world.pusher.front;
  const ty = Math.max(pf + 0.7, Math.min(TABLE.L - 0.5, (py - game.top) / (game.k * game.fore)));
  const tx = Math.max(-4.3, Math.min(4.3, (px - game.cx) / (game.k * game.scaleAt(ty))));
  game.aim = { x: tx, y: ty };
  showHand(game, false);
  gsap.to(game.hook, { alpha: 0, duration: 0.3 });
}

export function updateCannon(game: Game) {
  const tx = game.sx(game.aim.x, game.aim.y), ty = game.sy(game.aim.y);
  const cp = game.cannonPos;
  game.barrel.rotation = Math.atan2(tx - cp.x, -(ty - cp.y));
  if (!game.aiming) return;
  // dotted arc and a target ring on the table
  const g = game.aimG;
  g.clear();
  const mid = { x: (cp.x + tx) / 2, y: Math.min(cp.y, ty) - game.u * 25 };
  for (let i = 1; i < 14; i++) {
    const t = i / 14, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
    g.circle(a * cp.x + b * mid.x + d * tx, a * cp.y + b * mid.y + d * ty, game.u * (0.5 + t * 0.4)).fill({ color: 0xffffff, alpha: 0.85 });
  }
  const r = game.u * 4 * game.scaleAt(game.aim.y);
  g.ellipse(tx, ty, r, r * 0.5).stroke({ width: game.u * 0.6, color: game.cfg.theme.hot });
  g.ellipse(tx, ty, r * 0.4, r * 0.2).fill({ color: game.cfg.theme.hot, alpha: 0.6 });
}

export function fire(game: Game) {
  if (game.state !== 'play') return;
  if (game.clock - game.lastDrop < 0.25) return;
  game.lastDrop = game.clock;
  game.taps++;
  game.lastTap = game.clock;
  if (game.taps === 1) track('first_tap'); else track('tap', { n: game.taps });
  const { x: tx, y: ty } = game.aim;
  const end = { x: game.sx(tx, ty), y: game.sy(ty) };
  const cp = game.cannonPos;
  const mid = { x: (cp.x + end.x) / 2, y: Math.min(cp.y, end.y) - game.u * 25 };
  sfx.cannon(); sfx.whoosh();
  gsap.fromTo(game.barrel.scale, { y: 0.75 }, { y: 1, duration: 0.3, ease: 'back.out(3)' });
  sparkles(game, cp.x, cp.y - game.u * 10, 5);
  const s = new Sprite(game.tex.coin);
  s.anchor.set(0.5, 0.45);
  s.zIndex = 1000;
  game.coins.addChild(s);
  const target = game.coinSize(0.55, ty);
  const p = { t: 0 };
  gsap.to(p, {
    t: 1, duration: 0.42, ease: 'none',
    onUpdate: () => {
      const t = p.t, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
      s.position.set(a * cp.x + b * mid.x + d * end.x, a * cp.y + b * mid.y + d * end.y);
      s.scale.set(target * (1.8 - 0.8 * t), target * (1.8 - 0.8 * t) * Math.abs(Math.cos(t * 9)) + target * 0.2);
    },
    onComplete: () => {
      const world = game.board.world;
      const d = world.add(tx, ty);
      game.sprites.set(d.id, s);
      // Impact: push everything nearby away from the landing point. Hitting near the tower shoves it forward.
      for (const o of world.discs) {
        if (o.fallen || o === d) continue;
        const dx = o.x - tx, dy = o.y - ty, dist = Math.hypot(dx, dy);
        if (dist > 2.6 || dist < 1e-3) continue;
        const f = (2.6 - dist) * (o.kind === 'tower' ? 1.6 : 4);
        o.vx += (dx / dist) * f; o.vy += Math.max(0, dy / dist) * f + f * 0.3;
      }
      const tw = game.board.tower;
      if (!tw.fallen) tw.vy += 0.55;
      sfx.drop(); sfx.crash(0.08);
      gsap.fromTo(s.scale, { x: target * 1.4, y: target * 0.5 }, { x: target, y: target, duration: 0.35, ease: 'elastic.out(1.2, 0.4)' });
      dustRing(game, s.x, s.y, target * 1.6);
      sparkles(game, s.x, s.y, 6);
      game.shakeAmt = Math.max(game.shakeAmt, game.u * 1.2);
    },
  });
}
