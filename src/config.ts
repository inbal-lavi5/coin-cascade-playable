// Everything that changes between ad variants lives here. The build script makes one ad per entry in `variants`.
export interface AdConfig {
  name: string;
  label: string;                         // shown in the gallery
  theme: {
    bg: number; bg2: number; table: number; tableEdge: number; pusher: number; pusherDark: number;
    coin: number; coinLight: number; coinDark: number; accent: number; text: number; gem: number; hot: number;
  };
  ambience: 'lights' | 'bubbles';        // background particles
  mechanic: 'tap' | 'cannon';            // how the player puts coins on the table
  bonus: 'none' | 'jars';                // optional mini game after the collapse
  copy: { hook: string; bigWin: string[]; cta: string; title: string; subtitle: string };
  tapsToCollapse: number;                // design target for how quickly the tower falls
  store: { ios: string; android: string };
}

const casino: AdConfig['theme'] = {
  bg: 0x1a0510, bg2: 0x3a0d22, table: 0x6e1d35, tableEdge: 0xffc83d, pusher: 0x8f2a48, pusherDark: 0x0d7a62,
  coin: 0xffc83d, coinLight: 0xfff3b0, coinDark: 0xb87a12, accent: 0x3df5c4, text: 0xffffff, gem: 0xff2e7e, hot: 0xff2e7e,
};

export const baseConfig: AdConfig = {
  name: 'base',
  label: 'Base',
  theme: casino,
  ambience: 'lights',
  mechanic: 'tap',
  bonus: 'none',
  copy: { hook: 'TAP TO DROP COINS!', bigWin: ['BIG WIN!', 'MEGA WIN!', 'EPIC WIN!'], cta: 'PLAY NOW', title: 'COIN CASCADE', subtitle: 'Push your luck!' },
  tapsToCollapse: 6,
  store: { ios: 'https://apps.apple.com/', android: 'https://play.google.com/store' },
};

export const variants: Record<string, AdConfig> = {
  base: baseConfig,

  // 1) Sunken Ship: same game and rules, a sunken-treasure world under the sea.
  environment: {
    ...baseConfig,
    name: 'environment',
    label: 'Sunken Ship',
    theme: {
      bg: 0x03161d, bg2: 0x0a3a47, table: 0x7a4a24, tableEdge: 0xffd166, pusher: 0x5b3418, pusherDark: 0x7a2a12,
      coin: 0xffd166, coinLight: 0xfff4c2, coinDark: 0xa86b14, accent: 0xff7a59, text: 0xffffff, gem: 0x37e0ff, hot: 0xff7a59,
    },
    ambience: 'bubbles',
    copy: { ...baseConfig.copy, hook: 'TAP TO DROP TREASURE!', subtitle: 'Dive for treasure!' },
  },

  // 2) Coin Cannon: aim a coin cannon instead of tapping, and hit the tower directly.
  mechanic: {
    ...baseConfig,
    name: 'mechanic',
    label: 'Coin Cannon',
    mechanic: 'cannon',
    copy: { ...baseConfig.copy, hook: 'DRAG TO AIM, RELEASE TO FIRE!' },
    tapsToCollapse: 4,
  },

  // 3) Peg Board: after the collapse, pour golden sand into a jar to pick a multiplier.
  minigame: {
    ...baseConfig,
    name: 'minigame',
    label: 'Peg Board',
    bonus: 'jars',
  },
};

export function pickConfig(): AdConfig {
  const fromUrl = new URLSearchParams(location.search).get('variant');
  const fromBuild = import.meta.env.VITE_VARIANT as string | undefined;
  return variants[fromUrl ?? fromBuild ?? 'base'] ?? baseConfig;
}
