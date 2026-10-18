import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const notices = ['MinMD VS Code extension - third-party licenses', '', 'Editor components adapted from editor-minmd (MIT):', await readFile('LICENSE', 'utf8')];
for (const [folder, entry] of Object.entries(lock.packages).sort(([a], [b]) => a.localeCompare(b))) {
 if (!folder || entry.dev || entry.devOptional) continue;
 let pkg; try { pkg = JSON.parse(await readFile(path.join(folder, 'package.json'), 'utf8')); } catch { continue; }
 const files = (await readdir(folder)).filter(name => /^(licen[sc]e|copying|notice|copyright)(\.|$|-)/i.test(name));
 notices.push('\n' + '='.repeat(72), `${pkg.name}@${pkg.version}`, `License: ${typeof pkg.license === 'string' ? pkg.license : JSON.stringify(pkg.license ?? entry.license ?? 'See package notices')}`);
 for (const name of files) { try { notices.push(`\n--- ${name} ---\n` + await readFile(path.join(folder, name), 'utf8')); } catch {} }
}
await writeFile('THIRD_PARTY_LICENSES.txt', notices.join('\n'));
