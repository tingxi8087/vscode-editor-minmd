import { runTests } from '@vscode/test-electron';
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd();const run=process.env.PREFERENCE_RUN ?? 'test';await mkdir('artifacts/preferences-workspace',{recursive:true});
await build({entryPoints:['tests/preferences-host.ts'],outfile:'artifacts/preferences-host.cjs',bundle:true,platform:'node',format:'cjs',external:['vscode']});
for(const phase of (process.argv[2]?[process.argv[2]]:['initial','sourceRestart','readingRestart'])){
 await runTests({vscodeExecutablePath:'/Applications/Visual Studio Code.app/Contents/MacOS/Code',extensionDevelopmentPath:root,extensionTestsPath:path.join(root,'artifacts/preferences-host.cjs'),launchArgs:[path.join(root,'artifacts/preferences-workspace'),'--user-data-dir='+path.join(root,`artifacts/preferences-host-user-${run}`),'--extensions-dir='+path.join(root,`artifacts/preferences-host-extensions-${run}`),'--skip-welcome','--skip-release-notes','--disable-workspace-trust','--disable-updates'],extensionTestsEnv:{MINMD_PREFERENCE_PHASE:phase}});
}
