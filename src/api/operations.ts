import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import { pollingOptions } from './polling';
import type { operations, components } from './schema.gen';

export type ApiOperation =
  operations['getOperation']['responses'][200]['content']['application/json'];
export type EchoScenario = NonNullable<components['schemas']['system-echo-input']['mock_scenario']>;

export function isFinished(operation: ApiOperation): boolean {
  return (
    operation.state === 'succeeded' ||
    operation.state === 'failed' ||
    operation.state === 'cancelled'
  );
}

export async function startEcho(
  client: ApiClient,
  brandId: string,
  input: { message: string; scenario: EchoScenario },
): Promise<string> {
  const result = await unwrap(
    client.POST('/brands/{brandId}/operations', {
      params: { path: { brandId } },
      body: {
        type: 'system.echo',
        input: { message: input.message, mock_scenario: input.scenario },
        request_id: crypto.randomUUID(),
      },
    }),
  );
  return result.operation_id;
}

export function getOperation(
  client: ApiClient,
  brandId: string,
  operationId: string,
  signal?: AbortSignal,
): Promise<ApiOperation> {
  return unwrap(
    client.GET('/brands/{brandId}/operations/{operationId}', {
      params: { path: { brandId, operationId } },
      signal,
    }),
  );
}

export function operationQueryKey(brandId: string, operationId: string): readonly unknown[] {
  return ['operations', brandId, operationId];
}

/** Options for following one operation until it finishes (D-16, D-42). */
export function operationQueryOptions(
  cache: QueryClient,
  client: ApiClient,
  brandId: string,
  operationId: string,
) {
  const queryKey = operationQueryKey(brandId, operationId);
  return queryOptions<ApiOperation, ApiRequestError>({
    queryKey,
    queryFn: ({ signal }) => getOperation(client, brandId, operationId, signal),
    ...pollingOptions<ApiOperation>(cache, queryKey, (operation) => !isFinished(operation)),
  });
}

export function useOperation(
  client: ApiClient,
  brandId: string,
  operationId: string | null,
): UseQueryResult<ApiOperation, ApiRequestError> {
  const cache = useQueryClient();
  return useQuery({
    ...operationQueryOptions(cache, client, brandId, operationId ?? ''),
    enabled: operationId !== null,
  });
}

export function useStartEcho(
  client: ApiClient,
  brandId: string,
): UseMutationResult<string, ApiRequestError, { message: string; scenario: EchoScenario }> {
  return useMutation({ mutationFn: (input) => startEcho(client, brandId, input) });
}
