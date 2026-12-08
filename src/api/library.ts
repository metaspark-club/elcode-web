import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import { postsQueryKey, type Post } from './posts';
import type { components } from './schema.gen';

type Schemas = components['schemas'];
export type LibraryPage = Schemas['api-library-list'];
export type LibraryItem = Schemas['api-library-item'];
export type Approval = NonNullable<Schemas['api-final-approval']['approval']>;
/** The generated history items are nullable (they reuse the nullable `approval`); the API never sends null. */
export type LibraryPost = Omit<Schemas['api-library-detail'], 'approval_history'> & {
  approval_history: Approval[];
};
export interface LibraryFilter {
  q: string;
  tag: string;
}

/** Preview links expire after 5 minutes (API `LINK_EXPIRY_SECONDS`), so refetch before then. */
export const libraryStaleTime = 4 * 60 * 1000;

export function libraryKey(brandId: string) {
  return ['brands', brandId, 'library'] as const;
}

export function useLibrary(client: ApiClient, brandId: string, { q, tag }: LibraryFilter) {
  return useInfiniteQuery<
    LibraryPage,
    ApiRequestError,
    { pages: LibraryPage[] },
    readonly unknown[],
    string | undefined
  >({
    queryKey: [...libraryKey(brandId), 'list', { q, tag }],
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/library', {
          params: {
            path: { brandId },
            query: { q: q || undefined, tag: tag || undefined, cursor: pageParam },
          },
          signal,
        }),
      ),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    // Keep the shown cards while a new search loads, but never another brand's.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === brandId ? keepPreviousData(previous) : undefined,
    staleTime: libraryStaleTime,
    refetchOnWindowFocus: true,
  });
}

export function useLibraryPost(client: ApiClient, brandId: string, postId: string) {
  return useQuery<LibraryPost, ApiRequestError>({
    queryKey: [...libraryKey(brandId), 'post', postId],
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/library/{postId}', {
          params: { path: { brandId, postId } },
          signal,
        }),
      ).then((post) => ({
        ...post,
        approval_history: post.approval_history.filter((approval) => approval !== null),
      })),
    staleTime: libraryStaleTime,
    refetchOnWindowFocus: true,
  });
}

/** Copies an approved post into a new unapproved draft; the source stays unchanged. */
export function useNewDraftFromLibrary(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  return useMutation<Post, ApiRequestError, { postId: string; name: string }>({
    mutationFn: ({ postId, name }) =>
      unwrap(
        client.POST('/brands/{brandId}/library/{postId}/new-draft', {
          params: { path: { brandId, postId } },
          body: { name },
        }),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: postsQueryKey(brandId), exact: true }),
    // A 404 means the post is no longer approved: refresh the library so its card goes.
    onError: (error) =>
      error.status === 404 ? cache.invalidateQueries({ queryKey: libraryKey(brandId) }) : undefined,
  });
}
