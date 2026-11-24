import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { isRecord } from '../src/features/strategy/answerValue';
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
    !('id' in body) ||
    typeof body.id !== 'string' ||
    !('slug' in body) ||
    typeof body.slug !== 'string'
  )
    throw new Error('Missing brand slug');
  return { id: body.id, slug: body.slug };
}
async function deferEverything(request: APIRequestContext, brandId: string) {
  const response = await request.get(`${api}/strategy/questions`);
  expect(response.status()).toBe(200);
  const body: unknown = await response.json();
  if (!isRecord(body) || !Array.isArray(body.sections)) throw new Error('Missing catalog');
  const sections = body.sections.filter(isRecord).map((section) => {
    if (typeof section.id !== 'string' || !Array.isArray(section.questions))
      throw new Error('Invalid section');
    return {
      id: section.id,
      questions: section.questions.filter(isRecord).map((question) => {
        if (typeof question.id !== 'string') throw new Error('Invalid question');
        return question.id;
      }),
    };
  });
  for (const section of sections)
    for (const id of section.questions) {
      const saved = await request.put(`${api}/brands/${brandId}/strategy/answers/${id}`, {
        data: { expected_revision: 0, decide_later: true, value: {} },
      });
      expect(saved.status()).toBe(200);
    }
  return sections;
}
test('answers brand basics and keeps the answer after a reload', async ({ page, request }) => {
  const { slug } = await createBrand(request);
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
  const { slug } = await createBrand(request);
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
  const { slug } = await createBrand(request);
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
  await page.goto(`/b/${a.slug}/brand-strategy/basics`);
  await page.getByRole('textbox', { name: /Brand name/ }).fill('Only brand A');
  await page
    .locator('[id="question-B1"]')
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.locator('[id="question-B1"]')).toContainText('Answered');
  await page.goto(`/b/${b.slug}/brand-strategy/basics`);
  await expect(page.getByRole('textbox', { name: /Brand name/ })).toHaveValue('');
  await expect(page.locator('[id="question-B1"]')).toContainText('Not started');
});
test('reviews every section, publishes v1 and keeps it fixed', async ({ page, request }) => {
  const brand = await createBrand(request);
  await deferEverything(request, brand.id);
  for (let number = 1; number <= 7; number++) {
    await page.goto(`/b/${brand.slug}/brand-strategy/s${String(number)}`);
    await page.getByRole('button', { name: 'Mark section reviewed' }).click();
    await expect(page.getByRole('button', { name: 'Reviewed with gaps' })).toBeDisabled();
  }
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
  await expect(page.locator('[id="question-B1"]')).toContainText('Left for later');
  const question = page.locator('[id="question-1.1"]');
  await expect(question).toContainText('Left for later');
  const frozenText = await question.textContent();
  const saved = await request.put(`${api}/brands/${brand.id}/strategy/answers/1.1`, {
    data: { expected_revision: 1, decide_later: true, value: {} },
  });
  expect(saved.status()).toBe(200);
  await page.getByRole('link', { name: 'Back to Brand strategy' }).click();
  await expect(page.locator('ol > li > a[href$="/s1"]')).toContainText('Ready to review');
  await expect(page.getByText('Changes since v1')).toBeVisible();
  await page.goto(`/b/${brand.slug}/brand-strategy/versions/1`);
  await expect(page.getByRole('heading', { name: 'Strategy v1' })).toBeVisible();
  await expect(question).toContainText('Left for later');
  expect(await question.textContent()).toBe(frozenText);
});
test("does not show one brand's versions in another", async ({ page, request }) => {
  const a = await createBrand(request);
  const sections = await deferEverything(request, a.id);
  const response = await request.get(`${api}/brands/${a.id}/strategy/answers`);
  expect(response.status()).toBe(200);
  const body: unknown = await response.json();
  if (!isRecord(body) || !Array.isArray(body.answers)) throw new Error('Missing answers');
  const revisions = new Map(
    body.answers.filter(isRecord).map((answer) => {
      if (typeof answer.question_id !== 'string' || typeof answer.revision !== 'number')
        throw new Error('Invalid answer');
      return [answer.question_id, answer.revision] as const;
    }),
  );
  for (const section of sections.filter((section) => section.id !== 'basics')) {
    const reviewed = await request.post(
      `${api}/brands/${a.id}/strategy/sections/${section.id}/review`,
      {
        data: {
          answer_revisions: Object.fromEntries(
            section.questions.map((id) => [id, revisions.get(id) ?? 0]),
          ),
        },
      },
    );
    expect(reviewed.status()).toBe(200);
  }
  const published = await request.post(`${api}/brands/${a.id}/strategy/versions`, {
    data: { expected_version: 0 },
  });
  expect(published.status()).toBe(201);
  const b = await createBrand(request);
  await page.goto(`/b/${b.slug}/brand-strategy`);
  await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
  await expect(
    page.getByText('No published versions yet. Your first publish creates v1.'),
  ).toBeVisible();
  await page.goto(`/b/${b.slug}/brand-strategy/versions/1`);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
