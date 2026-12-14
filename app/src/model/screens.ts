// How an app's screens are built. A screen uses UI components, and a component can use other components, each
// drawn as a `uses` line. Components are shared: one ProductCard sits on several pages, so it is one part with a
// line from each page, never a copy inside each.

import { elementById } from "./paths";
import type { PlanElement, Project, Relation } from "./types";

const hosts = new Set(["screen", "uicomponent"]);

/** A line that puts a UI component on a screen, or inside another component. */
export function isComposition(p: Project, r: Relation): boolean {
  return elementById(p, r.to)?.type === "uicomponent" && hosts.has(elementById(p, r.from)?.type ?? "");
}

/** The UI components on a screen, or inside a component, in the order they were added. */
export function componentsOf(p: Project, id: string): PlanElement[] {
  return p.relations.filter((r) => r.from === id && isComposition(p, r)).flatMap((r) => elementById(p, r.to) ?? []);
}

/** The screens and components a UI component is used in. */
export function usedIn(p: Project, id: string): PlanElement[] {
  return p.relations.filter((r) => r.to === id && isComposition(p, r)).flatMap((r) => elementById(p, r.from) ?? []);
}

/** Everything a screen is built from, each once, with how deep it sits: its components, theirs, and so on. */
export function screenParts(p: Project, id: string): { el: PlanElement; depth: number }[] {
  const out: { el: PlanElement; depth: number }[] = [];
  const seen = new Set([id]);
  const walk = (host: string, depth: number) => {
    for (const c of componentsOf(p, host)) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push({ el: c, depth });
      if (depth < 5) walk(c.id, depth + 1);
    }
  };
  walk(id, 0);
  return out;
}

/**
 * What a screen and its components lead to when used: the logic they call, the data access behind it, and on
 * to the API endpoints and systems outside the app. Each once, nearest first.
 */
export function screenPath(p: Project, id: string): PlanElement[] {
  const start = [id, ...screenParts(p, id).map((x) => x.el.id)];
  const seen = new Set(start);
  const out: PlanElement[] = [];
  let edge = start;
  for (let hop = 0; hop < 4 && edge.length; hop++) {
    const next: string[] = [];
    for (const r of p.relations) {
      if (!edge.includes(r.from) || seen.has(r.to) || isComposition(p, r)) continue;
      const el = elementById(p, r.to);
      if (!el || el.type === "screen") continue;
      seen.add(el.id);
      out.push(el);
      next.push(el.id);
    }
    edge = next;
  }
  return out;
}

export type Placed = { el: PlanElement; kids: Placed[]; shared: boolean; usedIn: PlanElement[] };

/**
 * The UI layer of an app as a tree for the Layers view: each screen with its components under it. A component on
 * one screen sits under that screen; one used in several places is listed once under Shared, and each screen shows
 * a pointer to it. Components on no screen yet are listed apart.
 */
export function uiTree(p: Project, items: PlanElement[]) {
  const listed = new Set(items.map((e) => e.id));
  const users = (id: string) => usedIn(p, id).filter((u) => listed.has(u.id));
  const placed = new Set<string>();
  const place = (el: PlanElement, path: Set<string>): Placed => {
    const by = users(el.id);
    const shared = by.length > 1;
    if (shared || path.has(el.id) || path.size > 5) return { el, kids: [], shared, usedIn: by };
    placed.add(el.id);
    const inner = new Set([...path, el.id]);
    return { el, kids: componentsOf(p, el.id).filter((c) => listed.has(c.id)).map((c) => place(c, inner)), shared, usedIn: by };
  };
  const screens = items.filter((e) => e.type === "screen").map((s) => place(s, new Set()));
  const sharedOnes = items
    .filter((e) => e.type === "uicomponent" && users(e.id).length > 1)
    .map((c) => {
      placed.add(c.id);
      return { el: c, kids: componentsOf(p, c.id).filter((k) => listed.has(k.id)).map((k) => place(k, new Set([c.id]))), shared: true, usedIn: users(c.id) };
    });
  const loose = items.filter((e) => e.type === "uicomponent" && !placed.has(e.id));
  const others = items.filter((e) => e.type !== "screen" && e.type !== "uicomponent");
  return { screens, shared: sharedOnes, loose, others };
}
