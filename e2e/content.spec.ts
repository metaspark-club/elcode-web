import { expect, test, type Page } from '@playwright/test';
import { mockBrands } from './mock-api';
import { pillarRow, testPost, testVersion } from '../src/test/contentFixtures';
import { fakeContentApi, type FakeContentApi } from '../src/test/fakeContentApi';

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT',
  'access-control-allow-headers': 'content-type, x-request-id',
};

/** Serves the brand's posts and strategy versions from the in-memory content API. */
async function mockContent(page: Page, api: FakeContentApi) {
  await mockBrands(page);
  await page.route(
    /^http:\/\/localhost:3000\/brands\/[^/]+\/(posts|strategy\/versions)/,
    async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers });
        return;
      }
      const response = await api.fetch(
        new Request(request.url(), {
          method: request.method(),
          headers: { 'content-type': 'application/json' },
          body: request.postData() ?? undefined,
        }),
      );
      await route.fulfill({
        status: response.status,
        body: await response.text(),
        contentType: 'application/json',
        headers,
      });
    },
  );
}

async function expectNoHorizontalScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
}

test('creates a post, fills in its brief and saves it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockContent(page, fakeContentApi([testVersion(1), testVersion(2)]));
  await page.goto('/b/el-os/content-studio');
  await page.getByRole('button', { name: 'New post' }).click();
  const dialog = page.getByRole('dialog', { name: 'New post' });
  await expect(dialog.getByLabel('Post name')).toBeFocused();
  await dialog.getByLabel('Post name').fill('Spring trial week');
  await expect(dialog.getByLabel('Strategy version')).toHaveValue('2');
  await dialog.getByRole('button', { name: 'Create post' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Spring trial week' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Content brief' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.getByLabel('Objective').selectOption({ label: 'Get trial bookings' });
  await page.getByLabel('Audience group').selectOption({ label: 'Young professionals' });
  await page.getByLabel('Pillar').selectOption({ label: 'Training tips' });
  await page.getByLabel('Campaign (optional)').selectOption({ label: 'New year, new routine' });
  await page.getByLabel('Call to action (optional)').selectOption({ label: 'Book a free trial' });
  await page.getByLabel('Customer action').selectOption('book');
  await page.getByRole('button', { name: 'Add price' }).click();
  await page.getByLabel('Item').fill('Trial class');
  await page.getByLabel('Amount').fill('12.50');
  await page.getByRole('button', { name: 'Save brief' }).click();
  await expect(page.getByText('Saved as revision 2.')).toBeVisible();
  await expect(page.getByText('Brief complete')).toBeVisible();
  await page.screenshot({
    path: 'test-results/screenshots/content-brief-desktop.png',
    fullPage: true,
    animations: 'disabled',
  });

  await page.reload();
  await expect(page.getByLabel('Pillar')).toHaveValue('pil-1');
  await expect(page.getByLabel('Amount')).toHaveValue('12.50');
  await expect(page.getByText('Brief complete')).toBeVisible();
  await page.getByRole('link', { name: 'All posts' }).click();
  await expect(page.getByRole('list', { name: 'Posts' })).toContainText('Spring trial week');
  await expect(page.getByRole('list', { name: 'Posts' })).toContainText('Brief complete');
});

test('fits at 375 px and works with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const post = testPost({ objective_id: 'obj-1', pillar_id: 'pil-1' });
  await mockContent(
    page,
    fakeContentApi(
      [testVersion(1), testVersion(2, { pillars: [{ ...pillarRow, id: 'pil-2' }] })],
      [post],
    ),
  );
  await page.goto('/b/el-os/content-studio');
  await expect(page.getByRole('list', { name: 'Posts' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: 'test-results/screenshots/content-list-375.png', fullPage: true });

  await page.getByRole('link', { name: 'Spring trial' }).click();
  const version = page.getByLabel('Strategy version');
  await expect(version).toBeEnabled();
  await page.getByRole('button', { name: 'Add price' }).click();
  await expect(page.getByLabel('Item')).toBeFocused();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: 'test-results/screenshots/content-brief-375.png', fullPage: true });

  // Keyboard: focus the version select, move to version 2, and dismiss the warning with Escape.
  await version.focus();
  const outline = await version.evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(outline).not.toBe('none');
  await version.selectOption('2');
  const dialog = page.getByRole('dialog', { name: 'Move to version 2?' });
  await expect(dialog).toContainText('Pillar: Training tips');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(version).toHaveValue('1');

  await version.selectOption('2');
  await dialog.getByRole('button', { name: 'Move and clear' }).click();
  await expect(version).toHaveValue('2');
  await expect(page.getByLabel('Pillar')).toHaveValue('');
  await expect(page.getByLabel('Objective')).toHaveValue('obj-1');

  // Leaving with unsaved changes asks first.
  await page.getByRole('link', { name: 'All posts' }).click();
  const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Stay' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Spring trial' })).toBeVisible();
});
