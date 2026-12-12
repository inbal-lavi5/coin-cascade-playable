// Everything that changes between ad variants lives here. The variant builder will swap this object.
export interface AdConfig {
  name: string;
  theme: {
    bg: number; bg2: number; table: number; tableEdge: number; pusher: number; pusherDark: number;
    coin: number; coinLight: number; coinDark: number; accent: number; text: number;
  };
  copy: { hook: string; bigWin: string; cta: string; title: string; subtitle: string };
  tapsToCollapse: number; // design target for how quickly the tower falls
  store: { ios: string; android: string };
}

export const baseConfig: AdConfig = {
  name: 'base',
  theme: {
    bg: 0x1a0510, bg2: 0x3a0d22, table: 0x6e1d35, tableEdge: 0xffc83d, pusher: 0x8f2a48, pusherDark: 0x0d7a62,
    coin: 0xffc83d, coinLight: 0xfff3b0, coinDark: 0xb87a12, accent: 0x3df5c4, text: 0xffffff,
  },
  copy: { hook: 'TAP TO DROP COINS!', bigWin: 'MEGA WIN!', cta: 'PLAY NOW', title: 'COIN CASCADE', subtitle: 'Push your luck!' },
  tapsToCollapse: 7,
  store: { ios: 'https://apps.apple.com/', android: 'https://play.google.com/store' },
};
