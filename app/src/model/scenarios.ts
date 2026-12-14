// Business scenarios: what the business needs to happen from start to end, each made of features in order.
// How far a scenario has got, and who takes part, come from its features, so they are never written twice.

import type { Feature, FeatureStatus, Project, Scenario } from "./types";

export const scenariosOf = (p: Project): Scenario[] => p.scenarios ?? [];

export const scenarioById = (p: Project, id: string | null | undefined): Scenario | undefined =>
  id ? scenariosOf(p).find((s) => s.id === id) : undefined;

/** The scenarios a feature is part of, with its place in each (1 for the first). */
export const scenariosWith = (p: Project, featureId: string): { s: Scenario; at: number }[] =>
  scenariosOf(p).flatMap((s) => {
    const i = s.features.indexOf(featureId);
    return i < 0 ? [] : [{ s, at: i + 1 }];
  });

/** Features that are in no scenario. */
export function looseFeatures(p: Project): Feature[] {
  const used = new Set(scenariosOf(p).flatMap((s) => s.features));
  return p.features.filter((f) => !used.has(f.id));
}

/** A scenario's features, in its order, leaving out any that no longer exist. */
export function featuresOf(p: Project, s: Scenario): Feature[] {
  return s.features.flatMap((id) => p.features.find((f) => f.id === id) ?? []);
}

/**
 * How far a scenario has got, from its features: done when all of them are, in progress once any has started,
 * planned when they are planned, else backlog.
 */
export function scenarioProgress(p: Project, s: Scenario): { done: number; total: number; status: FeatureStatus } {
  const list = featuresOf(p, s);
  const done = list.filter((f) => f.status === "Done").length;
  const started = list.some((f) => f.status === "In progress") || (done > 0 && done < list.length);
  const status: FeatureStatus =
    list.length && done === list.length ? "Done" : started ? "In progress" : list.some((f) => f.status === "Planned") ? "Planned" : "Backlog";
  return { done, total: list.length, status };
}

/** Who takes part: the actors of its features, in the order they first come. */
export function scenarioActors(p: Project, s: Scenario): string[] {
  return [...new Set(featuresOf(p, s).flatMap((f) => f.actors))];
}

/** Every system-level part its features go through. */
export function scenarioTouches(p: Project, s: Scenario): string[] {
  return [...new Set(featuresOf(p, s).flatMap((f) => f.touches))];
}

/** A feature or a scenario: the two things the Features section lists and opens. */
export const isFeatureOrScenario = (p: Project, id: string | null | undefined) =>
  !!id && (p.features.some((f) => f.id === id) || scenariosOf(p).some((s) => s.id === id));
