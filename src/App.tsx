import { useEffect, useState, useSyncExternalStore } from 'react';
import { App as InkApp, ConfigProvider } from 'paper-ink';
import { IconBook2, IconCode, IconSearch, IconTypography } from 'paper-ink/icons';
import DocumentEditor from '@/components/DocumentEditor';
import DocumentSearch from '@/components/DocumentSearch';
import MarkdownReader from '@/components/MarkdownReader';
import SlashMenu from '@/components/SlashMenu';
import SlashInsert, { type SlashInsertRequest } from '@/components/SlashInsert';
import Toolbar from './Toolbar';
import { WorkspaceModel } from '@/workspace/model';
import { onDocument, post, request, viewState, hostAvailable } from '@/lib/bridge';
export default function App() {
  const [workspace] = useState(() => new WorkspaceModel());
  useSyncExternalStore(workspace.subscribe, workspace.snapshot);
  const [dark, setDark] = useState(document.body.classList.contains('vscode-dark') || document.body.classList.contains('vscode-high-contrast'));
  const [find, setFind] = useState(0); const [findOpen, setFindOpen] = useState(false);
  const [slash, setSlash] = useState<SlashInsertRequest | null>(null);
  const tab = workspace.active;
  useEffect(() => {
    const off = onDocument(message => {
      const first = !workspace.active; workspace.receive(message);
      if (first && viewState.get()?.reading) workspace.setReading(true);
      if (message.anchor) requestAnimationFrame(() => requestAnimationFrame(() => workspace.navigateAnchor(message.anchor!))); 
    }); post({ type: 'ready' });
    const observer = new MutationObserver(() => setDark(document.body.classList.contains('vscode-dark') || document.body.classList.contains('vscode-high-contrast')));
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => { off(); observer.disconnect(); workspace.dispose(); };
  }, [workspace]);
  const search = () => { setFindOpen(true); setFind(value => value + 1); };
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.isComposing || event.keyCode === 229) return;
      const key = event.key.toLowerCase();
      if (key === 's' && !event.shiftKey && !event.altKey) { event.preventDefault(); event.stopPropagation(); void workspace.save(); }
      if (key === 'f' && !event.altKey) { event.preventDefault(); event.stopPropagation(); search(); }
    };
    window.addEventListener('keydown', handler, true); return () => window.removeEventListener('keydown', handler, true);
  }, [workspace]);
  const mode = (reading: boolean) => { setFindOpen(false); setSlash(null); workspace.setReading(reading); viewState.set({ reading: workspace.active?.reading }); };
  return <ConfigProvider theme={{ token: { radius: { control: 5 }, color: { text: { primary: 'var(--vscode-editor-foreground)', secondary: 'var(--vscode-descriptionForeground)' }, surface: { page: 'var(--vscode-editor-background)', container: 'var(--vscode-editor-background)', elevated: 'var(--vscode-editorWidget-background)', muted: 'var(--vscode-sideBar-background)' }, border: { default: 'var(--vscode-panel-border)', subtle: 'var(--vscode-panel-border)' }, primary: { solid: 'var(--vscode-button-background)', onSolid: 'var(--vscode-button-foreground)', solidHover: 'var(--vscode-button-hoverBackground)' } } } }}><InkApp>
    <main className={`workspace ${dark ? 'dark' : ''}`}>
      <header className="document-header">
        <div className="mode-buttons" role="group" aria-label="Markdown 模式">
          <button aria-pressed={!tab?.reading} disabled={!tab || !!tab.unsupported} onClick={() => mode(false)}><IconTypography size={15} />文档</button>
          <button aria-pressed={!!tab?.reading} disabled={!tab} onClick={() => mode(true)}><IconBook2 size={15} />阅读</button>
          <button disabled={!tab} onClick={() => void workspace.source()}><IconCode size={15} />源码</button>
        </div>
        <span className="document-name" title={tab?.name}>{tab?.name ?? 'MinMD'}{tab?.dirty ? ' · 未保存' : ''}</span>
        <button className="find-button" aria-label="查找" title="查找 · ⌘/Ctrl F" disabled={!tab} onClick={search}><IconSearch size={16} /></button>
      </header>
      {workspace.error && <div className="notice-banner" role="alert"><span>{workspace.error}</span>{!workspace.conflict && <button aria-label="关闭提示" onClick={() => { workspace.error = ''; workspace.changed(); }}>×</button>}</div>}
      {workspace.conflict && <div className="conflict-actions"><button onClick={() => workspace.resolveConflict(true)}>使用当前编辑内容</button><button onClick={() => workspace.resolveConflict(false)}>载入 VS Code 内容</button><button onClick={() => void workspace.copyDraft().catch(error => workspace.reportError(error))}>复制当前内容到新文档</button></div>}
      {tab?.unsupported && <div className="compatibility-note">此文档包含{tab.unsupported}，已使用阅读模式保护原文。<button onClick={() => void workspace.source()}>打开源码修改</button></div>}
      {tab && !tab.reading && <Toolbar workspace={workspace} />}
      {findOpen && tab && !tab.reading && <DocumentSearch editor={tab.editor} openRequest={find} onClose={() => setFindOpen(false)} />}
      {tab ? <>
        {tab.reading ? <MarkdownReader markdown={tab.raw} id={tab.id} base={tab.resourceBase} active dark={dark} scrollTop={tab.scrollTop}
          onScroll={top => { tab.scrollTop = top; }} onLink={href => void workspace.openLink(tab.id, href)}
          loadImage={reference => request('image', { reference })} loadEmbed={reference => request('embed', { reference })}
          onHeadings={() => {}} findOpen={findOpen} findRequest={find} onCloseFind={() => setFindOpen(false)} />
          : <DocumentEditor editor={tab.editor} scrollTop={tab.scrollTop} onScroll={top => { tab.scrollTop = top; }} />}
        {!tab.reading && <SlashMenu editor={tab.editor} onInsert={(kind, range) => { if (kind === 'image') void workspace.insertImages(tab.id, undefined, undefined, range); else setSlash({ id: tab.id, kind, ...range }); }} />}
      </> : <div className="loading">{hostAvailable ? '正在打开 Markdown…' : '请在 VS Code 中使用 MinMD 打开 Markdown 文件。'}</div>}
      <SlashInsert workspace={workspace} request={slash} onClose={() => setSlash(null)} />
      <footer className="document-footer"><span>{workspace.pending.size ? '正在同步…' : tab?.reading ? '阅读' : '所见即所得'}</span><span>Markdown · {tab?.raw.length ?? 0} 字符</span></footer>
    </main>
  </InkApp></ConfigProvider>;
}
