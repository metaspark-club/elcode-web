import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api/ApiProvider';
import { createApiClient } from '../../api/client';
import type { ApiOperation } from '../../api/operations';
import { CurrentBrandProvider } from '../../app/CurrentBrand';
import { SystemCheckPanel } from './SystemCheckPanel';

const id = '019a8f00-0000-7000-8000-000000000002';
const base: ApiOperation = {
  id,
  type: 'system.echo',
  state: 'queued',
  failure: null,
  proposal: null,
  created_at: '2026-11-21T00:00:00Z',
  updated_at: '2026-11-21T00:00:00Z',
  finished_at: null,
};
const succeeded: ApiOperation = {
  ...base,
  state: 'succeeded',
  proposal: {
    id: '019a8f00-0000-7000-8000-000000000003',
    state: 'available',
    output: { message: 'Hello from ELCODE' },
    provenance: { model: 'mock', prompt_version: '1', pipeline_version: '1' },
  },
};

function setup(read: () => Response, post?: () => Promise<Response>) {
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation((input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    if (input.method === 'POST')
      return post ? post() : Promise.resolve(Response.json({ operation_id: id }, { status: 202 }));
    return Promise.resolve(read());
  });
  render(
    <ApiProvider
      client={createApiClient('http://api.test', fetchImpl)}
      queryClient={createQueryClient()}
    >
      <CurrentBrandProvider
        brand={{
          id: '019a8f00-0000-7000-8000-000000000009',
          slug: 'other',
          name: 'Other',
          created_at: '2026-11-23T00:00:00Z',
        }}
      >
        <SystemCheckPanel />
      </CurrentBrandProvider>
    </ApiProvider>,
  );
  return fetchImpl;
}

async function advance(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
}

afterEach(() => {
  vi.useRealTimers();
});

it('runs a check and shows the echoed text', async () => {
  vi.useFakeTimers();
  let reads = 0;
  setup(
    () => Response.json(reads++ === 0 ? base : succeeded),
    () =>
      new Promise((resolve) => {
        setTimeout(() => {
          resolve(Response.json({ operation_id: id }, { status: 202 }));
        }, 50);
      }),
  );
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
  await advance();
  expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Starting…');
  await advance(50);
  expect(screen.getByRole('status')).toHaveTextContent('Queued');
  expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
  await advance(2000);
  expect(screen.getByRole('status')).toHaveTextContent('Succeeded');
  expect(screen.getByRole('status')).toHaveTextContent('Echoed: “Hello from ELCODE”');
  expect(screen.getByRole('status')).toHaveTextContent(`Operation ${id}`);
  expect(screen.getByRole('button', { name: 'Run check' })).toBeEnabled();
});

it('shows the failure reason', async () => {
  setup(() =>
    Response.json({
      ...base,
      state: 'failed',
      failure: { code: 'ai_failed', reason: 'The AI service could not complete this request.' },
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
  expect(await screen.findByText('Failed')).toHaveAttribute('data-tone', 'conflict');
  expect(screen.getByRole('status')).toHaveTextContent(
    'The AI service could not complete this request.',
  );
  expect(screen.getByRole('status').textContent).not.toMatch(/\bat \S+:\d+|Error:|stack/i);
});

it('shows Stale for a stale proposal', async () => {
  setup(() => Response.json({ ...succeeded, proposal: { ...succeeded.proposal, state: 'stale' } }));
  fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
  expect(await screen.findByText('Stale')).toHaveAttribute('data-tone', 'review');
  expect(screen.getByRole('status')).toHaveTextContent(
    'The result is out of date: the brand changed while it ran.',
  );
});

it('shows a start error in plain words', async () => {
  setup(
    () => Response.json(base),
    () =>
      Promise.resolve(
        Response.json(
          {
            error: { code: 'BAD_REQUEST', message: 'Invalid operation input', request_id: 'req-1' },
          },
          { status: 400 },
        ),
      ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
  expect(await screen.findByText("Couldn't start the check")).toHaveAttribute(
    'data-tone',
    'conflict',
  );
  expect(screen.getByRole('status')).toHaveTextContent('Invalid operation input');
  expect(screen.getByRole('button', { name: 'Run check' })).toBeEnabled();
});

it('offers Check again when a status read fails', async () => {
  vi.useFakeTimers();
  let reads = 0;
  const fetchImpl = setup(() => {
    reads++;
    return reads === 1
      ? Response.json({}, { status: 500 })
      : Response.json(reads === 2 ? { ...base, state: 'running' } : succeeded);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
  await advance();
  expect(screen.getByRole('status')).toHaveTextContent("Couldn't check the status");
  expect(screen.getByRole('status')).toHaveTextContent(
    'The API returned an unexpected response (HTTP 500).',
  );
  expect(screen.getByRole('button', { name: 'Run check' })).toBeEnabled();
  await advance(10_000);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  await advance();
  expect(reads).toBe(2);
  expect(screen.getByRole('status')).toHaveTextContent('Running');
  await advance(2000);
  expect(reads).toBe(3);
  expect(screen.getByRole('status')).toHaveTextContent('Succeeded');
});

it('keeps a running check and keeps polling when status refreshes fail', async () => {
  vi.useFakeTimers();
  let reads = 0;
  setup(() => {
    reads++;
    if (reads === 1) return Response.json({ ...base, state: 'running' });
    return reads <= 4 ? Response.json({}, { status: 502 }) : Response.json(succeeded);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
  await advance();
  await advance(2000 + 4000 + 8000);
  expect(reads).toBe(4);
  expect(screen.getAllByRole('status')[0]).toHaveTextContent('Running');
  expect(screen.getByText(/Couldn’t refresh the check status/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
  await advance(30_000);
  expect(screen.getAllByRole('status')[0]).toHaveTextContent('Succeeded');
  expect(screen.queryByText(/Couldn’t refresh/)).not.toBeInTheDocument();
});

it('sends the chosen scenario', async () => {
  const fetchImpl = setup(() => Response.json(succeeded));
  fireEvent.change(screen.getByLabelText('Scenario'), { target: { value: 'fabricated_content' } });
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Custom message' } });
  fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
  await screen.findByText('Succeeded');
  const sent = fetchImpl.mock.calls[0]?.[0];
  if (!(sent instanceof Request)) throw new Error('Expected a Request');
  expect(await sent.json()).toMatchObject({
    input: { message: 'Custom message', mock_scenario: 'fabricated_content' },
  });
});

it("creates the operation under the current brand's ID", async () => {
  const fetchImpl = setup(() => Response.json(succeeded));
  fireEvent.click(screen.getByRole('button', { name: 'Run check' }));
  await screen.findByText('Succeeded');
  const sent = fetchImpl.mock.calls[0]?.[0];
  if (!(sent instanceof Request)) throw new Error('Expected a Request');
  expect(sent.url).toBe('http://api.test/brands/019a8f00-0000-7000-8000-000000000009/operations');
});
