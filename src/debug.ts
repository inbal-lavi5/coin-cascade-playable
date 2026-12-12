// Debug panel: press D (or open with ?debug in the address) to see the ad's events live.
import { onEvent, events } from './analytics';

export function mountDebugPanel() {
  const el = document.createElement('pre');
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;margin:0;padding:8px 10px;max-height:40vh;overflow:auto;font:12px/1.4 monospace;color:#3df5c4;background:#000c;border-radius:8px;pointer-events:none;display:none;z-index:9';
  document.body.appendChild(el);
  const render = () => { el.textContent = events().map(e => `${(e.t / 1000).toFixed(2)}s  ${e.name}${e.data ? ' ' + JSON.stringify(e.data) : ''}`).join('\n'); el.scrollTop = 1e9; };
  onEvent(render);
  const toggle = () => { el.style.display = el.style.display === 'none' ? 'block' : 'none'; render(); };
  if (location.search.includes('debug')) toggle();
  window.addEventListener('keydown', e => { if (e.key === 'd' || e.key === 'D') toggle(); });
}
