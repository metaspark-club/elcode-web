import {
  useMutation,
  useMutationState,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import { ApiRequestError, unwrap, type ApiClient } from './client';
import {
  isFinished,
  operationQueryKey,
  operationQueryOptions,
  type ApiOperation,
} from './operations';
import { pollingOptions, pollWhile, useDeadlinePassed } from './polling';
import type { components } from './schema.gen';
import {
  strategyAnswersQueryKey,
  strategyPackageQueryKey,
  strategySuggestionsQueryKey,
  updateCachedAnswer,
} from './strategy';

export type StrategySuggestion = components['schemas']['api-strategy-suggestion'];
type StrategyAnalysis = components['schemas']['api-strategy-analysis'];
type OperationProgress =
  | { id: string; state: 'waiting' | 'unchecked' }
  | { id: string; state: 'finished'; operation: ApiOperation };
/** A started suggestions run: the operations to follow, and until when. */
type GenerationRun = { sectionId?: string; operationIds: string[]; followUntil: number };
const generationDeadlineMs = 120_000;
const pollUnfinished = pollWhile<ApiOperation>((operation) => !isFinished(operation));

function refreshSuggestions(cache: ReturnType<typeof useQueryClient>, brandId: string) {
  return Promise.all([
    cache.invalidateQueries({ queryKey: strategySuggestionsQueryKey(brandId) }),
    cache.invalidateQueries({ queryKey: strategyAnswersQueryKey(brandId), exact: true }),
    cache.invalidateQueries({ queryKey: strategyPackageQueryKey(brandId) }),
  ]);
}

export function useStrategySuggestions(client: ApiClient, brandId: string, enabled: boolean) {
  return useQuery({
    queryKey: strategySuggestionsQueryKey(brandId),
    enabled,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          client.GET('/brands/{brandId}/strategy/suggestions', {
            params: { path: { brandId } },
            signal,
          }),
        )
      ).suggestions,
  });
}

/** How many finished operations each run's refresh has covered, so screens refresh once per step. */
const refreshedRuns = new WeakMap<GenerationRun, number>();

/**
 * Starts strategy suggestions and follows their operations (D-16, D-42). The latest run per brand
 * is kept in the mutation cache, so it survives leaving and reopening a screen. Operations are
 * followed for two minutes with the shared polling rule; after that the screen offers a check.
 */
export function useGenerateSuggestions(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  const mutationKey = ['brands', brandId, 'strategy-suggestion-generation'] as const;
  const start = useMutation<GenerationRun, ApiRequestError, { sectionId?: string }>({
    mutationKey,
    gcTime: Infinity,
    mutationFn: async ({ sectionId }) => {
      const { operation_ids } = await unwrap(
        client.POST('/brands/{brandId}/strategy/suggestions/generate', {
          params: { path: { brandId } },
          body: sectionId ? { section_id: sectionId } : {},
        }),
      );
      return {
        sectionId,
        operationIds: operation_ids,
        followUntil: Date.now() + generationDeadlineMs,
      };
    },
  });
  const latest = useMutationState({
    filters: { mutationKey, exact: true },
    select: (mutation) =>
      mutation.state as { status: string; data?: GenerationRun; error: unknown },
  }).at(-1);
  const run = latest?.status === 'success' ? latest.data : undefined;
  const expired = useDeadlinePassed(run?.followUntil);
  const operations = useQueries({
    queries: (run?.operationIds ?? []).map((id) => ({
      ...operationQueryOptions(cache, client, brandId, id),
      // Opening another screen doesn't check again: polling does until the limit, then the user.
      refetchOnMount: false,
      refetchInterval: (query: { state: Parameters<typeof pollUnfinished>[0]['state'] }) =>
        run && Date.now() < run.followUntil ? pollUnfinished(query) : false,
    })),
  });
  const progress = (run?.operationIds ?? []).map((id, index): OperationProgress => {
    const query = operations[index];
    if (query?.data && isFinished(query.data))
      return { id, state: 'finished', operation: query.data };
    return { id, state: query?.isError ? 'unchecked' : 'waiting' };
  });
  const following = progress.some(({ state }) => state === 'waiting') && !expired;
  const checking = expired && operations.some(({ isFetching }) => isFetching);
  const settled = run !== undefined && !following && !checking;
  const finished = progress.filter(({ state }) => state === 'finished').length;
  useEffect(() => {
    if (!settled || (refreshedRuns.get(run) ?? -1) >= finished) return;
    refreshedRuns.set(run, finished);
    void refreshSuggestions(cache, brandId);
  }, [settled, run, finished, cache, brandId]);

  const isPending = start.isPending || latest?.status === 'pending' || following || checking;
  const error = latest?.status === 'error' ? (latest.error as ApiRequestError) : null;
  return {
    isPending,
    error,
    result: run && !isPending ? { sectionId: run.sectionId, progress } : undefined,
    run(input: { sectionId?: string }) {
      if (!isPending && !cache.isMutating({ mutationKey, exact: true })) start.mutate(input);
    },
    /** Checks the unfinished operations once more, after following them has stopped. */
    checkAgain() {
      for (const { id, state } of progress) {
        if (state !== 'finished')
          void cache.refetchQueries({ queryKey: operationQueryKey(brandId, id), exact: true });
      }
    },
  };
}

export function useAcceptSuggestion(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ suggestionId, revision }: { suggestionId: string; revision: number }) =>
      unwrap(
        client.POST('/brands/{brandId}/strategy/suggestions/{suggestionId}/accept', {
          params: { path: { brandId, suggestionId } },
          body: { expected_revision: revision },
        }),
      ),
    onSuccess: async (answer) => {
      await cache.cancelQueries({ queryKey: strategyAnswersQueryKey(brandId), exact: true });
      updateCachedAnswer(cache, brandId, answer);
      void refreshSuggestions(cache, brandId);
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.status === 409) {
        void refreshSuggestions(cache, brandId);
      }
    },
  });
}

export function useDismissSuggestion(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (suggestionId: string) =>
      unwrap(
        client.POST('/brands/{brandId}/strategy/suggestions/{suggestionId}/dismiss', {
          params: { path: { brandId, suggestionId } },
        }),
      ),
    onSuccess: () => refreshSuggestions(cache, brandId),
    onError: (error) => {
      if (error instanceof ApiRequestError && error.status === 409) {
        void refreshSuggestions(cache, brandId);
      }
    },
  });
}

export function useAnswerAnalysis(
  client: ApiClient,
  brandId: string,
  questionId: string,
  revision: number,
  pollThrough: number,
) {
  const cache = useQueryClient();
  const queryKey = [...strategyAnswersQueryKey(brandId), questionId, 'analysis', revision];
  return useQuery<StrategyAnalysis, ApiRequestError>({
    queryKey,
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/strategy/answers/{questionId}/analysis', {
          params: { path: { brandId, questionId } },
          signal,
        }),
      ),
    ...pollingOptions<StrategyAnalysis>(
      cache,
      queryKey,
      (data) =>
        data.answer_revision === revision && data.analysis === null && Date.now() < pollThrough,
    ),
  });
}
