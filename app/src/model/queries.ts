import { elementById } from "./paths";
import { featuresOf, scenarioById, scenariosOf } from "./scenarios";
import type { Frame, Project, Relation, View } from "./types";

export type SelKind = "element" | "feature" | "scenario" | "relation" | "none";

export function kindOf(p: Project, id: string | null): SelKind {
  if (!id) return "none";
  if (p.elements.some((e) => e.id === id)) return "element";
  if (p.features.some((f) => f.id === id)) return "feature";
  if (scenariosOf(p).some((s) => s.id === id)) return "scenario";
  if (p.relations.some((r) => r.id === id)) return "relation";
  return "none";
}

export function findFrame(p: Project, id: string): Frame | undefined {
  for (const v of p.views) {
    const f = v.frames.find((x) => x.id === id);
    if (f) return f;
  }
  return undefined;
}

export function frameLabel(p: Project, f: Frame): string {
  if (f.tone === "boundary") {
    const owner = p.views.find((v) => v.frames.includes(f))?.owner;
    const el = owner ? elementById(p, owner) : undefined;
    if (el) return `${el.name.toUpperCase()} · ${el.id}`;
  }
  return f.label ?? "";
}

export function nameOf(p: Project, id: string): string {
  const el = elementById(p, id);
  if (el) return el.name;
  const feat = p.features.find((f) => f.id === id);
  if (feat) return feat.name;
  const scn = scenarioById(p, id);
  if (scn) return scn.name;
  const frame = findFrame(p, id);
  if (frame) return frame.label ?? id;
  return id;
}

/** Relations whose two ends are both on this view (elements or named groups). */
export function relationsInView(p: Project, v: View): Relation[] {
  const ids = new Set([...v.items.map((i) => i.id), ...v.frames.filter((f) => f.members).map((f) => f.id)]);
  return p.relations.filter((r) => ids.has(r.from) && ids.has(r.to));
}

export const childrenOf = (p: Project, id: string) => p.elements.filter((e) => e.parent === id);

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * When an outline changes size, things outside it keep their distance from the side they are on:
 * whatever is right of it moves with the right edge, whatever is left moves with the left edge,
 * and the same for above and below. Returns the new positions of the things that move.
 */
export function shiftAround(before: Rect, after: Rect, items: (Rect & { id: string })[]) {
  const moves = new Map<string, { x: number; y: number }>();
  for (const it of items) {
    let dx = 0;
    let dy = 0;
    if (it.x >= before.x + before.w) dx = after.x + after.w - (before.x + before.w);
    else if (it.x + it.w <= before.x) dx = after.x - before.x;
    if (it.y >= before.y + before.h) dy = after.y + after.h - (before.y + before.h);
    else if (it.y + it.h <= before.y) dy = after.y - before.y;
    if (dx || dy) moves.set(it.id, { x: it.x + dx, y: it.y + dy });
  }
  return moves;
}

/** What moves with a frame: a group's members, or everything drawn inside an inner view's outline (not the dashed references). */
export function frameMembers(p: Project, v: View, f: Frame): string[] {
  if (f.tone === "group") return f.members ?? [];
  return v.items.filter((i) => !i.ref && elementById(p, i.id)?.parent === v.owner).map((i) => i.id);
}
export const innerViewOf = (p: Project, id: string) => p.views.find((v) => v.owner === id);

/** A connection may end at a named group as well as a symbol. */
export function relationViewId(p: Project, r: Relation, fallback: string): string {
  const contains = (v: View, id: string) => v.items.some((i) => i.id === id) || v.frames.some((f) => f.id === id && f.tone === "group");
  return p.views.find((v) => v.id === fallback && contains(v, r.from) && contains(v, r.to))?.id
    ?? p.views.find((v) => contains(v, r.from) && contains(v, r.to))?.id
    ?? homeViewId(p, r.from, fallback);
}

export function featuresUsing(p: Project, id: string) {
  return p.features.filter(
    (f) => f.actors.includes(id) || f.touches.includes(id) || !!f.steps[id]?.length || Object.values(f.steps).some((st) => st.some((s) => s.from === id || s.to === id)),
  );
}

/** The view an element belongs to: its owner's inner view, or the first system view showing it. */
export function homeViewId(p: Project, id: string, fallback: string): string {
  const el = elementById(p, id);
  if (!el) return fallback;
  if (el.parent) {
    const inner = innerViewOf(p, el.parent);
    if (inner) return inner.id;
  }
  const v = p.views.find((x) => !x.owner && x.items.some((i) => i.id === id)) ?? p.views.find((x) => x.items.some((i) => i.id === id));
  return v ? v.id : fallback;
}

export type Focus = {
  nodes: Set<string>;
  edges: Set<string>;
  /** Step numbers per relation id, for a feature shown inside an inner view. */
  steps: Map<string, number[]>;
};

/** What to highlight on a view for the current selection. Null means nothing is dimmed. */
export function focusFor(p: Project, v: View, sel: string | null): Focus | null {
  if (!sel || v.owner === sel) return null;
  const nodes = new Set<string>();
  const edges = new Set<string>();
  const steps = new Map<string, number[]>();
  // A feature lights its path; a business scenario lights the paths of all its features (inside a service without
  // step numbers, since each feature counts its own).
  const feature = p.features.find((f) => f.id === sel);
  const scenario = feature ? undefined : scenarioById(p, sel);
  const paths = feature ? [feature] : scenario ? featuresOf(p, scenario) : [];
  if (feature || scenario) {
    for (const f of paths) {
      if (v.owner) {
        (f.steps[v.owner] ?? []).forEach((s, k) => {
          if (s.from) nodes.add(s.from);
          if (s.to) nodes.add(s.to);
          if (!s.from || !s.to) return;
          const rel = p.relations.find((r) => r.from === s.from && r.to === s.to);
          if (!rel) return;
          edges.add(rel.id);
          if (feature) steps.set(rel.id, [...(steps.get(rel.id) ?? []), k + 1]);
        });
      } else {
        [...f.actors, ...f.touches, ...Object.keys(f.steps)].forEach((id) => {
          const seen = new Set<string>();
          let el = elementById(p, id);
          while (el?.parent && !seen.has(el.id)) { seen.add(el.id); el = elementById(p, el.parent); }
          if (el) nodes.add(el.id);
        });
      }
    }
    if (!v.owner) {
      relationsInView(p, v).forEach((r) => {
        if (nodes.has(r.from) && nodes.has(r.to)) edges.add(r.id);
      });
    }
    return { nodes, edges, steps };
  }
  const rel = p.relations.find((r) => r.id === sel);
  if (rel) return { nodes: new Set([rel.from, rel.to]), edges: new Set([rel.id]), steps };
  const group = v.frames.find((f) => f.id === sel && f.members);
  if (group) {
    [group.id, ...(group.members ?? [])].forEach((id) => nodes.add(id));
    p.relations.forEach((r) => {
      if (r.from !== group.id && r.to !== group.id) return;
      edges.add(r.id);
      nodes.add(r.from);
      nodes.add(r.to);
    });
    return { nodes, edges, steps };
  }
  // A selection that no longer exists (e.g. deleted elsewhere) highlights nothing.
  if (!p.elements.some((e) => e.id === sel)) return null;
  nodes.add(sel);
  p.relations.forEach((r) => {
    if (r.from !== sel && r.to !== sel) return;
    edges.add(r.id);
    nodes.add(r.from);
    nodes.add(r.to);
  });
  // A box with no lines on this view has nothing to light up, so nothing fades either.
  const shown = new Set([...v.items.map((i) => i.id), ...v.frames.map((f) => f.id)]);
  if (![...edges].some((id) => { const r = p.relations.find((x) => x.id === id); return !!r && shown.has(r.from) && shown.has(r.to); })) return null;
  return { nodes, edges, steps };
}
