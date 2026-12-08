import { expect, test } from '@playwright/test';

const apiBaseUrl = (process.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');

// A real approval needs the API's PNG export; this checks the screen against the real library
// route for a new brand, which has nothing approved yet.
test('opens the approved library of a new brand', async ({ page, request }) => {
  const created = await request.post(`${apiBaseUrl}/brands`, {
    data: { name: `Library ${String(Date.now())}` },
  });
  expect(created.status()).toBe(201);
  const brand = (await created.json()) as { id: string; slug: string };
  const listed = page.waitForResponse(
    (response) =>
      response.url() === `${apiBaseUrl}/brands/${brand.id}/library` && response.status() === 200,
  );
  await page.goto(`/b/${brand.slug}/approved-library`);
  await listed;
  await expect(page.getByRole('heading', { name: 'No approved posts yet' })).toBeVisible();
  await page.getByRole('link', { name: 'Open Content studio' }).click();
  await expect(page).toHaveURL(`/b/${brand.slug}/content-studio`);
});
