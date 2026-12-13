// The game: owns the scene, the state and the frame loop. The drawing, effects, variant modes and UI live in
// view/, modes/ and ui/ and are plain functions that take this Game.
import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import gsap from 'gsap';
import { TABLE, Disc } from './sim/physics';
import { makeBoard, Board } from './sim/scenario';
import { AdConfig } from './config';
import * as sfx from './audio';
import { track } from './analytics';
import { PlinkoSim } from './sim/plinkoSim';
import { BACK_SCALE, STEP, AD_TIMEOUT, COIN_VALUE, GEM_VALUE, TOWER_COINS } from './constants';
import { makeTextures, Textures } from './view/textures';
import { buildBokeh, buildSea, drawBackground, drawCabinet, drawTable, layoutBokeh, updateLights, updateSea } from './view/world';
import { dustRing, emitFountain, glint, popText, sparkles, updateParticles } from './view/fx';
import { bigWin } from './view/winMoment';
import { buildCannon, fire, setAim, updateCannon } from './modes/cannon';
import { dropPlinko, layoutPlinko, setupPlinko, updatePlinko } from './modes/plinko';
import { buildEnd, buildHud, buildMute, layoutHud, showEnd, showHand } from './ui/hud';
import { kill } from './view/util';

export type State = 'waiting' | 'play' | 'win' | 'end';
export type Phase = 'plinko' | 'transition' | 'pusher';

/** A coin that is no longer on the table: falling into the tray, bursting out, or raining from the sky. */
export interface Particle {
  s: Sprite; vx: number; vy: number; spin: number; life: number;
  mode: 'tray' | 'rain';
  bounced: boolean; settled: boolean;
}

export class Game {
  board: Board;
  state: State = 'waiting';
  // layers (back to front)
  root = new Container();
  bg = new Graphics();
  bokeh = new Container();
  cam = new Container();          // everything the camera zooms and shakes
  cabinet = new Graphics();
  bulbs = new Container();
  tableG = new Graphics();
  coins = new Container();
  fx = new Container();
  trayFront = new Graphics();
  rainLayer = new Container();
  hud = new Container();
  flash = new Graphics();
  end = new Container();
  // objects
  sprites = new Map<number, Sprite>();
  tower = new Container();
  towerCoins: Sprite[] = [];
  particles: Particle[] = [];
  pile: Sprite[] = [];
  buckets: number[] = [];
  tex: Textures;
  // win sequence
  fountainUntil = 0;
  banner: Text | null = null;
  rays: Graphics | null = null;
  // peg-board mini game (Peg Board variant)
  phase: Phase = 'pusher';
  plinko: PlinkoSim | null = null;
  tableGroup = new Container();
  plinkoLayer = new Container();
  boardG = new Graphics();
  pegG = new Graphics();
  binLabels = new Container();
  ballSprites = new Map<number, Sprite>();
  board2 = { x: 0, y: 0, s: 1 };
  drops = 0;
  // world decoration (sea)
  decorLayer = new Container();
  decor = new Graphics();
  fish: Sprite[] = [];
  chest: Sprite | null = null;
  // mute button
  topUi = new Container();
  muteBtn = new Container();
  muteG = new Graphics();
  // cannon mechanic
  cannon = new Container();
  barrel = new Graphics();
  aimG = new Graphics();
  aiming = false;
  aim = { x: 0, y: 10 };
  cannonPos = { x: 0, y: 0 };
  musicOn = false;
  hand = new Container();
  hook!: Text;
  winText!: Text;
  signTitle!: Text;
  win = { value: 0 };
  shown = 0;
  // timing
  taps = 0; lastTap = 0; lastDrop = -1;
  clock = 0; acc = 0; timeScale = 1; frozen = false;
  shakeAmt = 0; nextGlint = 0; almostShown = false; lastPileSound = 0;
  camState = { zoom: 1, fx: 0, fy: 0 };
  // layout
  k = 1; fore = 0.62; cx = 0; top = 0; w = 0; h = 0; u = 1;
  tray = { left: 0, right: 0, top: 0, floor: 0 };
  sign = { x: 0, y: 0, w: 0, h: 0 };
  hookY = 0; wide = false;

  constructor(readonly app: Application, readonly cfg: AdConfig) {
    this.board = makeBoard();
    this.board.world.onFall = d => this.onFall(d);
    this.tex = makeTextures(app.renderer, cfg.theme);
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
    buildBokeh(this);
    this.buildTower();
    buildHud(this);
    buildMute(this);
    if (cfg.world === 'sea') buildSea(this);
    if (cfg.game === 'plinko') setupPlinko(this);
    this.layout();
    // Re-layout after the renderer has resized (rotation, window resize, the gallery's rotate button).
    app.renderer.on('resize', () => this.layout());
    window.addEventListener('resize', () => requestAnimationFrame(() => this.layout()));
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    if (cfg.mechanic === 'cannon') {
      buildCannon(this);
      app.stage.on('pointerdown', e => { this.firstInput(); if (this.state !== 'play') return; this.aiming = true; setAim(this, e.global.x, e.global.y); });
      app.stage.on('pointermove', e => { if (this.aiming) setAim(this, e.global.x, e.global.y); });
      const release = () => { if (!this.aiming) return; this.aiming = false; this.aimG.clear(); fire(this); };
      app.stage.on('pointerup', release);
      app.stage.on('pointerupoutside', release);
    } else {
      app.stage.on('pointerdown', e => {
        this.firstInput();
        if (this.phase === 'plinko') dropPlinko(this, e.global.x); else if (this.phase === 'pusher') this.onTap(e.global.x);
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
    showHand(this, true);
  }

  setPaused(p: boolean) {
    if (p) { this.app.ticker.stop(); gsap.globalTimeline.pause(); } else { this.app.ticker.start(); gsap.globalTimeline.resume(); }
    sfx.setAudioPaused(p);
  }

  // =====================================================================
  // Layout and fake perspective
  // =====================================================================
  layout() {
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
    // Landscape: the machine sits left of centre and the hint/cannon get a real column on the right.
    this.cx = this.wide ? Math.max(w * 0.37, (TABLE.W / 2) * this.k + u * 10) : w / 2;
    this.sign.x = this.cx;
    const { W, L } = TABLE;
    const pad = u * 3;
    this.tray = { left: this.sx(-W / 2, L) - pad, right: this.sx(W / 2, L) + pad, top: this.sy(L) + u * 2, floor: this.sy(L) + trayH - u * 2 };
    const nb = Math.max(1, Math.floor((this.tray.right - this.tray.left) / (u * 4.5)));
    this.buckets = new Array(nb).fill(0);
    for (const s of this.pile) kill(s);
    this.pile = [];
    this.app.stage.hitArea = this.app.screen;
    drawBackground(this);
    drawCabinet(this);
    layoutHud(this);
    layoutBokeh(this);
    if (this.plinko) layoutPlinko(this);
    // Sits inside the sign's dark inner panel, clear of the bulbs around the edge.
    const btn = Math.min(u * 11, this.sign.h * 0.62);
    this.muteBtn.position.set(this.sign.x + this.sign.w / 2 - u * 4 - btn / 2, this.sign.y + this.sign.h / 2);
    this.muteBtn.scale.set(btn / 80);
    // keep win banners centred after a rotation
    if (this.banner) this.banner.position.set(w / 2, h * 0.45);
    if (this.rays) this.rays.position.set(w / 2, h * 0.45);
    if (this.state === 'end') buildEnd(this);
  }

  scaleAt(y: number) { return BACK_SCALE + (1 - BACK_SCALE) * (y / TABLE.L); }
  sx(x: number, y: number) { return this.cx + x * this.k * this.scaleAt(y); }
  sy(y: number) { return this.top + y * this.k * this.fore; }
  coinSize(r: number, y: number) { return (2 * r * this.k * this.scaleAt(y)) / this.tex.coin.width; }

  // =====================================================================
  // Input: tap drops a coin
  // =====================================================================
  /** Sound may only start after the player touches the ad. */
  firstInput() {
    sfx.unlockAudio();
    if (!this.musicOn) { this.musicOn = true; sfx.startMusic(); }
  }

  onTap(px: number) {
    if (this.state !== 'play') return;
    if (this.clock - this.lastDrop < 0.12) return;
    this.lastDrop = this.clock;
    this.taps++;
    this.lastTap = this.clock;
    if (this.taps === 1) track('first_tap'); else track('tap', { n: this.taps });
    showHand(this, false);
    gsap.to(this.hook, { alpha: 0, duration: 0.3 });

    const yLand = this.board.world.pusher.front + 0.75;
    const tx = Math.max(-4.3, Math.min(4.3, (px - this.cx) / (this.k * this.scaleAt(yLand))));
    this.dropCoinAt(tx, true);
  }

  /** Drop one coin onto the table at table-x `tx`. `assist` nudges the tower so the payoff arrives in a few taps. */
  dropCoinAt(tx: number, assist: boolean) {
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
        dustRing(this, s.x, s.y, target);
        sparkles(this, s.x, s.y, 3);
        this.shakeAmt = Math.max(this.shakeAmt, this.u * 0.6);
      },
    });
  }

  // =====================================================================
  // Frame update
  // =====================================================================
  update(rawDt: number) {
    const dt = rawDt * this.timeScale;
    this.clock += rawDt;
    const world = this.board.world;
    if ((this.state === 'play' || this.state === 'win') && !this.frozen && this.phase === 'pusher') {
      this.acc += dt;
      while (this.acc >= STEP) { world.step(STEP); this.acc -= STEP; }
    }
    if (this.state === 'play') {
      if (this.clock - this.lastTap > 3 && !this.hand.visible && this.phase !== 'transition') showHand(this, true);
      if (this.clock > AD_TIMEOUT) showEnd(this);
    }
    drawTable(this);
    this.syncCoins();
    this.updateTower();
    updateParticles(this, dt);
    updateLights(this);
    if (this.clock < this.fountainUntil) emitFountain(this, rawDt);
    if (this.phase === 'plinko' || this.phase === 'transition') updatePlinko(this, rawDt);
    if (this.cfg.world === 'sea') updateSea(this);
    if (this.cfg.mechanic === 'cannon') updateCannon(this);
    if (this.clock > this.nextGlint && this.sprites.size) {
      this.nextGlint = this.clock + 0.18;
      const arr = [...this.sprites.values()];
      const s = arr[Math.floor(Math.random() * arr.length)];
      glint(this, s.x + (Math.random() - 0.5) * s.width * 0.5, s.y - s.height * 0.1, this.u * 2.2);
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

  syncCoins() {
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
  buildTower() {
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

  updateTower() {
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
      popText(this, 'ALMOST!', this.tower.x, this.tower.y - step * (TOWER_COINS + 3), this.cfg.theme.hot, 9);
    }
  }

  // =====================================================================
  // Coins leaving the table
  // =====================================================================
  onFall(d: Disc) {
    if (d.kind === 'tower') { bigWin(this); return; }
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
      popText(this, `+${amount}`, s.x, s.y - this.u * 3, d.gem ? 0xff2e7e : this.cfg.theme.coinLight, d.gem ? 7 : 5);
      sparkles(this, s.x, s.y, d.gem ? 8 : 4);
      gsap.fromTo(this.winText.scale, { x: 1.25, y: 1.25 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
    }
  }

}
