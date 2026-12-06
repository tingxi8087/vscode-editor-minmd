import { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { editorExtensions } from '@/components/DocumentEditor/extensions';
import { packMarkdown, unpackMarkdown, unsupportedMarkdown } from '@/lib/markdown';
import { post, request, type DocumentMessage } from '@/lib/bridge';
import { validLink } from '@/lib/resources';
export class WorkspaceModel {
  tabs: DocumentTab[] = [];
  activeId: string | null = null;
  busy = false; closing = false; sourceMode = false; error = ''; conflict: DocumentMessage | null = null;
  private sourceBasis = '';
  pending = new Set<number>(); private sequence = 0; private revision = 0; private hostVersion = -1;
  private listeners = new Set<() => void>(); private disposed = false;
  subscribe = (callback: () => void) => { this.listeners.add(callback); return () => { this.listeners.delete(callback); }; };
  snapshot = () => this.revision;
  get active() { return this.tabs[0] ?? null; }
  changed() {
    const tab = this.active; tab?.editor?.setEditable(!tab.reading && !this.busy && !this.conflict && !this.sourceMode, false);
    this.revision++; this.listeners.forEach(callback => callback());
  }
  reportError(error: unknown) { this.error = String(error); this.changed(); }
  receive(message: DocumentMessage) {
    if (this.disposed || message.version < this.hostVersion) return;
    this.hostVersion = message.version;
    if (message.own && message.seq) {
      this.pending.delete(message.seq);
      if (this.active && !this.pending.size && this.active.raw === message.text) this.active.dirty = message.dirty;
      this.changed(); return;
    }
    const tab = this.active;
    if (this.conflict || message.conflict || (tab && this.pending.size && tab.raw !== message.text)) {
      if (message.seq) this.pending.delete(message.seq);
      this.conflict = message; this.error = message.error ?? '文档已在其他位置修改。当前编辑已保留，请选择要继续使用的内容。'; this.changed(); return;
    }
    if (tab && message.text === tab.raw) { tab.dirty = message.dirty; this.changed(); return; }
    this.load(message);
  }
  private load(message: DocumentMessage) {
    const reading = this.active?.reading ?? false; const scrollTop = this.active?.scrollTop ?? 0;
    this.active?.editor?.destroy();
    const envelope = unpackMarkdown(message.text); const unsupported = unsupportedMarkdown(envelope.body);
    const tab: DocumentTab = { id: 'document', path: message.base, resourceBase: message.base, mode: 'document', editor: null, raw: message.text, dirty: message.dirty, name: message.name, reading: unsupported ? true : reading, scrollTop, unsupported, envelope, basis: '', basisText: message.text };
    if (this.sourceMode) this.sourceBasis = tab.raw;
    this.tabs = [tab]; this.activeId = tab.id;
    if (!unsupported) {
      tab.editor = new Editor({
        extensions: editorExtensions({ image: src => /^https?:/i.test(src) ? Promise.resolve(src) : request('image', { reference: src }) }),
        content: envelope.body, contentType: 'markdown', editable: !tab.reading,
        editorProps: {
          attributes: { 'aria-label': 'Markdown 文档编辑内容', role: 'textbox', 'aria-multiline': 'true' },
          handlePaste: (_view, event) => {
            const images = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));
            if (!images.length || !tab.editor?.isEditable) return false;
            event.preventDefault(); void this.insertImages(tab.id, images); return true;
          },
          handleDrop: (view, event, _slice, moved) => {
            const images = Array.from(event.dataTransfer?.files ?? []).filter(file => file.type.startsWith('image/'));
            const paths = (event.dataTransfer?.getData('text/uri-list') ?? '').split(/\r?\n/).filter(value => /^(file|vscode-remote):/i.test(value) && /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(value));
            if (moved || (!images.length && !paths.length) || !tab.editor?.isEditable) return false;
            event.preventDefault(); const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
            if (pos !== undefined) tab.editor.commands.setTextSelection(pos);
            void this.insertImages(tab.id, images.length ? images : undefined, paths); return true;
          },
          handleDOMEvents: { click: (_view, event) => {
            const anchor = (event.target as Element)?.closest('a'); if (!anchor) return false;
            event.preventDefault(); if (event.metaKey || event.ctrlKey) void this.openLink(tab.id, anchor.getAttribute('href') ?? ''); return true;
          } },
        },
        onUpdate: ({ editor }) => {
          const text = JSON.stringify(editor.getJSON()) === tab.basis ? tab.basisText : packMarkdown(editor.getMarkdown(), tab.envelope);
          this.submit(text); this.changed();
        },
        onSelectionUpdate: () => this.changed(),
      });
      tab.editor.view.dispatch(tab.editor.state.tr.setMeta('preventUpdate', true).setMeta('addToHistory', false));
      tab.basis = JSON.stringify(tab.editor.getJSON());
    }
    this.changed();
  }
  setSourceMode(source: boolean) {
    if (source === this.sourceMode) return;
    this.sourceMode = source;
    const tab = this.active;
    if (source && tab) this.sourceBasis = tab.raw;
    if (!source && tab && tab.raw !== this.sourceBasis) {
      this.load({ type: 'document', text: tab.raw, base: tab.resourceBase, name: tab.name, dirty: tab.dirty, version: this.hostVersion });
    } else this.changed();
  }
  editSource(text: string) {
    if (!this.sourceMode || this.conflict) return;
    this.submit(text);
    this.changed();
  }
  private submit(text: string) {
    const tab = this.active; if (!tab || text === tab.raw || this.conflict) return;
    const baseText = tab.raw; tab.raw = text; tab.dirty = true;
    const seq = ++this.sequence; this.pending.add(seq); post({ type: 'edit', text, baseText, seq });
  }
  resolveConflict(local: boolean) {
    const remote = this.conflict; const tab = this.active; if (!remote || !tab) return;
    const text = tab.raw; this.conflict = null; this.error = ''; this.pending.clear();
    if (local) { tab.raw = remote.text; this.submit(text); this.changed(); }
    else this.load(remote);
  }
  async copyDraft() { if (this.active) await request('copyDraft', { text: this.active.raw }); }
  setReading(reading: boolean) {
    const tab = this.active; if (!tab) return;
    if (!reading && tab.unsupported) { this.reportError(`${tab.unsupported}暂不支持文档编辑，可继续阅读或打开源码修改。`); return; }
    tab.reading = reading; this.changed();
  }
  async save() { if (this.conflict) { this.reportError('请先处理内容冲突，再保存'); return; } try { if (!await request('save')) this.reportError('未完成保存，请在 VS Code 中检查文件状态'); } catch (error) { this.reportError(error); } }
  async source() { try { await request('source'); } catch (error) { this.reportError(error); } }
  async insertImages(id: string, images?: File[], paths?: string[], replace?: { from: number; to: number }) {
    const tab = this.active; const editor = tab?.editor;
    if (tab?.id !== id || !editor?.isEditable || this.busy) return;
    const originalDoc = editor.state.doc; const position = replace ?? editor.state.selection.from;
    this.busy = true; this.changed();
    try {
      const nodes = [];
      for (const image of images?.length ? images : paths?.length ? paths : [undefined]) {
        if (image instanceof File && image.size > 20 * 1024 * 1024) throw new Error('图片不能超过 20 MB');
        const result = await request<{ reference: string; name: string } | null>('importImage', image instanceof File ? { data: Array.from(new Uint8Array(await image.arrayBuffer())), name: image.name } : typeof image === 'string' ? { source: image } : {});
        if (result) nodes.push({ type: 'image', attrs: { src: result.reference, alt: result.name } });
      }
      if (this.conflict || editor.isDestroyed || this.active !== tab || editor.state.doc !== originalDoc) throw new Error('文档已改变，请重新插入图片');
      if (nodes.length) editor.chain().focus().command(({ tr }) => { closeHistory(tr); return true; }).insertContentAt(position, nodes).run();
    } catch (error) { this.reportError(error); }
    finally { this.busy = false; this.changed(); }
  }
  async openLink(id: string, href: string) {
    if (this.active?.id !== id) return;
    if (!validLink(href)) { this.reportError('链接地址不可用'); return; }
    if (href.startsWith('#')) { this.navigateAnchor(href.slice(1)); return; }
    try { await request('link', { reference: href }); } catch (error) { this.reportError(error); }
  }
  navigateAnchor(anchor: string) {
    let decoded: string; try { decoded = decodeURIComponent(anchor); } catch { this.reportError('无效的标题锚点'); return; }
    const tab = this.active; if (!tab) return;
    if (tab.reading) { document.getElementById(`${tab.id}-${decoded}`)?.scrollIntoView({ block: 'start' }); return; }
    const slug = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}_\-\s]/gu, '').replace(/\s/g, '-');
    let found = false; const counts = new Map<string, number>();
    tab.editor?.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'heading') return;
      const base = slug(node.textContent); const count = counts.get(base) ?? 0; counts.set(base, count + 1);
      if (!found && (count ? `${base}-${count}` : base) === decoded) { found = true; (tab.editor?.view.nodeDOM(pos) as HTMLElement)?.scrollIntoView({ block: 'start' }); }
    });
  }
  dispose() { this.disposed = true; this.active?.editor?.destroy(); this.listeners.clear(); }
}
export interface DocumentTab {
  id: string; path: string; resourceBase: string; mode: 'document'; editor: Editor | null; raw: string; name: string; reading: boolean; dirty: boolean; scrollTop: number; unsupported: string | null; envelope: ReturnType<typeof unpackMarkdown>; basis: string; basisText: string;
}
