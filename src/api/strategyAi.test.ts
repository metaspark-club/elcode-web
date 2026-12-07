import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from './ApiProvider';
import { createApiClient } from './client';
import type { ApiOperation } from './operations';
import { strategySuggestionsQueryKey } from './strategy';
import { useGenerateSuggestions } from './strategyAi';

const brandId = '019a8f00-0000-7000-8000-000000000001';
const first = '019a8f00-0000-7000-8000-0000000000a1';
const second = '019a8f00-0000-7000-8000-0000000000a2';

function operation(id: string, state: ApiOperation['state']): ApiOperation {
  return {
    id,
    type: 'ingestion.suggest_answers',
    state,
    failure: null,
    proposal: null,
    created_at: '2026-12-07T00:00:00Z',
    updated_at: '2026-12-07T00:00:00Z',
    finished_at: state === 'succeeded' ? '2026-12-07T00:00:10Z' : null,
  };
}

type Reply = () => Promise<Response>;

/** A fake API: each operation answers from its own queue of replies; the last one repeats. */
function fakeApi(replies: Record<string, Reply[]>) {
  const calls: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>((input) => {
    const request = input instanceof Request ? input : new Request(input);
    const path = new URL(request.url).pathname;
    calls.push(`${request.method} ${path}`);
    if (path.endsWith('/strategy/suggestions/generate'))
      return Promise.resolve(Response.json({ operation_ids: [first, second] }, { status: 202 }));
    if (path.endsWith('/strategy/suggestions'))
      return Promise.resolve(Response.json({ suggestions: [] }));
    if (path.includes('/strategy/')) return Promise.resolve(Response.json({}));
    const id = path.split('/').at(-1) ?? '';
    const queue = replies[id] ?? [];
    const reply = queue.length > 1 ? queue.shift() : queue[0];
    return reply ? reply() : Promise.resolve(Response.json({}, { status: 404 }));
  });
  const client = createApiClient('http://api.test', fetchImpl);
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(ApiProvider, { client, queryClient }, children);
  const operationCalls = (id: string) => calls.filter((call) => call.endsWith(id)).length;
  return { client, queryClient, wrapper, fetchImpl, calls, operationCalls };
}

const ok = (id: string, state: ApiOperation['state']) => () =>
  Promise.resolve(Response.json(operation(id, state)));
const fail = () => Promise.resolve(Response.json({}, { status: 500 }));

async function tick(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function render(api: ReturnType<typeof fakeApi>) {
  return renderHook(() => useGenerateSuggestions(api.client, brandId), { wrapper: api.wrapper });
}

it('follows every operation of a run until they finish, then refreshes the suggestions', async () => {
  const api = fakeApi({
    [first]: [ok(first, 'running'), ok(first, 'succeeded')],
    [second]: [ok(second, 'running'), ok(second, 'running'), ok(second, 'succeeded')],
  });
  api.queryClient.setQueryData(strategySuggestionsQueryKey(brandId), []);
  const { result } = render(api);
  act(() => {
    result.current.run({ sectionId: 'positioning' });
  });
  await tick();
  expect(result.current.isPending).toBe(true);
  await tick(2000);
  expect(result.current.isPending).toBe(true);
  await tick(2000);
  expect(result.current.isPending).toBe(false);
  expect(result.current.result?.sectionId).toBe('positioning');
  expect(result.current.result?.progress.map(({ state }) => state)).toEqual([
    'finished',
    'finished',
  ]);
  expect(api.queryClient.getQueryState(strategySuggestionsQueryKey(brandId))?.isInvalidated).toBe(
    true,
  );
});

it('a failed poll of one operation does not lose the others or stop following it', async () => {
  const api = fakeApi({
    [first]: [ok(first, 'running'), fail, ok(first, 'succeeded')],
    [second]: [ok(second, 'running'), ok(second, 'succeeded')],
  });
  const { result } = render(api);
  act(() => {
    result.current.run({});
  });
  await tick();
  await tick(2000);
  expect(result.current.isPending).toBe(true);
  await tick(4000);
  expect(result.current.isPending).toBe(false);
  expect(result.current.result?.progress.map(({ state }) => state)).toEqual([
    'finished',
    'finished',
  ]);
});

it('stops after two minutes, offers a check, and checks once', async () => {
  const api = fakeApi({
    [first]: [ok(first, 'succeeded')],
    [second]: [ok(second, 'running')],
  });
  const { result } = render(api);
  act(() => {
    result.current.run({});
  });
  await tick();
  await tick(120_000);
  expect(result.current.isPending).toBe(false);
  expect(result.current.result?.progress.map(({ state }) => state)).toEqual([
    'finished',
    'waiting',
  ]);
  const checked = api.operationCalls(second);
  await tick(60_000);
  expect(api.operationCalls(second)).toBe(checked);
  act(() => {
    result.current.checkAgain();
  });
  await tick();
  expect(api.operationCalls(second)).toBe(checked + 1);
  await tick(60_000);
  expect(api.operationCalls(second)).toBe(checked + 1);
});

it('stops following the operations when the screen unmounts', async () => {
  const api = fakeApi({ [first]: [ok(first, 'running')], [second]: [ok(second, 'running')] });
  const { result, unmount } = render(api);
  act(() => {
    result.current.run({});
  });
  await tick();
  await tick(2000);
  const before = api.fetchImpl.mock.calls.length;
  unmount();
  await tick(20_000);
  expect(api.fetchImpl.mock.calls.length).toBe(before);
});

it('does not check again when another screen opens the same run after the limit', async () => {
  const api = fakeApi({ [first]: [ok(first, 'running')], [second]: [ok(second, 'running')] });
  const { result } = render(api);
  act(() => {
    result.current.run({});
  });
  await tick();
  await tick(120_000);
  const calls = api.fetchImpl.mock.calls.length;
  const other = render(api);
  await tick(10_000);
  expect(other.result.current.result?.progress.map(({ state }) => state)).toEqual([
    'waiting',
    'waiting',
  ]);
  expect(api.fetchImpl.mock.calls.length).toBe(calls);
});
