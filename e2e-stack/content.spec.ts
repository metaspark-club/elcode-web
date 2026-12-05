import { expect, test } from '@playwright/test';
import {
  getStrategyQuestions,
  listStrategyAnswers,
  publishStrategyVersion,
  reviewStrategySection,
  saveStrategyAnswer,
} from '../src/api/strategy';
import { apiClient, createTestBrand, fillSections } from './strategy-helpers';

const client = apiClient();
const rowSections = ['s3', 's4', 's7'];

/** Answers sections 3, 4 and 7 with sample rows, leaves the rest for later, and publishes v1. */
async function publishWithRows(brandId: string) {
  await fillSections(client, brandId, rowSections, []);
  const { sections } = await getStrategyQuestions(client);
  for (const section of sections.filter(({ id }) => !rowSections.includes(id)))
    for (const question of section.questions)
      await saveStrategyAnswer(client, brandId, {
        questionId: question.id,
        expected_revision: 0,
        decide_later: true,
        value: {},
      });
  const answers = await listStrategyAnswers(client, brandId);
  const revisions = new Map(answers.map((answer) => [answer.question_id, answer.revision]));
  for (const section of sections.filter(({ id }) => id !== 'basics'))
    await reviewStrategySection(client, brandId, {
      sectionId: section.id,
      answer_revisions: Object.fromEntries(
        section.questions.map((question) => [question.id, revisions.get(question.id) ?? 0]),
      ),
    });
  await publishStrategyVersion(client, brandId, 0);
}

test('creates a post and saves a complete brief with a price', async ({ page }) => {
  const brand = await createTestBrand(client, 'Content');
  await page.goto(`/b/${brand.slug}/content-studio`);
  await expect(
    page.getByRole('heading', { name: 'Publish a strategy version first' }),
  ).toBeVisible();

  await publishWithRows(brand.id);
  await page.reload();
  await page.getByRole('button', { name: 'New post' }).click();
  const dialog = page.getByRole('dialog', { name: 'New post' });
  await dialog.getByLabel('Post name').fill('Stack brief');
  await dialog.getByRole('button', { name: 'Create post' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Stack brief' })).toBeVisible();
  await expect(page.getByLabel('Customer action')).toHaveValue('message');
  await expect(page.getByText('Needs objective, audience group, pillar')).toBeVisible();
  await page.getByLabel('Objective').selectOption({ index: 1 });
  await page.getByLabel('Audience group').selectOption({ index: 1 });
  await page.getByLabel('Pillar').selectOption({ index: 1 });
  await page.getByLabel('Call to action (optional)').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Add price' }).click();
  await page.getByLabel('Item').fill('Trial class');
  await page.getByLabel('Amount').fill('15');
  await page.getByLabel('Currency').selectOption('GBP');
  await page.getByRole('button', { name: 'Save brief' }).click();
  await expect(page.getByText('Saved as revision 2.')).toBeVisible();
  await expect(page.getByText('Brief complete')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Objective')).toHaveValue('s4-objectives-1');
  await expect(page.getByLabel('Pillar')).toHaveValue('s7-pillars-1');
  await expect(page.getByLabel('Item')).toHaveValue('Trial class');
  await expect(page.getByLabel('Currency')).toHaveValue('GBP');
  await expect(page.getByText('Brief complete')).toBeVisible();
  await page.getByRole('link', { name: 'All posts' }).click();
  await expect(page.getByRole('list', { name: 'Posts' })).toContainText('Stack brief');
});
