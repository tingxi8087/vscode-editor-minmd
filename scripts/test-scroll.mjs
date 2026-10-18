import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
const cdp = process.env.SCROLL_CDP;
const port = 5174;
const server = cdp ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const markdown = '# 滚动回归\n\n段落区域\n\n```javascript\n' + Array.from({length: 6}, (_,i)=>`const line${i} = "${'long content '.repeat(25)}";`).join('\n') + '\n```\n\n' + '| ' + Array.from({length:24},(_,i)=>`列${i}`).join(' | ') + ' |\n| ' + Array(24).fill('---').join(' | ') + ' |\n' + ('| ' + Array(24).fill('内容').join(' | ') + ' |\n').repeat(6) + '\n' + Array.from({length:50},(_,i)=>`段落 ${i}：文档应继续滚动。\n\n`).join('');
let browser;
try {
  await mkdir('artifacts', {recursive:true});
  if (!cdp) {
    await writeFile('artifacts/scroll-fixture.md', markdown);
    for(let i=0;i<100;i++){ try {if((await fetch(`http://127.0.0.1:${port}`)).ok)break;} catch {} await pause(100); }
  }
  browser = cdp ? await chromium.connectOverCDP(cdp) : await chromium.launch({channel:'chrome',headless:true});
  const page = cdp ? browser.contexts()[0].pages()[0] : await browser.newPage({viewport:{width:880,height:640}});
  if (!cdp) {
    await page.addInitScript(({markdown})=>{
      let version=1;
      window.acquireVsCodeApi=()=>({getState:()=>null,setState:()=>{},postMessage(message){
        if(message.type==='ready')queueMicrotask(()=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document',text:markdown,version,base:'file:///test.md',name:'test.md',dirty:false}})));
        if(message.type==='edit')queueMicrotask(()=>window.dispatchEvent(new MessageEvent('message',{data:{type:'document',text:message.text,version:++version,base:'file:///test.md',name:'test.md',dirty:true,own:true,seq:message.seq}})));
      }});
    },{markdown});
    await page.goto(`http://127.0.0.1:${port}`);
  }
  const root = cdp ? page.frames().find(f => f.url().includes('fake.html')) ?? page.frames().at(-1) : page;
  await root.locator('.tiptap[contenteditable=true]').waitFor();
  const results=[];
  async function point(target) {
    await target.scrollIntoViewIfNeeded();
    const box=await target.boundingBox(); const container=await root.locator('.document-scroll').boundingBox();
    await page.mouse.move(Math.max(container.x+10,Math.min(box.x+Math.min(100,box.width/2),container.x+container.width-10)),Math.max(container.y+10,Math.min(box.y+box.height/2,container.y+container.height-10)));
  }
  async function vertical(name,selector) {
    const target=root.locator(selector).first(); await point(target);
    const before=await root.locator('.document-scroll').evaluate(el=>el.scrollTop);
    await page.mouse.wheel(0,240); await pause(350);
    const after=await root.locator('.document-scroll').evaluate(el=>el.scrollTop);
    results.push({name,before,after,passed:after>before+20});
  }
  async function horizontal(name,selector) {
    const target=root.locator(selector).first(); await point(target);
    const before=await target.evaluate(el=>el.scrollLeft);
    const beforeY=await root.locator('.document-scroll').evaluate(el=>el.scrollTop);
    await page.mouse.wheel(240,0); await pause(350);
    const after=await target.evaluate(el=>el.scrollLeft);
    const afterY=await root.locator('.document-scroll').evaluate(el=>el.scrollTop);
    results.push({name,before,after,passed:after>before+20 && afterY===beforeY});
  }
  await vertical('文档代码块上纵向滚轮','.tiptap pre');
  await vertical('文档表格上纵向滚轮','.tiptap td');
  await horizontal('长代码保留横向滚动','.tiptap pre');
  await horizontal('宽表格保留横向滚动','.tableWrapper');
  await root.getByRole('button',{name:'阅读',exact:true}).click();
  await root.locator('.markdown-reading').waitFor();
  await vertical('阅读代码块上纵向滚轮','.markdown-reading pre');
  await vertical('阅读表格上纵向滚轮','.markdown-reading td');
  await horizontal('阅读长代码保留横向滚动','.markdown-reading pre');
  console.log(JSON.stringify(results,null,2));
  await writeFile(cdp?'artifacts/scroll-vscode-results.json':'artifacts/scroll-results.json',JSON.stringify(results,null,2));
  if(cdp)await page.screenshot({path:'artifacts/scroll-vscode.png'});
  if(results.some(r=>!r.passed))process.exitCode=1;
} finally { await browser?.close(); server?.kill(); }
