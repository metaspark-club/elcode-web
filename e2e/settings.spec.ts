import { expect, test, type Page } from '@playwright/test';
import { mockBrands, mockSettings } from './mock-api';
async function expectNoHorizontalScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
}
async function open(page: Page) {
  await page.goto('/b/el-os/settings');
  await expect(page.getByLabel('Time zone')).toBeVisible();
}
test('saves the workspace defaults', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockBrands(page);
  await mockSettings(page);
  await open(page);
  await page.getByLabel('Time zone').selectOption({ label: 'Paris (Europe/Paris)' });
  await page.getByLabel('Default customer action').selectOption({ label: 'Call' });
  await page.getByRole('button', { name: 'Save defaults' }).click();
  await expect(page.getByText('Saved. These defaults apply to every brand.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Time zone')).toHaveValue('Europe/Paris');
  await expect(page.getByLabel('Default customer action')).toHaveValue('call');
  await page.screenshot({
    path: 'test-results/screenshots/settings-desktop.png',
    fullPage: true,
    animations: 'disabled',
  });
});
test('keeps the choices on a conflict', async ({ page }) => {
  await mockBrands(page);
  await mockSettings(page, undefined, {
    conflictOnce: {
      timezone: 'Asia/Riyadh',
      default_customer_action: 'call',
      revision: 2,
      updated_at: '2026-11-24T10:01:00Z',
    },
  });
  await open(page);
  await page.getByLabel('Time zone').selectOption('Africa/Cairo');
  await page.getByRole('button', { name: 'Save defaults' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Someone else changed these settings. The current values have loaded; your choices are kept. Save again to apply them.',
  );
  await expect(page.getByLabel('Time zone')).toHaveValue('Africa/Cairo');
  const sent = page.waitForRequest(
    (request) => request.url() === 'http://localhost:3000/settings' && request.method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save defaults' }).click();
  expect((await sent).postDataJSON()).toEqual({
    expected_revision: 2,
    timezone: 'Africa/Cairo',
    default_customer_action: 'message',
  });
  await expect(page.getByText('Saved. These defaults apply to every brand.')).toBeVisible();
});
test('fits at 375 px and works with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockBrands(page);
  await mockSettings(page);
  await open(page);
  await expectNoHorizontalScroll(page);
  const defaults = page.getByRole('region', { name: 'Workspace defaults' });
  const review = page.getByRole('complementary', { name: 'Human review stays central' });
  const first = await defaults.boundingBox();
  const second = await review.boundingBox();
  if (!first || !second) throw new Error('Expected settings cards');
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
  expect(second.x).toBe(first.x);
  expect(second.width).toBe(first.width);
  const gridWidth = await defaults.evaluate(
    (element) => element.parentElement?.getBoundingClientRect().width,
  );
  expect(first.width).toBe(gridWidth);
  expect(
    await defaults.evaluate((element) =>
      element.nextElementSibling?.getAttribute('aria-labelledby'),
    ),
  ).toBe(await review.getAttribute('aria-labelledby'));
  const timeZone = page.getByLabel('Time zone');
  await timeZone.focus();
  await page.keyboard.press('ArrowDown');
  await expect(timeZone).toBeFocused();
  await expect(timeZone).not.toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  const action = page.getByLabel('Default customer action');
  await expect(action).toBeFocused();
  await expect(action).not.toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  const save = page.getByRole('button', { name: 'Save defaults' });
  await expect(save).toBeFocused();
  await expect(save).not.toHaveCSS('outline-style', 'none');
  await page.screenshot({
    path: 'test-results/screenshots/settings-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
});
