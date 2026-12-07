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
type JsonBody<T extends 'generateCaptions' | 'saveCaption' | 'approveCaption'> =
  operations[T]['requestBody']['content']['application/json'];

export type CaptionAction =
  | { kind: 'generate'; body: JsonBody<'generateCaptions'> }
  | { kind: 'save'; body: JsonBody<'saveCaption'> }
  | { kind: 'approve'; body: JsonBody<'approveCaption'> };

export function captionsInProgress(generation: PostCaptions['generation']): boolean {
  return generation?.state === 'queued' || generation?.state === 'running';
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
    refetchInterval: pollUntil<PostCaptions>(({ generation }) => !captionsInProgress(generation)),
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export function isRevisionConflict(error: ApiRequestError): boolean {
  return error.status === 409 && error.code === 'REVISION_CONFLICT';
}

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
    mutationFn: ({ kind, body }) => {
      switch (kind) {
        case 'generate':
          return unwrap(client.POST('/brands/{brandId}/posts/{postId}/captions', { params, body }));
        case 'save':
          return unwrap(client.PUT('/brands/{brandId}/posts/{postId}/caption', { params, body }));
        case 'approve':
          return unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/caption/approve', { params, body }),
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
      } else if (error.code === 'CAPTIONS_IN_PROGRESS') {
        await cache.invalidateQueries({ queryKey });
      }
    },
  });
}

export type CaptionRewrite = components['schemas']['api-caption-rewrite'];
export type RewriteRole = CaptionRewrite['field_role'];

export function rewriteInProgress(rewrite: CaptionRewrite | undefined): boolean {
  return rewrite?.state === 'queued' || rewrite?.state === 'running';
}

/** The caption's opening is its first paragraph; its call to action is the last one. */
function paragraphParts(text: string) {
  const parts = text.split(/(\n\s*\n)/);
  const content = parts.flatMap((part, index) => (index % 2 === 0 && part.trim() ? [index] : []));
  return { parts, content };
}

export function hasRewritablePart(text: string, role: RewriteRole): boolean {
  const { content } = paragraphParts(text);
  return role === 'hook' ? content.length > 0 : content.length > 1;
}

export function replaceCaptionPart(text: string, role: RewriteRole, replacement: string): string {
  const { parts, content } = paragraphParts(text);
  const index = role === 'hook' ? content[0] : content.length > 1 ? content.at(-1) : undefined;
  if (index === undefined) return text;
  const original = parts[index] ?? '';
  const lead = /^\s*/.exec(original)?.[0] ?? '';
  const trail = /\s*$/.exec(original)?.[0] ?? '';
  parts[index] = lead + replacement.trim() + trail;
  return parts.join('');
}

export function useCaptionRewrite(
  client: ApiClient,
  brandId: string,
  postId: string,
  operationId: string | null,
): UseQueryResult<CaptionRewrite, ApiRequestError> {
  return useQuery({
    queryKey: [...captionsQueryKey(brandId, postId), 'rewrite', operationId] as const,
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/posts/{postId}/caption/rewrites/{operationId}', {
          params: { path: { brandId, postId, operationId: operationId ?? '' } },
          signal,
        }),
      ),
    enabled: operationId !== null,
    refetchInterval: pollUntil<CaptionRewrite>((data) => !rewriteInProgress(data)),
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export function useRewriteRequest(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseMutationResult<
  CaptionRewrite,
  ApiRequestError,
  operations['rewriteCaptionField']['requestBody']['content']['application/json']
> {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (body) =>
      unwrap(
        client.POST('/brands/{brandId}/posts/{postId}/caption/rewrite', {
          params: { path: { brandId, postId } },
          body,
        }),
      ),
    onError: async (error) => {
      if (isRevisionConflict(error) || error.code === 'BRIEF_CHANGED')
        await cache.invalidateQueries({ queryKey: captionsQueryKey(brandId, postId) });
    },
  });
}
