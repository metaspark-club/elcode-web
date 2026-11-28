import { expect, test } from '@playwright/test';
import { unwrap } from '../src/api/client';
import { getSourceUsage } from '../src/api/sourceUsage';
import {
  assetLibraryFilePath,
  assetLibraryPath,
  brandPath,
  intelligencePath,
} from '../src/app/routes';
import { replacementPng, thumbnailPng } from '../e2e/fixtures';
import { apiClient, createTestBrand } from './strategy-helpers';

test('A3: upload, decide usage, replace, archive and restore; brands apart', async ({ page }) => {
  test.setTimeout(180_000);
  const client = apiClient();
  const { a, b } = await test.step('Set up two brands through the API', async () => ({
    a: await createTestBrand(client, 'A3'),
    b: await createTestBrand(client, 'A3 other'),
  }));
  const library = brandPath(a.slug, assetLibraryPath);
  const intelligence = brandPath(a.slug, intelligencePath);
  const cards = page.getByRole('list', { name: 'Files', exact: true });
  const queue = page.getByRole('region', { name: 'File usage to review' });
  const photoName = 'a3-team.png';
  const documentName = 'a3-guide.txt';
  const photoDialog = page.getByRole('dialog', { name: `Review usage: ${photoName}`, exact: true });
  const details = page.getByRole('dialog', { name: photoName, exact: true });

  const { photoId, documentId } =
    await test.step('Upload a document and photo in the library UI', async () => {
      await page.goto(library);
      const add = page.getByRole('dialog', { name: 'Add files or notes', exact: true });
      // One material type applies to a whole batch, so each kind is its own upload.
      for (const { kind, file } of [
        {
          kind: 'document',
          file: {
            name: documentName,
            mimeType: 'text/plain',
            buffer: Buffer.from('Group sessions are available.'),
          },
        },
        { kind: 'photo', file: { name: photoName, mimeType: 'image/png', buffer: thumbnailPng } },
      ]) {
        await page.getByRole('button', { name: 'Add files or notes', exact: true }).first().click();
        await add.getByLabel('Material type').selectOption(kind);
        await add.getByLabel('Choose files').setInputFiles(file);
        await add.getByRole('button', { name: 'Add to library', exact: true }).click();
        await expect(add).toBeHidden();
      }
      for (const name of [documentName, photoName]) {
        const card = cards
          .getByRole('listitem')
          .filter({ has: page.getByRole('heading', { name, exact: true }) });
        await expect(card).toContainText('v1');
      }
      const { files } = await unwrap(
        client.GET('/brands/{brandId}/files', {
          params: { path: { brandId: a.id } },
        }),
      );
      const photo = files.find((file) => file.name === photoName);
      const document = files.find((file) => file.name === documentName);
      expect(files).toHaveLength(2);
      if (!photo || !document) throw new Error('Both A3 uploads must be in the library');
      expect(photo.kind).toBe('photo');
      expect(document.kind).toBe('document');
      return { photoId: photo.id, documentId: document.id };
    });

  await test.step('Refuse unknown consent, then record both usage decisions in the review queue', async () => {
    await page.goto(intelligence);
    await page.getByRole('button', { name: 'Review queue', exact: true }).click();
    await expect(page.getByText('2 sources', { exact: true })).toBeVisible();
    await expect(queue.getByRole('listitem')).toHaveCount(2);
    await queue.getByRole('button', { name: `Review usage for ${photoName}`, exact: true }).click();
    await photoDialog.getByLabel('Usage decision', { exact: true }).selectOption('use_in_posts');
    await photoDialog.getByLabel('Rights confirmed').check();
    await photoDialog.getByLabel('Are people present?').selectOption('yes');
    const consent = photoDialog.getByLabel('Do we have permission to show them?');
    await consent.selectOption('unknown');
    await photoDialog.getByRole('button', { name: 'Save usage decision', exact: true }).click();
    await expect(photoDialog).toBeVisible();
    await expect(consent).toHaveAccessibleDescription(/Confirm consent/);
    expect((await getSourceUsage(client, a.id, photoId, 1)).usage).toBeNull();
    await consent.selectOption('yes');
    await photoDialog.getByRole('button', { name: 'Save usage decision', exact: true }).click();
    await expect(photoDialog).toBeHidden();
    await expect(queue.getByRole('listitem')).toHaveCount(1);
    await queue
      .getByRole('button', { name: `Review usage for ${documentName}`, exact: true })
      .click();
    const documentDialog = page.getByRole('dialog', {
      name: `Review usage: ${documentName}`,
      exact: true,
    });
    await documentDialog
      .getByLabel('Usage decision', { exact: true })
      .selectOption('reference_only');
    await documentDialog.getByRole('button', { name: 'Save usage decision', exact: true }).click();
    await expect(documentDialog).toBeHidden();
    await expect(
      queue.getByRole('heading', { name: 'No files need usage review', exact: true }),
    ).toBeVisible();
    expect((await getSourceUsage(client, a.id, documentId, 1)).usage?.decision).toBe(
      'reference_only',
    );
  });

  await test.step('Replace the photo and keep the old decision on v1', async () => {
    await page.goto(library);
    await cards.getByRole('button', { name: `File details for ${photoName}`, exact: true }).click();
    await details.getByLabel('Replacement original (up to 20 MiB)').setInputFiles({
      name: 'a3-team-v2.png',
      mimeType: 'image/png',
      buffer: replacementPng,
    });
    await details.getByRole('button', { name: 'Save new version', exact: true }).click();
    const history = details.getByRole('region', { name: 'Versions and file management' });
    await expect(history.getByRole('listitem')).toHaveCount(2);
    await expect(history.getByRole('listitem').nth(0)).toContainText('v2');
    await expect(history.getByRole('listitem').nth(1)).toContainText('v1');
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
    await page.goto(intelligence);
    await expect(queue.getByRole('listitem')).toHaveCount(1);
    await queue.getByRole('button', { name: `Review usage for ${photoName}`, exact: true }).click();
    await expect(photoDialog.getByLabel('Usage decision', { exact: true })).toHaveValue('');
    expect((await getSourceUsage(client, a.id, photoId, 1)).usage?.decision).toBe('use_in_posts');
    expect((await getSourceUsage(client, a.id, photoId, 2)).usage).toBeNull();
    await page.keyboard.press('Escape');
    await expect(photoDialog).toBeHidden();
  });

  await test.step('Archive the photo, then restore it to the library and queue', async () => {
    await page.goto(library);
    await cards.getByRole('button', { name: `File details for ${photoName}`, exact: true }).click();
    await details.getByRole('button', { name: 'Archive file', exact: true }).click();
    await expect(details).toBeHidden();
    await expect(cards.getByRole('heading', { name: photoName, exact: true })).toHaveCount(0);
    await expect(cards.getByRole('heading', { name: documentName, exact: true })).toBeVisible();
    await page.getByLabel('Collection').selectOption('archived');
    await expect(cards.getByRole('heading', { name: photoName, exact: true })).toBeVisible();
    await page.goto(intelligence);
    await expect(
      queue.getByRole('heading', { name: 'No files need usage review', exact: true }),
    ).toBeVisible();
    await page.goto(library);
    await page.getByLabel('Collection').selectOption('archived');
    await cards.getByRole('checkbox', { name: `Select ${photoName}`, exact: true }).check();
    await page.getByRole('button', { name: 'Restore selected', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'No archived files', exact: true }),
    ).toBeVisible();
    await page.getByLabel('Collection').selectOption('');
    await expect(cards.getByRole('heading', { name: photoName, exact: true })).toBeVisible();
    await page.goto(intelligence);
    await expect(queue.getByRole('listitem')).toHaveCount(1);
    await expect(
      queue.getByRole('button', { name: `Review usage for ${photoName}`, exact: true }),
    ).toBeVisible();
  });

  await test.step('Keep the other brand’s library, queue and file details separate', async () => {
    await page.goto(brandPath(b.slug, assetLibraryPath));
    await expect(page.getByRole('heading', { name: 'No files yet', exact: true })).toBeVisible();
    await page.goto(brandPath(b.slug, intelligencePath));
    await expect(
      queue.getByRole('heading', { name: 'No files need usage review', exact: true }),
    ).toBeVisible();
    // A link to brand A's file opens brand B's library filtered to a file B doesn't have.
    await page.goto(assetLibraryFilePath(b.slug, photoId, false));
    await expect(
      page.getByRole('heading', { name: 'No matching files', exact: true }),
    ).toBeVisible();
    await expect(details).toHaveCount(0);
    const result = await client.GET('/brands/{brandId}/files/{fileId}', {
      params: { path: { brandId: b.id, fileId: photoId } },
    });
    expect(result.response.status).toBe(404);
  });
});
