// How far the plan is built. Each part says whether it is only planned, being built or done, and where it is in the
// code; what was added while building without being planned first is flagged until the architect keeps it. A
// developer marks these in the app; a coding agent working in the project's folder writes the same header keys.

import { STATUSES, TYPES } from "./catalog";
import { NEW_FLOWCHART_TYPES } from "./flowchart";
import { elementById } from "./paths";
import { NOT_SCHEDULED, phaseIndex } from "./phases";
import type { BuildStatus, ElementType, Feature, FeatureStatus, PlanElement, Project } from "./types";

export const BUILD_STATES: { id: BuildStatus; label: string; says: string }[] = [
  { id: "planned", label: "Planned", says: "In the plan, not built yet" },
  { id: "building", label: "Building", says: "Being built now" },
  { id: "done", label: "Done", says: "Built and working" },
];

export const buildLabel = (b: BuildStatus) => BUILD_STATES.find((s) => s.id === b)?.label ?? b;

/** A part's build status; a part that says nothing is only planned. */
export const buildOf = (el: Pick<PlanElement, "build">): BuildStatus => el.build ?? "planned";

/** A build status as people and agents write it ("built", "WIP", "in progress"), or undefined when it is none. */
export function readBuild(raw: string): BuildStatus | undefined {
  const k = raw.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  if (!k) return undefined;
  if (["planned", "plan", "todo", "to do", "not started", "not built", "new", "open"].includes(k)) return "planned";
  if (["building", "in progress", "inprogress", "wip", "doing", "started", "partly built", "partial", "in review"].includes(k)) return "building";
  if (["done", "built", "complete", "completed", "finished", "implemented", "shipped", "live", "yes"].includes(k)) return "done";
  return undefined;
}

/** Yes/no as YAML or people write it. */
export const readYes = (v: unknown) => v === true || /^(true|yes|y|1)$/i.test(String(v ?? "").trim());

/** People, outside systems, notes, plans and business process steps are not built; everything else is. */
const NOT_BUILT = new Set<ElementType>([
  ...NEW_FLOWCHART_TYPES,
  "actor", "team", "organization", "external", "enterprise", "note", "adr", "question", "risk", "quality",
  "process", "startend", "task", "decision", "timer", "document", "capability", "goal", "pricing", "runbook",
]);
export const isBuildable = (type: ElementType) => !NOT_BUILT.has(type);

export type BuildCount = Record<BuildStatus, number> & { total: number };

export function buildCount(els: PlanElement[]): BuildCount {
  const out: BuildCount = { planned: 0, building: 0, done: 0, total: 0 };
  for (const e of els) {
    if (!isBuildable(e.type)) continue;
    out[buildOf(e)]++;
    out.total++;
  }
  return out;
}

/** Done out of all, as a whole percent. */
export const percentDone = (c: BuildCount) => (c.total ? Math.round((c.done / c.total) * 100) : 0);

/** Every part below a part, at any depth. */
export function partsInside(p: Project, id: string): PlanElement[] {
  const out: PlanElement[] = [];
  const walk = (owner: string) => {
    for (const e of p.elements) {
      if (e.parent !== owner) continue;
      out.push(e);
      walk(e.id);
    }
  };
  walk(id);
  return out;
}

/** Whether the project says anything about building yet: a part with a status, a feature started, or code linked. */
export const tracksBuild = (p: Project) =>
  p.elements.some((e) => e.build || e.code || e.unplanned) || p.features.some((f) => f.unplanned || f.status === "In progress" || f.status === "Done") || !!p.info?.code;

/** What was added while building and waits for the architect to keep it. */
export function unplannedItems(p: Project): { elements: PlanElement[]; features: Feature[] } {
  return { elements: p.elements.filter((e) => e.unplanned), features: p.features.filter((f) => f.unplanned) };
}
export const unplannedCount = (p: Project) => p.elements.filter((e) => e.unplanned).length + p.features.filter((f) => f.unplanned).length;

/** The parts a feature goes through and the parts its steps follow, the ones that get built. */
export function featureParts(p: Project, f: Feature): PlanElement[] {
  const ids = new Set(f.touches);
  for (const [owner, steps] of Object.entries(f.steps)) {
    if (steps.length) ids.add(owner);
    for (const s of steps) { if (s.from) ids.add(s.from); if (s.to) ids.add(s.to); }
  }
  return [...ids].flatMap((id) => {
    const el = elementById(p, id);
    return el && isBuildable(el.type) ? [el] : [];
  });
}

const STATUS_ORDER: Record<FeatureStatus, number> = { "In progress": 0, Planned: 1, Backlog: 2, Done: 3 };

/** Features still to finish: the ones in progress first, then planned, then the backlog, each by priority. */
export function nextUp(p: Project): Feature[] {
  // With phases, the earlier phase's features come first, and those in no phase last.
  const phase = (f: Feature) => {
    const k = phaseIndex(p, f.phase);
    return k < 0 ? NOT_SCHEDULED : k;
  };
  return p.features
    .filter((f) => f.status !== "Done")
    .sort((a, b) => phase(a) - phase(b) || STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.priority.localeCompare(b.priority) || a.id.localeCompare(b.id));
}

/** Features by status, for the progress page. */
export function featureCount(p: Project): Record<FeatureStatus, number> {
  const out = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<FeatureStatus, number>;
  for (const f of p.features) out[f.status]++;
  return out;
}

/** A part's kind, as the progress page groups the system: the apps, the backend, the data, and the rest. */
export function buildGroup(type: ElementType): string {
  const tone = TYPES[type].tone;
  if (tone === "front") return "Apps";
  if (tone === "svc" || tone === "gate") return "Backend";
  if (tone === "data") return "Data";
  if (tone === "queue") return "Messaging";
  return "Other";
}
