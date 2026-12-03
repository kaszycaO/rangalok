import { test as base } from '@playwright/test';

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
