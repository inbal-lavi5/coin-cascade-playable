import { Application, Container, Graphics, Sprite, Text, Texture, TextStyleOptions } from 'pixi.js';
import gsap from 'gsap';
import { TABLE, Disc } from './physics';
import { makeBoard, Board } from './scenario';
import { AdConfig } from './config';
import * as sfx from './audio';
import { track } from './analytics';
import { openStore } from './mraid';

type State = 'waiting' | 'play' | 'win' | 'end';

interface Particle { s: Sprite; vx: number; vy: number; spin: number; life: number; floor: number }

let FORE = 0.62;          // how much the table is squashed vertically (fake perspective); adapts to screen shape
const BACK_SCALE = 0.72;  // far end of the table is drawn smaller than the near end
const STEP = 1 / 120;     // physics step
const AD_TIMEOUT = 28;    // seconds: go to the end card even if the player stops playing

export class Game {
  private board: Board;
  private state: State = 'waiting';
  private root = new Container();
  private shake = new Container();
  private tableG = new Graphics();
  private coins = new Container();
  private fx = new Container();
  private hud = new Container();
  private end = new Container();
  private flash = new Graphics();
  private sprites = new Map<number, Sprite>();
  private tower = new Container();
  private towerCoins: Sprite[] = [];
  private particles: Particle[] = [];
  private coinTex!: Texture;
  private bigCoinTex!: Texture;
  private hand = new Container();
  private hook!: Text;
  private winText!: Text;
  private winLabel!: Text;
  private win = { value: 0 };
  private shown = 0;
  private taps = 0;
  private lastTap = 0;
  private lastDrop = -1;
  private clock = 0;
  private acc = 0;
  private shakeAmt = 0;
  // layout
  private k = 1; private cx = 0; private top = 0; private w = 0; private h = 0; private u = 1;

  constructor(private app: Application, private cfg: AdConfig) {
    this.board = makeBoard();
    this.board.world.onFall = d => this.onFall(d);
    this.makeTextures();
    this.shake.addChild(this.tableG, this.coins, this.fx);
    this.coins.sortableChildren = true;
    this.root.addChild(this.shake, this.hud, this.flash, this.end);
    app.stage.addChild(this.root);
    this.buildTower();
    this.buildHud();
    this.layout();
    window.addEventListener('resize', () => this.layout());
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    app.stage.on('pointerdown', e => this.onTap(e.global.x));
    app.ticker.add(t => this.update(Math.min(t.deltaMS / 1000, 0.05)));
  }

  /** Called by the ad container (MRAID) once the ad is visible. */
  start() {
    if (this.state !== 'waiting') return;
    this.state = 'play';
    this.clock = 0;
    track('ad_start');
    this.showHand(true);
  }

  setPaused(p: boolean) {
    if (p) { this.app.ticker.stop(); gsap.globalTimeline.pause(); } else { this.app.ticker.start(); gsap.globalTimeline.resume(); }
    sfx.setAudioPaused(p);
  }

  // ---------- textures ----------
  private coinGraphic(rx: number) {
    const c = this.cfg.theme;
    const ry = rx * 0.5, rim = rx * 0.18;
    const g = new Graphics();
    g.ellipse(rx, ry + rim, rx, ry).fill(c.coinDark);
    g.rect(0, ry, rx * 2, rim).fill(c.coinDark);
    g.ellipse(rx, ry, rx, ry).fill(c.coin);
    g.ellipse(rx, ry, rx * 0.68, ry * 0.68).stroke({ width: rx * 0.08, color: c.coinDark, alpha: 0.55 });
    g.ellipse(rx * 0.72, ry * 0.62, rx * 0.34, ry * 0.22).fill({ color: c.coinLight, alpha: 0.75 });
    // small star emblem
    const pts: number[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? rx * 0.14 : rx * 0.32;
      pts.push(rx + Math.cos(a) * rr, ry + Math.sin(a) * rr * 0.5);
    }
    g.poly(pts).fill({ color: c.coinDark, alpha: 0.6 });
    return g;
  }

  private makeTextures() {
    const r = this.app.renderer;
    this.coinTex = r.generateTexture({ target: this.coinGraphic(48), resolution: 2 });
    this.bigCoinTex = r.generateTexture({ target: this.coinGraphic(64), resolution: 2 });
  }

  // ---------- layout & projection ----------
  private layout() {
    const w = this.app.screen.width, h = this.app.screen.height;
    this.w = w; this.h = h; this.u = Math.min(w, h) / 100;
    const safeTop = h * 0.24, safeBottom = h * 0.2;
    const availH = h - safeTop - safeBottom;
    // Tall phones get a less squashed table so it fills the screen; wide screens keep the flatter look.
    FORE = Math.max(0.55, Math.min(0.9, (availH / TABLE.L) / ((w * 0.92) / TABLE.W)));
    this.k = Math.min((w * 0.92) / TABLE.W, availH / (TABLE.L * FORE));
    this.cx = w / 2;
    this.top = safeTop + (availH - TABLE.L * FORE * this.k) * 0.5;
    this.app.stage.hitArea = this.app.screen;
    this.layoutHud();
    if (this.state === 'end') this.buildEnd();
  }

  private scaleAt(y: number) { return BACK_SCALE + (1 - BACK_SCALE) * (y / TABLE.L); }
  private sx(x: number, y: number) { return this.cx + x * this.k * this.scaleAt(y); }
  private sy(y: number) { return this.top + y * this.k * FORE; }

  // ---------- input ----------
  private onTap(px: number) {
    sfx.unlockAudio();
    if (this.state !== 'play') return;
    if (this.clock - this.lastDrop < 0.12) return;
    this.lastDrop = this.clock;
    this.taps++;
    this.lastTap = this.clock;
    if (this.taps === 1) track('first_tap'); else track('tap', { n: this.taps });
    this.showHand(false);
    gsap.to(this.hook, { alpha: 0, duration: 0.3 });

    const yLand = this.board.world.pusher.front + 0.75;
    const tx = Math.max(-4.3, Math.min(4.3, (px - this.cx) / (this.k * this.scaleAt(yLand))));
    const s = new Sprite(this.coinTex);
    s.anchor.set(0.5, 0.45);
    const target = this.coinSize(0.55, yLand);
    s.scale.set(target * 1.8);
    s.position.set(this.sx(tx, yLand), this.top - this.u * 14);
    s.zIndex = 1000;
    this.coins.addChild(s);
    gsap.to(s, { y: this.sy(yLand), duration: 0.26, ease: 'power2.in' });
    gsap.to(s.scale, {
      x: target, y: target, duration: 0.26, ease: 'power2.in', onComplete: () => {
        const d = this.board.world.add(tx, this.board.world.pusher.front + 0.75);
        this.sprites.set(d.id, s);
        // Assist: every coin nudges the tower, so the big moment arrives within a few taps.
        const tw = this.board.tower;
        if (!tw.fallen) tw.vy += 7 / Math.max(3, this.cfg.tapsToCollapse) * 0.75;
        sfx.drop();
        gsap.fromTo(s.scale, { y: target * 0.7 }, { y: target, duration: 0.2, ease: 'back.out(3)' });
        this.shakeAmt = Math.max(this.shakeAmt, this.u * 0.4);
      },
    });
  }

  private coinSize(r: number, y: number) { return (2 * r * this.k * this.scaleAt(y)) / this.coinTex.width; }

  // ---------- frame update ----------
  private update(dt: number) {
    this.clock += dt;
    const world = this.board.world;
    if (this.state === 'play' || this.state === 'win') {
      this.acc += dt;
      while (this.acc >= STEP) { world.step(STEP); this.acc -= STEP; }
    }
    if (this.state === 'play') {
      if (this.clock - this.lastTap > 3 && !this.hand.visible) this.showHand(true);
      if (this.clock > AD_TIMEOUT) this.showEnd();
    }
    this.drawTable();
    this.syncCoins();
    this.updateTower();
    this.updateParticles(dt);
    // counter
    const v = Math.round(this.win.value);
    if (v !== this.shown) { this.shown = v; this.winText.text = v.toLocaleString('en-US'); }
    // screen shake
    this.shakeAmt *= Math.pow(0.002, dt);
    this.shake.position.set((Math.random() - 0.5) * this.shakeAmt, (Math.random() - 0.5) * this.shakeAmt);
    if (this.hand.visible) {
      const p = (this.clock * 1.6) % 1;
      this.hand.scale.set(1 - 0.15 * Math.sin(p * Math.PI));
    }
    if (this.hook.alpha > 0) this.hook.y = this.hookY + Math.sin(this.clock * 4) * this.u * 0.8;
  }
  private hookY = 0;

  private drawTable() {
    const g = this.tableG, c = this.cfg.theme, { W, L } = TABLE;
    const pf = this.board.world.pusher.front;
    g.clear();
    g.rect(0, 0, this.w, this.h).fill(c.bg);
    // cabinet
    const pad = this.u * 3;
    g.roundRect(this.sx(-W / 2, 0) - pad * 2, this.sy(0) - this.u * 10, this.sx(W / 2, 0) - this.sx(-W / 2, 0) + pad * 4, this.u * 12, this.u * 3).fill(c.bg2);
    const corners = (y0: number, y1: number) => [this.sx(-W / 2, y0), this.sy(y0), this.sx(W / 2, y0), this.sy(y0), this.sx(W / 2, y1), this.sy(y1), this.sx(-W / 2, y1), this.sy(y1)];
    // side rails
    g.poly([this.sx(-W / 2, 0) - pad, this.sy(0), this.sx(-W / 2, 0), this.sy(0), this.sx(-W / 2, L), this.sy(L), this.sx(-W / 2, L) - pad * 1.3, this.sy(L)]).fill(c.bg2);
    g.poly([this.sx(W / 2, 0), this.sy(0), this.sx(W / 2, 0) + pad, this.sy(0), this.sx(W / 2, L) + pad * 1.3, this.sy(L), this.sx(W / 2, L), this.sy(L)]).fill(c.bg2);
    // play field, with lighter bands for depth
    g.poly(corners(0, L)).fill(c.table);
    for (let i = 1; i < 7; i++) g.poly(corners(L * i / 7, L * i / 7 + 0.04)).fill({ color: 0x000000, alpha: 0.12 });
    // pusher: top face then front face
    g.poly(corners(0, pf)).fill(c.pusher);
    const face = this.u * 2.2;
    g.poly([this.sx(-W / 2, pf), this.sy(pf), this.sx(W / 2, pf), this.sy(pf), this.sx(W / 2, pf), this.sy(pf) + face, this.sx(-W / 2, pf), this.sy(pf) + face]).fill(c.accent);
    for (let i = 1; i < 4; i++) g.poly(corners(pf * i / 4, pf * i / 4 + 0.05)).fill({ color: 0x000000, alpha: 0.15 });
    g.poly(corners(0, 0.25)).fill({ color: 0xffffff, alpha: 0.12 });
    // front lip, glowing in the hook phase
    const glow = this.state === 'play' ? 0.5 + 0.5 * Math.sin(this.clock * 6) : 0.4;
    g.rect(this.sx(-W / 2, L) - pad * 1.3, this.sy(L), this.sx(W / 2, L) - this.sx(-W / 2, L) + pad * 2.6, this.u * 1.6).fill(c.tableEdge);
    g.rect(this.sx(-W / 2, L) - pad * 1.3, this.sy(L) - this.u * 0.6, this.sx(W / 2, L) - this.sx(-W / 2, L) + pad * 2.6, this.u * 0.6).fill({ color: c.accent, alpha: glow * 0.8 });
    // tray where coins land
    const trayY = this.sy(L) + this.u * 9;
    g.roundRect(this.sx(-W / 2, L) - pad, trayY, this.sx(W / 2, L) - this.sx(-W / 2, L) + pad * 2, this.u * 5, this.u * 2).fill(c.bg2);
    g.roundRect(this.sx(-W / 2, L), trayY + this.u * 1, this.sx(W / 2, L) - this.sx(-W / 2, L), this.u * 2.4, this.u * 1.2).fill({ color: 0x000000, alpha: 0.5 });
  }

  private syncCoins() {
    for (const d of this.board.world.discs) {
      if (d.kind !== 'coin' || d.fallen) continue;
      let s = this.sprites.get(d.id);
      if (!s) {
        s = new Sprite(this.coinTex);
        s.anchor.set(0.5, 0.45);
        this.coins.addChild(s);
        this.sprites.set(d.id, s);
      }
      s.position.set(this.sx(d.x, d.y), this.sy(d.y));
      s.scale.set(this.coinSize(d.r, d.y));
      s.zIndex = d.y;
    }
  }

  // ---------- tower ----------
  private buildTower() {
    for (let i = 0; i < 15; i++) {
      const s = new Sprite(this.bigCoinTex);
      s.anchor.set(0.5, 0.45);
      this.tower.addChild(s);
      this.towerCoins.push(s);
    }
    this.coins.addChild(this.tower);
  }

  private updateTower() {
    const t = this.board.tower;
    if (t.fallen) { this.tower.visible = false; return; }
    const { L } = TABLE;
    const near = Math.max(0, Math.min(1, (t.y - (L - 1.4)) / 1.4)); // 0 = safe, 1 = about to fall
    const sc = (2 * t.r * this.k * this.scaleAt(t.y)) / this.bigCoinTex.width;
    const step = this.bigCoinTex.height * sc * 0.2;
    const wob = Math.sin(this.clock * (6 + near * 10)) * (0.15 + near) ;
    this.towerCoins.forEach((s, i) => {
      s.scale.set(sc);
      const lean = (i / 15) ** 2;
      s.position.set(wob * lean * this.u * 2.2 + Math.sin(i * 2.1) * this.u * 0.35, -i * step + near * lean * this.u * 3);
    });
    this.tower.position.set(this.sx(t.x, t.y), this.sy(t.y));
    this.tower.zIndex = t.y;
  }

  // ---------- falling coins & wins ----------
  private onFall(d: Disc) {
    if (d.kind === 'tower') { this.bigWin(d); return; }
    const s = this.sprites.get(d.id);
    this.sprites.delete(d.id);
    if (!s) return;
    this.coins.removeChild(s);
    this.fx.addChild(s);
    this.particles.push({ s, vx: d.vx * this.k * 0.3, vy: this.u * 10, spin: 6 + Math.random() * 8, life: 0, floor: this.sy(TABLE.L) + this.u * 11 });
    if (this.state === 'play' || this.state === 'win') {
      const amount = this.state === 'win' ? 50 : 10;
      gsap.to(this.win, { value: this.win.value + amount, duration: 0.3 });
      track('coin_win', { amount });
      if (this.state === 'play') { sfx.smallWin(); this.floatText(`+${amount}`, s.x, s.y); }
      else if (Math.random() < 0.5) sfx.clink(0.5);
    }
  }

  private updateParticles(dt: number) {
    const g = this.u * 260;
    for (const p of this.particles) {
      p.life += dt;
      p.vy += g * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      p.s.rotation += p.spin * dt * 0.1;
      const base = Math.abs(p.s.scale.y);
      p.s.scale.x = base * Math.cos(p.life * p.spin);
      if (p.s.y > p.floor) { p.s.alpha -= dt * 6; }
    }
    this.particles = this.particles.filter(p => {
      if (p.s.alpha <= 0 || p.s.y > this.h + 100) { p.s.destroy(); return false; }
      return true;
    });
  }

  private floatText(txt: string, x: number, y: number) {
    const t = new Text({ text: txt, style: this.style(this.u * 5, this.cfg.theme.coinLight) });
    t.anchor.set(0.5);
    t.position.set(x, y);
    this.fx.addChild(t);
    gsap.to(t, { y: y - this.u * 10, alpha: 0, duration: 0.9, ease: 'power1.out', onComplete: () => t.destroy() });
  }

  private bigWin(d: Disc) {
    if (this.state !== 'play') return;
    this.state = 'win';
    track('tower_fall', { taps: this.taps });
    this.showHand(false);
    sfx.collapse();
    this.shakeAmt = this.u * 4;
    this.flash.clear().rect(0, 0, this.w, this.h).fill(0xffffff);
    this.flash.alpha = 0.7;
    gsap.to(this.flash, { alpha: 0, duration: 0.5 });
    // The tower bursts into a fountain of coins.
    const x0 = this.tower.x, y0 = this.tower.y;
    for (let i = 0; i < 70; i++) {
      const s = new Sprite(this.coinTex);
      s.anchor.set(0.5);
      s.scale.set(this.coinSize(0.55, TABLE.L) * (0.8 + Math.random() * 0.5));
      s.position.set(x0 + (Math.random() - 0.5) * this.u * 8, y0 - Math.random() * this.u * 20);
      this.fx.addChild(s);
      this.particles.push({ s, vx: (Math.random() - 0.5) * this.u * 90, vy: -this.u * (40 + Math.random() * 90), spin: 5 + Math.random() * 12, life: 0, floor: this.h * 0.9 });
    }
    // Cascade: the whole front of the table spills over.
    for (const c of this.board.world.discs) if (!c.fallen && c.y > TABLE.L - 6) c.vy += 6 + Math.random() * 10 * (c.y / TABLE.L);
    gsap.delayedCall(0.35, () => this.bigWinBanner());
    gsap.delayedCall(4.2, () => this.showEnd());
  }

  private bigWinBanner() {
    sfx.fanfare();
    const c = this.cfg.theme;
    const rays = new Graphics();
    const R = this.u * 60;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, b = a + Math.PI / 22;
      rays.poly([0, 0, Math.cos(a) * R, Math.sin(a) * R, Math.cos(b) * R, Math.sin(b) * R]).fill({ color: c.coinLight, alpha: 0.18 });
    }
    rays.position.set(this.w / 2, this.h * 0.42);
    this.hud.addChildAt(rays, 0);
    gsap.to(rays, { rotation: Math.PI, duration: 6, ease: 'none' });
    const t = new Text({ text: this.cfg.copy.bigWin, style: this.style(this.u * 15, c.coin, c.coinDark) });
    t.anchor.set(0.5);
    t.position.set(this.w / 2, this.h * 0.42);
    t.scale.set(0);
    this.hud.addChild(t);
    gsap.to(t.scale, { x: 1, y: 1, duration: 0.7, ease: 'elastic.out(1, 0.5)' });
    gsap.to(t, { rotation: 0.04, yoyo: true, repeat: -1, duration: 0.4, ease: 'sine.inOut' });
    const target = this.win.value + 5000;
    let last = 0;
    gsap.to(this.win, {
      value: target, duration: 2.4, ease: 'power2.out',
      onUpdate: () => { if (this.clock - last > 0.05) { last = this.clock; sfx.tick(); } },
    });
    gsap.fromTo(this.winText.scale, { x: 1.4, y: 1.4 }, { x: 1, y: 1, duration: 0.5, repeat: 4, ease: 'back.out(2)' });
  }

  // ---------- HUD ----------
  private style(size: number, fill: number, stroke = 0x2a0710): TextStyleOptions {
    return {
      fontFamily: 'Lilita One, Arial Black, sans-serif', fontSize: size, fill,
      stroke: { color: stroke, width: size * 0.16, join: 'round' },
      dropShadow: { color: 0x000000, alpha: 0.45, blur: 2, distance: size * 0.07, angle: Math.PI / 2 },
      align: 'center',
    };
  }

  private buildHud() {
    const c = this.cfg.theme;
    this.winLabel = new Text({ text: 'WIN', style: this.style(20, c.accent) });
    this.winText = new Text({ text: '0', style: this.style(40, c.coin, c.coinDark) });
    this.hook = new Text({ text: this.cfg.copy.hook, style: this.style(30, 0xffffff) });
    [this.winLabel, this.winText, this.hook].forEach(t => t.anchor.set(0.5));
    // simple hand icon: palm + pointing finger + tap ring
    const hg = new Graphics();
    hg.circle(0, 0, 26).stroke({ width: 5, color: 0xffffff, alpha: 0.8 });
    hg.roundRect(-6, 0, 12, 40, 6).fill(0xffffff).stroke({ width: 3, color: 0x2a0710 });
    hg.roundRect(-16, 26, 34, 36, 12).fill(0xffffff).stroke({ width: 3, color: 0x2a0710 });
    this.hand.addChild(hg);
    this.hud.addChild(this.winLabel, this.winText, this.hook, this.hand);
    this.hand.visible = false;
  }

  private layoutHud() {
    const u = this.u;
    this.winLabel.style.fontSize = u * 4;
    this.winText.style.fontSize = u * 9;
    this.hook.style.fontSize = Math.min(u * 7, this.w / 12);
    const wide = this.w > this.h * 1.25;
    if (wide) {
      // Landscape: counter on the left, instruction on the right, so neither covers the table.
      const side = (this.sx(-TABLE.W / 2, TABLE.L) - u * 4) / 2;
      this.winLabel.position.set(side, this.h * 0.4);
      this.winText.position.set(side, this.h * 0.4 + u * 6.5);
      this.hook.style.wordWrap = true;
      this.hook.style.wordWrapWidth = side * 1.6;
      this.hook.style.fontSize = Math.min(u * 8, side / 4);
      this.hookY = this.h * 0.45;
      this.hook.position.set(this.w - side, this.hookY);
    } else {
      this.hook.style.wordWrap = false;
      this.winLabel.position.set(this.w / 2, this.h * 0.12);
      this.winText.position.set(this.w / 2, this.h * 0.12 + u * 6.5);
      this.hookY = this.sy(0) - u * 13;
      this.hook.position.set(this.w / 2, this.hookY);
    }
    this.hand.scale.set(u / 10);
    this.placeHand();
  }

  private placeHand() {
    const y = this.board.world.pusher.front + 1.2;
    this.hand.position.set(this.sx(this.board.tower.x, y), this.sy(y));
  }

  private showHand(v: boolean) {
    this.hand.visible = v;
    if (v) this.placeHand();
  }

  // ---------- end card ----------
  private showEnd() {
    if (this.state === 'end') return;
    this.state = 'end';
    track('endcard_shown', { win: Math.round(this.win.value) });
    this.showHand(false);
    this.buildEnd();
    this.end.alpha = 0;
    gsap.to(this.hud, { alpha: 0, duration: 0.4 });
    gsap.to(this.end, { alpha: 1, duration: 0.5 });
  }

  private buildEnd() {
    this.end.removeChildren().forEach(c => c.destroy());
    const c = this.cfg.theme, u = this.u, w = this.w, h = this.h;
    const bg = new Graphics().rect(0, 0, w, h).fill({ color: c.bg, alpha: 0.92 });
    bg.eventMode = 'static';
    this.end.addChild(bg);
    // logo: a little pile of coins above the title
    for (let i = 0; i < 9; i++) {
      const s = new Sprite(this.bigCoinTex);
      s.anchor.set(0.5);
      s.scale.set((u * 9) / this.bigCoinTex.width * 1.6);
      const row = i < 4 ? 0 : i < 7 ? 1 : 2;
      const idx = i < 4 ? i : i < 7 ? i - 4 : i - 7;
      const n = [4, 3, 2][row];
      s.position.set(w / 2 + (idx - (n - 1) / 2) * u * 11, h * 0.3 - row * u * 6);
      this.end.addChild(s);
      gsap.from(s, { y: s.y - h * 0.4, duration: 0.5, delay: i * 0.05, ease: 'bounce.out' });
    }
    const title = new Text({ text: this.cfg.copy.title, style: this.style(Math.min(u * 13, w / 8), c.coin, c.coinDark) });
    title.anchor.set(0.5);
    title.position.set(w / 2, h * 0.43);
    const sub = new Text({ text: this.cfg.copy.subtitle, style: this.style(u * 5, 0xffffff) });
    sub.anchor.set(0.5);
    sub.position.set(w / 2, h * 0.43 + u * 10);
    this.end.addChild(title, sub);
    // call-to-action button
    const btn = new Container();
    const bw = Math.min(w * 0.7, u * 70), bh = u * 14;
    const b = new Graphics();
    b.roundRect(-bw / 2, -bh / 2 + u, bw, bh, bh / 2).fill(c.pusherDark);
    b.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2).fill(c.accent);
    const bt = new Text({ text: this.cfg.copy.cta, style: this.style(u * 7, 0xffffff, c.pusherDark) });
    bt.anchor.set(0.5);
    btn.addChild(b, bt);
    btn.position.set(w / 2, h * 0.68);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.on('pointertap', () => {
      sfx.ctaPop();
      track('cta_click');
      openStore(this.cfg.store.ios, this.cfg.store.android);
    });
    this.end.addChild(btn);
    gsap.to(btn.scale, { x: 1.08, y: 1.08, yoyo: true, repeat: -1, duration: 0.55, ease: 'sine.inOut' });
  }
}
