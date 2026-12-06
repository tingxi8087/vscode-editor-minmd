import { useLayoutEffect, useRef, type MutableRefObject } from 'react';
import { basicSetup } from 'codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import MarkdownIt from 'markdown-it';
import { unpackMarkdown } from '@/lib/markdown';
import type { DocumentTab, WorkspaceModel } from '@/workspace/model';

const parser = new MarkdownIt();
export function sourceHeadings(raw: string) {
  const { prefix, body } = unpackMarkdown(raw);
  const offset = prefix.split('\n').length;
  const tokens = parser.parse(body, {});
  return tokens.flatMap((token, i) => token.type === 'heading_open' && token.map ? [{
    key: String(i), level: Number(token.tag.slice(1)), text: tokens[i + 1].content, position: offset + token.map[0],
  }] : []);
}

interface Props { tab: DocumentTab; workspace: WorkspaceModel; editorRef: MutableRefObject<EditorView | null> }
export default function SourceEditor({ tab, workspace, editorRef }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const access = useRef(new Compartment());
  const locked = !!workspace.conflict;
  useLayoutEffect(() => {
    const newline = tab.envelope.newline;
    const editor = new EditorView({ parent: host.current!, state: EditorState.create({
      doc: tab.raw, extensions: [basicSetup, markdown(), EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Markdown 源码' }),
        access.current.of(EditorState.readOnly.of(!!workspace.conflict)),
        EditorView.updateListener.of(update => {
          if (update.docChanged) workspace.editSource(update.state.doc.toString().replace(/\n/g, newline));
        }),
      ],
    }) });
    editorRef.current = editor;
    return () => { editorRef.current = null; editor.destroy(); };
  }, [tab, workspace, editorRef]);
  useLayoutEffect(() => {
    editorRef.current?.dispatch({ effects: access.current.reconfigure(EditorState.readOnly.of(locked)) });
  }, [locked, editorRef]);
  return <div ref={host} className="source-editor" />;
}
