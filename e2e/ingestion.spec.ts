import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Fact } from '../src/api/facts';
import type { ConfirmEvidence, EvidenceItem, ProcessingFile } from '../src/api/ingestion';
import {
  brandId,
  evidenceFact,
  evidenceItem,
  processingFile,
  sourceFile,
  sourceRevision,
} from '../src/test/ingestionFixtures';
import { mockBrands } from './mock-api';

const api = `http://localhost:3000/brands/${brandId}`;
const screen = '/b/el-os/intelligence';
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};
const detectedCondition = 'Valid for annual memberships only.';
const conditionalFinding: EvidenceItem = { ...evidenceItem, condition: detectedCondition };

const processingRows: ProcessingFile[] = [
  {
    ...processingFile,
    file_id: 'photo',
    file_name: 'Team training.jpg',
    state: 'stored',
    step: null,
  },
  {
    ...processingFile,
    file_id: 'ready',
    file_name: 'Studio overview.docx',
    state: 'ready_for_review',
    step: null,
  },
  {
    ...processingFile,
    file_id: 'language',
    file_name: 'Visitor information.pdf',
    revision: 1,
    state: 'needs_english_text',
    step: 'parse_document',
    error_reason: 'The document is not in English. Paste English text to continue.',
  },
  {
    ...processingFile,
    file_id: 'scan',
    file_name: 'Scanned welcome pack.pdf',
    revision: 1,
    state: 'needs_replacement_text',
    step: 'parse_document',
    error_reason: 'No readable text was found. Paste the text to continue.',
  },
  {
    ...processingFile,
    file_id: 'failed',
    file_name: 'Studio policies.pdf',
    revision: 3,
    state: 'failed',
    step: 'screen_passages',
    error_reason: 'The AI service did not finish in time.',
  },
];

const secondFinding: EvidenceItem = {
  ...evidenceItem,
  id: '019a8f00-0000-7000-8000-000000000074',
  statement: 'Guests must check in at reception.',
  quote: 'All guests must check in at reception before entering the training floor.',
  passage: 4,
  location: { ...evidenceItem.location, page: 4, heading_path: ['Guest visits', 'Check-in'] },
  type: 'policy',
  confidence: 0.89,
  sensitivity: 'unknown',
};

async function mockIngestion(page: Page) {
  await mockBrands(page);
  let ready = false;
  let confirmed = false;
  const facts: Fact[] = [
    {
      ...evidenceFact,
      id: '019a8f00-0000-7000-8000-000000000075',
      statement: 'The front desk opens at 6 am on weekdays.',
      source: 'user_statement',
      evidence_id: null,
      type: 'policy',
      support_level: 'stated',
    },
  ];
  await page.route(`${api}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (url.pathname.endsWith('/review-queue/files')) {
      await route.fulfill({ json: { files: [] }, headers });
      return;
    }
    if (url.pathname.endsWith('/processing')) {
      const file: ProcessingFile = ready
        ? { ...processingFile, state: 'ready_for_review', step: null }
        : processingFile;
      await route.fulfill({ json: { files: [file, ...processingRows] }, headers });
      return;
    }
    if (url.pathname.endsWith('/files')) {
      await route.fulfill({
        json: { files: url.searchParams.get('archived') === 'true' ? [] : [sourceFile] },
        headers,
      });
      return;
    }
    if (url.pathname.endsWith(`/files/${sourceFile.id}`)) {
      await route.fulfill({ json: { file: sourceFile, revisions: [sourceRevision] }, headers });
      return;
    }
    if (url.pathname.endsWith('/evidence')) {
      expect(url.searchParams.get('file')).toBe(sourceFile.id);
      const items =
        url.searchParams.get('status') === 'proposed' && ready
          ? [...(confirmed ? [] : [conditionalFinding]), secondFinding]
          : [];
      await route.fulfill({ json: { items, next_cursor: null }, headers });
      return;
    }
    if (url.pathname.endsWith(`/evidence/${evidenceItem.id}/confirm`)) {
      expect(request.method()).toBe('POST');
      const body: ConfirmEvidence = {
        expected_revision: 1,
        statement: evidenceItem.statement,
        type: 'offer',
        support_level: 'documented',
        public_use: 'yes',
        condition: null,
        condition_decision: 'dismiss',
        valid_from: null,
        valid_to: null,
      };
      expect(request.postDataJSON()).toEqual(body);
      confirmed = true;
      facts.push(evidenceFact);
      await route.fulfill({
        json: {
          evidence: { ...conditionalFinding, status: 'confirmed', revision: 2 },
          fact: evidenceFact,
        },
        headers,
      });
      return;
    }
    if (url.pathname.endsWith('/facts')) {
      await route.fulfill({ json: { facts }, headers });
      return;
    }
    await route.fallback();
  });
  return {
    finishProcessing: () => {
      ready = true;
    },
  };
}

for (const [layout, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['mobile', { width: 390, height: 844 }],
] as const) {
  test(`follows a file through processing and confirms its evidence at ${layout} width`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    const { finishProcessing } = await mockIngestion(page);
    const artifacts = process.env.MI040_SCREENSHOT_DIR;
    async function capture(name: string) {
      await page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      return page.screenshot({
        path: artifacts
          ? resolve(artifacts, `${name}-${layout}.png`)
          : testInfo.outputPath(`${name}-${layout}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }

    await page.goto(screen);
    await page.getByRole('button', { name: 'Processing', pressed: false }).click();
    const processing = page.getByRole('region', { name: 'File processing' });
    const file = processing
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: sourceFile.name }) });
    await expect(file.getByText('Analysing', { exact: true })).toBeVisible();
    await expect(processing.getByRole('listitem')).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await capture('processing');
    finishProcessing();

    await expect(file).toContainText('Ready for review');
    await file.getByRole('link', { name: 'Review evidence' }).click();
    await expect(page.getByLabel('Source context')).toHaveValue(sourceFile.id);
    await expect(page).toHaveURL(
      new RegExp(`tab=evidence&asset=${sourceFile.id}&version=2#evidence-review`),
    );
    const evidence = page.getByRole('region', { name: 'Evidence review' });
    await expect(evidence.getByRole('heading', { name: 'Evidence review' })).toBeFocused();
    const finding = evidence.getByRole('listitem').filter({ hasText: evidenceItem.statement });
    await expect(finding).toContainText(evidenceItem.quote);
    await expect(finding).toContainText('Version 2 · Page 3');
    const ledger = page.getByRole('region', { name: 'Facts ledger' });
    await expect(ledger.getByRole('row')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await capture('evidence-review');

    const confirm = finding.getByRole('button', { name: 'Confirm', exact: true });
    await finding.getByText('View source passage').focus();
    await page.keyboard.press('Tab');
    await expect(confirm).toBeFocused();
    await expect(confirm).toHaveCSS('outline-color', 'rgb(88, 48, 217)');
    await confirm.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Confirm evidence' });
    await expect(dialog.getByRole('figure')).toContainText(detectedCondition);
    await expect(dialog.getByLabel('Statement')).toBeFocused();
    await expect(dialog.getByLabel('Public use')).toHaveValue('');
    await dialog.getByRole('button', { name: 'Confirm fact' }).click();
    await expect(dialog.getByLabel('Public use')).toBeFocused();
    await dialog.getByLabel('Public use').selectOption('yes');
    await dialog.getByRole('button', { name: 'Confirm fact' }).click();
    await expect(dialog.getByRole('button', { name: 'Keep condition' })).toBeFocused();
    await expect(dialog.getByRole('alert')).toContainText('Choose whether to keep or dismiss');
    expect(await dialog.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await capture('detected-condition');
    await page.keyboard.press('Tab');
    const dismiss = dialog.getByRole('button', { name: 'Dismiss as not applicable' });
    await expect(dismiss).toBeFocused();
    await dismiss.press('Space');
    await expect(dismiss).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: 'Confirm fact' }).click();
    await expect(finding).toHaveCount(0);
    const fact = ledger.getByRole('row', { name: new RegExp(evidenceItem.statement) });
    await expect(fact).toContainText('Yes, publicly');
    await expect(fact).toContainText('Extracted evidence');
    await expect(fact).toContainText('P2 · Page 3 · Membership / Guest visits');
    await page.reload();
    await expect(fact).toContainText(evidenceItem.quote);

    await evidence.getByRole('link', { name: 'Open file in library' }).click();
    await expect(page).toHaveURL(new RegExp(`/asset-library\\?asset=${sourceFile.id}`));
    await page.getByRole('button', { name: 'File details' }).click();
    await page.getByRole('link', { name: 'View evidence for v2' }).click();
    await expect(evidence.getByText(secondFinding.statement, { exact: true })).toBeVisible();
  });
}
