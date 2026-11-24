import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import { appRoutes } from '../../app/router';
import { testBrand, untouched, testQuestion, testSection } from './testCatalog';

function setup(mode: 'success' | 'loading' | 'error' = 'success') {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const catalog = {
    sections: [
      testSection('basics'),
      ...Array.from({ length: 7 }, (_, i) => ({
        ...testSection('s3'),
        id: `s${String(i + 1)}`,
        title: `Section ${String(i + 1)}`,
        questions: [{ ...testQuestion('3.1'), id: `${String(i + 1)}.1` }],
      })),
    ],
  };
  let failing = mode === 'error';
  const client = createApiClient('http://api.test', (input) => {
    if (!(input instanceof Request)) throw new Error('Expected Request');
    if (input.url.endsWith('/brands'))
      return Promise.resolve(Response.json({ brands: [testBrand] }));
    if (mode === 'loading') return new Promise<Response>(() => undefined);
    if (failing)
      return Promise.resolve(
        Response.json(
          { error: { message: 'Unavailable', code: 'INTERNAL_SERVER_ERROR', request_id: 'error' } },
          { status: 500 },
        ),
      );
    if (input.url.endsWith('/package'))
      return Promise.resolve(
        Response.json({
          sections: [],
          basics_complete: false,
          latest_version: null,
          draft_changed: true,
          can_publish: false,
          blockers: [],
        }),
      );
    if (input.url.endsWith('/versions')) return Promise.resolve(Response.json({ versions: [] }));
    return Promise.resolve(
      Response.json(
        input.url.endsWith('/questions')
          ? catalog
          : {
              answers: [
                { ...untouched('B1'), state: 'answered' },
                { ...untouched('1.1'), state: 'decide_later' },
                { ...untouched('2.1'), value: { 's3.segments': [{ id: 'a', name: 'Draft' }] } },
              ],
            },
      ),
    );
  });
  render(
    <ApiProvider client={client} queryClient={createQueryClient()}>
      <RouterProvider
        router={createMemoryRouter(appRoutes, { initialEntries: ['/b/el-os/brand-strategy'] })}
      />
    </ApiProvider>,
  );
  return () => {
    failing = false;
  };
}
afterEach(() => vi.unstubAllGlobals());
it('shows loading strategy', async () => {
  setup('loading');
  expect(await screen.findByText('Loading strategy…')).toBeInTheDocument();
});
it('shows an error and retries both queries', async () => {
  const recover = setup('error');
  expect(
    await screen.findByRole('heading', { name: 'Couldn’t load the strategy' }),
  ).toBeInTheDocument();
  recover();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Your seven sections' })).toBeInTheDocument();
});
it('shows totals, brand basics and seven cards with states and counts', async () => {
  setup();
  expect(await screen.findByText('1 of 8 questions answered')).toBeInTheDocument();
  expect(screen.getAllByText('1 left for later').length).toBeGreaterThan(0);
  expect(screen.getByRole('link', { name: 'Edit brand basics' })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/basics',
  );
  const list = screen.getByRole('list');
  expect(within(list).getAllByRole('listitem')).toHaveLength(7);
  expect(within(list).getByText('Ready to review')).toBeInTheDocument();
  expect(within(list).getAllByText('Add details')).toHaveLength(5);
  expect(within(list).getByText('In progress')).toBeInTheDocument();
  expect(within(list).getByRole('link', { name: /Section 3/ })).toHaveAttribute(
    'href',
    '/b/el-os/brand-strategy/s3',
  );
});
