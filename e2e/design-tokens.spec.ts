import { expect, test } from '@playwright/test';

test('loads the production page and all eight bundled fonts without external requests or errors', async ({
  page,
  baseURL,
}) => {
  const requestUrls: string[] = [];
  const fontResponses: { url: string; status: number }[] = [];
  const errors: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    requestUrls.push(url);
    return new URL(url).origin === baseURL ? route.continue() : route.abort();
  });
  page.on('response', (response) => {
    if (response.request().resourceType() === 'font') {
      fontResponses.push({ url: response.url(), status: response.status() });
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1, name: 'Design tokens' });
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle('ELCODE Marketing Intelligence');
  await expect(page.getByText('Contracts 0.1.0', { exact: true })).toBeVisible();
  const bgSwatch = page.getByRole('listitem').filter({
    has: page.getByText('--bg', { exact: true }),
  });
  await expect(bgSwatch.getByText('#E9E8E2')).toBeVisible();
  await expect(bgSwatch.locator('div')).toHaveCSS('background-color', 'rgb(233, 232, 226)');
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts, ({ family, weight, status }) => ({
      family: family.replaceAll(/['"]/g, ''),
      weight,
      status,
    }));
  });

  expect(fonts).toHaveLength(8);
  for (const family of ['DM Sans', 'Bricolage Grotesque']) {
    for (const weight of ['400', '500', '600', '700']) {
      expect(fonts).toContainEqual({ family, weight, status: 'loaded' });
    }
  }
  await expect(page.locator('body')).toHaveCSS('font-family', /^"DM Sans",/);
  await expect(heading).toHaveCSS('font-family', /^"Bricolage Grotesque",/);
  expect(requestUrls.length).toBeGreaterThan(8);
  expect(requestUrls.filter((url) => new URL(url).origin !== baseURL)).toEqual([]);
  expect(fontResponses).toHaveLength(8);
  for (const { url, status } of fontResponses) {
    expect(status).toBe(200);
    expect(new URL(url).pathname).toMatch(
      /^\/assets\/(?:bricolage-grotesque|dm-sans)-[0-3]-[\w-]+\.ttf$/,
    );
  }
  expect(errors).toEqual([]);

  for (const [name, file] of [
    ['DM Sans licence', 'OFL-DMSans'],
    ['Bricolage Grotesque licence', 'OFL-BricolageGrotesque'],
  ] as const) {
    const href = await page.getByRole('link', { name, exact: true }).getAttribute('href');
    expect(href).toMatch(new RegExp('^/assets/' + file + '-[\\w-]+\\.txt$'));
    if (!href) throw new Error('Missing licence file URL for ' + name);
    const licence = await page.request.get(href);
    expect(licence.ok()).toBe(true);
    expect(await licence.text()).toContain('SIL OPEN FONT LICENSE Version 1.1');
  }
});

test('Tab reaches the first action with the specified violet focus ring', async ({ page }) => {
  await page.goto('/');
  const first = page.getByRole('button', { name: 'View buttons', exact: true });
  await page.keyboard.press('Tab');

  await expect(first).toBeFocused();
  await expect(first).toHaveCSS('outline-style', 'solid');
  await expect(first).toHaveCSS('outline-width', '3px');
  await expect(first).toHaveCSS('outline-offset', '3px');
  await expect(first).toHaveCSS('outline-color', 'rgb(88, 48, 217)');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Buttons', exact: true })).toBeFocused();
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('removes colour transitions and animations', async ({ page }) => {
    await page.goto('/');
    const button = page.getByRole('button', { name: 'View buttons', exact: true });
    await expect(button).toHaveCSS('transition-duration', '0s');
    await expect(button).toHaveCSS('transition-property', 'none');
    await expect(button).toHaveCSS('animation-name', 'none');
  });

  test('changes only colours on hover and press and keeps disabled states intact', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const variants = [
      ['Primary', 'rgb(0, 0, 0)', 'rgb(36, 36, 36)', 'rgb(56, 56, 56)', 'rgb(255, 255, 255)'],
      ['Secondary', 'rgb(213, 244, 0)', 'rgb(190, 219, 0)', 'rgb(169, 195, 0)', 'rgb(0, 0, 0)'],
      [
        'Tertiary',
        'rgb(88, 48, 217)',
        'rgb(69, 32, 181)',
        'rgb(53, 23, 143)',
        'rgb(255, 255, 255)',
      ],
      ['Outline', 'rgb(247, 247, 242)', 'rgb(226, 226, 216)', 'rgb(211, 211, 199)', 'rgb(0, 0, 0)'],
      ['Quiet', 'rgba(0, 0, 0, 0)', 'rgb(226, 226, 216)', 'rgb(211, 211, 199)', 'rgb(85, 85, 79)'],
    ] as const;

    for (const [name, background, hover, pressed, foreground] of variants) {
      const button = page.getByRole('button', { name, exact: true });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toHaveCSS('background-color', background);
      await expect(button).toHaveCSS('color', foreground);
      await expect(button).toHaveCSS('min-height', name === 'Quiet' ? '40px' : '44px');
      const rest = await button.boundingBox();
      expect(rest).not.toBeNull();

      await button.hover();
      await expect(button).toHaveCSS('background-color', hover);
      await expect(button).toHaveCSS('color', name === 'Quiet' ? 'rgb(0, 0, 0)' : foreground);
      await expect(button).toHaveCSS('border-color', 'rgb(0, 0, 0)');
      expect(await button.boundingBox()).toEqual(rest);
      await page.mouse.down();
      await expect(button).toHaveCSS('background-color', pressed);
      expect(await button.boundingBox()).toEqual(rest);
      await page.mouse.up();

      const disabled = page.getByRole('button', { name: name + ' disabled', exact: true });
      await disabled.hover();
      await expect(disabled).toBeDisabled();
      await expect(disabled).toHaveCSS('background-color', 'rgb(223, 223, 214)');
      await expect(disabled).toHaveCSS('color', 'rgb(100, 100, 92)');
      await expect(disabled).toHaveCSS('border-color', 'rgb(180, 180, 171)');
      await expect(disabled).toHaveCSS('opacity', '1');
      await expect(disabled).toHaveCSS('cursor', 'not-allowed');
    }
  });
});

test('follows the desktop control and heading dimensions', async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveCSS('font-size', '32px');
  await expect(heading).toHaveCSS('line-height', '40px');
  await expect(heading).toHaveCSS('letter-spacing', '-1px');
  await expect(page.locator('main > header')).toHaveCSS('min-height', '120px');
  const card = page.getByRole('region', { name: 'No matching specimens' });
  await expect(card).toHaveCSS('padding', '24px');
  await expect(card).toHaveCSS('background-color', 'rgb(247, 247, 242)');
  await expect(card).toHaveCSS('border', '1px solid rgb(0, 0, 0)');
  await expect(card).toHaveCSS('border-radius', '0px');
  await expect(card).toHaveCSS('box-shadow', 'none');

  const primary = page.getByRole('button', { name: 'View buttons', exact: true });
  await expect(primary).toHaveCSS('height', '44px');
  await expect(primary).toHaveCSS('font-size', '13px');
  await expect(primary).toHaveCSS('line-height', '20px');
  await expect(primary).toHaveCSS('font-weight', '600');
  await expect(primary).toHaveCSS('padding', '10px 14px');
  await expect(primary).toHaveCSS('border-radius', '0px');
  await expect(primary).toHaveCSS('transition-duration', '0.14s, 0.14s, 0.14s');
  await expect(page.locator('body')).toHaveCSS('font-size', '14px');
  await expect(page.locator('body')).toHaveCSS('line-height', '21.7px');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');

  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const secondary = page.getByRole('button', { name: 'Secondary', exact: true });
  await expect(secondary).toHaveCSS('font-weight', '600');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const tertiary = page.getByRole('button', { name: 'Tertiary', exact: true });
  await expect(tertiary).toBeFocused();
  await expect(tertiary).toHaveCSS('outline-color', 'rgb(0, 0, 0)');

  const icon = page.getByRole('button', { name: 'Return to page actions' });
  await expect(icon).toHaveCSS('height', '44px');
  await expect(icon).toHaveCSS('width', '44px');
  await expect(icon).toHaveCSS('padding', '10px');
});

test.describe('375 px viewport', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('stacks the page heading, uses mobile dimensions and does not scroll horizontally', async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const heading = page.getByRole('heading', { level: 1, name: 'Design tokens' });
    const description = page.getByText(
      'Explore the colours, typography and controls used in the workspace.',
    );
    const primary = page.getByRole('button', { name: 'View buttons', exact: true });
    const titleBox = await heading.boundingBox();
    const descriptionBox = await description.boundingBox();
    const actionBox = await primary.boundingBox();

    await expect(heading).toHaveCSS('font-size', '28px');
    await expect(heading).toHaveCSS('line-height', '36px');
    await expect(heading).toHaveCSS('letter-spacing', '-1px');
    await expect(page.getByRole('main')).toHaveCSS('padding-inline', '16px');
    await expect(page.locator('main > header')).toHaveCSS('min-height', '0px');
    await expect(page.getByRole('region', { name: 'No matching specimens' })).toHaveCSS(
      'padding',
      '20px',
    );
    expect(titleBox?.x ?? NaN).toBeCloseTo(actionBox?.x ?? NaN, 0);
    expect(actionBox?.y ?? NaN).toBeCloseTo(
      (descriptionBox?.y ?? 0) + (descriptionBox?.height ?? 0) + 16,
      0,
    );
    await expect(page.getByRole('button', { name: 'Quiet', exact: true })).toHaveCSS(
      'min-height',
      '44px',
    );

    const widths = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(widths.page).toBe(widths.viewport);
  });
});
