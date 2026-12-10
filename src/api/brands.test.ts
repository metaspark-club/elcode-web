import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from './ApiProvider';
import { ApiRequestError, createApiClient } from './client';
import {
  compareBrands,
  createBrand,
  listBrands,
  useBrands,
  useCreateBrand,
  type ApiBrand,
} from './brands';
import { queryKeys } from './queryKeys';

const brand: ApiBrand = {
  id: '019a8f00-0000-7000-8000-000000000001',
  slug: 'el-os',
  name: 'EL-OS',
  created_at: '2026-11-23T00:00:00Z',
};

it('listBrands returns the brands', async () => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ brands: [brand] }));
  await expect(listBrands(createApiClient('http://api.test', fetchImpl))).resolves.toEqual([brand]);
  const sent = fetchImpl.mock.calls[0]?.[0];
  if (!(sent instanceof Request)) throw new Error('Expected a Request');
  expect(sent.url).toBe('http://api.test/brands');
  expect(sent.method).toBe('GET');
});

it('createBrand posts the name', async () => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(brand, { status: 201 }));
  await expect(
    createBrand(createApiClient('http://api.test', fetchImpl), 'EL-OS'),
  ).resolves.toEqual(brand);
  const sent = fetchImpl.mock.calls[0]?.[0];
  if (!(sent instanceof Request)) throw new Error('Expected a Request');
  expect(sent.url).toBe('http://api.test/brands');
  expect(sent.method).toBe('POST');
  expect(await sent.json()).toEqual({ name: 'EL-OS' });
});

it('rejects a 409 with ApiRequestError carrying BRAND_EXISTS', async () => {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json(
      {
        error: {
          code: 'BRAND_EXISTS',
          message: 'A brand with this name, or one too similar to it, already exists.',
          request_id: 'duplicate',
        },
      },
      { status: 409 },
    ),
  );
  const error = await createBrand(createApiClient('http://api.test', fetchImpl), 'EL-OS').catch(
    (error: unknown) => error,
  );
  expect(error).toBeInstanceOf(ApiRequestError);
  expect(error).toMatchObject({
    status: 409,
    code: 'BRAND_EXISTS',
    message: 'A brand with this name, or one too similar to it, already exists.',
  });
});

it('compares lower-cased names by code unit, then id', () => {
  expect(compareBrands({ ...brand, name: 'Zebra' }, { ...brand, name: 'acme' })).toBeGreaterThan(0);
  expect(compareBrands({ ...brand, name: 'acme' }, { ...brand, name: 'Zebra' })).toBeLessThan(0);
  expect(compareBrands(brand, { ...brand, name: 'el-os', id: '2' })).toBeLessThan(0);
  expect(compareBrands(brand, brand)).toBe(0);
});

it('puts the new brand into the cache in order before the refetch', async () => {
  const queryClient = createQueryClient();
  const created: ApiBrand = {
    ...brand,
    id: '019a8f00-0000-7000-8000-000000000002',
    slug: 'acme',
    name: 'Acme',
  };
  queryClient.setQueryData(queryKeys.brands, [brand, { ...created, name: 'Old name' }]);
  let reads = 0;
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation((input) => {
    if (!(input instanceof Request)) throw new Error('Expected a Request');
    if (input.method === 'POST') return Promise.resolve(Response.json(created, { status: 201 }));
    reads++;
    expect(queryClient.getQueryData(queryKeys.brands)).toEqual(
      reads === 1 ? [brand, { ...created, name: 'Old name' }] : [created, brand],
    );
    return reads === 1
      ? Promise.resolve(Response.json({ brands: [brand, { ...created, name: 'Old name' }] }))
      : new Promise<Response>(() => undefined);
  });
  const client = createApiClient('http://api.test', fetchImpl);
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(ApiProvider, { client, queryClient }, children);
  const { result } = renderHook(
    () => ({ brands: useBrands(client), create: useCreateBrand(client) }),
    { wrapper },
  );
  await waitFor(() => {
    expect(result.current.brands.isFetching).toBe(false);
  });
  act(() => {
    result.current.create.mutate('Acme');
  });
  await waitFor(() => {
    expect(reads).toBe(2);
  });
  expect(queryClient.getQueryData(queryKeys.brands)).toEqual([created, brand]);
});
