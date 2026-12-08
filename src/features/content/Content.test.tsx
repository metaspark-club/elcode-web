import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { Post } from '../../api/posts';
import type { StrategyVersion } from '../../api/strategy';
import { appRoutes } from '../../app/router';
import { postPath } from '../../app/routes';
import { pillarRow, testPost, testVersion } from '../../test/contentFixtures';
import { fakeContentApi } from '../../test/fakeContentApi';
import { preloadPostRoutes } from '../../test/lazyRoutes';

beforeAll(preloadPostRoutes);

// Chromium covers real Escape, modal focus and the top layer in e2e/content.spec.ts.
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
});

function setup(versions: StrategyVersion[], posts: Post[] = [], path?: string) {
  const api = fakeContentApi(versions, posts);
  const queryClient = createQueryClient();
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [path ?? '/b/el-os/content-studio'],
  });
  render(
    <ApiProvider client={createApiClient('http://api.test', api.fetch)} queryClient={queryClient}>
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  return { api, router, queryClient, user: userEvent.setup() };
}

function openPost(post: Post, versions = [testVersion(1)]) {
  return setup(versions, [post], `/b/el-os/content-studio/posts/${post.id}`);
}

it('asks for a published version before any post can start', async () => {
  setup([]);
  expect(
    await screen.findByRole('heading', { name: 'Publish a strategy version first' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open Brand strategy' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy',
  );
  expect(screen.queryByRole('button', { name: 'New post' })).not.toBeInTheDocument();
});

it('lists posts with whether their brief is complete', async () => {
  setup(
    [testVersion(1)],
    [
      testPost({ missing: ['objective_id', 'pillar_id'] }, 'Spring trial'),
      {
        ...testPost({ complete: true, missing: [] }, 'Coach tips'),
        id: '019a9000-0000-7000-8000-000000000002',
      },
    ],
  );
  const list = await screen.findByRole('list', { name: 'Posts' });
  const rows = within(list).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('Spring trial');
  expect(rows[0]).toHaveTextContent('Needs objective, pillar');
  expect(rows[0]).toHaveTextContent('Strategy version 1');
  expect(rows[0]).toHaveTextContent('Started Dec 2, 2026');
  expect(rows[1]).toHaveTextContent('Brief complete');
});

it('creates a post on the latest version and opens its brief', async () => {
  const { api, user, router } = setup([testVersion(1), testVersion(2)]);
  await user.click(await screen.findByRole('button', { name: 'New post' }));
  const dialog = await screen.findByRole('dialog', { name: 'New post' });
  expect(within(dialog).getByLabelText('Strategy version')).toHaveValue('2');
  await user.click(within(dialog).getByRole('button', { name: 'Create post' }));
  expect(within(dialog).getByText('Give the post a name.')).toBeInTheDocument();
  expect(within(dialog).getByLabelText('Post name')).toHaveFocus();
  await user.type(within(dialog).getByLabelText('Post name'), '  Spring trial  ');
  await user.click(within(dialog).getByRole('button', { name: 'Create post' }));
  expect(await screen.findByRole('heading', { name: 'Spring trial', level: 1 })).toBeVisible();
  expect(router.state.location.pathname).toBe(
    `/b/el-os/content-studio/posts/${api.posts[0]?.id ?? ''}`,
  );
  expect(screen.getByLabelText('Customer action')).toHaveValue('message');
  expect(screen.getByText('Needs objective, audience group, pillar')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Content brief', current: 'step' })).toBeEnabled();
});

it('loads the brief with row labels and detail lines, and saves the full brief', async () => {
  const { api, user } = openPost(testPost());
  const objective = await screen.findByLabelText('Objective');
  await waitFor(() => {
    expect(objective).toBeEnabled();
  });
  const save = screen.getByRole('button', { name: 'Save brief' });
  expect(save).toBeDisabled();
  await user.selectOptions(objective, 'Get trial bookings');
  expect(
    screen.getByText('Metric: Trial bookings, from 10 to 40 by Mar 31, 2027.'),
  ).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Audience group'), 'Young professionals');
  await user.selectOptions(screen.getByLabelText('Pillar'), 'Training tips');
  await user.selectOptions(screen.getByLabelText('Customer action'), 'book');
  expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
  await user.click(save);
  expect(await screen.findByText('Saved as revision 2.')).toBeInTheDocument();
  expect(api.saves).toEqual([
    {
      expected_revision: 1,
      package_version: 1,
      objective_id: 'obj-1',
      segment_id: 'seg-1',
      pillar_id: 'pil-1',
      campaign_id: null,
      cta_id: null,
      customer_action: 'book',
      prices: [],
    },
  ]);
  expect(screen.getByText('Brief complete')).toBeInTheDocument();
  expect(save).toBeDisabled();
});

it('keeps the user’s choices after a conflict and saves them on the new revision', async () => {
  const post = testPost();
  const { api, user } = openPost(post);
  const pillar = await screen.findByLabelText('Pillar');
  await waitFor(() => {
    expect(pillar).toBeEnabled();
  });
  await user.selectOptions(pillar, 'Training tips');
  api.saveElsewhere(post.id, { customer_action: 'call' });
  await user.click(screen.getByRole('button', { name: 'Save brief' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Someone else saved this brief. Revision 2 has loaded; your choices are kept.',
  );
  expect(pillar).toHaveValue('pil-1');
  await user.click(screen.getByRole('button', { name: 'Save brief' }));
  expect(await screen.findByText('Saved as revision 3.')).toBeInTheDocument();
  expect(api.saves.map((save) => save.expected_revision)).toEqual([1, 2]);
});

it('does not overwrite a revision that loaded in the background while editing', async () => {
  const post = testPost();
  const { api, queryClient, user } = openPost(post);
  const pillar = await screen.findByLabelText('Pillar');
  await waitFor(() => {
    expect(pillar).toBeEnabled();
  });
  await user.selectOptions(pillar, 'Training tips');
  api.saveElsewhere(post.id, { customer_action: 'call' });
  await queryClient.refetchQueries({ queryKey: ['brands', post.brand_id, 'posts', post.id] });
  await user.click(screen.getByRole('button', { name: 'Save brief' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Someone else saved this brief.');
  expect(api.saves.map((save) => save.expected_revision)).toEqual([1]);
});

it('says when the reloaded brief already matches the user’s choices', async () => {
  const post = testPost();
  const { api, user } = openPost(post);
  const pillar = await screen.findByLabelText('Pillar');
  await waitFor(() => {
    expect(pillar).toBeEnabled();
  });
  await user.selectOptions(pillar, 'Training tips');
  api.saveElsewhere(post.id, { pillar_id: 'pil-1' });
  await user.click(screen.getByRole('button', { name: 'Save brief' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Someone else saved this brief with the same choices. Revision 2 has loaded.',
  );
});

it('shows the API’s message when a choice isn’t in the version', async () => {
  const { api, user } = openPost(testPost());
  const pillar = await screen.findByLabelText('Pillar');
  await waitFor(() => {
    expect(pillar).toBeEnabled();
  });
  await user.selectOptions(pillar, 'Training tips');
  api.failNextSave(400, 'BRIEF_REFERENCE_NOT_FOUND', 'Not in package version 1: pillar_id');
  await user.click(screen.getByRole('button', { name: 'Save brief' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Some choices aren’t in this strategy version. Not in package version 1: pillar_id',
  );
});

it('warns before moving to a version without the chosen rows, and clears only those', async () => {
  const { user } = openPost(testPost({ objective_id: 'obj-1', pillar_id: 'pil-1' }), [
    testVersion(1),
    testVersion(2, { pillars: [{ ...pillarRow, id: 'pil-2' }] }),
  ]);
  const version = await screen.findByLabelText('Strategy version');
  await waitFor(() => {
    expect(version).toBeEnabled();
  });
  await user.selectOptions(version, '2');
  const dialog = await screen.findByRole('dialog', { name: 'Move to version 2?' });
  expect(dialog).toHaveTextContent('Pillar: Training tips');
  expect(dialog).not.toHaveTextContent('Objective');
  await user.click(within(dialog).getByRole('button', { name: 'Stay on version 1' }));
  expect(version).toHaveValue('1');
  expect(screen.getByLabelText('Pillar')).toHaveValue('pil-1');

  await user.selectOptions(version, '2');
  await user.click(
    within(await screen.findByRole('dialog', { name: 'Move to version 2?' })).getByRole('button', {
      name: 'Move and clear',
    }),
  );
  expect(version).toHaveValue('2');
  expect(screen.getByLabelText('Pillar')).toHaveValue('');
  expect(screen.getByLabelText('Objective')).toHaveValue('obj-1');
  expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
});

it('moves to a version that has every chosen row without asking', async () => {
  const { user } = openPost(testPost({ objective_id: 'obj-1' }), [testVersion(1), testVersion(2)]);
  const version = await screen.findByLabelText('Strategy version');
  await waitFor(() => {
    expect(version).toBeEnabled();
  });
  await user.selectOptions(version, '2');
  await waitFor(() => {
    expect(version).toHaveValue('2');
  });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('adds, validates and removes prices, at most 20', async () => {
  const { api, user } = openPost(testPost());
  const add = await screen.findByRole('button', { name: 'Add price' });
  await user.click(add);
  expect(screen.getByLabelText('Item')).toHaveFocus();
  expect(screen.getByLabelText('Currency')).toHaveValue('EUR');
  await user.type(screen.getByLabelText('Item'), 'Trial class');
  await user.type(screen.getByLabelText('Amount'), '0');
  await user.click(screen.getByRole('button', { name: 'Save brief' }));
  expect(
    screen.getByText('Enter an amount above zero, with at most two decimals.'),
  ).toBeInTheDocument();
  expect(screen.getByLabelText('Amount')).toHaveFocus();
  expect(screen.getByLabelText('Amount')).toHaveAttribute('aria-invalid', 'true');
  expect(api.saves).toHaveLength(0);
  await user.clear(screen.getByLabelText('Amount'));
  await user.type(screen.getByLabelText('Amount'), '12.50');
  await user.selectOptions(screen.getByLabelText('Currency'), 'GBP');
  await user.click(screen.getByRole('button', { name: 'Save brief' }));
  expect(await screen.findByText('Saved as revision 2.')).toBeInTheDocument();
  expect(api.saves[0]?.prices).toEqual([{ item: 'Trial class', amount: 12.5, currency: 'GBP' }]);

  await user.click(screen.getByRole('button', { name: 'Remove price 1' }));
  expect(add).toHaveFocus();
  for (let index = 0; index < 20; index += 1) await user.click(add);
  expect(screen.getAllByRole('group', { name: /^Price \d+$/ })).toHaveLength(20);
  expect(add).toBeDisabled();
  expect(screen.getByText('You’ve added the most prices a post can have.')).toBeInTheDocument();
});

it('asks before leaving with unsaved changes', async () => {
  const { user, router } = openPost(testPost());
  const pillar = await screen.findByLabelText('Pillar');
  await waitFor(() => {
    expect(pillar).toBeEnabled();
  });
  await user.selectOptions(pillar, 'Training tips');
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  await user.click(screen.getByRole('link', { name: 'All posts' }));
  const dialog = await screen.findByRole('dialog', { name: 'Leave without saving?' });
  await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
  expect(router.state.location.pathname).toContain('/posts/');
  expect(pillar).toHaveValue('pil-1');
  await user.click(screen.getByRole('link', { name: 'All posts' }));
  await user.click(
    within(await screen.findByRole('dialog', { name: 'Leave without saving?' })).getByRole(
      'button',
      { name: 'Leave without saving' },
    ),
  );
  expect(await screen.findByRole('list', { name: 'Posts' })).toBeInTheDocument();
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});

it('shows loading, then an error with a retry', async () => {
  const api = fakeContentApi([testVersion(1)], [testPost()]);
  let fail = true;
  const fetcher: typeof fetch = (input, init) => {
    if (fail && input instanceof Request && new URL(input.url).pathname.endsWith('/posts')) {
      fail = false;
      return Promise.resolve(
        Response.json(
          { error: { code: 'INTERNAL_ERROR', message: 'Server down', request_id: 'x' } },
          { status: 500 },
        ),
      );
    }
    return api.fetch(input, init);
  };
  render(
    <ApiProvider
      client={createApiClient('http://api.test', fetcher)}
      queryClient={createQueryClient()}
    >
      <RouterProvider
        router={createMemoryRouter(appRoutes, { initialEntries: ['/b/el-os/content-studio'] })}
      />
    </ApiProvider>,
  );
  expect(await screen.findByText('Loading posts…')).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('list', { name: 'Posts' })).toHaveTextContent('Spring trial');
});

it('opens the brief when a link names the canvas of a draft without a design', async () => {
  const post = testPost();
  const { router, user } = setup([testVersion(1)], [post], postPath('el-os', post.id, 'canvas'));
  const brief = await screen.findByRole('button', { name: 'Content brief', current: 'step' });
  expect(screen.getByRole('button', { name: 'Editable canvas' })).toBeDisabled();
  // Choosing the brief clears the canvas link from the address.
  await user.click(brief);
  expect(router.state.location.search).toBe('');
});

it('opens the brief for an unknown stage', async () => {
  const post = testPost();
  setup([testVersion(1)], [post], `${postPath('el-os', post.id)}?stage=captions`);
  expect(
    await screen.findByRole('button', { name: 'Content brief', current: 'step' }),
  ).toBeInTheDocument();
});

it('shows not found for an unknown post', async () => {
  setup([testVersion(1)], [], '/b/el-os/content-studio/posts/unknown');
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
});
