import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
const server=await createServer({root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,optimizeDeps:{noDiscovery:true,include:[]},cacheDir:fileURLToPath(new URL('../node_modules/.vite-tests/registry/',import.meta.url)),server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
after(()=>server.close());
const registry=await server.ssrLoadModule('/src/storage/registry.ts');
let abort=false, completes=0, closed=0;
beforeEach(()=>{
 abort=false;completes=0;closed=0;
 globalThis.indexedDB={open(){
  const request={result:{transaction(){
   const tx={error:null,objectStore(){return {get(){const req={result:{id:'known',folder:'Original folder'},error:null};setTimeout(()=>{
    req.onsuccess?.();
    setTimeout(()=>{if(abort){tx.error=new Error('Commit aborted');tx.onabort?.()}else{completes++;tx.oncomplete?.()}},0);
   },0);return req}}}};return tx;
  },close(){closed++}}};setTimeout(()=>request.onsuccess?.(),0);return request;
 }};
});
test('registry does not expose a remembered handle until its transaction commits',async()=>{
 let finished=false;const result=registry.getProject('known').then(r=>{finished=true;return r});assert.equal(finished,false);assert.equal((await result).folder,'Original folder');assert.equal(completes,1);assert.equal(closed,1);
});
test('a request that succeeds but its transaction aborts is rejected',async()=>{
 abort=true;await assert.rejects(registry.getProject('known'),/Commit aborted/);assert.equal(completes,0);assert.equal(closed,1);
});
