// Builds one self-contained ad per variant, checks each against the 5 MB limit,
// and writes a gallery page that switches between them (like a creative review board).
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';

const variants = [
  ['base', 'Base ad', 'Tap to drop coins until the tower falls.'],
  ['environment', 'Sunken Ship', 'Same game, a sunken ship under the sea.'],
  ['mechanic', 'Coin Cannon', 'Aim a coin cannon instead of tapping.'],
  ['minigame', 'Peg Board', 'A side-view peg board: hit the jackpot, then the camera tilts onto the pusher.'],
];

mkdirSync('dist/ads', { recursive: true });
for (const [name] of variants) {
  execSync(`npx vite build --outDir dist/build-${name} --emptyOutDir`, { stdio: 'inherit', env: { ...process.env, VITE_VARIANT: name } });
  copyFileSync(`dist/build-${name}/index.html`, `dist/ads/${name}.html`);
  const mb = statSync(`dist/ads/${name}.html`).size / 1024 / 1024;
  console.log(`${name}.html: ${mb.toFixed(2)} MB ${mb < 5 ? 'OK' : 'OVER 5 MB!'}`);
  if (mb >= 5) process.exit(1);
}

const buttons = variants.map(([n, label, desc], i) =>
  `<button data-v="${n}" ${i === 0 ? 'class="on"' : ''}><b>${label}</b><span>${desc}</span></button>`).join('');

writeFileSync('dist/ads/index.html', `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Coin Cascade: ad variants</title>
<meta name="claude:search" content="A review board for four playable ad variants of an original coin pusher game: the base ad, a new environment, a new mechanic and a new mini game. Pick a variant on the left and play it in the phone frame. Similar to a creative testing gallery.">
<style>
:root{color-scheme:dark}*{box-sizing:border-box;min-width:0}
body{margin:0;background:#12030a;color:#fbeee6;font:16px/1.5 system-ui,sans-serif;display:grid;grid-template-columns:minmax(0,320px) minmax(0,1fr);min-height:100vh}
aside{padding:24px;display:flex;flex-direction:column;gap:10px}
h1{font-size:28px;line-height:1.1;margin:0 0 6px;color:#ffc83d}
p{margin:0 0 10px;color:#d9b8b8;font-size:15px}
button{all:unset;cursor:pointer;display:block;padding:12px 14px;border-radius:12px;background:#2f0a16;border:2px solid transparent}
button:focus-visible{outline:2px solid #3df5c4}
button.on{border-color:#ffc83d;background:#3a0f1d}
button b{display:block;color:#ffe08a}button span{font-size:14px;color:#d9b8b8}
main{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;gap:14px;min-height:100vh;box-sizing:border-box}
.phone{width:min(92vw,calc((100vh - 110px) / 2));aspect-ratio:390/780;border-radius:36px;border:10px solid #000;box-shadow:0 0 0 2px #5a1c2c,0 30px 80px #0008;overflow:hidden;background:#000}
iframe{width:100%;height:100%;border:0;display:block}
.row{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.row button{padding:8px 14px;font-size:14px}
@media(max-width:760px){body{grid-template-columns:minmax(0,1fr);min-height:0}aside{padding:8px;flex-direction:row;flex-wrap:wrap;justify-content:center;gap:6px}aside h1,aside p,aside button span{display:none}aside button{display:inline-block;padding:6px 10px;font-size:13px}main{min-height:0;padding:8px}}
@media(max-height:500px) and (min-width:761px){body{grid-template-columns:minmax(0,190px) minmax(0,1fr)}aside{padding:8px;gap:6px}aside h1,aside p,aside button span{display:none}aside button{display:inline-block;padding:6px 10px;font-size:13px}main{min-height:0;padding:8px}main{min-height:100vh}.row button{padding:4px 10px}}
</style></head><body>
<aside><h1>Coin Cascade</h1><p>One base playable ad and three variants to test against it. Each is a single HTML file under 5 MB.</p>${buttons}
<p style="margin-top:8px">Press D inside the ad to see its tracked events.</p></aside>
<main><div class="phone"><iframe id="f" src="base.html" title="Playable ad"></iframe></div>
<div class="row"><button id="replay">Replay</button><button id="rot">Rotate</button></div></main>
<script>{
const f=document.getElementById('f');const ph=document.querySelector('.phone');
document.querySelectorAll('aside button').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('aside button').forEach(x=>x.classList.remove('on'));b.classList.add('on');f.src=b.dataset.v+'.html';}));
document.getElementById('replay').addEventListener('click',()=>{f.src=f.src;});
let land=false;const m=document.querySelector('main'),row=document.querySelector('.row');
// Fit the phone (portrait or landscape) inside the free space of <main>, keeping its shape.
function fit(){const cs=getComputedStyle(m);const aw=m.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
const ah=window.innerHeight-m.offsetTop-row.offsetHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-parseFloat(cs.rowGap||'14')-2;
const r=land?2:0.5;let w=Math.min(aw,ah*r,land?1100:440);ph.style.width=w+'px';ph.style.height=(w/r)+'px';ph.style.aspectRatio='auto';}
document.getElementById('rot').addEventListener('click',()=>{land=!land;fit();});
addEventListener('resize',fit);fit();
}</script></body></html>`);
console.log('gallery: dist/ads/index.html');
