import { expect, test, type Page } from '@playwright/test';
import { fakeLibraryApi, libraryCaption, libraryDraft } from '../src/test/libraryFixtures';
import { thumbnailPng } from './fixtures';
import { mockBrands } from './mock-api';

async function mockLibrary(page: Page) {
  const api = fakeLibraryApi();
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'content-type',
  };
  await mockBrands(page);
  await page.route('http://storage.test/**', (route) =>
    new URL(route.request().url()).searchParams.get('signature') === 'initial'
      ? route.fulfill({ status: 403 })
      : route.fulfill({ body: thumbnailPng, contentType: 'image/png' }),
  );
  await page.route(
    /^http:\/\/localhost:3000\/brands\/[^/]+\/(library|posts|strategy\/versions)/,
    async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers });
        return;
      }
      const response = await api.fetch(
        new Request(request.url(), {
          method: request.method(),
          headers: request.headers(),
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
  return api;
}

async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
}

test('searches, recovers an expired preview, and opens a new draft using the mobile layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const api = await mockLibrary(page);
  await page.goto('/b/el-os/approved-library');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Approved. Ready to go.' }),
  ).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search approved posts' });
  await search.fill('coach');
  const preview = page.getByRole('button', { name: 'Preview Coach tips' });
  await expect(preview).toBeVisible();
  await expect(page.getByText('2 approved posts')).toBeVisible();
  await expect(search).toBeFocused();
  expect(api.requests.some(({ url }) => url.searchParams.get('q') === 'coach')).toBe(true);
  await expect(preview.locator('img')).toHaveAttribute('src', /signature=fresh-/);
  await expectNoHorizontalScroll(page);

  await preview.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Coach tips' });
  await expect(dialog.getByRole('img', { name: 'Coach tips approved artwork' })).toBeVisible();
  await expect(dialog.getByText(libraryCaption.replace('\n', ' '))).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Approval history' })).toBeVisible();
  expect(
    await dialog.getByRole('region').evaluate((region) => region.scrollWidth <= region.clientWidth),
  ).toBe(true);
  await expectNoHorizontalScroll(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(preview).toBeFocused();

  const create = page.waitForResponse(
    (response) => response.url().endsWith('/new-draft') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'New draft' }).click();
  expect((await create).status()).toBe(201);
  await expect(page).toHaveURL(`/b/el-os/content-studio/posts/${libraryDraft.id}`);
  await expect(page.getByRole('heading', { level: 1, name: libraryDraft.name })).toBeVisible();
});

test('uses three, two, and one grid columns at the library breakpoints', async ({ page }) => {
  await mockLibrary(page);
  await page.goto('/b/el-os/approved-library');
  const grid = page.getByRole('list', { name: 'Approved posts' });
  for (const [width, columns] of [
    [1440, 3],
    [1000, 2],
    [700, 1],
    [375, 1],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await expect(grid).toHaveCSS(
      'grid-template-columns',
      new RegExp(`^\\S+( \\S+){${String(columns - 1)}}$`),
    );
    await expectNoHorizontalScroll(page);
  }
});
