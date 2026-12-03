import type { Editor } from '@tiptap/core';
import './style.less';

export interface OutlineHeading { key: string; text: string; level: number; position?: number; id?: string }
export function editorHeadings(editor: Editor | null | undefined): OutlineHeading[] {
  if (!editor || editor.isDestroyed) return [];
  const headings: OutlineHeading[] = [];
  editor.state.doc.descendants((node, position) => {
    if (node.type.name === 'heading') headings.push({ key: `heading-${position}`, text: node.textContent, level: node.attrs.level, position });
  });
  return headings;
}

export default function DocumentOutline({ headings, onNavigate }: { headings: OutlineHeading[]; onNavigate: (heading: OutlineHeading) => void }) {
  return <nav id="document-outline" className="document-outline" aria-label="文档大纲">
    <div className="outline-heading"><h2>大纲</h2><span>{headings.length}</span></div>
    {headings.length ? <ol>{headings.map(heading => <li key={heading.key}>
      <button type="button" title={heading.text || '无标题'} style={{ paddingLeft: 10 + (heading.level - 1) * 12 }} onClick={() => onNavigate(heading)}>
        <span className="outline-level">H{heading.level}</span><span className="outline-text">{heading.text || '无标题'}</span>
      </button>
    </li>)}</ol> : <p className="outline-empty">暂无标题</p>}
  </nav>;
}
