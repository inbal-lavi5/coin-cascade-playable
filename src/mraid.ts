// MRAID is the small API that ad networks inject into the page. If it is missing (opening the file in a browser),
// we simply start right away and open the store link in a new tab.
declare global { interface Window { mraid?: any } }

export function onAdReady(start: () => void, setPaused: (p: boolean) => void) {
  const m = window.mraid;
  if (!m) { start(); return; }
  let started = false;
  const go = () => {
    m.addEventListener('viewableChange', (v: boolean) => {
      if (v && !started) { started = true; start(); } else setPaused(!v);
    });
    if (m.isViewable()) { started = true; start(); }
  };
  if (m.getState() === 'loading') m.addEventListener('ready', go); else go();
}

export function openStore(ios: string, android: string) {
  const url = /android/i.test(navigator.userAgent) ? android : ios;
  if (window.mraid) window.mraid.open(url); else window.open(url, '_blank');
}
