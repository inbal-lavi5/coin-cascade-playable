// itch.io page art, drawn with the game's own textures so the art matches the ad.
// ?kind=cover | banner | background | embed&s=2 renders at s times the final size; downscale afterwards (Lanczos).
import '@fontsource/lilita-one';
import { Application, Container, FillGradient, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { baseConfig } from '../src/config';
import { makeTextures, Textures } from '../src/view/textures';
import { rng } from '../src/sim/scenario';

const SIZES: Record<string, [number, number]> = {
  cover: [630, 500], banner: [960, 300], background: [1920, 1080], embed: [960, 720],
};
const c = baseConfig.theme;

function backdrop(w: number, h: number, cx: number, cy: number, glow = 1) {
  const g = new Graphics();
  g.rect(0, 0, w, h).fill(0x12030a);
  for (let i = 14; i >= 1; i--) {
    const t = i / 14;
    g.ellipse(cx, cy, w * 0.75 * t, h * 0.75 * t).fill({ color: i > 7 ? 0x3a0d22 : 0x6e1d35, alpha: 0.13 * glow });
  }
  return g;
}

function rays(cx: number, cy: number, R: number, n: number, alpha: number) {
  const g = new Graphics();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = a + Math.PI / n * 0.55;
    g.poly([cx, cy, cx + Math.cos(a) * R, cy + Math.sin(a) * R, cx + Math.cos(b) * R, cy + Math.sin(b) * R]).fill({ color: c.coinLight, alpha });
  }
  return g;
}

function bokeh(w: number, h: number, n: number, seed: number, scale = 1) {
  const r = rng(seed), g = new Graphics();
  const cols = [c.coin, c.accent, c.hot, c.coinLight];
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, s = (10 + r() * 40) * scale, col = cols[i % 4];
    for (let k = 4; k >= 1; k--) g.circle(x, y, s * k / 4).fill({ color: col, alpha: 0.05 });
  }
  return g;
}

/** A tilting tower of coins, top coins already flying off. */
function tower(tex: Textures, x: number, y: number, size: number, n: number, lean: number) {
  const ct = new Container();
  const step = size * 0.2;
  for (let i = 0; i < n; i++) {
    const s = new Sprite(tex.big);
    s.anchor.set(0.5, 0.45);
    const f = i / n;
    s.scale.set(size / tex.big.width);
    s.position.set(x + lean * f * f * size * 2.2 + Math.sin(i * 2.1) * size * 0.04, y - i * step);
    s.rotation = lean * f * f * 0.35;
    ct.addChild(s);
  }
  return ct;
}

/** Coins and gems bursting out, stretched along their motion like the in-game falling coins. */
function burst(tex: Textures, cx: number, cy: number, n: number, spread: number, size: number, seed: number) {
  const r = rng(seed), ct = new Container();
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * Math.PI * 1.6, d = spread * (0.25 + r() * 0.85);
    const gem = r() < 0.12;
    const s = new Sprite(gem ? tex.gem : (r() < 0.5 ? tex.face : tex.coin));
    s.anchor.set(0.5);
    const k = size * (0.45 + r() * 0.9) / s.texture.width;
    s.scale.set(k, k * (gem ? 1 : 0.6 + r() * 0.5));
    s.rotation = (r() - 0.5) * 1.6;
    s.position.set(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8);
    s.alpha = 0.75 + r() * 0.25;
    ct.addChild(s);
  }
  return ct;
}

function sparkles(tex: Textures, w: number, h: number, n: number, seed: number, size: number) {
  const r = rng(seed), ct = new Container();
  for (let i = 0; i < n; i++) {
    const s = new Sprite(tex.star);
    s.anchor.set(0.5); s.tint = i % 3 ? c.coinLight : 0xffffff;
    s.scale.set(size * (0.3 + r()) / tex.star.width);
    s.position.set(r() * w, r() * h); s.rotation = r();
    ct.addChild(s);
  }
  return ct;
}

function title(text: string, size: number) {
  const grad = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, colorStops: [
    { offset: 0, color: 0xfff6c8 }, { offset: 0.45, color: 0xffd54a }, { offset: 1, color: 0xe08a10 }] });
  const t = new Text({ text, style: {
    fontFamily: 'Lilita One', fontSize: size, fill: grad, align: 'center', letterSpacing: size * 0.02,
    stroke: { color: 0x4a1606, width: size * 0.12, join: 'round' },
    dropShadow: { color: 0x000000, alpha: 0.6, blur: size * 0.08, distance: size * 0.07, angle: Math.PI / 2 },
  } });
  t.anchor.set(0.5);
  return t;
}

function tagline(text: string, size: number) {
  const t = new Text({ text, style: { fontFamily: 'Lilita One', fontSize: size, fill: c.accent, letterSpacing: size * 0.08,
    stroke: { color: 0x062a20, width: size * 0.16, join: 'round' } } });
  t.anchor.set(0.5);
  return t;
}

function vignette(w: number, h: number, strength: number) {
  const g = new Graphics();
  for (let i = 0; i < 12; i++) {
    const t = i / 12;
    g.rect(0, h * (1 - 0.25 * (1 - t)), w, h).fill({ color: 0x000000, alpha: strength * 0.02 });
    g.rect(0, 0, w, h * 0.18 * (1 - t)).fill({ color: 0x000000, alpha: strength * 0.015 });
  }
  return g;
}

function compose(name: string, w: number, h: number, tex: Textures) {
  const root = new Container();
  if (name === 'cover') {
    const cx = w / 2, cy = h * 0.62;
    root.addChild(backdrop(w, h, cx, cy, 1.6), rays(cx, cy, w, 22, 0.06), bokeh(w, h, 26, 5, 1.6));
    root.addChild(burst(tex, cx, h * 0.62, 34, w * 0.6, w * 0.09, 9));
    const tw = tower(tex, 0, 0, w * 0.2, 18, 0.9); tw.position.set(cx + w * 0.02, h * 1.08); tw.rotation = -0.1; root.addChild(tw);
    root.addChild(burst(tex, cx + w * 0.16, h * 0.58, 16, w * 0.3, w * 0.13, 21));
    root.addChild(sparkles(tex, w, h, 36, 4, w * 0.05), vignette(w, h, 1));
    const halo = new Graphics(); for (let i = 8; i >= 1; i--) halo.ellipse(cx, h * 0.25, w * 0.5 * i / 8, h * 0.2 * i / 8).fill({ color: 0x12030a, alpha: 0.09 }); root.addChild(halo);
    // One Text per line: a gradient on a two-line Text wraps and leaves a pale strip under the first line.
    const t1 = title('COIN', w * 0.19); t1.position.set(cx, h * 0.25 - w * 0.09); root.addChild(t1);
    const t2 = title('CASCADE', w * 0.19); t2.position.set(cx, h * 0.25 + w * 0.09); root.addChild(t2);
  } else if (name === 'banner') {
    const cx = w / 2, cy = h * 0.5;
    root.addChild(backdrop(w, h, cx, cy, 1.4), rays(cx, cy, w, 26, 0.05), bokeh(w, h, 18, 7, 0.8));
    root.addChild(burst(tex, w * 0.12, h * 0.55, 16, w * 0.12, h * 0.22, 3), burst(tex, w * 0.88, h * 0.55, 16, w * 0.12, h * 0.22, 4));
    root.addChild(tower(tex, w * 0.07, h * 1.1, h * 0.34, 9, 0.6), tower(tex, w * 0.93, h * 1.1, h * 0.34, 9, -0.6));
    root.addChild(sparkles(tex, w, h, 24, 8, h * 0.1));
    const t = title('COIN CASCADE', h * 0.36); t.position.set(cx, h * 0.42); root.addChild(t);
    const s = tagline('TAP · TOPPLE · WIN BIG', h * 0.1); s.position.set(cx, h * 0.78); root.addChild(s);
  } else if (name === 'background') {
    // Behind the page text: dark and quiet so the text stays readable.
    const g = new Graphics(); g.rect(0, 0, w, h).fill(0x120f27); root.addChild(g);
    const b = bokeh(w, h, 40, 12, 2.2); b.alpha = 0.5; root.addChild(b);
    const coins = burst(tex, w / 2, h * 0.9, 50, w * 0.7, w * 0.04, 17); coins.alpha = 0.08; root.addChild(coins);
  } else {
    // embed-bg: shown behind the "Run game" button, so the middle stays calm.
    const cx = w / 2, cy = h * 0.55;
    root.addChild(backdrop(w, h, cx, cy, 1.4), rays(cx, cy, w, 22, 0.05), bokeh(w, h, 22, 2, 1.2));
    root.addChild(tower(tex, w * 0.8, h * 1.02, w * 0.12, 16, 0.55), burst(tex, w * 0.82, h * 0.35, 18, w * 0.14, w * 0.07, 6));
    root.addChild(tower(tex, w * 0.2, h * 1.02, w * 0.1, 10, -0.2));
    root.addChild(sparkles(tex, w, h, 26, 9, w * 0.035), vignette(w, h, 1));
    const t = title('COIN CASCADE', w * 0.1); t.position.set(cx, h * 0.2); root.addChild(t);
  }
  return root;
}

(async () => {
  const q = new URLSearchParams(location.search);
  const name = q.get('kind') ?? 'cover';
  const s = Number(q.get('s') ?? 1);
  const [w, h] = (SIZES[name] ?? SIZES.cover).map(v => v * s);
  const app = new Application();
  await app.init({ width: w, height: h, background: 0x000000, antialias: true, preserveDrawingBuffer: true });
  document.body.appendChild(app.canvas);
  await document.fonts.load(`80px "Lilita One"`);
  const tex = makeTextures(app.renderer, baseConfig.theme);
  app.stage.addChild(compose(name, w, h, tex));
  app.render();
  (window as any).__artReady = true;
})();
void Texture;
