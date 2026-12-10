import { QueryClient } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { queryKeys } from './queryKeys';

it('keeps every brand query, operations included, under the brand prefix', () => {
  const brand = queryKeys.brand('brand-1');
  for (const key of [
    queryKeys.operation('brand-1', 'op-1'),
    queryKeys.library('brand-1'),
    queryKeys.libraryPost({ brandId: 'brand-1', postId: 'post-1' }),
    queryKeys.strategySuggestionGeneration('brand-1'),
    queryKeys.design({ brandId: 'brand-1', postId: 'post-1' }),
    queryKeys.strategyVersion('brand-1', 2),
  ])
    expect(key.slice(0, brand.length)).toEqual(brand);
  expect(queryKeys.operation('brand-1', 'op-1')).toEqual([
    'brands',
    'brand-1',
    'operations',
    'op-1',
  ]);
});

it('invalidates a brand’s operations with the brand, and not another brand’s', async () => {
  const cache = new QueryClient();
  cache.setQueryData(queryKeys.operation('brand-1', 'op-1'), { state: 'running' });
  cache.setQueryData(queryKeys.operation('brand-2', 'op-2'), { state: 'running' });
  await cache.invalidateQueries({ queryKey: queryKeys.brand('brand-1') });
  expect(cache.getQueryState(queryKeys.operation('brand-1', 'op-1'))?.isInvalidated).toBe(true);
  expect(cache.getQueryState(queryKeys.operation('brand-2', 'op-2'))?.isInvalidated).toBe(false);
});
