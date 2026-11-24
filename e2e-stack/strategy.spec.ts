import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
const api = (process.env.VITE_API_BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
async function createBrand(request: APIRequestContext) {
  const response = await request.post(`${api}/brands`, {
    data: { name: `Strategy ${randomUUID()}` },
  });
  expect(response.status()).toBe(201);
  const body: unknown = await response.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    !('slug' in body) ||
    typeof body.slug !== 'string'
  )
    throw new Error('Missing brand slug');
  return body.slug;
}
test('answers brand basics and keeps the answer after a reload', async ({ page, request }) => {
  const slug = await createBrand(request);
  await page.goto(`/b/${slug}/brand-strategy/basics`);
  await page.getByRole('textbox', { name: /Brand name/ }).fill('Saved brand');
  await page
    .getByLabel('What you do and for whom', { exact: false })
    .fill('We help small teams write clearly.');
  const block = page.locator('[id="question-B1"]');
  await block.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(block).toContainText('Answered');
  await page.reload();
  await expect(page.getByRole('textbox', { name: /Brand name/ })).toHaveValue('Saved brand');
  await expect(block).toContainText('Answered');
});
test('defers a question and keeps its text', async ({ page, request }) => {
  const slug = await createBrand(request);
  await page.goto(`/b/${slug}/brand-strategy/basics`);
  await page.getByRole('textbox', { name: /Brand name/ }).fill('Draft brand');
  const block = page.locator('[id="question-B1"]');
  await block.getByRole('button', { name: 'Decide later' }).click();
  await expect(block).toContainText('Left for later');
  await page.reload();
  await expect(page.getByRole('textbox', { name: /Brand name/ })).toHaveValue('Draft brand');
  await expect(block).toContainText('Left for later');
});
test('shows the conflict alert for a stale save', async ({ page, context, request }) => {
  const slug = await createBrand(request);
  const other = await context.newPage();
  await Promise.all([
    page.goto(`/b/${slug}/brand-strategy/basics`),
    other.goto(`/b/${slug}/brand-strategy/basics`),
  ]);
  await other.getByRole('textbox', { name: /Brand name/ }).fill('Second page');
  await page.getByRole('textbox', { name: /Brand name/ }).fill('First page');
  await page
    .locator('[id="question-B1"]')
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.locator('[id="question-B1"]')).toContainText('Answered');
  const block = other.locator('[id="question-B1"]');
  await block.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(block.getByRole('alert')).toContainText('Your text is still here.');
  await block.getByRole('button', { name: 'Keep my version' }).click();
  await expect(block.getByRole('status')).toHaveText('Saved');
  await other.reload();
  await expect(other.getByRole('textbox', { name: /Brand name/ })).toHaveValue('Second page');
  await other.close();
});
test('does not show one brand’s answers in another', async ({ page, request }) => {
  const a = await createBrand(request);
  const b = await createBrand(request);
  await page.goto(`/b/${a}/brand-strategy/basics`);
  await page.getByRole('textbox', { name: /Brand name/ }).fill('Only brand A');
  await page
    .locator('[id="question-B1"]')
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.locator('[id="question-B1"]')).toContainText('Answered');
  await page.goto(`/b/${b}/brand-strategy/basics`);
  await expect(page.getByRole('textbox', { name: /Brand name/ })).toHaveValue('');
  await expect(page.locator('[id="question-B1"]')).toContainText('Not started');
});
