import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient, useApiClient, useApiConfig } from './ApiProvider';
import { createApiClient } from './client';
import { startEcho, useOperation, type ApiOperation } from './operations';

const elOsBrandId = '019a8f00-0000-7000-8000-000000000001';
const id = '019a8f00-0000-7000-8000-000000000002';
const operation: ApiOperation = {
  id,
  type: 'system.echo',
  state: 'queued',
  failure: null,
  proposal: null,
  created_at: '2026-11-21T00:00:00Z',
  updated_at: '2026-11-21T00:00:00Z',
  finished_at: null,
};

function setup(fetchImpl: typeof fetch) {
  const client = createApiClient('http://api.test', fetchImpl);
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(ApiProvider, { client, queryClient }, children);
  return { client, queryClient, wrapper };
}

async function tick(ms = 0) {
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

it('startEcho sends system.echo with the scenario and a request ID', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockImplementation(() =>
      Promise.resolve(Response.json({ operation_id: id }, { status: 202 })),
    );
  const { client } = setup(fetchImpl);
  await expect(
    startEcho(client, elOsBrandId, { message: 'hello', scenario: 'invalid_output' }),
  ).resolves.toBe(id);
  const sent = fetchImpl.mock.calls[0]?.[0];
  expect(sent).toBeInstanceOf(Request);
  if (!(sent instanceof Request)) throw new Error('Expected a Request');
  expect(sent.url).toBe(`http://api.test/brands/${elOsBrandId}/operations`);
  expect(sent.method).toBe('POST');
  const body: unknown = await sent.json();
  expect(body).toMatchObject({
    type: 'system.echo',
    input: { message: 'hello', mock_scenario: 'invalid_output' },
  });
  expect(body).toHaveProperty(
    'request_id',
    expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  );
});

it('polling stops after the operation finishes', async () => {
  vi.useFakeTimers();
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockImplementationOnce(() => Promise.resolve(Response.json(operation)))
    .mockImplementationOnce(() =>
      Promise.resolve(Response.json({ ...operation, state: 'running' })),
    )
    .mockImplementation(() => Promise.resolve(Response.json({ ...operation, state: 'succeeded' })));
  const { client, wrapper } = setup(fetchImpl);
  const { result } = renderHook(() => useOperation(client, elOsBrandId, id), { wrapper });
  await tick();
  expect(result.current.data?.state).toBe('queued');
  await tick(2000);
  expect(result.current.data?.state).toBe('running');
  await tick(2000);
  expect(result.current.data?.state).toBe('succeeded');
  expect(fetchImpl).toHaveBeenCalledTimes(3);
  await tick(10_000);
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

it('polling stops when the component unmounts', async () => {
  vi.useFakeTimers();
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockImplementation(() => Promise.resolve(Response.json({ ...operation, state: 'running' })));
  const { client, wrapper } = setup(fetchImpl);
  const { unmount } = renderHook(() => useOperation(client, elOsBrandId, id), { wrapper });
  await tick();
  await tick(2000);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  unmount();
  await tick(10_000);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

it('a failed poll keeps the operation and polling, and shows a problem only after three failures', async () => {
  vi.useFakeTimers();
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockImplementationOnce(() =>
      Promise.resolve(Response.json({ ...operation, state: 'running' })),
    )
    .mockImplementationOnce(() => Promise.resolve(Response.json({}, { status: 500 })))
    .mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
    .mockImplementationOnce(() => Promise.resolve(Response.json({}, { status: 503 })))
    .mockImplementation(() => Promise.resolve(Response.json({ ...operation, state: 'succeeded' })));
  const { client, wrapper } = setup(fetchImpl);
  const { result } = renderHook(() => useOperation(client, elOsBrandId, id), { wrapper });
  await tick();
  await tick(2000);
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(result.current.isError).toBe(false);
  await tick(4000);
  expect(fetchImpl).toHaveBeenCalledTimes(3);
  expect(result.current.isError).toBe(false);
  await tick(8000);
  expect(fetchImpl).toHaveBeenCalledTimes(4);
  expect(result.current.isRefetchError).toBe(true);
  expect(result.current.data?.state).toBe('running');
  await tick(29_000);
  expect(fetchImpl).toHaveBeenCalledTimes(4);
  await tick(1000);
  expect(fetchImpl).toHaveBeenCalledTimes(5);
  expect(result.current.isError).toBe(false);
  expect(result.current.data?.state).toBe('succeeded');
});

it('a failed first read shows the error at once and does not poll', async () => {
  vi.useFakeTimers();
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockImplementation(() => Promise.resolve(Response.json({}, { status: 500 })));
  const { client, wrapper } = setup(fetchImpl);
  const { result } = renderHook(() => useOperation(client, elOsBrandId, id), { wrapper });
  await tick();
  expect(result.current.isLoadingError).toBe(true);
  await tick(60_000);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

it('provides the injected client and config without fetching before a run', () => {
  const fetchImpl = vi.fn<typeof fetch>();
  const { client, wrapper, queryClient } = setup(fetchImpl);
  const { result } = renderHook(
    () => ({
      client: useApiClient(),
      config: useApiConfig(),
      operation: useOperation(client, elOsBrandId, null),
    }),
    { wrapper },
  );
  expect(result.current.client).toBe(client);
  expect(result.current.config).toEqual({ baseUrl: 'http://localhost:3000' });
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(queryClient.getDefaultOptions().queries).toMatchObject({
    retry: false,
    refetchOnWindowFocus: false,
  });
});

it('requires a provider for API hooks', () => {
  expect(() => renderHook(useApiClient)).toThrow('ApiProvider');
  expect(() => renderHook(useApiConfig)).toThrow('ApiProvider');
});
