import { useQuery, useQueryClient } from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import { isExportPending, type DesignTarget } from './designs';
import { pollingOptions } from './polling';
import type { components, operations } from './schema.gen';
import { queryKeys } from './queryKeys';

export type FinalApprovalReview = components['schemas']['api-final-approval'];
export type ApproveFinalPost =
  operations['approveFinalPost']['requestBody']['content']['application/json'];

export function useFinalApproval(client: ApiClient, path: DesignTarget) {
  const cache = useQueryClient();
  const queryKey = queryKeys.finalApproval(path);
  return useQuery<FinalApprovalReview, ApiRequestError>({
    queryKey,
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/posts/{postId}/final-approval', { params: { path }, signal }),
      ),
    refetchOnWindowFocus: true,
    ...pollingOptions<FinalApprovalReview>(cache, queryKey, ({ candidate }) =>
      isExportPending(candidate?.render),
    ),
  });
}

export function approveFinalPost(client: ApiClient, path: DesignTarget, body: ApproveFinalPost) {
  return unwrap(
    client.POST('/brands/{brandId}/posts/{postId}/final-approval', { params: { path }, body }),
  );
}

export function downloadFinalPost(client: ApiClient, path: DesignTarget) {
  return unwrap(
    client.GET('/brands/{brandId}/posts/{postId}/final-approval/download', {
      params: { path },
      cache: 'no-store',
    }),
  );
}
