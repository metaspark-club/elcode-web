import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inProgress } from './captions';
import { ApiRequestError, unwrap, type ApiClient } from './client';
import { type DesignTarget } from './designs';
import { pollingOptions } from './polling';
import type { components } from './schema.gen';
import { queryKeys } from './queryKeys';

type LatestDesignAi = components['schemas']['api-design-ai-run'];
export type DesignAiRun = NonNullable<LatestDesignAi['run']>;
export type DesignAiEdit =
  | { kind: 'comment'; comment: string }
  | { kind: 'background'; instruction: string }
  | { kind: 'remove_background'; layer_id: string }
  | { kind: 'rewrite'; layer_id: string; comment: string };

export function useDesignAi(client: ApiClient, path: DesignTarget) {
  const cache = useQueryClient();
  const queryKey = [...queryKeys.design(path), 'ai'];
  const params = { path };
  const latest = useQuery<LatestDesignAi, ApiRequestError>({
    queryKey,
    queryFn: ({ signal }) =>
      unwrap(client.GET('/brands/{brandId}/posts/{postId}/design/ai/latest', { params, signal })),
    ...pollingOptions<LatestDesignAi>(cache, queryKey, ({ run }) => inProgress(run)),
  });
  const action = useMutation({
    mutationFn: async (
      request: { edit: DesignAiEdit; save: () => Promise<number> } | { edit: 'cancel' },
    ) => {
      if (request.edit === 'cancel')
        return unwrap(
          client.POST('/brands/{brandId}/posts/{postId}/design/ai/latest/cancel', { params }),
        );

      const draft_revision = await request.save();
      const edit = request.edit;
      switch (edit.kind) {
        case 'comment':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/design/ai/comment', {
              params,
              body: { draft_revision, comment: edit.comment },
            }),
          );
        case 'background':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/design/ai/background', {
              params,
              body: { draft_revision, instruction: edit.instruction },
            }),
          );
        case 'rewrite':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/design/ai/rewrite', {
              params,
              body: { draft_revision, layer_id: edit.layer_id, comment: edit.comment },
            }),
          );
        case 'remove_background':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/design/ai/remove-background', {
              params,
              body: { draft_revision, layer_id: edit.layer_id },
            }),
          );
      }
    },
    onMutate: () => cache.cancelQueries({ queryKey, exact: true }),
    onSuccess: async (result) => {
      await cache.cancelQueries({ queryKey, exact: true });
      cache.setQueryData(queryKey, result);
    },
    onError: (error) => {
      if (
        error instanceof ApiRequestError &&
        (error.code === 'OPERATION_FINISHED' || error.code === 'DESIGN_IN_PROGRESS')
      )
        void cache.invalidateQueries({ queryKey, exact: true });
    },
  });
  return { latest, action };
}
