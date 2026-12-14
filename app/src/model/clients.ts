// A backend that several apps call (a web app and an admin app on one app server, a phone app and a dashboard on one
// API) gives each app its own endpoints, under its own path and sign-in, and shares the use cases, rules and data
// code behind them. This works out which app each part of the backend's API layer is for, so its inside shows the
// API split by app.

import { sizeOf } from "./edits";
import { layerIndex, layersOf } from "./layers";
import { elementById } from "./paths";
import { fieldOf, plain, roleTest, rolesOf, topOf } from "./security";
import type { ElementType, PlanElement, Project, View } from "./types";

const APPS = new Set<ElementType>(["frontend", "mobile", "desktop", "cli", "kiosk", "extension"]);
/** The way in: what passes an app's calls on to the backend without making them itself. */
const ENTRIES = new Set<ElementType>(["gateway", "loadbalancer", "cdn", "waf", "dns", "api"]);

const isApp = (el?: PlanElement) => !!el && !el.parent && APPS.has(el.type);
const isEntry = (el?: PlanElement) => !!el && !el.parent && ENTRIES.has(el.type);
/** The IDs of the apps among these. */
const appIds = (els: (PlanElement | undefined)[]) => els.flatMap((e) => (e && isApp(e) ? [e.id] : []));

export type ApiGroup = {
  key: string;
  /** "Web app API", "Shared by Web app and Admin app", or "Other endpoints". */
  label: string;
  /** The app the group is for; none for the shared group and the others. */
  app?: PlanElement;
  ids: string[];
};

export type ApiSplit = {
  /** The apps that call the backend, top to bottom as the system diagram has them. */
  apps: PlanElement[];
  /** For each part of the API layer, the IDs of the apps it is for: one, several (shared), or none known. */
  of: Map<string, string[]>;
  /** Each app's own parts, then the shared ones, then the rest; empty groups left out. */
  groups: ApiGroup[];
};

const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/**
 * The apps whose calls reach a symbol or the parts inside it: straight, or through the way in (a CDN, then a
 * gateway). Top to bottom as the system diagram has them.
 */
export function appsCalling(p: Project, ownerId: string): PlanElement[] {
  const into = new Map<string, string[]>();
  for (const r of p.relations) into.set(r.to, [...(into.get(r.to) ?? []), r.from]);
  const inside = new Set([ownerId, ...p.elements.filter((e) => e.parent === ownerId).map((e) => e.id)]);
  const reaching = new Set<string>();
  const passed = new Set<string>();
  let front = [...inside];
  for (let depth = 0; depth < 4 && front.length; depth++) {
    const next: string[] = [];
    for (const id of front) {
      for (const from of into.get(id) ?? []) {
        const top = topOf(p, from);
        if (!top || inside.has(top.id)) continue;
        if (isApp(top)) reaching.add(top.id);
        else if (isEntry(top) && !passed.has(top.id)) {
          passed.add(top.id);
          next.push(top.id, ...p.elements.filter((e) => e.parent === top.id).map((e) => e.id));
        }
      }
    }
    front = next;
  }
  const system = p.views.find((v) => !v.owner);
  const y = (id: string) => system?.items.find((i) => i.id === id)?.y ?? Infinity;
  return [...reaching].flatMap((id) => elementById(p, id) ?? []).sort((a, b) => y(a.id) - y(b.id) || a.name.localeCompare(b.name));
}

/**
 * The API layer of a service or an app server split by the app each part is for, when two or more apps call it
 * and at least one part is known to be for one of them; otherwise null. A part is for the apps whose lines reach it,
 * from the app itself or from inside it (its data access); reached only through the way in (a gateway), it is for
 * the apps of the roles its `auth` names: Staff signs in to the admin app, so "Staff JWT" is the admin app's.
 */
export function apiSplit(p: Project, ownerId: string): ApiSplit | null {
  const owner = elementById(p, ownerId);
  const layers = owner ? layersOf(owner.type) : null;
  if (!owner || !layers || layers[0].id !== "api") return null;
  const kids = p.elements.filter((e) => e.parent === ownerId);
  const api = kids.filter((e) => layerIndex(layers, e.type) === 0);
  if (!api.length) return null;
  const apps = appsCalling(p, ownerId);
  if (apps.length < 2) return null;
  const into = new Map<string, string[]>();
  for (const r of p.relations) into.set(r.to, [...(into.get(r.to) ?? []), r.from]);

  // Which apps each role signs in to: the lines from its actor.
  const appsOfRole = new Map<string, string[]>();
  const roles = rolesOf(p);
  for (const a of roles) {
    const mine = appIds(p.relations.filter((r) => r.from === a.id).map((r) => topOf(p, r.to)));
    appsOfRole.set(a.id, [...new Set(mine)]);
  }
  const order = (ids: Iterable<string>) => apps.map((a) => a.id).filter((id) => [...ids].includes(id));
  const of = new Map<string, string[]>();
  for (const e of api) {
    const direct = new Set(appIds((into.get(e.id) ?? []).map((from) => topOf(p, from))));
    if (direct.size) {
      of.set(e.id, order(direct));
      continue;
    }
    const auth = plain(fieldOf(e, "auth"));
    const named = auth ? roles.filter((a) => roleTest(a.name).test(auth)) : [];
    of.set(e.id, order(new Set(named.flatMap((a) => appsOfRole.get(a.id) ?? []))));
  }
  if (![...of.values()].some((l) => l.length)) return null;

  const groups: ApiGroup[] = apps.map((app) => ({ key: app.id, label: `${app.name} API`, app, ids: api.filter((e) => of.get(e.id)?.length === 1 && of.get(e.id)?.[0] === app.id).map((e) => e.id) }));
  const shared = api.filter((e) => (of.get(e.id)?.length ?? 0) > 1);
  const sets = new Set(shared.map((e) => of.get(e.id)?.join()));
  const sharedBy = sets.size === 1 ? listed((of.get(shared[0].id) ?? []).map((id) => elementById(p, id)?.name ?? id)) : "several apps";
  groups.push({ key: "shared", label: `Shared by ${sharedBy}`, ids: shared.map((e) => e.id) });
  groups.push({ key: "other", label: "Other endpoints", ids: api.filter((e) => !of.get(e.id)?.length).map((e) => e.id) });
  return { apps, of, groups: groups.filter((g) => g.ids.length) };
}

/** What one app uses inside the backend: its endpoints (its own and the shared ones), and every part they lead to. */
export function sliceOf(p: Project, ownerId: string, split: ApiSplit, appId: string): Set<string> {
  const kids = new Set(p.elements.filter((e) => e.parent === ownerId).map((e) => e.id));
  const out = new Set([...split.of].filter(([, apps]) => apps.includes(appId)).map(([id]) => id));
  let front = [...out];
  while (front.length) {
    const next: string[] = [];
    for (const r of p.relations) {
      if (front.includes(r.from) && kids.has(r.to) && !out.has(r.to)) {
        out.add(r.to);
        next.push(r.to);
      }
    }
    front = next;
  }
  return out;
}

/** A box on the drawn inside around one group of the API layer, with its name in a row at its top. */
export type ApiBox = { id: string; label: string; app?: ElementType; x: number; y: number; w: number; h: number };

/** Room a group's box keeps around its parts: a row for its name above them, a little on the other sides. */
export const API_BOX = { side: 8, top: 34, bottom: 8 };

/**
 * The boxes around each group of the API layer, from where its parts are drawn. None while the parts are not drawn
 * in groups (a layout made before, or parts dragged among another app's): boxes that overlap, or a box over a part
 * of another group, would mislead. Arrange puts each group together with room for its box.
 */
export function apiBoxesFor(split: ApiSplit | null, parts: { id: string; x: number; y: number; w: number; h: number }[]): ApiBox[] {
  if (!split) return [];
  const at = new Map(parts.map((b) => [b.id, b]));
  const boxes = split.groups.flatMap((g) => {
    const mine = g.ids.flatMap((id) => at.get(id) ?? []);
    if (!mine.length) return [];
    const x1 = Math.min(...mine.map((b) => b.x)) - API_BOX.side;
    const y1 = Math.min(...mine.map((b) => b.y)) - API_BOX.top;
    const x2 = Math.max(...mine.map((b) => b.x + b.w)) + API_BOX.side;
    const y2 = Math.max(...mine.map((b) => b.y + b.h)) + API_BOX.bottom;
    return [{ id: `api-${g.key}`, label: g.label, ...(g.app ? { app: g.app.type } : {}), x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1), ids: g.ids }];
  });
  type R = { x: number; y: number; w: number; h: number };
  const over = (a: R, b: R) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const tangled = boxes.some((b, i) => boxes.some((c, j) => j > i && over(b, c)) || parts.some((pt) => !b.ids.includes(pt.id) && over(b, pt)));
  return tangled ? [] : boxes.map(({ ids: _, ...box }) => box);
}

/** The API boxes of an inner view, from where its parts are drawn. */
export function apiBoxesOf(p: Project, v: View): ApiBox[] {
  if (!v.owner) return [];
  const split = apiSplit(p, v.owner);
  if (!split) return [];
  const parts = v.items.flatMap((i) => {
    const el = i.ref ? undefined : elementById(p, i.id);
    return el && el.parent === v.owner ? [{ id: i.id, x: i.x, y: i.y, ...sizeOf(el.type) }] : [];
  });
  return apiBoxesFor(split, parts);
}
