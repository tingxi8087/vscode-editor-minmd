import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = browser.contexts()[0].pages()[0]; page.setDefaultTimeout(12000);
const results = [];
const delay = ms => new Promise(r => setTimeout(r, ms));
async function until(check, label) { for (let i = 0; i < 100; i++) { if (await check()) return; await delay(100); } throw new Error('Timed out: ' + label); }
async function control(command, fields = {}) { await writeFile('artifacts/ui-control.json', JSON.stringify({ command, ...fields })); await until(async () => JSON.parse(await readFile('artifacts/ui-control.json', 'utf8')).done, command); }
function frame() { return page.frames().at(-1); }
try {
 const { file } = JSON.parse(await readFile('artifacts/ui-ready.json', 'utf8'));
 await control('theme', { theme: 'Default Light Modern' });
 await until(async () => await frame().locator('.workspace:not(.dark)').count(), 'light theme');
 await page.screenshot({ path: 'artifacts/vscode-document-light.png' });
 // Paste and drop real File payloads through the browser events handled by ProseMirror.
 const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
 await frame().locator('.tiptap').evaluate((el, png) => {
   el.focus(); const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], '粘贴图片.png', { type: 'image/png' })); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
 }, png);
 await until(async () => await frame().locator('.local-image img').count() === 2, 'pasted image');
 await frame().locator('.tiptap > p').last().evaluate((el, png) => {
   const rect = el.getBoundingClientRect(); const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], '拖入图片.png', { type: 'image/png' })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true, clientX: rect.x + 10, clientY: rect.y + 10 }));
 }, png);
 await until(async () => await frame().locator('.local-image img').count() === 3, 'dropped image');
 await page.keyboard.press('Meta+s');
 await until(async () => (await readFile(file, 'utf8')).includes('%E6%8B%96%E5%85%A5%E5%9B%BE%E7%89%87') || (await readFile(file, 'utf8')).includes('拖入图片'), 'image save');
 assert.ok(await frame().locator('.local-image img').evaluateAll(images => images.every(img => img.complete && img.naturalWidth > 0)));
 results.push('浅色主题实际渲染；粘贴和拖入 File 图片保存到 assets，三个图片均真实加载');
 await control('reopen');
 await frame().locator('.tiptap').waitFor(); await until(async () => await frame().locator('.local-image img').count() === 3, 'reopened images');
 results.push('关闭重开文档恢复已保存内容与本地图片');
 await frame().getByRole('button', { name: '阅读', exact: true }).click();
 await frame().locator('.markdown-reading').waitFor(); await page.screenshot({ path: 'artifacts/vscode-reading-light.png' });
 await control('theme', { theme: 'Default Dark Modern' });
 await until(async () => await frame().locator('.workspace.dark').count(), 'dark theme');
 results.push('同一文档运行时切换浅色与深色主题，阅读功能保留');
 // Switch back to rich mode and exercise composition events with real input.
 await frame().getByRole('button', { name: '文档', exact: true }).click();
 const p = frame().locator('.tiptap > p').last(); await p.click(); await page.keyboard.press('End');
 await frame().locator('.tiptap').dispatchEvent('compositionstart', { data: '' }); await page.keyboard.insertText('组合输入完成'); await frame().locator('.tiptap').dispatchEvent('compositionend', { data: '组合输入完成' }); await page.keyboard.press('Meta+s');
 await until(async () => (await readFile(file, 'utf8')).includes('组合输入完成'), 'composition save'); results.push('输入法组合事件期间输入后可正常保存');
 await writeFile('artifacts/ui-extra-results.json', JSON.stringify(results, null, 2)); console.log(results);
} catch (error) { console.error(error); await page.screenshot({ path: 'artifacts/ui-extra-failure.png' }); process.exitCode = 1; }
await browser.close();
