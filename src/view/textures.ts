// Every picture in the ad is drawn in code and baked into a texture once at start-up (no image files).
import { Graphics, Renderer, Texture } from 'pixi.js';
import type { AdConfig } from '../config';

type Theme = AdConfig['theme'];
export type Textures = Record<'coin' | 'big' | 'gem' | 'star' | 'face' | 'fish' | 'chest', Texture>;

function coinGraphic(c: Theme, rx: number) {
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

function gemGraphic(c: Theme, rx: number) {
  const ry = rx * 0.62, g = new Graphics();
  const col = c.gem;
  g.ellipse(rx, ry * 1.35, rx * 0.95, ry * 0.45).fill({ color: 0x000000, alpha: 0.3 });
  g.poly([rx * 0.25, ry * 0.55, rx * 0.6, 0, rx * 1.4, 0, rx * 1.75, ry * 0.55, rx, ry * 1.5]).fill(col);
  g.poly([rx * 0.25, ry * 0.55, rx * 1.75, ry * 0.55, rx, ry * 1.5]).fill({ color: 0x000000, alpha: 0.25 });
  g.poly([rx * 0.6, 0, rx * 1.0, ry * 0.55, rx * 0.25, ry * 0.55]).fill({ color: 0xffffff, alpha: 0.35 });
  g.poly([rx * 0.8, ry * 0.12, rx * 1.1, ry * 0.12, rx * 0.95, ry * 0.4]).fill({ color: 0xffffff, alpha: 0.8 });
  return g;
}

function starGraphic() {
  const g = new Graphics();
  g.poly([32, 0, 38, 26, 64, 32, 38, 38, 32, 64, 26, 38, 0, 32, 26, 26]).fill(0xffffff);
  g.circle(32, 32, 6).fill(0xffffff);
  return g;
}

export function makeTextures(r: Renderer, c: Theme): Textures {
  const tex = {} as Textures;
  tex.coin = r.generateTexture({ target: coinGraphic(c, 48), resolution: 2 });
  tex.big = r.generateTexture({ target: coinGraphic(c, 64), resolution: 2 });
  tex.gem = r.generateTexture({ target: gemGraphic(c, 44), resolution: 2 });
  tex.star = r.generateTexture({ target: starGraphic(), resolution: 2 });
  // coin seen face-on (peg board), fish and treasure chest (sea world)
  const face = new Graphics();
  face.circle(40, 40, 40).fill(c.coinDark);
  face.circle(40, 37, 37).fill(c.coin);
  face.circle(40, 37, 27).stroke({ width: 4, color: c.coinDark, alpha: 0.5 });
  face.ellipse(28, 24, 12, 7).fill({ color: c.coinLight, alpha: 0.8 });
  const st: number[] = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 7 : 16; st.push(40 + Math.cos(a) * rr, 37 + Math.sin(a) * rr); }
  face.poly(st).fill({ color: c.coinDark, alpha: 0.6 });
  tex.face = r.generateTexture({ target: face, resolution: 2 });
  const fish = new Graphics();
  fish.ellipse(40, 20, 34, 16).fill(0xffffff);
  fish.poly([70, 20, 92, 4, 92, 36]).fill(0xffffff);
  fish.circle(20, 16, 3).fill(0x000000);
  tex.fish = r.generateTexture({ target: fish, resolution: 2 });
  const chest = new Graphics();
  chest.roundRect(0, 30, 120, 60, 8).fill(0x6b3d17).stroke({ width: 5, color: 0x2b1405 });
  chest.roundRect(0, 0, 120, 40, 18).fill(0x8a5a2b).stroke({ width: 5, color: 0x2b1405 });
  chest.rect(52, 26, 16, 22).fill(c.coin).stroke({ width: 3, color: 0x2b1405 });
  chest.rect(14, 0, 10, 90).fill({ color: c.coin, alpha: 0.9 });
  chest.rect(96, 0, 10, 90).fill({ color: c.coin, alpha: 0.9 });
  chest.ellipse(60, 30, 50, 8).fill({ color: c.coinLight, alpha: 0.9 });
  tex.chest = r.generateTexture({ target: chest, resolution: 2 });
  return tex;
}
