export const defaultApiBaseUrl = 'http://localhost:3000';

export function readApiConfig(env: Partial<ImportMetaEnv> = import.meta.env): {
  baseUrl: string;
} {
  return {
    baseUrl: (env.VITE_API_BASE_URL || defaultApiBaseUrl).replace(/\/$/, ''),
  };
}
