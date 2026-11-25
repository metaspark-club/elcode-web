import { expect, test, type Page } from '@playwright/test';
import type { SourceFile, SourceRevision } from '../src/api/assets';
import type { UsageDecision } from '../src/api/sourceUsage';
import { mockBrands } from './mock-api';

const brandId = '019a8f00-0000-7000-8000-000000000001';
const origin = `http://localhost:3000/brands/${brandId}`;
const stamp = '2026-11-24T00:00:00Z';
const documentFile: SourceFile = {
  id: '019a8f00-0000-7000-8000-000000000071',
  brand_id: brandId,
  name: 'Brand voice guidelines.pdf',
  kind: 'document',
  current_revision: 2,
  archived: false,
  created_at: stamp,
  updated_at: stamp,
};
const photo: SourceFile = {
  ...documentFile,
  id: '019a8f00-0000-7000-8000-000000000072',
  name: 'Team training.jpg',
  kind: 'photo',
  current_revision: 1,
};
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, PUT, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

async function mockSourceReview(page: Page) {
  const files = [documentFile, photo];
  const decisions = new Map<string, UsageDecision>();
  await mockBrands(page);
  await page.route(`${origin}/review-queue/files`, (route) =>
    route.fulfill({
      json: {
        files: files
          .filter((file) => !decisions.has(file.id))
          .map((file) => ({ ...file, ai_people_present: null })),
      },
      headers,
    }),
  );
  await page.route(`${origin}/files?archived=false`, (route) =>
    route.fulfill({ json: { files }, headers }),
  );
  for (const file of files) {
    const version = file.current_revision;
    if (version === null) throw new Error('Review fixture needs a stored revision');
    const revision: SourceRevision = {
      id: file.id,
      file_id: file.id,
      revision: version,
      original_filename: file.name,
      mime_type: file.kind === 'photo' ? 'image/jpeg' : 'application/pdf',
      size_bytes: 48,
      sha256: 'a'.repeat(64),
      processing_state: 'stored',
      replacement_text: null,
      created_at: stamp,
      updated_at: stamp,
    };
    await page.route(`${origin}/files/${file.id}`, (route) =>
      route.fulfill({ json: { file, revisions: [revision] }, headers }),
    );
    if (file.kind === 'photo') {
      await page.route(
        `${origin}/files/${file.id}/revisions/${String(version)}/photo-description`,
        (route) => route.fulfill({ json: { photo_description: null }, headers }),
      );
    }
    await page.route(
      `${origin}/files/${file.id}/revisions/${String(version)}/usage`,
      async (route) => {
        const request = route.request();
        if (request.method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        if (request.method() === 'GET') {
          await route.fulfill({
            json: { usage: decisions.get(file.id) ?? null, ai_people_present: null },
            headers,
          });
          return;
        }
        expect(request.method()).toBe('PUT');
        const isPhoto = file.kind === 'photo';
        const details = {
          decision: isPhoto ? 'use_in_posts' : 'reference_only',
          rights_confirmed: isPhoto,
          people_present: isPhoto ? true : null,
          people_consent: isPhoto ? 'yes' : null,
          reuse: isPhoto ? 'Team warm-up photos' : null,
          avoid: null,
        } satisfies Partial<UsageDecision>;
        expect(request.postDataJSON()).toEqual({ expected_revision: null, ...details });
        const saved: UsageDecision = {
          ...details,
          brand_id: brandId,
          file_id: file.id,
          source_revision: version,
          revision: 1,
          created_at: stamp,
          updated_at: stamp,
        };
        decisions.set(file.id, saved);
        await route.fulfill({ json: saved, headers });
      },
    );
  }
}

for (const [layout, viewport] of [
  ['desktop', { width: 1280, height: 900 }],
  ['mobile', { width: 390, height: 844 }],
] as const) {
  test(`reviews a document and a photo at ${layout} width`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await mockSourceReview(page);
    await page.goto('/b/el-os/intelligence');
    await expect(page.getByRole('button', { name: 'Review queue', pressed: true })).toBeVisible();
    await expect(page.getByText('2 sources', { exact: true })).toBeVisible();
    const heading = page.getByRole('heading', { name: 'Intelligence', level: 1 });
    const queue = page.getByRole('region', { name: 'File usage to review' });
    await expect(queue.getByRole('listitem')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await page.screenshot({
      path: testInfo.outputPath(`review-queue-${layout}.png`),
      animations: 'disabled',
      fullPage: true,
    });

    const documentAction = queue.getByRole('button', {
      name: `Review usage for ${documentFile.name}`,
    });
    await documentAction.focus();
    await expect(documentAction).toHaveCSS('outline-color', 'rgb(88, 48, 217)');
    await documentAction.press('Enter');
    const documentDialog = page.getByRole('dialog', { name: `Review usage: ${documentFile.name}` });
    const documentChoice = documentDialog.getByLabel('Usage decision');
    await expect(documentChoice).toBeFocused();
    await documentChoice.selectOption('reference_only');
    await page.keyboard.press('Escape');
    const discard = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
    await expect(discard.getByRole('button', { name: 'Keep editing' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(documentChoice).toHaveValue('reference_only');
    await documentDialog.getByRole('button', { name: 'Save usage decision' }).click();
    await expect(queue.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByText('1 source', { exact: true })).toBeVisible();
    await expect(heading).toBeFocused();

    await queue.getByRole('button', { name: `Review usage for ${photo.name}` }).click();
    const photoDialog = page.getByRole('dialog', { name: `Review usage: ${photo.name}` });
    await photoDialog.getByLabel('Usage decision').selectOption('use_in_posts');
    await photoDialog.getByLabel('Rights confirmed').check();
    await photoDialog.getByLabel('Are people present?').selectOption('yes');
    const consent = photoDialog.getByLabel('Do we have permission to show them?');
    await consent.selectOption('unknown');
    const save = photoDialog.getByRole('button', { name: 'Save usage decision' });
    await save.click();
    await expect(consent).toHaveAccessibleDescription(/Confirm consent/);
    await expect(consent).toBeFocused();
    await consent.selectOption('yes');
    await photoDialog.getByLabel(/What should we reuse/).fill('Team warm-up photos');
    await photoDialog
      .getByRole('region', { name: `Review usage: ${photo.name}` })
      .evaluate((region) => {
        region.querySelector('select')?.focus({ preventScroll: true });
        region.scrollTop = 0;
      });
    await page.screenshot({
      path: testInfo.outputPath(`review-dialog-${layout}.png`),
      animations: 'disabled',
    });
    await save.click();
    await expect(queue.getByRole('heading', { name: 'No files need usage review' })).toBeVisible();

    await page.getByLabel('Source context').selectOption(photo.id);
    await expect(page.getByText('Decision recorded')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open file in library' })).toHaveAttribute(
      'href',
      `/b/el-os/asset-library?asset=${photo.id}`,
    );
  });
}
