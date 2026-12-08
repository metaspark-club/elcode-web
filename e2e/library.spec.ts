import { expect, test, type Page } from '@playwright/test';
import { thumbnailPng } from './fixtures';
import { mockBrands } from './mock-api';
import { testPost, testVersion } from '../src/test/contentFixtures';
import { fakeContentApi } from '../src/test/fakeContentApi';
import { fakeLibraryApi, libraryItem, type FakeLibraryApi } from '../src/test/fakeLibraryApi';

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT',
  'access-control-allow-headers': 'content-type, x-request-id',
};

/** Serves the library, posts and strategy versions from the in-memory APIs, and the PNGs. */
async function mockLibrary(page: Page, items = [libraryItem(1), libraryItem(2), libraryItem(3)]) {
  const api = fakeLibraryApi(fakeContentApi([testVersion(1)], [testPost()]), items);
  await mockBrands(page);
  await page.route(
    /^http:\/\/localhost:3000\/brands\/[^/]+\/(library|posts|strategy\/versions|facts)/,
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
  await page.route('https://storage.test/preview-*.png', (route) =>
    route.fulfill({ body: thumbnailPng, contentType: 'image/png' }),
  );
  await page.route('https://storage.test/download.png', (route) =>
    route.fulfill({
      body: thumbnailPng,
      contentType: 'image/png',
      headers: { 'content-disposition': 'attachment; filename="post.png"' },
    }),
  );
  return api;
}

function cards(page: Page) {
  return page.getByRole('list', { name: 'Approved posts' }).locator(':scope > li');
}

async function expectNoHorizontalScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
}

test('browses, searches, filters, previews and downloads approved posts', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const api: FakeLibraryApi = await mockLibrary(page);
  await page.goto('/b/el-os/approved-library');
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByText('3 approved posts')).toBeVisible();
  const poster = page.getByRole('img', { name: 'Approved poster for Post 1' });
  await expect(poster).toBeVisible();
  expect(await poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

  await page.getByLabel('Search approved posts').fill('summer');
  await expect(cards(page)).toHaveCount(1);
  await expect(page).toHaveURL(/\?q=summer$/u);
  await page.getByLabel('Search approved posts').fill('');
  await expect(cards(page)).toHaveCount(3);
  await page.getByLabel('Tag', { exact: true }).selectOption('training');
  await expect(cards(page)).toHaveCount(2);
  await expect(page).toHaveURL(/\?tag=training$/u);

  await page.getByRole('button', { name: 'View details for Post 1' }).click();
  const dialog = page.getByRole('dialog', { name: 'Post 1' });
  await expect(dialog.getByText('Try a morning session.')).toBeVisible();
  await expect(dialog.getByRole('list', { name: 'Approval history' }).locator('li')).toHaveCount(2);
  const downloadEvent = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download PNG' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('post.png');
  expect(api.downloads).toEqual([libraryItem(1).post_id]);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('starts a new draft from an approved post at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const api = await mockLibrary(page);
  await page.goto('/b/el-os/approved-library');
  await expect(cards(page)).toHaveCount(3);
  await expectNoHorizontalScroll(page);

  await page.getByRole('button', { name: 'New draft from Post 2' }).click();
  const dialog = page.getByRole('dialog', { name: 'New draft from Post 2' });
  await expect(dialog.getByLabel('Draft name')).toHaveValue('Post 2');
  await expect(dialog.getByLabel('Draft name')).toBeFocused();
  await dialog.getByLabel('Draft name').fill('Post 2, autumn');
  await expectNoHorizontalScroll(page);
  await dialog.getByRole('button', { name: 'Create draft' }).click();
  await expect(page).toHaveURL(/\/b\/el-os\/content-studio\/posts\/copy-post$/u);
  await expect(page.getByRole('heading', { level: 1, name: 'Post 2, autumn' })).toBeVisible();
  expect(api.drafts).toEqual([{ postId: libraryItem(2).post_id, name: 'Post 2, autumn' }]);
});

test('shows the empty library', async ({ page }) => {
  await mockLibrary(page, []);
  await page.goto('/b/el-os/approved-library');
  await expect(page.getByRole('heading', { name: 'No approved posts yet' })).toBeVisible();
  await page.getByRole('link', { name: 'Open Content studio' }).click();
  await expect(page).toHaveURL(/\/b\/el-os\/content-studio$/u);
});
