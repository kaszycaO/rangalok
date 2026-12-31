export type State = Record<string, unknown>;

export interface Profile {
  id: number;
  nick: string;
  /** `Nick#1234`, for friends (§13 of Fale). */
  tag: string;
  admin: boolean;
  /** Only Multiplayer; an admin decides (POST admin/accounts/:id/story). */
  storyLocked: boolean;
  revision: number;
  /** The write that made this revision; null when the admin did. */
  lastWrite: string | null;
  state: State;
}

const MESSAGES: Record<string, string> = {
  'bad-nick': 'Nick: 3–20 liter, cyfr, kresek.',
  'bad-password': 'Hasło musi mieć co najmniej 8 znaków.',
  'bad-invite': 'Ten kod nie działa albo jest już użyty.',
  'nick-taken': 'Ten nick jest zajęty.',
  'bad-login': 'Zły nick lub hasło.',
  blocked: 'To konto jest zablokowane.',
  'too-many': 'Za dużo prób. Poczekaj kwadrans.',
  'signed-out': 'Zaloguj się ponownie.',
  'no-bread': 'Masz za mało Kromek chleba.',
  owned: 'Ten skin już masz.',
  'all-owned': 'Masz już wszystkie skiny i emotki.',
  'draw-only': 'Ten skin można tylko wylosować.',
  offline: 'Brak połączenia z serwerem.',
};

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(MESSAGES[code] ?? 'Coś poszło nie tak. Spróbuj ponownie.');
    this.code = code;
  }
}

export type Send = <T>(method: string, path: string, body?: unknown) => Promise<T>;

/** `base` is the address of the API relative to the page. */
export const createApi = (base: string): Send => async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      // A save sent while the page closes still arrives.
      keepalive: method === 'PUT' && JSON.stringify(body).length < 20_000,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    data = await response.json();
  } catch {
    throw new ApiError('offline');
  }
  if (!response.ok) throw new ApiError(String((data as { error?: unknown }).error ?? 'server'));
  return data as T;
};
