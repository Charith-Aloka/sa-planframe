import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

const memory = new Map();
globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
globalThis.document = { addEventListener() {}, visibilityState: 'hidden' };
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: fileURLToPath(new URL('../node_modules/.vite-tests/flowcharts/', import.meta.url)), server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' });
after(() => server.close());
const load = name => server.ssrLoadModule('/src/' + name);
const { useStore } = await load('store/useStore.ts');
const { TYPES, CATEGORIES, defaultKind, canHaveInner } = await load('model/catalog.ts');
const { FLOWCHART_STEPS, NEW_FLOWCHART_TYPES, flowRanks, isFlowStep } = await load('model/flowchart.ts');
const { emptyProject } = await load('model/project.ts');
const { projectFiles, readPlanFiles } = await load('model/files.ts');
const { planImport } = await load('model/importPlan.ts');
const { TEMPLATES, templateProject } = await load('model/templates.ts');
const { arrangeInner } = await load('model/layout.ts');
const { SHAPES, SHAPE_OF } = await load('components/shapes.ts');
const { Icon } = await load('components/Icon.tsx');
const { quickTypes } = await load('components/QuickAdd.tsx');
const { typeZone } = await load('model/security.ts');
const { dfdKind } = await load('model/threatModel.ts');
const { isBuildable } = await load('model/build.ts');
const { planGaps } = await load('model/gaps.ts');
const { planSpec, typesMarkdown } = await load('model/skillData.ts');
const { flowMermaid } = await load('model/context.ts');
const { choicesFor } = await load('model/fieldChoices.ts');
const { routeLines } = await load('model/routing.ts');
const info = { description: 'Request approvals', kind: 'Internal tool', size: 'Small', stack: '', created: '2026-10-25' };
const blank = () => emptyProject('Flowchart test', info);
const s = () => useStore.getState();
const template = TEMPLATES.find(t => t.id === 'flowchart');
const example = () => ({ ...templateProject(template, blank()), info });
const line = (from, to, kind = 'then') => ({ id: from + '-' + to, from, to, kind });
beforeEach(() => useStore.setState({ project: blank(), viewId: 'overview', source: null, sel: null, selection: [], viewOnly: false, past: [], future: [], lastEdit: { key: '', at: 0 }, pendingDelete: null, useCase: null, openFolders: [], rightOpen: true, tab: 'file', activity: 'explorer', lens: 'architecture', featureEdit: null, shownFeature: null, clipboard: null }));

test('every type appears once in the library and flowchart shapes have drawable icons and text space', () => {
  const listed = CATEGORIES.flatMap(c => c.types);
  assert.deepEqual([...listed].sort(), Object.keys(TYPES).sort());
  assert.equal(new Set(listed).size, listed.length);
  assert.equal(new Set(Object.values(TYPES).map(t => t.prefix)).size, listed.length);
  const flow = CATEGORIES.find(c => c.id === 'flowcharts').types;
  for (const type of ['flowchart', ...FLOWCHART_STEPS]) {
    assert.ok(flow.includes(type), type);
    const shape = SHAPES[SHAPE_OF[type]];
    assert.ok(shape.svg(shape.w, shape.h).length > 0, type);
    assert.ok(shape.w > shape.inset[1] + shape.inset[3] + 20, type);
    assert.ok(shape.h > shape.inset[0] + shape.inset[2] + 16, type);
    const icon = renderToStaticMarkup(createElement(Icon, { name: type }));
    assert.match(icon, /<(path|rect|circle)/, type);
  }
});

test('flow steps default to then while architecture and annotation connections keep their meaning', () => {
  for (const from of FLOWCHART_STEPS) for (const to of FLOWCHART_STEPS) assert.equal(defaultKind(from, to), 'then', `${from} -> ${to}`);
  assert.equal(defaultKind('gateway', 'service'), 'routes');
  assert.equal(defaultKind('service', 'database'), 'reads/writes');
  assert.equal(defaultKind('note', 'subprocess'), 'about');
  for (const type of FLOWCHART_STEPS) {
    assert.ok(quickTypes(type, 'right').every(isFlowStep), type);
    assert.ok(quickTypes(type, 'left').every(isFlowStep), type);
  }
});

test('new symbols can be created by hand inside a chart, with a separate editable subprocess', () => {
  const owner = s().addElement('flowchart', { x: 0, y: 0 });
  s().createInnerView(owner);
  for (const type of NEW_FLOWCHART_TYPES.filter(t => t !== 'flowchart')) {
    const id = s().addElement(type, 'auto');
    assert.equal(s().project.elements.find(e => e.id === id).parent, owner);
    assert.ok(s().project.views.find(v => v.owner === owner).items.some(i => i.id === id));
  }
  const sub = s().project.elements.find(e => e.type === 'subprocess');
  assert.ok(canHaveInner(sub.type));
  s().createInnerView(sub.id);
  const child = s().addElement('task', 'auto');
  assert.equal(s().project.elements.find(e => e.id === child).parent, sub.id);
  assert.ok(choicesFor(s().project, s().project.elements.find(e => e.type === 'offpage'), 'continues in').options.some(o => o.value.includes(sub.name)));
});

test('nested diagrams, fields, IDs and branch notes survive a complete project file round trip', () => {
  const p = example();
  for (const type of NEW_FLOWCHART_TYPES.filter(type => !p.elements.some(e => e.type === type))) {
    const owner = p.elements.find(e => e.type === 'flowchart');
    p.elements.push({ id: TYPES[type].prefix + '-99', type, name: type, slug: 'steps/' + type, parent: owner.id, props: [['reference', 'A']], body: '## Notes\nA developer describes this step.' });
  }
  const parsed = readPlanFiles(projectFiles(p, '2026-10-25'), null);
  assert.deepEqual(parsed.problems.filter(x => x.level === 'error'), []);
  const result = planImport(blank(), parsed, { mode: 'replace', deleteMissing: false }).project;
  for (const e of p.elements) {
    const read = result.elements.find(x => x.id === e.id);
    assert.equal(read.type, e.type); assert.equal(read.name, e.name); assert.equal(read.parent, e.parent);
    for (const [key, value] of e.props.filter(([, value]) => value)) assert.ok(read.props.some(([k, v]) => k === key && v === value));
  }
  assert.deepEqual(result.relations.map(r => [r.id, r.from, r.to, r.kind, r.note]).sort(), p.relations.map(r => [r.id, r.from, r.to, r.kind, r.note]).sort());
  for (const v of p.views.filter(v => v.owner)) assert.ok(result.views.some(x => x.owner === v.owner));
});

test('flow ranks keep a merge after both branches and ignore explanatory links', () => {
  const edges = [line('start', 'decision'), line('decision', 'short'), line('decision', 'long'), line('long', 'longer'), line('short', 'merge'), line('longer', 'merge'), line('merge', 'end'), line('end', 'start', 'about')];
  const rank = flowRanks(['start', 'decision', 'short', 'long', 'longer', 'merge', 'end'], edges);
  assert.equal(rank.get('start'), 0);
  assert.ok(rank.get('merge') > rank.get('short'));
  assert.ok(rank.get('merge') > rank.get('longer'));
  assert.ok(rank.get('end') > rank.get('merge'));
});

test('return loops, self loops, disconnected steps and cycles have finite deterministic ranks', () => {
  const ids = ['start', 'input', 'decision', 'work', 'end', 'loose', 'cycle-a', 'cycle-b'];
  const edges = [line('start', 'input'), line('input', 'decision'), line('decision', 'input'), line('decision', 'work'), line('work', 'end'), line('work', 'work'), line('cycle-a', 'cycle-b'), line('cycle-b', 'cycle-a')];
  const ranks = flowRanks(ids, edges);
  assert.equal(ranks.size, ids.length);
  assert.ok([...ranks.values()].every(n => Number.isFinite(n) && n >= 0 && n < ids.length));
  assert.ok(ranks.get('input') < ranks.get('decision'));
  assert.ok(ranks.get('decision') < ranks.get('end'));
  assert.deepEqual(flowRanks(ids, edges), ranks);
});

test('arrangement follows branches without overlapping boxes or losing nested views and loop edges', () => {
  const p = example();
  const view = p.views.find(v => p.elements.find(e => e.id === v.owner)?.type === 'flowchart');
  const before = JSON.stringify(p.relations);
  arrangeInner(p, view);
  const boxes = view.items.filter(i => !i.ref).map(i => ({ ...i, ...SHAPES[SHAPE_OF[p.elements.find(e => e.id === i.id).type]] }));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, a.id + ' overlaps ' + b.id);
  }
  const start = boxes.find(b => p.elements.find(e => e.id === b.id).name === 'Start');
  const end = boxes.find(b => p.elements.find(e => e.id === b.id).name === 'End');
  assert.ok(start.x < end.x);
  const positions = JSON.stringify(view.items);
  arrangeInner(p, view);
  assert.equal(JSON.stringify(view.items), positions);
  assert.equal(JSON.stringify(p.relations), before);
  assert.equal(p.views.filter(v => v.owner).length, 2);
});

test('new flowchart symbols stay out of implementation totals and runtime security classifications', () => {
  for (const type of NEW_FLOWCHART_TYPES) {
    assert.equal(isBuildable(type), false, type);
    assert.equal(typeZone(type), null, type);
    assert.equal(dfdKind(type), null, type);
  }
  assert.equal(isBuildable('service'), true);
  assert.equal(dfdKind('database'), 'store');
});

test('flow return arrows clear intervening steps and stay separate from forward arrows', () => {
  const boxes = new Map([['input', {x:0,y:100,w:180,h:80}], ['middle', {x:240,y:20,w:180,h:80}], ['check', {x:480,y:100,w:160,h:100}]]);
  const lines = [line('input', 'check'), line('check', 'input')];
  const flow = routeLines(lines, boxes, true);
  assert.equal(flow.get('input-check').from, 'right');
  assert.equal(flow.get('check-input').from, 'top');
  assert.equal(flow.get('check-input').to, 'top');
  assert.ok(flow.get('check-input').loopY < boxes.get('middle').y - 24);
  const architecture = routeLines(lines, boxes);
  assert.equal(architecture.get('check-input').loopY, undefined);
});

test('completeness asks for empty chart interiors without demanding an artificial outside connection', () => {
  const p = example();
  assert.deepEqual(planGaps(p).filter(g => g.area === 'inside' || g.area === 'lines'), []);
  const chart = p.elements.find(e => e.type === 'flowchart');
  p.elements = [chart]; p.relations = []; p.views = [p.views[0]];
  const gaps = planGaps(p);
  assert.ok(gaps.some(g => g.area === 'inside' && g.id === chart.id));
  assert.ok(!gaps.some(g => g.area === 'lines' && g.id === chart.id));
});

test('copying and deleting a chart preserve branch labels, nested contents, confirmations and Undo', () => {
  useStore.setState({ project: example() });
  const chart = s().project.elements.find(e => e.type === 'flowchart');
  s().select(chart.id); s().duplicateSelection();
  const copied = s().project.elements.find(e => e.type === 'flowchart' && e.id !== chart.id);
  assert.ok(copied);
  const children = s().project.elements.filter(e => e.parent === copied.id);
  assert.equal(children.length, 8);
  const sub = children.find(e => e.type === 'subprocess');
  assert.equal(s().project.elements.filter(e => e.parent === sub.id).length, 3);
  assert.ok(s().project.relations.some(r => children.some(e => e.id === r.from) && r.note === 'No: correct details'));
  s().askDeleteElement(copied.id); assert.ok(s().pendingDelete);
  s().deleteElement(copied.id); assert.ok(!s().project.elements.some(e => e.id === sub.id));
  s().undo(); assert.ok(s().project.elements.some(e => e.id === sub.id));
  useStore.setState({ viewOnly: true });
  const before = s().project;
  s().deleteElement(chart.id); assert.equal(s().project, before);
});

test('AI instructions and Mermaid handoff retain flowchart types, branches and supported shapes', () => {
  const spec = planSpec();
  const guide = typesMarkdown();
  for (const type of NEW_FLOWCHART_TYPES) { assert.ok(spec.types[type]); assert.ok(guide.includes('`' + type + '`')); }
  assert.match(guide, /branch labels/);
  const p = example();
  const diagram = flowMermaid(p, p.elements, p.relations);
  assert.match(diagram, /No: correct details/);
  assert.match(diagram, /shape: sl-rect/);
  assert.match(diagram, /shape: curv-trap/);
  assert.match(diagram, /shape: doc/);
});

test('common flowchart file aliases import into registered types without creating duplicate symbol types', () => {
  for (const [alias, type] of [['Input/Output', 'inputoutput'], ['Predefined process', 'subprocess'], ['On-page reference', 'connector'], ['Off-page connector', 'offpage'], ['Multiple documents', 'multidocument']]) {
    const parsed = readPlanFiles({ ['steps/' + type + '.md']: `---\nid: ${TYPES[type].prefix}-01\ntype: ${alias}\nname: Example\n---\n` }, null);
    assert.deepEqual(parsed.problems.filter(x => x.level === 'error'), [], alias);
    const result = planImport(blank(), parsed, { mode: 'replace', deleteMissing: false }).project;
    assert.equal(result.elements[0].type, type, alias);
  }
});

test('the distributed Python checker reads the new types and shares their build classification', async () => {
  const root = resolve(tmpdir());
  const dir = await mkdtemp(join(root, 'nex6one-flowcharts-'));
  try {
    const scripts = join(dir, 'scripts');
    const plan = join(dir, 'plan');
    await mkdir(scripts); await mkdir(plan);
    await writeFile(join(scripts, 'check_plan.py'), await readFile(new URL('../src/skill/scripts/check_plan.py', import.meta.url), 'utf8'));
    await writeFile(join(scripts, 'plan_spec.json'), JSON.stringify(planSpec()));
    const p = example();
    const owner = p.elements.find(e => e.type === 'flowchart');
    for (const type of NEW_FLOWCHART_TYPES.filter(t => !p.elements.some(e => e.type === t))) {
      p.elements.push({id:TYPES[type].prefix+'-99',type,name:type,slug:'steps/'+type,parent:owner.id,props:TYPES[type].template.props.map(k=>[k,'']),body:TYPES[type].template.body,build:'done'});
    }
    for (const [path, text] of Object.entries(projectFiles(p, '2026-10-25'))) {
      const target = join(plan, path);
      await mkdir(resolve(target, '..'), { recursive: true }); await writeFile(target, text);
    }
    await mkdir(join(plan, 'docs'));
    await writeFile(join(plan, 'docs', 'team.MD'), '---\ntitle: Team notes\ntags: [planning]\n---\n# Team notes\n');
    await mkdir(join(plan, 'notes'));
    await writeFile(join(plan, 'notes', 'decision.md'), '---\nplanner-note: true\n---\n# A free-form decision\n');
    const run = spawnSync('python', [join(scripts, 'check_plan.py'), plan], { encoding:'utf8', env:{...process.env,PYTHONUTF8:'1'} });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.doesNotMatch(run.stdout, /unknown type|built:/);
    for (const type of NEW_FLOWCHART_TYPES) assert.equal(planSpec().types[type].buildable, false);
  } finally {
    const absolute = resolve(dir);
    assert.ok(absolute.startsWith(root + sep) && absolute.includes('nex6one-flowcharts-'));
    await rm(absolute, { recursive:true, force:true });
  }
});
