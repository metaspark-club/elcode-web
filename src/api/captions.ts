import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import { pollUntil } from './polling';
import { captionsQueryKey, postQueryKey, postsQueryKey } from './posts';
import type { components, operations } from './schema.gen';

export type PostCaptions = components['schemas']['api-post-captions'];
export type CaptionCandidate = NonNullable<
  NonNullable<PostCaptions['generation']>['result']
>['candidates'][number];
export type CaptionRewrite = NonNullable<PostCaptions['rewrite']>;
export type RewriteOption = NonNullable<CaptionRewrite['result']>['options'][number];
type JsonBody<
  T extends
    | 'generateCaptions'
    | 'saveCaption'
    | 'approveCaption'
    | 'rewriteCaptionField'
    | 'applyCaptionRewrite',
> = operations[T]['requestBody']['content']['application/json'];
export type RewriteRequest = JsonBody<'rewriteCaptionField'>;

export type CaptionAction =
  | { kind: 'generate'; body: JsonBody<'generateCaptions'> }
  | { kind: 'save'; body: JsonBody<'saveCaption'> }
  | { kind: 'approve'; body: JsonBody<'approveCaption'> }
  | { kind: 'cancel' }
  | { kind: 'rewrite'; body: RewriteRequest }
  | { kind: 'apply'; rewriteId: string; body: JsonBody<'applyCaptionRewrite'> }
  | { kind: 'cancelRewrite'; rewriteId: string };

type OperationState = NonNullable<PostCaptions['generation']>['state'];

/** Whether a captions run or a rewrite is still queued or running. */
export function inProgress(operation: { state: OperationState } | null | undefined): boolean {
  return operation?.state === 'queued' || operation?.state === 'running';
}

export function captionsInProgress(generation: PostCaptions['generation']): boolean {
  return inProgress(generation);
}

export function useCaptions(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseQueryResult<PostCaptions, ApiRequestError> {
  return useQuery({
    queryKey: captionsQueryKey(brandId, postId),
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/posts/{postId}/captions', {
          params: { path: { brandId, postId } },
          signal,
        }),
      ),
    refetchInterval: pollUntil<PostCaptions>(
      ({ generation, rewrite }) => !inProgress(generation) && !inProgress(rewrite),
    ),
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export function isRevisionConflict(error: ApiRequestError): boolean {
  return error.status === 409 && error.code === 'REVISION_CONFLICT';
}

/** Refusals that mean the screen's copy of the captions or the post is out of date. */
const refreshOn = new Set([
  'BRIEF_INCOMPLETE',
  'CAPTIONS_IN_PROGRESS',
  'REWRITE_IN_PROGRESS',
  'REWRITE_NOT_AVAILABLE',
  'OPERATION_FINISHED',
  'NO_CAPTION',
  'CANDIDATE_NOT_FOUND',
]);

export function useCaptionAction(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseMutationResult<PostCaptions, ApiRequestError, CaptionAction> {
  const cache = useQueryClient();
  const params = { path: { brandId, postId } };
  const queryKey = captionsQueryKey(brandId, postId);
  const postKey = postQueryKey(brandId, postId);
  return useMutation({
    mutationFn: (action) => {
      switch (action.kind) {
        case 'generate':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/captions', { params, body: action.body }),
          );
        case 'save':
          return unwrap(
            client.PUT('/brands/{brandId}/posts/{postId}/caption', { params, body: action.body }),
          );
        case 'approve':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/caption/approve', {
              params,
              body: action.body,
            }),
          );
        case 'cancel':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/captions/cancel', { params }),
          );
        case 'rewrite':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/caption/rewrites', {
              params,
              body: action.body,
            }),
          );
        case 'apply':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/caption/rewrites/{rewriteId}/apply', {
              params: { path: { brandId, postId, rewriteId: action.rewriteId } },
              body: action.body,
            }),
          );
        case 'cancelRewrite':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/caption/rewrites/{rewriteId}/cancel', {
              params: { path: { brandId, postId, rewriteId: action.rewriteId } },
            }),
          );
      }
    },
    onSuccess: async (data) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, data);
      await Promise.all([
        cache.invalidateQueries({ queryKey: postKey, exact: true }),
        cache.invalidateQueries({ queryKey: postsQueryKey(brandId), exact: true }),
      ]);
    },
    onError: async (error) => {
      if (isRevisionConflict(error) || error.code === 'BRIEF_INCOMPLETE') {
        await Promise.all([
          cache.invalidateQueries({ queryKey }),
          cache.invalidateQueries({ queryKey: postKey, exact: true }),
        ]);
      } else if (refreshOn.has(error.code ?? '')) {
        await cache.invalidateQueries({ queryKey });
      }
    },
  });
}
