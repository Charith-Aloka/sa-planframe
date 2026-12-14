// Layers inside a service or an app: API, Application, Domain, Infrastructure (or UI, Logic, Data access).
// A part's layer comes from its type, so existing plans get layers without any change to their files.

import { sizeOf } from "./edits";
import { elementById } from "./paths";
import type { ElementType, Project, View } from "./types";
import { NEW_FLOWCHART_TYPES } from "./flowchart";

export type Layer = {
  id: string; label: string; hint: string; types: ElementType[];
  /** What the layer view's add buttons create in this layer. */
  adds: ElementType[];
};

const BACKEND: Layer[] = [
  { id: "api", label: "API", hint: "How callers reach it", types: ["endpoint", "api", "webhook", "screen", "middleware", "realtime"], adds: ["endpoint"] },
  {
    id: "application", label: "Application", hint: "What it does: use cases and flows",
    types: ["usecase", "task", "decision", "startend", "timer", "process", "workflow", "module", "component", "plugin", "function", "job", "worker", "aitool", "script", ...NEW_FLOWCHART_TYPES],
    adds: ["usecase"],
  },
  {
    id: "domain", label: "Domain", hint: "Business data, rules and events",
    types: ["entity", "enum", "statemachine", "event", "rule", "policy", "class", "interface", "document", "prompt"],
    adds: ["entity", "event", "rule"],
  },
  {
    id: "infrastructure", label: "Infrastructure", hint: "Code that talks to databases, queues and outside systems",
    types: [
      "adapter", "file", "storage", "cache", "database", "nosql", "graphdb", "spreadsheet", "queue", "topic", "notification", "mlmodel", "knowledge",
      "mcp", "library", "config", "secrets", "certificate", "audit",
    ],
    adds: ["adapter"],
  },
];

const CLIENT: Layer[] = [
  { id: "ui", label: "UI", hint: "Screens and components people see", types: ["screen", "uicomponent"], adds: ["screen", "uicomponent"] },
  { id: "logic", label: "Logic", hint: "State, rules and flows in the app", types: ["module", "usecase", "statestore", "statemachine", "enum", "component", "class", "interface", "rule", ...NEW_FLOWCHART_TYPES], adds: ["module", "usecase"] },
  { id: "data", label: "Data access", hint: "Calls to APIs, local storage and files", types: ["adapter", "file", "entity", "storage", "cache"], adds: ["adapter"] },
];

const BACKEND_OWNERS = new Set<ElementType>(["service", "server", "function", "worker", "job", "gateway", "api", "cli", "agent", "plugin"]);
const CLIENT_OWNERS = new Set<ElementType>(["frontend", "mobile", "desktop", "kiosk", "extension"]);

/** The layers inside a symbol of this type, or null when its inside has no layers (a database, a cluster, a process). */
export function layersOf(ownerType: ElementType): Layer[] | null {
  if (BACKEND_OWNERS.has(ownerType)) return BACKEND;
  if (CLIENT_OWNERS.has(ownerType)) return CLIENT;
  return null;
}

const DATA_OWNERS = new Set<ElementType>(["database", "nosql", "warehouse"]);

/**
 * What the Architecture tab shows inside a symbol: its layers (services and apps), its ER diagram (databases),
 * or the freely drawn diagram (everything else).
 */
export function insideKind(ownerType: ElementType): "layers" | "erd" | "canvas" {
  if (layersOf(ownerType)) return "layers";
  if (DATA_OWNERS.has(ownerType)) return "erd";
  return "canvas";
}

/** Position of a part's layer, left to right. Types a scheme does not name go with the logic in the middle. */
export function layerIndex(layers: Layer[], type: ElementType): number {
  const i = layers.findIndex((l) => l.types.includes(type));
  return i >= 0 ? i : 1;
}

export type Band = { id: string; label: string; hint: string; x: number; y: number; w: number; h: number; count: number };

/** A part's box on the drawn diagram. */
export type PartBox = { type: ElementType; x: number; y: number; w: number; h: number };
type Rect = { x: number; y: number; w: number; h: number };

/** Space a band keeps around its parts; the layer's name sits in the bottom margin. */
const BAND = { side: 16, top: 14, bottom: 28 };

/**
 * One band per layer that has parts, wrapped around them with the same margin on every side, so it grows
 * and shrinks as parts move. It stays below the outline's title and, while the parts are inside, within it.
 * The first band also wraps `apiBoxes`, the boxes that split a backend's API by the app each part is for.
 */
export function bandsFor(ownerType: ElementType, parts: PartBox[], outline?: Rect, apiBoxes: Rect[] = []): Band[] {
  const layers = layersOf(ownerType);
  if (!layers || !parts.length) return [];
  return layers.flatMap((l, index) => {
    const mine = parts.filter((b) => layerIndex(layers, b.type) === index);
    if (!mine.length) return [];
    const boxes = index === 0 ? apiBoxes : [];
    const minY = Math.min(...mine.map((b) => b.y), ...boxes.map((b) => b.y));
    const maxY = Math.max(...mine.map((b) => b.y + b.h), ...boxes.map((b) => b.y + b.h));
    const x1 = Math.min(...mine.map((b) => b.x)) - BAND.side;
    const x2 = Math.max(...mine.map((b) => b.x + b.w)) + BAND.side;
    let y1 = minY - BAND.top;
    let y2 = maxY + BAND.bottom;
    if (outline) {
      y1 = Math.max(y1, Math.min(minY - 6, outline.y + 30));
      y2 = Math.min(y2, Math.max(maxY + 18, outline.y + outline.h - 6));
    }
    return [{ id: `band-${l.id}`, label: l.label, hint: l.hint, x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1), count: mine.length }];
  });
}

/** The space between two neighbouring layer bands, always the same: wide, so the lines between layers have room. */
export const BAND_GAP = 140;

/**
 * Where each layer's parts go so every band starts BAND_GAP after the one before it; a layer moves as a whole,
 * keeping how its parts sit within it. Layers in `keep` stay where they are (the ones being dragged, and those
 * before them). Returns the new x of each part that moves.
 */
export function reflowColumns(ownerType: ElementType, parts: { id: string; type: ElementType; x: number; w: number }[], keep = new Set<number>()): Map<string, number> {
  const moves = new Map<string, number>();
  const layers = layersOf(ownerType);
  if (!layers) return moves;
  let prevRight: number | undefined;
  layers.forEach((_, k) => {
    const mine = parts.filter((b) => layerIndex(layers, b.type) === k);
    if (!mine.length) return;
    const x1 = Math.min(...mine.map((b) => b.x)) - BAND.side;
    let x2 = Math.max(...mine.map((b) => b.x + b.w)) + BAND.side;
    if (prevRight !== undefined && !keep.has(k)) {
      const delta = Math.round(prevRight + BAND_GAP - x1);
      if (delta) {
        for (const b of mine) moves.set(b.id, Math.round(b.x + delta));
        x2 += delta;
      }
    }
    prevRight = x2;
  });
  return moves;
}

/** The bands of an inner view, from where its parts are drawn. */
export function bandsOf(p: Project, v: View, apiBoxes: Rect[] = []): Band[] {
  const owner = v.owner ? elementById(p, v.owner) : undefined;
  if (!owner) return [];
  const parts = v.items.flatMap((i) => {
    const el = i.ref ? undefined : elementById(p, i.id);
    const z = el ? sizeOf(el.type) : undefined;
    return el && z && el.parent === owner.id ? [{ type: el.type, x: i.x, y: i.y, w: z.w, h: z.h }] : [];
  });
  return bandsFor(owner.type, parts, v.frames.find((f) => f.tone === "boundary"), apiBoxes);
}
