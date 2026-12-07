import { expect, test, type Page } from '@playwright/test';
import type { DesignDraft, saveDesign } from '../src/api/designs';
import { postDesignPath } from '../src/app/routes';
import { createShapeLayer } from '../src/features/canvas/model/layers';
import { testDocument } from '../src/features/canvas/testDocument';
import { testPost, testVersion } from '../src/test/contentFixtures';
import { fakeContentApi } from '../src/test/fakeContentApi';
import { mockBrands } from './mock-api';

async function mockEditor(page: Page) {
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
  let draft: DesignDraft = {
    document,
    caption_revision_id: '019a9000-0000-7000-8000-000000000123',
    caption_changed: false,
    draft_revision: 1,
    versions: [],
  };
  const design = `/brands/${post.brand_id}/posts/${post.id}/design`;
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, PUT',
    'access-control-allow-headers': 'content-type, x-request-id',
  };
  await mockBrands(page);
  await page.route(/^http:\/\/localhost:3000\/brands\/[^/]+\/posts/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === design) return route.fulfill({ json: draft, headers });
    if (path === `${design}/generation`)
      return route.fulfill({ json: { generation: null }, headers });
    if (path === `${design}/draft` && request.method() === 'PUT') {
      const update = request.postDataJSON() as Parameters<typeof saveDesign>[2];
      expect(update.expected_revision).toBe(draft.draft_revision);
      draft = {
        ...draft,
        document: update.document as DesignDraft['document'],
        draft_revision: draft.draft_revision + 1,
      };
      return route.fulfill({ json: draft, headers });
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
