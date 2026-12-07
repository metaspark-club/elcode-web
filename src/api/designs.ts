import type { DesignDocument } from '@elcode-org/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inProgress } from './captions';
import { ApiRequestError, unwrap, type ApiClient } from './client';
import { pollingOptions } from './polling';
import { postQueryKey, type Post } from './posts';
import type { components, operations } from './schema.gen';

type ApiDesignDraft = components['schemas']['api-design-draft'];
export type DesignDraft = Omit<ApiDesignDraft, 'document'> & { document: DesignDocument };
type DesignRender = components['schemas']['api-design-render'];
export type DesignGeneration = components['schemas']['api-design-generation'];
export type DesignAsset = components['schemas']['api-design-assets']['assets'][number];
export type GenerateVisual =
  operations['generateVisualDraft']['requestBody']['content']['application/json'];
type SaveDesign = operations['saveDesignDraft']['requestBody']['content']['application/json'];
export type DesignTarget = { brandId: string; postId: string };

export function designKey({ brandId, postId }: DesignTarget) {
  return [...postQueryKey(brandId, postId), 'design'] as const;
}

function generationKey(target: DesignTarget) {
  return [...designKey(target), 'generation'] as const;
}

export function isDesignEditable(post: Post, draft?: DesignDraft | null, brand?: object) {
  // Honor a capability when an authenticated deployment supplies one.
  const allowed = (value: object) => !('can_edit' in value) || value.can_edit !== false;
  return (
    allowed(post) &&
    (!draft || allowed(draft)) &&
    (!brand || allowed(brand)) &&
    (post.state === 'caption_approved' ||
      post.state === 'design_editing' ||
      post.state === 'approved')
  );
}

export function isDesignWriteForbidden(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    (('status' in error && (error.status === 401 || error.status === 403)) ||
      ('code' in error && error.code === 'DESIGN_NOT_EDITABLE'))
  );
}

async function canvasDocument(document: ApiDesignDraft['document']): Promise<DesignDocument> {
  const { validate } = await import('@elcode-org/contracts');
  if (!validate('design-document', document).valid)
    throw new ApiRequestError('The server returned an invalid design document.', null, null, null);
  // OpenAPI emits arrays for contract tuples, whose size constraints were just validated.
  return document as DesignDocument;
}

async function canvasDraft(draft: ApiDesignDraft): Promise<DesignDraft> {
  return { ...draft, document: await canvasDocument(draft.document) };
}

export function useDesignVersion(client: ApiClient, target: DesignTarget, number?: number) {
  return useQuery({
    queryKey: [...designKey(target), 'versions', number],
    enabled: number !== undefined,
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const version = await unwrap(
        client.GET('/brands/{brandId}/posts/{postId}/design/versions/{number}', {
          params: { path: { ...target, number: String(number) } },
          signal,
        }),
      );
      if (version.number !== number)
        throw new ApiRequestError(
          'The server returned a different design version.',
          null,
          null,
          null,
        );
      return canvasDocument(version.document);
    },
  });
}

export async function getDesign(client: ApiClient, path: DesignTarget, signal?: AbortSignal) {
  try {
    return await canvasDraft(
      await unwrap(
        client.GET('/brands/{brandId}/posts/{postId}/design', { params: { path }, signal }),
      ),
    );
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}

export function isExportPending(render?: DesignRender) {
  return render?.state === 'queued' || render?.state === 'running';
}

export function useDesign(client: ApiClient, target: DesignTarget, followExports = false) {
  const cache = useQueryClient();
  const queryKey = designKey(target);
  return useQuery<DesignDraft | null, ApiRequestError>({
    queryKey,
    queryFn: ({ signal }) => getDesign(client, target, signal),
    ...pollingOptions<DesignDraft | null>(
      cache,
      queryKey,
      (draft) => followExports && !!draft?.versions.some(({ render }) => isExportPending(render)),
    ),
  });
}

export function retryDesignRender(client: ApiClient, target: DesignTarget, number: number) {
  return unwrap(
    client.POST('/brands/{brandId}/posts/{postId}/design/versions/{number}/render', {
      params: { path: { ...target, number: String(number) } },
    }),
  );
}

export function useDesignGeneration(client: ApiClient, path: DesignTarget, enabled = true) {
  const cache = useQueryClient();
  const queryKey = generationKey(path);
  return useQuery<DesignGeneration, ApiRequestError>({
    queryKey,
    enabled,
    queryFn: ({ signal }) =>
      unwrap(
        client.GET('/brands/{brandId}/posts/{postId}/design/generation', {
          params: { path },
          signal,
        }),
      ),
    ...pollingOptions<DesignGeneration>(cache, queryKey, ({ generation }) =>
      inProgress(generation),
    ),
  });
}

export function useVisualAction(client: ApiClient, path: DesignTarget) {
  const cache = useQueryClient();
  const queryKey = generationKey(path);
  return useMutation<DesignGeneration, ApiRequestError, GenerateVisual | 'cancel'>({
    mutationFn: (body) =>
      body === 'cancel'
        ? unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/design/generation/cancel', {
              params: { path },
            }),
          )
        : unwrap(
            client.POST('/brands/{brandId}/posts/{postId}/design/generate', {
              params: { path },
              body,
            }),
          ),
    onMutate: () => cache.cancelQueries({ queryKey }),
    onSuccess: (result) => {
      cache.setQueryData(queryKey, result);
    },
    onError: (error) => {
      if (error.code === 'OPERATION_FINISHED' || error.code === 'DESIGN_IN_PROGRESS')
        void cache.invalidateQueries({ queryKey });
      if (error.code === 'CAPTION_NOT_APPROVED')
        void cache.invalidateQueries({
          queryKey: postQueryKey(path.brandId, path.postId),
          exact: true,
        });
    },
  });
}

export async function saveDesign(client: ApiClient, path: DesignTarget, body: SaveDesign) {
  return canvasDraft(
    await unwrap(
      client.PUT('/brands/{brandId}/posts/{postId}/design/draft', { params: { path }, body }),
    ),
  );
}

export function freezeDesign(client: ApiClient, path: DesignTarget, expected_revision: number) {
  return unwrap(
    client.POST('/brands/{brandId}/posts/{postId}/design/versions', {
      params: { path },
      body: { expected_revision },
    }),
  );
}

export async function restoreDesign(
  client: ApiClient,
  target: DesignTarget,
  number: number,
  expected_revision: number,
) {
  return canvasDraft(
    await unwrap(
      client.POST('/brands/{brandId}/posts/{postId}/design/versions/{number}/restore', {
        params: { path: { ...target, number: String(number) } },
        body: { expected_revision },
      }),
    ),
  );
}

export function getDesignAssets(
  client: ApiClient,
  brandId: string,
  ids: string[],
  signal?: AbortSignal,
) {
  return unwrap(
    client.GET('/brands/{brandId}/design-assets', {
      params: { path: { brandId }, query: { ids: ids.join(',') } },
      signal,
    }),
  );
}

export async function getDesignAssetLinks(
  client: ApiClient,
  brandId: string,
  ids: readonly string[],
  signal?: AbortSignal,
) {
  const batchSize = 50;
  const batches = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / batchSize) }, (_, index) =>
      getDesignAssets(
        client,
        brandId,
        ids.slice(index * batchSize, (index + 1) * batchSize),
        signal,
      ),
    ),
  );
  return batches.flatMap(({ assets }) => assets);
}
