import { expect, test, type Locator, type Page } from '@playwright/test';
import { validate } from '@elcode-org/contracts';
import type { DesignAiRun } from '../src/api/designAi';
import type { DesignDraft, saveDesign } from '../src/api/designs';
import { postDesignPath } from '../src/app/routes';
import { createShapeLayer, createTextLayer } from '../src/features/canvas/model/layers';
import { testDocument } from '../src/features/canvas/testDocument';
import { testPost, testVersion } from '../src/test/contentFixtures';
import { fakeContentApi } from '../src/test/fakeContentApi';
import { sourceFile } from '../src/test/ingestionFixtures';
import { mockBrands } from './mock-api';

async function mockEditor(page: Page, includeText = false) {
  const post = { ...testPost(), state: 'caption_approved' as const, can_edit: true };
  const api = fakeContentApi([testVersion(1)], [post]);
  const document = testDocument();
  const background = {
    ...createShapeLayer(document),
    id: 'background',
    role: 'background' as const,
    locked: true,
    bbox: { x: 0, y: 0, w: document.canvas.w, h: document.canvas.h },
  };
  const square = {
    ...createShapeLayer(document),
    id: 'square',
    name: 'Square',
    bbox: { x: 100, y: 200, w: 160, h: 160 },
  };
  const block = { ...square, id: 'block', name: 'Block', bbox: { x: 430, y: 500, w: 160, h: 120 } };
  document.layers = [background, square, block];
  if (includeText) {
    document.layers.push({
      ...createTextLayer(document, 'Original headline'),
      id: 'headline',
      name: 'Headline',
      role: 'headline',
      bbox: { x: 100, y: 370, w: 480, h: 140 },
    });
  }
  let draft: DesignDraft = {
    document,
    caption_revision_id: '019a9000-0000-7000-8000-000000000123',
    caption_changed: false,
    draft_revision: 1,
    versions: [],
  };
  let ai: DesignAiRun | null = null;
  const design = `/brands/${post.brand_id}/posts/${post.id}/design`;
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, PUT, POST',
    'access-control-allow-headers': 'content-type, x-request-id',
  };
  await mockBrands(page);
  await page.route(`http://localhost:3000/brands/${post.brand_id}/strategy/answers`, (route) =>
    route.fulfill({
      json: {
        answers: [
          {
            question_id: '6.3',
            state: 'answered',
            revision: 1,
            updated_at: null,
            value: {
              's6.colours': [
                { id: 'accent', name: 'Studio purple', hex: '#6e2abc', role: 'accent' },
              ],
            },
          },
        ],
      },
      headers,
    }),
  );
  await page.route(/^http:\/\/localhost:3000\/brands\/[^/]+\/posts/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === design) return route.fulfill({ json: draft, headers });
    if (path === `${design}/generation`)
      return route.fulfill({ json: { generation: null }, headers });
    if (path === `${design}/ai/comment` && request.method() === 'POST') {
      expect(request.postDataJSON()).toEqual({
        draft_revision: draft.draft_revision,
        comment: 'Move the headline to the right',
      });
      ai = {
        kind: 'comment',
        operation_id: '019a9000-0000-7000-8000-000000000124',
        draft_revision: draft.draft_revision,
        state: 'queued',
        stage: null,
        stale: false,
        failure: null,
        result: null,
      };
      return route.fulfill({ status: 202, json: { run: ai }, headers });
    }
    if (path === `${design}/ai/latest`) {
      if (ai?.state === 'queued') {
        ai = {
          ...ai,
          kind: 'comment',
          state: 'succeeded',
          result: {
            routing: {
              target: 'parameter',
              layer_id: 'headline',
              clarifying_question: null,
              constraint_text: '',
            },
            patch: { layer_id: 'headline', set: { x: 210 } },
            warnings: [],
          },
        };
      }
      return route.fulfill({ json: { run: ai }, headers });
    }
    if (path === `${design}/draft` && request.method() === 'PUT') {
      const update = request.postDataJSON() as Parameters<typeof saveDesign>[2];
      expect(update.expected_revision).toBe(draft.draft_revision);
      expect(validate('design-document', update.document)).toEqual({ valid: true });
      draft = {
        ...draft,
        document: update.document as DesignDraft['document'],
        draft_revision: draft.draft_revision + 1,
      };
      return route.fulfill({ json: draft, headers });
    }
    if (path === `${design}/versions` && request.method() === 'POST') {
      expect(request.postDataJSON()).toEqual({ expected_revision: draft.draft_revision });
      if (includeText) {
        const headline = draft.document.layers.find(({ id }) => id === 'headline');
        expect(headline?.props).toMatchObject({ text: 'Updated headline' });
        expect(headline?.bbox.x).toBeGreaterThan(100);
      }
      const version = {
        number: 1,
        caption_revision_id: draft.caption_revision_id,
        created_at: '2026-12-03T12:00:00Z',
        render: { state: 'queued' as const, failure: null },
      };
      draft = { ...draft, versions: [version] };
      return route.fulfill({
        status: 201,
        json: { ...version, document: draft.document },
        headers,
      });
    }
    const response = await api.fetch(new Request(request.url()));
    await route.fulfill({
      status: response.status,
      body: await response.text(),
      contentType: 'application/json',
      headers,
    });
  });
  return post;
}

test('previews a design comment before applying it and undoes the change', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const post = await mockEditor(page, true);
  await page.goto(postDesignPath('el-os', post.id));
  const headlineText = '[data-layer-id="headline"] text';
  const headline = page.getByRole('group', { name: 'Poster' }).locator(headlineText);
  await expect(headline).toHaveAttribute('x', '100');
  const ai = page.getByRole('region', { name: 'Ask AI' });
  const comment = ai.getByRole('textbox', { name: 'Tell the AI what to change' });
  await expect(comment).toBeEditable();
  await comment.fill('Move the headline to the right');
  await ai.getByRole('button', { name: 'Send comment' }).press('Enter');
  const suggestion = ai.getByRole('group', { name: 'Suggested design change' });
  await expect(
    suggestion.getByText('Distance from left changes from 100 px to 210 px.'),
  ).toBeVisible();
  await expect(
    suggestion.getByRole('figure', { name: 'Before preview' }).locator(headlineText),
  ).toHaveAttribute('x', '100');
  await expect(
    suggestion.getByRole('figure', { name: 'After preview' }).locator(headlineText),
  ).toHaveAttribute('x', '210');
  await expect(headline).toHaveAttribute('x', '100');
  await suggestion.getByRole('button', { name: 'Apply' }).press('Enter');
  await expect(headline).toHaveAttribute('x', '210');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(headline).toHaveAttribute('x', '100');
});

test('applies a live layout and fixes a design warning with undo', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const post = await mockEditor(page, true);
  await page.goto(postDesignPath('el-os', post.id));
  const stage = page.getByRole('group', { name: 'Poster' });
  await expect(stage).toHaveAttribute('data-editable', 'true');
  const headline = stage.locator('[data-layer-id="headline"] text');
  await expect(headline).toHaveAttribute('x', '100');
  await page
    .locator('summary')
    .filter({ hasText: /^Layouts$/ })
    .click();
  const layouts = page.getByRole('region', { name: 'Layouts' });
  const statement = layouts.getByRole('button', { name: 'Statement' });
  await expect(statement.locator('svg')).toContainText(/original\s*headline/i);
  await expect(layouts.getByRole('button', { name: 'Cut-out hero' })).toHaveCount(0);
  await statement.click();
  await expect(headline).toHaveAttribute('x', '540');
  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.click();
  await expect(headline).toHaveAttribute('x', '100');
  await statement.click();

  await stage.scrollIntoViewIfNeeded();
  const poster = await stage.boundingBox();
  if (!poster) throw new Error('The poster must be visible');
  const scale = poster.width / 1080;
  const startX = poster.x + 540 * scale;
  const y = poster.y + 620 * scale;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(startX - 90 * scale, y, { steps: 5 });
  await page.mouse.up();
  await expect(headline).not.toHaveAttribute('x', '540');
  const draggedX = await headline.getAttribute('x');
  if (!draggedX) throw new Error('The moved headline must have a position');

  await page
    .locator('summary')
    .filter({ hasText: /^Checks$/ })
    .click();
  const checks = page.getByRole('region', { name: 'Checks' });
  // The redesigned templates pick readable colours, so only the dragged position is flagged.
  await expect(
    checks.getByRole('button', {
      name: /Headline (is outside the 64 px safe margin|extends outside the canvas)/,
    }),
  ).toBeVisible();
  await expect(checks.getByRole('button', { name: /less than 4.5:1 contrast/ })).toHaveCount(0);
  await checks
    .getByRole('button', {
      name: /Headline (is outside the 64 px safe margin|extends outside the canvas)/,
    })
    .click();
  await expect(page.getByRole('button', { name: 'Headline', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await checks.getByRole('button', { name: 'Move inside margin' }).click();
  await expect(headline).toHaveAttribute('x', '472');
  await undo.click();
  await expect(headline).toHaveAttribute('x', draggedX);
});

test('rotates a layer, multi-selects, aligns and undoes in the editor', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const post = await mockEditor(page);
  await page.goto(postDesignPath('el-os', post.id));
  const stage = page.getByRole('group', { name: 'Poster' });
  await expect(stage).toHaveAttribute('data-editable', 'true');
  const square = page.getByRole('button', { name: 'Square', exact: true });
  const block = page.getByRole('button', { name: 'Block', exact: true });
  await square.click();

  const handle = await page.getByRole('button', { name: 'Rotate layer' }).boundingBox();
  const poster = await stage.boundingBox();
  if (!handle || !poster) throw new Error('Canvas and rotation handle must be visible');
  const scale = poster.width / 1080;
  const center = { x: poster.x + 180 * scale, y: poster.y + 280 * scale };
  const start = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  const radius = center.y - start.y;
  const angle = (40 * Math.PI) / 180;
  await page.mouse.move(start.x, start.y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(center.x + radius * Math.sin(angle), center.y - radius * Math.cos(angle), {
    steps: 6,
  });
  await expect(page.getByLabel('Current rotation')).toHaveText('45°');
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const squareArt = stage.locator('[data-layer-id="square"]');
  await expect(squareArt).toHaveAttribute('transform', 'rotate(45 180 280)');

  await page.keyboard.down('Control');
  await page.mouse.click(poster.x + 510 * scale, poster.y + 560 * scale);
  await page.keyboard.up('Control');
  await expect(square).toHaveAttribute('aria-pressed', 'true');
  await expect(block).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Align left' }).click();
  const blockArt = stage.locator('[data-layer-id="block"] rect');
  await expect(blockArt).toHaveAttribute('x', '67');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(blockArt).toHaveAttribute('x', '430');
  await expect(squareArt).toHaveAttribute('transform', 'rotate(45 180 280)');
  await stage.focus();
  await page.keyboard.press('Control+z');
  await expect(squareArt).not.toHaveAttribute('transform', /.+/);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
});

test('adds a library image, crops it from the canvas and undoes the crop in one step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const post = await mockEditor(page);
  const file = { ...sourceFile, brand_id: post.brand_id, name: 'Studio photo.png', kind: 'photo' };
  const base = `http://localhost:3000/brands/${post.brand_id}`;
  const assetId = `asset_${file.id}`;
  const fixture =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="teal"/></svg>';
  const download_url = `data:image/svg+xml,${encodeURIComponent(fixture)}`;
  const headers = { 'access-control-allow-origin': '*' };
  await page.route(`${base}/files?*`, (route) =>
    route.fulfill({ json: { files: [file] }, headers }),
  );
  await page.route(`${base}/files/${file.id}/revisions/2/usage`, (route) =>
    route.fulfill({
      json: {
        usage: {
          brand_id: post.brand_id,
          file_id: file.id,
          source_revision: 2,
          revision: 1,
          decision: 'use_in_posts',
          people_present: false,
          people_consent: null,
          rights_confirmed: true,
        },
        ai_people_present: null,
      },
      headers,
    }),
  );
  await page.route(`${base}/design-assets?*`, (route) =>
    route.fulfill({
      json: {
        assets: [
          {
            asset_id: assetId,
            download_url,
            content_type: 'image/png',
            width: null,
            height: null,
            expires_in: 300,
          },
        ],
      },
      headers,
    }),
  );

  await page.goto(postDesignPath('el-os', post.id));
  await page.getByRole('button', { name: 'Add image' }).click();
  const picker = page.getByRole('dialog', { name: 'Add image' });
  await picker.getByRole('searchbox').fill('studio');
  await picker.getByRole('button', { name: file.name }).click();
  const stage = page.getByRole('group', { name: 'Poster', exact: true });
  const image = stage.locator('[data-layer-id="layer_image"] svg');
  await expect(image).toHaveAttribute('viewBox', '0 0 400 200');
  await expect(page.getByRole('button', { name: 'Crop image' })).toBeEnabled();
  // The stage takes the pointer, so double-click where the image is drawn.
  const box = await image.boundingBox();
  if (!box) throw new Error('The added image must be visible');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const crop = page.getByRole('dialog', { name: `Crop ${file.name}` });
  await expect(crop).toBeVisible();
  const graphic = crop.getByRole('img', { name: 'Full image with crop rectangle' });
  const bounds = await graphic.locator('image').boundingBox();
  if (!bounds) throw new Error('Crop source must be visible');
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(bounds.x + bounds.width, y);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.75, y, { steps: 4 });
  await page.mouse.up();
  const width = crop.getByRole('spinbutton', { name: 'Width (%)' });
  await expect.poll(async () => Number(await width.inputValue())).toBeCloseTo(75, 0);
  const left = crop.getByRole('spinbutton', { name: 'Left (%)' });
  await left.fill('10');
  await left.press('Enter');
  await crop.getByRole('button', { name: 'Apply crop' }).click();
  await expect
    .poll(async () => (await image.getAttribute('viewBox'))?.split(' ').map(Number))
    .toEqual([40, 0, expect.closeTo(300, 0), 200]);
  const applied = await image.getAttribute('viewBox');
  if (!applied) throw new Error('Expected an applied crop');

  await page.getByRole('button', { name: 'Crop image' }).click();
  await crop.getByRole('button', { name: 'Reset crop' }).click();
  await expect(width).toHaveValue('100');
  await crop.getByRole('button', { name: 'Cancel' }).click();
  await expect(image).toHaveAttribute('viewBox', applied);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(image).toHaveAttribute('viewBox', '0 0 400 200');
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
});

test('adds a shape, edits its gradient, reorders layers and adds text', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const post = await mockEditor(page);
  await page.goto(postDesignPath('el-os', post.id));
  const stage = page.getByRole('group', { name: 'Poster' });
  const add = page.getByRole('toolbar', { name: 'Add layer' });
  await add.getByRole('button', { name: 'Rectangle' }).click();
  await expect(page.getByRole('button', { name: 'Rectangle', exact: true }).last()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const shape = stage.locator('[data-layer-id="layer_shape"]');
  await expect(shape.locator('rect')).toHaveAttribute('x', '420');
  await expect(shape.locator('rect')).toHaveAttribute('y', '595');

  const inspector = page.getByRole('region', { name: 'Inspector' });
  await inspector.getByLabel('Fill type').selectOption('gradient');
  const angle = inspector.getByRole('spinbutton', { name: 'Gradient angle' });
  await angle.fill('45');
  await angle.press('Enter');
  await inspector.getByText('Stop 1 colour', { exact: true }).click();
  await inspector.getByRole('button', { name: 'Studio purple (#6e2abc)' }).click();
  const gradient = shape.locator('linearGradient');
  await expect(shape.locator('rect')).toHaveAttribute('fill', /^url\(#.+-gradient\)$/);
  await expect(gradient.locator('stop').first()).toHaveAttribute('stop-color', '#6e2abc');
  await expect.poll(async () => Number(await gradient.getAttribute('x1'))).toBeCloseTo(440);
  const area = inspector.getByRole('group', { name: 'Saturation and value' });
  const areaBox = await area.boundingBox();
  if (!areaBox) throw new Error('Picker must be visible');
  await page.mouse.move(areaBox.x + areaBox.width * 0.2, areaBox.y + areaBox.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(areaBox.x + areaBox.width * 0.7, areaBox.y + areaBox.height * 0.5, {
    steps: 4,
  });
  await page.mouse.up();
  await expect(gradient.locator('stop').first()).not.toHaveAttribute('stop-color', '#6e2abc');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(gradient.locator('stop').first()).toHaveAttribute('stop-color', '#6e2abc');

  const layers = page.getByRole('region', { name: 'Layers' });
  const handle = layers.getByRole('button', { name: 'Reorder Rectangle' });
  await handle.scrollIntoViewIfNeeded();
  const from = await handle.boundingBox();
  const to = await layers.getByRole('button', { name: 'Block', exact: true }).boundingBox();
  if (!from || !to) throw new Error('Layer rows must be visible');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(stage.locator('[data-layer-id]').last()).toHaveAttribute('data-layer-id', 'block');

  await add.getByRole('button', { name: 'Text' }).click();
  const content = inspector.getByRole('textbox', { name: 'Text content' });
  await content.fill('A new headline');
  await content.press('Control+Enter');
  await expect(stage.locator('[data-layer-id="layer_text"] text')).toHaveText('A new headline');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
});

test('edits, moves and saves a poster at 375px without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const post = await mockEditor(page, true);
  await page.goto(postDesignPath('el-os', post.id));
  const layer = page.getByRole('combobox', { name: 'Layer' });
  await layer.selectOption({ label: 'Headline' });
  const field = page.getByRole('textbox', { name: 'Text content' });
  await expect(field).toBeEditable();
  await field.fill('Updated headline');
  await field.press('Control+Enter');
  const poster = page.getByRole('group', { name: 'Poster', exact: true });
  const artwork = poster.locator('[data-layer-id="headline"] text').first();
  await expect(artwork).toHaveText('Updated headline');
  const dragSurface = poster.locator('[data-layer-drag]');
  await expect(dragSurface).toHaveCSS('touch-action', 'none');
  await expect(poster).toHaveCSS('touch-action', 'auto');
  await poster.scrollIntoViewIfNeeded();
  const layerBox = await dragSurface.boundingBox();
  const posterBox = await poster.boundingBox();
  const drawerBox = await page.getByText('Design controls', { exact: true }).boundingBox();
  if (!layerBox || !posterBox || !drawerBox) throw new Error('Expected the poster and its drawer');
  expect(drawerBox.y).toBeGreaterThanOrEqual(posterBox.y + posterBox.height);
  const x = layerBox.x + layerBox.width / 2;
  const y = layerBox.y + layerBox.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 24, y + 12, { steps: 5 });
  await page.mouse.up();
  await expect(artwork).not.toHaveAttribute('x', '100');

  const save = page.getByRole('button', { name: 'Save version' });
  const saveBox = await save.boundingBox();
  expect(saveBox?.height).toBeGreaterThanOrEqual(44);
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: /^Version 1 saved/ })).toBeVisible();
  expect(
    await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    }),
  ).toBe(0);
});

async function tabTo(page: Page, target: Locator, key = 'Tab') {
  for (let step = 0; step < 45; step++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target).toBeFocused();
}

test('selects, moves, changes colour and undoes using only the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const post = await mockEditor(page);
  await page.goto(postDesignPath('el-os', post.id));
  const layers = page.getByRole('region', { name: 'Layers' });
  const poster = page.getByRole('group', { name: 'Poster', exact: true });
  await expect(poster).toBeInViewport({ ratio: 1 });
  const block = layers.getByRole('button', { name: 'Block', exact: true });
  const square = layers.getByRole('button', { name: 'Square', exact: true });
  await tabTo(page, block);
  await page.keyboard.press('ArrowDown');
  await expect(square).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(square).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: /^Square selected/ })).toBeAttached();
  const artwork = page.locator('[data-layer-id="square"] rect');
  await page.keyboard.press('ArrowRight');
  await expect(artwork).toHaveAttribute('x', '101');

  const summary = page.locator('summary').filter({ hasText: 'Fill colour' });
  await tabTo(page, summary);
  await page.keyboard.press('Enter');
  const hex = page.getByRole('textbox', { name: 'Hex', exact: true });
  await tabTo(page, hex);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('#6e2abc');
  await page.keyboard.press('Enter');
  await expect(artwork).toHaveAttribute('fill', '#6e2abc');
  await page.keyboard.press('Escape');
  await expect(summary).toBeFocused();
  await tabTo(page, square, 'Shift+Tab');
  await page.keyboard.press('Control+z');
  await expect(artwork).toHaveAttribute('fill', '#161616');
  await expect(artwork).toHaveAttribute('x', '101');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
});
