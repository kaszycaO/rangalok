import { expect, fromMenu, test, type Page } from './fixtures';

const levelId = (page: Page) => expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene?.level?.id).catch(() => null), { timeout: 10_000 });

test('the prologue of the second chapter is a card of its own, played again from its first part', async ({ page }) => {
  // The first chapter and the prologue of the second are behind her.
  const completed = ['pilot', 'bazar', 'ghaty', 'rangmahal', 'ogrody', 'sala-tronowa', 'sala-holi', 'plac-nowy', 'sala-holi-powrot'];
  const save = { version: 1, mode: 'easy', levelId: 'galeria', checkpointId: null, lives: 3, brushes: 0, hasGarlic: false, collected: {}, completed, scenes: [], dash: true };
  await page.addInitScript((text) => { if (!localStorage.getItem('garlic-girl:save')) localStorage.setItem('garlic-girl:save', text); }, JSON.stringify(save));
  await page.goto('/');
  await expect(page.locator('#screen').getByRole('button', { name: 'Kontynuuj' })).toBeVisible();
  await fromMenu(page, 'Rozdziały');
  await page.getByRole('region', { name: 'Rozdział II' }).getByRole('button', { name: 'Wybierz poziom' }).tap();
  const nodes = page.locator('#screen').getByRole('tab');
  await expect(nodes.first()).toHaveAccessibleName('PILOT: Plac Nowy');
  await expect(nodes.nth(1)).toHaveAccessibleName(/^POZIOM 1:/);
  await nodes.first().tap();
  const card = page.getByRole('region', { name: 'PILOT: Plac Nowy' });
  await expect(card).toContainText('UKOŃCZONY');
  await card.getByRole('button', { name: 'Zagraj ponownie' }).tap();
  await levelId(page).toBe('sala-holi');
});
