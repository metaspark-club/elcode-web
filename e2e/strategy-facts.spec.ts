import { expect, test, type Page } from '@playwright/test';
import type { Fact } from '../src/api/facts';
import { mockBrands, mockStrategy } from './mock-api';

const fact = (patch: Partial<Fact>): Fact => ({
  id: '019a8f00-0000-7000-8000-000000000081',
  brand_id: '019a8f00-0000-7000-8000-000000000001',
  statement: 'Trusted by 120 studios.',
  type: 'number',
  source: 'user_statement',
  evidence_id: null,
  needs_recheck: false,
  status: 'confirmed',
  public_use: 'yes',
  condition: null,
  valid_from: null,
  valid_to: null,
  support_level: 'stated',
  linked_fields: [],
  revision: 2,
  created_at: '2026-11-24T00:00:00Z',
  updated_at: '2026-11-24T00:00:00Z',
  eligible_now: true,
  in_conflict: false,
  ...patch,
});
const confirmed = fact({});
const internal = fact({
  id: '019a8f00-0000-7000-8000-000000000082',
  statement: 'Members train twice a week on average.',
  public_use: 'internal',
  eligible_now: false,
});
const retired = fact({
  id: '019a8f00-0000-7000-8000-000000000083',
  statement: 'Open since 2019.',
  status: 'retired',
  eligible_now: false,
});

test.beforeEach(async ({ page }) => {
  await mockBrands(page);
  await mockStrategy(page, { answers: 'deferred', facts: [confirmed, internal, retired] });
});

const proof = (page: Page) => page.locator('[id="question-4.3"]');
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function answerWithFact(page: Page) {
  await page.goto('/b/el-os/brand-strategy/s4');
  const row = proof(page).getByRole('group', { name: 'Evidence 1', exact: true });
  const picker = row.getByRole('combobox', { name: /Fact/ });
  await expect(picker.locator('option')).toHaveText([
    'Not chosen',
    'Trusted by 120 studios. · Yes, publicly',
    'Members train twice a week on average. · Internal only',
  ]);
  await picker.selectOption({ label: 'Trusted by 120 studios. · Yes, publicly' });
  await expect(row.getByRole('textbox', { name: /Statement/ })).toHaveValue(
    'Trusted by 120 studios.',
  );
  await proof(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(proof(page)).toContainText('Answered');
}

test('answers 4.3 with a confirmed fact, publishes and shows the fact on the version', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await answerWithFact(page);
  for (let number = 1; number <= 7; number++) {
    await page.goto(`/b/el-os/brand-strategy/s${String(number)}`);
    await page.getByRole('button', { name: 'Mark section reviewed' }).click();
    await expect(page.getByRole('button', { name: /^Reviewed/ })).toBeDisabled();
  }
  await page.getByRole('link', { name: 'Done editing' }).click();
  await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
  await page.getByRole('button', { name: 'Publish v1', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Publish v1?' })
    .getByRole('button', { name: 'Publish v1', exact: true })
    .click();
  await page.getByRole('link', { name: 'v1', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Strategy v1' })).toBeVisible();
  const answer = page.locator('[id="question-4.3"]');
  await expect(answer).toContainText('Answered');
  await expect(answer.getByRole('definition').filter({ hasText: /^Trusted/ })).toHaveCount(2);
  const facts = page.getByRole('region', { name: 'Facts in this version' });
  await expect(facts.getByRole('listitem')).toHaveCount(2);
  await expect(facts).toContainText('Trusted by 120 studios.');
  await expect(facts).toContainText('Internal only');
  await expect(facts).not.toContainText('Open since 2019.');
});

test('shows the public-use note and fits at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/b/el-os/brand-strategy/s4');
  const picker = proof(page).getByRole('combobox', { name: /Fact/ });
  await picker.selectOption({ label: 'Members train twice a week on average. · Internal only' });
  await expect(proof(page)).toContainText('Internal only. The proof stays in the strategy');
  expect(await fits(page)).toBe(true);
});
