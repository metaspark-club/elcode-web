import {
  skipToken,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ApiRequestError, unwrap, type ApiClient } from './client';
import { getOperation, isFinished, type ApiOperation } from './operations';
import { pollIntervalMs } from './polling';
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
type GenerationResult = { sectionId?: string; progress: OperationProgress[] };
type GenerationInput = { sectionId?: string; progress?: OperationProgress[] };
const generationDeadlineMs = 120_000;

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

function waitToPoll(signal: AbortSignal) {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(finish, pollIntervalMs);
    signal.addEventListener('abort', finish, { once: true });

    function finish() {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
  });
}

async function waitForOperation(
  client: ApiClient,
  brandId: string,
  progress: OperationProgress,
  poll: boolean,
  signal: AbortSignal,
): Promise<OperationProgress> {
  if (progress.state === 'finished') return progress;
  const { id } = progress;
  try {
    for (;;) {
      signal.throwIfAborted();
      const operation = await getOperation(client, brandId, id, signal);
      if (isFinished(operation)) return { id, state: 'finished', operation };
      if (!poll) return { id, state: 'waiting' };
      await waitToPoll(signal);
    }
  } catch {
    return { id, state: signal.aborted ? 'waiting' : 'unchecked' };
  }
}

export function useGenerateSuggestions(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  const queryKey = ['brands', brandId, 'strategy-suggestion-generation'] as const;
  const filters = { mutationKey: queryKey, exact: true };
  const isPending = useIsMutating(filters) > 0;
  const result = useQuery<GenerationResult>({ queryKey, queryFn: skipToken, gcTime: Infinity });
  const mutation = useMutation({
    mutationKey: queryKey,
    mutationFn: async ({ sectionId, progress }: GenerationInput): Promise<GenerationResult> => {
      const operations =
        progress ??
        (
          await unwrap(
            client.POST('/brands/{brandId}/strategy/suggestions/generate', {
              params: { path: { brandId } },
              body: sectionId ? { section_id: sectionId } : {},
            }),
          )
        ).operation_ids.map((id): OperationProgress => ({ id, state: 'waiting' }));
      const controller = new AbortController();
      const deadline = setTimeout(() => {
        controller.abort();
      }, generationDeadlineMs);
      try {
        return {
          sectionId,
          progress: await Promise.all(
            operations.map((operation) =>
              waitForOperation(
                client,
                brandId,
                operation,
                progress === undefined,
                controller.signal,
              ),
            ),
          ),
        };
      } finally {
        clearTimeout(deadline);
      }
    },
    onSuccess: (result) => {
      cache.setQueryData(queryKey, result);
      void refreshSuggestions(cache, brandId);
    },
  });
  return {
    isPending,
    error: mutation.error,
    result: isPending || mutation.isError ? undefined : result.data,
    run(input: GenerationInput) {
      if (!cache.isMutating(filters)) mutation.mutate(input);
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
  return useQuery<StrategyAnalysis, ApiRequestError>({
    queryKey: [...strategyAnswersQueryKey(brandId), questionId, 'analysis', revision],
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/strategy/answers/{questionId}/analysis', {
          params: { path: { brandId, questionId } },
          signal,
        }),
      ),
    refetchInterval: ({ state }) =>
      state.status !== 'error' &&
      state.data?.answer_revision === revision &&
      state.data.analysis === null &&
      Date.now() < pollThrough
        ? pollIntervalMs
        : false,
  });
}
