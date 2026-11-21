import createClient from 'openapi-fetch';
import type { paths, components } from './schema.gen';

export type ApiClient = ReturnType<typeof createClient<paths>>;

export function createApiClient(baseUrl: string, fetchImpl?: typeof fetch): ApiClient {
  return createClient<paths>({ baseUrl, fetch: fetchImpl });
}

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly code: string | null,
    readonly requestId: string | null,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

function isApiError(value: unknown): value is components['schemas']['api-error'] {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const error = value.error;
  return (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string' &&
    'code' in error &&
    typeof error.code === 'string' &&
    'request_id' in error &&
    typeof error.request_id === 'string'
  );
}

export async function unwrap<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  let result: Awaited<typeof call>;
  try {
    result = await call;
  } catch {
    throw new ApiRequestError("Couldn't reach the API. Check that it's running.", null, null, null);
  }
  if (result.response.ok && result.data !== undefined) return result.data;
  if (isApiError(result.error)) {
    const { message, code, request_id } = result.error.error;
    throw new ApiRequestError(message, result.response.status, code, request_id);
  }
  throw new ApiRequestError(
    `The API returned an unexpected response (HTTP ${String(result.response.status)}).`,
    result.response.status,
    null,
    null,
  );
}
