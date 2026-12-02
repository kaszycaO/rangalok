import { expect, test } from '@playwright/test';

test('phones get a preview of the editor that fits the screen', async ({ page }) => {
  await page.goto('/editor/');
  await expect(page.locator('#read-only-note')).toBeVisible();
  await expect(page.locator('#palette')).toBeHidden();
  const { width } = page.viewportSize()!;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.locator('#library').selectOption('akademia');
  await expect(page.locator('#status')).toContainText('Otwarto akademia');
  const before = await page.evaluate(() => JSON.stringify((window as any).garlicEditor.editor.level));
  await page.locator('#canvas').tap();
  expect(await page.evaluate(() => JSON.stringify((window as any).garlicEditor.editor.level))).toBe(before);
});

test('leaving a level opened by address leads to the menu', async ({ page }) => {
  await page.goto('/?level=poligon');
  await page.locator('#pause').tap();
  await page.getByRole('button', { name: 'Menu' }).tap();
  await expect(page.locator('#screen[data-screen="menu"]')).toBeVisible();
});
