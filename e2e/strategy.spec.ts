import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockBrands, mockStrategy, strategyMarkdown } from './mock-api';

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
  const exportAction = page.getByRole('button', { name: downloadName });
  await exportAction.click();
  await expect(exportAction).toBeDisabled();
  await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
  await page.getByRole('button', { name: 'Publish v1', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Publish v1?' })
    .getByRole('button', { name: 'Publish v1', exact: true })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Published v1.' })).toBeVisible();
  await expect(exportAction).toBeEnabled();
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

const downloadName = 'Download brand-strategy.md';
const screenshots = process.env.MI075_SCREENSHOT_DIR;

test('downloads the strategy Markdown by keyboard from the strategy home', async ({ page }) => {
  await mockStrategy(page, { brandName: 'EL-OS Sport' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/b/el-os/brand-strategy');
  const action = page.getByRole('button', { name: downloadName });
  await expect(action).toHaveAccessibleDescription('A readable export of your brand strategy.');
  await page.getByRole('heading', { name: 'Brand strategy', exact: true }).focus();
  await reachByKeyboard(page, action);
  const downloadEvent = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('brand-strategy.md');
  expect(await readFile(await download.path(), 'utf8')).toBe(strategyMarkdown);
  await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
  await expect(page.getByRole('link', { name: downloadName })).toBeVisible();
  if (screenshots) {
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.screenshot({
      path: join(screenshots, 'web-desktop.png'),
      fullPage: true,
      animations: 'disabled',
    });
  }
});

test('explains an empty export on mobile and enables it after an answer is saved', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/b/el-os/brand-strategy');
  const action = page.getByRole('button', { name: downloadName });
  await action.click();
  await expect(action).toBeDisabled();
  await expect(action).toHaveAccessibleDescription('Add a strategy answer before exporting.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (screenshots) {
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.screenshot({ path: join(screenshots, 'web-mobile.png'), animations: 'disabled' });
  }

  await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
  const link = page.getByRole('link', { name: downloadName });
  await expect(link).toBeDisabled();
  await expect(link).toHaveAccessibleDescription('Add a strategy answer before exporting.');
  await page.getByRole('link', { name: 'Edit brand basics' }).click();
  await page.getByRole('textbox', { name: /Brand name/ }).fill('EL-OS Sport');
  await page
    .locator('[id="question-B1"]')
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.locator('[id="question-B1"]').getByRole('status')).toHaveText('Saved');
  await page.getByRole('link', { name: 'Done editing' }).click();
  await expect(action).toBeEnabled();
  const downloadEvent = page.waitForEvent('download');
  await action.click();
  expect((await downloadEvent).suggestedFilename()).toBe('brand-strategy.md');
});

test('shows an inline export error in the review card and retries from its link', async ({
  page,
}) => {
  await mockStrategy(page, { brandName: 'EL-OS Sport', exportErrorOnce: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/b/el-os/brand-strategy');
  const summary = page.locator('summary').filter({ hasText: 'Review & publish' });
  await summary.click();
  const card = page.locator('details').filter({ has: summary });
  const link = card.getByRole('link', { name: downloadName });
  await summary.focus();
  await reachByKeyboard(page, link);
  await page.keyboard.press('Enter');
  const error = card.getByRole('alert');
  await expect(error).toHaveText('Couldn’t download the strategy. Try again.');
  await expect(link).toBeEnabled();
  await expect(link).toBeFocused();
  if (screenshots) {
    await summary.evaluate((element) => {
      element.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    await page.screenshot({
      path: join(screenshots, 'web-mobile-review-error.png'),
      animations: 'disabled',
    });
  }
  const downloadEvent = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('brand-strategy.md');
  expect(await readFile(await download.path(), 'utf8')).toBe(strategyMarkdown);
  await expect(error).toHaveCount(0);
});
