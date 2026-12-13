// Short visual effects: falling coins, pop-up numbers, sparkles, shockwaves, flashes and coin rain.
import { Graphics, Sprite, Text } from 'pixi.js';
import gsap from 'gsap';
import { TABLE } from '../sim/physics';
import * as sfx from '../audio';
import { kill, textStyle } from './util';
import type { Game } from '../game';

export function updateParticles(game: Game, dt: number) {
  const grav = game.u * 300;
  const t = game.tray;
  for (const p of game.particles) {
    if (p.settled) continue;
    p.life += dt;
    p.vy += grav * dt;
    p.s.x += p.vx * dt;
    p.s.y += p.vy * dt;
    const base = Math.abs(p.s.scale.y);
    p.s.scale.x = base * Math.cos(p.life * p.spin);
    if (p.mode === 'tray') {
      p.s.x = Math.max(t.left + game.u * 3, Math.min(t.right - game.u * 3, p.s.x));
      const bi = Math.max(0, Math.min(game.buckets.length - 1, Math.floor((p.s.x - t.left) / ((t.right - t.left) / game.buckets.length))));
      const floor = t.floor - Math.min(game.u * 8, game.buckets[bi] * game.u * 0.9);
      if (p.s.y >= floor && p.vy > 0) {
        if (!p.bounced) {
          p.bounced = true; p.vy = -p.vy * 0.28; p.vx *= 0.5; p.s.y = floor;
          if (game.clock - game.lastPileSound > 0.04) { game.lastPileSound = game.clock; sfx.pileClink(); }
        } else {
          p.settled = true; p.s.y = floor; p.s.scale.x = base; p.s.rotation = (Math.random() - 0.5) * 0.3;
          game.buckets[bi]++;
          game.pile.push(p.s);
          if (game.pile.length > 90) { const old = game.pile.shift()!; gsap.to(old, { alpha: 0, duration: 0.3, onComplete: () => kill(old) }); }
        }
      }
    } else if (p.s.y > game.h + game.u * 10) {
      p.s.alpha = 0;
    }
  }
  game.particles = game.particles.filter(p => {
    if (p.settled) return false;
    if (p.s.alpha <= 0) { kill(p.s); return false; }
    return true;
  });
}

export function popText(game: Game, txt: string, x: number, y: number, color: number, size: number) {
  const t = new Text({ text: txt, style: textStyle(game.u * size, color) });
  t.anchor.set(0.5);
  t.position.set(x, y);
  t.scale.set(0.2);
  game.fx.addChild(t);
  gsap.to(t.scale, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
  gsap.to(t, { y: y - game.u * 9, alpha: 0, duration: 0.6, delay: 0.45, ease: 'power1.in', onComplete: () => t.destroy() });
}

export function dustRing(game: Game, x: number, y: number, sc: number) {
  const g = new Graphics();
  g.ellipse(0, 0, game.tex.coin.width * 0.5, game.tex.coin.width * 0.25).stroke({ width: 6, color: 0xffffff, alpha: 0.7 });
  g.position.set(x, y + 2);
  g.scale.set(sc);
  game.fx.addChild(g);
  gsap.to(g.scale, { x: sc * 2.2, y: sc * 2.2, duration: 0.35, ease: 'power2.out' });
  gsap.to(g, { alpha: 0, duration: 0.35, onComplete: () => g.destroy() });
}

export function sparkles(game: Game, x: number, y: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, d = game.u * (3 + Math.random() * 5);
    glint(game, x, y, game.u * (1.5 + Math.random() * 1.5), x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6);
  }
}

export function glint(game: Game, x: number, y: number, size: number, tx = x, ty = y) {
  const s = new Sprite(game.tex.star);
  s.anchor.set(0.5);
  s.tint = game.cfg.theme.coinLight;
  s.position.set(x, y);
  s.scale.set(0);
  s.zIndex = 9999;
  game.fx.addChild(s);
  const full = (size * 2) / game.tex.star.width;
  gsap.to(s, { x: tx, y: ty, rotation: 1.2, duration: 0.45, ease: 'power2.out' });
  gsap.to(s.scale, { x: full, y: full, duration: 0.18, yoyo: true, repeat: 1, ease: 'sine.out' });
  gsap.delayedCall(0.46, () => kill(s));
}

/** Coins thrown up and out from a point; they land in the tray. */
export function burst(game: Game, x: number, y: number, n: number) {
  const u = game.u;
  for (let i = 0; i < n; i++) {
    const s = new Sprite(Math.random() < 0.1 ? game.tex.gem : game.tex.coin);
    s.anchor.set(0.5);
    s.scale.set(game.coinSize(0.55, TABLE.L) * (0.8 + Math.random() * 0.6));
    s.position.set(x + (Math.random() - 0.5) * u * 10, y - Math.random() * u * 10);
    game.fx.addChild(s);
    game.particles.push({ s, vx: (Math.random() - 0.5) * u * 150, vy: -u * (70 + Math.random() * 110), spin: 5 + Math.random() * 12, life: 0, mode: 'tray', bounced: false, settled: false });
  }
}

/** While the win plays, coins keep gushing over the lip so the tray overflows. */
export function emitFountain(game: Game, dt: number) {
  const n = Math.random() < dt * 45 ? 1 : 0;
  for (let i = 0; i < n; i++) {
    const x = game.sx((Math.random() - 0.5) * TABLE.W * 0.9, TABLE.L);
    const s = new Sprite(game.tex.coin);
    s.anchor.set(0.5);
    s.scale.set(game.coinSize(0.55, TABLE.L));
    s.position.set(x, game.sy(TABLE.L));
    game.fx.addChild(s);
    game.particles.push({ s, vx: (Math.random() - 0.5) * game.u * 30, vy: -game.u * (20 + Math.random() * 50), spin: 6 + Math.random() * 8, life: 0, mode: 'tray', bounced: false, settled: false });
  }
}

export function shockwave(game: Game, x: number, y: number) {
  for (let i = 0; i < 2; i++) {
    const g = new Graphics();
    g.ellipse(0, 0, game.u * 10, game.u * 5).stroke({ width: game.u * (1.6 - i * 0.6), color: i ? game.cfg.theme.accent : 0xffffff, alpha: 0.9 });
    g.position.set(x, y);
    game.fx.addChild(g);
    gsap.to(g.scale, { x: 9, y: 9, duration: 0.7 + i * 0.2, delay: i * 0.08, ease: 'power2.out' });
    gsap.to(g, { alpha: 0, duration: 0.7 + i * 0.2, delay: i * 0.08, onComplete: () => kill(g) });
  }
}

/** A soft coloured flash (not a white strobe). */
export function colorFlash(game: Game, color: number, alpha: number) {
  game.flash.clear().rect(0, 0, game.w, game.h).fill(color);
  game.flash.alpha = alpha;
  gsap.to(game.flash, { alpha: 0, duration: 0.5 });
}

export function rain(game: Game, n: number) {
  const u = game.u;
  for (let i = 0; i < n; i++) {
    gsap.delayedCall(i * 0.02, () => {
      const s = new Sprite(Math.random() < 0.12 ? game.tex.gem : game.tex.coin);
      s.anchor.set(0.5);
      s.scale.set((u * (5 + Math.random() * 4)) / game.tex.coin.width * 2);
      s.position.set(Math.random() * game.w, -u * 10);
      game.rainLayer.addChild(s);
      game.particles.push({ s, vx: (Math.random() - 0.5) * u * 20, vy: u * (20 + Math.random() * 40), spin: 4 + Math.random() * 10, life: 0, mode: 'rain', bounced: false, settled: false });
    });
  }
}
