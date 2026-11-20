import { expect, test, type Page } from '@playwright/test';

const screens = [
  ['Dashboard', '/'],
  ['Brand strategy', '/brand-strategy'],
  ['Asset library', '/asset-library'],
  ['Intelligence', '/intelligence'],
  ['Content studio', '/content-studio'],
  ['Canvas', '/canvas'],
  ['Approved library', '/approved-library'],
  ['Settings', '/settings'],
] as const;

function primaryNav(page: Page) {
  return page.getByRole('navigation', { name: 'Primary' });
}

function menuButton(page: Page) {
  return page.getByRole('button', { name: 'Open navigation' });
}

async function expectScreen(page: Page, title: string, path: string) {
  await expect(page).toHaveURL(new URL(path, page.url()).href);
  const heading = page.getByRole('heading', { level: 1, name: title, exact: true });
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle(`${title} · Brandloom`);
  await expect(page.getByRole('banner').getByText(title, { exact: true })).toBeVisible();
  return heading;
}

async function expectNoHorizontalScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
}

test.describe('1440 px viewport', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('navigates to every screen with a current link, heading focus and page title', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).not.toBeFocused();
    const nav = primaryNav(page);
    for (const [title, path] of screens) {
      const link = nav.getByRole('link', { name: title, exact: true });
      await link.click();
      const heading = await expectScreen(page, title, path);
      // Re-choosing the page already shown keeps focus on its link.
      await expect(path === '/' ? link : heading).toBeFocused();
      await expect(link).toHaveAttribute('aria-current', 'page');
      await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);
    }

    await page.goBack();
    await expect(await expectScreen(page, 'Approved library', '/approved-library')).toBeFocused();
    await page.getByRole('link', { name: 'Create a post' }).click();
    await expect(await expectScreen(page, 'Content studio', '/content-studio')).toBeFocused();
  });

  test('follows the design system heading, card and primary action styles', async ({ page }) => {
    await page.goto('/asset-library');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveCSS('font-size', '32px');
    await expect(heading).toHaveCSS('line-height', '40px');
    await expect(heading).toHaveCSS('letter-spacing', '-1px');
    await expect(page.locator('main header')).toHaveCSS('min-height', '120px');
    const card = page.getByRole('region', { name: 'No files yet' });
    await expect(card).toHaveCSS('padding', '24px');
    await expect(card).toHaveCSS('background-color', 'rgb(247, 247, 242)');
    await expect(card).toHaveCSS('border', '1px solid rgb(0, 0, 0)');
    await expect(card).toHaveCSS('border-radius', '0px');
    await expect(card).toHaveCSS('box-shadow', 'none');

    await page.goto('/does-not-exist');
    const back = page.getByRole('link', { name: 'Back to dashboard' });
    await expect(back).toHaveCSS('height', '44px');
    await expect(back).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(back).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(back).toHaveCSS('text-decoration-line', 'none');
    // Let the route entry finish so position checks compare settled boxes.
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((animation) => animation.finished)),
    );
    const rest = await back.boundingBox();
    await back.hover();
    await expect(back).toHaveCSS('background-color', 'rgb(36, 36, 36)');
    expect(await back.boundingBox()).toEqual(rest);
    await page.mouse.down();
    await expect(back).toHaveCSS('background-color', 'rgb(56, 56, 56)');
    expect(await back.boundingBox()).toEqual(rest);
    await page.mouse.up();
    await expectScreen(page, 'Dashboard', '/');
  });

  test('keeps the page mounted and focus in place when only the query changes', async ({
    page,
  }) => {
    await page.goto('/intelligence');
    const heading = page.getByRole('heading', { level: 1, name: 'Intelligence' });
    await heading.evaluate((element) => {
      element.setAttribute('data-probe', 'same');
    });
    const link = primaryNav(page).getByRole('link', { name: 'Intelligence', exact: true });
    await link.focus();
    await page.evaluate(() => {
      history.pushState(null, '', '/intelligence?tab=evidence');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page).toHaveURL(/\/intelligence\?tab=evidence$/);
    await expect(heading).toHaveAttribute('data-probe', 'same');
    await expect(link).toBeFocused();
  });

  test('places the active marker without animating it on first load', async ({ page }) => {
    await page.goto('/settings');
    const marker = primaryNav(page).locator('[class*="marker"]');
    await expect(marker).toBeVisible();
    const placement = await page.evaluate(() => {
      const markerElement = document.querySelector('nav [class*="marker"]');
      const active = document.querySelector('nav a[aria-current="page"]');
      return {
        running: markerElement?.getAnimations().length ?? -1,
        markerTop: markerElement?.getBoundingClientRect().top,
        activeTop: active?.getBoundingClientRect().top,
      };
    });
    expect(placement.running).toBe(0);
    expect(placement.markerTop).toBe(placement.activeTop);
  });

  test('collapses and expands the rail, keeps its preference and shows hover and focus tooltips', async ({
    page,
  }) => {
    await page.goto('/');
    const rail = page.getByRole('complementary', { name: 'Product navigation' });
    const collapse = page.getByRole('button', { name: 'Collapse sidebar' });
    await expect(rail).toHaveCSS('width', '240px');
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await collapse.click();
    await expect(rail).toHaveCSS('width', '80px');
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    const assetLibrary = primaryNav(page).getByRole('link', { name: 'Asset library', exact: true });
    await assetLibrary.hover();
    const tooltip = page.getByRole('tooltip', { name: 'Asset library' });
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveCSS('left', '92px');
    await expect(tooltip).toHaveCSS('pointer-events', 'none');
    await expect(assetLibrary).toHaveAccessibleDescription('Asset library');
    await page.mouse.move(500, 100);
    await expect(tooltip).toBeHidden();
    await assetLibrary.focus();
    await expect(tooltip).toBeVisible();
    await assetLibrary.press('Escape');
    await expect(tooltip).toBeHidden();
    await expect(assetLibrary).toBeFocused();
    await assetLibrary.press('Enter');
    await expect(await expectScreen(page, 'Asset library', '/asset-library')).toBeFocused();
    await expect(tooltip).toBeHidden();

    await page.reload();
    await expect(rail).toHaveCSS('width', '80px');
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(rail).toHaveCSS('width', '240px');
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  });

  test('offers a working way back from a direct visit to an unknown path', async ({ page }) => {
    await page.goto('/does-not-exist');
    await expectScreen(page, 'Page not found', '/does-not-exist');
    await expect(primaryNav(page).locator('a[aria-current="page"]')).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to dashboard' }).click();
    await expect(await expectScreen(page, 'Dashboard', '/')).toBeFocused();
  });

  test('puts the skip link first and gives all shell controls a visible keyboard focus ring', async ({
    page,
  }) => {
    await page.goto('/');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    const tabOrder = [
      skip,
      ...screens.map(([title]) => primaryNav(page).getByRole('link', { name: title, exact: true })),
      page.getByRole('button', { name: 'Collapse sidebar' }),
      page.getByRole('link', { name: 'Create a post' }),
    ];

    for (const [index, control] of tabOrder.entries()) {
      await page.keyboard.press('Tab');
      await expect(control).toBeFocused();
      await expect(control).toHaveCSS('outline-style', 'solid');
      await expect(control).toHaveCSS('outline-width', '3px');
      await expect(control).toHaveCSS(
        'outline-color',
        index === 0 || index === tabOrder.length - 1 ? 'rgb(88, 48, 217)' : 'rgb(213, 244, 0)',
      );
    }

    await page.reload();
    await page.keyboard.press('Tab');
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('captures the expanded and collapsed desktop dashboard', async ({ page }) => {
    await page.goto('/');
    const banner = page.getByRole('banner');
    await expect(banner).toHaveCSS('height', '65px');
    await expect(banner).toHaveCSS('position', 'relative');
    await expect(page.getByRole('main')).toHaveCSS('padding', '32px 32px 40px');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '32px');
    await page.screenshot({
      path: 'test-results/screenshots/dashboard-desktop-expanded.png',
      animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(page.getByRole('complementary')).toHaveCSS('width', '80px');
    await page.screenshot({
      path: 'test-results/screenshots/dashboard-desktop-collapsed.png',
      animations: 'disabled',
    });
  });
});

for (const width of [375, 999]) {
  test.describe(`${String(width)} px viewport`, () => {
    test.use({ viewport: { width, height: 812 } });

    test('opens the drawer, reaches every screen and moves focus to its heading', async ({
      page,
    }) => {
      await page.goto('/');
      const dialog = page.getByRole('dialog', { name: 'Navigation' });
      const menu = menuButton(page);
      await expect(page.getByRole('complementary')).toHaveCount(0);
      await expect(dialog).toHaveCount(0);
      let currentTitle: string = 'Dashboard';

      for (const [title, path] of screens) {
        await menu.click();
        await expect(dialog).toHaveAttribute('aria-modal', 'true');
        await expect(dialog).toHaveCSS('width', '300px');
        const current = dialog.getByRole('link', { name: currentTitle, exact: true });
        await expect(current).toHaveAttribute('aria-current', 'page');
        await expect(current).toBeFocused();
        await dialog.getByRole('link', { name: title, exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(await expectScreen(page, title, path)).toBeFocused();
        currentTitle = title;
        if (width === 375) await expectNoHorizontalScroll(page);
      }
    });

    test('cycles Tab and Shift+Tab in the drawer and restores the opener on Escape', async ({
      page,
    }) => {
      await page.goto('/does-not-exist');
      const menu = menuButton(page);
      const drawerId = await menu.getAttribute('aria-controls');
      expect(drawerId).toBeTruthy();
      const region = page.locator(`[id="${drawerId ?? ''}"]`);
      await expect(region).toHaveAttribute('inert', '');
      await menu.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Navigation' });
      const dashboard = dialog.getByRole('link', { name: 'Dashboard' });
      const close = dialog.getByRole('button', { name: 'Close navigation' });
      await expect(dashboard).toBeFocused();
      await expect(dashboard).toHaveCSS('outline-style', 'solid');
      const backgroundMain = page.locator('[inert] main');
      await expect(backgroundMain).toHaveCount(1);
      await backgroundMain.evaluate((main) => {
        main.focus();
      });
      await expect(dashboard).toBeFocused();
      await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');

      await page.keyboard.press('Shift+Tab');
      await expect(close).toBeFocused();
      await expect(close).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Tab');
      for (const [title] of screens) {
        const link = dialog.getByRole('link', { name: title, exact: true });
        await expect(link).toBeFocused();
        await expect(link).toHaveCSS('outline-style', 'solid');
        await page.keyboard.press('Tab');
      }
      await expect(close).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(region).toHaveAttribute('inert', '');
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await expect(menu).toBeFocused();
      await expect(page.locator('body')).toHaveCSS('overflow', 'visible');
    });
  });
}

test('captures the mobile dashboard and tests closing the drawer by backdrop, button and resize', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const menu = menuButton(page);
  const dialog = page.getByRole('dialog', { name: 'Navigation' });
  const create = page.getByRole('link', { name: 'Create a post' });
  await expect(menu).toHaveCSS('width', '44px');
  await expect(menu).toHaveCSS('height', '44px');
  await expect(create).toHaveCSS('white-space', 'nowrap');
  await expect(create).toHaveCSS('min-height', '42px');
  await expect(create).toHaveCSS('font-size', '10px');
  await expect(page.getByRole('banner').getByText('Workspace /')).toBeHidden();
  await expect(page.getByRole('main')).toHaveCSS('padding', '24px 16px 32px');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '28px');
  await page.screenshot({
    path: 'test-results/screenshots/dashboard-mobile-closed.png',
    animations: 'disabled',
  });

  await menu.click();
  await expect(dialog.getByRole('link', { name: 'Dashboard' })).toBeFocused();
  await expectNoHorizontalScroll(page);
  await page.screenshot({
    path: 'test-results/screenshots/dashboard-mobile-open.png',
    animations: 'disabled',
  });
  await page.mouse.click(360, 400);
  await expect(menu).toBeFocused();

  await menu.click();
  await dialog.getByRole('button', { name: 'Close navigation' }).click();
  await expect(menu).toBeFocused();

  await menu.click();
  await page.setViewportSize({ width: 1000, height: 812 });
  await expect(dialog).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await expect(page.locator('body')).toHaveCSS('overflow', 'visible');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(primaryNav(page).locator('a[aria-current="page"]')).toBeFocused();
  await page.setViewportSize({ width: 999, height: 812 });
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog).toHaveCount(0);
});

test('loads all eight bundled font faces without external requests or console errors', async ({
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
  const heading = await expectScreen(page, 'Dashboard', '/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(233, 232, 226)');
  await expect(page.locator('body')).toHaveCSS('font-family', /^"DM Sans",/);
  await expect(heading).toHaveCSS('font-family', /^"Bricolage Grotesque",/);
  const fonts = await page.evaluate(async () => {
    // The shell uses a subset of the available font roles. Exercise every shipped face.
    await Promise.all(
      ['DM Sans', 'Bricolage Grotesque'].flatMap((family) =>
        ['400', '500', '600', '700'].map((weight) =>
          document.fonts.load(`${weight} 14px "${family}"`),
        ),
      ),
    );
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
    ['DM Sans font licence', 'OFL-DMSans'],
    ['Bricolage Grotesque font licence', 'OFL-BricolageGrotesque'],
  ] as const) {
    const href = await page.locator(`link[rel="license"][title="${name}"]`).getAttribute('href');
    expect(href).toMatch(new RegExp('^/assets/' + file + '-[\\w-]+\\.txt$'));
    if (!href) throw new Error('Missing licence file URL for ' + name);
    const licence = await page.request.get(href);
    expect(licence.ok()).toBe(true);
    expect(await licence.text()).toContain('SIL OPEN FONT LICENSE Version 1.1');
  }
});

test.describe('reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

  test('removes shell motion while navigation and disclosure reach their final states', async ({
    page,
  }) => {
    await page.goto('/');
    const rail = page.getByRole('complementary');
    const create = page.getByRole('link', { name: 'Create a post' });
    const route = page.getByRole('main').locator(':scope > div');
    for (const element of [rail, create, route]) {
      await expect(element).toHaveCSS('transition-duration', '0s');
      await expect(element).toHaveCSS('transition-property', 'none');
      await expect(element).toHaveCSS('animation-name', 'none');
    }
    const rest = await create.boundingBox();
    await expect(create).toHaveCSS('background-color', 'rgb(213, 244, 0)');
    await create.hover();
    await expect(create).toHaveCSS('background-color', 'rgb(190, 219, 0)');
    expect(await create.boundingBox()).toEqual(rest);
    await page.mouse.down();
    await expect(create).toHaveCSS('background-color', 'rgb(169, 195, 0)');
    expect(await create.boundingBox()).toEqual(rest);
    await page.mouse.up();
    await expect(await expectScreen(page, 'Content studio', '/content-studio')).toBeFocused();

    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(rail).toHaveCSS('width', '80px');
    await page.setViewportSize({ width: 375, height: 812 });
    const menu = menuButton(page);
    await menu.click();
    const drawer = page.getByRole('dialog', { name: 'Navigation' });
    await expect(drawer).toHaveCSS('transition-duration', '0s');
    await expect(drawer).toHaveCSS('transform', 'none');
    await expect(drawer.getByRole('link', { name: 'Content studio' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await expect(drawer).toHaveCount(0);
  });
});
