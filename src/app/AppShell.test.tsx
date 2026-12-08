import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { testCatalog } from '../features/strategy/testCatalog';
import { appRoutes } from './router';
import { brandPath, screens } from './routes';
import { brandsQueryKey } from '../api/brands';
import { settingsKey } from '../api/settings';
import { ApiProvider, createQueryClient } from '../api/ApiProvider';
import { createApiClient } from '../api/client';

const expectedScreens = [
  ['Workspace', 'Dashboard', '/'],
  ['Workspace', 'Brand strategy', '/brand-strategy'],
  ['Workspace', 'Asset library', '/asset-library'],
  ['Workspace', 'Intelligence', '/intelligence'],
  ['Create', 'Content studio', '/content-studio'],
  ['Create', 'Canvas', '/canvas'],
  ['Create', 'Approved library', '/approved-library'],
  ['Preferences', 'Settings', '/settings'],
] as const;

const preferenceKey = 'launchpad-sidebar-collapsed';

function setMobile(matches: boolean) {
  vi.stubGlobal('matchMedia', () => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const brand = {
  id: '019a8f00-0000-7000-8000-000000000001',
  slug: 'el-os',
  name: 'EL-OS',
  created_at: '2026-11-23T00:00:00Z',
};

function renderShell(path = '/b/el-os') {
  const queryClient = createQueryClient();
  queryClient.setQueryData(brandsQueryKey, [brand]);
  queryClient.setQueryData(settingsKey, {
    timezone: 'Europe/London',
    default_customer_action: 'message',
    revision: 1,
    updated_at: '2026-11-24T10:00:00Z',
  });
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  const result = render(
    <StrictMode>
      <ApiProvider
        queryClient={queryClient}
        client={createApiClient('http://api.test', (input) => {
          if (input instanceof Request && input.url === 'http://api.test/settings')
            return Promise.resolve(
              Response.json({
                timezone: 'Europe/London',
                default_customer_action: 'message',
                revision: 1,
                updated_at: '2026-11-24T10:00:00Z',
              }),
            );
          if (input instanceof Request && input.url === 'http://api.test/brands')
            return Promise.resolve(Response.json({ brands: [brand] }));
          if (input instanceof Request && input.url.endsWith('/strategy/questions'))
            return Promise.resolve(Response.json(testCatalog));
          if (input instanceof Request && input.url.endsWith('/strategy/answers'))
            return Promise.resolve(Response.json({ answers: [] }));
          if (input instanceof Request && input.url.endsWith('/strategy/suggestions'))
            return Promise.resolve(Response.json({ suggestions: [] }));
          if (input instanceof Request && input.url.endsWith('/dashboard/next-action'))
            return Promise.resolve(Response.json(null));
          if (input instanceof Request && input.url.endsWith('/follow-up-questions'))
            return Promise.resolve(Response.json({ questions: [] }));
          if (input instanceof Request && input.url.endsWith('/facts'))
            return Promise.resolve(Response.json({ facts: [] }));
          if (input instanceof Request && /\/files\?archived=(true|false)$/.test(input.url))
            return Promise.resolve(Response.json({ files: [] }));
          if (input instanceof Request && input.url.endsWith('/evidence?status=proposed'))
            return Promise.resolve(Response.json({ items: [], next_cursor: null }));
          if (input instanceof Request && input.url.endsWith('/review-queue/files'))
            return Promise.resolve(Response.json({ files: [] }));
          if (input instanceof Request && input.url.endsWith('/posts'))
            return Promise.resolve(Response.json({ posts: [] }));
          if (input instanceof Request && input.url.endsWith('/strategy/versions'))
            return Promise.resolve(Response.json({ versions: [] }));
          if (input instanceof Request && new URL(input.url).pathname.endsWith('/library'))
            return Promise.resolve(
              Response.json({ items: [], total: 0, tags: [], next_cursor: null }),
            );
          throw new Error('Unexpected API request');
        })}
      >
        <RouterProvider router={router} />
      </ApiProvider>
    </StrictMode>,
  );
  return { ...result, router };
}

beforeEach(() => {
  setMobile(false);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('defines eight ordered destinations with unique paths', () => {
  expect(screens.map(({ group, title, path }) => [group, title, path])).toEqual(expectedScreens);
  expect(new Set(screens.map(({ path }) => path)).size).toBe(8);
});

it.each(expectedScreens)('renders the %s destination %s at %s', async (_group, title, path) => {
  renderShell(brandPath('el-os', path));
  const main = within(screen.getByRole('main'));
  const heading = main.getByRole('heading', { level: 1, name: title });
  expect(heading).toHaveAttribute('tabindex', '-1');
  expect(heading).not.toHaveFocus();
  const emptyTitle = screens.find((screen) => screen.path === path)?.emptyTitle;
  if (path === '/') {
    expect(
      within(main.getByRole('region', { name: 'Next action' })).getByRole('heading', { level: 2 }),
    ).toBeInTheDocument();
    expect(await main.findByText('No open follow-up questions.')).toBeInTheDocument();
  } else if (path === '/brand-strategy') {
    expect(await main.findByRole('heading', { name: 'Your seven sections' })).toBeInTheDocument();
  } else if (path === '/intelligence') {
    expect(main.getByRole('button', { name: 'Review queue', pressed: true })).toBeInTheDocument();
    expect(
      await main.findByRole('heading', { name: 'No files need usage review' }),
    ).toBeInTheDocument();
  } else if (path === '/asset-library') {
    const empty = within(await main.findByRole('region', { name: 'No files yet' }));
    expect(empty.getByRole('button', { name: 'Add files or notes' })).toBeInTheDocument();
  } else if (path === '/content-studio') {
    expect(
      await main.findByRole('heading', { name: 'Publish a strategy version first' }),
    ).toBeInTheDocument();
  } else if (path === '/approved-library') {
    expect(await main.findByRole('heading', { name: 'No approved posts yet' })).toBeInTheDocument();
    expect(main.getByRole('link', { name: 'Open Content studio' })).toBeInTheDocument();
  } else if (path === '/settings') {
    expect(await main.findByRole('heading', { name: 'Workspace defaults' })).toBeInTheDocument();
    expect(main.getByRole('heading', { name: 'System check' })).toBeInTheDocument();
  } else {
    const placeholder = within(main.getByRole('region', { name: emptyTitle }));
    expect(placeholder.getByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(placeholder.getByText(/later release/i)).toBeInTheDocument();
    expect(placeholder.queryByRole('button')).not.toBeInTheDocument();
  }
  expect(document.title).toBe(`${title} · Brandloom`);

  const nav = within(screen.getByRole('navigation', { name: 'Primary' }));
  expect(nav.getAllByRole('link', { current: 'page' })).toEqual([
    nav.getByRole('link', { name: title }),
  ]);
});

it('renders an unknown path in the shell and focuses the dashboard after following the home link', async () => {
  const user = userEvent.setup();
  const { router } = renderShell('/b/el-os/does-not-exist');
  expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: 'Back to dashboard' }));
  expect(router.state.location.pathname).toBe('/b/el-os');
  expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toHaveFocus();
});

it('toggles and restores the stored sidebar preference while keeping the nav names', async () => {
  const user = userEvent.setup();
  const { unmount } = renderShell();
  const collapse = screen.getByRole('button', { name: 'Collapse sidebar' });
  expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await user.click(collapse);
  expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(screen.getByRole('link', { name: 'Brand strategy' })).toBeInTheDocument();
  expect(localStorage.getItem(preferenceKey)).toBe('true');

  unmount();
  renderShell();
  await user.click(screen.getByRole('button', { name: 'Expand sidebar' }));
  expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  expect(localStorage.getItem(preferenceKey)).toBe('false');
});

it('keeps the collapse control working when storage reads and writes throw', async () => {
  const user = userEvent.setup();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('Storage unavailable', 'SecurityError');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage unavailable', 'SecurityError');
  });

  renderShell();
  await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
  expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await user.click(screen.getByRole('button', { name: 'Expand sidebar' }));
  expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
});

it('traps the drawer focus, closes on Escape and restores the opener', async () => {
  setMobile(true);
  const user = userEvent.setup();
  renderShell();
  const main = screen.getByRole('main');
  const opener = screen.getByRole('button', { name: 'Open navigation' });
  await user.click(opener);

  const dialog = screen.getByRole('dialog', { name: 'Navigation' });
  const first = within(dialog).getByRole('link', { name: 'Dashboard' });
  const last = within(dialog).getByRole('button', { name: 'Close navigation' });
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(main.closest('[inert]')).toBeInTheDocument();
  expect(document.body.style.overflow).toBe('hidden');
  expect(first).toHaveFocus();
  await user.tab({ shift: true });
  expect(last).toHaveFocus();
  await user.tab();
  expect(first).toHaveFocus();

  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(dialog).toHaveAttribute('inert');
  expect(main.closest('[inert]')).toBeNull();
  expect(document.body.style.overflow).toBe('');
  expect(opener).toHaveAttribute('aria-expanded', 'false');
  expect(opener).toHaveFocus();
});

it('keeps the screen mounted and focus in place when only the query changes', async () => {
  const { router } = renderShell('/b/el-os/intelligence');
  const heading = screen.getByRole('heading', { level: 1, name: 'Intelligence' });
  const link = within(screen.getByRole('navigation', { name: 'Primary' })).getByRole('link', {
    name: 'Intelligence',
  });
  link.focus();
  await act(() => router.navigate('/b/el-os/intelligence?tab=evidence'));
  expect(screen.getByRole('heading', { level: 1, name: 'Intelligence' })).toBe(heading);
  expect(link).toHaveFocus();
});

it("Escape in the Brands dialog doesn't close the mobile drawer", async () => {
  setMobile(true);
  const user = userEvent.setup();
  renderShell();
  await user.click(screen.getByRole('button', { name: 'Open navigation' }));
  await user.click(screen.getByRole('button', { name: 'EL-OS Switch brand' }));
  const brands = screen.getByRole('dialog', { name: 'Brands' });
  fireEvent.keyDown(brands, { key: 'Escape' });
  expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeInTheDocument();
  if (!(brands instanceof HTMLDialogElement)) throw new Error('Expected native dialog');
  brands.close();
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Brands' })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeInTheDocument();
});

// jsdom lacks native dialog methods; real Escape and focus behavior is covered in Playwright.
beforeAll(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      },
    },
  });
});
