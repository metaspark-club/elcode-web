import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import { pollingOptions } from './polling';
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

/** Writing caption options, and stopping it. */
export type GenerationAction =
  { kind: 'generate'; body: JsonBody<'generateCaptions'> } | { kind: 'cancel' };
/** Saving and approving the caption text. */
export type EditAction =
  | { kind: 'save'; body: JsonBody<'saveCaption'> }
  | { kind: 'approve'; body: JsonBody<'approveCaption'> };
/** Rewriting the hook or CTA: asking, applying an option, stopping. */
export type RewriteAction =
  | { kind: 'rewrite'; body: RewriteRequest }
  | { kind: 'apply'; rewriteId: string; body: JsonBody<'applyCaptionRewrite'> }
  | { kind: 'cancelRewrite'; rewriteId: string };
export type CaptionAction = GenerationAction | EditAction | RewriteAction;

type OperationState = NonNullable<PostCaptions['generation']>['state'];

/** Whether a captions run or a rewrite is still queued or running. */
export function inProgress(operation: { state: OperationState } | null | undefined): boolean {
  return operation?.state === 'queued' || operation?.state === 'running';
}

export function useCaptions(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseQueryResult<PostCaptions, ApiRequestError> {
  const cache = useQueryClient();
  const queryKey = captionsQueryKey(brandId, postId);
  return useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/posts/{postId}/captions', {
          params: { path: { brandId, postId } },
          signal,
        }),
      ),
    ...pollingOptions<PostCaptions>(
      cache,
      queryKey,
      ({ generation, rewrite }) => inProgress(generation) || inProgress(rewrite),
    ),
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

function captionWritesKey(brandId: string, postId: string) {
  return [...captionsQueryKey(brandId, postId), 'write'] as const;
}

/** Whether any caption write for this post is being sent, from any part of the screen. */
export function useCaptionWriting(brandId: string, postId: string): boolean {
  return useIsMutating({ mutationKey: captionWritesKey(brandId, postId) }) > 0;
}

type CaptionParams = { path: { brandId: string; postId: string } };

/**
 * A caption write. Every write answers with the post's captions, which replace the cached ones;
 * a refusal that means the screen's copy is out of date refreshes it.
 */
function useCaptionWrite<A extends CaptionAction>(
  client: ApiClient,
  brandId: string,
  postId: string,
  group: string,
  send: (action: A, params: CaptionParams) => Promise<PostCaptions>,
): UseMutationResult<PostCaptions, ApiRequestError, A> {
  const cache = useQueryClient();
  const params = { path: { brandId, postId } };
  const queryKey = captionsQueryKey(brandId, postId);
  const postKey = postQueryKey(brandId, postId);
  return useMutation({
    mutationKey: [...captionWritesKey(brandId, postId), group],
    mutationFn: (action) => send(action, params),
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

export function useGenerationAction(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseMutationResult<PostCaptions, ApiRequestError, GenerationAction> {
  return useCaptionWrite<GenerationAction>(
    client,
    brandId,
    postId,
    'generation',
    (action, params) =>
      action.kind === 'generate'
        ? unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/captions', { params, body: action.body }),
          )
        : unwrap(client.POST('/brands/{brandId}/posts/{postId}/captions/cancel', { params })),
  );
}

export function useCaptionEdit(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseMutationResult<PostCaptions, ApiRequestError, EditAction> {
  return useCaptionWrite<EditAction>(client, brandId, postId, 'edit', (action, params) =>
    action.kind === 'save'
      ? unwrap(
          client.PUT('/brands/{brandId}/posts/{postId}/caption', { params, body: action.body }),
        )
      : unwrap(
          client.POST('/brands/{brandId}/posts/{postId}/caption/approve', {
            params,
            body: action.body,
          }),
        ),
  );
}

export function useRewriteAction(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseMutationResult<PostCaptions, ApiRequestError, RewriteAction> {
  return useCaptionWrite<RewriteAction>(client, brandId, postId, 'rewrite', (action, params) => {
    switch (action.kind) {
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
            params: { path: { ...params.path, rewriteId: action.rewriteId } },
            body: action.body,
          }),
        );
      case 'cancelRewrite':
        return unwrap(
          client.POST('/brands/{brandId}/posts/{postId}/caption/rewrites/{rewriteId}/cancel', {
            params: { path: { ...params.path, rewriteId: action.rewriteId } },
          }),
        );
    }
  });
}
