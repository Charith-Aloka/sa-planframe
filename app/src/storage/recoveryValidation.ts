import { TYPES } from '../model/catalog';

type Check = (value: unknown) => boolean;
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const str: Check = x => typeof x === 'string';
const num: Check = x => typeof x === 'number' && Number.isFinite(x);
const bool: Check = x => typeof x === 'boolean';
const array = (check: Check): Check => x => Array.isArray(x) && x.every(check);
const record = (check: Check): Check => x => object(x) && Object.entries(x).every(([k, v]) => !['__proto__', 'constructor', 'prototype'].includes(k) && check(v));
const optional = (check: Check): Check => x => x === undefined || check(x);
const nullable = (check: Check): Check => x => x == null || check(x);
const fields = (schema: Record<string, Check>): Check => x => object(x) && Object.entries(schema).every(([k, check]) => check(x[k]));
const one = (...values: unknown[]): Check => x => values.includes(x);
const strings = array(str);
const criterion = fields({ text: str, done: bool });
const step = fields({ text: str, from: optional(str), to: optional(str), fail: optional(str) });
const position = fields({ x: num, y: num });
const info = fields({ description: str, kind: str, stack: str, created: str, size: optional(str), code: optional(str) });
const security = fields({
  notes: str,
  secrets: array(fields({ id: str, name: str, kind: str, for: str, usedBy: strings, storedIn: str, rotation: str, note: str })),
  threats: array(fields({ id: str, on: str, removedTarget: optional(str), acceptanceReason: optional(str), stride: one('spoofing','tampering','repudiation','disclosure','denial','elevation'), severity: one('high','medium','low'), status: one('open','handled','accepted'), threat: str, mitigation: str })),
  checklist: array(fields({ id: str, standard: str, text: str, done: bool, note: str, links: strings })),
  accepted: array(fields({ key: str, why: str })),
});
const dfd = one('interactor','process','store');
const threatModel = fields({ at: record(position), boundaries: array(fields({ id: str, name: str, x: num, y: num, w: num, h: num, zone: optional(one('public','edge','internal','private')) })), shapes: array(fields({ id: str, name: str, kind: dfd, note: str, x: num, y: num })), flows: array(fields({ id: str, from: str, to: str, label: str, protects: str })), hidden: strings, kinds: record(dfd), facts: record(record(bool)), outOfScope: record(str) });
const projectShape = fields({
  name: str, info: optional(info),
  elements: array(fields({ id: str, type: x => typeof x === 'string' && Object.hasOwn(TYPES, x), name: str, slug: str, props: array(x => Array.isArray(x) && x.length === 2 && x.every(str)), body: str, parent: optional(str), sub: optional(str), flow: optional(array(step)), build: optional(one('planned','building','done')), code: optional(str), unplanned: optional(bool) })),
  relations: array(fields({ id: str, from: str, to: str, kind: str, note: optional(str), async: optional(bool), auth: optional(str) })),
  views: array(fields({ id: str, name: str, level: str, owner: optional(str), erd: optional(bool), items: array(fields({ id: str, x: num, y: num, ref: optional(bool) })), frames: array(fields({ id: str, x: num, y: num, w: num, h: num, tone: one('group','boundary'), label: optional(str), members: optional(strings), edited: optional(bool) })) })),
  features: array(fields({ id: str, name: str, slug: str, status: one('Backlog','Planned','In progress','Done'), priority: one('P1','P2','P3'), actors: strings, touches: strings, story: str, criteria: array(criterion), steps: record(array(step)), phase: optional(str), unplanned: optional(bool) })),
  scenarios: optional(array(fields({ id: str, name: str, slug: str, goal: str, outcomes: array(criterion), features: strings }))),
  phases: optional(array(fields({ id: str, name: str, goal: str, release: bool, target: optional(str) }))),
  security: optional(security), threatModel: optional(threatModel),
});

export function validRecoveryProject(value: unknown): boolean {
  if (!projectShape(value)) return false;
  const p = value as { elements: { id: string; parent?: string }[]; views: unknown[] };
  if (!p.views.length) return false;
  const parents = new Map(p.elements.map(e => [e.id, e.parent]));
  if (parents.size !== p.elements.length) return false;
  for (const e of p.elements) {
    const seen = new Set<string>(); let id: string | undefined = e.id;
    while (id) { if (seen.has(id) || !parents.has(id)) return false; seen.add(id); id = parents.get(id); }
  }
  return true;
}

const ui: Record<string, Check> = {
  toolsPage: str, // legacy removed Tools section; ignored by the current store
  project: validRecoveryProject, previousWindowProject: nullable(validRecoveryProject),
  source: nullable(fields({ id: str, folder: str })), folderSnapshot: nullable(fields({ id: str, project: validRecoveryProject })),
  markdownDrafts: record(fields({ text: str, base: str })),
  recent: array(x => typeof x === 'string' && Object.hasOwn(TYPES, x)), pinned: array(x => typeof x === 'string' && Object.hasOwn(TYPES, x)),
  aiAsk: fields({ mode: optional(one('change','new')), text: optional(str), scope: optional(strings), depth: optional(one('main','all')), focus: nullable(str), gaps: optional(bool), size: optional(str) }),
  agentAsk: fields({ job: optional(str), target: nullable(str), text: optional(str), folder: optional(str) }),
  aiImport: nullable(fields({ fileName: str, files: record(str), pasted: optional(bool), deletes: optional(strings), at: optional(num), fromFolder: optional(bool) })),
  aiBaseline: nullable(fields({ at: num, documents: record(fields({ path: str, hash: str })), included: optional(strings), partial: optional(bool), requestId: optional(str) })),
};
for (const key of ['dirty','viewOnly','sidebarOpen','rightOpen','minimap','snap','treeNames','notesRaw','aiTools']) ui[key] = bool;
for (const key of ['leftWidth','rightWidth','secSideWidth','aiStep']) ui[key] = num;
for (const key of ['markdownPath','shownFeature','sel','useCase','overviewFrom']) ui[key] = nullable(str);
for (const key of ['tool','activity','markdownMode','featureView','viewId','lens','innerLayout','ucTab','secPage','theme','buildPage','aiMode','ctxView','featureGroup','boardBy','threatView']) ui[key] = str;

/** Unknown fields cannot replace store methods. Older snapshots may omit newer UI settings. */
export function validateWindowSnapshot(value: unknown): boolean {
  if (!object(value) || value.version !== 1 || !object(value.state) || !validRecoveryProject(value.state.project)) return false;
  return Object.entries(value.state).every(([key, v]) => Object.hasOwn(ui, key) && ui[key](v));
}
