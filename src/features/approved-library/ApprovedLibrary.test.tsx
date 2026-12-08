import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import { appRoutes } from '../../app/router';
import { fakeLibraryApi, libraryCaption, libraryDraft } from '../../test/libraryFixtures';

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
});

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(api = fakeLibraryApi()) {
  const router = createMemoryRouter(appRoutes, { initialEntries: ['/b/el-os/approved-library'] });
  render(
    <ApiProvider
      client={createApiClient('http://api.test', api.fetch)}
      queryClient={createQueryClient()}
    >
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  return { api, router, user: userEvent.setup() };
}

it('lists only the current page with approval metadata and the brand-wide count', async () => {
  const { api } = setup();
  expect(await screen.findByRole('heading', { name: 'Approved. Ready to go.' })).toBeVisible();
  const list = await screen.findByRole('list', { name: 'Approved posts' });
  const card = within(list).getByRole('listitem');
  expect(within(card).getByRole('heading', { name: 'Spring trial' })).toBeVisible();
  expect(card).toHaveTextContent('Approved Dec 4, 2026 · Strategy version 1');
  expect(card).toHaveTextContent('Tags · launch');
  expect(screen.getByText('2 approved posts')).toBeVisible();
  expect(
    api.requests.some(({ url }) => url.pathname === `/brands/${libraryDraft.brand_id}/library`),
  ).toBe(true);
});

it('debounces server search by tag, keeps the total, and clears a search with no matches', async () => {
  const { api, user } = setup();
  await screen.findByRole('heading', { name: 'Spring trial' });
  const search = screen.getByRole('searchbox', { name: 'Search approved posts' });
  await user.type(search, 'TRAIN');
  expect(api.requests.filter(({ url }) => url.searchParams.has('q'))).toHaveLength(0);
  expect(await screen.findByRole('heading', { name: 'Coach tips' })).toBeVisible();
  expect(api.requests.flatMap(({ url }) => url.searchParams.getAll('q'))).toEqual(['TRAIN']);
  expect(screen.getByText('2 approved posts')).toBeVisible();
  expect(search).toHaveFocus();

  await user.clear(search);
  await user.type(search, 'missing');
  expect(await screen.findByRole('heading', { name: 'No posts match your filters' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(await screen.findByRole('heading', { name: 'Spring trial' })).toBeVisible();
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
});

it('filters with the server tag parameter and starts again from the first page', async () => {
  const { api, user } = setup();
  await user.click(await screen.findByRole('button', { name: 'Load more' }));
  await screen.findByRole('heading', { name: 'Coach tips' });
  const training = screen.getByRole('button', { name: 'training' });
  await user.click(training);
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: 'Spring trial' })).not.toBeInTheDocument(),
  );
  expect(await screen.findByRole('heading', { name: 'Coach tips' })).toBeVisible();
  expect(training).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('2 approved posts')).toBeVisible();
  const tagged = api.requests.find(({ url }) => url.searchParams.get('tag') === 'training');
  expect(tagged?.url.searchParams.has('cursor')).toBe(false);
  await user.click(screen.getByRole('button', { name: 'All tags' }));
  expect(await screen.findByRole('heading', { name: 'Spring trial' })).toBeVisible();
});

it('retries a failed next cursor without dropping existing posts and appends the last page', async () => {
  const { api, user } = setup();
  api.failures.add('next');
  await user.click(await screen.findByRole('button', { name: 'Load more' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load more posts');
  expect(screen.getByRole('heading', { name: 'Spring trial' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Load more' }));
  expect(await screen.findByRole('heading', { name: 'Coach tips' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Spring trial' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  expect(api.requests.flatMap(({ url }) => url.searchParams.getAll('cursor'))).toEqual(['1', '1']);
});

it('refreshes a broken thumbnail and offers a manual retry if the replacement fails', async () => {
  const { api, user } = setup();
  const button = await screen.findByRole('button', { name: 'Preview Spring trial' });
  fireEvent.error(within(button).getByAltText(''));
  const refreshed = await within(button).findByAltText('');
  expect(refreshed).toHaveAttribute('src', expect.stringContaining('fresh-1'));
  fireEvent.error(refreshed);
  expect(await screen.findByText('PNG preview unavailable')).toBeVisible();
  expect(api.requests.filter(({ url }) => /\/library\/[^/]+$/.test(url.pathname))).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: 'Retry preview' }));
  expect(await within(button).findByAltText('')).toHaveAttribute(
    'src',
    expect.stringContaining('fresh-2'),
  );
});

it('opens approval history and the caption, with a retry if the details fail', async () => {
  const { api, user } = setup();
  api.failures.add('detail');
  await user.click(await screen.findByRole('button', { name: 'View approval history' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Spring trial' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Couldn’t load post details');
  await user.click(dialog.getByRole('button', { name: 'Try again' }));
  expect(await dialog.findByRole('heading', { name: 'Approval history' })).toBeVisible();
  expect(dialog.getByText('Design version 2 approved on', { exact: false })).toBeVisible();
  expect(dialog.getByText(libraryCaption.replace('\n', ' '))).toBeVisible();
  expect(dialog.getByRole('img', { name: 'Spring trial approved artwork' })).toBeVisible();
});

it('requests a fresh signed attachment for a PNG download and reports a failed request', async () => {
  const { api, user } = setup();
  api.failures.add('download');
  const downloads: HTMLAnchorElement[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this);
  });
  await user.click(await screen.findByRole('button', { name: 'Download PNG' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t download the PNG');
  expect(downloads).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Download PNG' }));
  await waitFor(() => {
    expect(downloads).toHaveLength(1);
  });
  expect(downloads[0]).toHaveAttribute('href', api.downloadUrl);
  expect(downloads[0]).toHaveAttribute('download', 'spring-trial.png');
});

it('copies an approved post and opens the new draft after a successful retry', async () => {
  const { api, router, user } = setup();
  api.failures.add('draft');
  await user.click(await screen.findByRole('button', { name: 'New draft' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t create a new draft');
  await user.click(screen.getByRole('button', { name: 'New draft' }));
  expect(await screen.findByRole('heading', { name: libraryDraft.name, level: 1 })).toBeVisible();
  expect(router.state.location.pathname).toBe(`/b/el-os/content-studio/posts/${libraryDraft.id}`);
  expect(
    api.requests.filter(
      ({ method, url }) => method === 'POST' && url.pathname.endsWith('/new-draft'),
    ),
  ).toHaveLength(2);
});

it('shows an actionable error and distinguishes an empty library from a filtered one', async () => {
  const api = fakeLibraryApi([]);
  api.failures.add('list');
  const { user } = setup(api);
  expect(
    await screen.findByRole('heading', { name: 'Couldn’t load approved posts' }),
  ).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'No approved posts yet' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open Content studio' })).toHaveAttribute(
    'href',
    '/b/el-os/content-studio',
  );
  expect(screen.getByText('0 approved posts')).toBeVisible();
});
