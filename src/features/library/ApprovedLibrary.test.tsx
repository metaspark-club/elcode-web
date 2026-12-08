import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { LibraryItem } from '../../api/library';
import { appRoutes } from '../../app/router';
import { brandPath, postPath } from '../../app/routes';
import { testPost, testVersion } from '../../test/contentFixtures';
import { fakeContentApi } from '../../test/fakeContentApi';
import { fakeLibraryApi, libraryItem as item } from '../../test/fakeLibraryApi';
import { testBrand } from '../strategy/testCatalog';

/** The cards only, not the tag lists inside them. */
function cards() {
  return Array.from(screen.getByRole('list', { name: 'Approved posts' }).children) as HTMLElement[];
}

const libraryPath = brandPath(testBrand.slug, '/approved-library');

interface Options {
  items?: LibraryItem[];
  pageSize?: number;
  failList?: number;
}

function setup({ items, pageSize = 25, failList = 0 }: Options = {}) {
  const content = fakeContentApi([testVersion(1)], [testPost()]);
  const api = fakeLibraryApi(content, items);
  api.pageSize = pageSize;
  api.failList = failList;
  const fetch = api.fetch;
  const router = createMemoryRouter(appRoutes, { initialEntries: [libraryPath] });
  render(
    <ApiProvider
      client={createApiClient('http://api.test', fetch)}
      queryClient={createQueryClient()}
    >
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  return { api, router, user: userEvent.setup() };
}

beforeAll(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      },
    },
  });
});

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('lists approved posts with their PNG previews and details', async () => {
  setup();
  expect(await screen.findByText('Loading approved posts…')).toHaveAttribute('role', 'status');
  await screen.findByRole('list', { name: 'Approved posts' });
  expect(cards()).toHaveLength(2);
  const first = within(cards()[0] as HTMLElement);
  expect(first.getByRole('heading', { name: 'Post 1' })).toBeInTheDocument();
  expect(first.getByRole('img', { name: 'Approved poster for Post 1' })).toHaveAttribute(
    'src',
    'https://storage.test/preview-1.png',
  );
  expect(first.getByText('training')).toBeInTheDocument();
  expect(first.getByText(/Strategy version 1/)).toBeInTheDocument();
  expect(first.getByText(/Design version 2/)).toBeInTheDocument();
  expect(screen.getByText('2 approved posts')).toBeInTheDocument();
});

it('shows an empty library with a way to the content studio', async () => {
  setup({ items: [] });
  expect(await screen.findByRole('heading', { name: 'No approved posts yet' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open Content studio' })).toHaveAttribute(
    'href',
    brandPath(testBrand.slug, '/content-studio'),
  );
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
});

it('shows a load error with Try again', async () => {
  const { user } = setup({ failList: 1 });
  expect(await screen.findByRole('alert')).toHaveTextContent('The library is down.');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('list', { name: 'Approved posts' })).toBeInTheDocument();
});

it('searches by name or tag and keeps the search in the URL', async () => {
  const { api, router, user } = setup();
  await screen.findByRole('list', { name: 'Approved posts' });
  await user.type(screen.getByRole('searchbox', { name: 'Search approved posts' }), 'summer');
  await waitFor(() => {
    expect(cards()).toHaveLength(1);
  });
  expect(screen.getByRole('heading', { name: 'Post 2' })).toBeInTheDocument();
  expect(api.lists.at(-1)?.get('q')).toBe('summer');
  expect(router.state.location.search).toBe('?q=summer');
});

it('filters by one tag', async () => {
  const { api, router, user } = setup();
  await screen.findByRole('list', { name: 'Approved posts' });
  await user.selectOptions(screen.getByRole('combobox', { name: 'Tag' }), 'training');
  await waitFor(() => {
    expect(cards()).toHaveLength(1);
  });
  expect(api.lists.at(-1)?.get('tag')).toBe('training');
  expect(router.state.location.search).toBe('?tag=training');
});

it('says when nothing matches and clears the search', async () => {
  const { user } = setup();
  await screen.findByRole('list', { name: 'Approved posts' });
  await user.type(screen.getByRole('searchbox', { name: 'Search approved posts' }), 'nothing');
  expect(await screen.findByRole('heading', { name: 'No posts match' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Clear search' }));
  await waitFor(() => {
    expect(cards()).toHaveLength(2);
  });
  expect(screen.getByRole('searchbox', { name: 'Search approved posts' })).toHaveValue('');
});

it('loads the next page with Show more', async () => {
  const { api, user } = setup({ items: [item(1), item(2), item(3)], pageSize: 2 });
  await screen.findByRole('list', { name: 'Approved posts' });
  expect(cards()).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'Show more' }));
  await waitFor(() => {
    expect(cards()).toHaveLength(3);
  });
  expect(api.lists.at(-1)?.get('cursor')).toBe('2');
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
});

it('downloads the approved PNG as an attachment', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const { api, user } = setup();
  await screen.findByRole('list', { name: 'Approved posts' });
  const card = within(cards()[0] as HTMLElement);
  await user.click(card.getByRole('button', { name: 'Download PNG for Post 1' }));
  await waitFor(() => {
    expect(click).toHaveBeenCalledOnce();
  });
  expect(api.downloads).toEqual([item(1).post_id]);
  const link = click.mock.contexts[0] as HTMLAnchorElement;
  expect(link.href).toBe('https://storage.test/download.png');
  expect(link.download).toBe('post.png');
});

it('starts a new draft from an approved post and opens it', async () => {
  const { api, router, user } = setup();
  await screen.findByRole('list', { name: 'Approved posts' });
  const card = within(cards()[0] as HTMLElement);
  await user.click(card.getByRole('button', { name: 'New draft from Post 1' }));
  const dialog = await screen.findByRole('dialog', { name: 'New draft from Post 1' });
  const name = within(dialog).getByRole('textbox', { name: 'Draft name' });
  expect(name).toHaveValue('Post 1');
  await user.clear(name);
  await user.click(within(dialog).getByRole('button', { name: 'Create draft' }));
  expect(within(dialog).getByText('Give the draft a name.')).toBeVisible();
  await user.type(name, 'Post 1 again');
  await user.click(within(dialog).getByRole('button', { name: 'Create draft' }));
  await waitFor(() => {
    expect(router.state.location.pathname).toBe(postPath(testBrand.slug, 'copy-post'));
  });
  expect(api.drafts).toEqual([{ postId: item(1).post_id, name: 'Post 1 again' }]);
});

it('shows the large preview, caption and approval history in details', async () => {
  const { user } = setup();
  await screen.findByRole('list', { name: 'Approved posts' });
  const card = within(cards()[0] as HTMLElement);
  await user.click(card.getByRole('button', { name: 'View details for Post 1' }));
  const dialog = await screen.findByRole('dialog', { name: 'Post 1' });
  expect(await within(dialog).findByText(/Try a morning session\./)).toBeVisible();
  const history = within(dialog).getByRole('list', { name: 'Approval history' });
  expect(within(history).getAllByRole('listitem')).toHaveLength(2);
  expect(within(history).getByText(/Design version 1/)).toBeInTheDocument();
  expect(within(dialog).getByRole('img', { name: 'Approved poster for Post 1' })).toBeVisible();
});

it('offers to reload previews when a preview link has expired', async () => {
  const { api, user } = setup();
  const list = await screen.findByRole('list', { name: 'Approved posts' });
  const image = within(list).getByRole('img', { name: 'Approved poster for Post 1' });
  act(() => {
    fireEvent.error(image);
  });
  expect(within(list).getByText('Preview unavailable')).toBeVisible();
  const before = api.lists.length;
  await user.click(within(list).getByRole('button', { name: 'Reload previews' }));
  await waitFor(() => {
    expect(api.lists.length).toBeGreaterThan(before);
  });
});

it('follows the URL when a link clears the search', async () => {
  const { router, user } = setup();
  await screen.findByRole('list', { name: 'Approved posts' });
  const search = screen.getByRole('searchbox', { name: 'Search approved posts' });
  await user.type(search, 'summer');
  await waitFor(() => {
    expect(router.state.location.search).toBe('?q=summer');
  });
  await act(() => router.navigate(libraryPath));
  expect(search).toHaveValue('');
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(router.state.location.search).toBe('');
  await waitFor(() => {
    expect(cards()).toHaveLength(2);
  });
});

it('shows a failed search as an error, not as the previous results', async () => {
  const { api, user } = setup();
  await screen.findByRole('list', { name: 'Approved posts' });
  api.failList = 1;
  await user.selectOptions(screen.getByRole('combobox', { name: 'Tag' }), 'training');
  expect(await screen.findByRole('alert')).toHaveTextContent('The library is down.');
  expect(screen.queryByRole('list', { name: 'Approved posts' })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Tag' })).toHaveValue('training');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => {
    expect(cards()).toHaveLength(1);
  });
});
