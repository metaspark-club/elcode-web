import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appRoutes } from './router';
import { screens } from './routes';
import { ApiProvider } from '../api/ApiProvider';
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

function renderShell(path = '/') {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  const result = render(
    <StrictMode>
      <ApiProvider
        client={createApiClient('http://api.test', () => {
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

it.each(expectedScreens)('renders the %s destination %s at %s', (_group, title, path) => {
  renderShell(path);
  const main = within(screen.getByRole('main'));
  const heading = main.getByRole('heading', { level: 1, name: title });
  expect(heading).toHaveAttribute('tabindex', '-1');
  expect(heading).not.toHaveFocus();
  const emptyTitle = screens.find((screen) => screen.path === path)?.emptyTitle;
  const placeholder = within(main.getByRole('region', { name: emptyTitle }));
  expect(placeholder.getByRole('heading', { level: 2 })).toBeInTheDocument();
  expect(placeholder.getByText(/later release/i)).toBeInTheDocument();
  expect(placeholder.queryByRole('button')).not.toBeInTheDocument();
  expect(document.title).toBe(`${title} · Brandloom`);

  const nav = within(screen.getByRole('navigation', { name: 'Primary' }));
  expect(nav.getAllByRole('link', { current: 'page' })).toEqual([
    nav.getByRole('link', { name: title }),
  ]);
});

it('renders an unknown path in the shell and focuses the dashboard after following the home link', async () => {
  const user = userEvent.setup();
  const { router } = renderShell('/does-not-exist');
  expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: 'Back to dashboard' }));
  expect(router.state.location.pathname).toBe('/');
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
  const { router } = renderShell('/intelligence');
  const heading = screen.getByRole('heading', { level: 1, name: 'Intelligence' });
  const link = within(screen.getByRole('navigation', { name: 'Primary' })).getByRole('link', {
    name: 'Intelligence',
  });
  link.focus();
  await act(() => router.navigate('/intelligence?tab=evidence'));
  expect(screen.getByRole('heading', { level: 1, name: 'Intelligence' })).toBe(heading);
  expect(link).toHaveFocus();
});
