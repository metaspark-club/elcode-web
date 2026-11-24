import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockBrands, mockStrategy } from './mock-api';

test.beforeEach(async ({ page }) => {
  await mockBrands(page);
  await mockStrategy(page);
});

async function reviewEverySection(page: Page) {
  for (let number = 1; number <= 7; number++) {
    await page.goto(`/b/el-os/brand-strategy/s${String(number)}`);
    await page.getByRole('button', { name: 'Mark section reviewed' }).click();
    await expect(page.getByRole('button', { name: 'Reviewed with gaps' })).toBeDisabled();
  }
}
async function reachByKeyboard(page: Page, target: Locator) {
  for (let i = 0; i < 100; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
  expect(await target.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
  expect(await target.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe(
    'none',
  );
}
test('reviews a section, publishes v1 and opens it', async ({ page }) => {
  await mockStrategy(page, { answers: 'deferred' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await reviewEverySection(page);
  await page.getByRole('link', { name: 'Done editing' }).click();
  await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
  await page.getByRole('button', { name: 'Publish v1', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Publish v1?' })
    .getByRole('button', { name: 'Publish v1', exact: true })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Published v1.' })).toBeVisible();
  await page.getByRole('link', { name: 'v1', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Strategy v1' })).toBeVisible();
});
test('the review card and version page fit at 375 px', async ({ page }) => {
  await mockStrategy(page, { answers: 'deferred' });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/b/el-os/brand-strategy/s1');
  await page.getByRole('button', { name: 'Mark section reviewed' }).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await reviewEverySection(page);
  await page.getByRole('link', { name: 'Done editing' }).click();
  await page.getByRole('heading', { name: 'Brand strategy', exact: true }).focus();
  const summary = page.locator('summary').filter({ hasText: 'Review & publish' });
  await reachByKeyboard(page, summary);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Published versions' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await reachByKeyboard(page, page.getByRole('button', { name: 'Publish v1', exact: true }));
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Publish v1?' });
  await expect(dialog).toBeVisible();
  await reachByKeyboard(page, dialog.getByRole('button', { name: 'Cancel' }));
  await reachByKeyboard(page, dialog.getByRole('button', { name: 'Publish v1', exact: true }));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Published v1.' })).toBeVisible();
  await page.getByRole('link', { name: 'v1', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Strategy v1' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
