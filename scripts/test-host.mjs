import { runTests } from '@vscode/test-electron';
import { build } from 'esbuild';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
await mkdir('artifacts', { recursive: true });
for (const name of ['ui-done', 'ui-ready.json', 'ui-control.json']) await rm(`artifacts/${name}`, { force: true });
await build({ entryPoints: ['tests/host.ts'], outfile: 'dist/host-tests.cjs', bundle: true, platform: 'node', format: 'cjs', external: ['vscode'] });
await runTests({ ...(process.env.VSCODE_EXECUTABLE_PATH ? { vscodeExecutablePath: process.env.VSCODE_EXECUTABLE_PATH } : process.platform === 'darwin' ? { vscodeExecutablePath: '/Applications/Visual Studio Code.app/Contents/MacOS/Code' } : {}), extensionDevelopmentPath: root, extensionTestsPath: path.join(root, 'dist/host-tests.cjs'), launchArgs: [path.join(root, 'artifacts/host-workspace'), '--user-data-dir=' + path.join(root, 'artifacts/vscode-user'), '--extensions-dir=' + path.join(root, 'artifacts/vscode-extensions'), '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust', '--disable-updates', '--remote-debugging-port=9333'], extensionTestsEnv: { MINMD_UI_QA: process.env.MINMD_UI_QA ?? '0' } });
