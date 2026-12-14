/** Pingi and emotki (§9): no chat, these say what is needed. */
export const PINGS = { here: 'Tutaj!', help: 'Pomocy!', vampire: 'Wampir!', shop: 'Idę do sklepu', ready: 'Gotowe' } as const;
export const EMOTES = { wave: 'Cześć!', dance: 'Taniec', thanks: 'Dzięki!', oops: 'Ups' } as const;

export type PingId = keyof typeof PINGS;
export type EmoteId = keyof typeof EMOTES;
export type Signal = { kind: 'ping'; id: PingId } | { kind: 'emote'; id: EmoteId };

export function isSignal(kind: unknown, id: unknown): boolean {
  if (typeof id !== 'string') return false;
  if (kind === 'ping') return Object.hasOwn(PINGS, id);
  if (kind === 'emote') return Object.hasOwn(EMOTES, id);
  return false;
}

export const signalText = (signal: Signal): string => (signal.kind === 'ping' ? PINGS[signal.id] : EMOTES[signal.id]);
