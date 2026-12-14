import { TYPES } from "./catalog";
import type { Feature, PlanElement, Project, Scenario, View } from "./types";

export const slugify = (s: string) => portableSegment(s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "untitled");

export function portableSegment(value: string): string {
  let segment = value.normalize('NFC').replace(/[<>:"\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '').slice(0, 80).replace(/[. ]+$/, '') || 'untitled';
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(segment)) segment = `_${segment}`;
  return segment;
}

export const portableSlug = (value: string) => value.split('/').map(portableSegment).join('/');

export function uniqueSlug(base: string, taken: Set<string>): string {
  base = portableSlug(base);
  const keys = new Set([...taken].map(s => s.normalize('NFC').toLowerCase()));
  let slug = base;
  for (let n = 2; keys.has(slug.toLowerCase()); n++) {
    const parts = base.split('/'); const suffix = `-${n}`;
    parts[parts.length - 1] = parts.at(-1)!.slice(0, 80 - suffix.length) + suffix;
    slug = parts.join('/');
  }
  return slug;
}

/** Next free ID for a prefix, e.g. nextId("SVC", ["SVC-01", "SVC-04"]) is "SVC-05". */
export function nextId(prefix: string, ids: string[], pad = 2): string {
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  const max = ids.reduce((m, id) => {
    const hit = re.exec(id);
    return hit ? Math.max(m, Number(hit[1])) : m;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(pad, "0")}`;
}

/** Where each element sits in a project's list, kept per list so finding one by ID does not walk the whole plan. */
const indexOf = new WeakMap<PlanElement[], { n: number; at: Map<string, number> }>();

export function elementById(p: Project, id: string): PlanElement | undefined {
  const list = p.elements;
  let ix = indexOf.get(list);
  if (!ix || ix.n !== list.length) {
    ix = { n: list.length, at: new Map(list.map((e, i) => [e.id, i])) };
    indexOf.set(list, ix);
  }
  const i = ix.at.get(id);
  if (i !== undefined && list[i]?.id === id) return list[i];
  // Moved within the list, renamed, or not there at all: the slow way, and a fresh index next time.
  const hit = list.find((e) => e.id === id);
  if (hit) indexOf.delete(list);
  return hit;
}

export function filePath(p: Project, el: PlanElement): string {
  const chain = [el];
  const seen = new Set([el.id]);
  let owner = el.parent ? elementById(p, el.parent) : undefined;
  while (owner && !seen.has(owner.id)) {
    chain.unshift(owner);
    seen.add(owner.id);
    owner = owner.parent ? elementById(p, owner.parent) : undefined;
  }
  return `${TYPES[chain[0].type].folder}/${chain.map((e) => portableSlug(e.slug)).join("/")}.md`;
}

export const featurePath = (f: Feature) => `features/${portableSlug(f.slug)}.md`;
export const scenarioPath = (s: Scenario) => `scenarios/${portableSlug(s.slug)}.md`;

export function viewFile(p: Project, v: View): string {
  const owner = v.owner ? elementById(p, v.owner) : undefined;
  if (owner) return `${filePath(p, owner).slice(0, -3)}/inner.canvas`;
  return `views/${slugify(v.name)}.canvas`;
}

/** One allocation shared by file writers, canvas references and the derived index. */
export function projectPaths(p: Project): Map<string, string> {
  const paths = new Map<string, string>();
  const used = new Set(['planner.json', 'readme.md', 'security.md', 'threat-model.json']);
  const put = (id: string, path: string) => {
    let at = path;
    for (let n = 2; used.has(at.normalize('NFC').toLowerCase()); n++) at = path.replace(/(\.\w+)$/, `-${n}$1`);
    used.add(at.normalize('NFC').toLowerCase()); paths.set(id, at);
  };
  for (const e of p.elements) put(e.id, filePath(p, e));
  for (const f of p.features) put(f.id, featurePath(f));
  for (const s of p.scenarios ?? []) put(s.id, scenarioPath(s));
  for (const v of p.views) put(v.id, v.owner && paths.has(v.owner) ? `${paths.get(v.owner)!.slice(0, -3)}/inner.canvas` : viewFile(p, v));
  return paths;
}
