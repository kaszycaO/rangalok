import { test as base, type Page } from '@playwright/test';

export * from '@playwright/test';

/** Everyone is signed in; the real server is tested in account.spec.ts. */
export const test = base.extend({
  context: async ({ context }, use) => {
    let revision = 0;
    let state: unknown = {};
    let lastWrite: string | null = null;
    await context.route('**/api/me', (route) => route.fulfill({ json: { id: 1, nick: 'Tester', admin: false, revision, lastWrite, state } }));
    await context.route('**/api/state', (route) => {
      ({ state, write: lastWrite } = route.request().postDataJSON());
      return route.fulfill({ json: { revision: ++revision } });
    });
    await use(context);
  },
});

/** Taps a tile in the menu's dock, opening the dock first: on phones it starts closed. */
export async function fromMenu(page: Page, name: string): Promise<void> {
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.tap();
  await page.locator('#dock').getByRole('button', { name, exact: true }).tap();
}

/** From the menu: Nowa gra, the mode, then the button that starts it. */
export async function startNewGame(page: Page, mode = 'Łatwy'): Promise<void> {
  await fromMenu(page, 'Nowa gra');
  const screen = page.locator('#screen');
  await screen.getByRole('radio', { name: mode }).tap();
  await screen.getByRole('button', { name: `Zacznij · ${mode}` }).tap();
}
