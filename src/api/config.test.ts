import { expect, it } from 'vitest';
import { defaultApiBaseUrl, readApiConfig } from './config';
it('uses defaults when env is empty', () => {
  expect(readApiConfig({})).toEqual({ baseUrl: defaultApiBaseUrl });
  expect(readApiConfig({ VITE_API_BASE_URL: '' })).toEqual(readApiConfig({}));
});
it('uses overrides', () => {
  expect(readApiConfig({ VITE_API_BASE_URL: 'https://api.example.com' })).toEqual({
    baseUrl: 'https://api.example.com',
  });
});
it('removes a trailing slash', () => {
  expect(readApiConfig({ VITE_API_BASE_URL: 'https://api.example.com/' }).baseUrl).toBe(
    'https://api.example.com',
  );
});
