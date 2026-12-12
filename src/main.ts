import '@fontsource/lilita-one';
import { Application } from 'pixi.js';
import { Game } from './game';
import { pickConfig } from './config';
import { onAdReady } from './mraid';
import { mountDebugPanel } from './debug';

(async () => {
  const cfg = pickConfig();
  const app = new Application();
  await app.init({ resizeTo: window, background: cfg.theme.bg, antialias: true, resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true });
  document.body.appendChild(app.canvas);
  try { await document.fonts.load('40px "Lilita One"'); } catch { /* fall back to system font */ }
  const game = new Game(app, cfg);
  (window as any).__game = game;
  onAdReady(() => game.start(), p => game.setPaused(p));
  mountDebugPanel();
})();
