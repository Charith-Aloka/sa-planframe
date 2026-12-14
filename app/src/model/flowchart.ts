import type { ElementType, Relation } from "./types";

/** Process steps share connection semantics; they do not represent deployed components. */
export const FLOWCHART_STEPS: ElementType[] = [
  "startend", "task", "decision", "inputoutput", "subprocess", "document", "multidocument",
  "preparation", "manualinput", "manualoperation", "connector", "offpage", "display", "timer",
];
export const FLOWCHART_CONTENTS: ElementType[] = [...FLOWCHART_STEPS, "database", "note"];
export const NEW_FLOWCHART_TYPES: ElementType[] = [
  "flowchart", "inputoutput", "subprocess", "multidocument", "preparation", "manualinput",
  "manualoperation", "connector", "offpage", "display",
];
const steps = new Set(FLOWCHART_STEPS);
const owners = new Set<ElementType>(["flowchart", "subprocess", "process", "capability", "workflow", "integration"]);
export const isFlowStep = (type: ElementType) => steps.has(type);
export const isFlowOwner = (type: ElementType) => owners.has(type);

/**
 * Rank steps by the directed flow. A depth-first back edge is a return/loop, so it does not push an earlier step
 * past the end. The remaining graph is acyclic: longest-path ranks put merges after every incoming branch.
 * IDs preserve drawing order as a deterministic tie break, including disconnected steps and pure cycles.
 */
export function flowRanks(ids: string[], relations: Relation[]): Map<string, number> {
  const included = new Set(ids);
  const next = new Map(ids.map((id) => [id, [] as string[]]));
  for (const r of relations) {
    if (["about", "contains", "depends on"].includes(r.kind) || !included.has(r.from) || !included.has(r.to) || r.from === r.to) continue;
    const list = next.get(r.from)!;
    if (!list.includes(r.to)) list.push(r.to);
  }
  const incoming = new Map(ids.map((id) => [id, 0]));
  for (const list of next.values()) for (const to of list) incoming.set(to, incoming.get(to)! + 1);
  const roots = [...ids.filter((id) => !incoming.get(id)), ...ids.filter((id) => incoming.get(id))];
  const active = new Set<string>();
  const visited = new Set<string>();
  const forward = new Map(ids.map((id) => [id, [] as string[]]));
  const order: string[] = [];
  const walk = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    active.add(id);
    for (const to of next.get(id)!) {
      if (active.has(to)) continue;
      forward.get(id)!.push(to);
      walk(to);
    }
    active.delete(id);
    order.push(id);
  };
  roots.forEach(walk);
  const ranks = new Map(ids.map((id) => [id, 0]));
  for (const id of order.reverse()) {
    for (const to of forward.get(id)!) ranks.set(to, Math.max(ranks.get(to)!, ranks.get(id)! + 1));
  }
  return ranks;
}
