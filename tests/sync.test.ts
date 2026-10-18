// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceModel } from '../src/workspace/model';
import { post, request, type DocumentMessage } from '../src/lib/bridge';
vi.mock('../src/lib/bridge', () => ({ post: vi.fn(), request: vi.fn(async () => true) }));
const models: WorkspaceModel[] = [];
const message = (text: string, version = 1): DocumentMessage => ({ type: 'document', text, version, base: 'file:///notes/test.md', name: 'test.md', dirty: false });
function setup(raw = '# 标题\n\n正文\n') { const m = new WorkspaceModel(); models.push(m); m.receive(message(raw)); return m; }
afterEach(() => { models.splice(0).forEach(m => m.dispose()); vi.clearAllMocks(); });
describe('VS Code document bridge', () => {
  it('keeps clean opening, reading and mode switches byte-for-byte unchanged', () => {
    const raw = '\uFEFF---\r\ntitle: test\r\n---\r\n# 标题\r\n\r\n正文\r\n\r\n';
    const m = setup(raw); m.setReading(true); m.setReading(false);
    expect(m.active!.raw).toBe(raw); expect(post).not.toHaveBeenCalled();
  });
  it('submits every rapid edit in order, acknowledges without resetting selection or history', () => {
    const m = setup(); const editor = m.active!.editor!; const original = m.active!.raw;
    editor.commands.insertContent('一'); editor.commands.insertContent('二'); editor.commands.insertContent('三');
    const edits = vi.mocked(post).mock.calls.map(call => call[0] as any);
    expect(edits).toHaveLength(3); expect(edits[0].baseText).toBe(original);
    expect(edits[1].baseText).toBe(edits[0].text); expect(edits[2].baseText).toBe(edits[1].text);
    for (const edit of edits) m.receive({ ...message(edit.text, edit.seq + 1), own: true, seq: edit.seq });
    expect(m.pending.size).toBe(0); expect(m.active!.editor).toBe(editor);
    expect(editor.can().undo()).toBe(true); expect(m.active!.raw).toBe(edits[2].text);
  });
  it('rich undo returns original Markdown without normalizing original whitespace', () => {
    const raw = '# 标题\n\n* 第一项\n\n\n'; const m = setup(raw);
    m.active!.editor!.commands.insertContent('修改'); m.active!.editor!.commands.undo();
    expect(m.active!.raw).toBe(raw);
  });
  it('preserves frontmatter and CRLF on real edits', () => {
    const m = setup('---\r\ntitle: 你好\r\n---\r\n# 标题\r\n'); m.active!.editor!.commands.insertContent('中文');
    expect(m.active!.raw.startsWith('---\r\ntitle: 你好\r\n---\r\n')).toBe(true);
    expect(m.active!.raw.replace(/\r\n/g, '')).not.toContain('\n');
  });
  it('loads external updates and guards unsupported Markdown', () => {
    const m = setup(); const old = m.active!.editor!;
    m.receive(message('# 外部修改\n', 2)); expect(old.isDestroyed).toBe(true); expect(m.active!.editor!.getText()).toContain('外部修改');
    m.receive(message('公式 $x^2$\n', 3)); expect(m.active!.reading).toBe(true); expect(m.active!.editor).toBeNull();
    m.setReading(false); expect(m.active!.reading).toBe(true); expect(m.active!.raw).toBe('公式 $x^2$\n');
  });
  it('preserves local edits on conflict and can explicitly reapply against new content', () => {
    const m = setup(); m.active!.editor!.commands.insertContent('本地'); const local = m.active!.raw;
    m.receive({ ...message('# 外部\n', 3), conflict: true, seq: 1 });
    expect(m.active!.raw).toBe(local); expect(m.active!.editor!.isEditable).toBe(false);
    m.resolveConflict(true); const last = vi.mocked(post).mock.lastCall![0] as any;
    expect(last.baseText).toBe('# 外部\n'); expect(last.text).toBe(local); expect(m.active!.editor!.isEditable).toBe(true);
  });
  it('retains the local conflict draft through further external updates', () => {
    const m = setup(); m.active!.editor!.commands.insertContent('本地保留'); const local = m.active!.raw;
    m.receive({ ...message('# 外部一次\n', 3), conflict: true, seq: 1 });
    m.receive(message('# 外部二次\n', 4));
    expect(m.active!.raw).toBe(local); expect(m.conflict!.text).toBe('# 外部二次\n');
    m.resolveConflict(false); expect(m.active!.raw).toBe('# 外部二次\n');
  });
  it('can discard local edits explicitly and copy conflict content to a new document', async () => {
    const m = setup(); m.active!.editor!.commands.insertContent('保留'); const local = m.active!.raw;
    m.receive({ ...message('# 新正文\n', 3), conflict: true, seq: 1 }); await m.copyDraft();
    expect(request).toHaveBeenCalledWith('copyDraft', { text: local });
    m.resolveConflict(false); expect(m.active!.raw).toBe('# 新正文\n');
  });
  it('inserts imported images at the saved range and cancels stale async positions', async () => {
    vi.mocked(request).mockResolvedValueOnce({ reference: 'assets/test.png', name: 'test.png' });
    const m = setup(); await m.insertImages('document');
    expect(m.active!.editor!.getMarkdown()).toContain('assets/test.png');
    m.receive({ ...message(m.active!.raw, 2), own: true, seq: 1 });
    let resolve!: (value: any) => void; vi.mocked(request).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const pending = m.insertImages('document'); m.receive(message('# 外部修改\n', 8)); resolve({ reference: 'assets/stale.png', name: 'stale.png' }); await pending;
    expect(m.active!.raw).toBe('# 外部修改\n'); expect(m.error).toContain('文档已改变');
  });
});
