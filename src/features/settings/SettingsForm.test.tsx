import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import { SettingsForm } from './SettingsForm';
import { queryKeys } from '../../api/queryKeys';
const defaults = {
  timezone: 'Europe/London',
  default_customer_action: 'message',
  revision: 1,
  updated_at: '2026-11-24T10:00:00Z',
};
function setup(handle: (request: Request) => Response | Promise<Response>) {
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    expect(new URL(input.url).pathname).toBe('/settings');
    return handle(input);
  });
  render(
    <ApiProvider client={createApiClient('http://api.test', fetcher)}>
      <SettingsForm />
    </ApiProvider>,
  );
  return userEvent.setup();
}
function error(status: number, code: string) {
  return Response.json(
    { error: { code, message: 'Request failed', request_id: 'settings-test' } },
    { status },
  );
}
it('shows the loading and error states, and retries', async () => {
  let respond: ((response: Response) => void) | undefined;
  let first = true;
  const user = setup(() => {
    if (!first) return Response.json(defaults);
    first = false;
    return new Promise<Response>((resolve) => {
      respond = resolve;
    });
  });
  expect(screen.getByText('Loading settings…')).toBeInTheDocument();
  await waitFor(() => {
    expect(respond).toBeDefined();
  });
  respond?.(error(500, 'INTERNAL_ERROR'));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t load the settings. Try again.',
  );
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByLabelText('Time zone')).toHaveValue('Europe/London');
});
it('shows the fixed language and format and the saved values', async () => {
  setup(() => Response.json(defaults));
  expect(await screen.findByLabelText('Time zone')).toHaveValue('Europe/London');
  expect(screen.getByLabelText('Default customer action')).toHaveValue('message');
  expect(screen.getByText('English')).toBeInTheDocument();
  expect(screen.getByText('Instagram portrait · 1080 × 1350')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save defaults' })).toBeDisabled();
});
it('saves a change with the expected revision', async () => {
  const bodies: unknown[] = [];
  const user = setup(async (request) => {
    if (request.method === 'GET') return Response.json(defaults);
    const body: unknown = await request.json();
    bodies.push(body);
    return Response.json({ ...defaults, timezone: 'Africa/Cairo', revision: 2 });
  });
  await user.selectOptions(await screen.findByLabelText('Time zone'), 'Africa/Cairo');
  expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save defaults' })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Save defaults' }));
  expect(
    await screen.findByText('Saved. These defaults apply to every brand.'),
  ).toBeInTheDocument();
  expect(bodies).toEqual([
    { expected_revision: 1, timezone: 'Africa/Cairo', default_customer_action: 'message' },
  ]);
  expect(screen.getByRole('button', { name: 'Save defaults' })).toBeDisabled();
});
it('keeps the choices on a revision conflict', async () => {
  const bodies: unknown[] = [];
  let conflict = false;
  const user = setup(async (request) => {
    if (request.method === 'GET')
      return Response.json(
        conflict
          ? { ...defaults, timezone: 'Asia/Riyadh', default_customer_action: 'call', revision: 2 }
          : defaults,
      );
    const body: unknown = await request.json();
    bodies.push(body);
    if (!conflict) {
      conflict = true;
      return error(409, 'REVISION_CONFLICT');
    }
    return Response.json({ ...defaults, timezone: 'Africa/Cairo', revision: 3 });
  });
  await user.selectOptions(await screen.findByLabelText('Time zone'), 'Africa/Cairo');
  await user.click(screen.getByRole('button', { name: 'Save defaults' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Someone else changed these settings. The current values have loaded; your choices are kept. Save again to apply them.',
  );
  expect(screen.getByLabelText('Time zone')).toHaveValue('Africa/Cairo');
  expect(screen.getByLabelText('Default customer action')).toHaveValue('message');
  await user.click(screen.getByRole('button', { name: 'Save defaults' }));
  await screen.findByText('Saved. These defaults apply to every brand.');
  expect(bodies[1]).toEqual({
    expected_revision: 2,
    timezone: 'Africa/Cairo',
    default_customer_action: 'message',
  });
});
it('has no status role', async () => {
  const user = setup((request) =>
    Response.json(
      request.method === 'GET' ? defaults : { ...defaults, timezone: 'Africa/Cairo', revision: 2 },
    ),
  );
  await user.selectOptions(await screen.findByLabelText('Time zone'), 'Africa/Cairo');
  await user.click(screen.getByRole('button', { name: 'Save defaults' }));
  await screen.findByText('Saved. These defaults apply to every brand.');
  expect(screen.queryByRole('status')).toBeNull();
});
it('follows newer settings until the user makes a choice', async () => {
  const queryClient = createQueryClient();
  queryClient.setQueryData(queryKeys.settings, defaults);
  render(
    <ApiProvider
      client={createApiClient('http://api.test', () =>
        Promise.resolve(Response.json({ ...defaults, timezone: 'Asia/Riyadh', revision: 2 })),
      )}
      queryClient={queryClient}
    >
      <SettingsForm />
    </ApiProvider>,
  );
  expect(screen.getByLabelText('Time zone')).toHaveValue('Europe/London');
  await waitFor(() => {
    expect(screen.getByLabelText('Time zone')).toHaveValue('Asia/Riyadh');
  });
  expect(screen.queryByText('You have unsaved changes.')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save defaults' })).toBeDisabled();
});
it('follows newer settings again after a save', async () => {
  const queryClient = createQueryClient();
  let current = defaults;
  const user = userEvent.setup();
  render(
    <ApiProvider
      client={createApiClient('http://api.test', (input) => {
        if (!(input instanceof Request)) throw new Error('Expected a Request');
        if (input.method === 'PUT') {
          current = { ...defaults, timezone: 'Africa/Cairo', revision: 2 };
          return Promise.resolve(Response.json(current));
        }
        return Promise.resolve(Response.json(current));
      })}
      queryClient={queryClient}
    >
      <SettingsForm />
    </ApiProvider>,
  );
  await user.selectOptions(await screen.findByLabelText('Time zone'), 'Africa/Cairo');
  await user.click(screen.getByRole('button', { name: 'Save defaults' }));
  await screen.findByText('Saved. These defaults apply to every brand.');
  current = { ...defaults, timezone: 'Asia/Riyadh', revision: 3 };
  await act(() => queryClient.refetchQueries({ queryKey: queryKeys.settings }));
  await waitFor(() => {
    expect(screen.getByLabelText('Time zone')).toHaveValue('Asia/Riyadh');
  });
  expect(screen.queryByText('You have unsaved changes.')).not.toBeInTheDocument();
});
