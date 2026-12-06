import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const port=5176;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'ignore'});
const paragraphs=Array.from({length:30},(_,i)=>`正文段落 ${i}。\n\n`).join('');
const markdown='# 总览\n\n## 重复\n\n'+paragraphs+'### 细节\n\n'+paragraphs+'## 重复\n\n'+paragraphs+'底部正文\n\n```md\n# 代码示例不是标题\n```\n';
let browser;
try {
 await mkdir('artifacts',{recursive:true});await writeFile('artifacts/outline-fixture.md',markdown);
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}`)).ok)break;}catch{}await pause(100);}
 browser=await chromium.launch({channel:'chrome',headless:true});
 const page=await browser.newPage({viewport:{width:1000,height:700}});
 await page.addInitScript(({markdown})=>{
  let state,version=1;window.__outlineMessages=[];
  window.acquireVsCodeApi=()=>({getState:()=>state,setState:value=>{state=value;},postMessage(message){
   window.__outlineMessages.push(message);
   if(message.type==='ready')queueMicrotask(()=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document',text:markdown,version,base:'file:///outline.md',name:'outline.md',dirty:false}})));
   if(message.type==='edit')queueMicrotask(()=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document',text:message.text,version:++version,base:'file:///outline.md',name:'outline.md',dirty:true,own:true,seq:message.seq}})));
  }});
 },{markdown});
 await page.goto(`http://127.0.0.1:${port}`);
 const nav=page.getByRole('navigation',{name:'文档大纲'});await nav.waitFor();
 assert.equal(await nav.locator('button').count(),4);
 const results=['默认显示 H1–H3 层级，代码示例中的 # 不进入大纲'];
 async function jumpLast(mode) {
  await nav.locator('button').filter({hasText:'重复'}).last().click();
  await pause(500);
  const target=page.locator('.document-pane .tiptap h2').last();
  const box=await target.boundingBox();const scroller=await page.locator('.document-scroll').boundingBox();
  assert.ok(box.y>=scroller.y-5&&box.y<scroller.y+scroller.height-20,'exact repeated heading is visible');
  assert.ok(await page.locator('.document-scroll').evaluate(el=>el.scrollTop)>500);
  results.push(mode+'点击同名标题精确定位最后一节');
 }
 await jumpLast('文档模式');
 await page.getByRole('button',{name:'阅读',exact:true}).click();await page.locator('.markdown-reading').waitFor();
 await jumpLast('阅读模式');
 await page.getByRole('button',{name:'切换大纲'}).click();
 await page.evaluate(()=>{const s=document.querySelector('.document-scroll');s.scrollBy({top:document.querySelectorAll('.document-pane h2')[1].getBoundingClientRect().top-s.getBoundingClientRect().top-80,behavior:'instant'});});
 const expectedOffset=await page.evaluate(()=>document.querySelectorAll('.document-pane h2')[1].getBoundingClientRect().top-document.querySelector('.document-scroll').getBoundingClientRect().top);
 for(const name of ['源码','文档','源码','阅读','文档','阅读']){
  await page.getByRole('button',{name,exact:true}).click();
  await pause(200);
  await page.waitForFunction(({isSource,expectedOffset})=>{
    const scroller=document.querySelector(isSource?'.cm-scroller':'.document-scroll');
    if(!scroller||scroller.scrollTop<500)return false;
    const target=isSource?Array.from(document.querySelectorAll('.cm-line')).find(el=>el.textContent==='## 重复'):document.querySelectorAll('.document-pane .tiptap h2')[1];
    if(!target)return false;
    const distance=target.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
    return Math.abs(distance-expectedOffset)<8;
  },{isSource:name==='源码',expectedOffset},{timeout:5000});
 }
 await page.getByRole('button',{name:'切换大纲'}).click();
 results.push('大纲关闭时，六个模式切换方向都保留第二个同名标题的位置');

 assert.equal(await page.evaluate(()=>window.__outlineMessages.filter(message=>message.type==='edit').length),0);
 results.push('打开大纲、定位和切换模式均不修改正文');
 await page.getByRole('button',{name:'切换大纲'}).click();assert.equal(await nav.count(),0);
 await page.getByRole('button',{name:'文档',exact:true}).click();assert.equal(await nav.count(),0);
 await page.getByRole('button',{name:'切换大纲'}).click();await nav.waitFor();results.push('大纲可收起，模式切换保留开关状态');
 await page.locator('.document-pane .tiptap h1').fill('实时更新的标题');
 await nav.getByRole('button',{name:/实时更新的标题/}).waitFor();results.push('富文本标题修改实时更新大纲');
 await page.getByRole('button',{name:'阅读',exact:true}).click();await nav.getByRole('button',{name:/实时更新的标题/}).waitFor();
 await page.evaluate(()=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document',text:'# 外部新标题\n\n$z$\n',version:100,base:'file:///outline.md',name:'outline.md',dirty:false}})));
 await nav.getByRole('button',{name:/外部新标题/}).waitFor();assert.equal(await nav.locator('button').count(),1);results.push('源码外部更新后刷新大纲，扩展语法阅读仍可定位');
 await page.setViewportSize({width:440,height:700});
 await page.getByRole('button',{name:'切换大纲'}).click();assert.equal(await nav.count(),0);
 await page.getByRole('button',{name:'切换大纲'}).click();await nav.waitFor();
 const panel=await nav.boundingBox();assert.ok(panel.width<440&&panel.x>=0);await page.screenshot({path:'artifacts/outline-narrow.png'});results.push('窄编辑区使用可收起浮层');
 await page.setViewportSize({width:1000,height:700});await page.screenshot({path:'artifacts/outline-browser.png'});
 await writeFile('artifacts/outline-browser-results.json',JSON.stringify(results,null,2));console.log(results);
} finally {await browser?.close();server.kill();}
