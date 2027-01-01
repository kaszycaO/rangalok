import { create } from '../ui/dom';
import { button } from '../ui/menu/kit';
import type { Screens, ScreenButton } from '../ui/screens';
import { ApiError, type Profile, type Send } from './api';

interface Field {
  name: string;
  label: string;
  type: 'text' | 'password';
  autocomplete: AutoFill;
  minLength?: number;
}

interface FormSpec {
  id: string;
  title: string;
  text?: string[];
  fields: Field[];
  submit: string;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  onBack?: () => void;
  buttons: ScreenButton[];
}

const NICK: Field = { name: 'nick', label: 'Nick', type: 'text', autocomplete: 'username' };

function showForm(screens: Screens, { id, title, text = [], fields, submit, onSubmit, onBack, buttons }: FormSpec): void {
  const status = create('p', { className: 'status' });
  status.setAttribute('role', 'alert');
  const inputs = fields.map(({ name, label, type, autocomplete, minLength }) => {
    const input = create('input', { name, type, autocomplete, required: true, maxLength: 100, ...(minLength ? { minLength } : {}) });
    input.setAttribute('autocapitalize', 'off');
    input.spellcheck = false;
    return { name, input, row: create('label', {}, create('span', {}, label), input) };
  });
  const submitting = button(submit, { kind: 'main' });
  submitting.type = 'submit';
  const form = create(
    'form',
    { className: 'account-form' },
    ...inputs.map(({ row }) => row),
    status,
    create('div', { className: 'ui-actions' }, ...buttons.map(({ label, onSelect }) => button(label, onSelect ? { onClick: onSelect } : {})), submitting),
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (submitting.disabled) return;
    submitting.disabled = true;
    status.textContent = '';
    onSubmit(Object.fromEntries(inputs.map(({ name, input }) => [name, input.value]))).catch((error: unknown) => {
      status.textContent = error instanceof ApiError ? error.message : 'Coś poszło nie tak. Spróbuj ponownie.';
      submitting.disabled = false;
    });
  });
  screens.show({ id, title, text, body: form, modern: true, backdrop: 'menu', ...(onBack ? { onBack } : {}), buttons: [] });
}

/** How long the server may take to answer when the game could start without it, in ms. */
const PATIENCE = 6000;

/**
 * Resolves once somebody is signed in. `local` is the account this browser last played with: without a connection the
 * game starts as hers, and `offline` says so.
 */
export async function signIn(screens: Screens, send: Send, local: Profile | null): Promise<{ profile: Profile; offline: boolean }> {
  for (;;) {
    try {
      const asked = send<Profile>('GET', 'me');
      const late = new Promise<never>((_, reject) => void (local && setTimeout(() => reject(new ApiError('offline')), PATIENCE)));
      return { profile: await Promise.race([asked, late]), offline: false };
    } catch (error) {
      if (error instanceof ApiError && error.code === 'signed-out') break;
      if (local) return { profile: local, offline: true };
      await new Promise<void>((resolve) => {
        screens.show({
          id: 'offline',
          title: 'Brak połączenia',
          text: ['Nie udało się połączyć z serwerem gry.'],
          modern: true,
          backdrop: 'menu',
          buttons: [{ label: 'Spróbuj ponownie', onSelect: resolve }],
        });
      });
    }
  }
  return new Promise((done) => {
    const resolve = (profile: Profile): void => done({ profile, offline: false });
    const login = (): void =>
      showForm(screens, {
        id: 'login',
        title: 'Rangalok',
        fields: [NICK, { name: 'password', label: 'Hasło', type: 'password', autocomplete: 'current-password' }],
        submit: 'Zaloguj',
        onSubmit: async (values) => resolve(await send<Profile>('POST', 'login', values)),
        buttons: [{ label: 'Mam zaproszenie', onSelect: register }],
      });
    const register = (): void =>
      showForm(screens, {
        id: 'register',
        title: 'Nowe konto',
        fields: [
          { name: 'code', label: 'Kod zaproszenia', type: 'text', autocomplete: 'off' },
          NICK,
          { name: 'password', label: 'Hasło', type: 'password', autocomplete: 'new-password', minLength: 8 },
        ],
        submit: 'Załóż konto',
        onSubmit: async (values) => resolve(await send<Profile>('POST', 'register', values)),
        onBack: login,
        buttons: [{ label: 'Mam już konto', onSelect: login }],
      });
    login();
  });
}

/** Asks which of two different games to keep. */
export const chooseState = (screens: Screens): Promise<'server' | 'local'> =>
  new Promise((resolve) => {
    screens.show({
      id: 'conflict',
      title: 'Dwie gry',
      text: ['Zapis na koncie różni się od zapisu na tym urządzeniu.', 'Niewybrany zapis przepadnie.'],
      modern: true,
      backdrop: 'menu',
      buttons: [
        { label: 'Zapis z konta', onSelect: () => resolve('server') },
        { label: 'Zapis z tego urządzenia', onSelect: () => resolve('local') },
      ],
    });
  });

export interface AccountParts {
  screens: Screens;
  send: Send;
  profile: Profile;
  /** Sends what is waiting; false when it is impossible. */
  flush: () => Promise<boolean>;
}

/** Sends what is waiting and signs out; the page starts anew. Resolves with what went wrong otherwise. */
export async function logout({ send, flush }: AccountParts, onDone: () => void): Promise<string> {
  const sent = await flush();
  try {
    await send('POST', 'logout', {});
    onDone();
    location.reload();
    return '';
  } catch (error) {
    return sent && error instanceof ApiError ? error.message : 'Nie udało się zapisać gry na koncie. Sprawdź połączenie.';
  }
}

export function showPassword({ screens, send }: AccountParts, back: (message?: string) => void): void {
  showForm(screens, {
    id: 'password',
    title: 'Zmień hasło',
    fields: [
      { name: 'current', label: 'Obecne hasło', type: 'password', autocomplete: 'current-password' },
      { name: 'next', label: 'Nowe hasło (co najmniej 8 znaków)', type: 'password', autocomplete: 'new-password', minLength: 8 },
    ],
    submit: 'Zmień',
    onSubmit: async (values) => {
      await send('POST', 'password', values);
      back('Hasło zmienione.');
    },
    onBack: () => back(),
    buttons: [{ label: 'Wróć', onSelect: () => back() }],
  });
}
