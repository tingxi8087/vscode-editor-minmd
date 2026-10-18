import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
if (!/^\d+\.\d+\.\d+(?:-[\da-zA-Z.-]+)?(?:\+[\da-zA-Z.-]+)?$/.test(version)) throw new Error('无效的插件版本号');
const directory = path.join('releases', version);
const filename = `minmd-${version}.vsix`;
await mkdir(directory, { recursive: true });
const result = spawnSync(process.execPath, ['node_modules/@vscode/vsce/vsce', 'package', '--no-dependencies', '--out', path.join(directory, filename)], { stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
const checksum = createHash('sha256').update(await readFile(path.join(directory, filename))).digest('hex');
await writeFile(path.join(directory, 'SHA256SUMS.txt'), `${checksum}  ${filename}\n`);
console.log(`发布包：${path.join(directory, filename)}`);
