// @vitest-environment node
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import openapiTS, { astToString, COMMENT_HEADER } from 'openapi-typescript';
import { expect, it } from 'vitest';

// The API's committed description (D-28); the same path as scripts/generate-api-types.mjs.
const root = fileURLToPath(new URL('../..', import.meta.url));
const source = resolve(
  root,
  process.env.ELCODE_API_DESCRIPTION ?? '../elcode-api/openapi/elcode-api.openapi.json',
);

it('schema.gen.ts is up to date with the API description (run pnpm api:generate)', async () => {
  expect(existsSync(source), `API description not found at ${source}`).toBe(true);
  const generated = COMMENT_HEADER + astToString(await openapiTS(pathToFileURL(source)));
  const committed = await readFile(new URL('./schema.gen.ts', import.meta.url), 'utf8');
  expect(committed).toBe(generated);
});
