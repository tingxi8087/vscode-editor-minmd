// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigProvider } from 'paper-ink';
import SlashInsert, { type SlashInsertRequest } from '../src/components/SlashInsert';
import ResourceTools from '../src/components/ResourceTools';
import { WorkspaceModel } from '../src/workspace/model';
import { files } from '../src/lib/files';
vi.mock('../src/lib/files', () => ({ files: { chooseMarkdownReference: vi.fn() } }));
vi.mock('../src/lib/bridge', () => ({ post: vi.fn(), request: vi.fn() }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
const models: WorkspaceModel[] = [];
function setup(kind: SlashInsertRequest['kind']) {
 const model = new WorkspaceModel(); models.push(model); model.receive({ type: 'document', text: '/query', version: 1, base: 'file:///notes/current.md', name: 'current.md', dirty: false });
 const tab = model.active!; tab.editor!.commands.setTextSelection({ from: 1, to: 7 });
 function Harness() { const [request, setRequest] = useState<SlashInsertRequest | null>({ id: tab.id, kind, from: 1, to: 7 }); return <ConfigProvider><SlashInsert workspace={model} request={request} onClose={() => setRequest(null)} /></ConfigProvider>; }
 render(<Harness />); return { model, tab, user: userEvent.setup() };
}
beforeEach(() => { localStorage.clear(); vi.mocked(files.chooseMarkdownReference).mockReset(); HTMLElement.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); models.splice(0).forEach(model => model.dispose()); });
describe('migrated insertion dialogs', () => {
 it('searches emoji and preserves atomic undo/redo and recent choices', async () => {
   const { tab, model, user } = setup('emoji'); await user.type(screen.getByRole('textbox', { name: '搜索表情' }), '灵感'); await user.click(screen.getByRole('button', { name: '灵感 💡' }));
   expect(model.active!.raw).toBe('💡'); expect(localStorage.getItem('minmd.recent-emoji')).toContain('💡');
   act(() => { tab.editor!.commands.undo(); }); expect(model.active!.raw).toBe('/query'); act(() => { tab.editor!.commands.redo(); }); expect(model.active!.raw).toBe('💡');
 });
 it('validates date input and inserts as plain Markdown text', async () => {
   const { model, user } = setup('date'); const input = screen.getByLabelText('日期'); fireEvent.change(input, { target: { value: '2026-10-18' } }); await user.click(screen.getByRole('button', { name: '插入' })); expect(model.active!.raw).toBe('2026-10-18');
 });
 it('cancels link dialog without deleting the slash query', async () => {
   const { model, user } = setup('link'); await user.type(screen.getByRole('textbox', { name: '插入链接地址' }), 'https://example.com'); await user.click(screen.getByRole('button', { name: '取消' })); expect(model.active!.raw).toBe('/query');
 });
 it('inserts a normal relative Markdown link with a chosen label', async () => {
   const { model, user } = setup('link'); await user.type(screen.getByRole('textbox', { name: '链接显示文字' }), '笔记'); await user.type(screen.getByRole('textbox', { name: '插入链接地址' }), '../docs/test.md'); await user.click(screen.getByRole('button', { name: '插入' })); expect(model.active!.raw).toBe('[笔记](../docs/test.md)');
 });
 it('keeps canceled file chooser source, then inserts the selected local reference', async () => {
   const { model, user } = setup('reference'); vi.mocked(files.chooseMarkdownReference).mockResolvedValueOnce(null).mockResolvedValueOnce({ reference: 'docs/%E7%AC%94%E8%AE%B0.md', name: '笔记.md' });
   await user.click(screen.getByRole('button', { name: '选择本地 Markdown' })); expect(model.active!.raw).toBe('/query'); await user.click(screen.getByRole('button', { name: '选择本地 Markdown' }));
   await waitFor(() => expect((screen.getByRole('textbox', { name: '链接显示文字' }) as HTMLInputElement).value).toBe('笔记'));
   expect(files.chooseMarkdownReference).toHaveBeenCalledWith('file:///notes/current.md'); await user.click(screen.getByRole('button', { name: '插入' })); expect(model.active!.raw).toBe('[笔记](docs/%E7%AC%94%E8%AE%B0.md)');
 });
 it('does not insert an async file result after the source document has changed', async () => {
   const { model, user } = setup('reference'); let resolve!: (value: any) => void; vi.mocked(files.chooseMarkdownReference).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
   await user.click(screen.getByRole('button', { name: '选择本地 Markdown' })); act(() => { model.receive({ type: 'document', text: '# 外部更新', base: 'file:///notes/current.md', name: 'current.md', version: 2, dirty: true }); });
   await act(async () => { resolve({ reference: 'wrong.md', name: 'wrong.md' }); }); expect(model.active!.raw).toBe('# 外部更新');
 });
 it('toolbar link dialog updates and removes marks using the original selected range', async () => {
   const { model, tab, user } = setup('link'); cleanup(); render(<ConfigProvider><ResourceTools workspace={model} /></ConfigProvider>);
   await user.click(screen.getByRole('button', { name: '编辑链接' })); await user.type(screen.getByRole('textbox', { name: '链接地址' }), 'https://example.com'); await user.click(screen.getByRole('button', { name: '应用' })); expect(model.active!.raw).toBe('[/query](https://example.com)');
   act(() => { tab.editor!.commands.setTextSelection(2); }); await user.click(screen.getByRole('button', { name: '编辑链接' })); await user.click(screen.getByRole('button', { name: '移除链接' })); expect(model.active!.raw).toBe('/query');
 });
});
