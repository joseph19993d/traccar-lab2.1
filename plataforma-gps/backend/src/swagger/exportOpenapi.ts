import fs from 'fs';
import path from 'path';
import YAML from 'yaml';
import { buildOpenApiSpec } from './openapi';

const docsDir = path.resolve(__dirname, '../../docs');
if (!fs.existsSync(docsDir)) {
  fs.mkdirSync(docsDir, { recursive: true });
}

const spec = buildOpenApiSpec('http://localhost:4000');
const yamlPath = path.join(docsDir, 'openapi.yaml');
const jsonPath = path.join(docsDir, 'openapi.json');

fs.writeFileSync(yamlPath, YAML.stringify(spec), 'utf8');
fs.writeFileSync(jsonPath, JSON.stringify(spec, null, 2), 'utf8');

console.log(`Swagger exportado en:\n  - ${yamlPath}\n  - ${jsonPath}`);
