// Everything that changes between ad variants lives here. The build script makes one ad per entry in `variants`.
export interface AdConfig {
  name: string;
  label: string;                         // shown in the gallery
  theme: {
    bg: number; bg2: number; table: number; tableEdge: number; pusher: number; pusherDark: number;
    coin: number; coinLight: number; coinDark: number; accent: number; text: number; gem: number; hot: number;
  };
  world: 'casino' | 'sea';               // the whole look and sound of the place
  mechanic: 'tap' | 'cannon';            // how the player puts coins on the table
  game: 'pusher' | 'plinko';             // plinko = a different mini game, seen from the side, that pays off on the pusher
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
  world: 'casino',
  mechanic: 'tap',
  game: 'pusher',
  copy: { hook: 'TAP TO DROP COINS!', bigWin: ['BIG WIN!', 'MEGA WIN!', 'EPIC WIN!'], cta: 'PLAY NOW', title: 'COIN CASCADE', subtitle: 'Push your luck!' },
  tapsToCollapse: 6,
  store: { ios: 'https://apps.apple.com/', android: 'https://play.google.com/store' },
};

export const variants: Record<string, AdConfig> = {
  base: baseConfig,

  // 1) Sunken Ship: same game and rules, a whole new world: a sunken ship under the sea.
  environment: {
    ...baseConfig,
    name: 'environment',
    label: 'Sunken Ship',
    theme: {
      bg: 0x021018, bg2: 0x0b5566, table: 0x8a5a2b, tableEdge: 0xe8c07a, pusher: 0x5b3418, pusherDark: 0x0d6b7a,
      coin: 0xffd166, coinLight: 0xfff4c2, coinDark: 0xa86b14, accent: 0x37e0ff, text: 0xffffff, gem: 0x37e0ff, hot: 0xff7a59,
    },
    world: 'sea',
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

  // 3) Peg Board: a different game seen from a different angle. A side-view peg board:
  //    drop coins, bounce through the pegs, hit the JACKPOT bin. The camera then tilts down onto the pusher for the payoff.
  minigame: {
    ...baseConfig,
    name: 'minigame',
    label: 'Peg Board',
    game: 'plinko',
    copy: { ...baseConfig.copy, hook: 'TAP TO DROP!\nHIT THE JACKPOT!' },
  },
};

export function pickConfig(): AdConfig {
  const fromUrl = new URLSearchParams(location.search).get('variant');
  const fromBuild = import.meta.env.VITE_VARIANT as string | undefined;
  return variants[fromUrl ?? fromBuild ?? 'base'] ?? baseConfig;
}
