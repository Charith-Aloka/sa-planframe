// Places symbols that have no position yet, such as those read from files an AI wrote.
// Columns run left to right: who uses the system, apps, the way in, logic, data, then outside systems.

import { TYPES } from "./catalog";
import { flowRanks, isFlowOwner } from "./flowchart";
import { API_BOX, apiBoxesOf, apiSplit } from "./clients";
import { growBoundary, pushOutside, sizeOf } from "./edits";
import { bandsFor, layerIndex, layersOf, reflowColumns, type Layer } from "./layers";
import { elementById } from "./paths";
import { innerViewOf } from "./queries";
import type { ElementType, Project, Relation, View, ViewItem } from "./types";

const COLUMN: Record<ElementType, number> = {
  actor: 0, team: 0, organization: 0, device: 0,
  frontend: 1, mobile: 1, desktop: 1, cli: 1, kiosk: 1, extension: 1, screen: 1, uicomponent: 1, edge: 1, report: 1,
  cdn: 2, dns: 2, waf: 2, loadbalancer: 2, gateway: 2, api: 2, endpoint: 2, webhook: 2, middleware: 2, realtime: 2,
  service: 3, server: 3, function: 3, worker: 3, job: 3, workflow: 3, agent: 3, mcp: 3, usecase: 3, process: 3, capability: 3,
  module: 3, component: 3, plugin: 3, pipeline: 3, stream: 3, task: 3, decision: 3, startend: 3, timer: 3, firmware: 3, identity: 3,
  statestore: 3,
  flowchart: 3, inputoutput: 3, subprocess: 3, multidocument: 3, preparation: 3,
  manualinput: 3, manualoperation: 3, connector: 3, offpage: 3, display: 3,
  adapter: 4, class: 4, interface: 4, library: 4, script: 4, mlmodel: 4, prompt: 4, aitool: 4, rule: 4, statemachine: 4, enum: 4,
  policy: 4, config: 4, secrets: 4, certificate: 4,
  database: 5, nosql: 5, cache: 5, searchindex: 5, storage: 5, warehouse: 5, timeseries: 5, vector: 5, graphdb: 5, spreadsheet: 5,
  file: 5, entity: 5, knowledge: 5, audit: 5, queue: 5, topic: 5, event: 5, notification: 5, document: 5,
  external: 6, enterprise: 6, integration: 6, analytics: 6, monitoring: 6, logging: 6,
  vm: 7, container: 7, cluster: 7, hosting: 7, mesh: 7, network: 7, region: 7, environment: 7, repo: 7, cicd: 7, registry: 7, iac: 7,
  test: 7, evaluation: 7, runbook: 7,
  note: 8, adr: 8, question: 8, risk: 8, quality: 8, goal: 8, pricing: 8,
};

const GAP_X = 140;
const COLUMN_STEP = 250;
/** Columns taller than this wrap into several. */
const MAX_ROWS = 40;
/** The most columns an app's UI layer spreads over, and the space between them (narrower than between layers). */
const UI_COLUMNS = 3;
const UI_GAP_X = 100;
/** Extra room between two groups of a column (an app's endpoints, then the next app's) for the next group's name. */
const GROUP_GAP = API_BOX.top + API_BOX.bottom - 8;

type Box = { id: string; col: number; w: number; h: number };
type Pos = { x: number; y: number };

/**
 * Lay boxes out in columns (the layers inside a service, with what calls in on the left and what it uses on the
 * right). Each column is ordered so as few lines as possible cross, then each box moves level with what it
 * connects to as far as the boxes above and below it allow, so an endpoint and its use case sit on one straight
 * line. A neighbour connected to many (an adapter every use case calls) pulls little, and boxes only there for
 * context (what calls in from outside, what the inside uses) follow the others without pulling them.
 * `gapAfter` gives the space between two columns, by their numbers. `groups` keeps boxes of one group together in
 * their column, the groups in the order of their numbers with room between them (each app's endpoints in a
 * backend's API). Returns top-left positions.
 */
export function layoutColumns(
  boxes: Box[], rels: Relation[], gapY: number, origin: Pos = { x: 0, y: 0 }, context = new Set<string>(),
  gapAfter: (col: number, next: number) => number = () => GAP_X, groups = new Map<string, number>(),
): Map<string, Pos> {
  const colOf = new Map(boxes.map((b) => [b.id, b.col]));
  const near = new Map<string, string[]>();
  for (const r of rels) {
    if (r.from === r.to || !colOf.has(r.from) || !colOf.has(r.to) || colOf.get(r.from) === colOf.get(r.to)) continue;
    near.set(r.from, [...(near.get(r.from) ?? []), r.to]);
    near.set(r.to, [...(near.get(r.to) ?? []), r.from]);
  }
  const pulling = (id: string) => (near.get(id) ?? []).filter((n) => !context.has(n));
  // Where a box would like to be: the middle of its neighbours, each counting less the more boxes it connects to.
  const pull = (id: string, at: Map<string, number>) => {
    let sum = 0;
    let weight = 0;
    for (const n of context.has(id) ? (near.get(id) ?? []) : pulling(id)) {
      const w = 1 / Math.max(1, pulling(n).length);
      sum += (at.get(n) as number) * w;
      weight += w;
    }
    return weight ? sum / weight : undefined;
  };

  // Order: a few sweeps each way, keeping the one with the fewest crossing lines.
  const group = (b: Box) => groups.get(b.id) ?? 0;
  const cols = [...new Set(boxes.map((b) => b.col))]
    .sort((a, b) => a - b)
    .map((c) => boxes.filter((b) => b.col === c).sort((a, b) => group(a) - group(b) || a.id.localeCompare(b.id, undefined, { numeric: true })));
  const rank = new Map<string, number>();
  const measure = (col: Box[]) => col.forEach((b, i) => rank.set(b.id, col.length === 1 ? 0.5 : i / (col.length - 1)));
  cols.forEach(measure);
  const links = [...near].flatMap(([a, list]) => list.filter((b) => a < b).map((b) => ((colOf.get(a) as number) < (colOf.get(b) as number) ? [a, b] : [b, a])));
  const crossings = () => {
    let n = 0;
    for (let i = 0; i < links.length; i++) {
      for (let j = i + 1; j < links.length; j++) {
        const [a1, b1] = links[i];
        const [a2, b2] = links[j];
        if (colOf.get(a1) !== colOf.get(a2) || colOf.get(b1) !== colOf.get(b2)) continue;
        if (((rank.get(a1) as number) - (rank.get(a2) as number)) * ((rank.get(b1) as number) - (rank.get(b2) as number)) < 0) n++;
      }
    }
    return n;
  };
  let best = { n: Infinity, order: cols.map((c) => c.map((b) => b.id)) };
  for (let sweep = 0; sweep < 12; sweep++) {
    const seq = cols.map((_, i) => (sweep % 2 ? cols.length - 1 - i : i));
    for (const ci of seq) {
      const col = cols[ci];
      const score = new Map(col.map((b) => [b.id, pull(b.id, rank) ?? (rank.get(b.id) as number)]));
      col.sort((a, b) => group(a) - group(b) || (score.get(a.id) as number) - (score.get(b.id) as number));
      measure(col);
    }
    const n = crossings();
    if (n < best.n) best = { n, order: cols.map((c) => c.map((b) => b.id)) };
  }
  const byId = new Map(boxes.map((b) => [b.id, b]));
  // Only very tall columns wrap: a second column of the same layer makes lines cross the first.
  const wrapped = best.order.flatMap((ids) => {
    const col = ids.map((id) => byId.get(id) as Box);
    const parts = Math.max(1, Math.ceil(col.length / MAX_ROWS));
    const size = Math.ceil(col.length / parts);
    return Array.from({ length: parts }, (_, i) => col.slice(i * size, (i + 1) * size));
  });

  // Heights: each column stacked, then levelled with its neighbours a few times over.
  const centre = new Map<string, number>();
  const apart = (a: Box, b: Box) => groups.has(a.id) && groups.has(b.id) && group(a) !== group(b);
  const gap = (col: Box[], i: number) => col[i].h / 2 + gapY + col[i + 1].h / 2 + (apart(col[i], col[i + 1]) ? GROUP_GAP : 0);
  for (const col of wrapped) {
    let y = 0;
    col.forEach((b, i) => {
      centre.set(b.id, y);
      if (i < col.length - 1) y += gap(col, i);
    });
    for (const b of col) centre.set(b.id, (centre.get(b.id) as number) - y / 2);
  }
  for (let round = 0; round < 8; round++) {
    const seq = wrapped.map((_, i) => (round % 2 ? wrapped.length - 1 - i : i));
    for (const ci of seq) {
      const col = wrapped[ci];
      const want = col.map((b) => pull(b.id, centre) ?? (centre.get(b.id) as number));
      let at = 0;
      const offsets = col.map((_, i) => {
        const here = at;
        if (i < col.length - 1) at += gap(col, i);
        return here;
      });
      const fit = nonDecreasing(want.map((w, i) => w - offsets[i]));
      col.forEach((b, i) => centre.set(b.id, fit[i] + offsets[i]));
    }
  }

  const top = Math.min(...boxes.map((b) => (centre.get(b.id) as number) - b.h / 2));
  const out = new Map<string, Pos>();
  let x = origin.x;
  wrapped.forEach((col, k) => {
    const width = Math.max(...col.map((b) => b.w));
    for (const b of col) out.set(b.id, { x: Math.round(x + (width - b.w) / 2), y: Math.round(origin.y + (centre.get(b.id) as number) - b.h / 2 - top) });
    if (k < wrapped.length - 1) x += width + gapAfter(col[0].col, wrapped[k + 1][0].col);
  });
  return out;
}

/**
 * Inside an app, its screens and components side by side instead of one long column: first the screens people
 * reach directly (with a line from outside the app, such as from a person, or with no other screen leading to
 * them), then the screens and components those lead to, then everything further on. Returns each UI part's
 * column within its layer, from 0 to UI_COLUMNS - 1.
 */
export function uiColumns(p: Project, ownerId: string, layers: Layer[], kids: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const ui = layers.findIndex((l) => l.id === "ui");
  if (ui < 0) return out;
  const typeOf = (id: string) => elementById(p, id)?.type ?? "note";
  const byId = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const parts = kids.filter((id) => layerIndex(layers, typeOf(id)) === ui).sort(byId);
  const inUi = new Set(parts);
  const inside = new Set([ownerId, ...kids]);
  const isScreen = (id: string) => typeOf(id) === "screen";
  const users = new Map<string, string[]>();
  const reached = new Set<string>();
  for (const r of p.relations) {
    if (!inUi.has(r.to) || r.from === r.to) continue;
    if (inUi.has(r.from)) users.set(r.to, [...(users.get(r.to) ?? []), r.from]);
    else if (!inside.has(r.from) && elementById(p, r.from)) reached.add(r.to);
  }
  const screens = parts.filter(isScreen);
  // Screens: those people reach directly first, then those only other screens lead to. Screens that only lead to
  // each other, round in a circle, start with the first of them.
  const first = screens.filter((id) => reached.has(id) || !(users.get(id) ?? []).some(isScreen));
  if (!first.length && screens.length) first.push(screens[0]);
  for (const id of screens) out.set(id, first.includes(id) ? 0 : 1);
  // Components right of what uses them, so no line runs down a column; those no screen uses yet after the screens.
  const comps = parts.filter((id) => !isScreen(id));
  const last = UI_COLUMNS - 1;
  for (const id of comps) out.set(id, reached.has(id) || !screens.length ? 0 : 1);
  for (let changed = true, round = 0; changed && round < parts.length; round++) {
    changed = false;
    for (const id of comps) {
      const by = (users.get(id) ?? []).map((u) => out.get(u) as number);
      const col = Math.min(last, Math.max(out.get(id) as number, ...by.map((c) => c + 1)));
      if (col !== out.get(id)) {
        out.set(id, col);
        changed = true;
      }
    }
  }
  return out;
}

const uniqueViewId = (p: Project, base: string) => {
  let id = base;
  for (let n = 2; p.views.some((v) => v.id === id); n++) id = `${base}-${n}`;
  return id;
};

/** Where refs sit in an inner view: callers on the left, what the inside calls on the right. */
type Side = Map<string, "in" | "out">;

/** Put these symbols on a view. An empty view gets a full layout; otherwise they fit around what is there. */
function placeOn(p: Project, v: View, ids: string[], side: Side) {
  if (!ids.length) return;
  const typeOf = (id: string) => elementById(p, id)?.type ?? "note";
  const size = (id: string) => sizeOf(typeOf(id));
  const gapY = v.owner ? 30 : 46;
  const owner = v.owner ? elementById(p, v.owner) : undefined;
  const layers = owner ? layersOf(owner.type) : null;
  const kids = ids.filter((id) => !side.has(id));
  const flow = owner && isFlowOwner(owner.type) ? flowRanks(kids, p.relations) : null;
  // Inside a service or an app, parts line up by layer; on the system diagram round the backend; elsewhere by type.
  const colOf = (id: string) => flow ? (flow.get(id) ?? 0) : (layers ? layerIndex(layers, typeOf(id)) : v.owner ? COLUMN[typeOf(id)] : systemColumn(typeOf(id)));

  if (!v.items.length) {
    // A new system diagram, such as one read from Claude's files: the backend down the middle, what calls in on
    // the left, what it keeps on the right, outside systems above and below.
    if (!v.owner) return layoutSystem(p, v, ids);
    // Inside an app its UI layer spreads over a few columns, closer together than the layers (see uiColumns).
    const sub = layers ? uiColumns(p, v.owner, layers, kids) : new Map<string, number>();
    const col = (id: string) => (layers ? colOf(id) * UI_COLUMNS + (sub.get(id) ?? 0) : colOf(id));
    const kidCols = kids.map(col);
    const min = kidCols.length ? Math.min(...kidCols) : 0;
    const max = kidCols.length ? Math.max(...kidCols) : 0;
    const boxes = ids.map((id) => {
      const s = side.get(id);
      return { id, col: s === "in" ? min - 1 : s === "out" ? max + 1 : col(id), ...size(id) };
    });
    const set = new Set(ids);
    const sameLayer = (a: number, b: number) => !!layers && a >= min && b <= max && Math.floor(a / UI_COLUMNS) === Math.floor(b / UI_COLUMNS);
    // A backend several apps call: each app's endpoints together, in the order the system diagram has the apps.
    const split = apiSplit(p, v.owner);
    const groups = new Map(split?.groups.flatMap((g, k) => g.ids.map((id) => [id, k] as const)) ?? []);
    const pos = layoutColumns(
      boxes, p.relations.filter((r) => set.has(r.from) && set.has(r.to)), gapY, undefined, new Set(side.keys()),
      (a, b) => flow ? 80 : (sameLayer(a, b) ? UI_GAP_X : GAP_X), groups,
    );
    for (const b of boxes) v.items.push({ id: b.id, ...(pos.get(b.id) as Pos), ...(side.has(b.id) ? { ref: true } : {}) });
    return;
  }

  // Columns already on the view, by the column number of their types.
  const colX = new Map<number, number[]>();
  for (const it of v.items) {
    if (it.ref) continue;
    const c = colOf(it.id);
    colX.set(c, [...(colX.get(c) ?? []), it.x]);
  }
  const known = [...colX.entries()].map(([c, xs]) => [c, xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]] as const).sort((a, b) => a[0] - b[0]);
  const xFor = (c: number) => {
    const exact = known.find(([k]) => k === c);
    if (exact) return exact[1];
    const lower = known.filter(([k]) => k < c).pop();
    const higher = known.find(([k]) => k > c);
    if (lower && higher) return Math.round(lower[1] + ((higher[1] - lower[1]) * (c - lower[0])) / (higher[0] - lower[0]));
    if (lower) return lower[1] + COLUMN_STEP * (c - lower[0]);
    if (higher) return higher[1] - COLUMN_STEP * (higher[0] - c);
    return 0;
  };
  const kidItems = v.items.filter((i) => !i.ref);
  const left = kidItems.length ? Math.min(...kidItems.map((i) => i.x)) : 0;
  const right = kidItems.length ? Math.max(...kidItems.map((i) => i.x + size(i.id).w)) : 0;
  const refX = (s: "in" | "out") => {
    const same = v.items.filter((i) => i.ref && (s === "in" ? i.x < left : i.x >= right));
    if (same.length) return same[0].x;
    return s === "in" ? left - COLUMN_STEP : right + GAP_X + 30;
  };

  const overlaps = (x: number, y: number, w: number, h: number) =>
    v.items.some((i) => {
      const z = size(i.id);
      return x < i.x + z.w + 24 && i.x < x + w + 24 && y < i.y + z.h + 20 && i.y < y + h + 20;
    });
  for (const id of ids) {
    const s = side.get(id);
    // Inside a service or an app a part goes in its layer's column, which is made if it is not drawn yet.
    if (!s && layers) {
      placePart(p, v, id);
      continue;
    }
    const z = size(id);
    const x = s ? refX(s) : xFor(colOf(id));
    const linked = p.relations
      .filter((r) => r.from === id || r.to === id)
      .map((r) => v.items.find((i) => i.id === (r.from === id ? r.to : r.from)))
      .filter((i) => !!i);
    const column = v.items.filter((i) => Math.abs(i.x - x) < 120);
    let y = linked.length
      ? Math.round(linked.reduce((sum, i) => sum + i.y, 0) / linked.length)
      : column.length ? Math.max(...column.map((i) => i.y + size(i.id).h)) + gapY : 0;
    for (let tries = 0; tries < 400 && overlaps(x, y, z.w, z.h); tries++) y += 24;
    v.items.push({ id, x, y, ...(s ? { ref: true } : {}) });
  }
}

const COL_GAP = 74;

/** Boxes in columns, left to right: those whose middles are within a few pixels of each other share one. */
function columnsOf<T extends { x: number; w: number }>(boxes: T[]): T[][] {
  const mid = (b: T) => b.x + b.w / 2;
  const cols: T[][] = [];
  for (const b of [...boxes].sort((a, c) => mid(a) - mid(c))) {
    const last = cols[cols.length - 1];
    if (last && mid(b) - mid(last[last.length - 1]) < 40) last.push(b);
    else cols.push([b]);
  }
  return cols;
}

/** Move everything from x = `from` rightwards by `by`, and widen the outline that reaches past it. */
function shiftRight(v: View, from: number, by: number) {
  for (const i of v.items) if (i.x >= from) i.x += by;
  for (const f of v.frames) {
    if (f.tone === "boundary") {
      if (f.x + f.w > from) f.w += by;
    } else if (f.x >= from) f.x += by;
  }
}

/**
 * Put one new part on the drawn inside of a service or an app: in its layer's column, below what is there.
 * A layer with nothing drawn yet gets a column of its own between its neighbours, and what is right of it
 * moves over. Inside anything else (a database, a cluster) it goes next to the others. It never lands on
 * another symbol.
 */
export function placePart(p: Project, v: View, id: string) {
  const el = elementById(p, id);
  if (!el) return;
  const z = sizeOf(el.type);
  const owner = v.owner ? elementById(p, v.owner) : undefined;
  const layers = owner ? layersOf(owner.type) : null;
  const outline = v.frames.find((f) => f.tone === "boundary");
  const placed = (i: ViewItem) => ({ ...i, ...sizeOf(elementById(p, i.id)?.type ?? "note") });
  const parts = v.items.filter((i) => !i.ref && elementById(p, i.id)?.parent === v.owner).map(placed);
  const start = outline ? { x: outline.x + 24, y: outline.y + 50 } : { x: 0, y: 0 };
  const top = parts.length ? Math.min(...parts.map((b) => b.y)) : start.y;
  let x: number;
  let y = top;
  if (layers) {
    const layer = layerIndex(layers, el.type);
    const inLayer = (k: number) => parts.filter((b) => layerIndex(layers, elementById(p, b.id)?.type ?? "note") === k);
    const mine = inLayer(layer);
    if (mine.length) {
      // An app's UI layer can have a few columns (see uiColumns): a new screen goes in the first, as nothing leads
      // to it yet, and a new component in the second. Every other layer is one column.
      const cols = columnsOf(mine);
      const col = layers[layer].id === "ui" && cols.length > 1 ? cols[Math.min(el.type === "screen" ? 0 : 1, cols.length - 1)] : mine;
      x = col.map((b) => b.x).sort((a, b) => a - b)[Math.floor(col.length / 2)];
      y = Math.max(...col.map((b) => b.y + b.h)) + 30;
    } else {
      const left = [...Array(layer).keys()].map(inLayer).filter((c) => c.length).pop();
      const right = [...Array(layers.length - layer - 1).keys()].map((k) => inLayer(layer + 1 + k)).find((c) => c.length);
      x = left ? Math.max(...left.map((b) => b.x + b.w)) + COL_GAP : start.x;
      if (right) {
        const edge = Math.min(...right.map((b) => b.x));
        const short = x + z.w + COL_GAP - edge;
        if (short > 0) shiftRight(v, edge, short);
      }
    }
  } else if (parts.length) {
    // Next to the others on the top row, or on a new row once that gets wide.
    const x0 = Math.min(...parts.map((b) => b.x));
    const end = Math.max(...parts.filter((b) => Math.abs(b.y - top) < 40).map((b) => b.x + b.w));
    if (end - x0 < 900) x = end + 60;
    else {
      x = x0;
      y = Math.max(...parts.map((b) => b.y + b.h)) + 40;
    }
  } else x = start.x;
  const hits = (at: number) =>
    v.items.some((i) => {
      // Inside a service or an app, what sits outside is moved out of the way afterwards, so only parts count;
      // otherwise a new layer's column would start lower than the others, below an outside reference.
      if (layers && i.ref) return false;
      const b = placed(i);
      return x < b.x + b.w + 20 && b.x < x + z.w + 20 && at < b.y + b.h + 16 && b.y < at + z.h + 16;
    });
  for (let n = 0; n < 400 && hits(y); n++) y += 24;
  v.items.push({ id, x: Math.round(x), y: Math.round(y) });
}

/**
 * Inside a service or an app: space the layer bands exactly BAND_GAP apart (each layer moves as a whole),
 * then fit the outline around them, with room for its title above, moving what sits outside it with its edges.
 */
export function reflowLayers(p: Project, v: View) {
  const owner = v.owner ? elementById(p, v.owner) : undefined;
  if (!owner || !layersOf(owner.type)) return;
  const parts = v.items.flatMap((i) => {
    const el = i.ref ? undefined : elementById(p, i.id);
    return el && el.parent === owner.id ? [{ id: i.id, type: el.type, x: i.x, w: sizeOf(el.type).w }] : [];
  });
  if (!parts.length) return;
  const moves = reflowColumns(owner.type, parts);
  for (const i of v.items) {
    const x = moves.get(i.id);
    if (x !== undefined) i.x = x;
  }
  const f = v.frames.find((x) => x.tone === "boundary");
  // The bands as their parts make them, not as the outline being fitted holds them in.
  const boxes = v.items.flatMap((i) => {
    const el = i.ref ? undefined : elementById(p, i.id);
    return el && el.parent === owner.id ? [{ type: el.type, x: i.x, y: i.y, ...sizeOf(el.type) }] : [];
  });
  const bands = bandsFor(owner.type, boxes, undefined, apiBoxesOf(p, v));
  if (!f || !bands.length) return;
  const before = { x: f.x, y: f.y, w: f.w, h: f.h };
  const left = Math.min(...bands.map((b) => b.x)) - 12;
  const right = Math.max(...bands.map((b) => b.x + b.w)) + 12;
  const top = Math.min(...bands.map((b) => b.y)) - 26;
  const bottom = Math.max(...bands.map((b) => b.y + b.h)) + 12;
  Object.assign(f, { x: Math.round(left), y: Math.round(top), w: Math.round(right - left), h: Math.round(bottom - top) });
  keepPartsInside(p, v);
  pushOutside(p, v, f, before);
}

/** Run a change, such as deleting parts, then re-space the layers of every inside it touched. */
export function reflowAfter(p: Project, change: () => void) {
  const before = new Map(p.views.filter((v) => v.owner).map((v) => [v.id, v.items.map((i) => `${i.id}:${i.x}`).join()]));
  change();
  for (const v of p.views) {
    const was = before.get(v.id);
    if (was !== undefined && was !== v.items.map((i) => `${i.id}:${i.x}`).join()) reflowLayers(p, v);
  }
}

/** A resized outline still wraps every part inside it; returns whether it had to grow back. */
export function keepPartsInside(p: Project, v: View): boolean {
  const f = v.frames.find((x) => x.tone === "boundary");
  const parts = v.items.filter((i) => !i.ref && elementById(p, i.id)?.parent === v.owner);
  if (!f || !parts.length) return false;
  const size = (i: ViewItem) => sizeOf(elementById(p, i.id)?.type ?? "note");
  const x1 = Math.min(f.x, ...parts.map((i) => i.x - 24));
  const y1 = Math.min(f.y, ...parts.map((i) => i.y - 40));
  const x2 = Math.max(f.x + f.w, ...parts.map((i) => i.x + size(i).w + 24));
  const y2 = Math.max(f.y + f.h, ...parts.map((i) => i.y + size(i).h + 24));
  const grew = x1 < f.x || y1 < f.y || x2 > f.x + f.w || y2 > f.y + f.h;
  Object.assign(f, { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) });
  return grew;
}

/**
 * Lay the drawn inside of a symbol out again from scratch: parts in columns (by layer inside a service or an
 * app), what calls in on the left, what it uses on the right, and a fresh outline around the parts.
 */
export function arrangeInner(p: Project, v: View) {
  const ownerId = v.owner;
  if (!ownerId) return;
  const kids = new Set(p.elements.filter((e) => e.parent === ownerId).map((e) => e.id));
  const side: Side = new Map();
  for (const r of p.relations) {
    if (kids.has(r.to) && !kids.has(r.from) && r.from !== ownerId && elementById(p, r.from) && !side.has(r.from)) side.set(r.from, "in");
    if (kids.has(r.from) && !kids.has(r.to) && r.to !== ownerId && elementById(p, r.to)) side.set(r.to, "out");
  }
  // References the user placed without a line stay, on the right.
  for (const i of v.items) if (i.ref && !side.has(i.id) && elementById(p, i.id)) side.set(i.id, "out");
  v.items = [];
  v.frames = v.frames.filter((f) => f.tone !== "boundary");
  placeOn(p, v, [...kids, ...side.keys()], side);
  addBoundary(p, v);
  reflowLayers(p, v);
}

/** Draw an outline around the inside of an inner view that does not have one yet. */
function addBoundary(p: Project, v: View) {
  const inside = v.items.filter((i) => !i.ref);
  if (!inside.length || !v.owner) return;
  const boxes = inside.map((i) => ({ x1: i.x, y1: i.y, x2: i.x + sizeOf(elementById(p, i.id)?.type ?? "note").w, y2: i.y + sizeOf(elementById(p, i.id)?.type ?? "note").h }));
  const x1 = Math.min(...boxes.map((b) => b.x1)) - 24;
  const flow = isFlowOwner(elementById(p, v.owner)?.type ?? "note");
  const returns = flow ? p.relations.filter((r) => {
    const from = inside.find((i) => i.id === r.from);
    const to = inside.find((i) => i.id === r.to);
    return from && to && from.x > to.x;
  }).length : 0;
  const y1 = Math.min(...boxes.map((b) => b.y1)) - (returns ? 100 + (returns - 1) * 24 : 40);
  const x2 = Math.max(...boxes.map((b) => b.x2)) + 24;
  const y2 = Math.max(...boxes.map((b) => b.y2)) + 24;
  v.frames.push({ id: `BND-${v.owner}`, tone: "boundary", x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) });
}

/**
 * Give every symbol a place: system-level symbols that are on no view go on the system view,
 * and symbols inside another go on its inner view (made if needed) with dashed references to what they connect to.
 * Returns how many symbols were placed.
 */
export function placeMissing(p: Project): number {
  let placed = 0;
  let system = p.views.find((v) => !v.owner);
  if (!system) {
    system = { id: uniqueViewId(p, "overview"), name: "System overview", level: "Level 1 · system", items: [], frames: [] };
    p.views.unshift(system);
  }
  const shown = new Set(p.views.flatMap((v) => v.items.filter((i) => !i.ref).map((i) => i.id)));
  const top = p.elements.filter((e) => !e.parent && !shown.has(e.id)).map((e) => e.id);
  placeOn(p, system, top, new Map());
  placed += top.length;

  const owners = [...new Set(p.elements.filter((e) => e.parent && elementById(p, e.parent)).map((e) => e.parent as string))];
  for (const ownerId of owners) {
    const owner = elementById(p, ownerId);
    if (!owner) continue;
    let v = innerViewOf(p, ownerId);
    if (!v) {
      v = {
        id: uniqueViewId(p, `inner-${ownerId.toLowerCase()}`), name: owner.name, owner: ownerId,
        level: `Level 2 · inside one ${TYPES[owner.type].label.toLowerCase()}`, items: [], frames: [],
      };
      p.views.push(v);
    }
    const kids = new Set(p.elements.filter((e) => e.parent === ownerId).map((e) => e.id));
    const onView = new Set(v.items.map((i) => i.id));
    const newKids = [...kids].filter((id) => !onView.has(id));
    const side: Side = new Map();
    for (const r of p.relations) {
      if (kids.has(r.to) && !kids.has(r.from) && r.from !== ownerId && elementById(p, r.from) && !onView.has(r.from) && !side.has(r.from)) side.set(r.from, "in");
      if (kids.has(r.from) && !kids.has(r.to) && r.to !== ownerId && elementById(p, r.to) && !onView.has(r.to)) side.set(r.to, "out");
    }
    if (!newKids.length && !side.size) continue;
    const hadBoundary = v.frames.some((f) => f.tone === "boundary");
    placeOn(p, v, [...newKids, ...side.keys()], side);
    placed += newKids.length;
    if (hadBoundary) growBoundary(p, v, newKids);
    else addBoundary(p, v);
    reflowLayers(p, v);
  }
  return placed;
}

// ---------------------------------------------------------------- the system diagram's layout

/**
 * Where each kind of symbol goes on the system diagram. The backend runs down the middle. What calls in sits on
 * the left: people, then their apps above the way in, which sits by the middle of the backend with the CDN and
 * file storage below it. What the backend keeps sits on the right: databases, then queues, then caches. Outside
 * systems go above and below the way in.
 */
type Zone = "actors" | "apps" | "extTop" | "entry" | "cdn" | "files" | "extBottom" | "backend" | "data" | "messaging" | "cache" | "ops";
const HUB_COLUMNS: Zone[][] = [["actors"], ["apps"], ["extTop", "entry", "cdn", "files", "extBottom"], ["backend"], ["data", "messaging", "cache", "ops"]];
const ZONE_OF: Partial<Record<ElementType, Zone>> = {
  actor: "actors", team: "actors", organization: "actors", device: "actors",
  frontend: "apps", mobile: "apps", desktop: "apps", cli: "apps", kiosk: "apps", extension: "apps", edge: "apps", report: "apps",
  screen: "apps", uicomponent: "apps", statestore: "apps",
  gateway: "entry", loadbalancer: "entry", waf: "entry", api: "entry", endpoint: "entry", dns: "entry", webhook: "entry", realtime: "entry",
  cdn: "cdn",
  storage: "files", file: "files", document: "files", spreadsheet: "files",
  external: "extTop", enterprise: "extTop", integration: "extTop", identity: "extTop", mlmodel: "extTop", analytics: "extTop",
  database: "data", nosql: "data", warehouse: "data", timeseries: "data", vector: "data", searchindex: "data", graphdb: "data", entity: "data",
  enum: "data", knowledge: "data", audit: "data",
  queue: "messaging", topic: "messaging", event: "messaging", notification: "messaging",
  cache: "cache",
  vm: "ops", container: "ops", cluster: "ops", hosting: "ops", mesh: "ops", network: "ops", region: "ops", environment: "ops", repo: "ops",
  cicd: "ops", registry: "ops", iac: "ops", test: "ops", evaluation: "ops", runbook: "ops",
  config: "ops", secrets: "ops", certificate: "ops", monitoring: "ops", logging: "ops",
  note: "ops", adr: "ops", question: "ops", risk: "ops", quality: "ops", goal: "ops", pricing: "ops",
};
const zoneOf = (t: ElementType): Zone => ZONE_OF[t] ?? "backend";
const hubColumn = (z: Zone) => HUB_COLUMNS.findIndex((c) => c.includes(z));
/** The column a symbol of this type takes on the system diagram, left to right. */
export const systemColumn = (t: ElementType) => hubColumn(zoneOf(t));
const zoneRank = (z: Zone) => HUB_COLUMNS[hubColumn(z)].indexOf(z);
const BACKEND = hubColumn("backend");

type HBox = { id: string; zone: Zone; w: number; h: number; y: number; block: string };
const avg = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;

/** The best fit of numbers that must not go down, to the numbers wanted (pool adjacent violators). */
function nonDecreasing(want: number[]): number[] {
  const pools: { sum: number; n: number }[] = [];
  for (const v of want) {
    pools.push({ sum: v, n: 1 });
    while (pools.length > 1) {
      const [a, b] = pools.slice(-2);
      if (a.sum / a.n <= b.sum / b.n) break;
      pools.pop();
      a.sum += b.sum;
      a.n += b.n;
    }
  }
  return pools.flatMap((q) => Array<number>(q.n).fill(q.sum / q.n));
}

/**
 * The boxes of each column in order: by zone (databases above queues above caches), then each box towards the
 * middle of what it connects to, keeping the order with the fewest crossing lines. A block (a group box's
 * members) stays together.
 */
function orderColumns(boxes: HBox[], near: Map<string, string[]>): HBox[][] {
  const colOf = new Map(boxes.map((b) => [b.id, hubColumn(b.zone)]));
  const cols = HUB_COLUMNS.map((_, c) => boxes.filter((b) => colOf.get(b.id) === c).sort((a, b) => zoneRank(a.zone) - zoneRank(b.zone) || a.y - b.y));
  const zoneById = new Map(boxes.map((b) => [b.id, b.zone]));
  const keptBy = (_id: string, others: string[]) => {
    const dbs = others.filter((id) => zoneById.get(id) === "data");
    const right = others.filter((id) => colOf.get(id) === BACKEND + 1);
    return dbs.length ? dbs : right.length ? right : others;
  };
  const rank = new Map<string, number>();
  const measure = (col: HBox[]) => col.forEach((b, i) => rank.set(b.id, col.length === 1 ? 0.5 : i / (col.length - 1)));
  cols.forEach(measure);
  const links = [...near].flatMap(([a, list]) => list.filter((b) => a < b && colOf.get(a) !== colOf.get(b)).map((b) => ((colOf.get(a) as number) < (colOf.get(b) as number) ? [a, b] : [b, a])));
  const crossings = () => {
    let n = 0;
    for (let i = 0; i < links.length; i++) {
      for (let j = i + 1; j < links.length; j++) {
        const [a1, b1] = links[i];
        const [a2, b2] = links[j];
        if (colOf.get(a1) !== colOf.get(a2) || colOf.get(b1) !== colOf.get(b2)) continue;
        if (((rank.get(a1) as number) - (rank.get(a2) as number)) * ((rank.get(b1) as number) - (rank.get(b2) as number)) < 0) n++;
      }
    }
    return n;
  };
  // The order boxes happen to be in is no candidate: Arrange gives the same picture whatever it starts from.
  let best = { n: Infinity, order: cols.map((c) => c.map((b) => b.id)) };
  for (let sweep = 0; sweep < 12; sweep++) {
    const seq = cols.map((_, i) => (sweep % 2 ? cols.length - 1 - i : i));
    for (const ci of seq) {
      const col = cols[ci];
      const score = new Map(
        col.map((b) => {
          const others = (near.get(b.id) ?? []).filter((id) => colOf.get(id) !== ci);
          // The backend orders by the databases it keeps, so a service lines up with its own; queues and caches
          // many share, and the way in that connects to nearly all of it, say little about where it belongs.
          const by = (ci === BACKEND ? keptBy(b.id, others) : others).map((id) => rank.get(id) as number);
          return [b.id, by.length ? avg(by) : (rank.get(b.id) as number)];
        }),
      );
      const blocks = new Map<string, number[]>();
      for (const b of col) blocks.set(b.block, [...(blocks.get(b.block) ?? []), score.get(b.id) as number]);
      const blockAt = (b: HBox) => avg(blocks.get(b.block) as number[]);
      col.sort(
        (a, b) =>
          zoneRank(a.zone) - zoneRank(b.zone) || blockAt(a) - blockAt(b) ||
          (a.block === b.block ? (score.get(a.id) as number) - (score.get(b.id) as number) : a.block.localeCompare(b.block)),
      );
      measure(col);
    }
    const n = crossings();
    if (n < best.n) best = { n, order: cols.map((c) => c.map((b) => b.id)) };
  }
  const byId = new Map(boxes.map((b) => [b.id, b]));
  return best.order.map((ids) => ids.map((id) => byId.get(id) as HBox));
}

/**
 * The system diagram laid out around its backend (see Zone): the backend down the middle, the way in level with
 * its middle, databases, queues and caches each level with what uses them, people level with their apps.
 * Returns top-left positions, starting at 0, 0.
 */
export function hubLayout(input: HBox[], lines: [string, string][], o = { gapX: 210, gapY: 64, blockTop: 44, blockBottom: 28 }): Map<string, Pos> {
  const boxes = input.map((b) => ({ ...b }));
  const ids = new Set(boxes.map((b) => b.id));
  const near = new Map<string, string[]>();
  for (const [a, b] of lines) {
    if (a === b || !ids.has(a) || !ids.has(b)) continue;
    near.set(a, [...(near.get(a) ?? []), b]);
    near.set(b, [...(near.get(b) ?? []), a]);
  }
  let cols = orderColumns(boxes, near);
  // Outside systems: above when what they connect to sits in the upper half, else below.
  const outside = boxes.filter((b) => b.zone === "extTop");
  if (outside.length) {
    const rank = new Map(cols.flatMap((col) => col.map((b, i): [string, number] => [b.id, col.length === 1 ? 0.5 : i / (col.length - 1)])));
    outside.forEach((b, k) => {
      const r = (near.get(b.id) ?? []).filter((id) => !outside.some((x) => x.id === id)).map((id) => rank.get(id) as number);
      b.zone = (r.length ? avg(r) > 0.5 : k % 2 === 1) ? "extBottom" : "extTop";
    });
    cols = orderColumns(boxes, near);
  }

  const centre = new Map<string, number>();
  const gapAfter = (col: HBox[], i: number) =>
    col[i].h / 2 + o.gapY + col[i + 1].h / 2 +
    (col[i].block !== col[i + 1].block ? (col[i].block !== col[i].id ? o.blockBottom : 0) + (col[i + 1].block !== col[i + 1].id ? o.blockTop : 0) : 0);
  const span = (col: HBox[]) => col.slice(0, -1).reduce((s, _, i) => s + gapAfter(col, i), 0);
  const stack = (col: HBox[], first: number) => {
    let y = first;
    col.forEach((b, i) => {
      centre.set(b.id, y);
      if (i < col.length - 1) y += gapAfter(col, i);
    });
  };
  const top = (b: HBox) => (centre.get(b.id) as number) - b.h / 2;
  const bottom = (b: HBox) => (centre.get(b.id) as number) + b.h / 2;
  // Each box as near as the others in its column allow to the middle of what it connects to (or of those picked).
  // Boxes that only follow (tail) go below the others without pulling them up.
  const level = (col: HBox[], pick: (ids: string[]) => string[] = (ids) => ids, tail: (b: HBox) => boolean = () => false) => {
    const want = col.map((b) => {
      const ys = pick((near.get(b.id) ?? []).filter((id) => centre.has(id) && !col.some((x) => x.id === id))).map((id) => centre.get(id) as number);
      return ys.length ? avg(ys) : (centre.get(b.id) as number);
    });
    col.forEach((b, i) => {
      if (i > 0 && tail(b)) want[i] = Math.max(want[i], want[i - 1] + gapAfter(col, i - 1));
    });
    let at = 0;
    const offsets = col.map((_, i) => {
      const here = at;
      if (i < col.length - 1) at += gapAfter(col, i);
      return here;
    });
    const fit = nonDecreasing(want.map((w, i) => w - offsets[i]));
    col.forEach((b, i) => centre.set(b.id, fit[i] + offsets[i]));
  };
  const [people, apps, left, backend, right] = cols;

  // The backend down the middle; on its right the databases, then queues, then caches. A service and what it keeps
  // move level with each other, a few times over, so the lines between them run straight.
  stack(backend, -span(backend) / 2);
  stack(right, -span(right) / 2);
  const zoneOfBox = new Map(boxes.map((b) => [b.id, b.zone]));
  const kept = (ids: string[]) => {
    const dbs = ids.filter((id) => zoneOfBox.get(id) === "data");
    return dbs.length ? dbs : ids.filter((id) => right.some((x) => x.id === id));
  };
  // Queues and caches many parts share come after the databases, without pulling them away from their services.
  for (let round = 0; round < 6; round++) {
    level(right, undefined, (b) => b.zone !== "data");
    level(backend, kept);
  }
  // Everything else is placed from the backend's middle, at 0.
  if (backend.length) {
    const mid = (top(backend[0]) + bottom(backend[backend.length - 1])) / 2;
    for (const b of [...backend, ...right]) centre.set(b.id, (centre.get(b.id) as number) - mid);
  }
  // Left of the backend: the way in by its middle, the CDN and file storage below, outside systems above and below.
  const zone = (z: Zone) => left.filter((b) => b.zone === z);
  const entry = zone("entry");
  const middle = [...entry, ...zone("cdn"), ...zone("files")];
  stack(middle, entry.length ? -span(entry) / 2 : 0);
  // Outside systems sit right above and below that group, one gap away, not out at the ends of the backend.
  const above = zone("extTop");
  if (above.length) {
    const edge = middle.length ? top(middle[0]) - o.gapY : -o.gapY / 2;
    stack(above, edge - above[above.length - 1].h / 2 - span(above));
  }
  const below = zone("extBottom");
  if (below.length) {
    const edge = middle.length ? bottom(middle[middle.length - 1]) + o.gapY : o.gapY / 2;
    stack(below, edge + below[0].h / 2);
  }
  // The apps above the way in, and the people who use them level with them.
  if (apps.length) {
    const edge = entry.length ? top(entry[0]) - o.gapY : middle.length ? top(middle[0]) - o.gapY : 0;
    stack(apps, edge - apps[apps.length - 1].h / 2 - span(apps));
  }
  const appsMid = apps.length ? (top(apps[0]) + bottom(apps[apps.length - 1])) / 2 : 0;
  stack(people, appsMid - span(people) / 2);
  level(people);

  // Columns left to right, each as wide as its widest box, the backend's left edge at 0.
  const width = (col: HBox[]) => Math.max(0, ...col.map((b) => b.w));
  const x = new Map<number, number>();
  x.set(3, 0);
  x.set(4, width(backend) + o.gapX);
  let edge = -o.gapX;
  for (const c of [2, 1, 0]) {
    if (!cols[c].length) continue;
    x.set(c, edge - width(cols[c]));
    edge = (x.get(c) as number) - o.gapX;
  }
  const out = new Map<string, Pos>();
  cols.forEach((col, c) => {
    const w = width(col);
    for (const b of col) out.set(b.id, { x: (x.get(c) ?? 0) + (w - b.w) / 2, y: top(b) });
  });
  const minX = Math.min(...[...out.values()].map((p) => p.x));
  const minY = Math.min(...[...out.values()].map((p) => p.y));
  for (const [id, p] of out) out.set(id, { x: Math.round(p.x - minX), y: Math.round(p.y - minY) });
  return out;
}

/** The lines between the symbols of a diagram; a line to a group box counts as a line to each of its members. */
function linesAmong(p: Project, ids: Set<string>, groups: { id: string; members?: string[] }[]): [string, string][] {
  const ends = (id: string) => (ids.has(id) ? [id] : (groups.find((g) => g.id === id)?.members ?? []).filter((m) => ids.has(m)));
  return p.relations.flatMap((r) => ends(r.from).flatMap((a) => ends(r.to).filter((b) => b !== a).map((b): [string, string] => [a, b])));
}

/** Boxes for the hub layout, from symbols on a diagram. */
const hubBoxes = (p: Project, items: { id: string; y: number }[], blockOf: Map<string, string>): HBox[] =>
  items.map((i) => {
    const t = elementById(p, i.id)?.type ?? "note";
    return { id: i.id, zone: zoneOf(t), ...sizeOf(t), y: i.y, block: blockOf.get(i.id) ?? i.id };
  });

/** A new system diagram: every symbol placed around the backend. */
function layoutSystem(p: Project, v: View, ids: string[]) {
  const pos = hubLayout(hubBoxes(p, ids.map((id, k) => ({ id, y: k })), new Map()), linesAmong(p, new Set(ids), []));
  for (const id of ids) v.items.push({ id, ...(pos.get(id) as Pos) });
}

/**
 * Lay a diagram of whole symbols (the system view) out again around its backend (see hubLayout). Group boxes keep
 * their members together and wrap them again. The diagram stays where it was on the page.
 */
export function arrangeSystem(p: Project, v: View) {
  const items = v.items.filter((i) => !i.ref && elementById(p, i.id));
  if (!items.length) return;
  const ids = new Set(items.map((i) => i.id));
  const groups = v.frames.filter((f) => f.tone === "group" && f.members?.some((m) => ids.has(m)));
  const blockOf = new Map<string, string>();
  for (const g of groups) for (const m of g.members ?? []) if (ids.has(m) && !blockOf.has(m)) blockOf.set(m, g.id);
  const pos = hubLayout(hubBoxes(p, items, blockOf), linesAmong(p, ids, groups));
  const left = Math.min(...items.map((i) => i.x));
  const high = Math.min(...items.map((i) => i.y));
  for (const it of items) {
    const at = pos.get(it.id) as Pos;
    it.x = at.x + left;
    it.y = at.y + high;
  }
  const size = (id: string) => sizeOf(elementById(p, id)?.type ?? "note");
  for (const g of groups) {
    const inside = items.filter((i) => g.members?.includes(i.id)).map((i) => ({ x1: i.x, y1: i.y, x2: i.x + size(i.id).w, y2: i.y + size(i.id).h }));
    const x1 = Math.min(...inside.map((b) => b.x1)) - 24;
    const y1 = Math.min(...inside.map((b) => b.y1)) - 40;
    Object.assign(g, { x: x1, y: y1, w: Math.max(...inside.map((b) => b.x2)) + 24 - x1, h: Math.max(...inside.map((b) => b.y2)) + 24 - y1 });
  }
}
