// The world around the machine: background, floating lights or bubbles, the cabinet and sign, the table, and the sea decoration.
import { Graphics, Sprite } from 'pixi.js';
import { TABLE } from '../sim/physics';
import { rng } from '../sim/scenario';
import { lerpColor } from './util';
import type { Game } from '../game';

export function drawBackground(game: Game) {
  const g = game.bg, c = game.cfg.theme, w = game.w, h = game.h;
  g.clear();
  const bands = 40;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    g.rect(0, (h * i) / bands, w, h / bands + 1).fill(lerpColor(c.bg2, c.bg, Math.min(1, t * 1.4)));
  }
  if (game.cfg.world === 'sea') {
    // sandy sea floor
    g.ellipse(w / 2, h * 1.02, w * 0.9, h * 0.16).fill(0x8a6a3a);
    g.ellipse(w * 0.2, h * 1.0, w * 0.5, h * 0.1).fill(0x9c7a44);
    g.ellipse(w * 0.85, h * 1.01, w * 0.45, h * 0.09).fill(0x7a5c30);
    return;
  }
  // spotlight cone from above onto the machine
  g.poly([game.cx - w * 0.12, 0, game.cx + w * 0.12, 0, game.cx + w * 0.6, h, game.cx - w * 0.6, h]).fill({ color: c.coinLight, alpha: 0.05 });
  g.poly([game.cx - w * 0.06, 0, game.cx + w * 0.06, 0, game.cx + w * 0.35, h, game.cx - w * 0.35, h]).fill({ color: c.coinLight, alpha: 0.05 });
  // floor glow under the machine
  g.ellipse(game.cx, game.tray.floor + game.u * 6, (game.tray.right - game.tray.left) * 0.75, game.u * 9).fill({ color: c.coin, alpha: 0.12 });
}

export function buildBokeh(game: Game) {
  const c = game.cfg.theme;
  const cols = [c.coin, c.accent, 0xff2e7e, c.coinLight];
  const r = rng(3);
  for (let i = 0; i < 26; i++) {
    const g = new Graphics();
    const col = cols[i % cols.length];
    if (game.cfg.world === 'sea') {
      g.circle(0, 0, 12).fill({ color: 0xffffff, alpha: 0.06 }).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
      g.circle(-4, -4, 3).fill({ color: 0xffffff, alpha: 0.7 });
    } else {
      for (let k = 5; k >= 1; k--) g.circle(0, 0, k * 6).fill({ color: col, alpha: 0.05 });
    }
    (g as any).seed = r();
    game.bokeh.addChild(g);
  }
}

export function layoutBokeh(game: Game) {
  const r = rng(11);
  game.bokeh.children.forEach(b => {
    b.position.set(r() * game.w, r() * game.h * 0.95);
    b.scale.set((0.6 + r() * 1.6) * game.u / 5);
  });
}

export function drawCabinet(game: Game) {
  const g = game.cabinet, c = game.cfg.theme, u = game.u, { W, L } = TABLE;
  g.clear();
  const s = game.sign;
  // side columns, from the sign down to the tray
  const colW = u * 4.5;
  const leftX = Math.min(game.sx(-W / 2, 0), game.tray.left) - colW - u * 1.5;
  const rightX = Math.max(game.sx(W / 2, 0), game.tray.right) + u * 1.5;
  const colTop = s.y + s.h * 0.6, colBot = game.tray.floor + u * 3;
  const sea = game.cfg.world === 'sea';
  for (const x of [leftX, rightX]) {
    if (sea) {
      // wooden mast posts wrapped in rope
      g.roundRect(x, colTop, colW, colBot - colTop, u * 1.5).fill(0x4a2a10);
      g.rect(x + colW * 0.15, colTop, colW * 0.12, colBot - colTop).fill({ color: 0x000000, alpha: 0.25 });
      for (let y = colTop + u * 6; y < colBot - u * 4; y += u * 14) for (let k = 0; k < 4; k++) g.rect(x - u * 0.4, y + k * u * 1.1, colW + u * 0.8, u * 0.7).fill(0xd9b98a);
    } else {
      g.roundRect(x, colTop, colW, colBot - colTop, u * 1.5).fill(c.bg2);
      g.roundRect(x + colW * 0.3, colTop, colW * 0.4, colBot - colTop, u).fill({ color: c.coin, alpha: 0.85 });
    }
  }
  // back panel behind the table
  g.poly([game.sx(-W / 2, 0) - u * 2, game.sy(0) - u * 3, game.sx(W / 2, 0) + u * 2, game.sy(0) - u * 3, game.tray.right, game.tray.floor, game.tray.left, game.tray.floor]).fill({ color: 0x000000, alpha: 0.35 });
  // sign (marquee)
  if (sea) {
    // a weathered wooden plank sign with rope trim
    g.roundRect(s.x - s.w / 2 - u, s.y - u, s.w + u * 2, s.h + u * 2, u * 2).fill(0xd9b98a);
    g.roundRect(s.x - s.w / 2, s.y, s.w, s.h, u * 1.5).fill(0x6b3d17);
    for (let k = 1; k < 4; k++) g.rect(s.x - s.w / 2, s.y + (s.h * k) / 4, s.w, u * 0.4).fill({ color: 0x000000, alpha: 0.3 });
    g.roundRect(s.x - s.w / 2 + u * 3, s.y + u * 3, s.w - u * 6, s.h - u * 6, u * 2).fill({ color: 0x000000, alpha: 0.35 });
  } else {
    g.roundRect(s.x - s.w / 2 - u, s.y - u, s.w + u * 2, s.h + u * 2, u * 4).fill(c.coinDark);
    g.roundRect(s.x - s.w / 2, s.y, s.w, s.h, u * 3.5).fill(c.bg2);
    g.roundRect(s.x - s.w / 2 + u * 3, s.y + u * 3, s.w - u * 6, s.h - u * 6, u * 2).fill({ color: 0x000000, alpha: 0.45 });
  }
  // tray: back wall and floor
  const t = game.tray;
  g.roundRect(t.left, t.top - u, t.right - t.left, t.floor - t.top + u * 3, u * 2).fill(0x12030a);
  g.rect(t.left + u, t.floor - u * 0.5, t.right - t.left - u * 2, u * 2).fill({ color: c.coin, alpha: 0.15 });
  // tray front glass (drawn above falling coins)
  const f = game.trayFront;
  f.clear();
  const glassTop = t.floor - u * 0.2;
  f.roundRect(t.left - u, glassTop, t.right - t.left + u * 2, u * 5.5, u * 2).fill({ color: c.coinDark });
  f.roundRect(t.left - u, glassTop, t.right - t.left + u * 2, u * 1.2, u).fill({ color: c.coinLight, alpha: 0.7 });
  f.rect(t.left + u * 3, glassTop + u * 2.2, (t.right - t.left) * 0.5, u * 0.7).fill({ color: 0xffffff, alpha: 0.25 });
  // marquee bulbs around the sign and down the columns
  game.bulbs.removeChildren().forEach(b => b.destroy());
  const addBulb = (x: number, y: number) => {
    const b = new Graphics();
    if (sea) {
      // pearls instead of light bulbs
      b.circle(0, 0, u * 1.5).fill({ color: 0xbff6ff, alpha: 0.2 });
      b.circle(0, 0, u * 0.9).fill(0xf2fbff);
      b.circle(-u * 0.3, -u * 0.3, u * 0.3).fill(0xffffff);
    } else {
      b.circle(0, 0, u * 1.6).fill({ color: c.coinLight, alpha: 0.25 });
      b.circle(0, 0, u * 0.9).fill(0xffffff);
    }
    b.position.set(x, y);
    game.bulbs.addChild(b);
  };
  const step = u * 5.5;
  const x0 = s.x - s.w / 2 + u * 1.5, x1 = s.x + s.w / 2 - u * 1.5, y0 = s.y + u * 1.5, y1 = s.y + s.h - u * 1.5;
  for (let x = x0; x <= x1; x += step) addBulb(x, y0);
  for (let y = y0 + step; y <= y1; y += step) addBulb(x1, y);
  for (let x = x1 - step; x >= x0; x -= step) addBulb(x, y1);
  for (let y = y1 - step; y > y0; y -= step) addBulb(x0, y);
  for (const x of [leftX + colW / 2, rightX + colW / 2]) for (let y = colTop + s.h * 0.6; y < colBot - u * 2; y += step) addBulb(x, y);
  void L;
}

export function updateLights(game: Game) {
  // Fast alternating bulbs only during the win; the end card stays calm (no strobing, per ad best practice).
  const party = game.state === 'win';
  const speed = party ? 16 : game.state === 'end' ? 4 : 7;
  const tick = Math.floor(game.clock * speed);
  if (game.cfg.world === 'sea' && !party) {
    game.bulbs.children.forEach((b, i) => { b.alpha = 0.6 + 0.4 * Math.sin(game.clock * 2 + i * 0.7); });
  } else game.bulbs.children.forEach((b, i) => {
    b.alpha = party ? ((i + tick) % 2 ? 1 : 0.25) : ((i + tick) % 4 === 0 ? 1 : 0.35);
  });
  game.bokeh.children.forEach((b, i) => {
    b.alpha = 0.55 + 0.45 * Math.sin(game.clock * (0.6 + (i % 5) * 0.2) + i);
    const bubbles = game.cfg.world === 'sea';
    b.y -= game.u * (bubbles ? 6 : 0.6) * (0.3 + (i % 3) * 0.2) * (1 / 60);
    if (bubbles) b.x += Math.sin(game.clock * 2 + i) * game.u * 0.05;
    if (b.y < -game.u * 10) b.y = game.h + game.u * 10;
  });
}

export function drawTable(game: Game) {
  const g = game.tableG, c = game.cfg.theme, { W, L } = TABLE, u = game.u;
  const pf = game.board.world.pusher.front;
  g.clear();
  const corners = (y0: number, y1: number) => [game.sx(-W / 2, y0), game.sy(y0), game.sx(W / 2, y0), game.sy(y0), game.sx(W / 2, y1), game.sy(y1), game.sx(-W / 2, y1), game.sy(y1)];
  const pad = u * 2.5;
  // rails
  g.poly([game.sx(-W / 2, 0) - pad, game.sy(0), game.sx(-W / 2, 0), game.sy(0), game.sx(-W / 2, L), game.sy(L), game.sx(-W / 2, L) - pad * 1.3, game.sy(L)]).fill(c.coinDark);
  g.poly([game.sx(W / 2, 0), game.sy(0), game.sx(W / 2, 0) + pad, game.sy(0), game.sx(W / 2, L) + pad * 1.3, game.sy(L), game.sx(W / 2, L), game.sy(L)]).fill(c.coinDark);
  // play field with depth bands
  g.poly(corners(0, L)).fill(c.table);
  if (game.cfg.world === 'sea') {
    // deck planks running toward the player
    for (let i = 1; i < 8; i++) { const x = -W / 2 + (W * i) / 8; g.poly([game.sx(x, 0), game.sy(0), game.sx(x + 0.06, 0), game.sy(0), game.sx(x + 0.06, L), game.sy(L), game.sx(x, L), game.sy(L)]).fill({ color: 0x000000, alpha: 0.3 }); }
    for (let i = 0; i < 6; i++) { const x = -W / 2 + 0.4 + i * 1.7, y = 1 + (i * 2.3) % L; g.circle(game.sx(x, y), game.sy(y), u * 0.35).fill({ color: 0x000000, alpha: 0.35 }); }
  } else {
    for (let i = 1; i < 8; i++) g.poly(corners(L * i / 8, L * i / 8 + 0.05)).fill({ color: 0x000000, alpha: 0.1 });
  }
  g.poly(corners(L - 2.5, L)).fill({ color: c.coin, alpha: 0.06 });
  // pusher: top face, stripes, and a lit front face
  g.poly(corners(0, pf)).fill(c.pusher);
  for (let i = 1; i < 4; i++) g.poly(corners(pf * i / 4, pf * i / 4 + 0.05)).fill({ color: 0x000000, alpha: 0.15 });
  const face = u * 2.2;
  g.poly([game.sx(-W / 2, pf), game.sy(pf), game.sx(W / 2, pf), game.sy(pf), game.sx(W / 2, pf), game.sy(pf) + face, game.sx(-W / 2, pf), game.sy(pf) + face]).fill(c.accent);
  const dots = 12;
  for (let i = 0; i < dots; i++) {
    const x = -W / 2 + (i + 0.5) * (W / dots);
    const on = (i + Math.floor(game.clock * 8)) % 3 === 0;
    g.circle(game.sx(x, pf), game.sy(pf) + face / 2, u * 0.5).fill({ color: 0xffffff, alpha: on ? 1 : 0.3 });
  }
  // front lip, pulsing while the tower is close
  const t = game.board.tower;
  const near = t.fallen ? 0 : Math.max(0, Math.min(1, (t.y - (L - 1.4)) / 1.4));
  const glow = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(game.clock * (6 + near * 14)));
  g.rect(game.sx(-W / 2, L) - pad * 1.3, game.sy(L), game.sx(W / 2, L) - game.sx(-W / 2, L) + pad * 2.6, u * 1.8).fill(c.tableEdge);
  g.rect(game.sx(-W / 2, L) - pad * 1.3, game.sy(L) - u * 0.7, game.sx(W / 2, L) - game.sx(-W / 2, L) + pad * 2.6, u * 0.7).fill({ color: near > 0.4 ? c.hot : c.accent, alpha: glow * 0.9 });
}

export function buildSea(game: Game) {
  for (let i = 0; i < 5; i++) {
    const f = new Sprite(game.tex.fish);
    f.anchor.set(0.5);
    f.tint = [0xffb347, 0x37e0ff, 0xff7a59, 0xfff4c2, 0x9be7ff][i];
    f.alpha = 0.55;
    (f as any).speed = 0.4 + (i % 3) * 0.25;
    (f as any).dir = i % 2 ? 1 : -1;
    game.decorLayer.addChild(f);
    game.fish.push(f);
  }
}

export function updateSea(game: Game) {
  const g = game.decor, w = game.w, h = game.h, u = game.u, t = game.clock;
  g.clear();
  // light shafts from the surface
  for (let i = 0; i < 6; i++) {
    const x = w * (0.1 + i * 0.17) + Math.sin(t * 0.4 + i) * u * 6;
    const sw = u * (6 + (i % 3) * 4);
    g.poly([x - sw * 0.3, 0, x + sw * 0.3, 0, x + sw * 1.6 + u * 20, h, x - sw * 0.2 + u * 20, h]).fill({ color: 0xbff6ff, alpha: 0.05 + 0.03 * Math.sin(t + i) });
  }
  // seaweed on both sides
  for (let i = 0; i < 8; i++) {
    const left = i < 4;
    const bx = left ? u * (3 + i * 6) : w - u * (3 + (i - 4) * 6);
    const len = h * (0.22 + (i % 3) * 0.08);
    const seg = 8;
    const pts: number[] = [];
    for (let k = 0; k <= seg; k++) {
      const f = k / seg;
      const sway = Math.sin(t * 1.4 + i + f * 3) * u * 3 * f;
      pts.push(bx + sway, h - f * len);
    }
    for (let k = 0; k < seg; k++) {
      const wdt = u * 1.6 * (1 - k / seg) + u * 0.4;
      g.moveTo(pts[k * 2], pts[k * 2 + 1]).lineTo(pts[k * 2 + 2], pts[k * 2 + 3]).stroke({ width: wdt, color: i % 2 ? 0x1f7a4d : 0x2a9d5c, cap: 'round' });
    }
  }
  // fish swim across behind the machine
  game.fish.forEach((f, i) => {
    const sp = (f as any).speed as number, dir = (f as any).dir as number;
    f.scale.set((u / 12) * (0.6 + (i % 3) * 0.25) * -dir, (u / 12) * (0.6 + (i % 3) * 0.25));
    f.x += dir * sp * u * 6 * (1 / 60);
    f.y = h * (0.15 + i * 0.16) + Math.sin(t * 2 + i) * u;
    if (dir > 0 && f.x > w + u * 10) f.x = -u * 10;
    if (dir < 0 && f.x < -u * 10) f.x = w + u * 10;
  });
}
