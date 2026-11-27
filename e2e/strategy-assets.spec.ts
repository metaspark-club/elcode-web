import { expect, test, type Page } from '@playwright/test';
import type { SourceFile } from '../src/api/assets';
import { mockBrands, mockStrategy } from './mock-api';

const brandId = '019a8f00-0000-7000-8000-000000000001';
const logo: SourceFile = {
  id: '019a8f00-0000-7000-8000-000000000091',
  brand_id: brandId,
  name: 'Brand logo.png',
  kind: 'photo',
  archived: false,
  current_revision: 2,
  created_at: '2026-11-28T00:00:00Z',
  updated_at: '2026-11-28T00:00:00Z',
};
const font: SourceFile = {
  ...logo,
  id: '019a8f00-0000-7000-8000-000000000092',
  name: 'Brand.ttf',
  kind: 'font',
};
const home = '/b/el-os/brand-strategy';
const logos = (page: Page) => page.locator('[id="question-6.2"]');
async function setup(page: Page) {
  const files = [{ ...logo }, { ...font }];
  await mockBrands(page);
  const options = { answers: 'deferred' as const, files };
  const answers = await mockStrategy(page, options);
  return { files, answers };
}
async function answerLogo(page: Page) {
  await page.goto(`${home}/s6`);
  const row = logos(page).getByRole('group', { name: 'Logos 1', exact: true });
  await row.getByRole('combobox', { name: /Logo file/ }).selectOption({ label: logo.name });
  await row.getByRole('combobox', { name: /Variant/ }).selectOption({ label: 'Primary' });
  await row.scrollIntoViewIfNeeded();
  await expect(row.getByRole('img', { name: logo.name })).toBeVisible();
  await logos(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(logos(page)).toContainText('Answered');
}
test('answers 6.2 with a logo, publishes and shows the logo on the version page', async ({
  page,
}) => {
  await setup(page);
  await answerLogo(page);
  for (let number = 1; number <= 7; number++) {
    await page.goto(`${home}/s${String(number)}`);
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
  await expect(logos(page)).toContainText(logo.name);
  await logos(page).scrollIntoViewIfNeeded();
  await expect(logos(page).getByRole('img', { name: logo.name })).toBeVisible();
  const files = page.getByRole('region', { name: 'Files in this version' });
  await files.scrollIntoViewIfNeeded();
  await expect(files.getByRole('listitem')).toHaveCount(1);
  await expect(files).toContainText('1 file');
  await expect(files).toContainText('Image · PNG · Version 2');
  await expect(files.getByRole('img', { name: logo.name })).toBeVisible();
});
test('stops saving 6.2 while its logo is archived and names the file', async ({ page }) => {
  const { files } = await setup(page);
  await answerLogo(page);
  const file = files[0];
  if (!file) throw new Error('Missing logo');
  file.archived = true;
  await page.reload();
  const picker = logos(page).getByRole('combobox', { name: /Logo file/ });
  await expect(picker).toHaveValue(logo.id);
  await expect(picker.locator('option:checked')).toHaveText(`${logo.name} · Archived`);
  await expect(logos(page)).toContainText('This file is archived');
  await expect(logos(page).getByRole('link', { name: 'Open in Asset library' })).toHaveAttribute(
    'href',
    `/b/el-os/asset-library?asset=${logo.id}&collection=archived`,
  );
  let saves = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT') saves++;
  });
  await logos(page)
    .getByRole('combobox', { name: /Variant/ })
    .selectOption({ label: 'Icon' });
  for (const action of ['Save', 'Decide later']) {
    await logos(page).getByRole('button', { name: action, exact: true }).click();
    await expect(logos(page).getByRole('alert')).toContainText(`“${logo.name}” is archived.`);
    await expect(picker).toBeFocused();
    expect(saves).toBe(0);
  }
});
test('summarises logos, colours and fonts in the asset library and links to section 6', async ({
  page,
}) => {
  const { answers } = await setup(page);
  await answerLogo(page);
  answers.set('6.3', {
    question_id: '6.3',
    revision: 1,
    state: 'answered',
    updated_at: null,
    value: { 's6.colours': [{ id: 'colour', name: 'Ink', hex: '#123456', role: 'primary' }] },
  });
  answers.set('6.4', {
    question_id: '6.4',
    revision: 1,
    state: 'answered',
    updated_at: null,
    value: { 's6.fonts': [{ id: 'font', family: 'Brand Sans', role: 'body', asset_id: font.id }] },
  });
  await page.goto('/b/el-os/asset-library?tab=identity');
  await page.getByRole('region', { name: 'Logos', exact: true }).scrollIntoViewIfNeeded();
  for (const label of ['Logos', 'Brand colours', 'Brand fonts'])
    await expect(page.getByRole('region', { name: label, exact: true })).toContainText('Answered');
  await expect(
    page.getByRole('region', { name: 'Logos', exact: true }).getByRole('img', { name: logo.name }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Brand colours' })).toContainText('#123456');
  await expect(page.getByRole('region', { name: 'Brand fonts' })).toContainText('Brand Sans');
  await expect(page.getByRole('region', { name: 'Brand fonts' })).toContainText(font.name);
  await expect(page.getByRole('region', { name: 'Brand fonts' }).getByRole('img')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Edit visual identity' })).toHaveAttribute(
    'href',
    `${home}/s6`,
  );
  await page.getByRole('link', { name: 'Edit logos', exact: true }).click();
  await expect(page).toHaveURL(`${home}/s6#question-6.2`);
  await expect(logos(page)).toBeFocused();
});
test('fits the 6.2 picker and the identity view at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setup(page);
  await answerLogo(page);
  await expect(logos(page).getByRole('combobox', { name: /Logo file/ })).toBeVisible();
  await expect(logos(page).getByRole('button', { name: 'Upload a logo' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto('/b/el-os/asset-library?tab=identity');
  await page.getByRole('region', { name: 'Logos', exact: true }).scrollIntoViewIfNeeded();
  await expect(
    page.getByRole('region', { name: 'Logos', exact: true }).getByRole('img', { name: logo.name }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit visual identity' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Edit brand fonts' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
