import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.acquireVsCodeApi = () => ({ postMessage(message) {
      if (message.type === 'ready') queueMicrotask(() => window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'document', name: 'selection.md', base: 'file:///selection.md', text: '滚动查看', version: 1,
        dirty: false, preferences: { mode: 'source', outlineOpen: false },
      } })));
    } });
  });
  await page.goto(server.resolvedUrls.local[0]);
  const editor = page.getByRole('textbox', { name: 'Markdown 源码' });
  for (const [theme, ink, selection, inactive] of [
    ['dark', '#d4d4d4', '#264f78', '#3a3d41'],
    ['light', '#333333', '#add6ff', '#e5ebf1'],
  ]) {
    await page.evaluate(({ theme, ink, selection, inactive }) => {
      document.body.className = 'vscode-' + theme;
      for (const [name, color] of Object.entries({ foreground: ink, selectionBackground: selection, inactiveSelectionBackground: inactive })) {
        document.body.style.setProperty('--vscode-editor-' + name, color);
      }
    }, { theme, ink, selection, inactive });
    await editor.focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    const layer = page.locator('.cm-selectionBackground').first();
    await layer.waitFor();
    for (const expected of [selection, inactive]) {
      if (expected === inactive) {
        await page.getByRole('button', { name: '源码', exact: true }).focus();
        await page.locator('.cm-editor.cm-focused').waitFor({ state: 'hidden' });
      }
      const actual = await layer.evaluate(el => getComputedStyle(el).backgroundColor);
      const rgb = expected.slice(1).match(/../g).map(pair => parseInt(pair, 16));
      assert.equal(actual, 'rgb(' + rgb.join(', ') + ')', theme + ' selection');
    }
  }
  console.log('Source selection follows both focused and inactive colors in dark and light themes.');
} finally { await browser.close(); await server.close(); }
