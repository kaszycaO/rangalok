/**
 * When a player was in a game: in a public one she may come after its start, or come back after leaving for good.
 * Shared by Fale, which count in Fale, and the Wyprawa, which counts in Krainy.
 */
export interface Stays {
  /** Beaten before she came, the last time she did; 0 from the start. */
  joined: number;
  /** In which she left for good; null while she plays, and set while she waits to come in. */
  left: number | null;
  /** Her earlier times here, when something was beaten without her. */
  before: { from: number; to: number }[];
  /** Waits to come in: to the game she is not there yet. */
  arriving: boolean;
  /** She has been in the game itself, not only waited for it. */
  entered: boolean;
}

export const fromStart = (): Stays => ({ joined: 0, left: null, before: [], arriving: false, entered: true });
/** Of one who comes while `now` are beaten, or being fought. */
export const waiting = (now: number): Stays => ({ joined: now, left: now, before: [], arriving: true, entered: false });

/** She comes in, or back. Nothing beaten meanwhile: as if she had never left. True when this is a new time of hers here. */
export function settle(stays: Stays, now: number): boolean {
  const { left, joined, entered } = stays;
  const again = left !== now || !entered;
  if (again && entered && left !== null && left > joined) stays.before.push({ from: joined, to: left });
  if (again) stays.joined = now;
  stays.left = null;
  stays.arriving = false;
  stays.entered = true;
  return again;
}

/** The numbers of what was beaten with her, out of `beaten` in all. */
export function playedOf({ joined, left, before }: Pick<Stays, 'joined' | 'left' | 'before'>, beaten: number): number[] {
  return [...before, { from: joined, to: left ?? beaten }].flatMap(({ from, to }) => Array.from({ length: Math.max(0, Math.min(to, beaten) - from) }, (_, at) => from + at + 1));
}

/** With the team from the start, and missed nothing until she left. */
export const isWhole = ({ joined, before, entered }: Pick<Stays, 'joined' | 'before' | 'entered'>): boolean => entered && joined === 0 && before.length === 0;
