import { join } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';
import type { ApiOperation } from '../src/api/operations';
import type { StrategySuggestion } from '../src/api/strategyAi';
import type { components } from '../src/api/schema.gen';
import { mockBrands, mockStrategy } from './mock-api';

const home = '/b/el-os/brand-strategy';
const section = `${home}/s2`;
const timestamp = '2026-11-24T00:00:00Z';
const insight =
  'We saw 30% fewer fitting questions after linking the size guide from product pages.';
const opportunity = 'Test a size guide on product pages that get the most fitting questions.';
const analysisClaim = '30% fewer fitting questions';
const analysisGap = 'Specify the period and sample size used for the comparison.';
const research = 'Customer interviews.txt';
const policy = 'Returns policy.pdf';
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, PUT, POST',
  'access-control-allow-headers': 'content-type',
};
const screenshots = process.env.MI046W_SCREENSHOT_DIR;
const source: StrategySuggestion['sources'][number] = {
  evidence_id: 'evidence-1',
  kind: 'evidence',
  review_status: 'confirmed',
  fact_revision: null,
  source_revision_id: 'research-v2',
  file_id: 'research',
  revision: 2,
  file_name: research,
  quote: 'I checked the size guide first and knew which pair to order.',
};
const secondSource: StrategySuggestion['sources'][number] = {
  ...source,
  evidence_id: 'evidence-2',
  source_revision_id: 'returns-v1',
  file_id: 'returns',
  revision: 1,
  file_name: policy,
  quote: 'Sizing questions account for most product-related support requests.',
};
const plain: StrategySuggestion = {
  id: 'insight',
  question_id: '2.1',
  field_key: 's2.central_insight',
  answer_revision: 0,
  text: insight,
  sources: [source, secondSource],
  status: 'open',
  stale: false,
  created_at: timestamp,
};
const structured: StrategySuggestion = {
  ...plain,
  id: 'opportunity',
  question_id: '2.2',
  field_key: 's2.opportunities',
  text: opportunity,
  sources: [{ ...secondSource, review_status: 'proposed' }],
};

async function apiError(route: Route, code: string) {
  await route.fulfill({
    status: 409,
    headers,
    json: { error: { code, message: 'The request needs attention.', request_id: 'strategy-ai' } },
  });
}

async function mockStrategyAi(
  page: Page,
  options?: {
    noEvidence?: boolean;
    unanswered?: boolean;
    reviewRace?: boolean;
    slow?: boolean;
    duplicates?: boolean;
  },
) {
  await mockBrands(page);
  const answers = await mockStrategy(page);
  let suggestions: StrategySuggestion[] = [];
  const generationBodies: unknown[] = [];
  const acceptBodies: unknown[] = [];
  const saveBodies: unknown[] = [];
  const polls = new Map<string, number>();
  let analysisPolls = 0;
  let canFinish = !options?.slow;
  await page.route('http://localhost:3000/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (method === 'OPTIONS') {
      await route.fallback();
      return;
    }
    if (method === 'POST' && path.endsWith('/strategy/suggestions/generate')) {
      generationBodies.push(request.postDataJSON());
      if (options?.noEvidence) await apiError(route, 'NO_EVIDENCE');
      else
        await route.fulfill({
          status: 202,
          json: { operation_ids: ['suggest-a', 'suggest-b'] },
          headers,
        });
      return;
    }
    const operationId = /\/operations\/(suggest-[ab])$/.exec(path)?.[1];
    if (operationId) {
      const count = (polls.get(operationId) ?? 0) + 1;
      polls.set(operationId, count);
      const finished = canFinish && (count > 1 || options?.unanswered);
      const suggested = options?.unanswered
        ? []
        : [structuredClone(operationId === 'suggest-a' ? plain : structured)];
      if (finished) {
        suggestions = [
          ...suggestions.filter(({ id }) => !suggested.some((item) => item.id === id)),
          ...suggested,
        ];
        for (const suggestion of suggested) {
          const current = answers.get(suggestion.question_id);
          if (current?.state === 'empty' && current.revision === 0)
            answers.set(suggestion.question_id, { ...current, state: 'suggested' });
        }
      }
      const operation: ApiOperation = {
        id: operationId,
        type: 'ingestion.suggest_answers',
        state: finished ? 'succeeded' : 'queued',
        failure: null,
        proposal: finished
          ? {
              id: `proposal-${operationId}`,
              state: 'available',
              output: {
                suggestions: suggested.map((suggestion) => ({
                  field_key: suggestion.field_key,
                  answer: suggestion.text,
                  supporting_ids: suggestion.sources.map((item) => item.evidence_id),
                  confidence: 0.9,
                  rationale: 'The quoted source supports the proposal.',
                })),
                unanswerable: ['s2.risks'],
                dropped_suggestions: 0,
              },
              provenance: { pipeline_version: '1', model: 'mock', prompt_version: '1' },
            }
          : null,
        created_at: timestamp,
        updated_at: timestamp,
        finished_at: finished ? timestamp : null,
      };
      await route.fulfill({ json: operation, headers });
      return;
    }
    if (method === 'GET' && path.endsWith('/strategy/suggestions')) {
      await route.fulfill({
        json: {
          suggestions: suggestions.flatMap((item) => {
            const current = {
              ...item,
              stale: item.answer_revision !== answers.get(item.question_id)?.revision,
            };
            if (!options?.duplicates || item.id !== plain.id) return [current];
            return [
              current,
              {
                ...current,
                id: 'older-insight',
                text: 'An older suggestion for the same field.',
                created_at: '2026-11-23T00:00:00Z',
              },
              {
                ...current,
                id: 'stale-insight',
                text: 'A stale suggestion for the same field.',
                stale: true,
                created_at: '2026-11-25T00:00:00Z',
              },
            ];
          }),
        },
        headers,
      });
      return;
    }
    const decision = /\/strategy\/suggestions\/([^/]+)\/(accept|dismiss)$/.exec(path);
    if (decision) {
      const suggestion = suggestions.find((item) => item.id === decision[1]);
      if (!suggestion) throw new Error('Unknown suggestion');
      const answer = answers.get(suggestion.question_id);
      if (!answer) throw new Error('Unknown answer');
      if (decision[2] === 'dismiss') {
        suggestion.status = 'dismissed';
        if (answer.state === 'suggested')
          answers.set(suggestion.question_id, { ...answer, state: 'empty' });
        await route.fulfill({ json: suggestion, headers });
        return;
      }
      acceptBodies.push(request.postDataJSON());
      if (options?.reviewRace) {
        suggestion.sources = [source, { ...secondSource, review_status: 'proposed' }];
        await apiError(route, 'REVIEW_EVIDENCE_FIRST');
        return;
      }
      suggestion.status = 'accepted';
      const accepted = {
        ...answer,
        revision: answer.revision + 1,
        state: 'answered' as const,
        value: { [suggestion.field_key]: suggestion.text },
        updated_at: new Date().toISOString(),
      };
      answers.set(suggestion.question_id, accepted);
      await route.fulfill({ json: accepted, headers });
      return;
    }
    if (method === 'PUT' && path.includes('/strategy/answers/')) {
      const body: unknown = request.postDataJSON();
      saveBodies.push(body);
      if (typeof body === 'object' && body !== null && 'suggestion_id' in body) {
        const suggestion = suggestions.find((item) => item.id === body.suggestion_id);
        if (suggestion) suggestion.status = 'accepted';
      }
      await route.fallback();
      return;
    }
    if (path.endsWith('/answers/2.1/analysis')) {
      const revision = answers.get('2.1')?.revision ?? 0;
      const analysis: components['schemas']['api-strategy-analysis'] = {
        question_id: '2.1',
        answer_revision: revision,
        analysis:
          ++analysisPolls > 1 && revision === 1
            ? {
                answer_id: 'saved-insight',
                statements: [],
                claims: [
                  {
                    answer_id: 'saved-insight',
                    text: analysisClaim,
                    quote: insight,
                    kind: 'number',
                    needs_evidence: true,
                  },
                ],
                gaps: [
                  {
                    answer_id: 'saved-insight',
                    field_key: plain.field_key,
                    reason: 'missing_detail',
                    detail: analysisGap,
                  },
                ],
                created_at: timestamp,
              }
            : null,
      };
      await route.fulfill({ json: analysis, headers });
      return;
    }
    await route.fallback();
  });
  return {
    generationBodies,
    acceptBodies,
    saveBodies,
    polls,
    finish() {
      canFinish = true;
    },
  };
}

test('stops polling after two minutes and refreshes the existing run on demand', async ({
  page,
}) => {
  await page.clock.install();
  const api = await mockStrategyAi(page, { slow: true, duplicates: true });
  await page.goto(home);
  const generate = page.getByRole('button', { name: 'Suggest answers' });
  await generate.click();
  await expect(generate).toBeDisabled();
  await expect.poll(() => api.polls.size).toBe(2);

  await page.clock.fastForward(120_000);
  await expect(page.getByText(/still working.*check back later/i)).toBeVisible();
  await page.getByRole('link', { name: /Research summary/ }).click();
  await expect(generate).toBeDisabled();

  const beforeRefresh = [...api.polls.values()];
  await page.clock.fastForward(10_000);
  expect([...api.polls.values()]).toEqual(beforeRefresh);
  api.finish();
  await page.getByRole('button', { name: 'Refresh suggestions' }).click();
  await expect(generate).toBeEnabled();
  expect(api.generationBodies).toEqual([{}]);
  expect([...api.polls.values()]).toEqual(beforeRefresh.map((value) => value + 1));

  const proposals = page
    .locator('[id="question-2.1"]')
    .getByRole('region', { name: 'AI proposal' });
  await expect(proposals).toHaveCount(1);
  await expect(proposals).toContainText(insight);
});

test('suggests answers for the package, polls both operations, and analyses an accepted answer', async ({
  page,
}) => {
  const api = await mockStrategyAi(page);
  await page.goto(home);
  await page.getByRole('button', { name: 'Suggest answers' }).click();
  await expect(page.getByText('Looking for answers in your source material…')).toBeVisible();
  await expect(page.getByText('Open a strategy section to review its suggestions.')).toBeVisible();
  expect(api.generationBodies).toEqual([{}]);
  expect([...api.polls.values()]).toEqual([2, 2]);

  await page.getByRole('link', { name: /Research summary/ }).click();
  const question = page.locator('[id="question-2.1"]');
  const input = question.getByRole('textbox');
  const proposal = question.getByRole('region', { name: 'AI proposal' });
  await expect(proposal).toContainText(insight);
  await expect(input).toHaveValue('');
  await proposal.getByRole('button', { name: 'Accept', exact: true }).click();
  expect(api.acceptBodies).toEqual([{ expected_revision: 0 }]);
  await expect(input).toHaveValue(insight);
  await expect(proposal).toHaveCount(0);
  const analysis = question.getByRole('region', { name: 'Answer analysis' });
  await expect(analysis.getByText(analysisClaim)).toBeVisible();
  await expect(analysis.getByText(analysisGap)).toBeVisible();
  if (screenshots)
    await question.screenshot({
      path: join(screenshots, 'web-answer-analysis.png'),
      animations: 'disabled',
    });
  await input.fill('Our size guide is linked from every product page.');
  await question.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(question.getByRole('status')).toHaveText('Saved');
  await expect(analysis.getByText(analysisGap)).toHaveCount(0);
});

test('shows unreviewed citations after a review conflict and links to the cited revision', async ({
  page,
}) => {
  const api = await mockStrategyAi(page, { reviewRace: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(section);
  await page.getByRole('button', { name: 'Suggest answers' }).click();
  const question = page.locator('[id="question-2.1"]');
  const proposal = question.getByRole('region', { name: 'AI proposal' });
  const accept = proposal.getByRole('button', { name: 'Accept', exact: true });
  await accept.click();
  await expect(proposal.getByText('Not yet reviewed')).toBeVisible();
  await expect(proposal.getByText('Confirmed', { exact: true })).toBeVisible();
  await expect(proposal.getByText(secondSource.quote)).toBeVisible();
  await expect(
    proposal.getByRole('link', { name: /Review evidence in Intelligence/ }),
  ).toHaveAttribute(
    'href',
    '/b/el-os/intelligence?tab=evidence&asset=returns&version=1#evidence-review',
  );
  await expect(accept).toHaveCount(0);
  await expect(question.getByRole('textbox')).toHaveValue('');
  expect(api.generationBodies).toEqual([{ section_id: 's2' }]);
  const [editorBox, proposalBox] = await Promise.all([
    question.getByRole('textbox').boundingBox(),
    proposal.boundingBox(),
  ]);
  expect(proposalBox?.x).toBeGreaterThan((editorBox?.x ?? 0) + (editorBox?.width ?? 0));
  if (screenshots)
    await page.screenshot({ path: join(screenshots, 'web-desktop.png'), animations: 'disabled' });
  await proposal.getByRole('button', { name: 'Edit and save' }).click();
  const field = question.getByRole('textbox');
  await expect(field).toBeFocused();
  await field.fill('Interviews suggest that customers look for size guidance.');
  await question.getByRole('button', { name: 'Save', exact: true }).click();
  // The evidence notice is a second status region until the save lands, so wait for
  // exactly one status (the save state) reading "Saved" rather than a strict single match.
  await expect(question.getByRole('status')).toHaveText(['Saved']);
  expect(api.saveBodies[0]).toMatchObject({ suggestion_id: plain.id, expected_revision: 0 });
});

test('keeps edits separate and saves structured guidance with its suggestion ID at 375 px', async ({
  page,
}) => {
  const api = await mockStrategyAi(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(section);
  await page.getByRole('button', { name: 'Suggest answers' }).click();
  const plainQuestion = page.locator('[id="question-2.1"]');
  const input = plainQuestion.getByRole('textbox');
  await input.fill('A draft written by the team.');
  const accept = plainQuestion.getByRole('button', { name: 'Accept', exact: true });
  await expect(accept).toBeDisabled();
  await expect(input).toHaveValue('A draft written by the team.');
  await plainQuestion.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(plainQuestion.getByText('Out of date.')).toBeVisible();
  await expect(accept).toHaveCount(0);
  const dismiss = plainQuestion.getByRole('button', { name: 'Dismiss' });
  await dismiss.focus();
  await dismiss.press('Enter');
  await expect(plainQuestion.getByRole('region', { name: 'AI proposal' })).toHaveCount(0);
  await expect(input).toHaveValue('A draft written by the team.');

  const question = page.locator('[id="question-2.2"]');
  const proposal = question.getByRole('region', { name: 'AI proposal' });
  await expect(proposal).toContainText(opportunity);
  const open = proposal.getByRole('button', { name: 'Open editor' });
  await open.focus();
  await expect(open).toBeFocused();
  expect(await open.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');
  if (screenshots) {
    await proposal.evaluate((element) => {
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await page.screenshot({ path: join(screenshots, 'web-mobile.png'), animations: 'disabled' });
  }
  await open.press('Enter');
  const field = question.getByRole('textbox').first();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(question.getByText(opportunity, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await field.fill('Try inline sizing help on popular product pages.');
  await question.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(question.getByRole('status')).toHaveText('Saved');
  expect(api.saveBodies[0]).not.toHaveProperty('suggestion_id');
  expect(api.saveBodies[1]).toMatchObject({
    suggestion_id: structured.id,
    expected_revision: 0,
    decide_later: false,
  });
  await expect(proposal).toHaveCount(0);
});

test('distinguishes missing source material from evidence that leaves questions unanswered', async ({
  page,
}) => {
  await mockStrategyAi(page, { noEvidence: true });
  await page.goto(home);
  await page.getByRole('button', { name: 'Suggest answers' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Add source material' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Upload files' })).toHaveAttribute(
    'href',
    '/b/el-os/asset-library',
  );

  await mockStrategyAi(page, { unanswered: true });
  await page.goto(section);
  await page.getByRole('button', { name: 'Suggest answers' }).click();
  await expect(
    page.getByText('There wasn’t enough evidence to suggest an answer for the questions checked.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Upload files' })).toHaveCount(0);
  await expect(page.locator('[id="question-2.1"]').getByRole('textbox')).toHaveValue('');
  await expect(page.getByRole('heading', { name: 'AI proposal' })).toHaveCount(0);
});
