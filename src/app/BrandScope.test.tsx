import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../api/ApiProvider';
import { createApiClient } from '../api/client';
import { appRoutes } from './router';

const brand = {
  id: '019a8f00-0000-7000-8000-000000000001',
  slug: 'el-os',
  name: 'EL-OS',
  created_at: '2026-11-23T00:00:00Z',
};
function setup(
  path: string,
  fetchImpl: typeof fetch = () => Promise.resolve(Response.json({ brands: [brand] })),
) {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  const queryClient = createQueryClient();
  render(
    <ApiProvider
      client={createApiClient('http://api.test', (input, init) =>
        input instanceof Request && input.url.endsWith('/settings')
          ? Promise.resolve(
              Response.json({
                timezone: 'Europe/London',
                default_customer_action: 'message',
                revision: 1,
                updated_at: '2026-11-24T10:00:00Z',
              }),
            )
          : fetchImpl(input, init),
      )}
      queryClient={queryClient}
    >
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  return queryClient;
}
afterEach(() => vi.unstubAllGlobals());

it('shows Brand not found with a link to choose a brand', async () => {
  setup('/b/missing');
  await screen.findByRole('heading', { name: 'Brand not found' });
  expect(screen.getByText('There’s no brand at this address.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Choose a brand' })).toHaveAttribute('href', '/');
});

it('renders a known brand in the shell switcher', async () => {
  setup('/b/el-os');
  await screen.findByRole('heading', { name: 'Dashboard' });
  expect(screen.getByRole('button', { name: 'EL-OS Switch brand' })).toHaveAttribute(
    'aria-haspopup',
    'dialog',
  );
});

it('shows the standalone not-found page outside a brand', async () => {
  setup('/unknown');
  await screen.findByRole('heading', { name: 'Page not found' });
  expect(screen.getByRole('link', { name: 'Go to your brands' })).toHaveAttribute('href', '/');
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
});

it('keeps the brand screens when a background refresh of the brands fails', async () => {
  let calls = 0;
  const queryClient = setup('/b/el-os', () => {
    calls += 1;
    return Promise.resolve(
      calls === 1
        ? Response.json({ brands: [brand] })
        : Response.json(
            { error: { code: 'HTTP_ERROR', message: 'Down', request_id: 'r' } },
            { status: 503 },
          ),
    );
  });
  await screen.findByRole('heading', { name: 'Dashboard' });
  await act(() => queryClient.refetchQueries({ queryKey: ['brands'] }));
  expect(queryClient.getQueryState(['brands'])?.status).toBe('error');
  expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  expect(screen.queryByText('Couldn’t load brands')).not.toBeInTheDocument();
});
