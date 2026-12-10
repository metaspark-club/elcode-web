import { expect, test, type Page } from '@playwright/test';
import { mockBrands } from './mock-api';
import { pillarRow, testFact, testPost, testVersion } from '../src/test/contentFixtures';
import { fakeContentApi, type FakeContentApi } from '../src/test/fakeContentApi';

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT',
  'access-control-allow-headers': 'content-type, x-request-id',
};

/** Serves the brand's posts, facts and strategy versions from the in-memory content API. */
async function mockContent(page: Page, api: FakeContentApi) {
  await mockBrands(page);
  await page.route(
    /^http:\/\/localhost:3000\/brands\/[^/]+\/(posts|strategy\/versions|facts)/,
    async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers });
        return;
      }
      const response = await api.fetch(
        new Request(request.url(), {
          method: request.method(),
          headers: { 'content-type': 'application/json' },
          body: request.postData() ?? undefined,
        }),
      );
      await route.fulfill({
        status: response.status,
        body: await response.text(),
        contentType: 'application/json',
        headers,
      });
    },
  );
}

async function expectNoHorizontalScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
}

test('creates a post, fills in its brief and saves it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockContent(page, fakeContentApi([testVersion(1), testVersion(2)]));
  await page.goto('/b/el-os/content-studio');
  await page.getByRole('button', { name: 'New post' }).click();
  const dialog = page.getByRole('dialog', { name: 'New post' });
  await expect(dialog.getByLabel('Post name')).toBeFocused();
  await dialog.getByLabel('Post name').fill('Spring trial week');
  await expect(dialog.getByLabel('Strategy version')).toHaveValue('2');
  await dialog.getByRole('button', { name: 'Create post' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Spring trial week' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Content brief' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.getByLabel('Objective').selectOption({ label: 'Get trial bookings' });
  await page.getByLabel('Audience group').selectOption({ label: 'Young professionals' });
  await page.getByLabel('Pillar').selectOption({ label: 'Training tips' });
  await page.getByLabel('Campaign (optional)').selectOption({ label: 'New year, new routine' });
  await page.getByLabel('Call to action (optional)').selectOption({ label: 'Book a free trial' });
  await page.getByLabel('Customer action').selectOption('book');
  await page.getByRole('button', { name: 'Add price' }).click();
  await page.getByLabel('Item').fill('Trial class');
  await page.getByLabel('Amount').fill('12.50');
  await page.getByRole('button', { name: 'Save brief' }).click();
  await expect(page.getByText('Saved as revision 2.')).toBeVisible();
  await expect(page.getByText('Brief complete')).toBeVisible();
  await page.screenshot({
    path: 'test-results/screenshots/content-brief-desktop.png',
    fullPage: true,
    animations: 'disabled',
  });

  await page.reload();
  await expect(page.getByLabel('Pillar')).toHaveValue('pil-1');
  await expect(page.getByLabel('Amount')).toHaveValue('12.50');
  await expect(page.getByText('Brief complete')).toBeVisible();
  await page.getByRole('link', { name: 'All posts' }).click();
  await expect(page.getByRole('list', { name: 'Posts' })).toContainText('Spring trial week');
  await expect(page.getByRole('list', { name: 'Posts' })).toContainText('Brief complete');
});

test('fits at 375 px and works with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const post = testPost({ objective_id: 'obj-1', pillar_id: 'pil-1' });
  await mockContent(
    page,
    fakeContentApi(
      [testVersion(1), testVersion(2, { pillars: [{ ...pillarRow, id: 'pil-2' }] })],
      [post],
    ),
  );
  await page.goto('/b/el-os/content-studio');
  await expect(page.getByRole('list', { name: 'Posts' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: 'test-results/screenshots/content-list-375.png', fullPage: true });

  await page.getByRole('link', { name: 'Spring trial' }).click();
  const version = page.getByLabel('Strategy version');
  await expect(version).toBeEnabled();
  await page.getByRole('button', { name: 'Add price' }).click();
  await expect(page.getByLabel('Item')).toBeFocused();
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: 'test-results/screenshots/content-brief-375.png', fullPage: true });

  // Keyboard: focus the version select, move to version 2, and dismiss the warning with Escape.
  await version.focus();
  const outline = await version.evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(outline).not.toBe('none');
  await version.selectOption('2');
  const dialog = page.getByRole('dialog', { name: 'Move to version 2?' });
  await expect(dialog).toContainText('Pillar: Training tips');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(version).toHaveValue('1');

  await version.selectOption('2');
  await dialog.getByRole('button', { name: 'Move and clear' }).click();
  await expect(version).toHaveValue('2');
  await expect(page.getByLabel('Pillar')).toHaveValue('');
  await expect(page.getByLabel('Objective')).toHaveValue('obj-1');

  // Leaving with unsaved changes asks first.
  await page.getByRole('link', { name: 'All posts' }).click();
  const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Stay' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Spring trial' })).toBeVisible();
});

for (const width of [1440, 375]) {
  test(`reviews captions, rewrites the hook and sees a refused approval at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const post = testPost({
      objective_id: 'obj-1',
      segment_id: 'seg-1',
      pillar_id: 'pil-1',
      complete: true,
      missing: [],
    });
    const api = fakeContentApi([testVersion(1)], [post]);
    api.facts = [testFact('fact-1', 'Sessions start at 7 am')];
    await mockContent(page, api);
    await page.goto(`/b/el-os/content-studio/posts/${post.id}`);
    await page.getByRole('button', { name: 'Caption review' }).click();
    await page.getByRole('button', { name: 'Write captions' }).click();
    await page.getByRole('button', { name: 'Use this caption' }).click();
    await expect(page.getByText('Sessions start at 7 am').last()).toBeVisible();
    await expect(page.getByText('Approval pending')).toBeVisible();

    // Select the first line, then ask for a rewrite of it.
    const editor = page.getByLabel('Caption text');
    await editor.evaluate((element: HTMLTextAreaElement) => {
      element.setSelectionRange(0, 'Try a morning session.'.length);
    });
    await page.getByRole('button', { name: 'Rewrite hook or CTA' }).click();
    const dialog = page.getByRole('dialog', { name: 'Rewrite hook or CTA' });
    await expect(dialog.getByLabel('Text to rewrite')).toHaveValue('Try a morning session.');
    await dialog.getByLabel('What should change?').fill('Warmer, shorter');
    await dialog.getByRole('button', { name: 'Write options' }).click();
    await expect(dialog).toBeHidden();
    const options = page.getByRole('list', { name: 'Rewrite options' });
    await expect(options.getByRole('listitem').filter({ hasText: 'Mornings are' })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.screenshot({
      path: `test-results/screenshots/caption-rewrite-${String(width)}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    await options.getByRole('button', { name: 'Use option 1' }).click();
    await expect(editor).toHaveValue(/^Mornings are for you\./);
    await expect(page.getByText(/written for an earlier version of the caption/)).toBeVisible();

    api.refuse.approve = {
      status: 409,
      code: 'CLAIM_NOT_ELIGIBLE',
      message:
        'This caption states facts that can no longer be used in posts: “Sessions start at 7 am”. Edit the caption, then approve it.',
    };
    await page.getByRole('button', { name: 'Approve caption' }).click();
    await expect(page.getByRole('alert')).toContainText('“Sessions start at 7 am”');
    api.refuse = {};
    await page.getByRole('button', { name: 'Approve caption' }).click();
    await expect(page.getByText('Approved', { exact: true })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
}

test('keeps the post stage in the URL across reload and Back', async ({ page }) => {
  const post = testPost({
    objective_id: 'obj-1',
    segment_id: 'seg-1',
    pillar_id: 'pil-1',
    complete: true,
    missing: [],
  });
  await mockContent(page, fakeContentApi([testVersion(1)], [post]));
  await page.goto(`/b/el-os/content-studio/posts/${post.id}`);
  const stages = page.getByRole('list', { name: 'Post stages' });
  await stages.getByRole('button', { name: 'Caption review' }).click();
  await expect(page).toHaveURL(/\?stage=caption$/);
  await page.reload();
  await expect(stages.getByRole('button', { name: 'Caption review' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.goBack();
  await expect(page).not.toHaveURL(/stage=/);
  await expect(stages.getByRole('button', { name: 'Content brief' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a caption run whose poll fails once still finishes on screen', async ({ page }) => {
  const post = testPost({
    objective_id: 'obj-1',
    segment_id: 'seg-1',
    pillar_id: 'pil-1',
    complete: true,
    missing: [],
  });
  const api = fakeContentApi([testVersion(1)], [post]);
  await mockContent(page, api);
  await page.goto(`/b/el-os/content-studio/posts/${post.id}`);
  await page.getByRole('button', { name: 'Caption review' }).click();
  await page.getByRole('button', { name: 'Write captions' }).click();
  await expect(page.getByText('Writing captions. This can take a few minutes.')).toBeVisible();
  // The next poll fails, as during an API restart; a retry follows a few seconds later.
  api.failCaptionReads = 1;
  await expect(page.getByRole('article', { name: 'Start with a trial' })).toBeVisible({
    timeout: 15_000,
  });
  expect(api.failCaptionReads).toBe(0);
  await expect(page.getByText(/Couldn’t refresh/)).toBeHidden();
  await expect(page.getByText(/Couldn’t load captions/)).toBeHidden();
});

for (const width of [1440, 375]) {
  test(`keeps a caption run and the text editable while refreshes fail at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const post = testPost({
      objective_id: 'obj-1',
      segment_id: 'seg-1',
      pillar_id: 'pil-1',
      complete: true,
      missing: [],
    });
    const api = fakeContentApi([testVersion(1)], [post]);
    await mockContent(page, api);
    await page.goto(`/b/el-os/content-studio/posts/${post.id}`);
    await page.getByRole('button', { name: 'Caption review' }).click();
    await page.getByRole('button', { name: 'Write captions' }).click();
    await expect(page.getByText('Writing captions. This can take a few minutes.')).toBeVisible();
    api.failCaptionReads = 3;
    await expect(page.getByText(/Couldn’t refresh captions/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Writing captions. This can take a few minutes.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stop' })).toBeDisabled();
    const editor = page.getByLabel('Caption text');
    await editor.fill('A draft while the API restarts');
    await expect(page.getByRole('button', { name: 'Save caption' })).toBeDisabled();
    await expectNoHorizontalScroll(page);
    await page.screenshot({
      path: `test-results/screenshots/captions-refresh-notice-${String(width)}.png`,
      fullPage: true,
      animations: 'disabled',
    });

    await page.getByRole('link', { name: 'All posts' }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await expect(leave).toContainText('Your changes to this caption aren’t saved.');
    await page.screenshot({
      path: `test-results/screenshots/leave-without-saving-${String(width)}.png`,
      animations: 'disabled',
    });
    await leave.getByRole('button', { name: 'Stay' }).click();
    await expect(editor).toHaveValue('A draft while the API restarts');
  });
}
