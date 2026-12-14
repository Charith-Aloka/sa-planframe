// Changes to a project copy that the store and the importer share.

import { SHAPE_OF, SHAPES } from "../components/shapes";
import { elementById } from "./paths";
import { columnRows, makeRules, ruleSet, tableLinks, tablesOf, toggleRule, withColumns } from "./data";
import { frameMembers, shiftAround, type Rect } from "./queries";
import { pruneSecurity } from "./security";
import type { ElementType, Frame, Project, View } from "./types";

/** Size of a symbol on the canvas. */
export const sizeOf = (type: ElementType) => SHAPES[SHAPE_OF[type]];

/** Move what sits outside an inner view's outline after the outline went from `before` to its current size. */
export function pushOutside(p: Project, v: View, f: Frame, before: Rect) {
  const inside = new Set(frameMembers(p, v, f));
  const outside = v.items.flatMap((i) => {
    const el = elementById(p, i.id);
    if (inside.has(i.id) || !el) return [];
    const z = sizeOf(el.type);
    return [{ id: i.id, x: i.x, y: i.y, w: z.w, h: z.h }];
  });
  for (const [id, pos] of shiftAround(before, { x: f.x, y: f.y, w: f.w, h: f.h }, outside)) {
    const it = v.items.find((i) => i.id === id);
    if (it) Object.assign(it, { x: Math.round(pos.x), y: Math.round(pos.y) });
  }
}

/** Inside an inner view, stretch the owner's outline so these symbols sit inside it. It never shrinks on its own. */
export function growBoundary(p: Project, v: View, ids: string[]) {
  const f = v.owner ? v.frames.find((x) => x.tone === "boundary") : undefined;
  if (!f) return;
  const before = { x: f.x, y: f.y, w: f.w, h: f.h };
  for (const id of ids) {
    const it = v.items.find((i) => i.id === id);
    const el = elementById(p, id);
    if (!it || !el || it.ref || el.parent !== v.owner) continue;
    const z = sizeOf(el.type);
    const x1 = Math.min(f.x, it.x - 24);
    const y1 = Math.min(f.y, it.y - 40);
    const x2 = Math.max(f.x + f.w, it.x + z.w + 24);
    const y2 = Math.max(f.y + f.h, it.y + z.h + 24);
    Object.assign(f, { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) });
  }
  if (f.x !== before.x || f.y !== before.y || f.w !== before.w || f.h !== before.h) pushOutside(p, v, f, before);
}

/** Remove elements (and everything inside them) with their lines, view places and feature links. */
export function removeElements(p: Project, ids: string[]) {
  const gone = new Set(ids);
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of p.elements) {
      if (e.parent && gone.has(e.parent) && !gone.has(e.id)) { gone.add(e.id); grew = true; }
    }
  }
  // Groups belong to their view. Their connections disappear when that owner's view disappears.
  for (const v of p.views) if (v.owner && gone.has(v.owner)) for (const f of v.frames) gone.add(f.id);
  const tables = p.elements.some((e) => e.type === "entity" && gone.has(e.id)) ? tablesOf(p) : [];
  const removedLinks = tableLinks(tables).filter((l) => gone.has(l.to) && !gone.has(l.from));
  for (const table of tables) {
    if (!table.el || !removedLinks.some((l) => l.from === table.key)) continue;
    const rows = columnRows(table).map((row) => removedLinks.some((l) => l.from === table.key && l.column === row.name)
      ? { ...row, rules: toggleRule(makeRules({ ...ruleSet(row.rules), fk: undefined }), "no fk", true) } : row);
    table.el.body = withColumns(table.el.body, rows);
  }
  p.elements = p.elements.filter((e) => !gone.has(e.id));
  p.relations = p.relations.filter((r) => !gone.has(r.from) && !gone.has(r.to));
  p.views = p.views.filter((v) => !(v.owner && gone.has(v.owner)));
  for (const v of p.views) {
    v.items = v.items.filter((i) => !gone.has(i.id));
    for (const f of v.frames) if (f.members) f.members = f.members.filter((m) => !gone.has(m));
  }
  for (const f of p.features) {
    f.touches = f.touches.filter((t) => !gone.has(t));
    f.actors = f.actors.filter((a) => !gone.has(a));
    for (const owner of Object.keys(f.steps)) {
      if (gone.has(owner)) delete f.steps[owner];
      else f.steps[owner] = f.steps[owner].map((st) => {
        if (!(st.from && gone.has(st.from)) && !(st.to && gone.has(st.to))) return st;
        return { text: st.text };
      });
    }
  }
  // Keep the explanation and failure handling as a note, without dangling endpoints.
  for (const e of p.elements) if (e.flow) e.flow = e.flow.map((st) => {
    if (!(st.from && gone.has(st.from)) && !(st.to && gone.has(st.to))) return st;
    const { from: _from, to: _to, ...note } = st;
    return note;
  });
  pruneSecurity(p);
}
