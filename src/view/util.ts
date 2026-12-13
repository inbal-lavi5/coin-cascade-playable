// Small shared helpers for drawing.
import { Container, TextStyleOptions } from 'pixi.js';
import gsap from 'gsap';

/** Stop any running tweens on a display object before destroying it. */
export function kill(o: Container) {
  gsap.killTweensOf(o);
  gsap.killTweensOf(o.scale);
  if (!o.destroyed) o.destroy();
}

export function lerpColor(a: number, b: number, t: number) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

/** The ad's one text style: chunky rounded font, dark outline, soft drop shadow. */
export function textStyle(size: number, fill: number, stroke = 0x2a0710): TextStyleOptions {
  return {
    fontFamily: 'Lilita One, Arial Black, sans-serif', fontSize: size, fill,
    stroke: { color: stroke, width: size * 0.16, join: 'round' },
    dropShadow: { color: 0x000000, alpha: 0.45, blur: 2, distance: size * 0.07, angle: Math.PI / 2 },
    align: 'center',
  };
}
