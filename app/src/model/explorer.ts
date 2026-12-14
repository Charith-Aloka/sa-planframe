import { TYPES } from "./catalog";
import { elementById, filePath } from "./paths";
import { scenarioById } from "./scenarios";
import type { Project } from "./types";

/** All ancestors, in both tree modes, including deeply nested parts. */
export function foldersForSelection(p: Project, id: string): string[] {
  const el = elementById(p, id);
  const keys: string[] = [];
  const seen = new Set([id]);
  if (el) {
    let at = el;
    while (at.parent && !seen.has(at.parent)) {
      seen.add(at.parent);
      keys.push(`inner:${at.parent}`);
      const owner = elementById(p, at.parent);
      if (!owner) break;
      at = owner;
    }
    keys.push(TYPES[at.type].folder);
    const parts = filePath(p, el).split("/");
    for (let n = 1; n < parts.length; n++) keys.push(`files:${parts.slice(0, n).join("/")}`);
  } else if (scenarioById(p, id)) keys.push("scenarios", "files:scenarios");
  else if (p.features.some((f) => f.id === id)) keys.push("features", "files:features");
  return keys;
}

/** Search keeps matching parts and their ancestry visible, independently of folded folders. */
export function matchingParts(p: Project, query: string): Set<string> | null {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const ids = new Set(p.elements.filter((e) => {
    const text = [e.id, e.name, e.sub, e.slug, TYPES[e.type].label].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  }).map((e) => e.id));
  for (const id of ids) {
    const parent = elementById(p, id)?.parent;
    if (parent) ids.add(parent);
  }
  return ids;
}
