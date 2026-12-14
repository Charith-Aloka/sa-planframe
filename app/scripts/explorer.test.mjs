import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
const memory = new Map();
globalThis.localStorage = {getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
globalThis.window = {addEventListener(){},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})};
globalThis.document = {addEventListener(){},visibilityState:'hidden'};
const server = await createServer({root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,optimizeDeps:{noDiscovery:true,include:[]},cacheDir:fileURLToPath(new URL('../node_modules/.vite-tests/explorer/',import.meta.url)),server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
after(()=>server.close());
const load = name=>server.ssrLoadModule('/src/'+name);
const {useStore}=await load('store/useStore.ts');
const {projectFiles,readPlanFiles}=await load('model/files.ts');
const {planImport}=await load('model/importPlan.ts');
const {filePath,viewFile}=await load('model/paths.ts');
const {foldersForSelection,matchingParts}=await load('model/explorer.ts');
const {buildContext,flowMermaid}=await load('model/context.ts');
const {splitNotes,joinNotes,shiftHeadings}=await load('model/sections.ts');
const {architectureDocument}=await load('model/document.ts');
const {parseMarkdown}=await load('components/right/MarkdownView.tsx');
const {tablesOf,tableLinks,columnRows}=await load('model/data.ts');
const {panelLayout}=await load('model/panels.ts');
const s=()=>useStore.getState();
const part=(id,type,name,parent)=>({id,type,name,slug:(parent?type+'/':'')+name.toLowerCase().replaceAll(' ','-'),...(parent?{parent}:{}),props:[],body:''});
function fixture(){
 const elements=[part('SVC-01','service','Outer'),part('SVC-02','service','Nested','SVC-01'),part('UC-01','usecase','Deep flow','SVC-02'),part('SVC-03','service','Other')];
 elements[2].flow=[{from:'SVC-02',to:'SVC-03',text:'Call another service',fail:'Retry'}];
 return {name:'Explore regression',elements,relations:[{id:'R-001',from:'SVC-02',to:'UC-01',kind:'calls'}],features:[],views:[
 {id:'overview',name:'System',level:'system',frames:[],items:[{id:'SVC-01',x:0,y:0},{id:'SVC-03',x:500,y:0}]},
 {id:'inner-svc-01',owner:'SVC-01',name:'Outer',level:'inside',frames:[],items:[{id:'SVC-02',x:30,y:30}]},
 {id:'inner-svc-02',owner:'SVC-02',name:'Nested',level:'inside',frames:[{id:'GRP-01',label:'Calls',tone:'group',x:0,y:0,w:350,h:150,members:['UC-01']}],items:[{id:'UC-01',x:30,y:30},{id:'SVC-03',x:500,y:0,ref:true}]}
 ]};
}
beforeEach(()=>useStore.setState({project:fixture(),viewId:'overview',source:null,sel:null,selection:[],viewOnly:false,past:[],future:[],lastEdit:{key:'',at:0},pendingDelete:null,useCase:null,openFolders:[],rightOpen:true,tab:'file',activity:'explorer',lens:'architecture',layerQuery:'',layerModule:null,layerApp:null,apiQuery:'',featureEdit:null,shownFeature:null,clipboard:null}));

test('deep file and inner-view paths include every owning container',()=>{
 assert.equal(filePath(s().project,s().project.elements[2]),'services/outer/service/nested/usecase/deep-flow.md');
 assert.equal(viewFile(s().project,s().project.views[2]),'services/outer/service/nested/inner.canvas');
});
test('nested files and views survive export, import and a second export',()=>{
 const before=projectFiles(s().project,'test'); const read=readPlanFiles(before,null);
 assert.deepEqual(read.problems.filter(p=>p.level==='error'),[]);
 const p=planImport(s().project,read,{mode:'replace',deleteMissing:false}).project;
 assert.equal(p.elements.find(e=>e.id==='UC-01').parent,'SVC-02');
 assert.equal(p.elements.find(e=>e.id==='UC-01').slug,'usecase/deep-flow');
 assert.equal(projectFiles(p,'test')['services/outer/service/nested/usecase/deep-flow.md'],before['services/outer/service/nested/usecase/deep-flow.md']);
 assert.ok(p.views.some(v=>v.owner==='SVC-02'));
});
test('selecting a deep part reveals all ancestors in Names and Files',()=>{
 s().inspect('UC-01');
 for(const key of ['services','inner:SVC-01','inner:SVC-02','files:services','files:services/outer/service/nested/usecase']) assert.ok(s().openFolders.includes(key),key);
 assert.equal(s().viewId,'inner-svc-02');
});
test('tree matching includes deep ancestors but excludes unrelated parts',()=>{
 assert.deepEqual([...matchingParts(s().project,'deep flow')].sort(),['SVC-01','SVC-02','UC-01']);
 assert.equal(matchingParts(s().project,'  '),null);
});
test('inspection reopens Details and clears filters that could conceal the part',()=>{
 useStore.setState({rightOpen:false,tab:'context',layerQuery:'hidden',layerModule:'old',layerApp:'old',apiQuery:'old'}); s().inspect('UC-01');
 assert.equal(s().rightOpen,true);assert.equal(s().tab,'file');assert.equal(s().layerQuery,'');assert.equal(s().layerModule,null);assert.equal(s().apiQuery,'');
});
test('renaming opens a hidden details panel',()=>{useStore.setState({sel:'SVC-01',rightOpen:false});s().requestRename();assert.equal(s().rightOpen,true)});
test('copying a container preserves descendants, their flows, layouts and explicit groups',()=>{
 s().select('SVC-01');s().copySelection();s().paste();
 const root=s().project.elements.find(e=>e.name==='Outer'&&e.id!=='SVC-01');
 const child=s().project.elements.find(e=>e.parent===root.id);const uc=s().project.elements.find(e=>e.parent===child.id);
 assert.ok(root&&child&&uc); assert.equal(s().selection.length,1);
 assert.equal(uc.flow[0].from,child.id);assert.equal(uc.flow[0].to,'SVC-03');
 const view=s().project.views.find(v=>v.owner===child.id);assert.deepEqual(view.frames[0].members,[uc.id]);assert.notEqual(view.frames[0].id,'GRP-01');
 assert.ok(view.items.some(i=>i.id==='SVC-03'&&i.ref));
 assert.ok(s().project.relations.some(r=>r.from===child.id&&r.to===uc.id));
 s().undo();assert.equal(s().project.elements.length,4);s().redo();assert.equal(s().project.elements.length,7);
});
test('copied parts start planned without claiming original code or build evidence',()=>{
 s().updateElement('SVC-01',{body:'Original'});useStore.setState(st=>({project:{...st.project,elements:st.project.elements.map(e=>e.id==='SVC-01'?{...e,build:'done',code:'src/original'}:e)}}));
 s().select('SVC-01');s().duplicateSelection();const copy=s().project.elements.find(e=>e.name==='Outer'&&e.id!=='SVC-01');assert.equal(copy.build,undefined);assert.equal(copy.code,undefined);
});
test('cutting a populated container asks first and Cancel preserves the whole tree',()=>{
 s().select('SVC-01');s().cutSelection();assert.ok(s().pendingDelete);assert.equal(s().project.elements.length,4);s().cancelDelete();assert.equal(s().project.elements.length,4);
});
test('confirmed cut can paste the full nested content back',()=>{
 s().select('SVC-01');s().cutSelection();s().confirmDelete();assert.equal(s().project.elements.length,1);s().paste();assert.equal(s().project.elements.length,4);assert.equal(s().project.views.length,3);
});
test('deleting a flow endpoint preserves text and failure handling as a note',()=>{
 s().deleteElement('SVC-03');const st=s().project.elements.find(e=>e.id==='UC-01').flow[0];assert.deepEqual(st,{text:'Call another service',fail:'Retry'});
 s().undo();assert.equal(s().project.elements.find(e=>e.id==='UC-01').flow[0].to,'SVC-03');
});
test('deleting an owner removes lines to groups inside its deleted view',()=>{
 s().addRelation('SVC-03','GRP-01');s().deleteElement('SVC-01');assert.equal(s().project.relations.length,0);
});
test('deleting the open use case closes its page',()=>{s().openUseCase('UC-01');s().deleteElement('UC-01');assert.equal(s().useCase,null)});
test('a renamed part or one with flow content asks before deletion',()=>{s().askDeleteElement('UC-01');assert.ok(s().pendingDelete);assert.ok(s().pendingDelete.details.some(d=>d.includes('flow step')))});
test('line selection finds a view that includes group endpoints',()=>{s().addRelation('SVC-03','GRP-01');const id=s().sel;s().enterView('overview');s().inspect(id);assert.equal(s().viewId,'inner-svc-02')});
test('connections reject missing symbols, outlines and generated bands',()=>{const n=s().project.relations.length;s().addRelation('SVC-01','missing');s().addRelation('SVC-01','BND-SVC-01');s().addRelation('missing','SVC-01');assert.equal(s().project.relations.length,n)});
test('duplicate connections select the existing line instead of duplicating it',()=>{s().addRelation('SVC-02','UC-01');assert.equal(s().sel,'R-001');assert.equal(s().project.relations.length,1)});
test('a hidden symbol can be restored to its diagram and undone',()=>{s().removeFromView('SVC-01');s().showOnView('SVC-01');assert.ok(s().project.views[0].items.some(i=>i.id==='SVC-01'&&!i.ref));s().undo();assert.ok(!s().project.views[0].items.some(i=>i.id==='SVC-01'))});
test('multi-selection context includes every selected part and full selected notes',()=>{s().updateElement('SVC-03',{body:'Specific requirements for Other'});const text=buildContext(s().project,['SVC-01','SVC-03'],'test');assert.ok(text.includes('2 selected parts'));assert.ok(text.includes('Specific requirements for Other'));assert.ok(text.includes('UC-01'));assert.ok(!text.includes('plan of the whole system'))});
test('single-container context includes descendants at every depth',()=>{const text=buildContext(s().project,'SVC-01','test');assert.ok(text.includes('UC-01'))});
test('context for a group connection includes the group members',()=>{s().addRelation('SVC-03','GRP-01');const text=buildContext(s().project,s().sel,'test');assert.ok(text.includes('UC-01'))});
test('Mermaid identifiers remain distinct and names cannot break quoted labels',()=>{const p=s().project;p.elements[0].name='A "quoted" <service>';const text=flowMermaid(p,p.elements,p.relations);assert.ok(text.includes('#quot;'));assert.ok(text.includes('#lt;'));assert.ok(text.includes('nSVC_2d_01'));});
test('notes do not split sections inside nested or mismatched Markdown fences',()=>{const body='Intro\n~~~~markdown\n```js\n## Code heading\n```\n~~~~\n\n## Real section\nText';const n=splitNotes(body);assert.deepEqual(n.sections.map(s=>s.heading),['Real section']);assert.equal(joinNotes(n),body)});
test('resizing keeps user panel preferences and a usable canvas at ordinary widths',()=>{const widths=panelLayout(1280,248,380);assert.deepEqual(widths,{left:248,right:380,overlay:false});const narrow=panelLayout(768,248,380);assert.equal(narrow.overlay,true);assert.ok(narrow.right<=720)});
test('view-only permits inspection but blocks hiding, restoring, connecting and pasting',()=>{s().select('SVC-01');s().copySelection();s().setViewOnly(true);const p=s().project;s().showOnView('UC-01');s().removeFromView('SVC-01');s().addRelation('SVC-01','SVC-03');s().paste();assert.equal(s().project,p);s().inspect('UC-01');assert.equal(s().sel,'UC-01')});
function dataFixture(){const p=fixture();p.elements.push(part('DB-01','database','Store'),part('ENT-01','entity','users','DB-01'),part('ENT-02','entity','orders','DB-01'));useStore.setState({project:p});s().setColumns('ENT-01',[{name:'id',type:'uuid',rules:'primary key'}]);s().setColumns('ENT-02',[{name:'id',type:'uuid',rules:'primary key'},{name:'user_id',type:'uuid',rules:'nullable'}]);}
test('renaming a table preserves inferred foreign keys with an explicit destination',()=>{dataFixture();assert.equal(tableLinks(tablesOf(s().project)).length,1);s().updateElement('ENT-01',{name:'accounts'});const links=tableLinks(tablesOf(s().project));assert.equal(links.length,1);assert.equal(links[0].to,'ENT-01');assert.ok(s().project.elements.find(e=>e.id==='ENT-02').body.includes('accounts.id'))});
test('renaming a referenced primary key updates incoming foreign keys',()=>{dataFixture();s().setColumns('ENT-01',[{name:'user_key',type:'uuid',rules:'primary key'}]);assert.ok(s().project.elements.find(e=>e.id==='ENT-02').body.includes('users.user_key'));assert.equal(tableLinks(tablesOf(s().project)).length,1)});
test('removing a referenced column unlinks dependent columns without deleting them',()=>{dataFixture();s().setColumns('ENT-01',[]);const rows=columnRows(tablesOf(s().project).find(t=>t.key==='ENT-02'));assert.ok(rows.find(r=>r.name==='user_id').rules.includes('no fk'));assert.equal(tableLinks(tablesOf(s().project)).length,0)});

test('a cut preserves implementation metadata on its single moved copy',()=>{
 useStore.setState(st=>({project:{...st.project,elements:st.project.elements.map(e=>e.id==='SVC-01'?{...e,build:'done',code:'src/outer'}:e)}}));
 s().select('SVC-01');s().cutSelection();s().confirmDelete();s().paste();const moved=s().project.elements.find(e=>e.name==='Outer');assert.equal(moved.build,'done');assert.equal(moved.code,'src/outer');assert.equal(s().clipboard,null);
});
test('table deletion clears foreign-key rules but keeps dependent columns',()=>{
 dataFixture();s().askDeleteElement('ENT-01');assert.ok(s().pendingDelete.details.some(d=>d.includes('foreign-key')));s().confirmDelete();const cols=columnRows(tablesOf(s().project).find(t=>t.key==='ENT-02'));assert.ok(cols.some(c=>c.name==='user_id'&&c.rules.includes('no fk')));s().undo();assert.equal(tableLinks(tablesOf(s().project)).length,1);
});
test('deleting all columns does not resurrect a legacy fields property',()=>{
 dataFixture();s().setField('ENT-01','fields','id, old_name');s().setColumns('ENT-01',[]);assert.equal(tablesOf(s().project).find(t=>t.key==='ENT-01').columns.length,0);
});
test('a link conversion previews its column removal and Cancel preserves the schema',()=>{
 dataFixture();const before=structuredClone(s().project);s().askConvertLink('ENT-02','user_id','nn');assert.ok(s().pendingDelete);assert.deepEqual(s().project,before);s().cancelDelete();assert.deepEqual(s().project,before);s().askConvertLink('ENT-02','user_id','nn');s().confirmDelete();assert.equal(tablesOf(s().project).filter(t=>t.db?.id==='DB-01').length,3);s().undo();assert.deepEqual(s().project,before);
});
test('standalone table links can be edited without a database owner',()=>{
 dataFixture();useStore.setState(st=>({project:{...st.project,elements:st.project.elements.map(e=>e.type==='entity'?{...e,parent:undefined}:e)}}));s().setLink('ENT-02','user_id',{one:true});assert.equal(tableLinks(tablesOf(s().project))[0].one,true);s().setLink('ENT-02','user_id',{unlink:true});assert.equal(tableLinks(tablesOf(s().project)).length,0);
});

test('creating a missing inner diagram includes already-owned parts',()=>{useStore.setState(st=>({project:{...st.project,views:st.project.views.filter(v=>v.owner!=='SVC-01')}}));s().createInnerView('SVC-01');assert.ok(s().project.views.find(v=>v.owner==='SVC-01').items.some(i=>i.id==='SVC-02'&&!i.ref))});
test('a written flow adds participants to a use-case context without requiring direct use-case lines',()=>{const text=buildContext(s().project,'UC-01','test');assert.ok(text.includes('SVC-03'));assert.ok(text.includes('Other'))});

test('partially chosen use-case endpoints, notes and failure text survive a full file round trip',()=>{
 const flow=[{from:'UC-01',text:'Choose a destination later',fail:'Preserve retry handling'},{to:'SVC-03',text:'Choose a caller later'}];
 s().setFlow('UC-01',flow);
 const read=readPlanFiles(projectFiles(s().project,'test'),null);
 const p=planImport(s().project,read,{mode:'replace',deleteMissing:false}).project;
 assert.deepEqual(p.elements.find(e=>e.id==='UC-01').flow,flow);
});
test('a missing flow endpoint does not erase the other valid endpoint',()=>{
 const p=fixture();p.elements[2].flow=[{from:'missing',to:'SVC-03',text:'Keep the target',fail:'Retry later'}];
 const read=readPlanFiles(projectFiles(p,'test'),null);
 assert.deepEqual(read.elements.find(e=>e.id==='UC-01').flow,[{to:'SVC-03',text:'Keep the target',fail:'Retry later'}]);
 assert.ok(read.problems.some(x=>x.text.includes('missing endpoint')));
});
test('export heading shifts preserve code headings inside long and tilde fences',()=>{
 const source='## Outside\n````markdown\n# Keep code heading\n```js\n## Still code\n```\n````\n~~~text\n# Keep tilde heading\n~~~\n### Final';
 const shifted=shiftHeadings(source,2);
 assert.ok(shifted.startsWith('#### Outside'));
 for(const line of ['# Keep code heading','## Still code','# Keep tilde heading'])assert.ok(shifted.includes('\n'+line+'\n'));
 assert.ok(shifted.endsWith('##### Final'));
});
test('the Markdown reader respects fence type and length and keeps nested examples as code',()=>{
 const text='Intro\n~~~~markdown\n```js\n# Example\n```\n~~~~\n\n## After';
 const blocks=parseMarkdown(text);
 assert.deepEqual(blocks.map(b=>b.kind),['p','code','h']);
 assert.equal(blocks[1].code,'```js\n# Example\n```');
 const long=parseMarkdown('````text\n```\n# Kept\n````')[0];assert.equal(long.code,'```\n# Kept');
 const indented=parseMarkdown('  ~~~text\ncontent\n  ~~~')[0];assert.equal(indented.code,'content');
});
test('architecture export keeps blank lines and heading-like text inside code examples',()=>{
 const p=fixture();const code='```python\n# Keep this comment\n\n\nprint("example")\n```';p.elements[0].body='## Setup\n'+code;
 const doc=architectureDocument(p,'test');assert.ok(doc.includes('#### Setup'));assert.ok(doc.includes(code));
});
test('architecture handoff includes security decisions, checklist evidence and accepted-risk reasons',()=>{
 const p=fixture();p.security={notes:'Review decision retained',secrets:[],threats:[],checklist:[{id:'CHK-1',standard:'ASVS',text:'Review authorization',done:false,note:'Needs manual verification',links:['evidence/access.md']}],accepted:[{key:'known-design-risk',why:'Isolated development environment'}]};
 const doc=architectureDocument(p,'test');
 for(const text of ['Review decision retained','Review authorization','Needs manual verification','evidence/access.md','known-design-risk','Isolated development environment'])assert.ok(doc.includes(text),text);
});
test('bulk build changes include nested code parts, preserve code paths and undo together',()=>{
 s().setCode('UC-01','src/flow.ts');
 const p=structuredClone(s().project);p.elements.push(part('ACT-01','actor','Person','SVC-02'));useStore.setState({project:p});
 s().setBuild(['SVC-01'],'done',true);
 for(const id of ['SVC-01','SVC-02','UC-01'])assert.equal(s().project.elements.find(e=>e.id===id).build,'done');
 assert.equal(s().project.elements.find(e=>e.id==='UC-01').code,'src/flow.ts');assert.equal(s().project.elements.find(e=>e.id==='ACT-01').build,undefined);
 s().undo();assert.equal(s().project.elements.find(e=>e.id==='UC-01').build,undefined);assert.equal(s().project.elements.find(e=>e.id==='UC-01').code,'src/flow.ts');
});
test('all catalog symbols retain their IDs, names and types through the project file format',async()=>{
 const {TYPES}=await load('model/catalog.ts');const p={name:'Catalog round trip',elements:Object.keys(TYPES).map((t,i)=>part('PART-'+i,t,'Example '+i)),relations:[],features:[],views:[{id:'overview',name:'System',level:'system',frames:[],items:[]}]};
 const read=readPlanFiles(projectFiles(p,'test'),null);
 assert.deepEqual(read.problems.filter(x=>x.level==='error'),[]);
 const got=planImport(p,read,{mode:'replace',deleteMissing:false}).project;
 const list=els=>els.map(({id,type,name})=>({id,type,name})).sort((a,b)=>a.id.localeCompare(b.id));
 assert.deepEqual(list(got.elements),list(p.elements));
});

