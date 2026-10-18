import { chromium } from 'playwright';
import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const originalClipboard = execFileSync('pbpaste');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9334');
const page = browser.contexts()[0].pages()[0]; page.setDefaultTimeout(10000);
let frame = page.frames().at(-1);
try {
 if (!(await frame.locator('.tiptap').count())) {
  await page.keyboard.press('Meta+Shift+p'); await page.locator('.quick-input-widget input').fill('>MinMD: 使用文档编辑器打开'); await page.keyboard.press('Enter');
  for(let i=0;i<100;i++){ frame=page.frames().at(-1); if(await frame.locator('.tiptap').count())break; await new Promise(r=>setTimeout(r,100)); }
 }
 const paragraph = frame.locator('.tiptap[contenteditable=true] > p').last(); await paragraph.click();
 const marker = '快捷键测试_' + Date.now(); await page.keyboard.insertText(marker);
 assert.ok((await frame.locator('.tiptap').innerText()).includes(marker));
 await page.keyboard.press('Meta+z'); assert.ok(!(await frame.locator('.tiptap').innerText()).includes(marker));
 await page.keyboard.press('Meta+Shift+z'); assert.ok((await frame.locator('.tiptap').innerText()).includes(marker));
 await page.keyboard.press('Meta+s');
 await frame.getByRole('button', { name: '复制', exact: true }).first().click();
 for(let i=0;i<100;i++){if(execFileSync('pbpaste').toString().includes('graph TD'))break;await new Promise(r=>setTimeout(r,50));}
 assert.ok(execFileSync('pbpaste').toString().includes('graph TD'));
 await writeFile('artifacts/shortcut-results.json', JSON.stringify({ passed: true, checks: ['Cmd+Z undo', 'Cmd+Shift+Z redo', 'code block copy through VS Code clipboard API'] }, null, 2));
 console.log('KEYBOARD_AND_CLIPBOARD_PASSED');
} finally { spawnSync('pbcopy', { input: originalClipboard }); await browser.close(); }
