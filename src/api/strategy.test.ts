import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from './ApiProvider';
import { createApiClient } from './client';
import { listBrands } from './brands';
import {
  getStrategyPackage,
  getStrategyQuestions,
  listStrategyAnswers,
  saveStrategyAnswer,
  useSaveStrategyAnswer,
} from './strategy';
import { testBrand, testCatalog, untouched } from '../test/testCatalog';
import { queryKeys } from './queryKeys';

it('fetches the catalog and the brand-scoped answers', async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(testCatalog))
    .mockResolvedValueOnce(Response.json({ answers: [untouched('B1')] }));
  const client = createApiClient('http://api.test', fetchImpl);
  expect(await getStrategyQuestions(client)).toEqual(testCatalog);
  expect(await listStrategyAnswers(client, testBrand.id)).toEqual([untouched('B1')]);
  expect(
    fetchImpl.mock.calls.map(([input]) => (input instanceof Request ? input.url : '')),
  ).toEqual([
    'http://api.test/strategy/questions',
    `http://api.test/brands/${testBrand.id}/strategy/answers`,
  ]);
});
it('puts the revision and answer value to the question route', async () => {
  const answer = { ...untouched('B1'), revision: 1, state: 'answered' };
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(answer));
  const input = {
    questionId: 'B1',
    expected_revision: 0,
    decide_later: false,
    value: { 'p.name.display': 'Brand' },
  };
  expect(
    await saveStrategyAnswer(createApiClient('http://api.test', fetchImpl), testBrand.id, input),
  ).toEqual(answer);
  const sent = fetchImpl.mock.calls[0]?.[0];
  if (!(sent instanceof Request)) throw new Error('Expected request');
  expect(sent.method).toBe('PUT');
  expect(sent.url).toBe(`http://api.test/brands/${testBrand.id}/strategy/answers/B1`);
  expect(await sent.json()).toEqual({
    expected_revision: 0,
    decide_later: false,
    value: input.value,
  });
});
it('rejects a stale save with REVISION_CONFLICT', async () => {
  const client = createApiClient('http://api.test', () =>
    Promise.resolve(
      Response.json(
        { error: { code: 'REVISION_CONFLICT', message: 'Changed', request_id: 'conflict' } },
        { status: 409 },
      ),
    ),
  );
  await expect(
    saveStrategyAnswer(client, testBrand.id, {
      questionId: 'B1',
      expected_revision: 0,
      decide_later: false,
      value: {},
    }),
  ).rejects.toMatchObject({ status: 409, code: 'REVISION_CONFLICT' });
});
it('updates the saved answer and refreshes this brand’s package and proposals', async () => {
  const cache = createQueryClient();
  const answer = { ...untouched('B1'), revision: 1 };
  cache.setQueryData(queryKeys.strategyAnswers(testBrand.id), [untouched('B1'), untouched('B2')]);
  cache.setQueryData(queryKeys.strategyAnswers('other'), [untouched('B1')]);
  const invalidate = vi.spyOn(cache, 'invalidateQueries');
  const client = createApiClient('http://api.test', () => Promise.resolve(Response.json(answer)));
  const { result } = renderHook(() => useSaveStrategyAnswer(client, testBrand.id), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(ApiProvider, { queryClient: cache, client }, children),
  });
  act(() => {
    result.current.mutate({
      questionId: 'B1',
      expected_revision: 0,
      decide_later: false,
      value: {},
    });
  });
  await waitFor(() => {
    expect(result.current.isSuccess).toBe(true);
  });
  expect(cache.getQueryData(queryKeys.strategyAnswers(testBrand.id))).toEqual([
    answer,
    untouched('B2'),
  ]);
  expect(cache.getQueryData(queryKeys.strategyAnswers('other'))).toEqual([untouched('B1')]);
  expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
    queryKeys.strategyPackage(testBrand.id),
    queryKeys.strategySuggestions(testBrand.id),
  ]);
});
it('cancels the brands, answers and package requests with their query', async () => {
  const requests: Request[] = [];
  const fetchImpl = vi.fn<typeof fetch>((input) => {
    if (input instanceof Request) requests.push(input);
    return new Promise<Response>(() => undefined);
  });
  const client = createApiClient('http://api.test', fetchImpl);
  const controller = new AbortController();
  void listBrands(client, controller.signal);
  void listStrategyAnswers(client, testBrand.id, controller.signal);
  void getStrategyPackage(client, testBrand.id, controller.signal);
  await waitFor(() => {
    expect(requests).toHaveLength(3);
  });
  controller.abort();
  expect(requests.map(({ signal }) => signal.aborted)).toEqual([true, true, true]);
});
