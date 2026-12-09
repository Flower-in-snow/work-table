import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

await Promise.all([
  build({
    entryPoints: [path.join(rootDir, 'src/content/bilibili.ts')],
    outfile: path.join(rootDir, 'dist/content-bilibili.js'),
    bundle: true,
    format: 'iife',
    target: 'chrome120',
  }),
  build({
    entryPoints: [path.join(rootDir, 'src/content/chaoxing.ts')],
    outfile: path.join(rootDir, 'dist/content-chaoxing.js'),
    bundle: true,
    format: 'iife',
    target: 'chrome120',
  }),
]);

console.log('Built extension content scripts (IIFE).');
