// Everything on top of the game: sign text, hint and hand, mute button, and the end card with the store button.
import { Container, Graphics, Rectangle, Sprite, Text } from 'pixi.js';
import gsap from 'gsap';
import * as sfx from '../audio';
import { track } from '../analytics';
import { openStore } from '../mraid';
import { textStyle } from '../view/util';
import type { Game } from '../game';

export function buildHud(game: Game) {
  const c = game.cfg.theme;
  game.signTitle = new Text({ text: game.cfg.copy.title, style: textStyle(20, c.accent, 0x062a20) });
  game.winText = new Text({ text: '0', style: textStyle(40, c.coin, c.coinDark) });
  game.hook = new Text({ text: game.cfg.copy.hook, style: textStyle(30, 0xffffff) });
  [game.signTitle, game.winText, game.hook].forEach(t => t.anchor.set(0.5));
  const hg = new Graphics();
  hg.circle(0, 0, 26).stroke({ width: 5, color: 0xffffff, alpha: 0.8 });
  hg.roundRect(-6, 0, 12, 40, 6).fill(0xffffff).stroke({ width: 3, color: 0x2a0710 });
  hg.roundRect(-16, 26, 34, 36, 12).fill(0xffffff).stroke({ width: 3, color: 0x2a0710 });
  game.hand.addChild(hg);
  game.hud.addChild(game.signTitle, game.winText, game.hook, game.hand);
  game.hand.visible = false;
}

export function layoutHud(game: Game) {
  const u = game.u, s = game.sign;
  game.signTitle.style.fontSize = s.h * 0.24;
  game.winText.style.fontSize = s.h * 0.4;
  game.signTitle.position.set(s.x, s.y + s.h * 0.3);
  game.winText.position.set(s.x, s.y + s.h * 0.64);
  if (game.wide) {
    // Right-hand column between the machine and the screen edge.
    const right = Math.max(game.tray.right, game.sign.x + game.sign.w / 2);
    const colW = game.w - right - u * 6, colX = right + u * 3 + colW / 2;
    game.hook.style.wordWrap = true;
    game.hook.style.wordWrapWidth = colW * 0.92;
    game.hook.style.fontSize = Math.min(u * 8, colW / 7.5);
    game.hookY = game.h * (game.cfg.mechanic === 'cannon' ? 0.4 : 0.5);
    game.hook.position.set(colX, game.hookY);
    game.cannonPos = { x: colX, y: game.h * 0.8 };
  } else {
    const cannon = game.cfg.mechanic === 'cannon';
    game.hook.style.wordWrap = cannon;
    game.hook.style.wordWrapWidth = game.w * 0.9;
    game.hook.style.fontSize = Math.min(u * (cannon ? 6 : 7), game.w / (cannon ? 14 : 12));
    game.hookY = game.tray.floor + u * (cannon ? 7 : 10);
    game.hook.position.set(game.w / 2, game.hookY);
    game.cannonPos = { x: game.w / 2, y: Math.min(game.h * 0.95, game.tray.floor + u * 30) };
  }
  game.cannon.position.set(game.cannonPos.x, game.cannonPos.y);
  game.cannon.scale.set(u / 4.5);
  placeHand(game);
}

export function placeHand(game: Game) {
  if (game.phase === 'plinko') { game.hand.position.set(game.board2.x, game.board2.y + 1.4 * game.board2.s); return; }
  const y = game.board.world.pusher.front + 1.2;
  game.hand.position.set(game.sx(game.board.tower.x, y), game.sy(y));
}

export function showHand(game: Game, v: boolean) {
  game.hand.visible = v;
  if (v) placeHand(game);
}

export function buildMute(game: Game) {
  game.muteBtn.addChild(game.muteG);
  game.muteBtn.eventMode = 'static';
  game.muteBtn.cursor = 'pointer';
  game.muteBtn.hitArea = new Rectangle(-55, -55, 110, 110);
  game.muteBtn.on('pointerdown', e => {
    e.stopPropagation();
    sfx.unlockAudio();
    sfx.setMuted(!sfx.isMuted());
    drawMute(game);
    gsap.fromTo(game.muteBtn.scale, { x: game.muteBtn.scale.x * 0.8, y: game.muteBtn.scale.y * 0.8 }, { x: game.muteBtn.scale.x, y: game.muteBtn.scale.y, duration: 0.25, ease: 'back.out(3)' });
  });
  game.topUi.addChild(game.muteBtn);
  drawMute(game);
}

export function drawMute(game: Game) {
  // A gold coin button drawn on a 100 x 100 grid around (0, 0), then scaled to the sign.
  // On: gold coin, dark speaker with two sound waves. Off: silver coin, speaker and a red cross.
  const g = game.muteG, c = game.cfg.theme, m = sfx.isMuted();
  const rim = m ? 0x6f6878 : c.coinDark, face = m ? 0xb9b2c2 : c.coin, shine = m ? 0xe6e1ee : c.coinLight;
  const ink = m ? 0x3b3543 : 0x4a2306;
  g.clear();
  g.circle(0, 4, 40).fill({ color: 0x000000, alpha: 0.4 });      // drop shadow
  g.circle(0, 0, 40).fill(rim);                                   // coin edge
  g.circle(0, -2, 34).fill(face);                                 // coin face
  g.circle(0, -2, 34).stroke({ width: 2.5, color: rim, alpha: 0.6 });
  g.ellipse(-6, -18, 20, 9).fill({ color: shine, alpha: 0.55 });  // top shine
  // speaker: one rounded shape (box + cone)
  g.poly([-22, -10, -13, -10, 0, -21, 0, 17, -13, 6, -22, 6], true).fill(ink).stroke({ width: 4, color: ink, join: 'round' });
  if (m) {
    g.moveTo(9, -11).lineTo(25, 5).stroke({ width: 6, color: c.hot, cap: 'round' });
    g.moveTo(25, -11).lineTo(9, 5).stroke({ width: 6, color: c.hot, cap: 'round' });
  } else {
    g.arc(2, -2, 11, -0.85, 0.85).stroke({ width: 5, color: ink, cap: 'round' });
    g.arc(2, -2, 21, -0.85, 0.85).stroke({ width: 5, color: ink, cap: 'round' });
  }
}

export function showEnd(game: Game) {
  if (game.state === 'end') return;
  game.state = 'end';
  track('endcard_shown', { win: Math.round(game.win.value) });
  showHand(game, false);
  buildEnd(game);
  game.end.alpha = 0;
  gsap.to(game.hud, { alpha: 0, duration: 0.4 });
  gsap.to(game.end, { alpha: 1, duration: 0.5 });
}

export function buildEnd(game: Game) {
  game.end.removeChildren().forEach(c => c.destroy());
  const c = game.cfg.theme, u = game.u, w = game.w, h = game.h;
  const bg = new Graphics().rect(0, 0, w, h).fill({ color: c.bg, alpha: 0.9 });
  bg.eventMode = 'static';
  game.end.addChild(bg);
  for (let i = 0; i < 9; i++) {
    const s = new Sprite(i === 8 ? game.tex.gem : game.tex.big);
    s.anchor.set(0.5);
    s.scale.set(((u * 9) / game.tex.big.width) * 1.6);
    const row = i < 4 ? 0 : i < 7 ? 1 : 2;
    const idx = i < 4 ? i : i < 7 ? i - 4 : i - 7;
    const n = [4, 3, 2][row];
    s.position.set(w / 2 + (idx - (n - 1) / 2) * u * 11 + (i === 8 ? u * 5.5 : 0), h * 0.3 - row * u * 6);
    if (i === 8) s.position.set(w / 2, h * 0.3 - u * 19);
    game.end.addChild(s);
    gsap.from(s, { y: s.y - h * 0.4, duration: 0.5, delay: i * 0.05, ease: 'bounce.out' });
  }
  const title = new Text({ text: game.cfg.copy.title, style: textStyle(Math.min(u * 13, w / 8), c.coin, c.coinDark) });
  title.anchor.set(0.5);
  title.position.set(w / 2, h * 0.43);
  const sub = new Text({ text: game.cfg.copy.subtitle, style: textStyle(u * 5, 0xffffff) });
  sub.anchor.set(0.5);
  sub.position.set(w / 2, h * 0.43 + u * 10);
  game.end.addChild(title, sub);
  const btn = new Container();
  const bw = Math.min(w * 0.7, u * 70), bh = u * 14;
  const b = new Graphics();
  b.roundRect(-bw / 2, -bh / 2 + u, bw, bh, bh / 2).fill(c.pusherDark);
  b.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2).fill(c.accent);
  b.roundRect(-bw / 2 + bh * 0.3, -bh / 2 + u * 1.2, bw - bh * 0.6, bh * 0.22, bh * 0.11).fill({ color: 0xffffff, alpha: 0.35 });
  const bt = new Text({ text: game.cfg.copy.cta, style: textStyle(u * 7, 0xffffff, c.pusherDark) });
  bt.anchor.set(0.5);
  btn.addChild(b, bt);
  btn.position.set(w / 2, h * 0.68);
  btn.eventMode = 'static';
  btn.hitArea = new Rectangle(-bw / 2, -bh / 2, bw, bh + u);
  btn.cursor = 'pointer';
  btn.on('pointertap', () => {
    sfx.ctaPop();
    track('cta_click');
    openStore(game.cfg.store.ios, game.cfg.store.android);
  });
  game.end.addChild(btn);
  gsap.to(btn.scale, { x: 1.08, y: 1.08, yoyo: true, repeat: -1, duration: 0.55, ease: 'sine.inOut' });
}
