import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
const port=5178;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'ignore'});
const paragraphs=Array.from({length:60},(_,i)=>`测试段落 ${i}，这是一段用于拉长文档的普通内容。\n\n`).join('');
const markdown='# 搜索滚动检查\n\n'+paragraphs+'第一次命中 跳转目标\n\n'+paragraphs+'第二次命中 跳转目标\n\n'+paragraphs;
let browser;
try {
 await mkdir('artifacts',{recursive:true});await writeFile('artifacts/search-fixture.md',markdown);
 for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}`)).ok)break;}catch{}await pause(100);}
 browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1000,height:700}});
 await page.addInitScript(({markdown})=>{window.__searchEdits=[];window.acquireVsCodeApi=()=>({getState:()=>null,setState:()=>{},postMessage(message){
  if(message.type==='ready')queueMicrotask(()=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document',text:markdown,version:1,base:'file:///search.md',name:'search.md',dirty:false}})));
  if(message.type==='edit')window.__searchEdits.push(message);
 }});},{markdown});
 await page.goto(`http://127.0.0.1:${port}`);await page.locator('.tiptap[contenteditable=true]').waitFor();
 const results=[];
 async function verify(name,reader,index,focus=false) {
  let state;
  for(let i=0;i<30;i++){
   state=await page.evaluate(({reader,index})=>{
    const scroll=document.querySelector('.document-scroll');const box=scroll.getBoundingClientRect();
    const range=reader?Array.from(CSS.highlights.get('reader-current')??[])[0]:null;
    const rect=reader?range?.getBoundingClientRect():document.querySelector('.document-search-current')?.getBoundingClientRect();
    const targetText=reader?range?.startContainer.textContent.slice(Math.max(0,range.startOffset-12),range.startOffset+20):document.querySelector('.document-search-current')?.parentElement.textContent;
    const input=document.querySelector('input[aria-label="查找内容"]');
    return {top:scroll.scrollTop,visible:!!rect&&rect.top>=box.top-2&&rect.bottom<=box.bottom+2&&rect.left>=box.left-2&&rect.right<=box.right+2,targetText,focused:document.activeElement===input};
   },{reader,index});
   if(state.visible&&state.targetText?.includes(index===0?'第一次命中':'第二次命中'))break;
   await pause(100);
  }
  results.push({name,...state,passed:state.visible&&state.targetText?.includes(index===0?'第一次命中':'第二次命中')&&(!focus||state.focused)});
 }
 for(const reader of [false,true]){
  const mode=reader?'阅读':'文档';
  if(reader){await page.getByRole('button',{name:'关闭查找',exact:true}).click();await page.getByRole('button',{name:'阅读',exact:true}).click();await page.locator('.markdown-reading').waitFor();}
  await page.locator('.document-scroll').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
  await page.getByRole('button',{name:'查找',exact:true}).click();const input=page.getByRole('textbox',{name:'查找内容'});await input.fill('跳转目标');
  await verify(mode+'输入即定位第一处',reader,0,true);
  await input.press('Enter');await verify(mode+'Enter 定位下一处',reader,1,true);
  await input.press('Shift+Enter');await verify(mode+'Shift+Enter 定位上一处',reader,0,true);
  await page.getByRole('button',{name:'下一处',exact:true}).click();await verify(mode+'按钮定位下一处',reader,1);
 }
 await page.getByRole('button',{name:'关闭查找',exact:true}).click();
 const longParagraph='# 长段落\n\n'+'长段落内容 '.repeat(2500)+'第一次命中 跳转目标 '+'中间内容 '.repeat(2500)+'第二次命中 跳转目标 '+'结尾内容 '.repeat(1000);
 await page.evaluate(text=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document',text,version:100,base:'file:///search.md',name:'search.md',dirty:false}})),longParagraph);
 await page.getByRole('button',{name:'查找',exact:true}).click();await page.getByRole('textbox',{name:'查找内容'}).fill('跳转目标');
 await verify('阅读长段落内第一处精确定位',true,0,true);
 await page.getByRole('textbox',{name:'查找内容'}).press('Enter');await verify('阅读同一长段落内第二处精确定位',true,1,true);
 await page.getByRole('button',{name:'关闭查找',exact:true}).click();
 const wideCode='# 代码\n\n```text\n'+('普通行\n'.repeat(50))+'x'.repeat(500)+' 第一次命中 跳转目标\n'+('普通行\n'.repeat(50))+'```\n';
 await page.evaluate(text=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document',text,version:101,base:'file:///search.md',name:'search.md',dirty:false}})),wideCode);
 await page.getByRole('button',{name:'文档',exact:true}).click();await page.getByRole('button',{name:'查找',exact:true}).click();await page.getByRole('textbox',{name:'查找内容'}).fill('跳转目标');
 await verify('代码块命中同时纵向与横向定位',false,0,true);
 results.push({name:'搜索导航不改写文档',passed:await page.evaluate(()=>window.__searchEdits.length===0)});
 console.log(JSON.stringify(results,null,2));await writeFile('artifacts/search-scroll-results.json',JSON.stringify(results,null,2));
 if(results.some(result=>!result.passed)){await page.screenshot({path:'artifacts/search-scroll-failure.png'});process.exitCode=1;}
}finally{await browser?.close();server.kill();}
