import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import type { Fact } from './reviewCompatibility';
import type { operations } from './schema.gen';

export type { Fact } from './reviewCompatibility';
export type CreateFact = operations['createFact']['requestBody']['content']['application/json'];
export type EditFact = operations['updateFact']['requestBody']['content']['application/json'];
/** How the fact may be used publicly, chosen when confirming it. */
export type FactUse = Pick<EditFact, 'public_use' | 'condition'>;

type FactWrite =
  | { kind: 'add'; body: CreateFact }
  | { kind: 'edit'; factId: string; body: EditFact }
  | { kind: 'confirm'; fact: Fact; use: FactUse }
  | { kind: 'retire' | 'restore'; fact: Fact };

export const factsKey = (brandId: string) => ['brands', brandId, 'facts'] as const;

export function useFacts(client: ApiClient, brandId: string, enabled = true) {
  return useQuery<Fact[], ApiRequestError>({
    queryKey: factsKey(brandId),
    enabled,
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
  if (write.kind === 'edit') {
    const params = { path: { brandId, factId: write.factId } };
    return unwrap(client.PUT('/brands/{brandId}/facts/{factId}', { params, body: write.body }));
  }
  if (write.kind === 'confirm') return confirmFact(client, brandId, write.fact, write.use);
  const request = {
    params: { path: { brandId, factId: write.fact.id } },
    body: { expected_revision: write.fact.revision },
  };
  return unwrap(
    write.kind === 'retire'
      ? client.POST('/brands/{brandId}/facts/{factId}/retire', request)
      : client.POST('/brands/{brandId}/facts/{factId}/restore', request),
  );
}

/**
 * Confirm with the chosen public use. A changed use is saved as a new revision first,
 * which keeps the status, and then that revision is confirmed.
 */
async function confirmFact(client: ApiClient, brandId: string, fact: Fact, use: FactUse) {
  const params = { path: { brandId, factId: fact.id } };
  let revision = fact.revision;
  if (use.public_use !== fact.public_use || use.condition !== fact.condition) {
    const saved = await unwrap(
      client.PUT('/brands/{brandId}/facts/{factId}', {
        params,
        body: {
          expected_revision: fact.revision,
          statement: fact.statement,
          type: fact.type,
          valid_from: fact.valid_from,
          valid_to: fact.valid_to,
          ...use,
        },
      }),
    );
    revision = saved.revision;
  }
  return unwrap(
    client.POST('/brands/{brandId}/facts/{factId}/confirm', {
      params,
      body: { expected_revision: revision },
    }),
  );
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
