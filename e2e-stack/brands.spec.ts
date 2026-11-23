import { expect, test } from '@playwright/test';

const apiBaseUrl = (process.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const elOsBrandId = '019a8f00-0000-7000-8000-000000000001';

test('adds a brand, runs the system check in it, and switches back', async ({ page }) => {
  const suffix = String(Date.now());
  const name = `Brand ${suffix}`;
  await page.goto('/b/el-os');
  await page.getByRole('button', { name: 'EL-OS Switch brand' }).click();
  const dialog = page.getByRole('dialog', { name: 'Brands' });
  await dialog.getByLabel('Brand name').fill(name);
  const created = page.waitForResponse(
    (response) =>
      response.url() === `${apiBaseUrl}/brands` &&
      response.request().method() === 'POST' &&
      response.status() === 201,
  );
  await dialog.getByRole('button', { name: 'Add brand' }).click();
  const brand: unknown = await (await created).json();
  if (
    typeof brand !== 'object' ||
    brand === null ||
    !('id' in brand) ||
    typeof brand.id !== 'string'
  )
    throw new Error('Expected the created brand ID');
  const brandId = brand.id;
  await expect(page).toHaveURL(`/b/brand-${suffix}`);
  await page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Settings' })
    .click();
  const started = page.waitForRequest(
    (request) =>
      request.url() === `${apiBaseUrl}/brands/${brandId}/operations` && request.method() === 'POST',
  );
  await page.getByRole('button', { name: 'Run check' }).click();
  await started;
  await expect(page.getByRole('status')).toContainText('Succeeded');
  await page.getByRole('button', { name: `${name} Switch brand` }).click();
  await dialog.getByRole('link', { name: 'EL-OS', exact: true }).click();
  await expect(page).toHaveURL('/b/el-os/settings');
});

test('does not read an operation through another brand', async ({ request }) => {
  const created = await request.post(`${apiBaseUrl}/brands`, {
    data: { name: `Isolation ${String(Date.now())}` },
  });
  expect(created.status()).toBe(201);
  const brand: unknown = await created.json();
  if (
    typeof brand !== 'object' ||
    brand === null ||
    !('id' in brand) ||
    typeof brand.id !== 'string'
  )
    throw new Error('Expected the created brand ID');
  const operation = await request.post(`${apiBaseUrl}/brands/${elOsBrandId}/operations`, {
    data: { type: 'system.echo', input: { message: 'brand isolation' } },
  });
  expect(operation.status()).toBe(202);
  const body: unknown = await operation.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    !('operation_id' in body) ||
    typeof body.operation_id !== 'string'
  )
    throw new Error('Expected the operation ID');
  const missing = await request.get(
    `${apiBaseUrl}/brands/${brand.id}/operations/${body.operation_id}`,
  );
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
});
