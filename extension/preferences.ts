import * as vscode from 'vscode';
import { defaultPreferences, isMarkdownMode, type MarkdownMode, type ViewPreferences } from '../src/lib/preferences';
const customView = 'minmd.document';
export function markdownUri(tab: vscode.Tab | undefined): vscode.Uri | undefined {
  const input = tab?.input;
  const uri = input instanceof vscode.TabInputText ? input.uri : input instanceof vscode.TabInputCustom && input.viewType === customView ? input.uri : undefined;
  return uri && (/\.(md|markdown)$/i.test(uri.path) || (uri.scheme === 'untitled' && vscode.workspace.textDocuments.some(doc => doc.uri.toString() === uri.toString() && doc.languageId === 'markdown'))) ? uri : undefined;
}

/** User-level configuration is shared by files, windows and subsequent sessions. */
export class SharedPreferences implements vscode.Disposable {
  private emitter = new vscode.EventEmitter<ViewPreferences>();
  readonly onDidChange = this.emitter.event;
  private disposables: vscode.Disposable[] = [];
  private writes: Promise<unknown> = Promise.resolve();
  private routing: Promise<void> = Promise.resolve();
  private timer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  private status: vscode.StatusBarItem;
  constructor(private drain: (uri: vscode.Uri) => Promise<unknown>) {
    this.status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 110);
    this.status.command = 'minmd.chooseMode';
    this.disposables.push(this.status, this.emitter,
      vscode.workspace.onDidChangeConfiguration(event => {
        if (!event.affectsConfiguration('minmd')) return;
        this.emitter.fire(this.current()); this.updateStatus(); this.schedule();
      }),
      vscode.window.tabGroups.onDidChangeTabs(() => { this.updateStatus(); this.schedule(); }),
      vscode.window.tabGroups.onDidChangeTabGroups(() => { this.updateStatus(); this.schedule(); }),
      vscode.window.onDidChangeActiveTextEditor(() => { this.updateStatus(); this.schedule(); }),
    );
    this.updateStatus(); this.schedule();
  }
  current(): ViewPreferences {
    const config = vscode.workspace.getConfiguration('minmd');
    const mode = config.get('mode');
    return { mode: isMarkdownMode(mode) ? mode : defaultPreferences.mode, outlineOpen: config.get<boolean>('outlineOpen', defaultPreferences.outlineOpen) };
  }
  private enabled() {
    const config = vscode.workspace.getConfiguration('minmd');
    return config.inspect('mode')?.globalValue !== undefined || config.inspect('outlineOpen')?.globalValue !== undefined;
  }
  update(patch: Partial<ViewPreferences>) {
    if (patch.mode !== undefined && !isMarkdownMode(patch.mode)) return Promise.reject(new Error('无效的 Markdown 模式'));
    if (patch.outlineOpen !== undefined && typeof patch.outlineOpen !== 'boolean') return Promise.reject(new Error('无效的大纲状态'));
    const operation = this.writes.then(async () => {
      const config = vscode.workspace.getConfiguration('minmd');
      // A first explicit MinMD action enables following the remembered mode on new tabs.
      if (patch.mode !== undefined || !this.enabled()) await config.update('mode', patch.mode ?? this.current().mode, vscode.ConfigurationTarget.Global);
      if (patch.outlineOpen !== undefined) await config.update('outlineOpen', patch.outlineOpen, vscode.ConfigurationTarget.Global);
      const preferences = this.current(); this.emitter.fire(preferences); this.updateStatus(); this.schedule(); return preferences;
    });
    this.writes = operation.catch(() => {}); return operation;
  }
  async open(uri: vscode.Uri) {
    await this.update({});
    await this.drain(uri);
    const operation = this.routing.then(async () => {
      const group = vscode.window.tabGroups.activeTabGroup, tab = group.activeTab;
      const mode = this.current().mode;
      if (tab && markdownUri(tab)?.toString() === uri.toString() && (tab.input instanceof vscode.TabInputCustom) !== (mode !== 'source')) await this.replaceTab(group, tab, mode);
      else await vscode.commands.executeCommand('vscode.openWith', uri, mode === 'source' ? 'default' : customView);
    });
    this.routing = operation.catch(() => {}); return operation;
  }

  async chooseMode() {
    const names: Record<MarkdownMode, string> = { document: '文档', reading: '阅读', source: '源码' };
    const current = this.current().mode;
    const selected = await vscode.window.showQuickPick((['document', 'reading', 'source'] as const).map(mode => ({ label: names[mode], description: mode === current ? '当前模式' : undefined, mode })), { title: 'MinMD：统一 Markdown 模式', placeHolder: '所有 MinMD 文件跟随此选择' });
    if (selected) await this.update({ mode: selected.mode });
  }
  private updateStatus() {
    const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
    if (!markdownUri(tab) || !this.enabled()) { this.status.hide(); return; }
    const mode = this.current().mode;
    this.status.text = mode === 'source' ? '$(code) MinMD: 源码' : mode === 'reading' ? '$(book) MinMD: 阅读' : '$(edit) MinMD: 文档';
    this.status.tooltip = '切换所有 Markdown 文件的模式（自动记忆）'; this.status.show();
  }
  private schedule() {
    if (this.disposed || !this.enabled()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.routing = this.routing.then(() => this.routeVisibleTabs()).catch(error => { void vscode.window.showErrorMessage(`MinMD 模式切换失败：${String(error)}`); });
    }, 60);
  }
  private async routeVisibleTabs() {
    if (this.disposed) return;
    // Hidden tabs follow when shown; every visible group follows without focusing another group.
    for (const group of vscode.window.tabGroups.all) {
      const tab = group.activeTab, uri = markdownUri(tab);
      if (!tab || !uri) continue;
      const mode = this.current().mode;
      const custom = tab.input instanceof vscode.TabInputCustom;
      if (custom === (mode !== 'source')) continue;
      await this.drain(uri);
      if (this.disposed || group.activeTab !== tab || this.current().mode !== mode) continue;
      await this.replaceTab(group, tab, mode);
    }
  }
  private async focusGroup(group: vscode.TabGroup) {
    const ordinal = ['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth'][group.viewColumn - 1];
    if (!ordinal) throw new Error('当前编辑器分组无法切换模式');
    await vscode.commands.executeCommand(`workbench.action.focus${ordinal}EditorGroup`);
  }
  private async replaceTab(group: vscode.TabGroup, tab: vscode.Tab, mode: MarkdownMode) {
    const focusedGroup = vscode.window.tabGroups.activeTabGroup, focusedTab = focusedGroup.activeTab;
    try {
      if (focusedGroup !== group) await this.focusGroup(group);
      if (group.activeTab !== tab || this.current().mode !== mode) return;
      // The built-in Reopen With action transfers the dirty TextDocument. Closing a
      // CustomTextEditor tab ourselves can soft-revert it, even with a native tab open.
      await vscode.commands.executeCommand('reopenActiveEditorWith', mode === 'source' ? 'default' : customView);
    } finally {
      if (focusedGroup !== group && focusedGroup.activeTab === focusedTab && vscode.window.tabGroups.activeTabGroup === group) await this.focusGroup(focusedGroup);
    }
  }

  dispose() { this.disposed = true; clearTimeout(this.timer); this.disposables.forEach(disposable => disposable.dispose()); }
}
