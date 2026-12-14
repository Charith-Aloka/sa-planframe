import type { Project } from "./types";

/** The selected target and its owned content, independently of context dependencies. */
export function focusIds(p: Project, focus: string): Set<string> {
  const ids = new Set([focus]);
  const scenario = p.scenarios?.find((s) => s.id === focus);
  for (const id of scenario?.features ?? []) ids.add(id);
  for (const f of p.features) if (ids.has(f.id)) {
    for (const id of [...f.touches, ...f.actors, ...Object.values(f.steps).flat().flatMap((s) => [s.from ?? "", s.to ?? ""])]) if (id) ids.add(id);
  }
  for (let n = -1; n !== ids.size;) {
    n = ids.size;
    for (const e of p.elements) if (e.parent && ids.has(e.parent)) ids.add(e.id);
  }
  for (const r of p.relations) if (ids.has(r.from) || ids.has(r.to)) ids.add(r.id);
  return ids;
}

/** Complete documents in the target's connected dependency graph, preserving their links on a round trip. */
export function focusedProject(p: Project, focus: string): Project {
  const ids = focusIds(p, focus);
  for (let n = -1; n !== ids.size;) {
    n = ids.size;
    for (const e of p.elements) if (ids.has(e.id) && e.parent) ids.add(e.parent);
    for (const r of p.relations) if (ids.has(r.from) || ids.has(r.to)) { ids.add(r.from); ids.add(r.to); ids.add(r.id); }
    for (const f of p.features) if (ids.has(f.id)) {
      for (const id of [...f.touches, ...f.actors, ...Object.keys(f.steps), ...Object.values(f.steps).flat().flatMap((s) => [s.from ?? "", s.to ?? ""])]) if (id) ids.add(id);
    }
    for (const s of p.security?.secrets ?? []) if (ids.has(s.for) || s.usedBy.some((id) => ids.has(id))) for (const id of [s.for, s.storedIn, ...s.usedBy]) if (p.elements.some((e) => e.id === id)) ids.add(id);
  }
  const out = structuredClone(p);
  out.elements = out.elements.filter((e) => ids.has(e.id));
  out.relations = out.relations.filter((r) => ids.has(r.from) && ids.has(r.to));
  out.features = out.features.filter((f) => ids.has(f.id));
  out.scenarios = out.scenarios?.filter((s) => ids.has(s.id));
  out.views = out.views.filter((v) => !v.owner || ids.has(v.owner)).map((v) => ({ ...v, items: v.items.filter((i) => ids.has(i.id)), frames: v.frames.map((f) => ({ ...f, ...(f.members ? { members: f.members.filter((id) => ids.has(id)) } : {}) })) }));
  if (out.security) {
    out.security.threats = out.security.threats.filter((t) => ids.has(t.on));
    out.security.secrets = out.security.secrets.filter((s) => ids.has(s.for) || s.usedBy.some((id) => ids.has(id)));
    out.security.checklist = out.security.checklist.filter((c) => c.links.some((id) => ids.has(id)));
  }
  // Diagram geometry may refer to excluded assets. Keep it local for a focused handoff.
  delete out.threatModel;
  return out;
}
