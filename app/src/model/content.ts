// What would be lost by deleting something. An empty list means nothing worth asking about,
// e.g. a symbol that was just added and never filled in.

import { TYPES, plural } from "./catalog";
import { elementById } from "./paths";
import { featuresUsing } from "./queries";
import { scenarioById } from "./scenarios";
import type { Project } from "./types";
import { tableLinks, tablesOf } from "./data";

/** True when notes contain more than headings and empty bullets. */
function hasText(body: string): boolean {
  return body.split("\n").some((line) => {
    const t = line.trim();
    return t !== "" && !t.startsWith("#") && t !== "-";
  });
}

function descendants(p: Project, id: string): number {
  const seen = new Set([id]);
  for (const at of seen) for (const e of p.elements) if (e.parent === at) seen.add(e.id);
  return seen.size - 1;
}

export function elementContent(p: Project, id: string): string[] {
  const el = elementById(p, id);
  if (!el) return [];
  const out: string[] = [];
  const filled = el.props.filter(([, v]) => v.trim()).length;
  if (filled) out.push(plural("filled-in field", filled));
  if (el.body.trim() !== TYPES[el.type].template.body.trim() && hasText(el.body)) out.push("notes");
  if (el.flow?.length) out.push(plural("flow step", el.flow.length));
  if (el.name.trim() && el.name !== `New ${TYPES[el.type].label.toLowerCase()}`) out.push(`its name: ${el.name}`);
  if (el.sub?.trim()) out.push("its subtitle");
  if (el.build && el.build !== "planned") out.push("its build status");
  if (el.code?.trim()) out.push("its code location");
  const inside = descendants(p, id);
  if (inside) out.push(`${plural("symbol", inside)} inside it`);
  const lines = p.relations.filter((r) => r.from === id || r.to === id).length;
  if (lines) out.push(`${plural("line", lines)} to other symbols`);
  const features = featuresUsing(p, id);
  if (features.length) out.push(`used by ${plural("feature", features.length)} (${features.map((f) => f.id).join(", ")})`);
  const affected = new Set([id]);
  for (let changed = true; changed;) {
    changed = false;
    for (const e of p.elements) if (e.parent && affected.has(e.parent) && !affected.has(e.id)) { affected.add(e.id); changed = true; }
  }
  for (const v of p.views) if (v.owner && affected.has(v.owner)) for (const frame of v.frames) affected.add(frame.id);
  for (const r of p.relations) if (affected.has(r.from) || affected.has(r.to)) affected.add(r.id);
  if (p.elements.some((e) => e.type === "entity" && affected.has(e.id))) {
    const links = tableLinks(tablesOf(p)).filter((l) => affected.has(l.to) && !affected.has(l.from));
    if (links.length) out.push(`${plural("foreign-key link", links.length)} from other tables (columns are kept)`);
  }
  const flows = p.elements.filter((e) => !affected.has(e.id) && e.flow?.some((st) => (st.from && affected.has(st.from)) || (st.to && affected.has(st.to))));
  if (flows.length) out.push(`endpoints in ${plural("use-case flow", flows.length)} (step text is kept)`);
  out.push(...securityContent(p, affected));
  return out;
}

/** Security history survives deletion, but references and diagram decisions are affected. */
function securityContent(p: Project, ids: Set<string>): string[] {
  const out: string[] = [];
  const sec = p.security;
  const threats = sec?.threats.filter((t) => ids.has(t.on)).length ?? 0;
  const keys = sec?.secrets.filter((s) => ids.has(s.for) || ids.has(s.storedIn) || s.usedBy.some((id) => ids.has(id))).length ?? 0;
  const checks = sec?.checklist.filter((c) => c.links.some((id) => ids.has(id))).length ?? 0;
  const decisions = [...ids].filter((id) => p.threatModel?.facts[id] || Object.hasOwn(p.threatModel?.outOfScope ?? {}, id)).length;
  if (threats) out.push(`${plural("linked threat", threats)} (kept with a removed-target warning)`);
  if (keys) out.push(`references in ${plural("key", keys)}`);
  if (checks) out.push(`links in ${plural("checklist item", checks)}`);
  if (decisions) out.push(`${plural("security decision", decisions)}`);
  return out;
}

/** Content of a shape or flow drawn only in the threat model. */
export function threatDrawingContent(p: Project, id: string): string[] {
  const doc = p.threatModel;
  if (!doc) return [];
  const shape = doc.shapes.find((s) => s.id === id);
  const flow = doc.flows.find((f) => f.id === id);
  const attached = shape ? doc.flows.filter((f) => f.from === id || f.to === id) : [];
  const out = securityContent(p, new Set([id, ...attached.map((f) => f.id)]));
  if (shape) {
    const fresh = { interactor: "New external interactor", process: "New process", store: "New data store" };
    if (shape.name.trim() && shape.name !== fresh[shape.kind]) out.push(`its name: ${shape.name}`);
    if (shape.note.trim()) out.push("its notes");
    if (attached.length) out.push(plural("data flow", attached.length));
  }
  if (flow?.label.trim()) out.push(`what it carries: ${flow.label}`);
  if (flow?.protects.trim()) out.push(`what protects it: ${flow.protects}`);
  return out;
}

export function featureContent(p: Project, id: string): string[] {
  const f = p.features.find((x) => x.id === id);
  if (!f) return [];
  const out: string[] = [];
  if (f.name.trim() && f.name !== "New feature") out.push(`its name: ${f.name}`);
  if (f.status !== "Backlog") out.push(`its status: ${f.status}`);
  if (f.priority !== "P2") out.push(`its priority: ${f.priority}`);
  if (f.phase) out.push("its release phase");
  if (f.actors.length) out.push(`its ${plural("actor", f.actors.length)}`);
  const scenarios = p.scenarios?.filter((s) => s.features.includes(id)) ?? [];
  if (scenarios.length) out.push(`its place in ${plural("business scenario", scenarios.length)} (the scenarios stay)`);
  if (f.unplanned) out.push("its implementation review flag");
  if (f.story.trim()) out.push("a user story");
  if (f.criteria.length) out.push(plural("acceptance criterion", f.criteria.length).replace("criterions", "criteria"));
  if (f.touches.length) out.push(`links to ${plural("symbol", f.touches.length)}`);
  const steps = Object.values(f.steps).reduce((n, st) => n + st.length, 0);
  if (steps) out.push(plural("numbered step", steps));
  return out;
}

/** A scenario's own content. Its features are not lost: they stay, outside it. */
export function scenarioContent(p: Project, id: string): string[] {
  const s = scenarioById(p, id);
  if (!s) return [];
  const out: string[] = [];
  if (s.name.trim() && s.name !== "New business scenario") out.push(`its name: ${s.name}`);
  if (s.goal.trim()) out.push("its goal");
  if (s.outcomes.length) out.push(plural("outcome", s.outcomes.length));
  if (s.features.length) out.push(`the order of its ${plural("feature", s.features.length)} (the features themselves stay)`);
  return out;
}

export function relationContent(p: Project, id: string): string[] {
  const r = p.relations.find((x) => x.id === id);
  return [...(r?.note?.trim() ? [`a note: “${r.note.trim()}”`] : []), ...(r?.auth?.trim() ? ["its security description"] : []), ...securityContent(p, new Set([id]))];
}
