import { TYPES } from "./catalog";
import { phaseLabel } from "./phases";
import { scenariosWith } from "./scenarios";
import type { Feature, Project } from "./types";

/** The list and board share one search, including the scenario/phase a feature belongs to. */
export function featureMatches(p: Project, f: Feature, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || [f.id, f.name, f.story, f.status, f.priority, f.phase ? phaseLabel(p, f.phase) : "",
    ...scenariosWith(p, f.id).flatMap(({ s }) => [s.id, s.name]),
  ].join(" ").toLowerCase().includes(q);
}

export function featureStepOwners(p: Project, f: Feature): string[] {
  return [...new Set([...Object.keys(f.steps), ...f.touches.filter((id) => {
    const el = p.elements.find((e) => e.id === id);
    return el && (TYPES[el.type].inner?.length || p.views.some((v) => v.owner === id));
  })])];
}
