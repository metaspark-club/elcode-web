import { expect, test } from '@playwright/test';
import { mockBrands, mockStrategy } from './mock-api';

test.beforeEach(async ({ page }) => {
  await mockBrands(page);
  await mockStrategy(page);
});
test('opens a section from the strategy home and saves an answer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/b/el-os/brand-strategy');
  await page.getByRole('link', { name: 'Edit brand basics' }).click();
  await page.getByRole('textbox', { name: /Brand name/ }).fill('EL-OS Sport');
  await page
    .locator('[id="question-B1"]')
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.locator('[id="question-B1"]')).toContainText('Answered');
  await expect(page.locator('[id="question-B1"]').getByRole('status')).toHaveText('Saved');
});
test('the strategy home and editor fit at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/b/el-os/brand-strategy');
  await expect(page.getByRole('heading', { name: 'Your seven sections' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Edit brand basics' }).click();
  const name = page.getByRole('textbox', { name: /Brand name/ });
  await name.fill('EL-OS Sport');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const save = page
    .locator('[id="question-B1"]')
    .getByRole('button', { name: 'Save', exact: true });
  await name.focus();
  for (let i = 0; i < 60; i++) {
    if (await save.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(save).toBeFocused();
});
