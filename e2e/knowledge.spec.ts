import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { NextAction } from '../src/api/knowledge';
import type { UsageDecision } from '../src/api/sourceUsage';
import {
  evidenceFact,
  evidenceItem,
  sourceFile,
  sourceRevision,
} from '../src/test/ingestionFixtures';
import {
  brandNameFollowUp,
  knowledgeBase,
  knowledgeBrand,
  openingHoursConflict,
  trainingPhotoProposal,
} from '../src/test/knowledgeFixtures';
import { mockBrands, mockStrategy } from './mock-api';

const brand = '/b/el-os';
const intelligence = `${brand}/intelligence`;
const api = `http://localhost:3000${knowledgeBase}`;
const photo = {
  ...sourceFile,
  id: '019a8f00-0000-7000-8000-000000000061',
  kind: 'photo' as const,
  name: 'Team training.jpg',
  current_revision: 1,
};

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

async function mockKnowledge(page: Page, actionKind: NextAction['kind'] = 'answer_follow_up') {
  await mockBrands(page);
  await mockStrategy(page);
  let conflict = openingHoursConflict;
  let question = brandNameFollowUp;
  let usage: UsageDecision | null = null;
  await page.route(`${api}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice(knowledgeBase.length);
    const json = (value: unknown, status = 200) => route.fulfill({ json: value, status, headers });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === '/files')
      return json({
        files: url.searchParams.get('archived') === 'true' ? [] : [photo, sourceFile],
      });
    if (path === `/files/${photo.id}`)
      return json({
        file: photo,
        revisions: [
          {
            ...sourceRevision,
            file_id: photo.id,
            revision: 1,
            original_filename: photo.name,
            mime_type: 'image/jpeg',
          },
        ],
      });
    if (path === `/files/${sourceFile.id}`)
      return json({ file: sourceFile, revisions: [sourceRevision] });
    if (path === '/review-queue/files')
      return json({ files: usage ? [] : [{ ...photo, ai_people_present: true }] });
    if (path === `/files/${photo.id}/revisions/1/photo-description`)
      return json({ photo_description: trainingPhotoProposal });
    if (path === `/files/${photo.id}/revisions/1/usage`) {
      if (request.method() === 'GET') return json({ usage, ai_people_present: true });
      expect(request.method()).toBe('PUT');
      const input: unknown = request.postDataJSON();
      if (
        input &&
        typeof input === 'object' &&
        'people_present' in input &&
        input.people_present === null
      ) {
        return json(
          {
            error: {
              code: 'PEOPLE_CONSENT_REQUIRED',
              message: 'Consent is required.',
              request_id: 'test',
            },
          },
          409,
        );
      }
      const choice = {
        decision: 'use_in_posts',
        people_present: false,
        people_consent: null,
        rights_confirmed: true,
        reuse: null,
        avoid: null,
      } as const;
      expect(input).toEqual({ ...choice, expected_revision: null });
      usage = {
        ...choice,
        brand_id: knowledgeBrand.id,
        file_id: photo.id,
        source_revision: 1,
        revision: 1,
        created_at: knowledgeBrand.created_at,
        updated_at: knowledgeBrand.created_at,
      };
      return json(usage);
    }
    if (path === '/evidence') return json({ items: [evidenceItem], next_cursor: null });
    if (path === '/facts')
      return json({
        facts: [
          {
            ...evidenceFact,
            statement: conflict.statements[0]?.text ?? evidenceFact.statement,
            in_conflict: conflict.status === 'open',
          },
        ],
      });
    if (path === '/conflicts') return json({ conflicts: [conflict] });
    if (path === `/conflicts/${conflict.id}/resolve`) {
      expect(request.method()).toBe('POST');
      const kept_statement_ids = conflict.statements.map(({ id }) => id);
      const note = 'The brochure used our summer schedule.';
      expect(request.postDataJSON()).toEqual({ expected_revision: 2, kept_statement_ids, note });
      conflict = {
        ...conflict,
        revision: 3,
        status: 'resolved',
        resolution: { kept_statement_ids, note },
      };
      return json(conflict);
    }
    if (path === '/follow-up-questions') return json({ questions: [question] });
    if (path === `/follow-up-questions/${question.id}/answer`) {
      expect(request.method()).toBe('POST');
      expect(request.postDataJSON()).toEqual({
        expected_revision: 3,
        value: { 'p.name.display': 'EL-OS Sport' },
      });
      question = { ...question, revision: 4, status: 'answered', answer_revision: 1 };
      return json(question);
    }
    if (path === '/dashboard/next-action') {
      if (actionKind === 'review_file_usage')
        return json({
          kind: actionKind,
          message: 'Decide how a source file may be used.',
          href: `${knowledgeBase}/intelligence?view=review-queue&file=${photo.id}`,
        } satisfies NextAction);
      if (question.status === 'open')
        return json({
          kind: 'answer_follow_up',
          message: 'Answer an open follow-up question.',
          href: `${knowledgeBase}/dashboard?question=${question.id}`,
        } satisfies NextAction);
      return json({
        kind: 'review_strategy_section',
        message: 'Review the next unreviewed strategy section.',
        href: `${knowledgeBase}/strategy?section=s1`,
      } satisfies NextAction);
    }
    return route.fallback();
  });
}

async function capture(page: Page, name: string, layout: string, fullPage = true) {
  const directory = process.env.MI076_SCREENSHOTS;
  if (!directory) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.screenshot({
    path: resolve(directory, `${name}-${layout}.png`),
    animations: 'disabled',
    fullPage,
  });
}

for (const [layout, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['mobile', { width: 390, height: 844 }],
] as const) {
  test.describe(layout, () => {
    test.use({ viewport });

    test('shows the photo proposal in both places and recovers from the server consent block', async ({
      page,
    }) => {
      await mockKnowledge(page);
      await page.goto(`${brand}/asset-library`);
      await page.getByRole('button', { name: `File details for ${photo.name}` }).press('Enter');
      const details = page.getByRole('dialog', { name: photo.name });
      const proposal = details.getByRole('region', { name: 'Photo description · v1' });
      await expect(proposal.getByText(trainingPhotoProposal.description)).toBeVisible();
      await expect(proposal.getByText('AI proposal')).toBeVisible();
      await expect(proposal.getByText('Consent needed')).toBeVisible();
      await proposal.scrollIntoViewIfNeeded();
      await capture(page, 'photo-library', layout, false);
      await page.keyboard.press('Escape');
      await expect(details).toHaveCount(0);
      await page.goto(intelligence);
      await page.getByRole('button', { name: `Review usage for ${photo.name}` }).press('Enter');
      const review = page.getByRole('dialog', { name: `Review usage: ${photo.name}` });
      await expect(review.getByText(trainingPhotoProposal.description)).toBeVisible();
      const decision = review.getByLabel('Usage decision');
      await expect(decision).toBeFocused();
      await decision.selectOption('use_in_posts');
      await review.getByLabel('Rights confirmed').check();
      const people = review.getByLabel('Are people present?');
      await expect(people).toHaveValue('');
      await expect(people).toHaveAccessibleDescription(/AI detected people/);
      const save = review.getByRole('button', { name: 'Save usage decision' });
      await save.click();
      await expect(review.getByRole('alert')).toHaveText(
        /Confirm consent or record that no people are present/,
      );
      await expect(people).toBeFocused();
      await expect(save).toBeDisabled();
      await review.getByRole('alert').scrollIntoViewIfNeeded();
      await review.getByText('Are people present?', { exact: true }).scrollIntoViewIfNeeded();
      await capture(page, 'photo-review-consent', layout, false);
      await people.selectOption('no');
      await save.click();
      await expect(review).toHaveCount(0);
      await expect(page.getByText('Usage decision saved.')).toBeVisible();
    });

    test('resolves a conflict and refreshes its fact badge', async ({ page }) => {
      await mockKnowledge(page);
      await page.goto(`${intelligence}?tab=evidence`);
      const ledger = page.getByRole('region', { name: 'Facts ledger' });
      await expect(ledger.getByText('In conflict', { exact: true })).toBeVisible();
      await capture(page, 'facts-conflict-badge', layout);
      await page.getByRole('button', { name: 'Conflicts', exact: true }).press('Enter');
      const panel = page.getByRole('region', { name: 'Conflicts' });
      await expect(panel.getByText(openingHoursConflict.explanation)).toBeVisible();
      await expect(panel.getByText(/Membership brochure/)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        viewport.width,
      );
      await capture(page, 'conflicts', layout);
      await panel.getByRole('button', { name: 'Keep both with a note' }).press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Keep both with a note' });
      const save = dialog.getByRole('button', { name: 'Save resolution' });
      await save.click();
      const note = dialog.getByLabel('Resolution note');
      await expect(note).toBeFocused();
      await note.fill('The brochure used our summer schedule.');
      await save.click();
      await expect(panel.getByText('Conflict resolved.')).toBeVisible();
      await expect(panel.getByRole('heading', { name: 'Conflicts', exact: true })).toBeFocused();
      await page.getByRole('button', { name: 'Evidence & facts' }).click();
      await expect(ledger.getByText('In conflict', { exact: true })).toHaveCount(0);
    });

    test('takes the dashboard link to the exact follow-up and saves its strategy field', async ({
      page,
    }) => {
      await mockKnowledge(page);
      await page.goto(brand);
      const next = page.getByRole('region', { name: 'Next action' });
      await expect(next.getByText('Answer an open follow-up question.')).toBeVisible();
      await next.getByRole('link', { name: 'Go to question' }).press('Enter');
      await expect(page).toHaveURL(new RegExp(`question=${brandNameFollowUp.id}$`));
      const questions = page.getByRole('region', { name: 'Follow-up questions' });
      await expect(questions.getByRole('listitem')).toBeFocused();
      await expect(questions.getByText('Strategy field · Brand basics / Brand name')).toBeVisible();
      await questions.getByRole('button', { name: 'Answer' }).press('Enter');
      const field = questions.getByRole('textbox', { name: /Brand name/ });
      await expect(field).toBeFocused();
      await field.fill('EL-OS Sport');
      await capture(page, 'follow-up-answer', layout);
      await questions.getByRole('button', { name: 'Save answer' }).press('Enter');
      await expect(questions.getByText('Answer saved to Brand strategy.')).toBeVisible();
      await expect(questions.getByText('No open follow-up questions.')).toBeVisible();
      await expect(next.getByRole('link', { name: 'Review strategy section' })).toHaveAttribute(
        'href',
        `${brand}/brand-strategy/s1`,
      );
    });

    test('shows the API next action and links to the selected source in review queue', async ({
      page,
    }) => {
      await mockKnowledge(page, 'review_file_usage');
      await page.goto(brand);
      const next = page.getByRole('region', { name: 'Next action' });
      await expect(next.getByText('Decide how a source file may be used.')).toBeVisible();
      await expect(next.getByRole('link')).toHaveCount(1);
      await expect(page.getByText('Strategy field · Brand basics / Brand name')).toBeVisible();
      await capture(page, 'dashboard-next-action', layout);
      await next.getByRole('link', { name: 'Review file usage' }).press('Enter');
      await expect(page).toHaveURL(new RegExp(`/intelligence\\?tab=reviews&asset=${photo.id}$`));
      await expect(
        page
          .getByRole('region', { name: 'Selected source' })
          .getByRole('heading', { name: photo.name }),
      ).toBeVisible();
      await expect(
        page
          .getByRole('region', { name: 'Source decisions' })
          .getByRole('button', { name: `Review usage for ${photo.name}` }),
      ).toBeVisible();
    });
  });
}
