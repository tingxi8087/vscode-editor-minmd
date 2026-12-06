import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { App as InkApp, ConfigProvider } from 'paper-ink';
import { IconBook2, IconCode, IconSearch, IconTypography, IconList } from 'paper-ink/icons';
import DocumentEditor from '@/components/DocumentEditor';
import DocumentSearch from '@/components/DocumentSearch';
import DocumentOutline, { editorHeadings, type OutlineHeading } from '@/components/DocumentOutline';
import type { ReaderHeading } from '@/components/MarkdownReader/render';
import MarkdownReader from '@/components/MarkdownReader';
import SlashMenu from '@/components/SlashMenu';
import SlashInsert, { type SlashInsertRequest } from '@/components/SlashInsert';
import SourceEditor, { sourceHeadings } from './components/SourceEditor';
import { EditorView } from '@codemirror/view';
import { openSearchPanel } from '@codemirror/search';
import { capturePosition, restorePosition, type ModePosition } from './lib/modePosition';
import Toolbar from './Toolbar';
import { defaultPreferences, type ViewPreferences } from '@/lib/preferences';
import { WorkspaceModel } from '@/workspace/model';
import { onDocument, onPreferences, post, request, hostAvailable } from '@/lib/bridge';
export default function App() {
  const [workspace] = useState(() => new WorkspaceModel());
  useSyncExternalStore(workspace.subscribe, workspace.snapshot);
  const [dark, setDark] = useState(document.body.classList.contains('vscode-dark') || document.body.classList.contains('vscode-high-contrast'));
  const [find, setFind] = useState(0); const [findOpen, setFindOpen] = useState(false);
  const [slash, setSlash] = useState<SlashInsertRequest | null>(null);
  const tab = workspace.active;
  const [preferences, setPreferences] = useState<ViewPreferences>(defaultPreferences);
  const preferred = useRef<ViewPreferences>(defaultPreferences);
  const outlineOpen = preferences.outlineOpen;
  const [readerOutline, setReaderOutline] = useState<{ source: string; headings: ReaderHeading[] }>({ source: '', headings: [] });
  const richHeadings = useMemo(() => editorHeadings(tab?.editor), [tab?.editor, tab?.editor?.state.doc]);
  const source = preferences.mode === 'source';
  const sourceEditor = useRef<EditorView | null>(null);
  const pane = useRef<HTMLDivElement>(null);
  const pendingPosition = useRef<ModePosition>();
  const visibleMode = source ? 'source' : tab?.reading ? 'reading' : 'document';
  useLayoutEffect(() => {
    const position = pendingPosition.current;
    pendingPosition.current = undefined;
    if (!position || !pane.current || !tab) return;
    const restore = () => {
      if (pane.current) restorePosition(position, pane.current, sourceEditor.current, tab.raw);
    };
    // CodeMirror measures its viewport after mounting. Reapply once with measured line heights.
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [visibleMode]);
  const rawHeadings = useMemo(() => source && outlineOpen && tab ? sourceHeadings(tab.raw) : [], [source, outlineOpen, tab?.raw]);
  const headings: OutlineHeading[] = source ? rawHeadings : tab?.reading ? (readerOutline.source === tab.raw ? readerOutline.headings.map(heading => ({ ...heading, key: heading.id })) : []) : richHeadings;
  const navigateHeading = (heading: OutlineHeading) => {
    if (source && sourceEditor.current && heading.position) {
      const editor = sourceEditor.current;
      const pos = editor.state.doc.line(heading.position).from;
      editor.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
      editor.focus();
    } else if (tab?.reading && heading.id) document.getElementById(heading.id)?.scrollIntoView({ block: 'start' });
    else if (tab?.editor && heading.position !== undefined) (tab.editor.view.nodeDOM(heading.position) as HTMLElement | null)?.scrollIntoView({ block: 'start' });
  };
  const applyPreferences = (next: ViewPreferences) => {
    const current = workspace.active;
    const oldMode = workspace.sourceMode ? 'source' : current?.reading ? 'reading' : 'document';
    const newMode = next.mode === 'document' && current?.unsupported ? 'reading' : next.mode;
    if (current && pane.current && oldMode !== newMode) {
      pendingPosition.current = capturePosition(pane.current, sourceEditor.current, current.raw);
    }
    preferred.current = next; setPreferences(next);
    const source = next.mode === 'source';
    if (workspace.sourceMode !== source) { setFindOpen(false); setSlash(null); }
    workspace.setSourceMode(source);
    const tab = workspace.active;
    if (tab && !source) {
      const reading = next.mode === 'reading' || !!tab.unsupported;
      if (tab.reading !== reading) { setFindOpen(false); setSlash(null); workspace.setReading(reading); }
    }
  };
  const updatePreferences = (patch: Partial<ViewPreferences>) => {
    applyPreferences({ ...preferred.current, ...patch });
    post({ type: 'preferences', patch });
  };
  const toggleOutline = () => updatePreferences({ outlineOpen: !outlineOpen });
  useEffect(() => {
    const off = onDocument(message => {
      workspace.receive(message);
      applyPreferences(message.preferences ?? preferred.current);
      if (message.anchor) requestAnimationFrame(() => requestAnimationFrame(() => workspace.navigateAnchor(message.anchor!))); 
    });
    const offPreferences = onPreferences(message => { applyPreferences(message.preferences); if (message.error) workspace.reportError(message.error); });
    post({ type: 'ready' });
    const observer = new MutationObserver(() => setDark(document.body.classList.contains('vscode-dark') || document.body.classList.contains('vscode-high-contrast')));
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => { off(); offPreferences(); observer.disconnect(); workspace.dispose(); };
  }, [workspace]);
  const search = () => { if (sourceEditor.current) { openSearchPanel(sourceEditor.current); return; } setFindOpen(true); setFind(value => value + 1); };
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.isComposing || event.keyCode === 229) return;
      const key = event.key.toLowerCase();
      if (key === 's' && !event.shiftKey && !event.altKey) { event.preventDefault(); event.stopPropagation(); void workspace.save(); }
      if (key === 'f' && !event.altKey) { event.preventDefault(); event.stopPropagation(); search(); }
    };
    window.addEventListener('keydown', handler, true); return () => window.removeEventListener('keydown', handler, true);
  }, [workspace]);
  const mode = (reading: boolean) => { setFindOpen(false); setSlash(null); updatePreferences({ mode: reading ? 'reading' : 'document' }); };
  return <ConfigProvider theme={{ token: { radius: { control: 5 }, color: { text: { primary: 'var(--vscode-editor-foreground)', secondary: 'var(--vscode-descriptionForeground)' }, surface: { page: 'var(--vscode-editor-background)', container: 'var(--vscode-editor-background)', elevated: 'var(--vscode-editorWidget-background)', muted: 'var(--vscode-sideBar-background)' }, border: { default: 'var(--vscode-panel-border)', subtle: 'var(--vscode-panel-border)' }, primary: { solid: 'var(--vscode-button-background)', onSolid: 'var(--vscode-button-foreground)', solidHover: 'var(--vscode-button-hoverBackground)' } } } }}><InkApp>
    <main className={`workspace ${dark ? 'dark' : ''}`}>
      <header className="document-header">
        <div className="mode-buttons" role="group" aria-label="Markdown 模式">
          <button aria-pressed={!tab?.reading && preferences.mode !== 'source'} disabled={!tab || (!source && !!tab.unsupported)} onClick={() => mode(false)}><IconTypography size={15} />文档</button>
          <button aria-pressed={!!tab?.reading && preferences.mode !== 'source'} disabled={!tab} onClick={() => mode(true)}><IconBook2 size={15} />阅读</button>
          <button aria-pressed={preferences.mode === 'source'} disabled={!tab} onClick={() => updatePreferences({ mode: 'source' })}><IconCode size={15} />源码</button>
        </div>
        <span className="document-name" title={tab?.name}>{tab?.name ?? 'MinMD'}{tab?.dirty ? ' · 未保存' : ''}</span>
        <button className="outline-toggle" aria-label="切换大纲" aria-controls="document-outline" aria-expanded={outlineOpen} disabled={!tab} onClick={toggleOutline}><IconList size={16} />大纲</button>
        <button className="find-button" aria-label="查找" title="查找 · ⌘/Ctrl F" disabled={!tab} onClick={search}><IconSearch size={16} /></button>
      </header>
      {workspace.error && <div className="notice-banner" role="alert"><span>{workspace.error}</span>{!workspace.conflict && <button aria-label="关闭提示" onClick={() => { workspace.error = ''; workspace.changed(); }}>×</button>}</div>}
      {workspace.conflict && <div className="conflict-actions"><button onClick={() => workspace.resolveConflict(true)}>使用当前编辑内容</button><button onClick={() => workspace.resolveConflict(false)}>载入 VS Code 内容</button><button onClick={() => void workspace.copyDraft().catch(error => workspace.reportError(error))}>复制当前内容到新文档</button></div>}
      {!source && tab?.unsupported && <div className="compatibility-note">此文档包含{tab.unsupported}，已使用阅读模式保护原文。<button onClick={() => updatePreferences({ mode: 'source' })}>打开源码修改</button></div>}
      <div className="document-body">
        {tab && outlineOpen && <DocumentOutline headings={headings} onNavigate={navigateHeading} />}
        <div className="document-pane" ref={pane}>
      {!source && tab && !tab.reading && <Toolbar workspace={workspace} />}
      {!source && findOpen && tab && !tab.reading && <DocumentSearch editor={tab.editor} openRequest={find} onClose={() => setFindOpen(false)} />}
      {tab ? <>
        {source ? <SourceEditor workspace={workspace} tab={tab} editorRef={sourceEditor} /> : tab.reading ? <MarkdownReader markdown={tab.raw} id={tab.id} base={tab.resourceBase} active dark={dark} scrollTop={tab.scrollTop}
          onScroll={top => { tab.scrollTop = top; }} onLink={href => void workspace.openLink(tab.id, href)}
          loadImage={reference => request('image', { reference })} loadEmbed={reference => request('embed', { reference })}
          onHeadings={headings => setReaderOutline({ source: tab.raw, headings })} findOpen={findOpen} findRequest={find} onCloseFind={() => setFindOpen(false)} />
          : <DocumentEditor editor={tab.editor} scrollTop={tab.scrollTop} onScroll={top => { tab.scrollTop = top; }} />}
        {!source && !tab.reading && <SlashMenu editor={tab.editor} onInsert={(kind, range) => { if (kind === 'image') void workspace.insertImages(tab.id, undefined, undefined, range); else setSlash({ id: tab.id, kind, ...range }); }} />}
      </> : <div className="loading">{hostAvailable ? '正在打开 Markdown…' : '请在 VS Code 中使用 MinMD 打开 Markdown 文件。'}</div>}
        </div>
      </div>
      <SlashInsert workspace={workspace} request={slash} onClose={() => setSlash(null)} />
      <footer className="document-footer"><span>{workspace.pending.size ? '正在同步…' : source ? '源码' : tab?.reading ? '阅读' : '所见即所得'}</span><span>Markdown · {tab?.raw.length ?? 0} 字符</span></footer>
    </main>
  </InkApp></ConfigProvider>;
}
