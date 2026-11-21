import { expect, it } from 'vitest';
import { defaultApiBaseUrl, elOsBrandId, readApiConfig } from './config';

it('uses defaults when env is empty', () => {
  expect(readApiConfig({})).toEqual({
    baseUrl: defaultApiBaseUrl,
    systemCheckBrandId: elOsBrandId,
  });
  expect(readApiConfig({ VITE_API_BASE_URL: '', VITE_SYSTEM_CHECK_BRAND_ID: '' })).toEqual(
    readApiConfig({}),
  );
});
it('uses overrides', () => {
  expect(
    readApiConfig({
      VITE_API_BASE_URL: 'https://api.example.com',
      VITE_SYSTEM_CHECK_BRAND_ID: 'brand',
    }),
  ).toEqual({ baseUrl: 'https://api.example.com', systemCheckBrandId: 'brand' });
});
it('removes a trailing slash', () => {
  expect(readApiConfig({ VITE_API_BASE_URL: 'https://api.example.com/' }).baseUrl).toBe(
    'https://api.example.com',
  );
});
