export const defaultApiBaseUrl = 'http://localhost:3000';
export const elOsBrandId = '019a8f00-0000-7000-8000-000000000001';

export function readApiConfig(env: Partial<ImportMetaEnv> = import.meta.env): {
  baseUrl: string;
  systemCheckBrandId: string;
} {
  return {
    baseUrl: (env.VITE_API_BASE_URL || defaultApiBaseUrl).replace(/\/$/, ''),
    systemCheckBrandId: env.VITE_SYSTEM_CHECK_BRAND_ID || elOsBrandId,
  };
}
