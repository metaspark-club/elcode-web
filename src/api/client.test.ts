import { expect, it, vi } from 'vitest';
import { ApiRequestError, createApiClient, unwrap } from './client';

it('unwrap returns data on 2xx', async () => {
  const data = { status: 'ok' };
  const client = createApiClient(
    'http://api.test',
    vi.fn<typeof fetch>().mockResolvedValue(Response.json(data)),
  );
  await expect(unwrap(client.GET('/health'))).resolves.toEqual(data);
});
it("throws ApiRequestError with the API's message, code and request ID", async () => {
  const client = createApiClient(
    'http://api.test',
    vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          error: { code: 'BAD_REQUEST', message: 'Invalid operation input', request_id: 'req-1' },
        },
        { status: 400 },
      ),
    ),
  );
  const error = await unwrap(client.GET('/health')).catch((error: unknown) => error);
  expect(error).toBeInstanceOf(ApiRequestError);
  expect(error).toMatchObject({
    status: 400,
    code: 'BAD_REQUEST',
    requestId: 'req-1',
    message: 'Invalid operation input',
  });
});
it('uses a generic message on a non-ApiError body', async () => {
  const client = createApiClient(
    'http://api.test',
    vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ debug: 'private stack' }, { status: 500 })),
  );
  await expect(unwrap(client.GET('/health'))).rejects.toMatchObject({
    status: 500,
    code: null,
    requestId: null,
    message: 'The API returned an unexpected response (HTTP 500).',
  });
});
it('uses status null and plain words when fetch rejects', async () => {
  const client = createApiClient(
    'http://api.test',
    vi.fn<typeof fetch>().mockRejectedValue(new TypeError('private transport details')),
  );
  await expect(unwrap(client.GET('/health'))).rejects.toMatchObject({
    status: null,
    code: null,
    requestId: null,
    message: "Couldn't reach the API. Check that it's running.",
  });
});
