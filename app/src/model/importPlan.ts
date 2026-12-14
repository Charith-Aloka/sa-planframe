// Bringing a plan read from files into the current project: merge it in or replace the project,
// and say what will change before anything does.

import { TYPES } from "./catalog";
import { removeElements } from "./edits";
import { propsMap, type Problem, type ReadPlan } from "./files";
import { placeMissing } from "./layout";
import { elementById, nextId, uniqueSlug } from "./paths";
import { findFrame, nameOf } from "./queries";
import { scenariosOf } from "./scenarios";
import { emptySecurity, pruneSecurity } from "./security";
import type { ElementType, Feature, PlanElement, Project, Relation, Scenario, Security } from "./types";

export type ImportMode = "merge" | "replace";
/** `remove`: IDs to delete in a merge, when the files say so (an AI's answer listing files to delete). */
export type ImportOptions = { mode: ImportMode; deleteMissing: boolean; remove?: string[] };

export type Entry = { id: string; name: string; type: ElementType | "feature" | "scenario"; what?: string };

export type Review = {
  /** Computed from the entire result, independently of summary counters. */
  changed: boolean;
  blocked: boolean;
  metadata: string[];
  phases: boolean;
  views: boolean;
  threatModel: boolean;
  details: { path: string; before: string; after: string }[];
  newSymbols: Entry[];
  changedSymbols: Entry[];
  newFeatures: Entry[];
  changedFeatures: Entry[];
  newScenarios: Entry[];
  changedScenarios: Entry[];
  unchanged: number;
  linesAdded: number;
  linesRemoved: number;
  /** In the project but not in the files. Kept unless the user asks to delete them. */
  missing: Entry[];
  /** Deleted when this is applied. */
  removed: Entry[];
  /** Symbols the app places on a diagram because the files gave them no position. */
  placed: number;
  /** Keys, threats, checklist items and accepted findings of the security plan that are new or changed. */
  security: number;
  problems: Problem[];
  /** What the project holds afterwards. */
  totals: { symbols: number; parts: number; features: number; scenarios: number; lines: number };
};

const relKey = (r: Pick<Relation, "from" | "to" | "kind" | "note" | "async" | "auth">) => `${r.from}|${r.to}|${r.kind}|${r.note ?? ""}|${!!r.async}|${r.auth ?? ""}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const cleanSteps = (f: Feature) => Object.entries(f.steps).filter(([, s]) => s.length).sort(([a], [b]) => a.localeCompare(b));
const cleanCriteria = (f: Feature) => f.criteria.filter((c) => c.text.trim()).map((c) => [c.done, c.text.trim()]);

function elementChanges(a: PlanElement, b: PlanElement, linesChanged: boolean): string[] {
  const what: string[] = [];
  if (a.name !== b.name) what.push("name");
  if (a.slug !== b.slug) what.push("file name");
  if (a.type !== b.type) what.push("type");
  if ((a.sub ?? "") !== (b.sub ?? "")) what.push("subtitle");
  if ((a.parent ?? "") !== (b.parent ?? "")) what.push("where it sits");
  if (!same([...propsMap(a.props)], [...propsMap(b.props)])) what.push("fields");
  if (a.body.trim() !== b.body.trim()) what.push("notes");
  if (!same(a.flow ?? [], b.flow ?? [])) what.push("flow");
  if ((a.build ?? "planned") !== (b.build ?? "planned")) what.push(`build: ${b.build ?? "planned"}`);
  if ((a.code ?? "") !== (b.code ?? "")) what.push("code path");
  if (!!a.unplanned !== !!b.unplanned) what.push(b.unplanned ? "added while building" : "kept in the plan");
  if (linesChanged) what.push("lines");
  return what;
}

function featureChanges(a: Feature, b: Feature): string[] {
  const what: string[] = [];
  if (a.name !== b.name) what.push("name");
  if (a.slug !== b.slug) what.push("file name");
  if (!same(a.actors, b.actors)) what.push("roles");
  if (a.status !== b.status) what.push("status");
  if (a.priority !== b.priority) what.push("priority");
  if (a.story.trim() !== b.story.trim()) what.push("story");
  if (!same(cleanCriteria(a), cleanCriteria(b))) what.push("criteria");
  if (!same(a.touches, b.touches)) what.push("parts it goes through");
  if (!same(cleanSteps(a), cleanSteps(b))) what.push("steps");
  if (!!a.unplanned !== !!b.unplanned) what.push(b.unplanned ? "added while building" : "kept in the plan");
  if ((a.phase ?? "") !== (b.phase ?? "")) what.push("phase");
  return what;
}

function scenarioChanges(a: Scenario, b: Scenario): string[] {
  const what: string[] = [];
  if (a.name !== b.name) what.push("name");
  if (a.goal.trim() !== b.goal.trim()) what.push("goal");
  if (!same(a.outcomes.filter((c) => c.text.trim()), b.outcomes.filter((c) => c.text.trim()))) what.push("outcomes");
  if (a.slug !== b.slug) what.push("file name");
  if (!same(a.features, b.features)) what.push("its features");
  return what;
}

const entry = (p: Project, id: string, what?: string[]): Entry => {
  const el = elementById(p, id);
  const f = el ? undefined : p.features.find((x) => x.id === id);
  const sc = el || f ? undefined : scenariosOf(p).find((x) => x.id === id);
  return { id, name: el?.name ?? f?.name ?? sc?.name ?? id, type: el?.type ?? (sc ? "scenario" : "feature"), ...(what?.length ? { what: what.join(", ") } : {}) };
};

/** Work out the project that applying `read` gives, and what changes. Nothing is changed in `current`. */
export function planImport(current: Project, read: ReadPlan, opts: ImportOptions): { project: Project; review: Review } {
  const replace = opts.mode === "replace";
  const p: Project = replace
    ? { name: read.name ?? current.name, ...(read.info ? { info: read.info } : {}), elements: [], relations: [], views: [], features: [], scenarios: [] }
    : structuredClone(current);
  if (!replace) {
    if (read.name) p.name = read.name;
    if (read.info) {
      const keys = read.metadataKeys ?? Object.keys(read.info);
      const info = p.info ?? { description: "", kind: "", stack: "", created: "" };
      for (const key of ["description", "kind", "stack", "size", "created"] as const) if (keys.includes(key)) info[key] = read.info[key] ?? "";
      p.info = info;
    }
  }
  // Code-folder linkage belongs to this local project, not to an AI response.
  if (current.info?.code && p.info) p.info.code = current.info.code;
  // The phases are one list in planner.json: the answer's replaces the project's when it has one.
  if (read.phases) {
    if (read.phases.length) p.phases = structuredClone(read.phases);
    else delete p.phases;
  }
  const review: Review = {
    changed: false, blocked: read.problems.some((p) => p.level === "error"), metadata: [], phases: false, views: false, threatModel: false, details: [],
    newSymbols: [], changedSymbols: [], newFeatures: [], changedFeatures: [], newScenarios: [], changedScenarios: [], unchanged: 0,
    linesAdded: 0, linesRemoved: 0, missing: [], removed: [], placed: 0, security: 0, problems: [...read.problems],
    totals: { symbols: 0, parts: 0, features: 0, scenarios: 0, lines: 0 },
  };
  if (review.blocked) return { project: structuredClone(current), review };

  // Lines are written in the file of the symbol they start from, so a symbol's file lists all of its lines.
  const sources = new Set(read.elements.map((e) => e.id));
  const before = current.relations.filter((r) => sources.has(r.from));
  const beforeKeys = new Map<string, Set<string>>();
  for (const r of before) beforeKeys.set(r.from, (beforeKeys.get(r.from) ?? new Set()).add(relKey(r)));
  const afterKeys = new Map<string, Set<string>>();
  for (const r of read.relations) afterKeys.set(r.from, (afterKeys.get(r.from) ?? new Set()).add(relKey(r)));
  const linesDiffer = (id: string) => !same([...(beforeKeys.get(id) ?? [])].sort(), [...(afterKeys.get(id) ?? [])].sort());

  for (const el of read.elements) {
    const old = current.elements.find((e) => e.id === el.id);
    if (!old) review.newSymbols.push({ id: el.id, name: el.name, type: el.type });
    else {
      const what = elementChanges(old, el, linesDiffer(el.id));
      if (what.length) review.changedSymbols.push({ id: el.id, name: el.name, type: el.type, what: what.join(", ") });
      else review.unchanged++;
    }
    const i = p.elements.findIndex((e) => e.id === el.id);
    if (i >= 0) p.elements[i] = structuredClone(el);
    else p.elements.push(structuredClone(el));
  }

  const oldKeys = new Set(before.map(relKey));
  const newKeys = new Set(read.relations.map(relKey));
  review.linesAdded = [...newKeys].filter((k) => !oldKeys.has(k)).length;
  review.linesRemoved = replace ? current.relations.length - [...newKeys].filter((k) => current.relations.some((r) => relKey(r) === k)).length : [...oldKeys].filter((k) => !newKeys.has(k)).length;
  p.relations = p.relations.filter((r) => !sources.has(r.from));
  const used = new Set(p.relations.map((r) => r.id));
  for (const r of read.relations) {
    const id = r.id && !used.has(r.id) ? r.id : nextId("R", [...used], 3);
    used.add(id);
    p.relations.push({ id, from: r.from, to: r.to, kind: r.kind, ...(r.note ? { note: r.note } : {}), ...(r.async ? { async: true } : {}), ...(r.auth ? { auth: r.auth } : {}) });
  }

  // The security plan: replaced as a whole, or merged item by item (same ID replaces, new ones are added).
  if (read.security) {
    const before = current.security ?? emptySecurity();
    review.security = securityChanges(before, read.security);
    p.security = replace ? structuredClone(read.security) : mergeSecurity(p.security ?? emptySecurity(), read.security);
  }
  // The threat model diagram as the files have it; files without one keep the one drawn here.
  if (read.threatModel) p.threatModel = structuredClone(read.threatModel);

  for (const f of read.features) {
    const old = current.features.find((x) => x.id === f.id);
    if (!old) review.newFeatures.push({ id: f.id, name: f.name, type: "feature" });
    else {
      const what = featureChanges(old, f);
      if (what.length) review.changedFeatures.push({ id: f.id, name: f.name, type: "feature", what: what.join(", ") });
      else review.unchanged++;
    }
    const i = p.features.findIndex((x) => x.id === f.id);
    if (i >= 0) p.features[i] = structuredClone(f);
    else p.features.push(structuredClone(f));
  }

  const scenarios = scenariosOf(p);
  const before2 = scenariosOf(current);
  for (const sc of read.scenarios) {
    const old = before2.find((x) => x.id === sc.id);
    if (!old) review.newScenarios.push({ id: sc.id, name: sc.name, type: "scenario" });
    else {
      const what = scenarioChanges(old, sc);
      if (what.length) review.changedScenarios.push({ id: sc.id, name: sc.name, type: "scenario", what: what.join(", ") });
      else review.unchanged++;
    }
    const i = scenarios.findIndex((x) => x.id === sc.id);
    if (i >= 0) scenarios[i] = structuredClone(sc);
    else scenarios.push(structuredClone(sc));
  }
  if (scenarios.length) p.scenarios = scenarios;

  for (const v of read.views) {
    const i = p.views.findIndex((x) => x.id === v.id || (!!v.owner && x.owner === v.owner));
    if (i >= 0) p.views[i] = structuredClone(v);
    else p.views.push(structuredClone(v));
  }

  // What the project has and the files do not.
  const readIds = new Set([...read.elements.map((e) => e.id), ...read.features.map((f) => f.id), ...read.scenarios.map((sc) => sc.id)]);
  const absent = [...current.elements.map((e) => e.id), ...current.features.map((f) => f.id), ...scenariosOf(current).map((sc) => sc.id)].filter((id) => !readIds.has(id));
  if (replace) review.removed = absent.map((id) => entry(current, id));
  else {
    review.missing = absent.map((id) => entry(current, id));
    // Deleted: everything the files lack when asked, else only what they say to delete.
    const asked = opts.deleteMissing ? absent : absent.filter((id) => opts.remove?.includes(id));
    if (asked.length) {
      review.removed = review.missing.filter((e) => asked.includes(e.id));
      const gone = new Set(asked);
      removeElements(p, asked.filter((id) => elementById(p, id)));
      p.features = p.features.filter((f) => !gone.has(f.id));
      if (p.scenarios) p.scenarios = p.scenarios.filter((sc) => !gone.has(sc.id));
    }
  }

  tidy(p);
  review.placed = placeMissing(p);
  const tops = p.elements.filter((e) => !e.parent).length;
  review.totals = { symbols: tops, parts: p.elements.length - tops, features: p.features.length, scenarios: scenariosOf(p).length, lines: p.relations.length };
  review.metadata = ["name", ...["description", "kind", "stack", "size", "created", "code"].map((k) => `info.${k}`)].filter((key) => !same(valueAt(current, key), valueAt(p, key)));
  review.phases = !same(current.phases ?? [], p.phases ?? []);
  review.views = !same(current.views, p.views);
  review.threatModel = !same(current.threatModel, p.threatModel);
  review.changed = !same(canonicalProject(current), canonicalProject(p));
  review.details = projectDiff(current, p);

  // A step only lights up when a line joins its two ends.
  for (const f of p.features) {
    for (const [owner, steps] of Object.entries(f.steps)) {
      steps.forEach((s, k) => {
        if (s.from && s.to && !p.relations.some((r) => r.from === s.from && r.to === s.to)) {
          review.problems.push({
            level: "warning", file: `features/${f.slug}.md`,
            text: `${f.id} step ${k + 1} inside ${nameOf(p, owner)}: there is no line from ${nameOf(p, s.from)} to ${nameOf(p, s.to)}, so the step is not shown on the diagram.`,
          });
        }
      });
    }
  }
  return { project: p, review };
}

type Item = { id: string };
const byId = <T extends Item>(a: T[], b: T[]) => {
  const out = structuredClone(a);
  for (const x of b) {
    const i = out.findIndex((y) => y.id === x.id);
    if (i >= 0) out[i] = structuredClone(x);
    else out.push(structuredClone(x));
  }
  return out;
};

/** The current security plan with the files' items laid over it. */
function mergeSecurity(a: Security, b: Security): Security {
  const accepted = structuredClone(a.accepted);
  for (const x of b.accepted) {
    const hit = accepted.find((y) => y.key === x.key);
    if (hit) hit.why = x.why;
    else accepted.push({ ...x });
  }
  return {
    secrets: byId(a.secrets, b.secrets), threats: byId(a.threats, b.threats), checklist: byId(a.checklist, b.checklist),
    accepted, notes: b.notes,
  };
}

/** How many items of the files' security plan are new or different. */
function securityChanges(a: Security, b: Security): number {
  const count = <T extends Item>(x: T[], y: T[]) => y.filter((it) => !same(x.find((o) => o.id === it.id), it)).length;
  return count(a.secrets, b.secrets) + count(a.threats, b.threats) + count(a.checklist, b.checklist) +
    b.accepted.filter((x) => a.accepted.find((y) => y.key === x.key)?.why !== x.why).length + Number(a.notes !== b.notes);
}

const valueAt = (p: Project, path: string): unknown => path === "name" ? p.name : p.info?.[path.slice(5) as keyof NonNullable<Project["info"]>];
const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)])) : value;
const canonicalProject = (p: Project) => stable({ ...p, elements: [...p.elements].sort((a, b) => a.id.localeCompare(b.id)), features: [...p.features].sort((a, b) => a.id.localeCompare(b.id)), scenarios: [...(p.scenarios ?? [])].sort((a, b) => a.id.localeCompare(b.id)), relations: [...p.relations].sort((a, b) => a.id.localeCompare(b.id)), phases: p.phases ?? [] });
function projectDiff(a: Project, b: Project): Review["details"] {
  const out: Review["details"] = [];
  const show = (v: unknown) => v === undefined ? "(absent)" : typeof v === "string" ? v : JSON.stringify(v, null, 2);
  const walk = (before: unknown, after: unknown, path: string) => {
    if (same(stable(before), stable(after))) return;
    if (before && after && typeof before === "object" && typeof after === "object" && !Array.isArray(before) && !Array.isArray(after)) {
      const left = before as Record<string, unknown>, right = after as Record<string, unknown>;
      for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) walk(left[key], right[key], path ? `${path}.${key}` : key);
    } else out.push({ path, before: show(before), after: show(after) });
  };
  for (const key of ["name", "info", "phases", "security", "threatModel", "views"] as const) walk(a[key], b[key], key);
  for (const key of ["elements", "features", "scenarios"] as const) {
    const before = new Map((a[key] ?? []).map((x) => [x.id, x]));
    const after = new Map((b[key] ?? []).map((x) => [x.id, x]));
    for (const id of new Set([...before.keys(), ...after.keys()])) walk(before.get(id), after.get(id), `${key}.${id}`);
  }
  walk(a.relations, b.relations, "relations");
  return out;
}

/** Drop references to things that are gone and make file names unique again. */
function tidy(p: Project) {
  const ids = new Set(p.elements.map((e) => e.id));
  for (const e of p.elements) if (e.parent && !ids.has(e.parent)) delete e.parent;
  p.views = p.views.filter((v) => !v.owner || ids.has(v.owner));
  for (const v of p.views) {
    // A part moved into another owner (a table merged into another database) leaves its old owner's diagram.
    const movedOut = (id: string) => !!v.owner && elementById(p, id)?.parent !== undefined && elementById(p, id)?.parent !== v.owner;
    v.items = v.items.filter((i) => ids.has(i.id) && (i.ref || !movedOut(i.id)));
    for (const i of v.items) if (i.ref && v.owner && elementById(p, i.id)?.parent === v.owner) delete i.ref;
    for (const f of v.frames) if (f.members) f.members = f.members.filter((m) => ids.has(m));
  }
  p.relations = p.relations.filter((r) => (ids.has(r.from) || !!findFrame(p, r.from)) && (ids.has(r.to) || !!findFrame(p, r.to)));
  for (const f of p.features) {
    f.touches = f.touches.filter((t) => ids.has(t));
    f.actors = f.actors.filter((a) => ids.has(a));
    for (const owner of Object.keys(f.steps)) {
      if (!ids.has(owner)) delete f.steps[owner];
      else f.steps[owner] = f.steps[owner].map((s) => ({ text: s.text, ...(s.from && ids.has(s.from) ? { from: s.from } : {}), ...(s.to && ids.has(s.to) ? { to: s.to } : {}) }));
    }
  }
  const taken = new Map<string, Set<string>>();
  for (const e of p.elements) {
    const key = `${e.parent ?? ""}|${TYPES[e.type].folder}`;
    const set = taken.get(key) ?? new Set<string>();
    e.slug = uniqueSlug(e.slug, set);
    set.add(e.slug);
    taken.set(key, set);
  }
  const featSlugs = new Set<string>();
  for (const f of p.features) {
    f.slug = uniqueSlug(f.slug, featSlugs);
    featSlugs.add(f.slug);
  }
  // A scenario keeps only features that are still there, and its file a name of its own.
  const feats = new Set(p.features.map((f) => f.id));
  const scnSlugs = new Set<string>();
  for (const sc of p.scenarios ?? []) {
    sc.features = sc.features.filter((id) => feats.has(id));
    sc.slug = uniqueSlug(sc.slug, scnSlugs);
    scnSlugs.add(sc.slug);
  }
  if (p.scenarios && !p.scenarios.length) delete p.scenarios;
  // A feature keeps its phase only while that phase is still there.
  const phases = new Set((p.phases ?? []).map((x) => x.id));
  for (const f of p.features) if (f.phase && !phases.has(f.phase)) delete f.phase;
  if (p.phases && !p.phases.length) delete p.phases;
  pruneSecurity(p);
}
