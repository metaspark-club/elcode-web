import { useQuery } from '@tanstack/react-query';
import { unwrap, type ApiClient } from './client';
import type { components, operations } from './schema.gen';

export type SourceFile = components['schemas']['api-source-file'];
export type SourceRevision = components['schemas']['api-source-revision'];
export type SourceUpload = components['schemas']['api-source-upload'];
type CreateFile = operations['createSourceFile']['requestBody']['content']['application/json'];
type CreateRevision =
  operations['createSourceRevision']['requestBody']['content']['application/json'];
type CreateNote = operations['createSourceNote']['requestBody']['content']['application/json'];

export const assetsKey = (brandId: string) => ['brands', brandId, 'files'] as const;

export function useAssets(client: ApiClient, brandId: string, archived: boolean, enabled: boolean) {
  return useQuery({
    queryKey: [...assetsKey(brandId), { archived }],
    enabled,
    queryFn: async ({ signal }) => {
      const list = await unwrap(
        client.GET('/brands/{brandId}/files', {
          params: { path: { brandId }, query: { archived: archived ? 'true' : 'false' } },
          signal,
        }),
      );
      return list.files;
    },
  });
}

export function getAsset(client: ApiClient, brandId: string, fileId: string, signal?: AbortSignal) {
  return unwrap(
    client.GET('/brands/{brandId}/files/{fileId}', {
      params: { path: { brandId, fileId } },
      signal,
    }),
  );
}

export function useAsset(client: ApiClient, brandId: string, fileId: string, enabled = true) {
  return useQuery({
    queryKey: [...assetsKey(brandId), fileId],
    enabled,
    queryFn: ({ signal }) => getAsset(client, brandId, fileId, signal),
  });
}

export function usePhotoDescription(
  client: ApiClient,
  brandId: string,
  fileId: string,
  version: number,
) {
  return useQuery({
    queryKey: [...assetsKey(brandId), fileId, 'photo-description', version],
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          client.GET('/brands/{brandId}/files/{fileId}/revisions/{revision}/photo-description', {
            params: revisionParams(brandId, fileId, version),
            signal,
          }),
        )
      ).photo_description,
  });
}

export function createAsset(client: ApiClient, brandId: string, body: CreateFile) {
  return unwrap(client.POST('/brands/{brandId}/files', { params: { path: { brandId } }, body }));
}

export function createAssetRevision(
  client: ApiClient,
  brandId: string,
  fileId: string,
  body: CreateRevision,
) {
  return unwrap(
    client.POST('/brands/{brandId}/files/{fileId}/revisions', {
      params: { path: { brandId, fileId } },
      body,
    }),
  );
}

function revisionParams(brandId: string, fileId: string, revision: number) {
  return { path: { brandId, fileId, revision: String(revision) } };
}

export function completeAssetRevision(
  client: ApiClient,
  brandId: string,
  fileId: string,
  revision: number,
) {
  return unwrap(
    client.POST('/brands/{brandId}/files/{fileId}/revisions/{revision}/complete', {
      params: revisionParams(brandId, fileId, revision),
    }),
  );
}

export function getAssetDownload(
  client: ApiClient,
  brandId: string,
  fileId: string,
  revision: number,
  signal?: AbortSignal,
) {
  return unwrap(
    client.GET('/brands/{brandId}/files/{fileId}/revisions/{revision}/download', {
      params: revisionParams(brandId, fileId, revision),
      cache: 'no-store',
      signal,
    }),
  );
}

export function setAssetArchived(
  client: ApiClient,
  brandId: string,
  fileId: string,
  archived: boolean,
) {
  return unwrap(
    client.POST(
      archived
        ? '/brands/{brandId}/files/{fileId}/archive'
        : '/brands/{brandId}/files/{fileId}/restore',
      {
        params: { path: { brandId, fileId } },
      },
    ),
  );
}

export function createAssetNote(client: ApiClient, brandId: string, body: CreateNote) {
  return unwrap(client.POST('/brands/{brandId}/notes', { params: { path: { brandId } }, body }));
}
