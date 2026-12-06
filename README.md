# MinMD 文档编辑器

在 VS Code 里直接编辑排版好的 Markdown，在同一标签页切换文档、阅读和源码。支持大纲导航、表格编辑和 Mermaid 图表，修改保存到本地 Markdown 文件。

![MinMD 文档模式下的大纲、任务清单和表格](docs/editor-preview.png)

## 安装与使用

1. 在 VS Code 扩展面板搜索 `@id:tingxi8087.vscode-editor-minmd` 并安装，也可以打开 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=tingxi8087.vscode-editor-minmd)。离线安装可从 [GitHub Releases](https://github.com/tingxi8087/vscode-editor-minmd/releases/latest) 下载 VSIX，在扩展面板的「…」中选择「从 VSIX 安装」。
2. 在资源管理器右键 `.md` / `.markdown` 文件，选择「MinMD: 使用文档编辑器打开」；也可通过编辑器「重新打开方式」选择「MinMD 文档编辑器」。
3. 直接编辑排版后的正文，用 `Ctrl/Cmd+S` 保存。

可以在「重新打开方式 → 配置默认编辑器」中将 MinMD 设为 Markdown 的默认编辑器。顶部可直接切换「文档」「阅读」「源码」。

## 文档编辑

- H1–H6、粗体、斜体、删除线、行内代码、引用、分割线。
- 无序列表、有序列表、任务清单。
- 表格右键菜单、行列增删、列对齐、列宽调整。列宽仅用于当前编辑视图，Markdown 不存储列宽。
- 代码块语言选择、语法高亮、复制；Mermaid 图表预览与错误源码回退。
- 紧凑工具栏、段落开头 `/` 插入菜单；表情、日期、本地文档引用与链接。
- 本地图片展示、选择、粘贴和拖入。新增图片存入文档旁的 `assets/`，使用相对路径。
- `Ctrl/Cmd+K` 编辑链接，`Ctrl/Cmd+点击` 打开链接。
- `Ctrl/Cmd+F` 查找，自动滚动到命中文字并保持搜索框焦点，支持大小写、上一处/下一处、替换和全部替换。

## 大纲

编辑区左侧默认显示标题大纲，按 H1–H6 层级排列，点击即可定位对应章节。文档和阅读模式都支持，修改标题后会实时更新。顶部「大纲」可收起/展开；窄编辑区展开时以浮层显示。

## 阅读

顶部「阅读」支持普通 Markdown、代码高亮、Mermaid、公式、脚注、GitHub 提示块、容器、双链、有限本地文档嵌入和安全 HTML。支持阅读查找、脚注跳转、代码复制。

与桌面参考项目保持同样的语法边界：公式、脚注、HTML 等无法完整回写的文档自动进入阅读模式，使用顶部「源码」修改。阅读模式的任务框只展示状态。

## 统一偏好与模式记忆

大纲开关和文档／阅读／源码模式使用同一份 VS Code 用户设置，多个文件统一跟随，重启后保留。使用过 MinMD 后，新打开的 Markdown 也会跟随这份模式偏好。

- 三种模式共用同一个 MinMD 标签页。源码模式支持 Markdown 高亮、行号和查找。
- 在源码中，点击顶部「文档」或「阅读」即可切回；命令面板也提供「MinMD: 文档模式」「MinMD: 阅读模式」「MinMD: 源码模式」。
- 大纲偏好在三个模式间共享。
- VS Code 设置项：`minmd.mode`、`minmd.outlineOpen`，也可直接在设置界面调整。
- 遇到无法完整回写的特殊语法，当前文件仍以阅读模式保护原文，不会把统一偏好改成阅读模式。

## 保存与兼容

- 文档内容交给 VS Code 管理，使用其保存、自动保存、未保存提示及恢复机制。
- 仅打开、阅读或切换模式不回写正文；实际富文本修改可能规范化列表符号、空行等 Markdown 写法。
- 保留 Frontmatter，正文换行方式沿用当前文档。文件编码与 BOM 交给 VS Code 管理。
- 外部或其他编辑器修改会同步到视图；发生并发冲突时保留当前内容并提供选择，也可复制到新文档。
- 撤销/重做按钮与文档内快捷键沿用 Tiptap。外部内容载入后重建富文本历史；VS Code 自身保留文本修改历史。
- 本地图片与嵌入限于文档所在目录或已打开的工作区，图片上限 20 MB，单个嵌入上限 1 MB，嵌入至多 3 层 / 12 个。远程图片显示会访问对应网址。
- 无账号、云同步和服务端依赖。首版面向桌面版 VS Code；Web 版未验证。

## 开发

```sh
npm install
npm test
npm run build
npm run test:host
npm run package
```

按 F5 在扩展开发窗口调试（构建后）。发布包位于 `releases/0.1.72/minmd-0.1.72.vsix`。

源码采用 MIT 许可；迁移自 editor-minmd 的组件保留原有许可与第三方声明，见 `THIRD_PARTY_NOTICES.md`。

安装包统一存放在 `releases/<版本号>/`，同目录包含 `SHA256SUMS.txt`。`npm run package` 自动读取 package.json 中的版本号生成目录与文件名。测试日志和截图继续放在 `artifacts/`。
