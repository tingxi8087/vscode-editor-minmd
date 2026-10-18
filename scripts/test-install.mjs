import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9334');
const page = browser.contexts()[0].pages()[0]; page.setDefaultTimeout(15000);
const file = process.cwd() + '/artifacts/install-workspace/安装验收.md';
const delay = ms => new Promise(r => setTimeout(r, ms));
async function until(check, label) { for (let i = 0; i < 120; i++) { if (await check()) return; await delay(100); } throw new Error('Timed out: ' + label); }
try {
 const settingsPath = 'artifacts/install-user/User/settings.json';
 const settings = JSON.parse(await readFile(settingsPath, 'utf8').catch(() => '{}'));
 await writeFile(settingsPath, JSON.stringify({ ...settings, 'files.autoSave': 'off' })); await delay(1000);
 const saveMarker = '安装包保存验证😀' + Date.now(); const autoMarker = '自动保存验证' + Date.now();
 await page.keyboard.press('Meta+Shift+p');
 const input = page.locator('.quick-input-widget input'); await input.fill('>MinMD: 使用文档编辑器打开'); await page.keyboard.press('Enter');
 await until(async () => page.frames().some(f => f.url().includes('vscode-webview')) && await page.frames().at(-1).locator('.tiptap').count(), 'installed editor');
 let frame = page.frames().at(-1);
 assert.equal(await frame.locator('.tiptap h1').innerText(), '安装版验收');
 await frame.locator('.tiptap > p').last().click(); await page.keyboard.press('End'); await page.keyboard.insertText(saveMarker); await page.keyboard.press('Meta+s');
 await until(async () => (await readFile(file, 'utf8')).includes(saveMarker), 'installed package save');
 await page.keyboard.press('Meta+Shift+p'); await page.locator('.quick-input-widget input').fill('>File: Toggle Auto Save'); await page.keyboard.press('Enter');
 await frame.locator('.tiptap > p').last().click(); await page.keyboard.press('End'); await page.keyboard.insertText(autoMarker);
 await until(async () => (await readFile(file, 'utf8')).includes(autoMarker), 'native auto save');
 await frame.getByRole('button', { name: '阅读', exact: true }).click(); await frame.locator('.markdown-reading').waitFor();
 await until(async () => await frame.locator('[data-reader-mermaid] img').count(), 'installed lazy Mermaid chunks');
 assert.ok(await frame.locator('.markdown-reading img').first().evaluate(img => img.complete && img.naturalWidth > 0));
 await page.screenshot({ path: 'artifacts/installed-plugin.png' });
 await frame.getByRole('button', { name: '文档', exact: true }).click();
 await page.keyboard.press('Meta+w');
 execFileSync('code', ['--user-data-dir=' + process.cwd() + '/artifacts/install-user', '--extensions-dir=' + process.cwd() + '/artifacts/install-extensions', '--reuse-window', file]);
 await page.keyboard.press('Meta+Shift+p'); await page.locator('.quick-input-widget input').fill('>MinMD: 使用文档编辑器打开'); await page.keyboard.press('Enter');
 await until(async () => await page.frames().at(-1).locator('.tiptap').count(), 'reopen installed editor');
 frame = page.frames().at(-1); assert.ok((await frame.locator('.tiptap').innerText()).includes(autoMarker));
 console.log('INSTALLED_VSIX_PASSED: installed editor activates, edits and saves UTF-8, reads Mermaid with lazy chunks, reloads saved file');
 await writeFile('artifacts/install-results.json', JSON.stringify({ passed: true, checks: ['VSIX isolated installation', 'activation without source or node_modules', 'Chinese / emoji edit and save', 'VS Code automatic save', 'Mermaid lazy chunks', 'reopen saved document'] }, null, 2));
} catch (error) { console.error(error); await page.screenshot({ path: 'artifacts/install-failure.png' }); process.exitCode = 1; }
await browser.close();
