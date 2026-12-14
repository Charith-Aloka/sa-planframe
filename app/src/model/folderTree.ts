// The project's folder as the Explorer's Files view shows it: every Markdown file in it, nested in its folders, with
// what each one is in the plan (a part, a feature, a diagram, the security plan) or, for any other note, nothing.

import { featurePath, filePath, scenarioPath, viewFile } from "./paths";
import { scenariosOf } from "./scenarios";
import { hasSecurity } from "./security";
import type { Project } from "./types";

/** What a file of the folder is in the plan. */
export type FileTarget =
  | { kind: "element" | "feature" | "scenario" | "view"; id: string }
  | { kind: "project" | "security" | "threats" };

/** The files the plan is saved as, by path, with what each one is. */
export function planFileTargets(p: Project): Map<string, FileTarget> {
  const out = new Map<string, FileTarget>([
    ["README.md", { kind: "project" }],
    ["planner.json", { kind: "project" }],
  ]);
  for (const el of p.elements) out.set(filePath(p, el), { kind: "element", id: el.id });
  for (const f of p.features) out.set(featurePath(f), { kind: "feature", id: f.id });
  for (const sc of scenariosOf(p)) out.set(scenarioPath(sc), { kind: "scenario", id: sc.id });
  for (const v of p.views) out.set(viewFile(p, v), { kind: "view", id: v.id });
  if (hasSecurity(p.security)) out.set("security.md", { kind: "security" });
  if (p.threatModel) out.set("threat-model.json", { kind: "threats" });
  return out;
}

/** What a Markdown file is by the ID in its header, when the plan has that ID: a file saved under another name. */
export function targetByHeader(p: Project, text: string): FileTarget | null {
  const head = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const id = head ? /^id:\s*["']?([^"'\s#]+)/m.exec(head[1])?.[1] : undefined;
  if (!id) return null;
  if (p.elements.some((e) => e.id === id)) return { kind: "element", id };
  if (p.features.some((f) => f.id === id)) return { kind: "feature", id };
  if (scenariosOf(p).some((s) => s.id === id)) return { kind: "scenario", id };
  return null;
}

/**
 * The team's own notes in the folder: Markdown files that are not files of the plan (a PRD, meeting notes, decisions),
 * by path, for an AI to read. Files the planner could not read are plan files gone wrong, not notes.
 */
export function teamNotes(p: Project, disk: Record<string, string>, unread: Iterable<string>): string[] {
  const plan = planFileTargets(p);
  const bad = new Set(unread);
  return Object.keys(disk)
    .filter(
      (path) =>
        /\.md$/i.test(path) &&
        !plan.has(path) &&
        !bad.has(path) &&
        !/^(agents|claude|readme)\.md$/i.test(path) &&
        !path.split("/").some((part) => part.startsWith(".")) &&
        !targetByHeader(p, disk[path]),
    )
    .sort((a, b) => a.localeCompare(b));
}

/** The files the Files view lists: Markdown files and diagrams, and the plan's own files at the top. */
export const listedFile = (path: string) => /\.(md|canvas)$/i.test(path) || path === "planner.json" || path === "threat-model.json";

export type FolderNode = { name: string; path: string; dirs: FolderNode[]; files: string[]; count: number };

/** Paths as folders and files: folders first, each in name order, with how many files are below each folder. */
export function folderTree(paths: string[], directories: string[] = []): FolderNode {
  const root: FolderNode = { name: "", path: "", dirs: [], files: [], count: 0 };
  for (const path of directories) {
    let at = root;
    for (const part of path.split("/").filter(Boolean)) {
      let next = at.dirs.find((d) => d.name === part);
      if (!next) { next = { name: part, path: at.path ? `${at.path}/${part}` : part, dirs: [], files: [], count: 0 }; at.dirs.push(next); }
      at = next;
    }
  }
  for (const path of [...new Set(paths)]) {
    const parts = path.split("/");
    const name = parts.pop() as string;
    let at = root;
    at.count++;
    for (const part of parts) {
      let next = at.dirs.find((d) => d.name === part);
      if (!next) {
        next = { name: part, path: at.path ? `${at.path}/${part}` : part, dirs: [], files: [], count: 0 };
        at.dirs.push(next);
      }
      next.count++;
      at = next;
    }
    at.files.push(name);
  }
  const order = (n: FolderNode) => {
    n.dirs.sort((a, b) => a.name.localeCompare(b.name));
    n.files.sort((a, b) => a.localeCompare(b));
    n.dirs.forEach(order);
  };
  order(root);
  return root;
}
