import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import type { DesignTarget } from './designs';
import { postQueryKey, postsQueryKey, type Post } from './posts';
import type { components, operations } from './schema.gen';

export type LibraryItem = components['schemas']['api-library-item'];
export type LibraryDetail = components['schemas']['api-library-detail'];
export type LibraryPage = components['schemas']['api-library-list'];
type LibraryFilters = Pick<
  NonNullable<operations['listApprovedLibrary']['parameters']['query']>,
  'q' | 'tag'
>;

// The API signs previews for five minutes. Allow time for the request and image load.
const previewStaleTime = 4 * 60 * 1000;

export function useApprovedLibrary(client: ApiClient, brandId: string, filters: LibraryFilters) {
  return useInfiniteQuery({
    queryKey: ['brands', brandId, 'library', filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/library', {
          params: { path: { brandId }, query: { ...filters, cursor: pageParam } },
          cache: 'no-store',
          signal,
        }),
      ),
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    placeholderData: keepPreviousData,
    staleTime: previewStaleTime,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

export function getApprovedLibraryPost(
  client: ApiClient,
  path: DesignTarget,
  signal?: AbortSignal,
) {
  return unwrap(
    client.GET('/brands/{brandId}/library/{postId}', {
      params: { path },
      cache: 'no-store',
      signal,
    }),
  );
}

export function useApprovedLibraryPost(client: ApiClient, path: DesignTarget) {
  return useQuery({
    queryKey: ['brands', path.brandId, 'library-post', path.postId],
    queryFn: ({ signal }) => getApprovedLibraryPost(client, path, signal),
    staleTime: previewStaleTime,
    refetchOnWindowFocus: true,
  });
}

export function useNewLibraryDraft(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  return useMutation<Post, ApiRequestError, string>({
    mutationFn: (postId) =>
      unwrap(
        client.POST('/brands/{brandId}/library/{postId}/new-draft', {
          params: { path: { brandId, postId } },
          body: {},
        }),
      ),
    onSuccess: (post) => {
      cache.setQueryData(postQueryKey(brandId, post.id), post);
      void cache.invalidateQueries({ queryKey: postsQueryKey(brandId), exact: true });
    },
  });
}
