import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
  type UseMutationResult,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import type { operations } from './schema.gen';
import { queryKeys } from './queryKeys';
export type WorkspaceSettings =
  operations['getSettings']['responses'][200]['content']['application/json'];
export type SettingsUpdate =
  operations['updateSettings']['requestBody']['content']['application/json'];
export type TimeZone = WorkspaceSettings['timezone'];
export type CustomerAction = WorkspaceSettings['default_customer_action'];
export function useWorkspaceSettings(
  client: ApiClient,
): UseQueryResult<WorkspaceSettings, ApiRequestError> {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: ({ signal }) => unwrap(client.GET('/settings', { signal })),
  });
}
export function useSaveSettings(
  client: ApiClient,
): UseMutationResult<WorkspaceSettings, ApiRequestError, SettingsUpdate> {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (body) => unwrap(client.PUT('/settings', { body })),
    onSuccess: (saved) => {
      cache.setQueryData(queryKeys.settings, saved);
      void cache.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] === 'brands' && queryKey[2] === 'facts',
      });
    },
    onError: (error) => {
      if (error.status === 409 && error.code === 'REVISION_CONFLICT')
        return cache.invalidateQueries({ queryKey: queryKeys.settings });
    },
  });
}
