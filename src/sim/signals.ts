/** Pingi and emotki (§9): no chat, these say what is needed. */
export const PINGS = { here: 'Tutaj!', help: 'Pomocy!', vampire: 'Wampir!', shop: 'Idę do sklepu', ready: 'Gotowe' } as const;
/** Emotki everybody has. */
export const FREE_EMOTES = { wave: 'Cześć!', dance: 'Taniec', thanks: 'Dzięki!', oops: 'Ups' } as const;
/** Emotki from the draw of the Sklep Multiplayer (§20); tools/emotes.mjs draws them. */
export const EXTRA_EMOTES = {
  love: 'Kocham!',
  laugh: 'Haha!',
  cry: 'Buuu…',
  angry: 'Grrr!',
  sleep: 'Zzz…',
  skull: 'Nie żyję',
  fire: 'Ogień!',
  star: 'Super!',
  like: 'Brawo!',
  no: 'Nie!',
  what: 'Co?',
  chai: 'Czas na czaj',
  toast: 'Kromka!',
  ghost: 'Bu!',
  bat: 'Nietoperek!',
  queen: 'Rani!',
  party: 'Impreza!',
  stink: 'Czosnek!',
  cool: 'Luzik',
  idea: 'Mam pomysł!',
  wink: 'Oczko',
  wow: 'O rety!',
  tongue: 'Bleee!',
  starry: 'Ale czad!',
  nerd: 'Właściwie…',
  shy: 'Ojej…',
  dizzy: 'Wiruje…',
  cold: 'Brrr!',
  devil: 'Hehehe',
  angel: 'To nie ja',
  clown: 'Cyrk!',
  robot: 'Bip bop',
  alien: 'Kosmos!',
  poop: 'Kupa…',
  pumpkin: 'Strachy!',
  cat: 'Miau!',
  broken: 'Au, serce!',
  hundred: 'Na sto!',
  bomb: 'Bum!',
  bolt: 'Szybko!',
  coffin: 'Do trumny!',
  stake: 'Kołkiem go!',
  pizza: 'Mniam!',
  samosa: 'Samosa!',
  trophy: 'Wygrana!',
  gift: 'Prezent!',
  eyes: 'Patrzę…',
  clock: 'Czekam',
  moon: 'Dobranoc',
  sun: 'Dzień dobry',
} as const;
export const EMOTES = { ...FREE_EMOTES, ...EXTRA_EMOTES } as const;

export type PingId = keyof typeof PINGS;
export type ExtraEmoteId = keyof typeof EXTRA_EMOTES;
export type EmoteId = keyof typeof EMOTES;
export type Signal = { kind: 'ping'; id: PingId } | { kind: 'emote'; id: EmoteId };

export const EMOTE_IDS = Object.keys(EMOTES) as EmoteId[];
export const EXTRA_EMOTE_IDS = Object.keys(EXTRA_EMOTES) as ExtraEmoteId[];
export const isEmoteId = (id: unknown): id is EmoteId => typeof id === 'string' && Object.hasOwn(EMOTES, id);
export const isExtraEmote = (id: unknown): id is ExtraEmoteId => typeof id === 'string' && Object.hasOwn(EXTRA_EMOTES, id);

/** Emotki in the wheel, keys 6–9: she picks which (§9). */
export const DEFAULT_WHEEL: readonly EmoteId[] = ['wave', 'dance', 'thanks', 'oops'];
/** The wheel as it was kept: as many Emotki as there are places, none of them twice. */
export function parseWheel(value: unknown): EmoteId[] {
  const kept = Array.isArray(value) ? [...new Set(value.filter(isEmoteId))].slice(0, DEFAULT_WHEEL.length) : [];
  return [...kept, ...DEFAULT_WHEEL.filter((id) => !kept.includes(id))].slice(0, DEFAULT_WHEEL.length);
}

/** The wheel for a Mecz: in the place of an Emotka she has not got (§20) is one that everybody has. */
export function playableWheel(wheel: readonly EmoteId[], owned: readonly ExtraEmoteId[]): EmoteId[] {
  const spare = DEFAULT_WHEEL.filter((id) => !wheel.includes(id));
  return wheel.map((id) => (isExtraEmote(id) && !owned.includes(id) ? spare.shift()! : id));
}

export function isSignal(kind: unknown, id: unknown): boolean {
  if (kind === 'ping') return typeof id === 'string' && Object.hasOwn(PINGS, id);
  return kind === 'emote' && isEmoteId(id);
}

export const signalText = (signal: Signal): string => (signal.kind === 'ping' ? PINGS[signal.id] : EMOTES[signal.id]);
