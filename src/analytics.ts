// Records what the player does, with a timestamp from the moment the ad started.
// Real networks collect these server-side; here they are kept in memory and shown in the debug panel (press D).
export type AdEvent = 'ad_start' | 'first_tap' | 'tap' | 'coin_win' | 'tower_fall' | 'endcard_shown' | 'cta_click' | 'jackpot' | 'peg_bin';

export interface LoggedEvent { name: AdEvent; t: number; data?: Record<string, number | string> }

const log: LoggedEvent[] = [];
let t0 = performance.now();
const listeners: ((e: LoggedEvent) => void)[] = [];

export function resetClock() { t0 = performance.now(); }

export function track(name: AdEvent, data?: LoggedEvent['data']) {
  const e = { name, t: Math.round(performance.now() - t0), data };
  log.push(e);
  listeners.forEach(l => l(e));
}

export function onEvent(fn: (e: LoggedEvent) => void) { listeners.push(fn); }
export function events() { return log.slice(); }
(window as any).__adEvents = log;
