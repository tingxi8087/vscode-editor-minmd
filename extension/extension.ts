import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { importImage, readEmbed, readImage, relativeReference, resolveReference } from './resources';
import { SharedPreferences } from './preferences';
export const viewType = 'minmd.document';
// One queue per TextDocument makes edits from multiple views deterministic.
export class MinmdProvider implements vscode.CustomTextEditorProvider {
  private anchors = new Map<string, string>();
  private views = new Map<string, Set<() => void>>();
  private queues = new Map<string, Promise<unknown>>();
  private origins = new Map<string, { client: string; seq: number }>();
  constructor(private context: vscode.ExtensionContext, private preferences?: SharedPreferences) {}
  drain = async (uri: vscode.Uri) => { await this.queues.get(uri.toString()); };
  resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel) {
    const client = randomBytes(12).toString('hex'); const key = document.uri.toString();
    panel.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview')] };
    const snapshot = () => ({ text: document.getText(), version: document.version, base: document.uri.toString(), name: path.posix.basename(document.uri.path), dirty: document.isDirty });
    let ready = false;
    const send = (extra: object = {}) => {
      const anchor = ready ? this.anchors.get(key) : undefined;
      if (anchor) this.anchors.delete(key);
      return panel.webview.postMessage({ type: 'document', ...snapshot(), ...extra, anchor });
    };
    const navigate = () => { if (ready && this.anchors.has(key)) void send(); };
    const views = this.views.get(key) ?? new Set<() => void>(); views.add(navigate); this.views.set(key, views);
    panel.webview.html = this.html(panel.webview);
    const change = vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document === document) void send({ own: this.origins.get(key)?.client === client, seq: this.origins.get(key)?.seq });
    });
    const saved = vscode.workspace.onDidSaveTextDocument(doc => { if (doc === document) void send({ saved: true }); });
    const visibilityChanged = panel.onDidChangeViewState?.(event => { if (event.webviewPanel.visible && this.preferences) void panel.webview.postMessage({ type: 'preferences', preferences: this.preferences.current() }); });
    const preferencesChanged = this.preferences?.onDidChange(preferences => { void panel.webview.postMessage({ type: 'preferences', preferences }); });
    const receiver = panel.webview.onDidReceiveMessage((message: unknown) => {
      if (!message || typeof message !== 'object') return;
      const m = message as Record<string, any>;
      if (m.type === 'ready') {
        ready = true; void send(this.preferences ? { preferences: this.preferences.current() } : {});
        if (this.preferences) void this.preferences.update({}).catch(error => panel.webview.postMessage({ type: 'preferences', preferences: this.preferences!.current(), error: String(error) }));
        return;
      }
      if (m.type === 'preferences' && m.patch && this.preferences) {
        void this.preferences.update({ ...(m.patch.mode !== undefined ? { mode: m.patch.mode } : {}), ...(m.patch.outlineOpen !== undefined ? { outlineOpen: m.patch.outlineOpen } : {}) }).catch(error => panel.webview.postMessage({ type: 'preferences', preferences: this.preferences!.current(), error: String(error) }));
        return;
      }
      if (m.type === 'edit' && typeof m.text === 'string' && typeof m.baseText === 'string' && Number.isSafeInteger(m.seq)) {
        const queued = (this.queues.get(key) ?? Promise.resolve()).then(async () => {
          if (document.isClosed) return;
          if (m.baseText !== document.getText()) { await send({ conflict: true, seq: m.seq }); return; }
          if (m.text === m.baseText) { await send({ own: true, seq: m.seq }); return; }
          const { start, end, text } = minimalEdit(m.baseText, m.text);
          const edit = new vscode.WorkspaceEdit(); edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text);
          this.origins.set(key, { client, seq: m.seq });
          try {
            const ok = await vscode.workspace.applyEdit(edit);
            await send(ok ? { own: true, seq: m.seq } : { conflict: true, seq: m.seq, error: 'VS Code 无法应用修改，请保留本地内容后重试' });
          } finally { this.origins.delete(key); }
        }).catch(error => send({ conflict: true, error: String(error), seq: m.seq }));
        this.queues.set(key, queued); void queued.finally(() => { if (this.queues.get(key) === queued) this.queues.delete(key); }); return;
      }
      if (m.type === 'request' && typeof m.id === 'number' && typeof m.method === 'string') {
        void (async () => {
          try {
            // Save / reopen must observe every preceding edit message.
            await this.queues.get(key);
            const value = await this.request(document, m.method, m.args ?? {});
            await panel.webview.postMessage({ type: 'response', id: m.id, value });
          } catch (error) { await panel.webview.postMessage({ type: 'response', id: m.id, error: String(error) }); }
        })();
      }
    });
    panel.onDidDispose(() => { change.dispose(); saved.dispose(); receiver.dispose(); preferencesChanged?.dispose(); visibilityChanged?.dispose(); views.delete(navigate); if (!views.size) this.views.delete(key); });
  }
  private async request(document: vscode.TextDocument, method: string, args: Record<string, any>) {
    switch (method) {
      case 'save': return document.save();
      case 'source':
        if (this.preferences) { await this.preferences.update({ mode: 'source' }); return; }
        return vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
      case 'image': return readImage(document.uri, String(args.reference));
      case 'embed': return readEmbed(document.uri, String(args.reference));
      case 'importImage':
        if (args.data && (!Array.isArray(args.data) || args.data.length > 20 * 1024 * 1024 || !args.data.every((n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 255))) throw new Error('图片数据无效');
        return importImage(document.uri, args);
      case 'reference': {
        const selected = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { Markdown: ['md', 'markdown'] } });
        return selected?.[0] ? { reference: relativeReference(document.uri, selected[0]), name: path.posix.basename(selected[0].path) } : null;
      }
      case 'link': {
        const uri = resolveReference(document.uri, String(args.reference));
        if (uri.scheme === 'http' || uri.scheme === 'https') return vscode.env.openExternal(uri);
        if (uri.scheme !== document.uri.scheme || uri.authority !== document.uri.authority) throw new Error('不支持此链接类型');
        const resource = uri.with({ fragment: '' });
        if (uri.fragment) this.anchors.set(resource.toString(), uri.fragment);
        if (this.preferences && /\.(md|markdown)$/i.test(resource.path)) await this.preferences.open(resource);
        else await vscode.commands.executeCommand('vscode.openWith', resource, /\.(md|markdown)$/i.test(resource.path) ? viewType : 'default');
        this.views.get(resource.toString())?.forEach(navigate => navigate()); return null;
      }
      case 'clipboard': return vscode.env.clipboard.writeText(String(args.text));
      case 'copyDraft': { const draft = await vscode.workspace.openTextDocument({ language: 'markdown', content: String(args.text) }); return vscode.window.showTextDocument(draft).then(() => true); }
      default: throw new Error('未知操作');
    }
  }
  private html(webview: vscode.Webview) {
    const root = vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview');
    const uri = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(root, file)).toString();
    const nonce = randomBytes(18).toString('base64');
    const built = readFileSync(vscode.Uri.joinPath(root, 'index.html').fsPath, 'utf8');
    const css = [...built.matchAll(/href="\.\/([^\"]+\.css)"/g)].map(match => `<link rel="stylesheet" href="${uri(match[1])}">`).join('');
    return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} https: http: data: blob:; font-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src ${webview.cspSource} 'nonce-${nonce}'; connect-src ${webview.cspSource};">${css}</head><body><div id="root"></div><script nonce="${nonce}" type="module" src="${uri('main.js')}"></script></body></html>`;
  }
}
export function minimalEdit(before: string, after: string) {
  let start = 0; while (start < before.length && start < after.length && before[start] === after[start]) start++;
  // Never split a UTF-16 surrogate pair or CRLF at the edit boundary.
  if (start && (/[\uD800-\uDBFF]/.test(before[start - 1]) || (before[start - 1] === '\r' && before[start] === '\n'))) start--;
  let end = before.length; let next = after.length;
  while (end > start && next > start && before[end - 1] === after[next - 1]) { end--; next--; }
  if (end < before.length && (/[\uDC00-\uDFFF]/.test(before[end]) || (before[end - 1] === '\r' && before[end] === '\n'))) { end++; next++; }
  return { start, end, text: after.slice(start, next) };
}
export function activate(context: vscode.ExtensionContext) {
  let provider: MinmdProvider;
  const preferences = new SharedPreferences(uri => provider?.drain(uri) ?? Promise.resolve());
  provider = new MinmdProvider(context, preferences);
  context.subscriptions.push(preferences, vscode.window.registerCustomEditorProvider(viewType, provider, { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: true }));
  context.subscriptions.push(vscode.commands.registerCommand('minmd.open', (uri?: vscode.Uri) => {
    const target = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (target) return preferences.open(target);
    return vscode.window.showInformationMessage('请先打开一个 Markdown 文件');
  }));
  for (const mode of ['document', 'reading', 'source'] as const) {
    context.subscriptions.push(vscode.commands.registerCommand(`minmd.${mode}`, async () => { await preferences.update({ mode }); }));
  }
  context.subscriptions.push(vscode.commands.registerCommand('minmd.chooseMode', () => preferences.chooseMode()));
  context.subscriptions.push(vscode.commands.registerCommand('minmd.toggleOutline', () => preferences.update({ outlineOpen: !preferences.current().outlineOpen })));
}
