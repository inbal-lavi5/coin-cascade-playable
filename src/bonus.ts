// "Peg Board" variant: after the collapse, golden sand pours into three jars and the player picks one.
// The picked jar fills to the top and reveals the biggest multiplier.
import { Container, Graphics, Rectangle, Sprite, Text, Texture, TextStyleOptions } from 'pixi.js';
import gsap from 'gsap';
import * as sfx from './audio';
import { track } from './analytics';
import type { AdConfig } from './config';

interface Grain { s: Sprite; vy: number; jar: number }

interface Jar { c: Container; fill: Graphics; label: Text; level: number; target: number; x: number; y: number; w: number; h: number }

export class JarBonus extends Container {
  private jars: Jar[] = [];
  private grains: Grain[] = [];
  private pouring = [false, false, false];
  private picked = -1;
  private hand = new Graphics();
  private stopPour: () => void = () => {};
  private clock = 0;
  private autoPick = 6;

  constructor(
    private o: { w: number; h: number; u: number; cfg: AdConfig; sand: Texture; style: (size: number, fill: number, stroke?: number) => TextStyleOptions },
    private onDone: (multiplier: number) => void,
  ) {
    super();
    const { w, h, u, cfg } = o;
    const dim = new Graphics().rect(0, 0, w, h).fill({ color: cfg.theme.bg, alpha: 0.75 });
    dim.eventMode = 'static';
    this.addChild(dim);
    const title = new Text({ text: 'BONUS!\nPICK A JAR', style: { ...o.style(Math.min(u * 11, w / 9), cfg.theme.coin, cfg.theme.coinDark), lineHeight: Math.min(u * 11, w / 9) * 1.05 } });
    title.anchor.set(0.5);
    title.position.set(w / 2, h * 0.22);
    this.addChild(title);
    gsap.from(title.scale, { x: 0, y: 0, duration: 0.6, ease: 'elastic.out(1, 0.5)' });

    const jw = Math.min(w * 0.26, u * 26), jh = jw * 1.45;
    for (let i = 0; i < 3; i++) {
      const x = w / 2 + (i - 1) * jw * 1.25, y = h * 0.55;
      const c = new Container();
      c.position.set(x, y);
      const fill = new Graphics();
      const glass = new Graphics();
      glass.roundRect(-jw / 2, -jh / 2, jw, jh, jw * 0.22).fill({ color: 0xffffff, alpha: 0.08 }).stroke({ width: u * 0.8, color: 0xffffff, alpha: 0.7 });
      glass.roundRect(-jw * 0.32, -jh / 2 - u * 3, jw * 0.64, u * 3.5, u).fill(cfg.theme.coinDark);
      glass.rect(-jw * 0.34, -jh * 0.38, u * 1.4, jh * 0.6).fill({ color: 0xffffff, alpha: 0.35 });
      const label = new Text({ text: '?', style: o.style(jw * 0.42, 0xffffff) });
      label.anchor.set(0.5);
      c.addChild(fill, glass, label);
      c.eventMode = 'static';
      c.hitArea = new Rectangle(-jw * 0.6, -jh * 0.6 - u * 3, jw * 1.2, jh * 1.2 + u * 3);
      c.cursor = 'pointer';
      c.on('pointertap', () => this.pick(i));
      this.addChild(c);
      this.jars.push({ c, fill, label, level: 0, target: 0.28, x, y, w: jw, h: jh });
      gsap.from(c, { y: y + h * 0.5, duration: 0.6, delay: 0.15 + i * 0.1, ease: 'back.out(1.6)' });
    }
    // anticipation: a little sand into every jar
    gsap.delayedCall(0.7, () => { this.pouring = [true, true, true]; this.stopPour = sfx.pour(); });
    gsap.delayedCall(1.6, () => { this.pouring = [false, false, false]; this.stopPour(); this.showHand(); });
    // hand hint
    this.hand.circle(0, 0, 26).stroke({ width: 5, color: 0xffffff, alpha: 0.8 });
    this.hand.roundRect(-6, 0, 12, 40, 6).fill(0xffffff).stroke({ width: 3, color: 0x2a0710 });
    this.hand.roundRect(-16, 26, 34, 36, 12).fill(0xffffff).stroke({ width: 3, color: 0x2a0710 });
    this.hand.visible = false;
    this.hand.eventMode = 'none';
    this.hand.scale.set(u / 6);
    this.addChild(this.hand);
  }

  private showHand() {
    if (this.picked >= 0) return;
    const j = this.jars[1];
    this.hand.position.set(j.x, j.y + j.h * 0.1);
    this.hand.visible = true;
    gsap.to(this.hand.scale, { x: (this.o.u / 6) * 0.85, y: (this.o.u / 6) * 0.85, yoyo: true, repeat: -1, duration: 0.4 });
  }

  private pick(i: number) {
    if (this.picked >= 0) return;
    sfx.unlockAudio();
    this.picked = i;
    track('bonus_pick', { jar: i });
    this.hand.visible = false;
    const mults = [2, 5];
    const j = this.jars[i];
    gsap.to(j.c.scale, { x: 1.12, y: 1.12, duration: 0.3, ease: 'back.out(3)' });
    j.target = 1;
    this.pouring[i] = true;
    this.stopPour = sfx.pour();
    let k = 0;
    this.jars.forEach((o, n) => {
      if (n === i) return;
      gsap.to(o.c, { alpha: 0.45, duration: 0.3, delay: 1.4 });
      gsap.delayedCall(1.4, () => { o.label.text = `x${mults[k++ % 2]}`; });
    });
    gsap.delayedCall(1.3, () => {
      this.pouring[i] = false;
      this.stopPour();
      j.label.text = 'x10';
      j.label.style.fill = this.o.cfg.theme.coin;
      gsap.fromTo(j.label.scale, { x: 0, y: 0 }, { x: 1.4, y: 1.4, duration: 0.5, ease: 'elastic.out(1, 0.4)' });
      sfx.stinger(1);
      // overflow burst
      for (let n = 0; n < 60; n++) {
        const s = new Sprite(this.o.sand);
        s.anchor.set(0.5);
        s.tint = this.o.cfg.theme.coin;
        s.position.set(j.x + (Math.random() - 0.5) * j.w * 0.5, j.y - j.h / 2);
        s.scale.set(this.o.u / 14);
        this.addChild(s);
        gsap.to(s, { x: s.x + (Math.random() - 0.5) * j.w * 3, y: s.y - Math.random() * j.h * 1.2, alpha: 0, duration: 0.9, ease: 'power2.out', onComplete: () => s.destroy() });
      }
      gsap.delayedCall(1.1, () => this.onDone(10));
    });
  }

  update(dt: number) {
    this.clock += dt;
    if (this.picked < 0 && this.clock > this.autoPick) this.pick(1);
    const u = this.o.u;
    // spawn grains above each pouring jar
    this.pouring.forEach((on, i) => {
      if (!on) return;
      const j = this.jars[i];
      const n = i === this.picked ? 10 : 3;
      for (let k = 0; k < n; k++) {
        const s = new Sprite(this.o.sand);
        s.anchor.set(0.5);
        s.tint = Math.random() < 0.3 ? this.o.cfg.theme.coinLight : this.o.cfg.theme.coin;
        s.scale.set((u / 16) * (0.6 + Math.random() * 0.8));
        s.position.set(j.x + (Math.random() - 0.5) * u * 2.2, -u * 2 - Math.random() * u * 10);
        this.addChild(s);
        this.grains.push({ s, vy: u * 40, jar: i });
      }
      if (j.level < j.target) j.level = Math.min(j.target, j.level + dt * (i === this.picked ? 0.75 : 0.35));
    });
    for (const g of this.grains) {
      g.vy += u * 250 * dt;
      g.s.y += g.vy * dt;
      const j = this.jars[g.jar];
      const surface = j.y + j.h / 2 - j.h * j.level;
      if (g.s.y > surface) g.s.alpha = 0;
    }
    this.grains = this.grains.filter(g => { if (g.s.alpha <= 0) { g.s.destroy(); return false; } return true; });
    // draw sand level with a little heap on top
    for (const j of this.jars) {
      const top = j.y + j.h / 2 - j.h * j.level;
      j.fill.clear();
      if (j.level <= 0) continue;
      j.fill.roundRect(-j.w / 2 + u * 0.6, top - j.y, j.w - u * 1.2, j.y + j.h / 2 - top - u * 0.6, j.w * 0.18).fill(this.o.cfg.theme.coin);
      j.fill.ellipse(0, top - j.y, j.w * 0.3, u * 1.6).fill(this.o.cfg.theme.coinLight);
      j.fill.rect(-j.w / 2 + u * 0.6, top - j.y + (j.y + j.h / 2 - top) * 0.5, j.w - u * 1.2, u * 0.8).fill({ color: this.o.cfg.theme.coinDark, alpha: 0.35 });
    }
  }
}
