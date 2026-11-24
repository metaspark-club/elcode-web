import { expect, test } from '@playwright/test';
import {
  listStrategyAnswers,
  publishStrategyVersion,
  reviewStrategySection,
  saveStrategyAnswer,
} from '../src/api/strategy';
import { apiClient, createTestBrand, deferEverything } from './strategy-helpers';
const client = apiClient();
test('answers brand basics and keeps the answer after a reload', async ({ page }) => {
  const { slug } = await createTestBrand(client, 'Strategy');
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
test('defers a question and keeps its text', async ({ page }) => {
  const { slug } = await createTestBrand(client, 'Strategy');
  await page.goto(`/b/${slug}/brand-strategy/basics`);
  await page.getByRole('textbox', { name: /Brand name/ }).fill('Draft brand');
  const block = page.locator('[id="question-B1"]');
  await block.getByRole('button', { name: 'Decide later' }).click();
  await expect(block).toContainText('Left for later');
  await page.reload();
  await expect(page.getByRole('textbox', { name: /Brand name/ })).toHaveValue('Draft brand');
  await expect(block).toContainText('Left for later');
});
test('shows the conflict alert for a stale save', async ({ page, context }) => {
  const { slug } = await createTestBrand(client, 'Strategy');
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
test('does not show one brand’s answers in another', async ({ page }) => {
  const a = await createTestBrand(client, 'Strategy');
  const b = await createTestBrand(client, 'Strategy');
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
test('reviews every section, publishes v1 and keeps it fixed', async ({ page }) => {
  const brand = await createTestBrand(client, 'Strategy');
  await deferEverything(client, brand.id);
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
  await saveStrategyAnswer(client, brand.id, {
    questionId: '1.1',
    expected_revision: 1,
    decide_later: true,
    value: {},
  });
  await page.getByRole('link', { name: 'Back to Brand strategy' }).click();
  await expect(page.locator('ol > li > a[href$="/s1"]')).toContainText('Ready to review');
  await expect(page.getByText('Changes since v1')).toBeVisible();
  await page.goto(`/b/${brand.slug}/brand-strategy/versions/1`);
  await expect(page.getByRole('heading', { name: 'Strategy v1' })).toBeVisible();
  await expect(question).toContainText('Left for later');
  expect(await question.textContent()).toBe(frozenText);
});
test("does not show one brand's versions in another", async ({ page }) => {
  const a = await createTestBrand(client, 'Strategy');
  const sections = await deferEverything(client, a.id);
  const answers = await listStrategyAnswers(client, a.id);
  const revisions = new Map(answers.map((answer) => [answer.question_id, answer.revision]));
  for (const section of sections.filter((section) => section.id !== 'basics')) {
    await reviewStrategySection(client, a.id, {
      sectionId: section.id,
      answer_revisions: Object.fromEntries(
        section.questions.map((question) => [question.id, revisions.get(question.id) ?? 0]),
      ),
    });
  }
  await publishStrategyVersion(client, a.id, 0);
  const b = await createTestBrand(client, 'Strategy');
  await page.goto(`/b/${b.slug}/brand-strategy`);
  await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
  await expect(
    page.getByText('No published versions yet. Your first publish creates v1.'),
  ).toBeVisible();
  await page.goto(`/b/${b.slug}/brand-strategy/versions/1`);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
