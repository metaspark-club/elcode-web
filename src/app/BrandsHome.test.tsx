import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../api/ApiProvider';
import { createApiClient } from '../api/client';
import { BrandsHome } from './BrandsHome';

const brand = {
  id: '019a8f00-0000-7000-8000-000000000001',
  slug: 'el-os',
  name: 'EL-OS',
  created_at: '2026-11-23T00:00:00Z',
};
function setup(fetchImpl: typeof fetch) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <BrandsHome /> },
      { path: '/b/:brandSlug', element: <h1>Brand dashboard</h1> },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <ApiProvider
      client={createApiClient('http://api.test', fetchImpl)}
      queryClient={createQueryClient()}
    >
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  return router;
}

it('shows a loading status', () => {
  setup(() => new Promise<Response>(() => undefined));
  expect(screen.getByRole('status')).toHaveTextContent('Loading brands…');
  expect(screen.getByRole('heading', { level: 1, name: 'Brands' })).toHaveFocus();
  expect(document.title).toBe('Brands · Brandloom');
});

it('shows an error and Try again refetches', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({}, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ brands: [brand] }));
  const router = setup(fetchImpl);
  await screen.findByRole('heading', { name: 'Couldn’t load brands' });
  expect(
    screen.getByText('The API returned an unexpected response (HTTP 500).'),
  ).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => {
    expect(router.state.location.pathname).toBe('/b/el-os');
  });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it('shows the first-brand form and navigates to the created dashboard', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockImplementation((input) =>
      Promise.resolve(
        Response.json(
          input instanceof Request && input.method === 'POST' ? brand : { brands: [] },
          { status: input instanceof Request && input.method === 'POST' ? 201 : 200 },
        ),
      ),
    );
  const router = setup(fetchImpl);
  await screen.findByRole('heading', { name: 'Add your first brand' });
  expect(
    screen.getByText('Each brand has its own strategy package, files and posts.'),
  ).toBeInTheDocument();
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Brand name' }), 'EL-OS');
  await user.click(screen.getByRole('button', { name: 'Add brand' }));
  await waitFor(() => {
    expect(router.state.location.pathname).toBe('/b/el-os');
  });
});

it('redirects a list to its first brand', async () => {
  const router = setup(() =>
    Promise.resolve(Response.json({ brands: [brand, { ...brand, slug: 'second' }] })),
  );
  await waitFor(() => {
    expect(router.state.location.pathname).toBe('/b/el-os');
  });
  expect(router.state.historyAction).toBe('REPLACE');
});
