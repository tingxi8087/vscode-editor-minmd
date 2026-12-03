// Installed-extension UI test. Open artifacts/preferences-ui/A.md in isolated VS Code on 9339.
import { writeFile, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const endpoint=process.env.PREFERENCES_CDP ?? 'http://127.0.0.1:9339';
const root=process.cwd(),suffix=process.env.PREFERENCES_UI_RUN??'',folder=root+'/artifacts/preferences-ui'+suffix,user=root+'/artifacts/preferences-ui-user'+suffix,extensions=root+'/artifacts/preferences-ui-extensions'+suffix;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const clients=[];const cache=new Map();
async function connect(target){
 const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve);socket.addEventListener('error',reject);});
 let sequence=0;const requests=new Map(),contexts=[];
 socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.method==='Runtime.executionContextCreated')contexts.push(message.params.context);if(message.id){const pending=requests.get(message.id);if(pending){clearTimeout(pending.timer);requests.delete(message.id);message.error?pending.reject(new Error(message.error.message)):pending.resolve(message.result);}}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;const timer=setTimeout(()=>{requests.delete(id);reject(new Error('Timeout: '+method));},8000);requests.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
 await call('Runtime.enable');const client={socket,call,contexts,url:target.url};clients.push(client);return client;
}
async function evaluate(client,expression,contextId){const result=await client.call('Runtime.evaluate',{expression,contextId,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value;}
async function until(check,label){for(let i=0;i<100;i++){if(await check())return;await pause(100);}throw new Error('Timed out: '+label);}
const targets=await(await fetch(endpoint+'/json/list')).json();const main=await connect(targets.find(target=>target.type==='page'));const run=expression=>evaluate(main,expression);
async function view(name){
 for(let attempt=0;attempt<100;attempt++){
  const targets=await(await fetch(endpoint+'/json/list')).json();
  for(const target of targets.filter(target=>target.type==='iframe')){
   try{
    let client=cache.get(target.id);if(!client){client=await connect(target);cache.set(target.id,client);}
    for(const context of client.contexts.filter(context=>!context.name)){
     if(await evaluate(client,`document.querySelector('.document-name')?.textContent.includes(${JSON.stringify(name)})`,context.id)) {
      const id=new URL(client.url).searchParams.get('id');
      const visible=await run(`(()=>{const e=document.querySelector('iframe[name="${id}"]');if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight&&getComputedStyle(e).visibility!=='hidden';})()`);
      if(visible)return {client,run:expression=>evaluate(client,expression,context.id)};
     }
    }
   }catch{cache.delete(target.id);}
  }
  await pause(100);
 }
 throw new Error('Missing MinMD view '+name);
}
async function mouse(x,y){await main.call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await main.call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await main.call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});await pause(120);}
async function click(v,selector,index=0){const rect=await v.run(`document.querySelectorAll(${JSON.stringify(selector)})[${index}].getBoundingClientRect().toJSON()`);const id=new URL(v.client.url).searchParams.get('id');const offset=await run(`document.querySelector('iframe[name="${id}"]').getBoundingClientRect().toJSON()`);await mouse(offset.x+rect.x+rect.width/2,offset.y+rect.y+rect.height/2);}
async function open(name){execFileSync('code',['--user-data-dir='+user,'--extensions-dir='+extensions,'--reuse-window',folder+'/'+name]);await pause(300);}
async function settings(){return JSON.parse(await readFile(user+'/User/settings.json','utf8'));}
const results=[];const marker='未保存跨模式😀';
try{
 if(process.argv.includes('--reload-check')) {
  const c=await view('C.md');await until(()=>c.run("!!document.querySelector('.markdown-reading')&&!!document.querySelector('.document-outline')"),'restored C view');
  const state=await settings();if(state['minmd.mode']!=='reading'||state['minmd.outlineOpen']!==true)throw new Error('Lost remembered preference');
  results.push('安装版重载后，新 C 恢复统一的阅读与展开大纲状态');
  await writeFile('artifacts/preferences-vscode-reload-results.json',JSON.stringify(results,null,2));console.log(results);
 } else {
 let a=await view('A.md');await until(()=>a.run("!!document.querySelector('.tiptap[contenteditable=true]')"),'A document');
 await click(a,'.outline-toggle');await until(async()=>!(await settings())['minmd.outlineOpen'],'outline saved');
 await click(a,'.mode-buttons button',1);await until(async()=>(await settings())['minmd.mode']==='reading','reading saved');
 await open('B.md');let b=await view('B.md');await until(()=>b.run("!!document.querySelector('.markdown-reading')&&!document.querySelector('.document-outline')"),'B reading and outline closed');results.push('A 的阅读与收起大纲偏好自动应用到新 B');
 await click(b,'.outline-toggle');await click(b,'.mode-buttons button',0);await until(async()=>(await settings())['minmd.mode']==='document'&&(await settings())['minmd.outlineOpen']===true,'document saved');
 await open('A.md');a=await view('A.md');await until(()=>a.run("!!document.querySelector('.tiptap[contenteditable=true]')&&!!document.querySelector('.document-outline')"),'existing A shared state');results.push('B 修改后的文档与展开大纲偏好应用回已打开 A');
 await a.run("(()=>{const editor=document.querySelector('.tiptap[contenteditable=true]');editor.focus();const p=editor.querySelector('p:last-child');const r=document.createRange();r.selectNodeContents(p);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);})()");await pause(100);
 await main.call('Input.insertText',{text:marker});await until(()=>a.run(`document.querySelector('.tiptap').textContent.includes(${JSON.stringify(marker)})`),'typed marker');
 await click(a,'.mode-buttons button',2);await until(async()=>(await settings())['minmd.mode']==='source'&&await run(`document.body.innerText.includes(${JSON.stringify(marker)})`),'native source retained marker');
 if((await readFile(folder+'/A.md','utf8')).includes(marker))throw new Error('Unexpected automatic disk save');results.push('切到原生源码保留未保存输入，未强制写盘');
 await open('B.md');await until(()=>run("document.body.innerText.includes('MinMD: 源码')&&document.body.innerText.includes('# B')"),'B source follows');results.push('其他文件继续跟随源码偏好');
 const status=await run("Array.from(document.querySelectorAll('.statusbar-item')).find(el=>el.textContent.includes('MinMD:')).getBoundingClientRect().toJSON()");await mouse(status.x+status.width/2,status.y+status.height/2);
 await until(()=>run("Array.from(document.querySelectorAll('.quick-input-widget .monaco-list-row')).some(el=>el.textContent.includes('文档'))"),'mode picker');
 const row=await run("Array.from(document.querySelectorAll('.quick-input-widget .monaco-list-row')).find(el=>el.textContent.includes('文档')).getBoundingClientRect().toJSON()");await mouse(row.x+row.width/2,row.y+row.height/2);
 b=await view('B.md');await until(()=>b.run("!!document.querySelector('.tiptap[contenteditable=true]')"),'B document from status');
 await open('A.md');a=await view('A.md');await until(()=>a.run(`!!document.querySelector('.tiptap[contenteditable=true]')&&document.querySelector('.tiptap').textContent.includes(${JSON.stringify(marker)})`),'A unsaved preserved back');results.push('源码状态栏可切回文档，A 的未保存内容仍完整');
 await click(a,'.tiptap > p');
 await main.call('Input.dispatchKeyEvent',{type:'keyDown',key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:4});await main.call('Input.dispatchKeyEvent',{type:'keyUp',key:'s',code:'KeyS',windowsVirtualKeyCode:83,modifiers:4});
 await until(async()=>(await readFile(folder+'/A.md','utf8')).includes(marker),'saved shared document');results.push('跨模式切换后 Cmd+S 正常保存');
 await click(a,'.mode-buttons button',1);await until(async()=>(await settings())['minmd.mode']==='reading','final reading');
 const shot=await main.call('Page.captureScreenshot',{format:'png'});await writeFile('artifacts/preferences-vscode.png',Buffer.from(shot.data,'base64'));
 await writeFile('artifacts/preferences-vscode-results.json',JSON.stringify(results,null,2));console.log(results);
 }
}catch(error){await writeFile('artifacts/preferences-vscode-partial.json',JSON.stringify(results,null,2));throw error;}finally{clients.forEach(client=>client.socket.close());}
