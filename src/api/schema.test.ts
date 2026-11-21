// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import openapiTS, { astToString, COMMENT_HEADER } from 'openapi-typescript';
import { expect, it } from 'vitest';

const require = createRequire(import.meta.url);

it('schema.gen.ts is up to date with the installed contracts', async () => {
  const source = pathToFileURL(
    require.resolve('@elcode-org/contracts/openapi/elcode-api.openapi.json'),
  );
  const generated = COMMENT_HEADER + astToString(await openapiTS(source));
  const committed = await readFile(new URL('./schema.gen.ts', import.meta.url), 'utf8');
  expect(committed).toBe(generated);
});
