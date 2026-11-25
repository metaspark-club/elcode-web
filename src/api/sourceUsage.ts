import { useQuery } from '@tanstack/react-query';
import { unwrap, type ApiClient } from './client';
import type { components, operations } from './schema.gen';

export type SourceUsage = components['schemas']['api-source-usage'];
export type ReviewQueueFile = components['schemas']['api-source-review-queue']['files'][number];
export type UsageDecision = components['schemas']['api-source-usage-decision'];
export type UsageWrite = operations['putSourceUsage']['requestBody']['content']['application/json'];

export const reviewQueueKey = (brandId: string) => ['brands', brandId, 'review-queue'] as const;
export const sourceUsageKey = (brandId: string, fileId: string, version: number) =>
  ['brands', brandId, 'source-usage', fileId, version] as const;

export function useReviewQueue(client: ApiClient, brandId: string) {
  return useQuery({
    queryKey: reviewQueueKey(brandId),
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
    queryKey: sourceUsageKey(brandId, fileId, version),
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
