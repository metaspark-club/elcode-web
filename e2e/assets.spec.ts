import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { SourceFile, SourceRevision, SourceUpload } from '../src/api/assets';
import { mockBrands } from './mock-api';

const brandId = '019a8f00-0000-7000-8000-000000000001';
const filesUrl = `http://localhost:3000/brands/${brandId}/files`;
const storage = 'http://storage.test/originals';
const thumbnailPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAOUlEQVR4nGNYfPgkVRDDoDdoU5oj8WjoGvR0XzMaGhwGGdvbQNCQM0jT1h0ZkWQQskZ0g8hGw9ggAMyiQqe2cRP8AAAAAElFTkSuQmCC',
  'base64',
);
const library = '/b/el-os/asset-library';
const timestamp = '2026-11-24T00:00:00Z';
const id = '019a8f00-0000-7000-8000-000000000050';
const initial: SourceFile = {
  id,
  brand_id: brandId,
  name: 'Studio guidelines.txt',
  kind: 'document',
  archived: false,
  current_revision: null,
  created_at: timestamp,
  updated_at: timestamp,
};
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

function makeFile(index: number, name: string, kind: SourceFile['kind']): SourceFile {
  const date = `2026-11-${String(24 - index)}T00:00:00Z`;
  return {
    ...initial,
    id: `${id.slice(0, -1)}${String(index)}`,
    name,
    kind,
    current_revision: index === 1 ? 3 : 1,
    created_at: date,
    updated_at: date,
  };
}

async function mockPhotoPreview(page: Page, file: SourceFile, revision: number) {
  const fileUrl = `${filesUrl}/${file.id}`;
  const revisionUrl = `${fileUrl}/revisions/${String(revision)}`;
  const signedUrl = `${storage}/preview.png?signature=mock`;
  const original: SourceRevision = {
    id: `${file.id}-v${String(revision)}`,
    file_id: file.id,
    revision,
    original_filename: file.name,
    mime_type: 'image/png',
    size_bytes: thumbnailPng.length,
    sha256: createHash('sha256').update(thumbnailPng).digest('hex'),
    processing_state: 'stored',
    replacement_text: null,
    created_at: file.created_at,
    updated_at: file.updated_at,
  };
  await page.route(fileUrl, (route) =>
    route.fulfill({ json: { file, revisions: [original] }, headers }),
  );
  await page.route(`${revisionUrl}/photo-description`, (route) =>
    route.fulfill({ json: { photo_description: null }, headers }),
  );
  let links = 0;
  await page.route(`${revisionUrl}/download`, async (route) => {
    links++;
    await route.fulfill({ json: { download_url: signedUrl, expires_in: 300 }, headers });
  });
  await page.route(signedUrl, (route) =>
    route.fulfill({
      body: thumbnailPng,
      contentType: 'image/png',
      headers: { ...headers, 'content-disposition': `attachment; filename="${file.name}"` },
    }),
  );
  return () => links;
}

async function mockLibraryFlow(page: Page) {
  let file: SourceFile | undefined;
  const revisions: SourceRevision[] = [];
  const bytes = new Map<number, Buffer>();
  const originals = [
    { name: initial.name, content: Buffer.from('First edition.') },
    { name: 'Studio guidelines - November.txt', content: Buffer.from('Updated edition.') },
  ] as const;
  await page.route(`${storage}/**`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const version = Number(new URL(request.url()).pathname.split('/').at(-1));
    const original = originals[version - 1];
    if (!original) throw new Error('Unknown mock storage version');
    if (request.method() === 'PUT') {
      const body = request.postDataBuffer();
      expect(body).toEqual(original.content);
      if (!body) throw new Error('Missing original');
      bytes.set(version, body);
      await route.fulfill({ status: 200, headers });
      return;
    }
    expect(request.method()).toBe('GET');
    await route.fulfill({
      body: bytes.get(version),
      contentType: 'text/plain',
      headers: { ...headers, 'content-disposition': `attachment; filename="${original.name}"` },
    });
  });
  await page.route(`${filesUrl}**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const suffix = url.pathname.slice(new URL(filesUrl).pathname.length);
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (request.method() === 'GET' && !suffix) {
      const archived = url.searchParams.get('archived') === 'true';
      await route.fulfill({ json: { files: file?.archived === archived ? [file] : [] }, headers });
      return;
    }
    if (request.method() === 'POST' && (!suffix || suffix === `/${id}/revisions`)) {
      const version = suffix ? 2 : 1;
      const original = version === 1 ? originals[0] : originals[1];
      const sha256 = createHash('sha256').update(original.content).digest('hex');
      expect(request.postDataJSON()).toEqual({
        ...(version === 1 ? { name: original.name, kind: 'document' } : { expected_revision: 1 }),
        original_filename: original.name,
        size_bytes: original.content.length,
        sha256,
      });
      file ??= initial;
      const revision: SourceRevision = {
        id: `${id}-v${String(version)}`,
        file_id: id,
        revision: version,
        original_filename: original.name,
        mime_type: null,
        size_bytes: original.content.length,
        sha256,
        processing_state: 'pending',
        replacement_text: null,
        created_at: timestamp,
        updated_at: timestamp,
      };
      revisions.unshift(revision);
      const upload: SourceUpload = {
        file,
        revision,
        upload_url: `${storage}/put/${String(version)}`,
        expires_in: 300,
      };
      await route.fulfill({ status: 201, json: upload, headers });
      return;
    }
    if (!file) throw new Error('Mock source file has not been created');
    if (request.method() === 'GET' && suffix === `/${id}`) {
      await route.fulfill({ json: { file, revisions }, headers });
      return;
    }
    if (request.method() === 'POST' && suffix.endsWith('/complete')) {
      const revision = revisions[0];
      if (!revision) throw new Error('Missing pending revision');
      expect(suffix).toBe(`/${id}/revisions/${String(revision.revision)}/complete`);
      expect(bytes.has(revision.revision)).toBe(true);
      revision.mime_type = 'text/plain';
      revision.processing_state = 'stored';
      file = { ...file, current_revision: revision.revision };
      await route.fulfill({ json: revision, headers });
      return;
    }
    if (request.method() === 'GET' && suffix === `/${id}/revisions/1/download`) {
      await route.fulfill({ json: { download_url: `${storage}/get/1`, expires_in: 300 }, headers });
      return;
    }
    if (
      request.method() === 'POST' &&
      (suffix === `/${id}/archive` || suffix === `/${id}/restore`)
    ) {
      file = { ...file, archived: suffix.endsWith('/archive') };
      await route.fulfill({ json: file, headers });
      return;
    }
    throw new Error(`Unexpected asset request: ${request.method()} ${request.url()}`);
  });
  return { originals };
}

test.beforeEach(async ({ page }) => {
  await mockBrands(page);
});

test('adds, replaces, downloads the original, archives and restores through the asset library', async ({
  page,
}) => {
  const { originals } = await mockLibraryFlow(page);
  await page.goto(library);
  await expect(page.getByRole('heading', { name: 'No files yet' })).toBeVisible();
  const add = page.getByRole('button', { name: 'Add files or notes' }).first();
  await add.focus();
  await page.keyboard.press('Enter');
  const addDialog = page.getByRole('dialog', { name: 'Add files or notes' });
  await expect(addDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(addDialog).toBeHidden();
  await expect(add).toBeFocused();
  await add.click();
  await addDialog.getByLabel('Choose files').setInputFiles({
    name: originals[0].name,
    mimeType: 'text/plain',
    buffer: originals[0].content,
  });
  await addDialog.getByRole('button', { name: 'Add to library' }).click();
  await expect(addDialog).toBeHidden();

  const card = page.getByRole('list', { name: 'Files' });
  await expect(card).toContainText('v1');
  await card.getByRole('button', { name: `File details for ${initial.name}` }).click();
  const details = page.getByRole('dialog', { name: initial.name });
  await details.getByLabel('Replacement original (up to 20 MiB)').setInputFiles({
    name: originals[1].name,
    mimeType: 'text/plain',
    buffer: originals[1].content,
  });
  await details.getByRole('button', { name: 'Save new version' }).click();
  const history = details.getByRole('region', { name: 'Versions and file management' });
  await expect(history.getByRole('listitem').first()).toContainText(originals[1].name);
  const downloadEvent = page.waitForEvent('download');
  await history.getByRole('button', { name: 'Download v1' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe(originals[0].name);
  expect(await readFile(await download.path())).toEqual(originals[0].content);

  await details.getByRole('button', { name: 'Archive file' }).click();
  await expect(details).toBeHidden();
  await expect(add).toBeFocused();
  await expect(page.getByRole('heading', { name: 'No files yet' })).toBeVisible();
  await page.getByLabel('Collection').selectOption('archived');
  await expect(card).toContainText('v2');
  await card.getByRole('checkbox', { name: `Select ${initial.name}` }).check();
  await page.getByRole('button', { name: 'Restore selected' }).click();
  await expect(page.getByRole('heading', { name: 'No archived files' })).toBeVisible();
  await page.getByLabel('Collection').selectOption('');
  await expect(card).toContainText('v2');
});

for (const { name, width, height, columns } of [
  { name: 'desktop', width: 1280, height: 900, columns: 3 },
  { name: 'mobile', width: 390, height: 844, columns: 1 },
]) {
  test(`lays out the asset library at ${String(width)}px with visible keyboard focus`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const files = [
      makeFile(1, 'Brand guidelines.pdf', 'document'),
      makeFile(2, 'Studio entrance.jpg', 'photo'),
      makeFile(3, 'November campaign notes', 'note'),
    ];
    await page.route(`${filesUrl}?archived=false`, (route) =>
      route.fulfill({ json: { files }, headers }),
    );
    await page.goto(library);
    const cards = page.getByRole('list', { name: 'Files' });
    await expect(cards.getByRole('listitem')).toHaveCount(files.length);
    expect(
      await cards.evaluate(
        (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length,
      ),
    ).toBe(columns);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );

    const screenshotDir = process.env.MI023_SCREENSHOT_DIR;
    if (screenshotDir) {
      await page.screenshot({
        path: resolve(screenshotDir, `asset-library-${name}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }

    const search = page.getByRole('searchbox', { name: 'Search files and notes' });
    await page.getByRole('button', { name: 'Logos, colours & fonts' }).focus();
    await page.keyboard.press('Tab');
    await expect(search).toBeFocused();
    await expect(search).toHaveCSS('outline-width', '3px');
    await page.keyboard.type('BRAND');
    await expect(cards.getByRole('listitem')).toHaveCount(1);
    await expect(search).toBeFocused();
  });

  test(`renders the signed photo in the library and File details on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const photo = makeFile(2, 'Studio entrance.png', 'photo');
    const files = [photo, makeFile(1, 'Brand guidelines.pdf', 'document')];
    const getLinkCount = await mockPhotoPreview(page, photo, 1);
    await page.route(`${filesUrl}?archived=false`, (route) =>
      route.fulfill({ json: { files }, headers }),
    );
    await page.goto(library);

    const cards = page.getByRole('list', { name: 'Files' });
    const photoCard = cards.getByRole('listitem').filter({ hasText: photo.name });
    await photoCard.getByRole('heading', { name: photo.name }).scrollIntoViewIfNeeded();
    const thumbnail = photoCard.getByRole('img', { name: photo.name });
    await expect(thumbnail).toBeVisible();
    await expect(thumbnail).toHaveJSProperty('naturalWidth', 24);
    await expect(thumbnail).toHaveCSS('object-fit', 'cover');
    await expect(thumbnail.locator('..')).toHaveCSS('height', '176px');
    await expect(cards.getByText('PDF', { exact: true })).toBeVisible();
    await expect(cards.getByRole('img')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );

    const screenshots = process.env.MI077_SCREENSHOT_DIR;
    if (screenshots) {
      await page.evaluate(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      await page.screenshot({
        path: resolve(screenshots, `asset-library-${name}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }

    await photoCard.getByRole('button', { name: `File details for ${photo.name}` }).click();
    const dialog = page.getByRole('dialog', { name: photo.name });
    const preview = dialog.getByRole('img', { name: photo.name });
    await expect(preview).toBeVisible();
    await expect(preview).toHaveJSProperty('naturalWidth', 24);
    await expect(preview).toHaveCSS('object-fit', 'contain');
    expect(getLinkCount()).toBe(1);
    if (screenshots) {
      await expect(
        dialog.getByText('No AI description is available for this version yet.'),
      ).toBeVisible();
      await page.screenshot({
        path: resolve(screenshots, `file-details-${name}.png`),
        animations: 'disabled',
      });
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(
      photoCard.getByRole('button', { name: `File details for ${photo.name}` }),
    ).toBeFocused();
  });
}
