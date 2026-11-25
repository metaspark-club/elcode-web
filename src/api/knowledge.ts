import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import { factsKey } from './facts';
import type { components, operations } from './schema.gen';
import { strategyAnswersQueryKey, strategyPackageQueryKey } from './strategy';

export type FactConflict = components['schemas']['api-conflict'];
export type FollowUpQuestion = components['schemas']['api-follow-up-question'];
export type NextAction = components['schemas']['api-dashboard-next-action'];
type Resolve = operations['resolveConflict']['requestBody']['content']['application/json'];
type Answer = operations['answerFollowUpQuestion']['requestBody']['content']['application/json'];

export const conflictsKey = (brandId: string) => ['brands', brandId, 'conflicts'] as const;
export const followUpsKey = (brandId: string) =>
  ['brands', brandId, 'follow-up-questions'] as const;
export const nextActionKey = (brandId: string) => ['brands', brandId, 'next-action'] as const;

export function useConflicts(client: ApiClient, brandId: string) {
  return useQuery({
    queryKey: conflictsKey(brandId),
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          client.GET('/brands/{brandId}/conflicts', {
            params: { path: { brandId } },
            signal,
          }),
        )
      ).conflicts,
  });
}

export function useDecideConflict(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  return useMutation<
    FactConflict,
    ApiRequestError,
    { conflict: FactConflict; resolution?: Omit<Resolve, 'expected_revision'> }
  >({
    mutationFn: ({ conflict, resolution }) => {
      const params = { path: { brandId, conflictId: conflict.id } };
      const body = { expected_revision: conflict.revision };
      return resolution
        ? unwrap(
            client.POST('/brands/{brandId}/conflicts/{conflictId}/resolve', {
              params,
              body: { ...body, ...resolution },
            }),
          )
        : unwrap(client.POST('/brands/{brandId}/conflicts/{conflictId}/dismiss', { params, body }));
    },
    onSuccess: async (saved) => {
      const queryKey = conflictsKey(brandId);
      await cache.cancelQueries({ queryKey });
      cache.setQueryData<FactConflict[]>(queryKey, (items) =>
        items?.map((item) =>
          item.id === saved.id && item.revision < saved.revision ? saved : item,
        ),
      );
      void cache.invalidateQueries({ queryKey });
      void cache.invalidateQueries({ queryKey: factsKey(brandId) });
    },
  });
}

export function useFollowUps(client: ApiClient, brandId: string) {
  return useQuery({
    queryKey: followUpsKey(brandId),
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          client.GET('/brands/{brandId}/follow-up-questions', {
            params: { path: { brandId } },
            signal,
          }),
        )
      ).questions,
  });
}

export function useDecideFollowUp(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  return useMutation<
    FollowUpQuestion,
    ApiRequestError,
    { question: FollowUpQuestion; value?: Answer['value'] }
  >({
    mutationFn: ({ question, value }) => {
      const params = { path: { brandId, followUpId: question.id } };
      const body = { expected_revision: question.revision };
      return value
        ? unwrap(
            client.POST('/brands/{brandId}/follow-up-questions/{followUpId}/answer', {
              params,
              body: { ...body, value },
            }),
          )
        : unwrap(
            client.POST('/brands/{brandId}/follow-up-questions/{followUpId}/dismiss', {
              params,
              body,
            }),
          );
    },
    onSuccess: async (saved) => {
      const queryKey = followUpsKey(brandId);
      await cache.cancelQueries({ queryKey });
      cache.setQueryData<FollowUpQuestion[]>(queryKey, (items) =>
        items?.map((item) =>
          item.id === saved.id && item.revision < saved.revision ? saved : item,
        ),
      );
      void cache.invalidateQueries({ queryKey });
      void cache.invalidateQueries({ queryKey: nextActionKey(brandId) });
      if (saved.status === 'answered') {
        void cache.invalidateQueries({ queryKey: strategyAnswersQueryKey(brandId) });
        void cache.invalidateQueries({ queryKey: strategyPackageQueryKey(brandId) });
      }
    },
  });
}

export function startKnowledgeCheck(
  client: ApiClient,
  brandId: string,
  kind: 'conflicts' | 'questions',
) {
  const params = { path: { brandId } };
  return kind === 'conflicts'
    ? unwrap(client.POST('/brands/{brandId}/conflicts/detect', { params }))
    : unwrap(client.POST('/brands/{brandId}/follow-up-questions/generate', { params }));
}

export function useNextAction(client: ApiClient, brandId: string) {
  return useQuery({
    queryKey: nextActionKey(brandId),
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/dashboard/next-action', {
          params: { path: { brandId } },
          signal,
        }),
      ),
  });
}
