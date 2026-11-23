import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { unwrap, type ApiClient, type ApiRequestError } from './client';
import type { operations } from './schema.gen';

export type ApiBrand = operations['createBrand']['responses'][201]['content']['application/json'];
export const brandsQueryKey = ['brands'] as const;

export function compareBrands(a: ApiBrand, b: ApiBrand): number {
  const left = a.name.toLowerCase();
  const right = b.name.toLowerCase();
  return left < right ? -1 : left > right ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export async function listBrands(client: ApiClient): Promise<ApiBrand[]> {
  return (await unwrap(client.GET('/brands'))).brands;
}

export function createBrand(client: ApiClient, name: string): Promise<ApiBrand> {
  return unwrap(client.POST('/brands', { body: { name } }));
}

export function useBrands(client: ApiClient): UseQueryResult<ApiBrand[], ApiRequestError> {
  return useQuery({ queryKey: brandsQueryKey, queryFn: () => listBrands(client) });
}

export function useCreateBrand(
  client: ApiClient,
): UseMutationResult<ApiBrand, ApiRequestError, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name) => createBrand(client, name),
    onSuccess: (brand) => {
      queryClient.setQueryData<ApiBrand[]>(brandsQueryKey, (previous = []) =>
        [...previous.filter(({ id }) => id !== brand.id), brand].sort(compareBrands),
      );
      void queryClient.invalidateQueries({ queryKey: brandsQueryKey });
    },
  });
}
