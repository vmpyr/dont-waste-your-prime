// Prints the OpenAPI 3.1 document to stdout: `node scripts/openapi.ts > openapi.json`
import { allEndpoints } from '../src/endpoints/index.ts';
import { buildOpenApi } from '../src/openapi.ts';
import { VERSION } from '../src/version.ts';

const doc = buildOpenApi(allEndpoints, { version: VERSION });
process.stdout.write(`${JSON.stringify(doc, null, 2)}\n`);
