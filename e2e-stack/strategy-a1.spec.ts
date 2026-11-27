import { expect, test } from '@playwright/test';
import { unwrap } from '../src/api/client';
import { getStrategyQuestions } from '../src/api/strategy';
import { gapLabel } from '../src/features/strategy/review';
import { thumbnailPng } from '../e2e/fixtures';
import { apiClient, createTestBrand, fillSections, sampleAnswer } from './strategy-helpers';

test('A1: fill, prove with a fact, defer, review, publish v1, edit, publish v2; versions stay fixed and brands apart', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const client = apiClient();
  const { sections } = await getStrategyQuestions(client);
  const questions = sections.flatMap((section) => section.questions);
  const category = questions.find((question) => question.id === '1.1');
  const channel = questions
    .find((question) => question.id === '5.4')
    ?.fields.find((field) => field.kind === 'choice');
  if (!category || channel?.kind !== 'choice' || !channel.options[0])
    throw new Error('Missing A1 catalog fields');
  const firstOption = channel.options[0];
  const categoryText = sampleAnswer(category)['s1.category.name'];
  if (typeof categoryText !== 'string') throw new Error('Missing category sample');
  const brand = await createTestBrand(client, 'A1');
  // 4.3 is answered in the UI below, with this confirmed fact.
  const proofFact = 'Trusted by 120 studios in 2026.';
  const params = { path: { brandId: brand.id } };
  const added = await unwrap(
    client.POST('/brands/{brandId}/facts', {
      params,
      body: { statement: proofFact, type: 'number', public_use: 'yes' },
    }),
  );
  await unwrap(
    client.POST('/brands/{brandId}/facts/{factId}/confirm', {
      params: { path: { brandId: brand.id, factId: added.id } },
      body: { expected_revision: added.revision },
    }),
  );
  await fillSections(client, brand.id, ['s1', 's2', 's4', 's5', 's6', 's7'], ['4.3', '6.2', '7.2']);
  const home = `/b/${brand.slug}/brand-strategy`;
  const block = (id: string) => page.locator(`[id="question-${id}"]`);

  await test.step('Fill brand basics in the UI', async () => {
    await page.goto(`${home}/basics`);
    await block('B1')
      .getByRole('textbox', { name: /Brand name/ })
      .fill('A1 Studio');
    await block('B1').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('B1')).toContainText('Answered');
    await block('B2')
      .getByRole('textbox', { name: /What you do and for whom/ })
      .fill('We help busy founders plan their marketing.');
    await block('B2').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('B2')).toContainText('Answered');
    await block('B3')
      .getByRole('button', { name: 'Add to Products or services', exact: true })
      .click();
    const row = block('B3').getByRole('group', { name: 'Products or services 1', exact: true });
    await row.getByRole('textbox', { name: /^Name/ }).fill('Strategy sprint');
    await row.getByRole('textbox', { name: /Short description/ }).fill('A two-week marketing plan');
    await row.getByRole('combobox', { name: /Status/ }).selectOption({ label: 'Live' });
    await block('B3').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('B3')).toContainText('Answered');
  });

  await test.step('Fill audience groups, per-group references and text lists in the UI', async () => {
    await page.goto(`${home}/s3`);
    for (const [index, name, description] of [
      [1, 'Busy founders', 'Founders without a marketing team'],
      [2, 'Studio managers', 'Managers who run small studios'],
    ] as const) {
      await block('3.1')
        .getByRole('button', { name: 'Add to Audience groups', exact: true })
        .click();
      const row = block('3.1').getByRole('group', {
        name: `Audience groups ${String(index)}`,
        exact: true,
      });
      await row.getByRole('textbox', { name: /^Name/ }).fill(name);
      await row.getByRole('textbox', { name: /Description/ }).fill(description);
    }
    await block('3.1').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('3.1')).toContainText('Answered');
    for (const [name, problem] of [
      ['Busy founders', 'No time to plan posts'],
      ['Studio managers', 'Too many tools to juggle'],
    ] as const) {
      await block('3.2')
        .getByRole('group', { name: `For ${name}`, exact: true })
        .getByRole('textbox', { name: /Problem/ })
        .fill(problem);
    }
    await block('3.2').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('3.2')).toContainText('Answered');
    for (const [name, objection] of [
      ['Busy founders', 'Too expensive'],
      ['Studio managers', 'Not sure it works'],
    ] as const) {
      await block('3.3')
        .getByRole('group', { name: `For ${name}`, exact: true })
        .getByRole('textbox', { name: 'Objections 1', exact: true })
        .fill(objection);
    }
    await block('3.3').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('3.3')).toContainText('Answered');
  });

  await test.step('Answer 4.3 with the confirmed fact in the UI', async () => {
    await page.goto(`${home}/s4`);
    const row = block('4.3').getByRole('group', { name: 'Evidence 1', exact: true });
    await row
      .getByRole('combobox', { name: /Fact/ })
      .selectOption({ label: `${proofFact} · Yes, publicly` });
    await expect(row.getByRole('textbox', { name: /Statement/ })).toHaveValue(proofFact);
    await row.getByRole('textbox', { name: /Statement/ }).fill('120 studios trust us');
    await block('4.3').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('4.3')).toContainText('Answered');
  });

  await test.step('Answer 6.2 by uploading a logo in place in the UI', async () => {
    await page.goto(`${home}/s6`);
    const row = block('6.2').getByRole('group', { name: 'Logos 1', exact: true });
    await row.getByRole('button', { name: 'Upload a logo', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Upload a logo', exact: true });
    await dialog
      .getByLabel('Choose files')
      .setInputFiles({ name: 'a1-logo.png', mimeType: 'image/png', buffer: thumbnailPng });
    await dialog.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(row.getByRole('combobox', { name: /Logo file/ })).toHaveValue(/.+/);
    await expect(
      row.getByRole('combobox', { name: /Logo file/ }).locator('option:checked'),
    ).toHaveText('a1-logo.png');
    await row.getByRole('combobox', { name: /Variant/ }).selectOption({ label: 'Primary' });
    await block('6.2').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('6.2')).toContainText('Answered');
  });

  await test.step('Defer campaigns and review all seven sections in the UI', async () => {
    await page.goto(`${home}/s7`);
    await block('7.2').getByRole('button', { name: 'Decide later', exact: true }).click();
    await expect(block('7.2')).toContainText('Left for later');
    for (const section of sections.filter((section) => section.id !== 'basics')) {
      await page.goto(`${home}/${section.id}`);
      await page.getByRole('button', { name: 'Mark section reviewed', exact: true }).click();
      await expect(
        page.getByRole('button', {
          name: section.id === 's7' ? 'Reviewed with gaps' : 'Section reviewed',
          exact: true,
        }),
      ).toBeDisabled();
    }
  });

  await test.step('Publish v1 in the UI', async () => {
    await page.goto(home);
    await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
    await expect(page.locator('summary')).toContainText('7 of 7 sections reviewed');
    await page.getByRole('button', { name: 'Publish v1', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Publish v1?', exact: true })
      .getByRole('button', { name: 'Publish v1', exact: true })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Published v1.' })).toBeVisible();
    await expect(page.getByText('Latest: v1', { exact: false })).toBeVisible();
    await expect(page.getByText('No changes since v1', { exact: true })).toBeVisible();
    const versions = page.getByRole('list', { name: 'Published versions', exact: true });
    await expect(versions.getByRole('listitem')).toHaveCount(1);
    await expect(
      versions
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: 'v1', exact: true }) }),
    ).toContainText(gapLabel(1));
  });

  await page.getByRole('link', { name: 'v1', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Strategy v1', exact: true })).toBeVisible();
  await expect(block('B1')).toContainText('A1 Studio');
  await expect(block('B3')).toContainText('Strategy sprint');
  await expect(block('B3')).toContainText('Live');
  await expect(block('3.2')).toContainText('Busy founders');
  await expect(block('3.2')).toContainText('No time to plan posts');
  await expect(block('5.4').getByText(firstOption.label, { exact: true })).toBeVisible();
  if (firstOption.value !== firstOption.label)
    await expect(block('5.4').getByText(firstOption.value, { exact: true })).toHaveCount(0);
  await expect(block('7.2')).toContainText('Left for later');
  await expect(block('6.2')).toContainText('Answered');
  await expect(block('6.2')).toContainText('a1-logo.png');
  const v1Files = page
    .getByRole('region', { name: 'Files in this version', exact: true })
    .getByRole('listitem');
  await expect(v1Files).toHaveCount(1);
  await expect(v1Files).toContainText('a1-logo.png');
  await expect(block('4.3')).toContainText('Answered');
  await expect(block('4.3')).toContainText('120 studios trust us');
  await expect(block('4.3')).toContainText(proofFact);
  const v1Facts = page
    .getByRole('region', { name: 'Facts in this version', exact: true })
    .getByRole('listitem');
  await expect(v1Facts).toHaveCount(1);
  await expect(v1Facts).toContainText(proofFact);
  await expect(block('1.1')).toContainText(categoryText);
  await block('6.2').scrollIntoViewIfNeeded();
  await expect(block('6.2').getByRole('img', { name: 'a1-logo.png' })).toBeVisible();
  await v1Files.scrollIntoViewIfNeeded();
  await expect(v1Files.getByRole('img', { name: 'a1-logo.png' })).toBeVisible();
  const v1Text = await page.locator('main').textContent();

  await test.step('Edit category and answer the deferred campaign in the UI', async () => {
    await page.goto(`${home}/s1`);
    await block('1.1')
      .getByRole('textbox', { name: /Category/ })
      .fill('Boutique fitness studios');
    await block('1.1').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('1.1').getByRole('status')).toHaveText('Saved');
    await expect(block('1.1')).toContainText('Answered');
    await expect(
      page.getByRole('button', { name: 'Mark section reviewed', exact: true }),
    ).toBeEnabled();
    await page.goto(`${home}/s7`);
    await block('7.2').getByRole('button', { name: 'Add to Campaigns', exact: true }).click();
    const row = block('7.2').getByRole('group', { name: 'Campaigns 1', exact: true });
    await row.getByRole('textbox', { name: /^Name/ }).fill('Spring launch');
    await row
      .getByRole('combobox', { name: /Objective/ })
      .selectOption({ label: 'Statement (4.1)' });
    await block('7.2').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(block('7.2')).toContainText('Answered');
  });

  await test.step('Only the edited sections need another review', async () => {
    await page.goto(home);
    for (const section of sections.filter((section) => section.id !== 'basics')) {
      const card = page.locator(`ol > li > a[href$="/${section.id}"]`);
      const status = ['s1', 's7'].includes(section.id) ? 'Ready to review' : 'Reviewed';
      await expect(card.getByText(status, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('Changes since v1', { exact: true })).toBeVisible();
    await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
    await expect(page.locator('summary')).toContainText('5 of 7 sections reviewed');
    const blockers = page.locator('#publish-blockers > li');
    await expect(blockers).toHaveCount(2);
    for (const [index, id] of ['s1', 's7'].entries()) {
      await expect(blockers.nth(index)).toContainText('isn’t reviewed yet');
      await expect(blockers.nth(index).getByRole('link')).toHaveAttribute('href', `${home}/${id}`);
    }
    await expect(page.getByRole('button', { name: 'Publish v2', exact: true })).toBeDisabled();
  });

  await test.step('Re-review and publish v2 in the UI', async () => {
    for (const id of ['s1', 's7']) {
      await page.goto(`${home}/${id}`);
      await page.getByRole('button', { name: 'Mark section reviewed', exact: true }).click();
      await expect(
        page.getByRole('button', { name: 'Section reviewed', exact: true }),
      ).toBeDisabled();
    }
    await page.goto(home);
    await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
    await page.getByRole('button', { name: 'Publish v2', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Publish v2?', exact: true })
      .getByRole('button', { name: 'Publish v2', exact: true })
      .click();
    await expect(page.getByRole('status').filter({ hasText: 'Published v2.' })).toBeVisible();
    await expect(page.getByText('Latest: v2', { exact: false })).toBeVisible();
    await expect(page.getByText('No changes since v2', { exact: true })).toBeVisible();
    const versions = page.getByRole('list', { name: 'Published versions', exact: true });
    await expect(versions.getByRole('link')).toHaveText(['v2', 'v1']);
    await expect(versions.getByRole('listitem').nth(0)).toContainText(gapLabel(0));
    await expect(versions.getByRole('listitem').nth(1)).toContainText(gapLabel(1));
  });

  await test.step('Read both fixed versions', async () => {
    await page.getByRole('link', { name: 'v2', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Strategy v2', exact: true })).toBeVisible();
    await expect(block('1.1')).toContainText('Boutique fitness studios');
    await expect(block('7.2')).toContainText('Answered');
    await expect(block('7.2')).toContainText('Spring launch');
    await expect(block('7.2')).toContainText('Statement (4.1)');
    await expect(block('4.3')).toContainText(proofFact);
    await expect(block('6.2')).toContainText('a1-logo.png');
    const v2Files = page
      .getByRole('region', { name: 'Files in this version', exact: true })
      .getByRole('listitem');
    await expect(v2Files).toHaveCount(1);
    await expect(v2Files).toContainText('a1-logo.png');
    await expect(
      page.getByRole('region', { name: 'Facts in this version', exact: true }),
    ).toContainText(proofFact);
    await page.goto(`${home}/versions/1`);
    await expect(page.getByRole('heading', { name: 'Strategy v1', exact: true })).toBeVisible();
    await block('6.2').scrollIntoViewIfNeeded();
    await expect(block('6.2').getByRole('img', { name: 'a1-logo.png' })).toBeVisible();
    await v1Files.scrollIntoViewIfNeeded();
    await expect(v1Files.getByRole('img', { name: 'a1-logo.png' })).toBeVisible();
    expect(await page.locator('main').textContent()).toBe(v1Text);
    await expect(block('1.1')).not.toContainText('Boutique fitness studios');
    await expect(block('7.2')).toContainText('Left for later');
  });

  await test.step('Keep another brand’s draft, reviews and versions separate', async () => {
    const other = await createTestBrand(client, 'A1 other');
    const otherHome = `/b/${other.slug}/brand-strategy`;
    await page.goto(otherHome);
    await expect(page.getByText('Not published yet', { exact: true })).toBeVisible();
    await page.locator('summary').filter({ hasText: 'Review & publish' }).click();
    await expect(page.locator('summary')).toContainText('0 of 7 sections reviewed');
    await expect(
      page.getByText('No published versions yet. Your first publish creates v1.', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('ol > li > a')).toHaveCount(7);
    for (const card of await page.locator('ol > li > a').all())
      await expect(card).not.toContainText('Reviewed');
    await page.goto(`${otherHome}/s3`);
    await expect(page.getByRole('heading', { name: 'Target audience', exact: true })).toBeVisible();
    await expect(page.locator('main')).not.toContainText('Busy founders');
    await page.goto(`${otherHome}/basics`);
    await expect(block('B1').getByRole('textbox', { name: /Brand name/ })).toHaveValue('');
    for (const number of [1, 2]) {
      await page.goto(`${otherHome}/versions/${String(number)}`);
      await expect(
        page.getByRole('heading', { name: 'Page not found', exact: true }),
      ).toBeVisible();
    }
  });
});
