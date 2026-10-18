import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, access, symlink } from 'node:fs/promises';
import path from 'node:path';
import { MinmdProvider, minimalEdit } from '../extension/extension';
import { importImage, readEmbed, readImage } from '../extension/resources';
const root = path.resolve(__dirname, '..', 'artifacts', 'host-workspace');
const artifact = path.resolve(__dirname, '..', 'artifacts');
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function run() {
  const results: string[] = [];
  await mkdir(root, { recursive: true });
  const extension = vscode.extensions.getExtension('tingxi8087.vscode-editor-minmd'); assert.ok(extension); await extension.activate();
  const context = { extensionUri: extension.extensionUri } as vscode.ExtensionContext;
  const uri = vscode.Uri.file(path.join(root, '同步测试.md'));
  const raw = '\uFEFF---\r\ntitle: 测试\r\n---\r\n# 标题\r\n\r\n正文\r\n\r\n'; await writeFile(uri.fsPath, raw);
  const doc = await vscode.workspace.openTextDocument(uri); const original = doc.getText();
  let receive!: (m: any) => void; const messages: any[] = [];
  const panel: any = { webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u: vscode.Uri) => u, postMessage: async (m: any) => { messages.push(m); return true; }, onDidReceiveMessage: (callback: any) => { receive = callback; return { dispose() {} }; } }, onDidDispose: () => ({dispose(){}}) };
  new MinmdProvider(context).resolveCustomTextEditor(doc, panel);
  receive({ type: 'ready' }); await delay(50);
  assert.equal(messages.at(-1).text, original); assert.ok(panel.webview.html.includes('Content-Security-Policy')); assert.equal(doc.isDirty, false);
  await doc.save(); assert.equal(await readFile(uri.fsPath, 'utf8'), raw); results.push('打开、无修改保存保留 BOM / CRLF / Frontmatter / 末尾空行');
  const expected = original + '中文😀\r\n';
  for (const [seq, before, text] of [[1, original, original + '中'], [2, original + '中', original + '中文'], [3, original + '中文', expected]] as const) receive({ type: 'edit', seq, baseText: before, text });
  receive({ type: 'request', id: 1, method: 'save' });
  for (let i = 0; i < 100 && !messages.some(m => m.id === 1); i++) await delay(50);
  assert.equal(doc.getText(), expected); assert.equal((await readFile(uri.fsPath, 'utf8')), '\uFEFF' + expected); results.push('快速连续修改按序应用；紧接保存写入最后一次中文与 emoji 修改');
  receive({ type: 'edit', seq: 4, baseText: original, text: '过时修改' }); await delay(100);
  assert.equal(doc.getText(), expected); assert.ok(messages.some(m => m.conflict && m.seq === 4)); results.push('过时修改被拒绝，原文不被覆盖');
  await vscode.window.showTextDocument(doc); await vscode.commands.executeCommand('undo');
  assert.notEqual(doc.getText(), expected); await vscode.commands.executeCommand('redo'); assert.equal(doc.getText(), expected); results.push('原生文档撤销与重做可恢复插件修改');
  for (const [before, after] of [['A😀B', 'A😁B'], ['a\r\nb', 'a\r\nc'], ['', '你好'], ['abc', '']]) {
    const edit = minimalEdit(before, after); assert.equal(before.slice(0, edit.start) + edit.text + before.slice(edit.end), after);
  } results.push('最小文本替换覆盖 emoji / CRLF / 空文档');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  const image = await importImage(uri, { data: [...png], name: '图片 空格.png' }); assert.ok(image);
  assert.match(await readImage(uri, image.reference), /^data:image\/png;base64,/); results.push('图片导入 assets 与中文、空格相对路径读取');
  await writeFile(path.join(root, '嵌入.md'), '# 嵌入标题\n\n嵌入正文');
  assert.equal((await readEmbed(uri, './嵌入.md')).content, '# 嵌入标题\n\n嵌入正文');
  await assert.rejects(() => readEmbed(uri, 'https://example.com/a.md'));
  await assert.rejects(() => readImage(uri, 'file:///etc/passwd'));
  await assert.rejects(() => readEmbed(uri, image.reference));
  const outside = path.join(artifact, 'outside.md'); await writeFile(outside, 'outside');
  const link = path.join(root, 'symlink.md'); try { await symlink(outside, link); } catch {}
  await assert.rejects(() => readEmbed(uri, './symlink.md')); results.push('嵌入读取正确；远程、非 Markdown 与越界符号链接被拒绝');
  const ui = vscode.Uri.file(path.join(root, '文档编辑验收.md'));
  await writeFile(ui.fsPath, '# 文档编辑验收\n\n这是 **MinMD** 的测试文档。\n\n## 功能检查\n\n- 普通列表\n- 第二项\n\n- [ ] 待办任务\n\n| 名称 | 状态 |\n| --- | --- |\n| 表格编辑 | 可用 |\n\n```javascript\nconst greeting = "你好";\nconsole.log(greeting);\n```\n\n```mermaid\ngraph TD\n  A[打开文档] --> B[编辑保存]\n```\n\n![测试图片](' + image.reference + ')\n\n最后一段文字。\n');
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  await vscode.commands.executeCommand('vscode.openWith', ui, 'minmd.document');
  await writeFile(path.join(artifact, 'host-results.json'), JSON.stringify(results, null, 2));
  await writeFile(path.join(artifact, 'ui-ready.json'), JSON.stringify({ root, file: ui.fsPath }));
  console.log('HOST_TESTS_PASSED', results.length);
  if (process.env.MINMD_UI_QA === '1') {
    for (let i = 0; i < 1200; i++) {
      try { await access(path.join(artifact, 'ui-done')); return; } catch {}
      // UI checks can request authoritative TextDocument edits through this file.
      try {
        const control = JSON.parse(await readFile(path.join(artifact, 'ui-control.json'), 'utf8'));
        if (control?.command === 'external') {
          const open = await vscode.workspace.openTextDocument(ui); const edit = new vscode.WorkspaceEdit(); edit.replace(ui, new vscode.Range(0, 0, open.lineCount, 0), control.text); await vscode.workspace.applyEdit(edit);
          await writeFile(path.join(artifact, 'ui-control.json'), JSON.stringify({ done: true }));
        }
        if (control?.command === 'theme') {
          await vscode.workspace.getConfiguration('workbench').update('colorTheme', control.theme, vscode.ConfigurationTarget.Global);
          await writeFile(path.join(artifact, 'ui-control.json'), JSON.stringify({ done: true }));
        }
        if (control?.command === 'open') {
          await vscode.commands.executeCommand('vscode.openWith', ui, 'minmd.document');
          await writeFile(path.join(artifact, 'ui-control.json'), JSON.stringify({ done: true }));
        }
        if (control?.command === 'reopen') {
          await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
          await vscode.commands.executeCommand('vscode.openWith', ui, 'minmd.document');
          await writeFile(path.join(artifact, 'ui-control.json'), JSON.stringify({ done: true }));
        }
        if (control?.command === 'snapshot') {
          const open = await vscode.workspace.openTextDocument(ui); await writeFile(path.join(artifact, 'ui-control.json'), JSON.stringify({ done: true, text: open.getText(), dirty: open.isDirty }));
        }
      } catch {}
      await delay(500);
    }
    throw new Error('UI QA timed out');
  }
}
