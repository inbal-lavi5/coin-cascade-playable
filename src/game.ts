import { Application, Container, Graphics, Rectangle, Sprite, Text, Texture, TextStyleOptions } from 'pixi.js';
import gsap from 'gsap';
import { TABLE, Disc } from './physics';
import { makeBoard, Board, rng } from './scenario';
import { AdConfig } from './config';
import * as sfx from './audio';
import { track } from './analytics';
import { openStore } from './mraid';
import { PlinkoSim, BOARD, BINS, dividers, Ball } from './plinkoSim';

type State = 'waiting' | 'play' | 'win' | 'end';
type Phase = 'plinko' | 'transition' | 'pusher';

/** A coin that is no longer on the table: falling into the tray, bursting out, or raining from the sky. */
interface Particle {
  s: Sprite; vx: number; vy: number; spin: number; life: number;
  mode: 'tray' | 'rain';
  bounced: boolean; settled: boolean;
}

const BACK_SCALE = 0.72;  // far end of the table is drawn smaller than the near end
const STEP = 1 / 120;     // physics step
const AD_TIMEOUT = 28;    // seconds: go to the end card even if the player stops playing
const COIN_VALUE = 10, GEM_VALUE = 100;
const TIER_WIN = [2500, 5000, 10000]; // amount added at each win tier
const TOWER_COINS = 22;

export class Game {
  private board: Board;
  private state: State = 'waiting';
  // layers (back to front)
  private root = new Container();
  private bg = new Graphics();
  private bokeh = new Container();
  private cam = new Container();          // everything the camera zooms and shakes
  private cabinet = new Graphics();
  private bulbs = new Container();
  private tableG = new Graphics();
  private coins = new Container();
  private fx = new Container();
  private trayFront = new Graphics();
  private rainLayer = new Container();
  private hud = new Container();
  private flash = new Graphics();
  private end = new Container();
  // objects
  private sprites = new Map<number, Sprite>();
  private tower = new Container();
  private towerCoins: Sprite[] = [];
  private particles: Particle[] = [];
  private pile: Sprite[] = [];
  private buckets: number[] = [];
  private tex: Record<'coin' | 'big' | 'gem' | 'star' | 'face' | 'fish' | 'chest', Texture> = {} as any;
  // win sequence
  private fountainUntil = 0;
  private banner: Text | null = null;
  private rays: Graphics | null = null;
  // peg-board mini game (Peg Board variant)
  private phase: Phase = 'pusher';
  private plinko: PlinkoSim | null = null;
  private tableGroup = new Container();
  private plinkoLayer = new Container();
  private boardG = new Graphics();
  private pegG = new Graphics();
  private binLabels = new Container();
  private ballSprites = new Map<number, Sprite>();
  private board2 = { x: 0, y: 0, s: 1 };
  private drops = 0;
  // world decoration (sea)
  private decorLayer = new Container();
  private decor = new Graphics();
  private fish: Sprite[] = [];
  private chest: Sprite | null = null;
  // mute button
  private topUi = new Container();
  private muteBtn = new Container();
  private muteG = new Graphics();
  // cannon mechanic
  private cannon = new Container();
  private barrel = new Graphics();
  private aimG = new Graphics();
  private aiming = false;
  private aim = { x: 0, y: 10 };
  private cannonPos = { x: 0, y: 0 };
  private musicOn = false;
  private hand = new Container();
  private hook!: Text;
  private winText!: Text;
  private signTitle!: Text;
  private win = { value: 0 };
  private shown = 0;
  // timing
  private taps = 0; private lastTap = 0; private lastDrop = -1;
  private clock = 0; private acc = 0; private timeScale = 1; private frozen = false;
  private shakeAmt = 0; private nextGlint = 0; private almostShown = false; private lastPileSound = 0;
  private camState = { zoom: 1, fx: 0, fy: 0 };
  // layout
  private k = 1; private fore = 0.62; private cx = 0; private top = 0; private w = 0; private h = 0; private u = 1;
  private tray = { left: 0, right: 0, top: 0, floor: 0 };
  private sign = { x: 0, y: 0, w: 0, h: 0 };
  private hookY = 0; private wide = false;

  constructor(private app: Application, private cfg: AdConfig) {
    this.board = makeBoard();
    this.board.world.onFall = d => this.onFall(d);
    this.makeTextures();
    this.coins.sortableChildren = true;
    this.tableGroup.addChild(this.tableG, this.coins, this.fx, this.trayFront);
    this.plinkoLayer.addChild(this.boardG, this.binLabels, this.pegG);
    this.cam.addChild(this.cabinet, this.bulbs, this.tableGroup, this.plinkoLayer, this.aimG, this.cannon);
    this.decorLayer.addChild(this.decor);
    this.root.addChild(this.bg, this.decorLayer, this.bokeh, this.cam, this.rainLayer, this.hud, this.flash, this.end, this.topUi);
    app.stage.addChild(this.root);
    // Full-screen effect layers must not swallow taps meant for the jars or the CTA button below/above them.
    this.flash.eventMode = 'none';
    this.rainLayer.eventMode = 'none';
    this.hand.eventMode = 'none';
    sfx.setWorld(cfg.world);
    this.buildBokeh();
    this.buildTower();
    this.buildHud();
    this.buildMute();
    if (cfg.world === 'sea') this.buildSea();
    if (cfg.game === 'plinko') this.setupPlinko();
    this.layout();
    // Re-layout after the renderer has resized (rotation, window resize, the gallery's rotate button).
    app.renderer.on('resize', () => this.layout());
    window.addEventListener('resize', () => requestAnimationFrame(() => this.layout()));
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    if (cfg.mechanic === 'cannon') {
      this.buildCannon();
      app.stage.on('pointerdown', e => { this.firstInput(); if (this.state !== 'play') return; this.aiming = true; this.setAim(e.global.x, e.global.y); });
      app.stage.on('pointermove', e => { if (this.aiming) this.setAim(e.global.x, e.global.y); });
      const release = () => { if (!this.aiming) return; this.aiming = false; this.aimG.clear(); this.fire(); };
      app.stage.on('pointerup', release);
      app.stage.on('pointerupoutside', release);
    } else {
      app.stage.on('pointerdown', e => {
        this.firstInput();
        if (this.phase === 'plinko') this.dropPlinko(e.global.x); else if (this.phase === 'pusher') this.onTap(e.global.x);
      });
    }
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

  // =====================================================================
  // Textures, all drawn in code
  // =====================================================================
  private coinGraphic(rx: number) {
    const c = this.cfg.theme;
    const ry = rx * 0.5, rim = rx * 0.2;
    const g = new Graphics();
    g.ellipse(rx, ry + rim, rx, ry).fill(c.coinDark);
    g.rect(0, ry, rx * 2, rim).fill(c.coinDark);
    for (let i = 0; i < 14; i++) { const x = (i + 0.5) * (rx * 2 / 14); g.rect(x, ry + rim * 0.2, rx * 0.04, rim * 0.9).fill({ color: 0x000000, alpha: 0.15 }); }
    g.ellipse(rx, ry, rx, ry).fill(c.coin);
    g.ellipse(rx, ry, rx * 0.7, ry * 0.7).stroke({ width: rx * 0.08, color: c.coinDark, alpha: 0.5 });
    g.ellipse(rx * 0.7, ry * 0.6, rx * 0.36, ry * 0.24).fill({ color: c.coinLight, alpha: 0.8 });
    const pts: number[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? rx * 0.14 : rx * 0.32;
      pts.push(rx + Math.cos(a) * rr, ry + Math.sin(a) * rr * 0.5);
    }
    g.poly(pts).fill({ color: c.coinDark, alpha: 0.55 });
    return g;
  }

  private gemGraphic(rx: number) {
    const ry = rx * 0.62, g = new Graphics();
    const col = this.cfg.theme.gem;
    g.ellipse(rx, ry * 1.35, rx * 0.95, ry * 0.45).fill({ color: 0x000000, alpha: 0.3 });
    g.poly([rx * 0.25, ry * 0.55, rx * 0.6, 0, rx * 1.4, 0, rx * 1.75, ry * 0.55, rx, ry * 1.5]).fill(col);
    g.poly([rx * 0.25, ry * 0.55, rx * 1.75, ry * 0.55, rx, ry * 1.5]).fill({ color: 0x000000, alpha: 0.25 });
    g.poly([rx * 0.6, 0, rx * 1.0, ry * 0.55, rx * 0.25, ry * 0.55]).fill({ color: 0xffffff, alpha: 0.35 });
    g.poly([rx * 0.8, ry * 0.12, rx * 1.1, ry * 0.12, rx * 0.95, ry * 0.4]).fill({ color: 0xffffff, alpha: 0.8 });
    return g;
  }

  private starGraphic() {
    const g = new Graphics();
    g.poly([32, 0, 38, 26, 64, 32, 38, 38, 32, 64, 26, 38, 0, 32, 26, 26]).fill(0xffffff);
    g.circle(32, 32, 6).fill(0xffffff);
    return g;
  }

  private makeTextures() {
    const r = this.app.renderer;
    this.tex.coin = r.generateTexture({ target: this.coinGraphic(48), resolution: 2 });
    this.tex.big = r.generateTexture({ target: this.coinGraphic(64), resolution: 2 });
    this.tex.gem = r.generateTexture({ target: this.gemGraphic(44), resolution: 2 });
    this.tex.star = r.generateTexture({ target: this.starGraphic(), resolution: 2 });
    // coin seen face-on (peg board), fish and treasure chest (sea world)
    const c = this.cfg.theme;
    const face = new Graphics();
    face.circle(40, 40, 40).fill(c.coinDark);
    face.circle(40, 37, 37).fill(c.coin);
    face.circle(40, 37, 27).stroke({ width: 4, color: c.coinDark, alpha: 0.5 });
    face.ellipse(28, 24, 12, 7).fill({ color: c.coinLight, alpha: 0.8 });
    const st: number[] = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 7 : 16; st.push(40 + Math.cos(a) * rr, 37 + Math.sin(a) * rr); }
    face.poly(st).fill({ color: c.coinDark, alpha: 0.6 });
    this.tex.face = r.generateTexture({ target: face, resolution: 2 });
    const fish = new Graphics();
    fish.ellipse(40, 20, 34, 16).fill(0xffffff);
    fish.poly([70, 20, 92, 4, 92, 36]).fill(0xffffff);
    fish.circle(20, 16, 3).fill(0x000000);
    this.tex.fish = r.generateTexture({ target: fish, resolution: 2 });
    const chest = new Graphics();
    chest.roundRect(0, 30, 120, 60, 8).fill(0x6b3d17).stroke({ width: 5, color: 0x2b1405 });
    chest.roundRect(0, 0, 120, 40, 18).fill(0x8a5a2b).stroke({ width: 5, color: 0x2b1405 });
    chest.rect(52, 26, 16, 22).fill(c.coin).stroke({ width: 3, color: 0x2b1405 });
    chest.rect(14, 0, 10, 90).fill({ color: c.coin, alpha: 0.9 });
    chest.rect(96, 0, 10, 90).fill({ color: c.coin, alpha: 0.9 });
    chest.ellipse(60, 30, 50, 8).fill({ color: c.coinLight, alpha: 0.9 });
    this.tex.chest = r.generateTexture({ target: chest, resolution: 2 });
  }

  // =====================================================================
  // Layout and fake perspective
  // =====================================================================
  private layout() {
    const w = this.app.screen.width, h = this.app.screen.height;
    this.w = w; this.h = h; this.u = Math.min(w, h) / 100;
    const u = this.u;
    this.wide = w > h * 1.25;
    const trayH = u * 13;
    if (!this.wide) {
      this.sign = { x: w / 2, y: h * 0.1, w: Math.min(w * 0.9, u * 92), h: u * 20 };
      const tableTop = this.sign.y + this.sign.h + u * 3;
      const bottom = h * 0.9 - u * 14; // leave room for the hint text under the tray
      this.k = (w * 0.84) / TABLE.W;
      const avail = bottom - tableTop - trayH;
      this.fore = Math.max(0.5, Math.min(0.85, avail / (TABLE.L * this.k)));
      if (TABLE.L * this.k * this.fore > avail) this.k = avail / (TABLE.L * this.fore);
      this.top = tableTop + Math.max(0, (avail - TABLE.L * this.k * this.fore) * 0.4);
    } else {
      this.sign = { x: w / 2, y: h * 0.03, w: Math.min(w * 0.5, u * 110), h: u * 17 };
      const tableTop = this.sign.y + this.sign.h + u * 2;
      this.fore = 0.6;
      const avail = h * 0.97 - tableTop - trayH - u * 6;
      this.k = Math.min((w * 0.5) / TABLE.W, avail / (TABLE.L * this.fore));
      this.top = tableTop;
    }
    this.cx = w / 2;
    const { W, L } = TABLE;
    const pad = u * 3;
    this.tray = { left: this.sx(-W / 2, L) - pad, right: this.sx(W / 2, L) + pad, top: this.sy(L) + u * 2, floor: this.sy(L) + trayH - u * 2 };
    const nb = Math.max(1, Math.floor((this.tray.right - this.tray.left) / (u * 4.5)));
    this.buckets = new Array(nb).fill(0);
    for (const s of this.pile) kill(s);
    this.pile = [];
    this.app.stage.hitArea = this.app.screen;
    this.drawBackground();
    this.drawCabinet();
    this.layoutHud();
    this.layoutBokeh();
    if (this.plinko) this.layoutPlinko();
    // Sits inside the sign's dark inner panel, clear of the bulbs around the edge.
    const btn = Math.min(u * 7.5, this.sign.h * 0.42);
    this.muteBtn.position.set(this.sign.x + this.sign.w / 2 - u * 4.5 - btn / 2, this.sign.y + this.sign.h / 2);
    this.muteBtn.scale.set(btn / 76);
    // keep win banners centred after a rotation
    if (this.banner) this.banner.position.set(w / 2, h * 0.45);
    if (this.rays) this.rays.position.set(w / 2, h * 0.45);
    if (this.state === 'end') this.buildEnd();
  }

  private scaleAt(y: number) { return BACK_SCALE + (1 - BACK_SCALE) * (y / TABLE.L); }
  private sx(x: number, y: number) { return this.cx + x * this.k * this.scaleAt(y); }
  private sy(y: number) { return this.top + y * this.k * this.fore; }
  private coinSize(r: number, y: number) { return (2 * r * this.k * this.scaleAt(y)) / this.tex.coin.width; }

  // =====================================================================
  // Background: a dark casino floor with soft lights, a spotlight and a lit-up machine
  // =====================================================================
  private drawBackground() {
    const g = this.bg, c = this.cfg.theme, w = this.w, h = this.h;
    g.clear();
    const bands = 40;
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1);
      g.rect(0, (h * i) / bands, w, h / bands + 1).fill(lerpColor(c.bg2, c.bg, Math.min(1, t * 1.4)));
    }
    if (this.cfg.world === 'sea') {
      // sandy sea floor
      g.ellipse(w / 2, h * 1.02, w * 0.9, h * 0.16).fill(0x8a6a3a);
      g.ellipse(w * 0.2, h * 1.0, w * 0.5, h * 0.1).fill(0x9c7a44);
      g.ellipse(w * 0.85, h * 1.01, w * 0.45, h * 0.09).fill(0x7a5c30);
      return;
    }
    // spotlight cone from above onto the machine
    g.poly([w / 2 - w * 0.12, 0, w / 2 + w * 0.12, 0, w / 2 + w * 0.6, h, w / 2 - w * 0.6, h]).fill({ color: c.coinLight, alpha: 0.05 });
    g.poly([w / 2 - w * 0.06, 0, w / 2 + w * 0.06, 0, w / 2 + w * 0.35, h, w / 2 - w * 0.35, h]).fill({ color: c.coinLight, alpha: 0.05 });
    // floor glow under the machine
    g.ellipse(w / 2, this.tray.floor + this.u * 6, (this.tray.right - this.tray.left) * 0.75, this.u * 9).fill({ color: c.coin, alpha: 0.12 });
  }

  private buildBokeh() {
    const c = this.cfg.theme;
    const cols = [c.coin, c.accent, 0xff2e7e, c.coinLight];
    const r = rng(3);
    for (let i = 0; i < 26; i++) {
      const g = new Graphics();
      const col = cols[i % cols.length];
      if (this.cfg.world === 'sea') {
        g.circle(0, 0, 12).fill({ color: 0xffffff, alpha: 0.06 }).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
        g.circle(-4, -4, 3).fill({ color: 0xffffff, alpha: 0.7 });
      } else {
        for (let k = 5; k >= 1; k--) g.circle(0, 0, k * 6).fill({ color: col, alpha: 0.05 });
      }
      (g as any).seed = r();
      this.bokeh.addChild(g);
    }
  }

  private layoutBokeh() {
    const r = rng(11);
    this.bokeh.children.forEach(b => {
      b.position.set(r() * this.w, r() * this.h * 0.95);
      b.scale.set((0.6 + r() * 1.6) * this.u / 5);
    });
  }

  private drawCabinet() {
    const g = this.cabinet, c = this.cfg.theme, u = this.u, { W, L } = TABLE;
    g.clear();
    const s = this.sign;
    // side columns, from the sign down to the tray
    const colW = u * 4.5;
    const leftX = Math.min(this.sx(-W / 2, 0), this.tray.left) - colW - u * 1.5;
    const rightX = Math.max(this.sx(W / 2, 0), this.tray.right) + u * 1.5;
    const colTop = s.y + s.h * 0.6, colBot = this.tray.floor + u * 3;
    const sea = this.cfg.world === 'sea';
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
    g.poly([this.sx(-W / 2, 0) - u * 2, this.sy(0) - u * 3, this.sx(W / 2, 0) + u * 2, this.sy(0) - u * 3, this.tray.right, this.tray.floor, this.tray.left, this.tray.floor]).fill({ color: 0x000000, alpha: 0.35 });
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
    const t = this.tray;
    g.roundRect(t.left, t.top - u, t.right - t.left, t.floor - t.top + u * 3, u * 2).fill(0x12030a);
    g.rect(t.left + u, t.floor - u * 0.5, t.right - t.left - u * 2, u * 2).fill({ color: c.coin, alpha: 0.15 });
    // tray front glass (drawn above falling coins)
    const f = this.trayFront;
    f.clear();
    const glassTop = t.floor - u * 0.2;
    f.roundRect(t.left - u, glassTop, t.right - t.left + u * 2, u * 5.5, u * 2).fill({ color: c.coinDark });
    f.roundRect(t.left - u, glassTop, t.right - t.left + u * 2, u * 1.2, u).fill({ color: c.coinLight, alpha: 0.7 });
    f.rect(t.left + u * 3, glassTop + u * 2.2, (t.right - t.left) * 0.5, u * 0.7).fill({ color: 0xffffff, alpha: 0.25 });
    // marquee bulbs around the sign and down the columns
    this.bulbs.removeChildren().forEach(b => b.destroy());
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
      this.bulbs.addChild(b);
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

  // =====================================================================
  // Input: tap drops a coin
  // =====================================================================
  /** Sound may only start after the player touches the ad. */
  private firstInput() {
    sfx.unlockAudio();
    if (!this.musicOn) { this.musicOn = true; sfx.startMusic(); }
  }

  private onTap(px: number) {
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
    this.dropCoinAt(tx, true);
  }

  /** Drop one coin onto the table at table-x `tx`. `assist` nudges the tower so the payoff arrives in a few taps. */
  private dropCoinAt(tx: number, assist: boolean) {
    const yLand = this.board.world.pusher.front + 0.75;
    const s = new Sprite(this.tex.coin);
    s.anchor.set(0.5, 0.45);
    const target = this.coinSize(0.55, yLand);
    s.scale.set(target * 1.6, target * 2.6); // stretched while falling (motion blur, animation 101)
    s.position.set(this.sx(tx, yLand), this.sign.y + this.sign.h);
    s.zIndex = 1000;
    this.coins.addChild(s);
    sfx.whoosh();
    gsap.to(s, { y: this.sy(yLand), duration: 0.22, ease: 'power2.in' });
    gsap.to(s.scale, {
      x: target, y: target, duration: 0.22, ease: 'power2.in', onComplete: () => {
        const d = this.board.world.add(tx, this.board.world.pusher.front + 0.75);
        this.sprites.set(d.id, s);
        const world = this.board.world;
        // Assist so the big moment arrives within a few taps, and the front row spills a little every tap.
        const tw = this.board.tower;
        if (!tw.fallen && assist) tw.vy += (7 / Math.max(3, this.cfg.tapsToCollapse)) * 0.75;
        for (const c of world.discs) if (!c.fallen && c.kind === 'coin' && c.y > TABLE.L - 1.3 && Math.random() < 0.45) c.vy += 1.5 + Math.random() * 2;
        sfx.drop();
        gsap.fromTo(s.scale, { x: target * 1.3, y: target * 0.6 }, { x: target, y: target, duration: 0.35, ease: 'elastic.out(1.2, 0.4)' });
        this.dustRing(s.x, s.y, target);
        this.sparkles(s.x, s.y, 3);
        this.shakeAmt = Math.max(this.shakeAmt, this.u * 0.6);
      },
    });
  }

  // =====================================================================
  // Frame update
  // =====================================================================
  private update(rawDt: number) {
    const dt = rawDt * this.timeScale;
    this.clock += rawDt;
    const world = this.board.world;
    if ((this.state === 'play' || this.state === 'win') && !this.frozen && this.phase === 'pusher') {
      this.acc += dt;
      while (this.acc >= STEP) { world.step(STEP); this.acc -= STEP; }
    }
    if (this.state === 'play') {
      if (this.clock - this.lastTap > 3 && !this.hand.visible && this.phase !== 'transition') this.showHand(true);
      if (this.clock > AD_TIMEOUT) this.showEnd();
    }
    this.drawTable();
    this.syncCoins();
    this.updateTower();
    this.updateParticles(dt);
    this.updateLights();
    if (this.clock < this.fountainUntil) this.emitFountain(rawDt);
    if (this.phase === 'plinko' || this.phase === 'transition') this.updatePlinko(rawDt);
    if (this.cfg.world === 'sea') this.updateSea();
    if (this.cfg.mechanic === 'cannon') this.updateCannon();
    if (this.clock > this.nextGlint && this.sprites.size) {
      this.nextGlint = this.clock + 0.18;
      const arr = [...this.sprites.values()];
      const s = arr[Math.floor(Math.random() * arr.length)];
      this.glint(s.x + (Math.random() - 0.5) * s.width * 0.5, s.y - s.height * 0.1, this.u * 2.2);
    }
    const v = Math.round(this.win.value);
    if (v !== this.shown) { this.shown = v; this.winText.text = v.toLocaleString('en-US'); }
    // camera: zoom toward a focus point, plus screen shake
    this.shakeAmt *= Math.pow(0.002, rawDt);
    const z = this.camState.zoom;
    this.cam.pivot.set(this.camState.fx || this.w / 2, this.camState.fy || this.h / 2);
    this.cam.position.set((this.camState.fx || this.w / 2) + (Math.random() - 0.5) * this.shakeAmt, (this.camState.fy || this.h / 2) + (Math.random() - 0.5) * this.shakeAmt);
    this.cam.scale.set(z);
    if (this.hand.visible) this.hand.scale.set((this.u / 6) * (1 - 0.15 * Math.sin(((this.clock * 1.6) % 1) * Math.PI)));
    if (this.hook.alpha > 0) this.hook.y = this.hookY + Math.sin(this.clock * 4) * this.u * 0.8;
  }

  private updateLights() {
    // Fast alternating bulbs only during the win; the end card stays calm (no strobing, per ad best practice).
    const party = this.state === 'win';
    const speed = party ? 16 : this.state === 'end' ? 4 : 7;
    const tick = Math.floor(this.clock * speed);
    if (this.cfg.world === 'sea' && !party) {
      this.bulbs.children.forEach((b, i) => { b.alpha = 0.6 + 0.4 * Math.sin(this.clock * 2 + i * 0.7); });
    } else this.bulbs.children.forEach((b, i) => {
      b.alpha = party ? ((i + tick) % 2 ? 1 : 0.25) : ((i + tick) % 4 === 0 ? 1 : 0.35);
    });
    this.bokeh.children.forEach((b, i) => {
      b.alpha = 0.55 + 0.45 * Math.sin(this.clock * (0.6 + (i % 5) * 0.2) + i);
      const bubbles = this.cfg.world === 'sea';
      b.y -= this.u * (bubbles ? 6 : 0.6) * (0.3 + (i % 3) * 0.2) * (1 / 60);
      if (bubbles) b.x += Math.sin(this.clock * 2 + i) * this.u * 0.05;
      if (b.y < -this.u * 10) b.y = this.h + this.u * 10;
    });
  }

  private drawTable() {
    const g = this.tableG, c = this.cfg.theme, { W, L } = TABLE, u = this.u;
    const pf = this.board.world.pusher.front;
    g.clear();
    const corners = (y0: number, y1: number) => [this.sx(-W / 2, y0), this.sy(y0), this.sx(W / 2, y0), this.sy(y0), this.sx(W / 2, y1), this.sy(y1), this.sx(-W / 2, y1), this.sy(y1)];
    const pad = u * 2.5;
    // rails
    g.poly([this.sx(-W / 2, 0) - pad, this.sy(0), this.sx(-W / 2, 0), this.sy(0), this.sx(-W / 2, L), this.sy(L), this.sx(-W / 2, L) - pad * 1.3, this.sy(L)]).fill(c.coinDark);
    g.poly([this.sx(W / 2, 0), this.sy(0), this.sx(W / 2, 0) + pad, this.sy(0), this.sx(W / 2, L) + pad * 1.3, this.sy(L), this.sx(W / 2, L), this.sy(L)]).fill(c.coinDark);
    // play field with depth bands
    g.poly(corners(0, L)).fill(c.table);
    if (this.cfg.world === 'sea') {
      // deck planks running toward the player
      for (let i = 1; i < 8; i++) { const x = -W / 2 + (W * i) / 8; g.poly([this.sx(x, 0), this.sy(0), this.sx(x + 0.06, 0), this.sy(0), this.sx(x + 0.06, L), this.sy(L), this.sx(x, L), this.sy(L)]).fill({ color: 0x000000, alpha: 0.3 }); }
      for (let i = 0; i < 6; i++) { const x = -W / 2 + 0.4 + i * 1.7, y = 1 + (i * 2.3) % L; g.circle(this.sx(x, y), this.sy(y), u * 0.35).fill({ color: 0x000000, alpha: 0.35 }); }
    } else {
      for (let i = 1; i < 8; i++) g.poly(corners(L * i / 8, L * i / 8 + 0.05)).fill({ color: 0x000000, alpha: 0.1 });
    }
    g.poly(corners(L - 2.5, L)).fill({ color: c.coin, alpha: 0.06 });
    // pusher: top face, stripes, and a lit front face
    g.poly(corners(0, pf)).fill(c.pusher);
    for (let i = 1; i < 4; i++) g.poly(corners(pf * i / 4, pf * i / 4 + 0.05)).fill({ color: 0x000000, alpha: 0.15 });
    const face = u * 2.2;
    g.poly([this.sx(-W / 2, pf), this.sy(pf), this.sx(W / 2, pf), this.sy(pf), this.sx(W / 2, pf), this.sy(pf) + face, this.sx(-W / 2, pf), this.sy(pf) + face]).fill(c.accent);
    const dots = 12;
    for (let i = 0; i < dots; i++) {
      const x = -W / 2 + (i + 0.5) * (W / dots);
      const on = (i + Math.floor(this.clock * 8)) % 3 === 0;
      g.circle(this.sx(x, pf), this.sy(pf) + face / 2, u * 0.5).fill({ color: 0xffffff, alpha: on ? 1 : 0.3 });
    }
    // front lip, pulsing while the tower is close
    const t = this.board.tower;
    const near = t.fallen ? 0 : Math.max(0, Math.min(1, (t.y - (L - 1.4)) / 1.4));
    const glow = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(this.clock * (6 + near * 14)));
    g.rect(this.sx(-W / 2, L) - pad * 1.3, this.sy(L), this.sx(W / 2, L) - this.sx(-W / 2, L) + pad * 2.6, u * 1.8).fill(c.tableEdge);
    g.rect(this.sx(-W / 2, L) - pad * 1.3, this.sy(L) - u * 0.7, this.sx(W / 2, L) - this.sx(-W / 2, L) + pad * 2.6, u * 0.7).fill({ color: near > 0.4 ? c.hot : c.accent, alpha: glow * 0.9 });
  }

  private syncCoins() {
    for (const d of this.board.world.discs) {
      if (d.kind !== 'coin' || d.fallen) continue;
      let s = this.sprites.get(d.id);
      if (!s) {
        s = new Sprite(d.gem ? this.tex.gem : this.tex.coin);
        s.anchor.set(0.5, 0.45);
        this.coins.addChild(s);
        this.sprites.set(d.id, s);
      }
      s.position.set(this.sx(d.x, d.y), this.sy(d.y));
      if (!gsap.isTweening(s.scale)) s.scale.set(this.coinSize(d.r, d.y) * (d.gem ? 1.1 : 1));
      s.zIndex = d.y;
    }
  }

  // =====================================================================
  // The tower: a wobbling stack that is the hook of the ad
  // =====================================================================
  private buildTower() {
    for (let i = 0; i < TOWER_COINS; i++) {
      const s = new Sprite(this.tex.big);
      s.anchor.set(0.5, 0.45);
      this.tower.addChild(s);
      this.towerCoins.push(s);
    }
    if (this.cfg.world === 'sea') {
      // Sunken-ship world: a treasure chest sits on top of the stack.
      this.chest = new Sprite(this.tex.chest);
      this.chest.anchor.set(0.5, 0.75);
      this.tower.addChild(this.chest);
      this.towerCoins.push(this.chest);
    }
    this.coins.addChild(this.tower);
  }

  private updateTower() {
    const t = this.board.tower;
    if (!this.tower.visible || this.towerCoins.length === 0) return;
    const { L } = TABLE;
    const near = Math.max(0, Math.min(1, (t.y - (L - 1.4)) / 1.4));
    const sc = (2 * t.r * this.k * this.scaleAt(Math.min(t.y, L))) / this.tex.big.width;
    const step = this.tex.big.height * sc * 0.22;
    const wob = Math.sin(this.clock * (5 + near * 12)) * (0.2 + near * 1.4);
    this.towerCoins.forEach((s, i) => {
      s.scale.set(sc);
      const lean = (i / TOWER_COINS) ** 2;
      s.position.set(wob * lean * this.u * 2.4 + Math.sin(i * 2.1) * this.u * 0.35, -i * step + near * lean * this.u * 4);
      s.rotation = wob * lean * 0.06;
    });
    this.tower.position.set(this.sx(t.x, Math.min(t.y, L)), this.sy(Math.min(t.y, L)));
    this.tower.zIndex = t.y;
    if (near > 0.55 && !this.almostShown && this.state === 'play') {
      this.almostShown = true;
      sfx.creak();
      this.popText('ALMOST!', this.tower.x, this.tower.y - step * (TOWER_COINS + 3), this.cfg.theme.hot, 9);
    }
  }

  // =====================================================================
  // Coins leaving the table
  // =====================================================================
  private onFall(d: Disc) {
    if (d.kind === 'tower') { this.bigWin(); return; }
    const s = this.sprites.get(d.id);
    this.sprites.delete(d.id);
    if (!s) return;
    this.coins.removeChild(s);
    this.fx.addChild(s);
    this.particles.push({ s, vx: d.vx * this.k * 0.4 + (Math.random() - 0.5) * this.u * 8, vy: this.u * 15, spin: 6 + Math.random() * 8, life: 0, mode: 'tray', bounced: false, settled: false });
    if (this.state !== 'play' && this.state !== 'win') return;
    const amount = d.gem ? GEM_VALUE : this.state === 'win' ? 50 : COIN_VALUE;
    gsap.to(this.win, { value: this.win.value + amount, duration: 0.3 });
    track('coin_win', { amount });
    if (this.state === 'play') {
      if (d.gem) sfx.gem(); else sfx.smallWin();
      this.popText(`+${amount}`, s.x, s.y - this.u * 3, d.gem ? 0xff2e7e : this.cfg.theme.coinLight, d.gem ? 7 : 5);
      this.sparkles(s.x, s.y, d.gem ? 8 : 4);
      gsap.fromTo(this.winText.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
    }
  }

  private updateParticles(dt: number) {
    const grav = this.u * 300;
    const t = this.tray;
    for (const p of this.particles) {
      if (p.settled) continue;
      p.life += dt;
      p.vy += grav * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      const base = Math.abs(p.s.scale.y);
      p.s.scale.x = base * Math.cos(p.life * p.spin);
      if (p.mode === 'tray') {
        p.s.x = Math.max(t.left + this.u * 3, Math.min(t.right - this.u * 3, p.s.x));
        const bi = Math.max(0, Math.min(this.buckets.length - 1, Math.floor((p.s.x - t.left) / ((t.right - t.left) / this.buckets.length))));
        const floor = t.floor - Math.min(this.u * 8, this.buckets[bi] * this.u * 0.9);
        if (p.s.y >= floor && p.vy > 0) {
          if (!p.bounced) {
            p.bounced = true; p.vy = -p.vy * 0.28; p.vx *= 0.5; p.s.y = floor;
            if (this.clock - this.lastPileSound > 0.04) { this.lastPileSound = this.clock; sfx.pileClink(); }
          } else {
            p.settled = true; p.s.y = floor; p.s.scale.x = base; p.s.rotation = (Math.random() - 0.5) * 0.3;
            this.buckets[bi]++;
            this.pile.push(p.s);
            if (this.pile.length > 90) { const old = this.pile.shift()!; gsap.to(old, { alpha: 0, duration: 0.3, onComplete: () => kill(old) }); }
          }
        }
      } else if (p.s.y > this.h + this.u * 10) {
        p.s.alpha = 0;
      }
    }
    this.particles = this.particles.filter(p => {
      if (p.settled) return false;
      if (p.s.alpha <= 0) { kill(p.s); return false; }
      return true;
    });
  }

  // =====================================================================
  // Little effects
  // =====================================================================
  private popText(txt: string, x: number, y: number, color: number, size: number) {
    const t = new Text({ text: txt, style: this.style(this.u * size, color) });
    t.anchor.set(0.5);
    t.position.set(x, y);
    t.scale.set(0.2);
    this.fx.addChild(t);
    gsap.to(t.scale, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
    gsap.to(t, { y: y - this.u * 9, alpha: 0, duration: 0.6, delay: 0.45, ease: 'power1.in', onComplete: () => t.destroy() });
  }

  private dustRing(x: number, y: number, sc: number) {
    const g = new Graphics();
    g.ellipse(0, 0, this.tex.coin.width * 0.5, this.tex.coin.width * 0.25).stroke({ width: 6, color: 0xffffff, alpha: 0.7 });
    g.position.set(x, y + 2);
    g.scale.set(sc);
    this.fx.addChild(g);
    gsap.to(g.scale, { x: sc * 2.2, y: sc * 2.2, duration: 0.35, ease: 'power2.out' });
    gsap.to(g, { alpha: 0, duration: 0.35, onComplete: () => g.destroy() });
  }

  private sparkles(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = this.u * (3 + Math.random() * 5);
      this.glint(x, y, this.u * (1.5 + Math.random() * 1.5), x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6);
    }
  }

  private glint(x: number, y: number, size: number, tx = x, ty = y) {
    const s = new Sprite(this.tex.star);
    s.anchor.set(0.5);
    s.tint = this.cfg.theme.coinLight;
    s.position.set(x, y);
    s.scale.set(0);
    s.zIndex = 9999;
    this.fx.addChild(s);
    const full = (size * 2) / this.tex.star.width;
    gsap.to(s, { x: tx, y: ty, rotation: 1.2, duration: 0.45, ease: 'power2.out' });
    gsap.to(s.scale, { x: full, y: full, duration: 0.18, yoyo: true, repeat: 1, ease: 'sine.out' });
    gsap.delayedCall(0.46, () => kill(s));
  }

  // =====================================================================
  // The big moment
  // =====================================================================
  private bigWin() {
    if (this.state !== 'play') return;
    this.state = 'win';
    track('tower_fall', { taps: this.taps });
    this.showHand(false);
    this.aiming = false; this.aimG.clear();
    this.frozen = true;
    // 1) Anticipation: physics freezes, the camera pushes in on the tower, a riser builds and the music drops out.
    sfx.heartbeat();
    sfx.riser(0.6);
    sfx.duckMusic(0.05, 1.4);
    gsap.to(this.camState, { zoom: 1.3, fx: this.tower.x, fy: this.tower.y - this.u * 10, duration: 0.5, ease: 'power2.out' });
    gsap.delayedCall(0.6, () => this.topple());
  }

  private topple() {
    const u = this.u;
    // 2) The stack tips over the lip: every coin becomes a falling coin, top ones fly further.
    this.towerCoins.forEach((s, i) => {
      const gx = this.tower.x + s.x, gy = this.tower.y + s.y;
      this.tower.removeChild(s);
      s.position.set(gx, gy);
      this.fx.addChild(s);
      const f = i / this.towerCoins.length;
      this.particles.push({ s, vx: (Math.random() - 0.5) * u * 60 + Math.sin(i) * u * 20 * f, vy: -u * (10 + 70 * f * Math.random()), spin: 4 + Math.random() * 10, life: 0, mode: 'tray', bounced: false, settled: false });
    });
    this.towerCoins = [];
    this.tower.visible = false;
    this.frozen = false;
    // 3) Release: camera punches out past normal and settles, shockwave, boom, crash, and the whole front spills.
    gsap.to(this.camState, { zoom: 0.94, fx: this.w / 2, fy: this.h / 2, duration: 0.25, ease: 'power3.out' });
    gsap.to(this.camState, { zoom: 1, duration: 0.6, delay: 0.25, ease: 'elastic.out(1, 0.5)' });
    sfx.boom();
    sfx.collapse();
    sfx.crash(0.4);
    sfx.setParty(true);
    this.shakeAmt = u * 7;
    this.colorFlash(this.cfg.theme.coinLight, 0.55);
    this.shockwave(this.tower.x, this.tower.y);
    for (const c of this.board.world.discs) if (!c.fallen && c.y > TABLE.L - 7) c.vy += 7 + Math.random() * 12 * (c.y / TABLE.L);
    this.burst(this.tower.x, this.tower.y, 90);
    this.fountainUntil = this.clock + 3;
    gsap.delayedCall(0.7, () => this.showTier(0));
    gsap.delayedCall(1.9, () => this.showTier(1));
    gsap.delayedCall(3.1, () => this.showTier(2));
    gsap.delayedCall(6.4, () => this.showEnd());
  }

  /** Coins thrown up and out from a point; they land in the tray. */
  private burst(x: number, y: number, n: number) {
    const u = this.u;
    for (let i = 0; i < n; i++) {
      const s = new Sprite(Math.random() < 0.1 ? this.tex.gem : this.tex.coin);
      s.anchor.set(0.5);
      s.scale.set(this.coinSize(0.55, TABLE.L) * (0.8 + Math.random() * 0.6));
      s.position.set(x + (Math.random() - 0.5) * u * 10, y - Math.random() * u * 10);
      this.fx.addChild(s);
      this.particles.push({ s, vx: (Math.random() - 0.5) * u * 150, vy: -u * (70 + Math.random() * 110), spin: 5 + Math.random() * 12, life: 0, mode: 'tray', bounced: false, settled: false });
    }
  }

  /** While the win plays, coins keep gushing over the lip so the tray overflows. */
  private emitFountain(dt: number) {
    const n = Math.random() < dt * 45 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const x = this.sx((Math.random() - 0.5) * TABLE.W * 0.9, TABLE.L);
      const s = new Sprite(this.tex.coin);
      s.anchor.set(0.5);
      s.scale.set(this.coinSize(0.55, TABLE.L));
      s.position.set(x, this.sy(TABLE.L));
      this.fx.addChild(s);
      this.particles.push({ s, vx: (Math.random() - 0.5) * this.u * 30, vy: -this.u * (20 + Math.random() * 50), spin: 6 + Math.random() * 8, life: 0, mode: 'tray', bounced: false, settled: false });
    }
  }

  private shockwave(x: number, y: number) {
    for (let i = 0; i < 2; i++) {
      const g = new Graphics();
      g.ellipse(0, 0, this.u * 10, this.u * 5).stroke({ width: this.u * (1.6 - i * 0.6), color: i ? this.cfg.theme.accent : 0xffffff, alpha: 0.9 });
      g.position.set(x, y);
      this.fx.addChild(g);
      gsap.to(g.scale, { x: 9, y: 9, duration: 0.7 + i * 0.2, delay: i * 0.08, ease: 'power2.out' });
      gsap.to(g, { alpha: 0, duration: 0.7 + i * 0.2, delay: i * 0.08, onComplete: () => kill(g) });
    }
  }

  /** A soft coloured flash (not a white strobe). */
  private colorFlash(color: number, alpha: number) {
    this.flash.clear().rect(0, 0, this.w, this.h).fill(color);
    this.flash.alpha = alpha;
    gsap.to(this.flash, { alpha: 0, duration: 0.5 });
  }

  /** Win tiers climb like a slot machine: BIG, MEGA, EPIC. Each one is bigger, louder and adds to the counter. */
  private showTier(tier: number, add = TIER_WIN[tier]) {
    const c = this.cfg.theme, u = this.u;
    sfx.stinger(tier);
    if (!this.rays) {
      const rays = new Graphics();
      const R = Math.max(this.w, this.h) * 0.75;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2, b = a + Math.PI / 24;
        rays.poly([0, 0, Math.cos(a) * R, Math.sin(a) * R, Math.cos(b) * R, Math.sin(b) * R]).fill({ color: c.coinLight, alpha: 0.14 });
      }
      rays.position.set(this.w / 2, this.h * 0.45);
      rays.alpha = 0;
      this.hud.addChildAt(rays, 0);
      gsap.to(rays, { alpha: 1, duration: 0.3 });
      gsap.to(rays, { rotation: Math.PI * 2, duration: 12, ease: 'none', repeat: -1 });
      this.rays = rays;
    }
    gsap.fromTo(this.rays.scale, { x: 0.6, y: 0.6 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(2)' });
    if (this.banner) { const old = this.banner; gsap.to(old.scale, { x: 0, y: 0, duration: 0.15, onComplete: () => kill(old) }); }
    const size = Math.min(u * (14 + tier * 3), this.w / (6.2 - tier * 0.3));
    const fills = [c.coin, c.hot, c.accent];
    const t = new Text({ text: this.cfg.copy.bigWin[tier] ?? 'WIN!', style: this.style(size, fills[tier] ?? c.coin, c.coinDark) });
    t.anchor.set(0.5);
    t.position.set(this.w / 2, this.h * 0.45);
    t.scale.set(0);
    this.hud.addChild(t);
    this.banner = t;
    gsap.to(t.scale, { x: 1, y: 1, duration: 0.7, ease: 'elastic.out(1, 0.4)' });
    gsap.to(t, { rotation: 0.05, yoyo: true, repeat: -1, duration: 0.3, ease: 'sine.inOut' });
    this.shakeAmt = Math.max(this.shakeAmt, u * (2 + tier * 1.5));
    this.colorFlash(fills[tier] ?? c.coin, 0.25);
    this.burst(this.w / 2, this.sy(TABLE.L), 25 + tier * 15);
    this.rain(25 + tier * 20);
    let last = 0;
    gsap.to(this.win, {
      value: this.win.value + add, duration: 1.1, ease: 'power2.out',
      onUpdate: () => { if (this.clock - last > 0.045) { last = this.clock; sfx.tick(); } },
    });
    gsap.fromTo(this.winText.scale, { x: 1.6, y: 1.6 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(2)' });
  }

  private rain(n: number) {
    const u = this.u;
    for (let i = 0; i < n; i++) {
      gsap.delayedCall(i * 0.02, () => {
        const s = new Sprite(Math.random() < 0.12 ? this.tex.gem : this.tex.coin);
        s.anchor.set(0.5);
        s.scale.set((u * (5 + Math.random() * 4)) / this.tex.coin.width * 2);
        s.position.set(Math.random() * this.w, -u * 10);
        this.rainLayer.addChild(s);
        this.particles.push({ s, vx: (Math.random() - 0.5) * u * 20, vy: u * (20 + Math.random() * 40), spin: 4 + Math.random() * 10, life: 0, mode: 'rain', bounced: false, settled: false });
      });
    }
  }

  // ---------- "Coin Cannon" variant: coin cannon ----------
  private buildCannon() {
    const c = this.cfg.theme;
    const base = new Graphics();
    base.ellipse(0, 22, 46, 16).fill({ color: 0x000000, alpha: 0.35 });
    base.roundRect(-40, 0, 80, 34, 14).fill(c.coinDark);
    base.circle(0, 4, 30).fill(c.bg2).stroke({ width: 6, color: c.coin });
    this.barrel.roundRect(-16, -86, 32, 92, 12).fill(c.coin).stroke({ width: 4, color: c.coinDark });
    this.barrel.roundRect(-22, -92, 44, 18, 8).fill(c.accent).stroke({ width: 4, color: c.coinDark });
    this.barrel.rect(-8, -80, 6, 70).fill({ color: 0xffffff, alpha: 0.45 });
    this.cannon.addChild(this.barrel, base);
  }

  private setAim(px: number, py: number) {
    const pf = this.board.world.pusher.front;
    const ty = Math.max(pf + 0.7, Math.min(TABLE.L - 0.5, (py - this.top) / (this.k * this.fore)));
    const tx = Math.max(-4.3, Math.min(4.3, (px - this.cx) / (this.k * this.scaleAt(ty))));
    this.aim = { x: tx, y: ty };
    this.showHand(false);
    gsap.to(this.hook, { alpha: 0, duration: 0.3 });
  }

  private updateCannon() {
    const tx = this.sx(this.aim.x, this.aim.y), ty = this.sy(this.aim.y);
    const cp = this.cannonPos;
    this.barrel.rotation = Math.atan2(tx - cp.x, -(ty - cp.y));
    if (!this.aiming) return;
    // dotted arc and a target ring on the table
    const g = this.aimG;
    g.clear();
    const mid = { x: (cp.x + tx) / 2, y: Math.min(cp.y, ty) - this.u * 25 };
    for (let i = 1; i < 14; i++) {
      const t = i / 14, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
      g.circle(a * cp.x + b * mid.x + d * tx, a * cp.y + b * mid.y + d * ty, this.u * (0.5 + t * 0.4)).fill({ color: 0xffffff, alpha: 0.85 });
    }
    const r = this.u * 4 * this.scaleAt(this.aim.y);
    g.ellipse(tx, ty, r, r * 0.5).stroke({ width: this.u * 0.6, color: this.cfg.theme.hot });
    g.ellipse(tx, ty, r * 0.4, r * 0.2).fill({ color: this.cfg.theme.hot, alpha: 0.6 });
  }

  private fire() {
    if (this.state !== 'play') return;
    if (this.clock - this.lastDrop < 0.25) return;
    this.lastDrop = this.clock;
    this.taps++;
    this.lastTap = this.clock;
    if (this.taps === 1) track('first_tap'); else track('tap', { n: this.taps });
    const { x: tx, y: ty } = this.aim;
    const end = { x: this.sx(tx, ty), y: this.sy(ty) };
    const cp = this.cannonPos;
    const mid = { x: (cp.x + end.x) / 2, y: Math.min(cp.y, end.y) - this.u * 25 };
    sfx.cannon(); sfx.whoosh();
    gsap.fromTo(this.barrel.scale, { y: 0.75 }, { y: 1, duration: 0.3, ease: 'back.out(3)' });
    this.sparkles(cp.x, cp.y - this.u * 10, 5);
    const s = new Sprite(this.tex.coin);
    s.anchor.set(0.5, 0.45);
    s.zIndex = 1000;
    this.coins.addChild(s);
    const target = this.coinSize(0.55, ty);
    const p = { t: 0 };
    gsap.to(p, {
      t: 1, duration: 0.42, ease: 'none',
      onUpdate: () => {
        const t = p.t, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
        s.position.set(a * cp.x + b * mid.x + d * end.x, a * cp.y + b * mid.y + d * end.y);
        s.scale.set(target * (1.8 - 0.8 * t), target * (1.8 - 0.8 * t) * Math.abs(Math.cos(t * 9)) + target * 0.2);
      },
      onComplete: () => {
        const world = this.board.world;
        const d = world.add(tx, ty);
        this.sprites.set(d.id, s);
        // Impact: push everything nearby away from the landing point. Hitting near the tower shoves it forward.
        for (const o of world.discs) {
          if (o.fallen || o === d) continue;
          const dx = o.x - tx, dy = o.y - ty, dist = Math.hypot(dx, dy);
          if (dist > 2.6 || dist < 1e-3) continue;
          const f = (2.6 - dist) * (o.kind === 'tower' ? 1.6 : 4);
          o.vx += (dx / dist) * f; o.vy += Math.max(0, dy / dist) * f + f * 0.3;
        }
        const tw = this.board.tower;
        if (!tw.fallen) tw.vy += 0.55;
        sfx.drop(); sfx.crash(0.08);
        gsap.fromTo(s.scale, { x: target * 1.4, y: target * 0.5 }, { x: target, y: target, duration: 0.35, ease: 'elastic.out(1.2, 0.4)' });
        this.dustRing(s.x, s.y, target * 1.6);
        this.sparkles(s.x, s.y, 6);
        this.shakeAmt = Math.max(this.shakeAmt, this.u * 1.2);
      },
    });
  }

  // =====================================================================
  // Sea world decoration: light shafts, swaying seaweed, fish
  // =====================================================================
  private buildSea() {
    for (let i = 0; i < 5; i++) {
      const f = new Sprite(this.tex.fish);
      f.anchor.set(0.5);
      f.tint = [0xffb347, 0x37e0ff, 0xff7a59, 0xfff4c2, 0x9be7ff][i];
      f.alpha = 0.55;
      (f as any).speed = 0.4 + (i % 3) * 0.25;
      (f as any).dir = i % 2 ? 1 : -1;
      this.decorLayer.addChild(f);
      this.fish.push(f);
    }
  }

  private updateSea() {
    const g = this.decor, w = this.w, h = this.h, u = this.u, t = this.clock;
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
    this.fish.forEach((f, i) => {
      const sp = (f as any).speed as number, dir = (f as any).dir as number;
      f.scale.set((u / 12) * (0.6 + (i % 3) * 0.25) * -dir, (u / 12) * (0.6 + (i % 3) * 0.25));
      f.x += dir * sp * u * 6 * (1 / 60);
      f.y = h * (0.15 + i * 0.16) + Math.sin(t * 2 + i) * u;
      if (dir > 0 && f.x > w + u * 10) f.x = -u * 10;
      if (dir < 0 && f.x < -u * 10) f.x = w + u * 10;
    });
  }

  // =====================================================================
  // Mute button (top UI, stays above the end card)
  // =====================================================================
  private buildMute() {
    this.muteBtn.addChild(this.muteG);
    this.muteBtn.eventMode = 'static';
    this.muteBtn.cursor = 'pointer';
    this.muteBtn.hitArea = new Rectangle(-55, -55, 110, 110);
    this.muteBtn.on('pointerdown', e => {
      e.stopPropagation();
      sfx.unlockAudio();
      sfx.setMuted(!sfx.isMuted());
      this.drawMute();
      gsap.fromTo(this.muteBtn.scale, { x: this.muteBtn.scale.x * 0.8, y: this.muteBtn.scale.y * 0.8 }, { x: this.muteBtn.scale.x, y: this.muteBtn.scale.y, duration: 0.25, ease: 'back.out(3)' });
    });
    this.topUi.addChild(this.muteBtn);
    this.drawMute();
  }

  private drawMute() {
    // Drawn on a 100 x 100 grid around (0, 0), then scaled to the sign. Matches the sign: dark inset, gold rim, soft icon.
    const g = this.muteG, c = this.cfg.theme, m = sfx.isMuted();
    g.clear();
    g.roundRect(-38, -38, 76, 76, 22).fill({ color: 0x000000, alpha: 0.35 });
    g.roundRect(-38, -38, 76, 76, 22).stroke({ width: 3, color: c.coin, alpha: 0.9 });
    g.roundRect(-34, -34, 68, 30, 16).fill({ color: 0xffffff, alpha: 0.06 });
    const ink = m ? 0x9a8f99 : c.coinLight;
    // speaker: rounded box + cone
    g.roundRect(-22, -8, 12, 16, 3).fill(ink);
    g.poly([-12, -8, 2, -19, 2, 19, -12, 8]).fill(ink);
    g.circle(2, -17, 2).fill(ink); g.circle(2, 17, 2).fill(ink);
    if (m) {
      g.moveTo(11, -8).lineTo(25, 8).stroke({ width: 5, color: c.hot, cap: 'round' });
      g.moveTo(25, -8).lineTo(11, 8).stroke({ width: 5, color: c.hot, cap: 'round' });
    } else {
      g.arc(4, 0, 11, -0.75, 0.75).stroke({ width: 4.5, color: ink, cap: 'round' });
      g.arc(4, 0, 20, -0.8, 0.8).stroke({ width: 4.5, color: ink, alpha: 0.7, cap: 'round' });
    }
  }

  // =====================================================================
  // "Peg Board" variant: a side-view peg board that pays off on the pusher
  // =====================================================================
  private setupPlinko() {
    this.phase = 'plinko';
    this.plinko = new PlinkoSim();
    this.tableGroup.visible = false;
    this.plinko.onPeg = (p, _b, row) => {
      sfx.ping(row);
      if (Math.random() < 0.4) this.glint(this.board2.x + p.x * this.board2.s, this.board2.y + p.y * this.board2.s, this.u * 1.6);
    };
    this.plinko.onBin = (bin, b) => this.plinkoBin(bin, b);
  }

  private bx(x: number) { return this.board2.x + x * this.board2.s; }
  private by(y: number) { return this.board2.y + y * this.board2.s; }

  private layoutPlinko() {
    const u = this.u, c = this.cfg.theme;
    const top = this.sign.y + this.sign.h + u * 3;
    const bottom = this.tray.floor + u * 2;
    const width = this.tray.right - this.tray.left;
    const s = Math.min(width / 10.8, (bottom - top) / 14.8);
    this.board2 = { x: this.w / 2, y: top + ((bottom - top) - 14 * s) / 2, s };
    const g = this.boardG;
    g.clear();
    const x0 = this.bx(-5.4), y0 = this.by(-0.4), bw = 10.8 * s, bh = 14.8 * s;
    g.roundRect(x0 - u, y0 - u, bw + u * 2, bh + u * 2, u * 3).fill(c.coinDark);
    g.roundRect(x0, y0, bw, bh, u * 2.5).fill(c.bg2);
    g.roundRect(x0 + u, y0 + u, bw - u * 2, bh - u * 2, u * 2).fill({ color: 0x000000, alpha: 0.35 });
    // drop zone glow at the top
    g.roundRect(this.bx(-5), this.by(0.2), 10 * s, 0.9 * s, s * 0.4).fill({ color: c.accent, alpha: 0.15 });
    // bins
    const bw2 = BOARD.W / BINS.length;
    BINS.forEach((v, i) => {
      const x = -BOARD.W / 2 + i * bw2;
      const jack = v === 0;
      g.rect(this.bx(x), this.by(BOARD.binTop), bw2 * s, (BOARD.H - BOARD.binTop) * s).fill({ color: jack ? c.hot : c.accent, alpha: jack ? 0.55 : 0.18 });
    });
    for (const d of dividers()) g.rect(this.bx(d) - s * 0.06, this.by(BOARD.binTop), s * 0.12, (BOARD.H - BOARD.binTop) * s).fill(c.coin);
    g.rect(this.bx(-5), this.by(BOARD.H), 10 * s, s * 0.15).fill(c.coin);
    this.binLabels.removeChildren().forEach(o => o.destroy());
    BINS.forEach((v, i) => {
      const x = -BOARD.W / 2 + (i + 0.5) * bw2;
      const t = new Text({ text: v === 0 ? 'JACK\nPOT' : `x${v}`, style: { ...this.style(s * (v === 0 ? 0.42 : 0.55), v === 0 ? c.coin : 0xffffff), lineHeight: s * 0.45 } });
      t.anchor.set(0.5);
      t.position.set(this.bx(x), this.by((BOARD.binTop + BOARD.H) / 2));
      this.binLabels.addChild(t);
    });
    for (const [id, sp] of this.ballSprites) {
      const b = this.plinko!.balls.find(o => o.id === id);
      if (b) sp.scale.set((2 * b.r * s) / this.tex.face.width);
    }
  }

  private dropPlinko(px: number) {
    if (this.state !== 'play' || !this.plinko) return;
    if (this.clock - this.lastDrop < 0.2) return;
    this.lastDrop = this.clock;
    this.taps++; this.drops++;
    this.lastTap = this.clock;
    if (this.taps === 1) track('first_tap'); else track('tap', { n: this.taps });
    this.showHand(false);
    gsap.to(this.hook, { alpha: 0, duration: 0.3 });
    // From the third drop on, coins are guided toward the jackpot, so every player reaches the payoff.
    const steer = this.drops >= 3 ? 1 : this.drops === 2 ? 0.35 : 0;
    const b = this.plinko.drop((px - this.board2.x) / this.board2.s, steer);
    const sp = new Sprite(this.tex.face);
    sp.anchor.set(0.5);
    sp.scale.set((2 * b.r * this.board2.s) / this.tex.face.width);
    this.plinkoLayer.addChild(sp);
    this.ballSprites.set(b.id, sp);
    sfx.whoosh();
  }

  private updatePlinko(dt: number) {
    const sim = this.plinko;
    if (!sim) return;
    if (this.phase === 'plinko') for (let i = 0; i < 3; i++) sim.step(dt / 3);
    for (const b of sim.balls) {
      const sp = this.ballSprites.get(b.id);
      if (!sp) continue;
      sp.position.set(this.bx(b.x), this.by(b.y));
      if (!b.done) sp.rotation += b.vx * dt * 0.8;
    }
    const g = this.pegG, c = this.cfg.theme, s = this.board2.s;
    g.clear();
    for (const p of sim.pegs) {
      if (p.lit > 0) g.circle(this.bx(p.x), this.by(p.y), s * (0.3 + p.lit * 0.25)).fill({ color: c.accent, alpha: 0.5 * p.lit });
      g.circle(this.bx(p.x), this.by(p.y), s * 0.15).fill(p.lit > 0.3 ? 0xffffff : c.coinLight);
      g.circle(this.bx(p.x), this.by(p.y) + s * 0.04, s * 0.15).stroke({ width: s * 0.04, color: c.coinDark, alpha: 0.6 });
    }
    // pulse on the jackpot bin
    const jx = this.bx(-1), jy = this.by(BOARD.binTop);
    g.rect(jx, jy, 2 * s, (BOARD.H - BOARD.binTop) * s).fill({ color: c.coin, alpha: 0.12 + 0.12 * Math.sin(this.clock * 6) });
  }

  private plinkoBin(bin: number, b: Ball) {
    const v = BINS[bin];
    const sp = this.ballSprites.get(b.id);
    track('peg_bin', { bin });
    if (sp) gsap.fromTo(sp.scale, { y: sp.scale.y * 0.6 }, { y: sp.scale.y, duration: 0.3, ease: 'back.out(3)' });
    if (this.phase !== 'plinko') return;
    const x = this.bx(b.x), y = this.by(b.y);
    if (v === 0) { this.jackpot(); return; }
    const amount = v * 10;
    gsap.to(this.win, { value: this.win.value + amount, duration: 0.3 });
    track('coin_win', { amount });
    sfx.smallWin(); sfx.clink(0.6);
    this.popText(`x${v}  +${amount}`, x, y - this.u * 6, this.cfg.theme.coinLight, 5);
    this.sparkles(x, y, 5);
    gsap.fromTo(this.winText.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
  }

  /** Jackpot: the camera tilts from the front-on peg board down onto the pusher table, where the payoff happens. */
  private jackpot() {
    if (this.phase !== 'plinko') return;
    this.phase = 'transition';
    track('jackpot');
    this.showHand(false);
    sfx.stinger(0); sfx.crash(0.3);
    this.colorFlash(this.cfg.theme.coin, 0.35);
    this.shakeAmt = this.u * 3;
    const jt = new Text({ text: 'JACKPOT!', style: this.style(Math.min(this.u * 16, this.w / 6), this.cfg.theme.coin, this.cfg.theme.coinDark) });
    jt.anchor.set(0.5);
    jt.position.set(this.w / 2, this.h * 0.42);
    jt.scale.set(0);
    this.hud.addChild(jt);
    gsap.to(jt.scale, { x: 1, y: 1, duration: 0.6, ease: 'elastic.out(1, 0.45)' });
    gsap.to(jt, { alpha: 0, duration: 0.3, delay: 1.4, onComplete: () => kill(jt) });
    gsap.to(this.win, { value: this.win.value + 1000, duration: 0.8 });
    // camera tilt: the board folds away from the top, the table unfolds from its back edge
    const pb = this.by(BOARD.H);
    this.plinkoLayer.pivot.set(this.w / 2, pb);
    this.plinkoLayer.position.set(this.w / 2, pb);
    gsap.to(this.plinkoLayer.scale, { y: 0.04, duration: 0.5, delay: 1.0, ease: 'power2.in' });
    gsap.to(this.plinkoLayer, { alpha: 0, duration: 0.2, delay: 1.35 });
    gsap.delayedCall(1.3, () => {
      sfx.whoosh();
      const tg = this.tableGroup;
      tg.visible = true;
      tg.pivot.set(this.w / 2, this.sy(0));
      tg.position.set(this.w / 2, this.sy(0));
      tg.scale.y = 0.04;
      gsap.to(tg.scale, { y: 1, duration: 0.7, ease: 'back.out(1.3)', onComplete: () => {
        tg.pivot.set(0, 0); tg.position.set(0, 0);
        this.plinkoLayer.visible = false;
        this.phase = 'pusher';
        // three jackpot coins rain onto the tower and knock it over the edge
        const tx = this.board.tower.x;
        [0, 0.18, 0.36].forEach((d, i) => gsap.delayedCall(d, () => this.dropCoinAt(tx + (i - 1) * 1.2, false)));
        gsap.delayedCall(0.5, () => { if (!this.board.tower.fallen) this.board.tower.vy += 5; });
      } });
    });
  }

  // =====================================================================
  // HUD
  // =====================================================================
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
    this.signTitle = new Text({ text: this.cfg.copy.title, style: this.style(20, c.accent, 0x062a20) });
    this.winText = new Text({ text: '0', style: this.style(40, c.coin, c.coinDark) });
    this.hook = new Text({ text: this.cfg.copy.hook, style: this.style(30, 0xffffff) });
    [this.signTitle, this.winText, this.hook].forEach(t => t.anchor.set(0.5));
    const hg = new Graphics();
    hg.circle(0, 0, 26).stroke({ width: 5, color: 0xffffff, alpha: 0.8 });
    hg.roundRect(-6, 0, 12, 40, 6).fill(0xffffff).stroke({ width: 3, color: 0x2a0710 });
    hg.roundRect(-16, 26, 34, 36, 12).fill(0xffffff).stroke({ width: 3, color: 0x2a0710 });
    this.hand.addChild(hg);
    this.hud.addChild(this.signTitle, this.winText, this.hook, this.hand);
    this.hand.visible = false;
  }

  private layoutHud() {
    const u = this.u, s = this.sign;
    this.signTitle.style.fontSize = s.h * 0.24;
    this.winText.style.fontSize = s.h * 0.4;
    this.signTitle.position.set(s.x, s.y + s.h * 0.3);
    this.winText.position.set(s.x, s.y + s.h * 0.64);
    if (this.wide) {
      const side = (this.tray.left - u * 8) / 2;
      this.hook.style.wordWrap = true;
      this.hook.style.wordWrapWidth = side * 1.7;
      this.hook.style.fontSize = Math.min(u * 8, side / 3.5);
      this.hookY = this.h * 0.5;
      this.hook.position.set(this.w - side, this.hookY);
      this.cannonPos = { x: this.w - side, y: this.h * 0.82 };
    } else {
      const cannon = this.cfg.mechanic === 'cannon';
      this.hook.style.wordWrap = cannon;
      this.hook.style.wordWrapWidth = this.w * 0.9;
      this.hook.style.fontSize = Math.min(u * (cannon ? 6 : 7), this.w / (cannon ? 14 : 12));
      this.hookY = this.tray.floor + u * (cannon ? 7 : 10);
      this.hook.position.set(this.w / 2, this.hookY);
      this.cannonPos = { x: this.w / 2, y: Math.min(this.h * 0.95, this.tray.floor + u * 30) };
    }
    this.cannon.position.set(this.cannonPos.x, this.cannonPos.y);
    this.cannon.scale.set(u / 4.5);
    this.placeHand();
  }

  private placeHand() {
    if (this.phase === 'plinko') { this.hand.position.set(this.board2.x, this.board2.y + 1.4 * this.board2.s); return; }
    const y = this.board.world.pusher.front + 1.2;
    this.hand.position.set(this.sx(this.board.tower.x, y), this.sy(y));
  }

  private showHand(v: boolean) {
    this.hand.visible = v;
    if (v) this.placeHand();
  }

  // =====================================================================
  // End card
  // =====================================================================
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
    const bg = new Graphics().rect(0, 0, w, h).fill({ color: c.bg, alpha: 0.9 });
    bg.eventMode = 'static';
    this.end.addChild(bg);
    for (let i = 0; i < 9; i++) {
      const s = new Sprite(i === 8 ? this.tex.gem : this.tex.big);
      s.anchor.set(0.5);
      s.scale.set(((u * 9) / this.tex.big.width) * 1.6);
      const row = i < 4 ? 0 : i < 7 ? 1 : 2;
      const idx = i < 4 ? i : i < 7 ? i - 4 : i - 7;
      const n = [4, 3, 2][row];
      s.position.set(w / 2 + (idx - (n - 1) / 2) * u * 11 + (i === 8 ? u * 5.5 : 0), h * 0.3 - row * u * 6);
      if (i === 8) s.position.set(w / 2, h * 0.3 - u * 19);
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
    const btn = new Container();
    const bw = Math.min(w * 0.7, u * 70), bh = u * 14;
    const b = new Graphics();
    b.roundRect(-bw / 2, -bh / 2 + u, bw, bh, bh / 2).fill(c.pusherDark);
    b.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2).fill(c.accent);
    b.roundRect(-bw / 2 + bh * 0.3, -bh / 2 + u * 1.2, bw - bh * 0.6, bh * 0.22, bh * 0.11).fill({ color: 0xffffff, alpha: 0.35 });
    const bt = new Text({ text: this.cfg.copy.cta, style: this.style(u * 7, 0xffffff, c.pusherDark) });
    bt.anchor.set(0.5);
    btn.addChild(b, bt);
    btn.position.set(w / 2, h * 0.68);
    btn.eventMode = 'static';
    btn.hitArea = new Rectangle(-bw / 2, -bh / 2, bw, bh + u);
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

/** Stop any running tweens on a display object before destroying it. */
function kill(o: Container) {
  gsap.killTweensOf(o);
  gsap.killTweensOf(o.scale);
  if (!o.destroyed) o.destroy();
}

function lerpColor(a: number, b: number, t: number) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}
