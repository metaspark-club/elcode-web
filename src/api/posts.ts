import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import type { components, operations } from './schema.gen';
import { queryKeys } from './queryKeys';

export type Post = components['schemas']['api-post'];
export type Brief = Post['brief'];
export type BriefField = Brief['missing'][number];
export type Price = components['schemas']['content-price'];
export type CreatePostInput =
  operations['createPost']['requestBody']['content']['application/json'];
export type SaveBriefInput = operations['saveBrief']['requestBody']['content']['application/json'];

export function usePosts(
  client: ApiClient,
  brandId: string,
): UseQueryResult<Post[], ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.posts(brandId),
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          client.GET('/brands/{brandId}/posts', { params: { path: { brandId } }, signal }),
        )
      ).posts,
  });
}

export function usePost(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseQueryResult<Post, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.post(brandId, postId),
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/posts/{postId}', {
          params: { path: { brandId, postId } },
          signal,
        }),
      ),
  });
}

export function useCreatePost(
  client: ApiClient,
  brandId: string,
): UseMutationResult<Post, ApiRequestError, CreatePostInput> {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (body) =>
      unwrap(client.POST('/brands/{brandId}/posts', { params: { path: { brandId } }, body })),
    onSuccess: (post) => {
      cache.setQueryData(queryKeys.post(brandId, post.id), post);
      return cache.invalidateQueries({ queryKey: queryKeys.posts(brandId), exact: true });
    },
  });
}

export function useSaveBrief(
  client: ApiClient,
  brandId: string,
  postId: string,
): UseMutationResult<Post, ApiRequestError, SaveBriefInput> {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (body) =>
      unwrap(
        client.PUT('/brands/{brandId}/posts/{postId}/brief', {
          params: { path: { brandId, postId } },
          body,
        }),
      ),
    onSuccess: (post) => {
      cache.setQueryData(queryKeys.post(brandId, postId), post);
      return Promise.all([
        cache.invalidateQueries({ queryKey: queryKeys.posts(brandId), exact: true }),
        cache.invalidateQueries({ queryKey: queryKeys.captions(brandId, postId) }),
      ]);
    },
    onError: (error) => {
      if (error.status === 409 && error.code === 'REVISION_CONFLICT')
        return cache.invalidateQueries({ queryKey: queryKeys.post(brandId, postId) });
    },
  });
}
