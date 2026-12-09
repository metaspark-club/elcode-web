import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import { appRoutes } from '../../app/router';

const brand = {
  id: '019a8f00-0000-7000-8000-000000000001',
  slug: 'el-os',
  name: 'EL-OS',
  created_at: '2026-11-23T00:00:00Z',
};
const other = {
  ...brand,
  id: '019a8f00-0000-7000-8000-000000000002',
  slug: 'elcoder',
  name: 'ELCODER',
};
async function setup(
  post: () => Promise<Response> = () => Promise.resolve(Response.json(other, { status: 201 })),
) {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockImplementation((input) =>
      input instanceof Request && input.method === 'POST'
        ? post()
        : Promise.resolve(Response.json({ brands: [brand, other] })),
    );
  const router = createMemoryRouter(appRoutes, { initialEntries: ['/b/el-os/settings'] });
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
      queryClient={createQueryClient()}
    >
      <RouterProvider router={router} />
    </ApiProvider>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'EL-OS Switch brand' }));
  return { router, user, fetchImpl, dialog: screen.getByRole('dialog', { name: 'Brands' }) };
}
afterEach(() => vi.unstubAllGlobals());

it('opens from the switcher and marks the current brand, preserving the screen in links', async () => {
  const { dialog, user, router } = await setup();
  expect(dialog).toBeInstanceOf(HTMLDialogElement);
  expect(dialog).toHaveAttribute('open');
  expect(within(dialog).getByRole('link', { name: 'EL-OS Current' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  const link = within(dialog).getByRole('link', { name: 'ELCODER' });
  expect(link).toHaveAttribute('href', '/b/elcoder/settings');
  await user.click(link);
  expect(router.state.location.pathname).toBe('/b/elcoder/settings');
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: 'Brands' })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('button', { name: 'ELCODER Switch brand' })).toBeInTheDocument();
});

it('shows an inline error for a blank name and clears it on typing', async () => {
  const { user, dialog, fetchImpl } = await setup();
  await user.click(within(dialog).getByRole('button', { name: 'Add brand' }));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a brand name.');
  const input = within(dialog).getByRole('textbox', { name: 'Brand name' });
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(input).toHaveAccessibleDescription('Enter a brand name.');
  await user.type(input, 'Acme');
  expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  expect(
    fetchImpl.mock.calls.every(([input]) => input instanceof Request && input.method === 'GET'),
  ).toBe(true);
});

it('keeps the dialog open on a 409 and resets old errors when reopened', async () => {
  const { dialog, user } = await setup(() =>
    Promise.resolve(
      Response.json(
        {
          error: {
            code: 'BRAND_EXISTS',
            message: 'A brand with this name, or one too similar to it, already exists.',
            request_id: 'duplicate',
          },
        },
        { status: 409 },
      ),
    ),
  );
  await user.type(within(dialog).getByRole('textbox', { name: 'Brand name' }), 'EL-OS');
  await user.click(within(dialog).getByRole('button', { name: 'Add brand' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'A brand with this name, or one too similar to it, already exists.',
  );
  expect(dialog).toHaveAttribute('open');
  await user.click(within(dialog).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
  await user.click(screen.getByRole('button', { name: 'EL-OS Switch brand' }));
  const reopened = screen.getByRole('dialog', { name: 'Brands' });
  expect(within(reopened).queryByRole('alert')).not.toBeInTheDocument();
  expect(within(reopened).getByRole('textbox', { name: 'Brand name' })).toHaveValue('');
});

it('closes after adding and opens the new brand dashboard before a refetch finishes', async () => {
  const created = { ...other, slug: 'acme', name: 'Acme' };
  const { user, dialog, router, fetchImpl } = await setup(() =>
    Promise.resolve(Response.json(created, { status: 201 })),
  );
  fetchImpl.mockImplementation((input) =>
    input instanceof Request && input.method === 'POST'
      ? Promise.resolve(Response.json(created, { status: 201 }))
      : new Promise<Response>(() => undefined),
  );
  await user.type(within(dialog).getByRole('textbox', { name: 'Brand name' }), '  Acme  ');
  await user.click(within(dialog).getByRole('button', { name: 'Add brand' }));
  await waitFor(() => {
    expect(router.state.location.pathname).toBe('/b/acme');
  });
  expect(screen.queryByRole('dialog', { name: 'Brands' })).not.toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Acme Switch brand' })).toBeInTheDocument();
  const sent = fetchImpl.mock.calls.find(
    ([input]) => input instanceof Request && input.method === 'POST',
  )?.[0];
  if (!(sent instanceof Request)) throw new Error('Expected create request');
  expect(await sent.json()).toEqual({ name: 'Acme' });
});

it('disables the submit button while adding', async () => {
  const { user, dialog } = await setup(() => new Promise<Response>(() => undefined));
  await user.type(within(dialog).getByRole('textbox', { name: 'Brand name' }), 'Acme');
  await user.click(within(dialog).getByRole('button', { name: 'Add brand' }));
  expect(await within(dialog).findByRole('button', { name: 'Adding…' })).toBeDisabled();
});

it('closes on Escape through the native cancel and close events', async () => {
  const { dialog } = await setup();
  // jsdom does not synthesize the browser's Escape default action.
  fireEvent.keyDown(dialog, { key: 'Escape' });
  const cancelled = !fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(cancelled).toBe(false);
  if (!(dialog instanceof HTMLDialogElement)) throw new Error('Expected native dialog');
  dialog.close();
  await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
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
