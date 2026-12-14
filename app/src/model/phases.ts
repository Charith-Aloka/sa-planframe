// Phases: the steps a product is built and shipped in (an MVP, then more), in order. A feature is in one phase; the
// parts it goes through are needed from the first phase whose features use them, worked out here, so the architecture
// follows the features: the people they are for, the symbols they touch and their steps inside services, with what
// those parts depend on (the database a service writes, the queue it publishes to, the tables an adapter maps).

import { elementById, nextId } from "./paths";
import { featuresOf, scenariosOf } from "./scenarios";
import type { ElementType, Feature, Phase, Project, Scenario } from "./types";

export const phasesOf = (p: Project): Phase[] => p.phases ?? [];

/** A phase's place in the order (0 for the first), or -1. */
export const phaseIndex = (p: Project, id?: string | null): number => (id ? phasesOf(p).findIndex((x) => x.id === id) : -1);

/** "Phase 1 · MVP", or "Phase 1" when it has no name of its own. */
export function phaseLabel(p: Project, phase: Phase | string): string {
  const ph = typeof phase === "string" ? phasesOf(p).find((x) => x.id === phase) : phase;
  if (!ph) return typeof phase === "string" ? phase : "";
  const n = `Phase ${phaseIndex(p, ph.id) + 1}`;
  return ph.name.trim() && ph.name.trim().toLowerCase() !== n.toLowerCase() ? `${n} · ${ph.name.trim()}` : n;
}

/** The next free phase id: PH-1, PH-2 … */
export const nextPhaseId = (p: Project) => nextId("PH", phasesOf(p).map((x) => x.id), 1);

/** A phase as people and AIs write it: its id (PH-2), its number (2, "Phase 2"), or its name. Null when none fits. */
export function resolvePhase(phases: Phase[], ref: string): string | null {
  const t = ref.trim().replace(/^\[\[(.*)\]\]$/, "$1").trim();
  if (!t) return null;
  const byId = phases.find((x) => x.id.toLowerCase() === t.toLowerCase());
  if (byId) return byId.id;
  const num = /^(?:phase\s*|ph-?|p)?(\d+)$/i.exec(t);
  if (num) return phases[Number(num[1]) - 1]?.id ?? null;
  const byName = phases.find((x) => x.name.trim().toLowerCase() === t.toLowerCase() || `phase ${phases.indexOf(x) + 1} · ${x.name}`.toLowerCase() === t.toLowerCase());
  return byName?.id ?? null;
}

/** Stands for "only features in no phase need it": after every phase. */
export const NOT_SCHEDULED = 1_000_000;

/** What a needed part pulls in by its lines: where it keeps data, what it publishes to, outside systems, sign-in, keys. */
const DEPENDS = new Set<ElementType>([
  "database", "nosql", "cache", "searchindex", "storage", "warehouse", "timeseries", "vector", "graphdb", "spreadsheet", "file", "entity",
  "knowledge", "queue", "topic", "notification", "realtime", "external", "enterprise", "integration", "identity", "secrets", "certificate",
  "audit", "config", "mlmodel", "mcp", "library",
]);

/**
 * For each part, the first phase (its index) whose features need it, or NOT_SCHEDULED when only features in no phase
 * do. Parts no feature reaches are not in the map: `phaseOfPart` gives a part inside something its owner's phase.
 */
export function partPhases(p: Project): Map<string, number> {
  const need = new Map<string, number>();
  const owner = (id: string) => elementById(p, id)?.parent;
  const topType = (id: string) => {
    let el = elementById(p, id);
    while (el?.parent) el = elementById(p, el.parent);
    return el?.type;
  };
  const out = new Map<string, string[]>();
  for (const r of p.relations) out.set(r.from, [...(out.get(r.from) ?? []), r.to]);
  // Earlier phases first, so the first mark a part gets is its earliest phase.
  const order = [...p.features].map((f) => ({ f, k: phaseIndex(p, f.phase) })).map(({ f, k }) => ({ f, k: k < 0 ? NOT_SCHEDULED : k })).sort((a, b) => a.k - b.k);
  for (const { f, k } of order) {
    const queue: string[] = [];
    const mark = (id: string | undefined) => {
      if (!id || need.has(id) || !elementById(p, id)) return;
      need.set(id, k);
      queue.push(id);
    };
    f.actors.forEach(mark);
    f.touches.forEach(mark);
    for (const [ownerId, list] of Object.entries(f.steps)) {
      mark(ownerId);
      for (const s of list) {
        mark(s.from);
        mark(s.to);
      }
    }
    while (queue.length) {
      const id = queue.shift() as string;
      // A part inside something needs its owner.
      mark(owner(id));
      // And what it depends on: the next parts inside the same owner (endpoint, use case, adapter, table), and stores,
      // queues and outside systems. Not other services or apps: a feature of their own brings them.
      for (const to of out.get(id) ?? []) {
        const sameOwner = !!owner(id) && owner(to) === owner(id);
        const t = topType(to);
        if (sameOwner || (t && DEPENDS.has(t)) || DEPENDS.has(elementById(p, to)?.type ?? "note")) mark(to);
      }
    }
  }
  return need;
}

/** A part's phase: its own, else its owner's (a table no feature names is needed with its database). */
export function phaseOfPart(p: Project, need: Map<string, number>, id: string): number | undefined {
  for (let el = elementById(p, id); el; el = el.parent ? elementById(p, el.parent) : undefined) {
    const k = need.get(el.id);
    if (k !== undefined) return k;
  }
  return undefined;
}

export type PhaseSummary = {
  phase: Phase;
  index: number;
  features: Feature[];
  done: number;
  /** System-level parts first needed in this phase. */
  parts: string[];
  /** Business scenarios whose every feature is in this phase or before, and at least one in this phase. */
  complete: Scenario[];
};

/** Each phase with its features, how many are done, the parts it brings, and the scenarios it completes. */
export function phaseSummary(p: Project): PhaseSummary[] {
  const need = partPhases(p);
  const tops = p.elements.filter((e) => !e.parent);
  return phasesOf(p).map((phase, index) => {
    const features = p.features.filter((f) => f.phase === phase.id);
    const complete = scenariosOf(p).filter((sc) => {
      const ks = featuresOf(p, sc).map((f) => phaseIndex(p, f.phase));
      return ks.length > 0 && ks.every((k) => k >= 0 && k <= index) && ks.includes(index);
    });
    return { phase, index, features, done: features.filter((f) => f.status === "Done").length, parts: tops.filter((e) => need.get(e.id) === index).map((e) => e.id), complete };
  });
}

export type PhaseProblem = { text: string; focus: string };

/** What does not add up: features in no phase, empty phases, a feature before what it needs, a release with half a journey. */
export function phaseProblems(p: Project): PhaseProblem[] {
  const phases = phasesOf(p);
  if (!phases.length) return [];
  const out: PhaseProblem[] = [];
  const loose = p.features.filter((f) => phaseIndex(p, f.phase) < 0);
  if (loose.length) {
    out.push({ focus: loose[0].id, text: `${loose.length} feature${loose.length === 1 ? " is" : "s are"} not in a phase (${loose.slice(0, 4).map((f) => f.id).join(", ")}${loose.length > 4 ? " …" : ""}): put each in the phase it ships in.` });
  }
  const summary = phaseSummary(p);
  for (const s of summary) {
    if (!s.features.length) out.push({ focus: s.phase.id, text: `${phaseLabel(p, s.phase)} has no features yet: put the features it ships in it, or remove it.` });
  }
  // In a business scenario, a feature cannot ship before one it follows.
  for (const sc of scenariosOf(p)) {
    const fs = featuresOf(p, sc);
    fs.forEach((f, j) => {
      const kj = phaseIndex(p, f.phase);
      if (kj < 0) return;
      const before = fs.slice(0, j).find((x) => phaseIndex(p, x.phase) > kj);
      if (before) {
        out.push({ focus: f.id, text: `In ${sc.id} ${sc.name}, ${f.id} ${f.name} is in ${phaseLabel(p, f.phase as string)} but comes after ${before.id} ${before.name}, which is only in ${phaseLabel(p, before.phase as string)}: move one so the scenario's order holds.` });
      }
    });
  }
  // A release should give people at least one whole journey.
  if (scenariosOf(p).length) {
    for (const s of summary) {
      if (!s.phase.release || !s.features.length) continue;
      const anyDone = summary.slice(0, s.index + 1).some((x) => x.complete.length);
      if (!anyDone) out.push({ focus: s.phase.id, text: `${phaseLabel(p, s.phase)} is a release, but no business scenario is complete by its end, so people would get half a journey: bring the rest of one scenario's features into it, or make it not a release.` });
    }
  }
  return out;
}
