import { useQuery } from '@tanstack/react-query';
import { unwrap, type ApiClient } from './client';
import type { components, operations } from './schema.gen';
import { queryKeys } from './queryKeys';

export type SourceUsage = components['schemas']['api-source-usage'];
export type ReviewQueueFile = components['schemas']['api-source-review-queue']['files'][number];
export type UsageDecision = components['schemas']['api-source-usage-decision'];
export type UsageWrite = operations['putSourceUsage']['requestBody']['content']['application/json'];

export function useReviewQueue(client: ApiClient, brandId: string) {
  return useQuery({
    queryKey: queryKeys.reviewQueue(brandId),
    queryFn: async ({ signal }) => {
      const result = await unwrap(
        client.GET('/brands/{brandId}/review-queue/files', {
          params: { path: { brandId } },
          signal,
        }),
      );
      return result.files;
    },
  });
}

export function getSourceUsage(
  client: ApiClient,
  brandId: string,
  fileId: string,
  version: number,
  signal?: AbortSignal,
) {
  return unwrap(
    client.GET('/brands/{brandId}/files/{fileId}/revisions/{revision}/usage', {
      params: { path: { brandId, fileId, revision: String(version) } },
      signal,
    }),
  );
}

export function useSourceUsage(
  client: ApiClient,
  brandId: string,
  fileId: string,
  version: number,
) {
  return useQuery({
    queryKey: queryKeys.sourceUsage(brandId, fileId, version),
    queryFn: ({ signal }) => getSourceUsage(client, brandId, fileId, version, signal),
  });
}

export function saveSourceUsage(
  client: ApiClient,
  brandId: string,
  fileId: string,
  version: number,
  body: UsageWrite,
) {
  return unwrap(
    client.PUT('/brands/{brandId}/files/{fileId}/revisions/{revision}/usage', {
      params: { path: { brandId, fileId, revision: String(version) } },
      body,
    }),
  );
}
