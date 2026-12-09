import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { ApiRequestError, unwrap, type ApiClient } from './client';
import type { operations } from './schema.gen';
import { queryKeys } from './queryKeys';

export type StrategyCatalog =
  operations['getStrategyQuestions']['responses'][200]['content']['application/json'];
export type StrategySection = StrategyCatalog['sections'][number];
export type StrategyQuestion = StrategySection['questions'][number];
export type StrategyField = StrategyQuestion['fields'][number];
export type StrategyAnswer =
  operations['saveStrategyAnswer']['responses'][200]['content']['application/json'];
export type AnswerValue = StrategyAnswer['value'];
export type SaveAnswerInput = {
  questionId: string;
} & operations['saveStrategyAnswer']['requestBody']['content']['application/json'];
export function updateCachedAnswer(cache: QueryClient, brandId: string, answer: StrategyAnswer) {
  cache.setQueryData<StrategyAnswer[]>(queryKeys.strategyAnswers(brandId), (previous) => {
    if (!previous) return;
    const current = previous.find((candidate) => candidate.question_id === answer.question_id);
    if (!current) return [...previous, answer];
    if (current.revision > answer.revision) return previous;
    return previous.map((candidate) => (candidate === current ? answer : candidate));
  });
}
export function getStrategyQuestions(client: ApiClient): Promise<StrategyCatalog> {
  return unwrap(client.GET('/strategy/questions'));
}
export async function listStrategyAnswers(
  client: ApiClient,
  brandId: string,
  signal?: AbortSignal,
): Promise<StrategyAnswer[]> {
  return (
    await unwrap(
      client.GET('/brands/{brandId}/strategy/answers', { params: { path: { brandId } }, signal }),
    )
  ).answers;
}
export function saveStrategyAnswer(
  client: ApiClient,
  brandId: string,
  { questionId, ...body }: SaveAnswerInput,
): Promise<StrategyAnswer> {
  return unwrap(
    client.PUT('/brands/{brandId}/strategy/answers/{questionId}', {
      params: { path: { brandId, questionId } },
      body,
    }),
  );
}
export function useStrategyQuestions(
  client: ApiClient,
  enabled = true,
): UseQueryResult<StrategyCatalog, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.strategyQuestions,
    queryFn: () => getStrategyQuestions(client),
    staleTime: Infinity,
    enabled,
  });
}
export function useStrategyAnswers(
  client: ApiClient,
  brandId: string,
  enabled = true,
): UseQueryResult<StrategyAnswer[], ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.strategyAnswers(brandId),
    enabled,
    queryFn: ({ signal }) => listStrategyAnswers(client, brandId, signal),
  });
}
export function useSaveStrategyAnswer(
  client: ApiClient,
  brandId: string,
): UseMutationResult<StrategyAnswer, ApiRequestError, SaveAnswerInput> {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (input) => saveStrategyAnswer(client, brandId, input),
    onSuccess: async (answer) => {
      await cache.cancelQueries({ queryKey: queryKeys.strategyAnswers(brandId), exact: true });
      updateCachedAnswer(cache, brandId, answer);
      void cache.invalidateQueries({ queryKey: queryKeys.strategyPackage(brandId) });
      void cache.invalidateQueries({ queryKey: queryKeys.strategySuggestions(brandId) });
    },
    onError: (error, input) => {
      if (input.suggestion_id && (error.status === 409 || error.status === 404)) {
        void cache.invalidateQueries({ queryKey: queryKeys.strategySuggestions(brandId) });
      }
    },
  });
}

export type StrategyPackage = Awaited<ReturnType<typeof getStrategyPackage>>;
export type PackageSectionStatus = StrategyPackage['sections'][number]['status'];
export type PublishBlocker = StrategyPackage['blockers'][number];
export type SectionReview =
  operations['reviewStrategySection']['responses'][200]['content']['application/json'];
export type StrategyVersion =
  operations['getStrategyVersion']['responses'][200]['content']['application/json'];
export type StrategyVersionSummary =
  operations['listStrategyVersions']['responses'][200]['content']['application/json']['versions'][number];
export interface ReviewSectionInput {
  sectionId: string;
  answer_revisions: Record<string, number>;
}
export function getStrategyPackage(client: ApiClient, brandId: string, signal?: AbortSignal) {
  return unwrap(
    client.GET('/brands/{brandId}/strategy/package', { params: { path: { brandId } }, signal }),
  );
}
export const strategyExportRoute = '/brands/{brandId}/strategy/export.md';

export async function getStrategyExport(
  client: ApiClient,
  brandId: string,
  signal: AbortSignal,
): Promise<string> {
  const request = client.GET(strategyExportRoute, {
    params: { path: { brandId } },
    headers: { Accept: 'text/markdown' },
    parseAs: 'text',
    signal,
  });
  const markdown = await unwrap(request);
  const { response } = await request;
  const contentType = response.headers.get('content-type')?.split(';')[0]?.trim();
  if (contentType?.toLowerCase() !== 'text/markdown')
    throw new ApiRequestError('Expected a Markdown export.', response.status, null, null);
  return markdown;
}
export function reviewStrategySection(
  client: ApiClient,
  brandId: string,
  { sectionId, ...body }: ReviewSectionInput,
): Promise<SectionReview> {
  return unwrap(
    client.POST('/brands/{brandId}/strategy/sections/{sectionId}/review', {
      params: { path: { brandId, sectionId } },
      body,
    }),
  );
}
export function publishStrategyVersion(
  client: ApiClient,
  brandId: string,
  expectedVersion: number,
): Promise<StrategyVersion> {
  return unwrap(
    client.POST('/brands/{brandId}/strategy/versions', {
      params: { path: { brandId } },
      body: { expected_version: expectedVersion },
    }),
  );
}
export async function listStrategyVersions(
  client: ApiClient,
  brandId: string,
): Promise<StrategyVersionSummary[]> {
  return (
    await unwrap(
      client.GET('/brands/{brandId}/strategy/versions', { params: { path: { brandId } } }),
    )
  ).versions;
}
export function getStrategyVersion(
  client: ApiClient,
  brandId: string,
  versionNumber: number,
): Promise<StrategyVersion> {
  return unwrap(
    client.GET('/brands/{brandId}/strategy/versions/{versionNumber}', {
      params: { path: { brandId, versionNumber: String(versionNumber) } },
    }),
  );
}
export function useStrategyPackage(
  client: ApiClient,
  brandId: string,
): UseQueryResult<StrategyPackage, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.strategyPackage(brandId),
    queryFn: ({ signal }) => getStrategyPackage(client, brandId, signal),
  });
}
export function useStrategyVersions(
  client: ApiClient,
  brandId: string,
): UseQueryResult<StrategyVersionSummary[], ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.strategyVersions(brandId),
    queryFn: () => listStrategyVersions(client, brandId),
  });
}
export function useStrategyVersion(
  client: ApiClient,
  brandId: string,
  versionNumber: number | null,
): UseQueryResult<StrategyVersion, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.strategyVersion(brandId, versionNumber ?? 0),
    queryFn: () => getStrategyVersion(client, brandId, versionNumber ?? 0),
    enabled: versionNumber !== null,
    staleTime: Infinity,
  });
}
export function useReviewStrategySection(
  client: ApiClient,
  brandId: string,
): UseMutationResult<SectionReview, ApiRequestError, ReviewSectionInput> {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (input) => reviewStrategySection(client, brandId, input),
    onSuccess: () => cache.invalidateQueries({ queryKey: queryKeys.strategyPackage(brandId) }),
  });
}
export function usePublishStrategyVersion(
  client: ApiClient,
  brandId: string,
): UseMutationResult<StrategyVersion, ApiRequestError, number> {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (expected) => publishStrategyVersion(client, brandId, expected),
    onSettled: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: queryKeys.strategyPackage(brandId) }),
        cache.invalidateQueries({ queryKey: queryKeys.strategyVersions(brandId) }),
      ]).then(() => undefined),
  });
}
