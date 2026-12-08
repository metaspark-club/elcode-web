import { expect, test } from '@playwright/test';
import {
  createImageLayer,
  createShapeLayer,
  createTextLayer,
} from '../src/features/canvas/model/layers';
import { testDocument } from '../src/features/canvas/testDocument';

const width = 1080;
const height = 1350;
test.use({ viewport: { width, height }, deviceScaleFactor: 1 });

function svgImage(markup: string) {
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">${markup}</svg>`)}`;
}

test('renders the injected design as a canvas-sized PNG', async ({ page }) => {
  const design = testDocument();
  const background = createShapeLayer(design);
  background.role = 'background';
  background.bbox = { x: 0, y: 0, w: width, h: height };
  background.props.fill = '#152238';

  const shape = createShapeLayer(design);
  shape.id = 'circle';
  shape.bbox = { x: 100, y: 100, w: 300, h: 300 };
  shape.props = { kind: 'ellipse', fill: '#ed7947', opacity: 1 };

  const photo = createImageLayer(design, 'asset_photo');
  photo.bbox = { x: 500, y: 100, w: 400, h: 200 };
  photo.props.mask_asset_id = 'asset_mask';
  photo.props.crop = { x: 0.2, y: 0, w: 0.8, h: 1 };
  photo.props.flip_x = true;

  const note = createTextLayer(design, 'Export render');
  design.layers = [background, shape, photo, note];

  const images = {
    asset_photo: { url: svgImage('<rect width="200" height="100" fill="#31c7a8"/>') },
    asset_mask: { url: svgImage('<rect width="100" height="100" fill="black"/>') },
  };
  const apiRequests: string[] = [];
  page.on('request', (request) => {
    if (['fetch', 'xhr'].includes(request.resourceType())) apiRequests.push(request.url());
  });
  await page.addInitScript(
    (input) => {
      window.__ELCODE_RENDER__ = input;
    },
    { document: design, images, fonts: {} },
  );

  await page.goto('/render/design');
  await expect(page.locator('body')).toHaveAttribute('data-render-state', 'ready', {
    timeout: 15_000,
  });
  await expect(page.locator('text')).toHaveText('Export render');
  const poster = page.locator('#root > div > svg');
  expect(await poster.boundingBox()).toEqual({ x: 0, y: 0, width, height });
  expect(apiRequests).toEqual([]);

  const screenshot = await page.screenshot();
  const png = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Missing canvas context');
    context.drawImage(image, 0, 0);
    const pixel = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data];
    return {
      width: canvas.width,
      height: canvas.height,
      background: pixel(0, 0),
      circle: pixel(250, 250),
      photo: pixel(850, 150),
      masked: pixel(700, 150),
    };
  }, screenshot.toString('base64'));

  expect(png).toEqual({
    width,
    height,
    background: [21, 34, 56, 255],
    circle: [237, 121, 71, 255],
    photo: [49, 199, 168, 255],
    masked: [21, 34, 56, 255],
  });
});
