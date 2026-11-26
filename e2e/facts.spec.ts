import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { CreateFact, EditFact, Fact } from '../src/api/facts';
import { mockBrands } from './mock-api';

const brandId = '019a8f00-0000-7000-8000-000000000001';
const brandFacts = `http://localhost:3000/brands/${brandId}/facts`;
const screenPath = '/b/el-os/intelligence?tab=evidence';
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
  'access-control-allow-headers': 'content-type',
};
const timestamp = '2026-11-24T00:00:00Z';
const draft: Fact = {
  id: '019a8f00-0000-7000-8000-000000000031',
  brand_id: brandId,
  statement: 'The front desk opens at 6 am on weekdays.',
  type: 'policy',
  source: 'user_statement',
  evidence_id: null,
  needs_recheck: false,
  status: 'unconfirmed',
  public_use: 'internal',
  condition: null,
  valid_from: null,
  valid_to: null,
  support_level: 'stated',
  linked_fields: [],
  revision: 1,
  created_at: timestamp,
  updated_at: timestamp,
  eligible_now: false,
  in_conflict: false,
};

test.beforeEach(async ({ page }) => {
  await mockBrands(page);
  await page.route('http://localhost:3000/brands/*/files?archived=*', (route) =>
    route.fulfill({ json: { files: [] }, headers }),
  );
  await page.route('http://localhost:3000/brands/*/evidence?status=proposed', (route) =>
    route.fulfill({ json: { items: [], next_cursor: null }, headers }),
  );
  await page.route('http://localhost:3000/brands/*/review-queue/files', (route) =>
    route.fulfill({ json: { files: [] }, headers }),
  );
});

test('adds, confirms and edits a fact through Evidence & facts', async ({ page }) => {
  // Confirming with a public use saves that use as revision 2, then confirms it.
  const withUse = {
    ...draft,
    revision: 2,
    public_use: 'conditional',
    condition: 'On weekdays only.',
  } satisfies Fact;
  const confirmed = { ...withUse, revision: 3, status: 'confirmed' } satisfies Fact;
  // A new statement needs confirming again.
  const edited = {
    ...confirmed,
    revision: 4,
    status: 'unconfirmed',
    statement: 'The front desk opens at 7 am on weekdays.',
  } satisfies Fact;
  let fact: Fact | undefined;
  await page.route(`${brandFacts}**`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (request.method() === 'GET' && request.url() === brandFacts) {
      await route.fulfill({ json: { facts: fact ? [fact] : [] }, headers });
      return;
    }
    const body: unknown = request.postDataJSON();
    if (request.method() === 'POST' && request.url() === brandFacts) {
      const expected: CreateFact = {
        statement: draft.statement,
        type: draft.type,
        support_level: draft.support_level,
        valid_from: null,
        valid_to: null,
      };
      expect(body).toEqual(expected);
      fact = draft;
      await route.fulfill({ status: 201, json: fact, headers });
      return;
    }
    if (request.method() === 'POST' && request.url() === `${brandFacts}/${draft.id}/confirm`) {
      expect(body).toEqual({ expected_revision: 2 });
      fact = confirmed;
      await route.fulfill({ json: fact, headers });
      return;
    }
    if (request.method() === 'PUT' && fact?.revision === 1) {
      const expected: EditFact = {
        expected_revision: 1,
        statement: draft.statement,
        type: draft.type,
        public_use: 'conditional',
        condition: withUse.condition,
        valid_from: null,
        valid_to: null,
      };
      expect(body).toEqual(expected);
      fact = withUse;
      await route.fulfill({ json: fact, headers });
      return;
    }
    if (request.method() === 'PUT' && request.url() === `${brandFacts}/${draft.id}`) {
      const expected: EditFact = {
        expected_revision: 3,
        statement: edited.statement,
        type: edited.type,
        public_use: edited.public_use,
        condition: edited.condition,
        support_level: edited.support_level,
        valid_from: null,
        valid_to: null,
      };
      expect(body).toEqual(expected);
      fact = edited;
      await route.fulfill({ json: fact, headers });
      return;
    }
    throw new Error(`Unexpected facts request: ${request.method()} ${request.url()}`);
  });
  await page.goto('/b/el-os/intelligence');
  await page.getByRole('button', { name: 'Evidence & facts', pressed: false }).click();
  await expect(page).toHaveURL(new URL(screenPath, page.url()).href);
  await expect(page.getByRole('heading', { name: 'No facts yet' })).toBeVisible();
  const add = page.getByRole('button', { name: 'Add fact' });
  await add.click();
  const addDialog = page.getByRole('dialog', { name: 'Add fact' });
  const statement = addDialog.getByLabel('Statement');
  await expect(statement).toBeFocused();
  await statement.fill(draft.statement);
  await page.keyboard.press('Escape');
  await page
    .getByRole('dialog', { name: 'Discard unsaved changes?' })
    .getByRole('button', { name: 'Keep editing' })
    .click();
  await expect(statement).toHaveValue(draft.statement);
  await addDialog.getByLabel('Type').selectOption(draft.type);
  await addDialog.getByRole('button', { name: 'Add fact' }).click();
  const row = page.getByRole('row', { name: /opens at 6 am/ });
  await expect(row).toContainText('Internal only');
  await expect(page.getByRole('heading', { name: 'Intelligence', level: 1 })).toBeFocused();
  await row.getByRole('button', { name: 'Confirm' }).click();
  const confirm = page.getByRole('dialog', { name: 'Confirm fact' });
  await expect(confirm.getByLabel('Public use')).toHaveValue('');
  await confirm.getByLabel('Public use').selectOption('conditional');
  await confirm.getByLabel('Condition for public use').fill('On weekdays only.');
  await confirm.getByRole('button', { name: 'Confirm' }).click();
  await expect(row).toContainText('Confirmed');
  await expect(row).toContainText('On weekdays only.');
  await row.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit fact' });
  await expect(edit.getByLabel('Condition for public use')).toHaveValue('On weekdays only.');
  await edit.getByLabel('Statement').fill(edited.statement);
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('row', { name: /opens at 7 am/ })).toContainText('Unconfirmed');
  await page.reload();
  await expect(page.getByText(edited.statement)).toBeVisible();
});

const confirmedFact = {
  ...draft,
  status: 'confirmed',
  public_use: 'yes',
  revision: 3,
} satisfies Fact;

test('retires a fact after confirmation, then restores it as unconfirmed', async ({ page }) => {
  let fact: Fact = confirmedFact;
  const writes: [string, unknown][] = [];
  await page.route(`${brandFacts}**`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (request.method() === 'GET' && request.url() === brandFacts) {
      await route.fulfill({ json: { facts: [fact] }, headers });
      return;
    }
    const action = request.url().slice(`${brandFacts}/${draft.id}/`.length);
    writes.push([`${request.method()} ${action}`, request.postDataJSON()]);
    if (request.method() === 'POST' && action === 'retire') fact = { ...fact, status: 'retired' };
    else if (request.method() === 'POST' && action === 'restore')
      fact = { ...fact, status: 'unconfirmed' };
    else throw new Error(`Unexpected facts request: ${request.method()} ${request.url()}`);
    fact = { ...fact, revision: fact.revision + 1 };
    await route.fulfill({ json: fact, headers });
  });
  await page.goto(screenPath);
  const row = page.getByRole('row', { name: /opens at 6 am/ });
  await expect(row).toContainText('Confirmed');
  const retire = row.getByRole('button', { name: 'Retire' });
  await retire.click();
  const ask = page.getByRole('dialog', { name: 'Retire this fact?' });
  await expect(ask).toContainText('can’t be used in posts, edited or confirmed');
  await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  await expect(retire).toBeFocused();
  expect(writes).toEqual([]);

  await retire.click();
  await ask.getByRole('button', { name: 'Retire fact' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Fact retired.' })).toBeVisible();
  await expect(row).toHaveAttribute('data-status', 'retired');
  await expect(row).toContainText('Retired');
  await expect(row.getByRole('button')).toHaveText(['Restore']);
  await expect(page.getByText('0 publicly usable facts')).toBeVisible();

  await row.getByRole('button', { name: 'Restore' }).click();
  await expect(
    page.getByText('Fact restored. It stays unconfirmed until you confirm it again.'),
  ).toBeVisible();
  await expect(row).toContainText('Unconfirmed');
  await expect(row.getByRole('button')).toHaveText(['Edit', 'Confirm', 'Retire']);
  expect(writes).toEqual([
    ['POST retire', { expected_revision: 3 }],
    ['POST restore', { expected_revision: 4 }],
  ]);
  await page.reload();
  await expect(page.getByRole('row', { name: /opens at 6 am/ })).toContainText('Unconfirmed');
});

test('refreshes the ledger when retiring a fact that changed elsewhere', async ({ page }) => {
  let fact: Fact = confirmedFact;
  let gets = 0;
  await page.route(`${brandFacts}**`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (request.method() === 'GET' && request.url() === brandFacts) {
      gets += 1;
      await route.fulfill({ json: { facts: [fact] }, headers });
      return;
    }
    expect(request.url()).toBe(`${brandFacts}/${draft.id}/retire`);
    expect(request.postDataJSON()).toEqual({ expected_revision: 3 });
    // Someone else edited the statement first.
    fact = { ...fact, statement: 'The front desk opens at 7 am on weekdays.', revision: 4 };
    await route.fulfill({
      status: 409,
      json: {
        error: {
          code: 'REVISION_CONFLICT',
          message: 'The fact has changed since it was loaded.',
          request_id: 'request-1',
        },
      },
      headers,
    });
  });
  await page.goto(screenPath);
  await page
    .getByRole('row', { name: /opens at 6 am/ })
    .getByRole('button', { name: 'Retire' })
    .click();
  await page
    .getByRole('dialog', { name: 'Retire this fact?' })
    .getByRole('button', { name: 'Retire fact' })
    .click();
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText(
    'This fact changed since the ledger loaded. The ledger is now up to date: review it and try again.',
  );
  // Focus moves to the message, which scrolls it into view wherever the row was.
  await expect(alert).toBeFocused();
  await expect(alert).toBeInViewport();
  await expect(page.getByRole('dialog', { name: 'Retire this fact?' })).toBeHidden();
  const row = page.getByRole('row', { name: /opens at 7 am/ });
  await expect(row).toContainText('Confirmed');
  expect(gets).toBe(2);
});

for (const { name, width, height } of [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test(`keeps the ledger usable at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const fixtures: Fact[] = [
      { ...draft, statement: 'The spring membership includes one guest pass.', type: 'offer' },
      {
        ...draft,
        id: '019a8f00-0000-7000-8000-000000000032',
        statement: 'The studio opened in 2015.',
        type: 'date',
        support_level: 'documented',
        status: 'confirmed',
        public_use: 'yes',
      },
      {
        ...draft,
        id: '019a8f00-0000-7000-8000-000000000033',
        statement: 'Guests can book a free induction session.',
        type: 'offer',
        status: 'confirmed',
        public_use: 'conditional',
        condition: 'For first-time guests only.',
      },
      {
        ...draft,
        id: '019a8f00-0000-7000-8000-000000000034',
        statement: 'The open day includes a guided studio tour.',
        type: 'offer',
        status: 'confirmed',
        public_use: 'yes',
        valid_to: '2026-11-01',
      },
      {
        ...draft,
        id: '019a8f00-0000-7000-8000-000000000035',
        statement: 'The pool stays open until midnight.',
        status: 'retired',
        public_use: 'yes',
      },
    ];
    await page.route(brandFacts, (route) => route.fulfill({ json: { facts: fixtures }, headers }));
    await page.goto(screenPath);
    const region = page.getByRole('region', { name: 'Facts ledger' });
    await expect(region.getByRole('row')).toHaveCount(6);
    const scrollHint = page.getByText('Scroll sideways for permissions and review actions.');
    if (name === 'mobile') await expect(scrollHint).toBeVisible();
    else await expect(scrollHint).toBeHidden();
    const widths = await region.evaluate((element) => ({
      tableWidth: element.scrollWidth,
      regionWidth: element.clientWidth,
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(widths.pageWidth).toBeLessThanOrEqual(widths.viewportWidth);
    expect(widths.tableWidth).toBeGreaterThanOrEqual(780);
    const screenshotDir = process.env.MI020_SCREENSHOT_DIR;
    if (screenshotDir) {
      await page.screenshot({
        path: resolve(screenshotDir, `facts-${name}.png`),
        fullPage: true,
        animations: 'disabled',
      });
    }
    await region.getByRole('button', { name: 'Retire' }).first().click();
    const ask = page.getByRole('dialog', { name: 'Retire this fact?' });
    await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    if (screenshotDir) {
      await page.screenshot({
        path: resolve(screenshotDir, `facts-retire-${name}.png`),
        animations: 'disabled',
      });
    }
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await expect(ask).toBeHidden();
    if (name === 'mobile') {
      expect(widths.tableWidth).toBeGreaterThan(widths.regionWidth);
      await page.getByLabel('Filter by status').focus();
      await page.keyboard.press('Tab');
      await expect(region).toBeFocused();
      await region.press('ArrowRight');
      await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    }
  });
}
