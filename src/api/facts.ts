import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import type { Fact } from './reviewCompatibility';
import type { operations } from './schema.gen';

export type { Fact } from './reviewCompatibility';
export type CreateFact = operations['createFact']['requestBody']['content']['application/json'];
export type EditFact = operations['patchFact']['requestBody']['content']['application/json'];
export type ConfirmFact = operations['confirmFact']['requestBody']['content']['application/json'];

type FactWrite =
  | { kind: 'add'; body: CreateFact }
  | { kind: 'edit'; factId: string; body: EditFact }
  | { kind: 'confirm'; factId: string; body: ConfirmFact };

export const factsKey = (brandId: string) => ['brands', brandId, 'facts'] as const;

export function useFacts(client: ApiClient, brandId: string) {
  return useQuery<Fact[], ApiRequestError>({
    queryKey: factsKey(brandId),
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          client.GET('/brands/{brandId}/facts', { params: { path: { brandId } }, signal }),
        )
      ).facts,
  });
}

function writeFact(client: ApiClient, brandId: string, write: FactWrite): Promise<Fact> {
  if (write.kind === 'add')
    return unwrap(
      client.POST('/brands/{brandId}/facts', { params: { path: { brandId } }, body: write.body }),
    );

  const params = { path: { brandId, factId: write.factId } };
  return write.kind === 'edit'
    ? unwrap(client.PATCH('/brands/{brandId}/facts/{factId}', { params, body: write.body }))
    : unwrap(client.POST('/brands/{brandId}/facts/{factId}/confirm', { params, body: write.body }));
}

export async function cacheFact(cache: QueryClient, brandId: string, saved: Fact) {
  const queryKey = factsKey(brandId);
  await cache.cancelQueries({ queryKey });
  cache.setQueryData<Fact[]>(queryKey, (facts) => {
    const current = facts?.find(({ id }) => id === saved.id);
    if (current && current.revision >= saved.revision) return facts;
    if (!facts) return undefined;
    if (!current) return [...facts, saved];
    return facts.map((fact) => (fact.id === saved.id ? saved : fact));
  });
  void cache.invalidateQueries({ queryKey });
}

export function useWriteFact(client: ApiClient, brandId: string) {
  const cache = useQueryClient();
  return useMutation<Fact, ApiRequestError, FactWrite>({
    mutationFn: (write) => writeFact(client, brandId, write),
    onSuccess: (saved) => cacheFact(cache, brandId, saved),
  });
}
