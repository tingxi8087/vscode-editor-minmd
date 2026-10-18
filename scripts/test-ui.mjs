import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = browser.contexts()[0].pages()[0];
page.setDefaultTimeout(12_000);
const frame = page.frames().find(f => f.url().includes('vscode-webview') && f.url().includes('fake.html')) ?? page.frames().at(-1);
const results = []; const errors = [];
page.on('pageerror', error => errors.push(String(error)));
const { file } = JSON.parse(await readFile('artifacts/ui-ready.json', 'utf8'));
const delay = ms => new Promise(r => setTimeout(r, ms));
async function until(check, label, timeout = 10000) { const end = Date.now() + timeout; while (Date.now() < end) { if (await check()) return; await delay(100); } throw new Error('Timed out: ' + label); }
async function savedContains(value) { await until(async () => (await readFile(file, 'utf8')).includes(value), 'save contains ' + value); }
async function save() { await page.keyboard.press('Meta+s'); await until(async () => !(await frame.locator('.document-name').innerText()).includes('未保存'), 'clean after save'); }
async function endParagraph() { const p = frame.locator('.tiptap[contenteditable=true] > p').last(); await p.click(); await page.keyboard.press('End'); }
async function slash(query, label) {
 await endParagraph(); await page.keyboard.press('Enter'); await page.keyboard.type('/' + query);
 await frame.getByRole('option', { name: label, exact: true }).click();
}
try {
 await frame.locator('.tiptap[contenteditable=true]').waitFor();
 const original = await readFile(file, 'utf8');
 await frame.getByRole('button', { name: '阅读', exact: true }).click();
 await frame.getByRole('article', { name: 'Markdown 阅读内容' }).waitFor();
 await until(async () => await frame.locator('.reader-mermaid img').count() > 0 || await frame.locator('[data-reader-mermaid] img').count() > 0, 'reading Mermaid image');
 await frame.getByRole('button', { name: '文档', exact: true }).click();
 assert.equal(await readFile(file, 'utf8'), original); results.push('真实 Webview 打开、阅读切换无改写；阅读 Mermaid 正常');
 await frame.getByRole('button', { name: '图表', exact: true }).click();
 await until(async () => (await frame.locator('.mermaid-preview img').count()) > 0, 'rich Mermaid image');
 assert.ok(await frame.locator('.local-image img').evaluate(img => img.complete && img.naturalWidth > 0));
 results.push('文档 Mermaid 图表与本地图片真实加载');
 await endParagraph(); await page.keyboard.press('End'); await page.keyboard.type(' Runtime'); await page.keyboard.insertText('中文输入验证😀');
 await save(); await savedContains('中文输入验证😀'); results.push('真实键盘输入中文与 emoji，Cmd+S 保存落盘');
 await frame.locator('input[type=checkbox]').first().check(); await save(); await savedContains('[x]'); results.push('任务清单勾选保存');
 const rows = await frame.locator('.tiptap table tr').count();
 await frame.locator('.tiptap td').first().click({ button: 'right' });
 await frame.getByRole('menuitem', { name: '在下方插入行', exact: true }).click();
 assert.equal(await frame.locator('.tiptap table tr').count(), rows + 1); await save(); results.push('表格右键菜单增行与保存');
 await frame.getByRole('button', { name: '查找', exact: true }).click();
 await frame.getByRole('textbox', { name: '查找内容' }).fill('第二项');
 assert.match(await frame.locator('[role=status]').innerText(), /1 \/ 1/);
 await frame.getByRole('button', { name: '展开替换' }).click(); await frame.getByRole('textbox', { name: '替换内容' }).fill('替换完成');
 await frame.getByRole('button', { name: '全部替换', exact: true }).click(); await frame.getByRole('button', { name: '关闭查找' }).click(); await save(); await savedContains('替换完成');
 results.push('正文查找、计数、全部替换与保存');
 await slash('date', '日期'); await frame.getByRole('textbox', { name: '日期' }).count();
 await frame.locator('input[type=date]').fill('2026-10-18'); await frame.getByRole('button', { name: '插入', exact: true }).click(); await save(); await savedContains('2026-10-18');
 await slash('emoji', '表情'); await frame.getByRole('textbox', { name: '搜索表情' }).fill('灵感'); await frame.getByRole('button', { name: '灵感 💡', exact: true }).click(); await save(); await savedContains('💡');
 results.push('斜杠菜单日期、中文搜索表情插入与保存');
 await endParagraph(); await page.keyboard.press('Enter');
 await frame.getByRole('button', { name: '编辑链接', exact: true }).click();
 await frame.getByRole('textbox', { name: '链接文字', exact: true }).fill('链接测试');
 await frame.getByRole('textbox', { name: '链接地址', exact: true }).fill('https://example.com');
 await frame.getByRole('button', { name: '应用', exact: true }).click(); await save(); await savedContains('[链接测试](https://example.com)');
 results.push('链接弹窗插入普通 Markdown 链接');
 await endParagraph(); await page.keyboard.type('UNDO_MARK'); await frame.getByRole('button', { name: '撤销', exact: true }).click();
 assert.ok(!(await frame.locator('.tiptap').innerText()).includes('UNDO_MARK'));
 await frame.getByRole('button', { name: '重做', exact: true }).click(); assert.ok((await frame.locator('.tiptap').innerText()).includes('UNDO_MARK')); await save(); results.push('工具栏撤销、重做和后续保存');
 await frame.locator('.document-scroll').evaluate(el => { el.scrollTop = 0; }); await page.screenshot({ path: 'artifacts/vscode-document-dark.png' });
 // Apply an actual extension-host TextDocument edit to test source -> document synchronization.
 await writeFile('artifacts/ui-control.json', JSON.stringify({ command: 'external', text: '# 外部更新\n\n公式 $x^2$\n\n> [!TIP]\n> 提示内容\n\n脚注[^1]\n\n[^1]: 脚注正文\n' }));
 await frame.getByRole('article', { name: 'Markdown 阅读内容' }).waitFor();
 await frame.locator('.katex').first().waitFor(); assert.ok((await frame.locator('.compatibility-note').innerText()).includes('保护原文'));
 assert.equal(await frame.getByRole('button', { name: '文档', exact: true }).isDisabled(), true);
 await frame.getByRole('button', { name: '查找', exact: true }).click(); await frame.getByRole('textbox', { name: '查找内容' }).fill('脚注');
 assert.ok(await frame.getByRole('button', { name: '下一处' }).isEnabled()); await frame.getByRole('button', { name: '关闭查找' }).click();
 await page.screenshot({ path: 'artifacts/vscode-reading-dark.png' }); results.push('原生 TextDocument 外部修改同步；特殊语法保护、公式、提示块、脚注和阅读查找');
 await frame.getByRole('button', { name: '源码', exact: true }).click();
 await until(async () => (await page.locator('.monaco-editor .view-lines').count()) > 0, 'native source editor'); results.push('源码按钮打开原生 Markdown 编辑器');
 await writeFile('artifacts/ui-results.json', JSON.stringify({ results, errors }, null, 2));
 console.log(JSON.stringify({ results, errors }, null, 2));
} catch (error) { await page.screenshot({ path: 'artifacts/ui-failure.png' }); console.error('QA_ERROR', error); console.log('BODY', (await frame.locator('body').innerText()).slice(-4500)); process.exitCode = 1; }
await browser.close();
