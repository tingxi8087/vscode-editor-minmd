import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const base = path.resolve(__dirname);
const folder = path.join(base, 'preferences-workspace');
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const uriOf = (tab: vscode.Tab | undefined) => tab?.input instanceof vscode.TabInputText || tab?.input instanceof vscode.TabInputCustom ? tab.input.uri.toString() : '';
async function until(check: () => boolean, label: string) { for(let i=0;i<150;i++){if(check())return;await pause(100);}throw new Error(`Timed out: ${label}`); }
export async function run() {
 await mkdir(folder,{recursive:true});
 const extension=vscode.extensions.getExtension('tingxi8087.vscode-editor-minmd');assert.ok(extension);await extension.activate();
 const config=()=>vscode.workspace.getConfiguration('minmd');
 const phase=process.env.MINMD_PREFERENCE_PHASE ?? 'initial';
 const results:string[]=[];
 const a=vscode.Uri.file(path.join(folder,'A.md')),b=vscode.Uri.file(path.join(folder,'B.md')),c=vscode.Uri.file(path.join(folder,'C.md'));
 if(phase==='initial') {
  await vscode.workspace.getConfiguration('files').update('autoSave','off',vscode.ConfigurationTarget.Global);
  await config().update('mode','document',vscode.ConfigurationTarget.Global);
  await config().update('outlineOpen',true,vscode.ConfigurationTarget.Global);
  await writeFile(a.fsPath,'# A\n\n原始 A\n');await writeFile(b.fsPath,'# B\n\n原始 B\n');await writeFile(c.fsPath,'# C\n');
  await vscode.commands.executeCommand('vscode.openWith',a,'minmd.document',{viewColumn:vscode.ViewColumn.One,preview:false});
  await vscode.commands.executeCommand('vscode.openWith',b,'minmd.document',{viewColumn:vscode.ViewColumn.Beside,preview:false});
  await until(()=>vscode.window.tabGroups.all.length===2,'two groups');
  const groupA=vscode.window.tabGroups.all.find(g=>g.tabs.some(t=>uriOf(t)===a.toString()))!;
  const groupB=vscode.window.tabGroups.all.find(g=>g.tabs.some(t=>uriOf(t)===b.toString()))!;
  const docA=await vscode.workspace.openTextDocument(a),docB=await vscode.workspace.openTextDocument(b);
  const edits=new vscode.WorkspaceEdit();edits.insert(a,new vscode.Position(2,0),'未保存 A😀 ');edits.insert(b,new vscode.Position(2,0),'未保存 B ');assert.ok(await vscode.workspace.applyEdit(edits));
  const expectedA=docA.getText(),expectedB=docB.getText();assert.ok(docA.isDirty&&docB.isDirty);
  await vscode.commands.executeCommand('minmd.reading');await vscode.commands.executeCommand('minmd.toggleOutline');
  assert.equal(config().get('mode'),'reading');assert.equal(config().get('outlineOpen'),false);results.push('共享用户设置保存阅读模式与收起大纲');
  const code=vscode.Uri.file(path.join(folder,'keep-focus.ts'));await writeFile(code.fsPath,'export const keepFocus = true;');
  await vscode.window.showTextDocument(code,{viewColumn:groupB.viewColumn,preview:false});
  await vscode.commands.executeCommand('minmd.source');
  await until(()=>groupA.activeTab?.input instanceof vscode.TabInputText&&uriOf(groupA.activeTab)===a.toString(),'visible A native');
  await pause(700);
  assert.equal(uriOf(vscode.window.tabGroups.activeTabGroup.activeTab),code.toString());
  assert.equal(docA.getText(),expectedA);assert.equal(docA.isDirty,true);assert.equal(groupA.tabs.filter(tab=>uriOf(tab)===a.toString()).length,1);results.push('切源码保留未保存 A，其他组非 Markdown 标签保持焦点');
  await vscode.commands.executeCommand('vscode.openWith',b,'minmd.document',{viewColumn:groupB.viewColumn,preview:false});
  await until(()=>groupB.activeTab?.input instanceof vscode.TabInputText&&uriOf(groupB.activeTab)===b.toString(),'B follows source');
  assert.equal(docB.getText(),expectedB);assert.equal(docB.isDirty,true);results.push('原先隐藏的 B 显示时跟随源码，未保存正文保留');
  await vscode.commands.executeCommand('minmd.document');
  await until(()=>groupA.activeTab?.input instanceof vscode.TabInputCustom&&groupB.activeTab?.input instanceof vscode.TabInputCustom,'both document');
  assert.equal(uriOf(vscode.window.tabGroups.activeTabGroup.activeTab),b.toString());assert.equal(docA.getText(),expectedA);assert.equal(docB.getText(),expectedB);
  results.push('从源码切回文档，两个可见组统一切换且活动文件不变');
  await docA.save();await docB.save();await vscode.commands.executeCommand('minmd.source');
  await until(()=>groupA.activeTab?.input instanceof vscode.TabInputText&&groupB.activeTab?.input instanceof vscode.TabInputText,'both source final');
  assert.equal(config().inspect('mode')?.globalValue,'source');assert.equal(config().inspect('outlineOpen')?.globalValue,false);
 } else {
  assert.equal(config().get('outlineOpen'),false);
  assert.equal(config().get('mode'),phase==='sourceRestart'?'source':'reading');
  await vscode.commands.executeCommand('vscode.openWith',c,phase==='sourceRestart'?'minmd.document':'default',{preview:false});
  await until(()=>uriOf(vscode.window.tabGroups.activeTabGroup.activeTab)===c.toString()&&(phase==='sourceRestart'?vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputText:vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputCustom),'restart preferred editor');
  results.push(phase==='sourceRestart'?'重启后源码与大纲偏好保留，新 C 自动使用原生源码':'再次重启后阅读与大纲偏好保留，新 C 自动使用 MinMD');
  if(phase==='sourceRestart')await vscode.commands.executeCommand('minmd.reading');
 }
 await writeFile(path.join(base,`preferences-host-${phase}.json`),JSON.stringify(results,null,2));console.log('PREFERENCES_HOST_PASSED',phase,results);
 await vscode.commands.executeCommand('workbench.action.closeAllEditors');
}
