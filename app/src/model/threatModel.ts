// The plan as a threat model, the way Microsoft's Threat Modeling Tool and OWASP Threat Dragon draw one: people and
// outside systems are external interactors, what runs is a process, what keeps data is a data store, the lines
// between them are data flows, and trust boundaries (the trust zones, and any drawn on it) are what the flows cross.
//
// It starts drawn from the plan. Once anything on it changes (a part moved, a boundary drawn, a shape added) the
// drawing is kept in the project (threat-model.json) and new parts of the plan are placed into it as they come.
// Facts about each element (does it check who calls it, is it encrypted) are worked out from the plan until they
// are set by hand; they decide which threats it faces (threatRules.ts).

import { noteBullets } from "./api";
import { AT_REST, AUTHENTICATION, TRANSPORT, documented } from "./controls";
import { systemColumn } from "./layout";
import { elementById } from "./paths";
import { nameOf } from "./queries";
import { encryptionOf, fieldOf, guardOf, plain, securityOf, sensitiveStores, STRUCTURAL, topOf, zoneOf } from "./security";
import { ZONE_RANK, ZONES } from "./securityLists";
import type {
  DfdKind, ElementType, PlanElement, Project, Relation, Severity, Threat, ThreatModelDoc, TmBoundary, TmFact, TmFlow, TmShape, Zone,
} from "./types";

export type { DfdKind };

export const DFD_KINDS: { id: DfdKind; label: string; says: string }[] = [
  { id: "interactor", label: "External interactor", says: "People and outside systems: what the system does not run itself" },
  { id: "process", label: "Process", says: "What runs code: apps, the way in, services, workers" },
  { id: "store", label: "Data store", says: "Where data is kept: databases, caches, queues, files, the vault" },
];
export const KIND_LABEL = Object.fromEntries(DFD_KINDS.map((k) => [k.id, k.label])) as Record<DfdKind, string>;

const INTERACTORS = new Set<ElementType>(["actor", "team", "organization", "external", "enterprise", "integration", "device", "mlmodel", "analytics"]);
const STORES = new Set<ElementType>([
  "database", "nosql", "cache", "searchindex", "storage", "warehouse", "timeseries", "vector", "graphdb", "spreadsheet", "file", "entity",
  "queue", "topic", "secrets", "audit", "knowledge", "logging", "config", "registry", "document",
]);
const PROCESSES = new Set<ElementType>([
  "frontend", "mobile", "desktop", "cli", "kiosk", "extension", "gateway", "service", "server", "function", "worker", "job", "workflow", "api",
  "cdn", "loadbalancer", "waf", "dns", "webhook", "notification", "realtime", "identity", "mcp", "agent", "pipeline", "stream", "report",
  "monitoring", "edge", "firmware",
]);

/**
 * How a part of this type is drawn in a threat model, or null when it is not drawn: places that only run other parts
 * (servers, clusters, hosting), the tools that build and test, process steps, code and notes.
 */
export function dfdKind(type: ElementType): DfdKind | null {
  if (INTERACTORS.has(type)) return "interactor";
  if (STORES.has(type)) return "store";
  if (PROCESSES.has(type)) return "process";
  return null;
}

export const emptyThreatModel = (): ThreatModelDoc => ({ at: {}, boundaries: [], shapes: [], flows: [], hidden: [], kinds: {}, facts: {}, outOfScope: {} });

/** Something drawn: a part of the plan, or a shape drawn on the threat model only. */
export type TmNode = {
  id: string;
  name: string;
  kind: DfdKind;
  /** The part of the plan it is; none for a shape drawn on the diagram only. */
  el?: PlanElement;
  shape?: TmShape;
  /** Its trust zone: the part's own, or for a shape the zone boundary it is drawn in. */
  zone: Zone | null;
  x: number;
  y: number;
  w: number;
  h: number;
};

/** A data flow: the plan's lines between two drawn parts (or the parts inside them), one way; or one drawn here. */
export type TmFlowRef = {
  id: string;
  from: string;
  to: string;
  label: string;
  /** The plan's lines it stands for, the one threats go on first. Empty for a flow drawn on the diagram only. */
  rels: Relation[];
  drawn?: TmFlow;
};

export type Crossing = {
  /** It goes from one trust boundary to another. */
  crosses: boolean;
  /** The boundaries it leaves and enters, innermost first. */
  leaves: TmBoundary[];
  enters: TmBoundary[];
  /** It goes into a more trusted zone (from the public zone to the internal one). */
  inward: boolean;
  /** It starts in the public zone: anyone on the internet could be at that end. */
  fromPublic: boolean;
};

export type FactValue = { value: boolean; set: boolean; why: string };
export type ThreatCount = { total: number; open: number; worst: Severity | null };

export type ThreatModel = {
  /** The drawing, with everything it holds placed: what was drawn, and the parts of the plan placed into it. */
  doc: ThreatModelDoc;
  /** Whether anything was drawn by hand yet; until then it all comes from the plan. */
  drawn: boolean;
  nodes: TmNode[];
  flows: TmFlowRef[];
  boundaries: TmBoundary[];
  /** Parts and lines of the plan left off the diagram, to bring back. */
  hiddenNodes: PlanElement[];
  hiddenFlows: TmFlowRef[];
  node: (id: string) => TmNode | undefined;
  flow: (id: string) => TmFlowRef | undefined;
  /** The trust boundaries something is drawn in, innermost first. */
  inside: (id: string) => TmBoundary[];
  crossing: (flow: TmFlowRef) => Crossing;
  fact: (id: string, fact: TmFact) => FactValue;
  outOfScope: (id: string) => string | null;
  /** The threats on a node or on a flow (on any of its lines), and how many are open. */
  threats: (id: string) => Threat[];
  count: (id: string) => ThreatCount;
  /** The name of a node or flow, for lists. */
  nameOf: (id: string) => string;
};

// ---------------------------------------------------------------- sizes and the automatic layout

export const DFD_SIZE: Record<DfdKind, { w: number; h: number }> = {
  interactor: { w: 160, h: 64 },
  process: { w: 124, h: 124 },
  store: { w: 170, h: 60 },
};
const CELL = { w: 210, h: 150 };
const ROWS = 5;
export const BOUNDARY_PAD = { side: 28, top: 52, bottom: 24 };
const GAP = 130;
const KIND_ORDER: Record<DfdKind, number> = { interactor: 0, process: 1, store: 2 };
const zoneLabel = (z: Zone) => ZONES.find((x) => x.id === z)?.label ?? z;
export const zoneBoundaryId = (z: Zone) => `zone-${z}`;

type Placed = { id: string; kind: DfdKind; zone: Zone; type: ElementType; name: string };

/**
 * One trust boundary per zone, left to right from the least trusted (public) to the most (private), each holding its
 * parts in columns of up to five: people and apps first, then what they call, then where data is kept.
 */
export function autoLayout(parts: Placed[]): { at: Record<string, { x: number; y: number }>; boundaries: TmBoundary[] } {
  const at: Record<string, { x: number; y: number }> = {};
  const boundaries: TmBoundary[] = [];
  let x = 0;
  for (const zone of ZONES.map((z) => z.id)) {
    const mine = parts
      .filter((e) => e.zone === zone)
      .sort((a, b) => systemColumn(a.type) - systemColumn(b.type) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
    if (!mine.length) continue;
    const cols = Math.ceil(mine.length / ROWS);
    const rows = Math.min(ROWS, mine.length);
    mine.forEach((e, i) => {
      const size = DFD_SIZE[e.kind];
      at[e.id] = {
        x: x + BOUNDARY_PAD.side + Math.floor(i / ROWS) * CELL.w + (CELL.w - size.w) / 2,
        y: BOUNDARY_PAD.top + (i % ROWS) * CELL.h + (CELL.h - size.h) / 2,
      };
    });
    const w = BOUNDARY_PAD.side * 2 + cols * CELL.w;
    boundaries.push({ id: zoneBoundaryId(zone), name: zoneLabel(zone), zone, x, y: 0, w, h: BOUNDARY_PAD.top + rows * CELL.h + BOUNDARY_PAD.bottom });
    x += w + GAP;
  }
  return { at, boundaries };
}

type Box = { x: number; y: number; w: number; h: number };
const overlaps = (a: Box, b: Box, margin = 12) => a.x < b.x + b.w + margin && b.x < a.x + a.w + margin && a.y < b.y + b.h + margin && b.y < a.y + a.h + margin;
const centerIn = (n: Box, b: Box) => {
  const cx = n.x + n.w / 2;
  const cy = n.y + n.h / 2;
  return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
};

/**
 * A free place for a new part inside its zone's boundary: the first free cell, column by column; with none free the
 * boundary grows a row. Without a boundary for its zone, one is made to the right of everything.
 */
function placeNew(boxes: Box[], boundaries: TmBoundary[], zone: Zone, kind: DfdKind): { x: number; y: number } {
  const size = DFD_SIZE[kind];
  let b = boundaries.find((x) => x.zone === zone);
  if (!b) {
    const right = Math.max(0, ...boundaries.map((x) => x.x + x.w + GAP), ...boxes.map((x) => x.x + x.w + GAP));
    b = { id: zoneBoundaryId(zone), name: zoneLabel(zone), zone, x: right, y: 0, w: BOUNDARY_PAD.side * 2 + CELL.w, h: BOUNDARY_PAD.top + CELL.h + BOUNDARY_PAD.bottom };
    boundaries.push(b);
  }
  const cols = Math.max(1, Math.floor((b.w - BOUNDARY_PAD.side * 2) / CELL.w));
  for (let row = 0; row < 40; row++) {
    for (let col = 0; col < cols; col++) {
      const spot = { x: b.x + BOUNDARY_PAD.side + col * CELL.w + (CELL.w - size.w) / 2, y: b.y + BOUNDARY_PAD.top + row * CELL.h + (CELL.h - size.h) / 2, ...size };
      if (spot.y + spot.h > b.y + b.h - BOUNDARY_PAD.bottom) {
        // Out of room: the boundary grows to take one more row.
        b.h = spot.y + spot.h + BOUNDARY_PAD.bottom + (CELL.h - size.h) / 2 - b.y;
      }
      if (!boxes.some((x) => overlaps(x, spot))) return { x: spot.x, y: spot.y };
    }
  }
  return { x: b.x + BOUNDARY_PAD.side, y: b.y + b.h };
}

// ---------------------------------------------------------------- the model


export function threatModelOf(p: Project): ThreatModel {
  const saved = p.threatModel;
  const doc: ThreatModelDoc = structuredClone(saved ?? emptyThreatModel());
  for (const k of Object.keys(emptyThreatModel()) as (keyof ThreatModelDoc)[]) if (doc[k] === undefined) (doc as Record<string, unknown>)[k] = structuredClone(emptyThreatModel()[k]);
  const hidden = new Set(doc.hidden);

  // The parts of the plan that are drawn, and those left off.
  const parts: Placed[] = [];
  const hiddenNodes: PlanElement[] = [];
  for (const el of p.elements) {
    if (el.parent) continue;
    const kind = doc.kinds[el.id] ?? dfdKind(el.type);
    const zone = kind ? zoneOf(p, el.id) : null;
    if (!kind || !zone) continue;
    if (hidden.has(el.id)) hiddenNodes.push(el);
    else parts.push({ id: el.id, kind, zone, type: el.type, name: el.name });
  }

  // Where they are: as drawn, and new parts placed into their zone's boundary; or all of it laid out from the plan.
  const auto = autoLayout(parts);
  if (!saved) {
    doc.at = auto.at;
    doc.boundaries = auto.boundaries;
  } else {
    const boxes: Box[] = [
      ...parts.filter((x) => doc.at[x.id]).map((x) => ({ ...doc.at[x.id], ...DFD_SIZE[x.kind] })),
      ...doc.shapes.map((s) => ({ x: s.x, y: s.y, ...DFD_SIZE[s.kind] })),
    ];
    for (const x of parts) {
      if (doc.at[x.id]) continue;
      doc.at[x.id] = placeNew(boxes, doc.boundaries, x.zone, x.kind);
      boxes.push({ ...doc.at[x.id], ...DFD_SIZE[x.kind] });
    }
  }

  // The zone a shape drawn here is in: the zone boundary it sits in, the innermost one.
  const zoneAt = (box: Box): Zone | null =>
    doc.boundaries.filter((b) => b.zone && centerIn(box, b)).sort((a, b) => a.w * a.h - b.w * b.h)[0]?.zone ?? null;
  const nodes: TmNode[] = [
    ...parts.map((x) => {
      const el = elementById(p, x.id) as PlanElement;
      return { id: x.id, name: el.name, kind: x.kind, el, zone: x.zone, ...doc.at[x.id], ...DFD_SIZE[x.kind] };
    }),
    ...doc.shapes.map((s) => {
      const box = { x: s.x, y: s.y, ...DFD_SIZE[s.kind] };
      return { id: s.id, name: s.name, kind: s.kind, shape: s, zone: zoneAt(box), ...box };
    }),
  ];
  const byId = new Map(nodes.map((n) => [n.id, n]));

  // The data flows: the plan's lines between drawn parts (a line from a part inside a service is the service's),
  // one for each pair each way; then those drawn here.
  const drawnIds = new Set(parts.map((x) => x.id));
  const planIds = new Set([...drawnIds, ...hiddenNodes.map((e) => e.id)]);
  const pairs = new Map<string, TmFlowRef>();
  for (const r of p.relations) {
    if (STRUCTURAL.has(r.kind)) continue;
    const from = topOf(p, r.from)?.id;
    const to = topOf(p, r.to)?.id;
    if (!from || !to || from === to || !planIds.has(from) || !planIds.has(to)) continue;
    const key = `${from}>${to}`;
    const f = pairs.get(key) ?? { id: r.id, from, to, label: "", rels: [] };
    f.rels.push(r);
    pairs.set(key, f);
  }
  const flows: TmFlowRef[] = [];
  const hiddenFlows: TmFlowRef[] = [];
  for (const f of pairs.values()) {
    // A flow is known by a line drawn between the two parts themselves, when there is one: its threats go there.
    const direct = f.rels.findIndex((r) => r.from === f.from && r.to === f.to);
    if (direct > 0) f.rels.unshift(...f.rels.splice(direct, 1));
    f.id = f.rels[0].id;
    f.label = [...new Set(f.rels.map((r) => r.kind))].slice(0, 2).join(", ");
    // A flow left off by hand is listed to bring back; one whose end is left off just goes with it.
    if (f.rels.some((r) => hidden.has(r.id))) hiddenFlows.push(f);
    else if (drawnIds.has(f.from) && drawnIds.has(f.to)) flows.push(f);
    else hiddenFlows.push(f);
  }
  for (const d of doc.flows) {
    if (byId.has(d.from) && byId.has(d.to)) flows.push({ id: d.id, from: d.from, to: d.to, label: d.label, rels: [], drawn: d });
  }
  const flowById = new Map(flows.map((f) => [f.id, f]));

  const inside = (id: string) => {
    const n = byId.get(id);
    return n ? doc.boundaries.filter((b) => centerIn(n, b)).sort((a, b) => a.w * a.h - b.w * b.h) : [];
  };
  const crossing = (f: TmFlowRef): Crossing => {
    const a = inside(f.from);
    const b = inside(f.to);
    const aIds = new Set(a.map((x) => x.id));
    const bIds = new Set(b.map((x) => x.id));
    const za = byId.get(f.from)?.zone ?? null;
    const zb = byId.get(f.to)?.zone ?? null;
    const differ = a.length !== b.length || a.some((x) => !bIds.has(x.id));
    return {
      crosses: differ || (!!za && !!zb && za !== zb),
      leaves: a.filter((x) => !bIds.has(x.id)),
      enters: b.filter((x) => !aIds.has(x.id)),
      inward: !!za && !!zb && ZONE_RANK[zb] > ZONE_RANK[za],
      fromPublic: za === "public",
    };
  };

  // Facts: as set by hand, else as the plan says.
  const sensitive = new Set(sensitiveStores(p).filter((s) => s.counts.personal + s.counts.secret + s.counts.payment > 0).map((s) => s.db.id));
  const flowControl = (f: TmFlowRef, control: "encrypted" | "authenticates") =>
    f.drawn ? documented(f.drawn.protects, control === "encrypted" ? TRANSPORT : AUTHENTICATION)
      : f.rels.length > 0 && f.rels.every((r) => guardOf(p, r)[control]);
  const ruleSays = (el: PlanElement, re: RegExp) => documented([el, ...p.elements.filter((x) => x.parent === el.id)].flatMap((x) => noteBullets(x.body, "Rules")).join("; "), re);
  const into = (id: string) => flows.filter((f) => f.to === id);
  const outOf = (id: string) => flows.filter((f) => f.from === id);
  const derive = (id: string, fact: TmFact): { value: boolean; why: string } => {
    const n = byId.get(id);
    const f = flowById.get(id);
    if (f) {
      if (fact === "encrypted" || fact === "authenticates") return flowControl(f, fact)
        ? { value: true, why: "documented for every underlying connection; implementation not verified" }
        : { value: false, why: "absent, unknown or mixed across the underlying connections" };
      if (fact === "sensitive") {
        const end = [f.from, f.to].find((x) => sensitive.has(x));
        return end ? { value: true, why: `${nameOf(p, end)} holds personal, secret or payment data` } : { value: false, why: "neither end holds marked data" };
      }
      return { value: false, why: "" };
    }
    const el = n?.el;
    if (!n || !el) return { value: false, why: "drawn here: say whether it is so" };
    if (fact === "sensitive") return sensitive.has(el.id) ? { value: true, why: "columns are marked personal, secret or payment" } : { value: false, why: "no column is marked sensitive" };
    if (fact === "encryptedAtRest") {
      const enc = encryptionOf(el);
      return documented(enc, AT_REST, true) ? { value: true, why: `its encryption field says ${short(plain(enc))}` } : { value: false, why: "encryption at rest is absent or not established by the description" };
    }
    if (fact === "authenticates") {
      const check = fieldOf(el, "auth check", "auth");
      if (check) return { value: documented(check, AUTHENTICATION), why: `its auth field says ${short(plain(check))}` };
      const eps = p.elements.filter((x) => x.parent === el.id && x.type === "endpoint");
      if (eps.length) return { value: eps.every((x) => documented(fieldOf(x, "auth"), AUTHENTICATION)), why: "authentication must be documented for every endpoint" };
      if (into(el.id).length && into(el.id).every((x) => flowControl(x, "authenticates"))) return { value: true, why: "every flow into it says how the caller is checked" };
      return { value: false, why: "nothing says how it checks who calls it" };
    }
    if (fact === "authenticated") {
      const how = fieldOf(el, "enters via", "auth");
      if (how) return { value: documented(how, AUTHENTICATION), why: `it says ${short(plain(how))}` };
      if (outOf(el.id).length && outOf(el.id).every((x) => flowControl(x, "authenticates"))) return { value: true, why: "all its flows say how it proves who it is" };
      return { value: false, why: "nothing says how it proves who it is" };
    }
    if (fact === "validatesInput") return ruleSays(el, /valid|sanitis|saniti|schema|allow-?list/i) ? { value: true, why: "its rules say it checks input" } : { value: false, why: "no rule says it checks its input" };
    if (fact === "logs") {
      const audit = flows.some((x) => x.from === el.id && byId.get(x.to)?.el?.type === "audit");
      if (audit || ruleSays(el, /\baudit|who did what/i)) return { value: true, why: audit ? "it writes to an audit trail" : "its rules say it keeps an audit log" };
      return { value: false, why: "nothing says it keeps an audit log" };
    }
    if (fact === "leastPrivilege") return ruleSays(el, /least[- ]privilege/i) ? { value: true, why: "its rules say so" } : { value: false, why: "nothing says so" };
    return { value: false, why: "" };
  };
  const fact = (id: string, name: TmFact): FactValue => {
    const set = doc.facts[id]?.[name];
    if (set !== undefined) return { value: set, set: true, why: "set here" };
    return { ...derive(id, name), set: false };
  };

  const all = securityOf(p).threats;
  // A flow's threats are on its lines of the plan; one drawn here only has them on itself.
  const onIds = (id: string) => {
    const f = flowById.get(id) ?? hiddenFlows.find((x) => x.id === id);
    return new Set(f?.rels.length ? f.rels.map((r) => r.id) : [id]);
  };
  const threats = (id: string) => {
    const on = onIds(id);
    return all.filter((t) => on.has(t.on));
  };
  const RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  const count = (id: string): ThreatCount => {
    const mine = threats(id);
    const open = mine.filter((t) => t.status === "open");
    return { total: mine.length, open: open.length, worst: open.length ? [...open].sort((a, b) => RANK[a.severity] - RANK[b.severity])[0].severity : null };
  };
  const flowName = (f: TmFlowRef) => `${byId.get(f.from)?.name ?? nameOf(p, f.from)} → ${byId.get(f.to)?.name ?? nameOf(p, f.to)}`;
  const label = (id: string) => {
    const n = byId.get(id);
    if (n) return n.name;
    const f = flowById.get(id) ?? hiddenFlows.find((x) => x.id === id);
    return f ? flowName(f) : (doc.boundaries.find((b) => b.id === id)?.name ?? nameOf(p, id));
  };

  return {
    doc, drawn: !!saved, nodes, flows, boundaries: doc.boundaries, hiddenNodes, hiddenFlows,
    node: (id) => byId.get(id),
    flow: (id) => flowById.get(id),
    inside, crossing, fact,
    outOfScope: (id) => (Object.hasOwn(doc.outOfScope, id) ? doc.outOfScope[id] : null),
    threats, count, nameOf: label,
  };
}

const short = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 59)}…` : t;
};

/** The facts a node or flow has, in the order the panel lists them. */
export function factsFor(m: ThreatModel, id: string): TmFact[] {
  if (m.flow(id)) return ["encrypted", "authenticates", "sensitive"];
  const n = m.node(id);
  if (!n) return [];
  if (n.kind === "interactor") return ["authenticated"];
  if (n.kind === "store") return ["encryptedAtRest", "sensitive", "logs"];
  return ["authenticates", "validatesInput", "logs", "leastPrivilege"];
}

/** What each fact says, by what it is about. */
export function factLabel(fact: TmFact, flow: boolean): string {
  switch (fact) {
    case "authenticates": return flow ? "The receiver checks who sent it" : "Checks who calls it";
    case "validatesInput": return "Checks every input";
    case "logs": return "Keeps a log of who did what";
    case "leastPrivilege": return "Runs with only the rights it needs";
    case "encryptedAtRest": return "Encrypted at rest";
    case "sensitive": return flow ? "Carries personal, secret or payment data" : "Holds personal, secret or payment data";
    case "encrypted": return "Encrypted on the way (TLS)";
    case "authenticated": return "Proves who it is (signs in, a key, a signature)";
  }
}

/** A free ID with this prefix, among those of the drawing. */
export function nextTmId(doc: ThreatModelDoc, prefix: string): string {
  const taken = new Set([...doc.boundaries.map((b) => b.id), ...doc.shapes.map((s) => s.id), ...doc.flows.map((f) => f.id)]);
  for (let n = 1; ; n++) {
    const id = `${prefix}-${String(n).padStart(2, "0")}`;
    if (!taken.has(id)) return id;
  }
}

/** The IDs drawn on the threat model only (shapes and their flows), which threats may be about. */
export const threatModelIds = (p: Project) => new Set([...(p.threatModel?.shapes.map((s) => s.id) ?? []), ...(p.threatModel?.flows.map((f) => f.id) ?? [])]);
