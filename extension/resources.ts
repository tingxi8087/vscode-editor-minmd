import * as vscode from 'vscode';
import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const imageTypes: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.avif': 'image/avif' };
export function resolveReference(document: vscode.Uri, reference: string) {
  if (!reference || /[\u0000-\u001f]/.test(reference)) throw new Error('无效的资源路径');
  if (/^[a-z]:[\\/]/i.test(reference)) return vscode.Uri.file(reference);
  return vscode.Uri.parse(new URL(reference, document.toString()).href);
}
function inside(file: string, root: string) { const relative = path.relative(root, file); return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)); }
export async function checkReadable(document: vscode.Uri, uri: vscode.Uri) {
  if (uri.scheme !== document.scheme || uri.authority !== document.authority || document.scheme === 'untitled') throw new Error('仅支持当前文档所在位置的本地资源');
  const roots = [vscode.Uri.joinPath(document, '..'), ...(vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri)].filter(root => root.scheme === uri.scheme && root.authority === uri.authority);
  if (uri.scheme === 'file') {
    const canonical = await realpath(uri.fsPath);
    const allowed = await Promise.all(roots.map(root => realpath(root.fsPath).catch(() => root.fsPath)));
    if (!allowed.some(root => inside(canonical, root))) throw new Error('资源超出文档目录或工作区');
  } else if (!roots.some(root => uri.path.startsWith(root.path.replace(/\/$/, '') + '/'))) throw new Error('资源超出文档目录或工作区');
}
export async function readImage(document: vscode.Uri, reference: string) {
  const uri = resolveReference(document, reference); await checkReadable(document, uri);
  const mime = imageTypes[path.extname(uri.path).toLowerCase()]; if (!mime) throw new Error('不支持的图片类型');
  if ((await vscode.workspace.fs.stat(uri)).size > 20 * 1024 * 1024) throw new Error('图片不能超过 20 MB');
  const bytes = await vscode.workspace.fs.readFile(uri);
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
}
export async function readEmbed(document: vscode.Uri, reference: string) {
  const uri = resolveReference(document, reference).with({ fragment: '', query: '' }); await checkReadable(document, uri);
  if (!/\.(md|markdown)$/i.test(uri.path)) throw new Error('仅支持 Markdown 嵌入');
  if ((await vscode.workspace.fs.stat(uri)).size > 1024 * 1024) throw new Error('嵌入文件不能超过 1 MB');
  const open = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === uri.toString());
  const content = open?.getText() ?? new TextDecoder('utf-8', { fatal: true }).decode(await vscode.workspace.fs.readFile(uri));
  if (content.includes('\0')) throw new Error('不支持二进制文件');
  return { path: uri.toString(), name: path.posix.basename(uri.path), content };
}
export function relativeReference(document: vscode.Uri, target: vscode.Uri) {
  if (document.scheme !== target.scheme || document.authority !== target.authority) throw new Error('请选择同一文件系统中的文件');
  return path.posix.relative(path.posix.dirname(document.path), target.path).split('/').map(encodeURIComponent).join('/');
}
export async function importImage(document: vscode.Uri, input: { data?: number[]; name?: string; source?: string }) {
  if (document.scheme === 'untitled') throw new Error('插入图片前请先保存文档');
  let bytes: Uint8Array; let name: string;
  if (input.data) { bytes = Uint8Array.from(input.data); name = input.name ?? 'image.png'; }
  else if (input.source) {
    const source = resolveReference(document, input.source); await checkReadable(document, source);
    if ((await vscode.workspace.fs.stat(source)).size > 20 * 1024 * 1024) throw new Error('图片不能超过 20 MB');
    name = path.posix.basename(source.path); bytes = await vscode.workspace.fs.readFile(source);
  } else {
    const selected = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { '图片': Object.keys(imageTypes).map(ext => ext.slice(1)) } });
    if (!selected?.[0]) return null;
    name = path.posix.basename(selected[0].path); if ((await vscode.workspace.fs.stat(selected[0])).size > 20 * 1024 * 1024) throw new Error('图片不能超过 20 MB');
    bytes = await vscode.workspace.fs.readFile(selected[0]);
  }
  const ext = path.extname(name).toLowerCase(); if (!imageTypes[ext]) throw new Error('不支持的图片类型');
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error('图片为空或超过 20 MB');
  const folder = vscode.Uri.joinPath(document, '..', 'assets'); await vscode.workspace.fs.createDirectory(folder); await checkReadable(document, folder);
  const stem = path.basename(name, path.extname(name)).replace(/[^\p{L}\p{N}_-]/gu, '-').slice(0, 60) || 'image';
  const target = vscode.Uri.joinPath(folder, `${stem}-${randomUUID().slice(0, 8)}${ext}`);
  await vscode.workspace.fs.writeFile(target, bytes);
  return { reference: relativeReference(document, target), name };
}
