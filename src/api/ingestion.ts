import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { assetsKey } from './assets';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import { cacheFact, factsKey } from './facts';
import { pollingOptions } from './polling';
import type { components, operations } from './schema.gen';

export type ProcessingFile = components['schemas']['api-processing-file'];
export type EvidenceItem = components['schemas']['api-evidence-item'];
export type ConfirmEvidence =
  operations['confirmEvidence']['requestBody']['content']['application/json'];

export function isSourceArchived(error: ApiRequestError | null) {
  return error?.status === 409 && error.code === 'SOURCE_ARCHIVED';
}

export function isConditionDecisionRequired(error: ApiRequestError | null) {
  return error?.status === 400 && error.code === 'CONDITION_DECISION_REQUIRED';
}

export type EvidenceStatus = EvidenceItem['status'];
type EvidencePage = { items: EvidenceItem[]; next_cursor: string | null };
type EvidenceList = { status: EvidenceStatus | 'archived'; version: number | null };

type ProcessingAction =
  { kind: 'retry'; file: ProcessingFile } | { kind: 'paste'; file: ProcessingFile; text: string };

type EvidenceAction =
  | { kind: 'confirm'; item: EvidenceItem; body: ConfirmEvidence }
  | { kind: 'reject' | 'reopen'; item: EvidenceItem };

const processingKey = (brandId: string) => ['brands', brandId, 'processing'] as const;
const evidenceKey = (brandId: string) => ['brands', brandId, 'evidence'] as const;
const passagesKey = (brandId: string) => ['brands', brandId, 'passages'] as const;

export function isProcessing(file: ProcessingFile) {
  // A queued job has a step even before a worker changes Stored to Analysing.
  return file.state === 'analysing' || (file.state === 'stored' && file.step !== null);
}

export function useProcessing(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  const queryKey = processingKey(brandId);
  return useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          client.GET('/brands/{brandId}/processing', {
            params: { path: { brandId } },
            signal,
          }),
        )
      ).files,
    ...pollingOptions<ProcessingFile[]>(cache, queryKey, (files) => files.some(isProcessing)),
  });
}

function sourceVersion(brandId: string, fileId: string, revision: number) {
  return { path: { brandId, fileId, revision: String(revision) } };
}

export function useChangeProcessing(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  const queryKey = processingKey(brandId);
  return useMutation<ProcessingFile, ApiRequestError, ProcessingAction>({
    mutationFn: (action) => {
      const params = sourceVersion(brandId, action.file.file_id, action.file.revision);
      return action.kind === 'retry'
        ? unwrap(
            client.POST('/brands/{brandId}/files/{fileId}/revisions/{revision}/retry', { params }),
          )
        : unwrap(
            client.POST('/brands/{brandId}/files/{fileId}/revisions/{revision}/replacement-text', {
              params,
              body: { text: action.text },
            }),
          );
    },
    onSuccess: async (_, action) => {
      // Fetch the latest state in case a worker already advanced the returned job.
      await cache.invalidateQueries({ queryKey });
      if (action.kind === 'paste') {
        void cache.invalidateQueries({ queryKey: evidenceKey(brandId) });
        void cache.invalidateQueries({ queryKey: passagesKey(brandId) });
        void cache.invalidateQueries({ queryKey: factsKey(brandId) });
      }
    },
  });
}

export function useEvidence(
  client: ApiClient,
  brandId: string,
  file: string,
  { status, version }: EvidenceList,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: [...evidenceKey(brandId), { file, status, version }],
    initialPageParam: '',
    enabled,
    queryFn: async ({ pageParam, signal }): Promise<EvidencePage> => {
      if (version !== null) {
        const result = await unwrap(
          client.GET('/brands/{brandId}/files/{fileId}/revisions/{revision}/evidence', {
            params: sourceVersion(brandId, file, version),
            signal,
          }),
        );
        return {
          items:
            status === 'archived'
              ? result.items
              : result.items.filter((item) => item.status === status),
          next_cursor: null,
        };
      }
      if (status === 'archived') return { items: [], next_cursor: null };
      return unwrap(
        client.GET('/brands/{brandId}/evidence', {
          params: {
            path: { brandId },
            query: { file: file || undefined, status, after: pageParam || undefined },
          },
          signal,
        }),
      );
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

export function useSourcePassages(client: ApiClient, brandId: string, item: EvidenceItem) {
  return useQuery({
    queryKey: [...passagesKey(brandId), item.file_id, item.source_revision],
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          client.GET('/brands/{brandId}/files/{fileId}/revisions/{revision}/passages', {
            params: sourceVersion(brandId, item.file_id, item.source_revision),
            signal,
          }),
        )
      ).passages,
  });
}

export function useReviewEvidence(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  return useMutation<EvidenceItem, ApiRequestError, EvidenceAction>({
    mutationFn: async (action) => {
      const params = { path: { brandId, evidenceId: action.item.id } };
      if (action.kind === 'confirm') {
        const result = await unwrap(
          client.POST('/brands/{brandId}/evidence/{evidenceId}/confirm', {
            params,
            body: action.body,
          }),
        );
        await cacheFact(cache, brandId, result.fact);
        return result.evidence;
      }
      return unwrap(
        client.POST(
          action.kind === 'reject'
            ? '/brands/{brandId}/evidence/{evidenceId}/reject'
            : '/brands/{brandId}/evidence/{evidenceId}/reopen',
          { params, body: { expected_revision: action.item.revision } },
        ),
      );
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: evidenceKey(brandId) });
    },
    onError: (error) => {
      if (isSourceArchived(error)) {
        void cache.invalidateQueries({ queryKey: assetsKey(brandId) });
        void cache.invalidateQueries({ queryKey: evidenceKey(brandId) });
        void cache.invalidateQueries({ queryKey: factsKey(brandId) });
      }
    },
  });
}
