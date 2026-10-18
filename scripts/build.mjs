import './licenses.mjs';
import { build as bundle } from 'esbuild';
import { build } from 'vite';
await bundle({ entryPoints: ['extension/extension.ts'], outfile: 'dist/extension.cjs', bundle: true, platform: 'node', format: 'cjs', external: ['vscode'], sourcemap: true });
await build();
