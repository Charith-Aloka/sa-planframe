// Inspect the freshly packaged executable in an isolated WebView2 data folder.
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
const profile = await mkdtemp(join(tmpdir(),'planner-webview-test-'));
const root = resolve(import.meta.dirname,'../..');
const exe = process.env.PLANNER_TEST_EXE || join(root,'target/debug/nex6one-planner.exe');
const child = spawn(exe,[],{windowsHide:true,stdio:'ignore',env:{...process.env,WEBVIEW2_USER_DATA_FOLDER:profile,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=9338'}});
let socket;
const sleep = ms => new Promise(r=>setTimeout(r,ms));
try {
  let pages;
  for(let n=0;n<100;n++){try{pages=await fetch('http://127.0.0.1:9338/json').then(r=>r.json());if(pages.some(p=>p.type==='page'))break;}catch{}await sleep(200);}
  assert.ok(pages?.some(p=>p.type==='page'),'WebView2 debugging endpoint');
  socket=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});
  let id=0;const pending=new Map();const errors=[];
  socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p?.reject(m.error):p?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});socket.send(JSON.stringify({id:i,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);return r.result.value;};
  await send('Runtime.enable');
  for(let n=0;n<100;n++){if(await evaluate('!!document.querySelector(".app")'))break;await sleep(200);}
  const result=await evaluate(`({app:!!document.querySelector('.app'),url:location.href,picker:typeof window.showDirectoryPicker,csp:document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content,title:document.title})`);
  result.csp ||= await evaluate('(async()=> (await fetch(location.href)).headers.get("content-security-policy"))()');
  console.log('Desktop runtime:', JSON.stringify({app:result.app,url:result.url,picker:result.picker,csp:!!result.csp}));
  assert.ok(result.app,'packaged application renders');
  assert.ok(result.csp?.includes("object-src 'none'"),'production CSP');
  assert.ok(!result.url.includes(':1420'),'bundled assets, not a development server');
  assert.equal(await evaluate('(async()=>{const dir=await navigator.storage.getDirectory();const f=await dir.getFileHandle("native-test.txt",{create:true});const s=await f.createWritable();await s.write("native persistence");await s.close();return await(await f.getFile()).text();})()'),'native persistence');
  result.opfs=true; result.errors=errors; result.profile=profile;
  await evaluate('window.inlineProbe=false; const script=document.createElement("script"); script.textContent="window.inlineProbe=true"; document.body.append(script); "inserted"');
  assert.equal(await evaluate('window.inlineProbe'),false,'CSP blocks an untrusted inline script');result.inlineScriptBlocked=true;
  await evaluate('document.querySelector(".activity-bar button[aria-label=Settings]").click()');
  for(let n=0;n<100;n++){if(await evaluate('!!document.querySelector(".settings-page")'))break;await sleep(100);}
  assert.equal(await evaluate('document.querySelector(".settings-header h1")?.textContent'),'Settings','packaged settings page loads');
  await evaluate('document.querySelector("input[name=settings-theme][value=dark]").click()');
  await sleep(100);
  assert.equal(await evaluate('document.documentElement.dataset.theme'),'dark','packaged settings theme applies');
  result.settingsPage=true;result.settingsTheme=true;
  const main=(await readdir(join(root,'app/dist/assets'))).find(p=>/^index-.*\.js$/.test(p));
  const storeResult=await evaluate(`(async()=>{const mod=await import('/assets/${main}');const store=Object.values(mod).find(v=>typeof v==='function'&&typeof v.getState==='function'&&v.getState().project); if(!store)return false; window.releaseStore=store; return true;})()`);
  result.storeAccessible=storeResult;
  if(storeResult){
    for(const activity of ['security','ai','markdown','build','explorer']){await evaluate(`releaseStore.getState().setActivity('${activity}')`);await sleep(150);}
    result.activities=5;
  }
  if (process.argv.includes('--physical')) {
    const testRoot=join(root,'.tmp-test-results/native-folders');await mkdir(testRoot,{recursive:true});
    const folder=await mkdtemp(join(testRoot,'project-'));
    await evaluate('window.physicalPick = showDirectoryPicker({mode:"readwrite"}).then(h => {window.physicalHandle=h; return "selected";}, e => ({error:e.name,message:e.message})); "picker started"');
    const helper=spawn('powershell.exe',['-NoProfile','-File',join(root,'app/scripts/select-test-folder.ps1'),'-AppProcessId',String(child.pid),'-TestFolder',folder],{windowsHide:true,stdio:['ignore','pipe','pipe']});
    let output='';helper.stdout.on('data',d=>output+=d);helper.stderr.on('data',d=>output+=d);
    const code=await new Promise(r=>helper.on('exit',r));
    if(code!==0) console.log('Picker result:',await evaluate('Promise.race([window.physicalPick,new Promise(r=>setTimeout(()=>r("dialog pending"),500))])'));
    assert.equal(code,0,output);
    const picked=await evaluate('window.physicalPick');assert.equal(picked,'selected',JSON.stringify(picked));
    assert.equal(await evaluate('(async()=>{const f=await physicalHandle.getFileHandle("physical-check.md",{create:true});const w=await f.createWritable();await w.write("Physical folder save verified");await w.close();return await(await f.getFile()).text();})()'),'Physical folder save verified');
    assert.equal(await readFile(join(folder,'physical-check.md'),'utf8'),'Physical folder save verified');
    result.physicalFolder=folder;result.physicalWrite=true;
  }
  const evidence=join(root,'.tmp-test-results/desktop');await mkdir(evidence,{recursive:true});await writeFile(join(evidence,'desktop.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({...result,csp:'verified in response headers'},null,2));
  assert.deepEqual(errors,[]);
} finally {socket?.close();child.kill();}
