import { create } from '../ui/dom';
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
  const button = create('button', { type: 'submit' }, submit);
  const form = create('form', { className: 'account' }, ...inputs.map(({ row }) => row), status, button);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = '';
    onSubmit(Object.fromEntries(inputs.map(({ name, input }) => [name, input.value]))).catch((error: unknown) => {
      status.textContent = error instanceof ApiError ? error.message : 'Coś poszło nie tak. Spróbuj ponownie.';
      button.disabled = false;
    });
  });
  screens.show({ id, title, text, body: form, backdrop: 'menu', ...(onBack ? { onBack } : {}), buttons });
}

/** Resolves once somebody is signed in. */
export async function signIn(screens: Screens, send: Send): Promise<Profile> {
  for (;;) {
    try {
      return await send<Profile>('GET', 'me');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'signed-out') break;
      await new Promise<void>((resolve) => {
        screens.show({
          id: 'offline',
          title: 'Brak połączenia',
          text: ['Nie udało się połączyć z serwerem gry.'],
          backdrop: 'menu',
          buttons: [{ label: 'Spróbuj ponownie', onSelect: resolve }],
        });
      });
    }
  }
  return new Promise((resolve) => {
    const login = (): void =>
      showForm(screens, {
        id: 'login',
        title: 'Rangalok',
        fields: [NICK, { name: 'password', label: 'Hasło', type: 'password', autocomplete: 'current-password' }],
        submit: 'Zaloguj',
        onSubmit: async (values) => resolve(await send('POST', 'login', values)),
        buttons: [{ label: 'Mam zaproszenie', onSelect: register }],
      });
    const register = (): void =>
      showForm(screens, {
        id: 'register',
        title: 'Nowe konto',
        fields: [
          { name: 'code', label: 'Kod', type: 'text', autocomplete: 'off' },
          NICK,
          { name: 'password', label: 'Hasło', type: 'password', autocomplete: 'new-password', minLength: 8 },
        ],
        submit: 'Załóż konto',
        onSubmit: async (values) => resolve(await send('POST', 'register', values)),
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

export function showAccount(parts: AccountParts, back: () => void, message?: string): void {
  const { screens, send, profile, flush } = parts;
  const again = (text?: string): void => showAccount(parts, back, text);
  const leave = (): void => {
    void (async () => {
      const sent = await flush();
      try {
        await send('POST', 'logout', {});
        location.reload();
      } catch (error) {
        again(sent && error instanceof ApiError ? error.message : 'Nie udało się zapisać gry na koncie. Sprawdź połączenie.');
      }
    })();
  };
  screens.show({
    id: 'account',
    title: profile.nick,
    text: [message ?? 'Gra zapisuje się na tym koncie.'],
    backdrop: 'menu',
    onBack: back,
    buttons: [
      { label: 'Zmień hasło', onSelect: () => showPassword(parts, again) },
      ...(profile.admin ? [{ label: 'Panel admina', onSelect: () => location.assign('admin/') }] : []),
      { label: 'Wyloguj', onSelect: leave },
      { label: 'Wróć', onSelect: back },
    ],
  });
}

function showPassword({ screens, send }: AccountParts, back: (message?: string) => void): void {
  showForm(screens, {
    id: 'password',
    title: 'Zmień hasło',
    fields: [
      { name: 'current', label: 'Obecne', type: 'password', autocomplete: 'current-password' },
      { name: 'next', label: 'Nowe', type: 'password', autocomplete: 'new-password', minLength: 8 },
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
