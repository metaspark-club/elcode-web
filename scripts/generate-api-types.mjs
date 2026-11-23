// Generates src/api/schema.gen.ts from the API's committed description (D-28).
// Keep the source path in step with src/api/schema.test.ts.
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import openapiTS, { astToString, COMMENT_HEADER } from 'openapi-typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = resolve(
  root,
  process.env.ELCODE_API_DESCRIPTION ?? '../elcode-api/openapi/elcode-api.openapi.json',
);
if (!existsSync(source)) {
  throw new Error(
    `API description not found at ${source}. Check out elcode-api next to this repository, or set ELCODE_API_DESCRIPTION.`,
  );
}
const output = resolve(root, 'src/api/schema.gen.ts');
writeFileSync(output, COMMENT_HEADER + astToString(await openapiTS(pathToFileURL(source))));
console.log(`Wrote ${output} from ${source}`);
