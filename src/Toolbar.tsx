import { IconArrowBackUp, IconArrowForwardUp, IconBold, IconItalic, IconStrikethrough, IconList, IconListNumbers, IconListCheck, IconQuote, IconCode, IconTable, IconChevronDown } from 'paper-ink/icons';
import type { WorkspaceModel } from '@/workspace/model';
import ResourceTools from '@/components/ResourceTools';
export default function Toolbar({workspace}: {workspace: WorkspaceModel}) {
 const editor = workspace.active?.editor;
 const editable = !!editor?.isEditable;
 const iconProps = {size: 17, stroke: 1.65};
  const tools = [
    {
      label: "撤销",
      icon: IconArrowBackUp,
      run: () => editor?.chain().focus().undo().run(),
      off: !editor?.can().undo(),
    },
    {
      label: "重做",
      icon: IconArrowForwardUp,
      run: () => editor?.chain().focus().redo().run(),
      off: !editor?.can().redo(),
    },
    {
      label: "粗体",
      icon: IconBold,
      run: () => editor?.chain().focus().toggleBold().run(),
      active: editor?.isActive("bold"),
    },
    {
      label: "斜体",
      icon: IconItalic,
      run: () => editor?.chain().focus().toggleItalic().run(),
      active: editor?.isActive("italic"),
    },
    {
      label: "删除线",
      icon: IconStrikethrough,
      run: () => editor?.chain().focus().toggleStrike().run(),
      active: editor?.isActive("strike"),
    },
    {
      label: "无序列表",
      icon: IconList,
      run: () => editor?.chain().focus().toggleBulletList().run(),
      active: editor?.isActive("bulletList"),
    },
    {
      label: "有序列表",
      icon: IconListNumbers,
      run: () => editor?.chain().focus().toggleOrderedList().run(),
      active: editor?.isActive("orderedList"),
    },
    {
      label: "任务列表",
      icon: IconListCheck,
      run: () => editor?.chain().focus().toggleTaskList().run(),
      active: editor?.isActive("taskList"),
    },
    {
      label: "引用",
      icon: IconQuote,
      run: () => editor?.chain().focus().toggleBlockquote().run(),
      active: editor?.isActive("blockquote"),
    },
    {
      label: "代码块",
      icon: IconCode,
      run: () => editor?.chain().focus().toggleCodeBlock().run(),
      active: editor?.isActive("codeBlock"),
    },
    {
      label: "插入表格",
      icon: IconTable,
      run: () =>
        editor
          ?.chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run(),
    },
  ];
if (!editor) return null;
return (            <div className="formatbar" role="toolbar" aria-label="文档格式">
              <div className="heading-picker">
                <select
                  aria-label="段落格式"
                  disabled={!editable}
                  value={
                    editor.isActive("heading")
                      ? String(editor.getAttributes("heading").level)
                      : "0"
                  }
                  onChange={(event) => {
                    const level = Number(event.target.value);
                    if (level === 0)
                      editor.chain().focus().setParagraph().run();
                    else
                      editor
                        .chain()
                        .focus()
                        .setHeading({ level: level as 1 | 2 | 3 | 4 | 5 | 6 })
                        .run();
                  }}
                >
                  <option value="0">正文</option>
                  {[1, 2, 3, 4, 5, 6].map((level) => (
                    <option key={level} value={level}>
                      标题 {level}
                    </option>
                  ))}
                </select>
                <IconChevronDown size={12} />
              </div>
              <span className="tool-divider" />
              {tools.map((tool, index) => (
                <span className="tool-wrap" key={tool.label}>
                  {[2, 5, 8].includes(index) && (
                    <span className="tool-divider" />
                  )}
                  <button
                    type="button"
                    aria-label={tool.label}
                    aria-pressed={!!tool.active}
                    disabled={!editable || tool.off}
                    title={tool.label}
                    className={
                      tool.active ? "format-button active" : "format-button"
                    }
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={tool.run}
                  >
                    <tool.icon {...iconProps} />
                  </button>
                </span>
              ))}
              <ResourceTools workspace={workspace} />
              <span className="toolbar-note">
                所见即所得
              </span>
            </div>);
}
