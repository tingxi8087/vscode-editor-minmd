// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { onDocument, onPreferences, post, type DocumentMessage, type PreferencesMessage } from '../src/lib/bridge';
vi.mock('../src/lib/bridge', () => ({ onDocument: vi.fn(), onPreferences: vi.fn(), post: vi.fn(), request: vi.fn(), hostAvailable: true }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
const scroll = vi.fn();
let receive: (message: DocumentMessage) => void;
let receivePreferences: (message: PreferencesMessage) => void;
function message(text: string, version = 1): DocumentMessage { return {type: 'document',text,version,base: 'file:///test.md',name: 'test.md',dirty:false}; }
async function open(text: string, preferences?: DocumentMessage['preferences']) { render(<App />); await act(async () => { receive({...message(text),preferences}); }); }
beforeEach(() => {
 vi.clearAllMocks();
 vi.mocked(onPreferences).mockImplementation(listener => { receivePreferences=listener; return () => {}; });
 vi.mocked(onDocument).mockImplementation(listener => { receive=listener; return () => {}; });
 HTMLElement.prototype.scrollIntoView=scroll;
});
afterEach(cleanup);
describe('document outline', () => {
 it('shows nested headings and navigates to the exact repeated heading without editing source', async () => {
  await open('# 总览\n\n## 相同\n\n正文\n\n### 细节\n\n## 相同\n');
  const nav=screen.getByRole('navigation',{name:'文档大纲'});
  expect(nav.querySelectorAll('button')).toHaveLength(4);
  const buttons=nav.querySelectorAll('button');
  expect(buttons[0].textContent).toContain('H1'); expect(buttons[2].textContent).toContain('H3');
  fireEvent.click(buttons[3]);
  expect(scroll).toHaveBeenCalled(); const target=scroll.mock.instances.at(-1) as HTMLElement;
  expect(target).toBe(document.querySelectorAll('.tiptap h2')[1]);
  expect(post).not.toHaveBeenCalledWith(expect.objectContaining({type:'edit'}));
 });
 it('uses reader heading IDs, excludes fenced code and preserves raw Markdown', async () => {
  await open('# 阅读标题\n\n公式 $x$\n\n## 相同\n\n## 相同\n\n```md\n# 假标题\n```\n');
  const nav=await screen.findByRole('navigation',{name:'文档大纲'});
  await waitFor(()=>expect(nav.querySelectorAll('button')).toHaveLength(3));
  const last=nav.querySelectorAll('button')[2]; fireEvent.click(last);
  const target=scroll.mock.instances.at(-1) as HTMLElement;
  expect(target).toBe(document.querySelectorAll('.markdown-reading h2')[1]);
  expect(post).not.toHaveBeenCalledWith(expect.objectContaining({type:'edit'}));
 });
 it('updates after source changes and can hide/show without losing the reading preference', async () => {
  await open('# 旧标题\n',{mode:'reading',outlineOpen:true});
  fireEvent.click(screen.getByRole('button',{name:'切换大纲'}));
  expect(screen.queryByRole('navigation',{name:'文档大纲'})).toBeNull();
  expect(post).toHaveBeenLastCalledWith({type:'preferences',patch:{outlineOpen:false}});
  fireEvent.click(screen.getByRole('button',{name:'切换大纲'}));
  await act(async()=>{receive(message('# 新标题\n\n## 小节\n',2));});
  await waitFor(()=>expect(screen.getByRole('navigation',{name:'文档大纲'}).textContent).toContain('新标题'));
  expect(screen.getByRole('navigation',{name:'文档大纲'}).textContent).not.toContain('旧标题');
 });
 it('shows an empty outline for a document with no headings',async()=>{
  await open('只有普通正文\n');
  expect(screen.getByRole('navigation',{name:'文档大纲'}).textContent).toContain('暂无标题');
 });
 it('applies shared mode and outline broadcasts without writing preferences back',async()=>{
  await open('# 标题\n'); vi.mocked(post).mockClear();
  await act(async()=>receivePreferences({type:'preferences',preferences:{mode:'reading',outlineOpen:false}}));
  expect(document.querySelector('.markdown-reading')).toBeTruthy(); expect(screen.queryByRole('navigation',{name:'文档大纲'})).toBeNull();
  await act(async()=>receivePreferences({type:'preferences',preferences:{mode:'document',outlineOpen:true}}));
  expect(document.querySelector('.tiptap[contenteditable=true]')).toBeTruthy(); expect(screen.getByRole('navigation',{name:'文档大纲'})).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
 });
 it('keeps unsupported documents read-only without changing the shared document preference',async()=>{
  await open('# 标题\n\n公式 $x$\n',{mode:'document',outlineOpen:false});
  expect(document.querySelector('.markdown-reading')).toBeTruthy();
  expect(post).not.toHaveBeenCalledWith(expect.objectContaining({type:'preferences'}));
  await act(async()=>receive({...message('# 普通文档\n',2),preferences:{mode:'document',outlineOpen:false}}));
  expect(document.querySelector('.tiptap[contenteditable=true]')).toBeTruthy();
 });
 it('edits Markdown in place and renders the unsaved source on return',async()=>{
  await open('# 标题\n'); fireEvent.click(screen.getByRole('button',{name:'源码'}));
  const content = screen.getByRole('textbox',{name:'Markdown 源码'});
  expect(content.textContent).toContain('# 标题');
  expect(post).toHaveBeenLastCalledWith({type:'preferences',patch:{mode:'source'}});
  const editor = (await import('@codemirror/view')).EditorView.findFromDOM(content)!;
  act(() => editor.dispatch({ changes: { from: 2, to: 4, insert: '新标题' } }));
  expect(post).toHaveBeenCalledWith(expect.objectContaining({type:'edit',text:'# 新标题\n'}));
  fireEvent.click(screen.getByRole('button',{name:'阅读'}));
  expect(document.querySelector('.markdown-reading h1')?.textContent).toBe('新标题');
  await act(async()=>receivePreferences({type:'preferences',preferences:{mode:'document',outlineOpen:true}}));
  expect(document.querySelector('.tiptap[contenteditable=true]')).toBeTruthy();
 });

});
