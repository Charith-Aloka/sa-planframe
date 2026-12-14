import { removeElements } from "./edits";
import { projectFiles, readPlanFiles, type PlanFiles } from "./files";
import { planFileTargets, targetByHeader } from "./folderTree";
import { planImport } from "./importPlan";
import { emptySecurity } from "./security";
import type { Project } from "./types";
import { TOP_FOLDERS } from "./catalog";
import { parse } from "yaml";

export type MarkdownDraft = { text: string; base: string };
export const isMarkdown = (path: string) => /\.md$/i.test(path);
export const generatedMarkdown = (path: string) => /^(readme|agents|claude)\.md$/i.test(path);

/** Distinguish a new free-form note from a damaged planner record in a reserved records folder. */
export function newMarkdownNote(path: string, text: string): string {
  const reserved = TOP_FOLDERS.includes(path.split("/")[0]) || path.startsWith("scenarios/") || path === "security.md";
  if (reserved && !/^\uFEFF?---[ \t]*\r?\n/.test(text)) return `---\nplanner-note: true\n---\n${text}`;
  return text;
}

/** All Markdown in the active folder, with the current plan used before its next save. */
export function markdownFiles(project: Project, disk: PlanFiles, dirty = false, unread: string[] = []): PlanFiles {
  const plan = projectFiles(project, "");
  const files = Object.fromEntries(Object.entries(dirty ? { ...disk, ...plan } : { ...plan, ...disk }).filter(([path]) => isMarkdown(path)));
  for (const path of unread) if (isMarkdown(path) && disk[path] !== undefined) files[path] = disk[path];
  return files;
}

/** Portable names, relative to the connected project only. Never enter tool or private folders. */
export function markdownPath(input: string, kind: "file" | "folder"): string {
  const path = input.trim();
  const parts = path.split("/");
  if (!path || path.length > 220 || parts.some((p) => !p || p === "." || p === ".." || p.startsWith(".") || /[<>:"\\|?*\u0000-\u001f]/.test(p) || /[. ]$/.test(p) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p) || ["node_modules", "__MACOSX"].includes(p))) {
    throw new Error("Use a relative path with normal folder and file names, such as notes/meeting.md.");
  }
  if (kind === "file" && !isMarkdown(path)) throw new Error("The file name must end in .md.");
  return path;
}

export const markdownTarget = (project: Project, path: string, text: string) => planFileTargets(project).get(path) ?? targetByHeader(project, text);

/** Resolve ordinary relative Markdown links and Obsidian-style [[file names]] within this workspace. */
export function markdownLink(project: Project, files: PlanFiles, from: string, target: string): string | null {
  let raw: string;
  try { raw = decodeURIComponent(target.split("|")[0].split("#")[0].trim()); } catch { return null; }
  if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) return null;
  const exact = (candidate: string) => Object.keys(files).find((p) => p.toLowerCase() === candidate.toLowerCase() || p.toLowerCase() === `${candidate.toLowerCase()}.md`);
  const parts = raw.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of raw.replace(/^\//, "").split("/")) {
    if (part === "..") { if (!parts.length) return null; parts.pop(); }
    else if (part && part !== ".") parts.push(part);
  }
  const hit = exact(parts.join("/")) ?? exact(raw);
  if (hit) return hit;
  const key = raw.toLowerCase();
  const record = [...project.elements, ...project.features, ...(project.scenarios ?? [])].find((r) => r.id.toLowerCase() === key || r.name.toLowerCase() === key);
  if (record) for (const [path, entry] of planFileTargets(project)) if ("id" in entry && entry.id === record.id && path in files) return path;
  const named = Object.keys(files).filter((p) => p.split("/").at(-1)!.replace(/\.md$/i, "").toLowerCase() === key.replace(/\.md$/i, ""));
  return named.length === 1 ? named[0] : null;
}

/** Validate against the complete plan before anything is written. Notes stay ordinary files. */
export function previewMarkdownSave(project: Project, path: string, text: string): Project | null {
  if (new TextEncoder().encode(text).length >= 4_000_000) throw new Error("Keep Markdown files below 4 MB so they can be reopened.");
  const files = projectFiles(project, "");
  const target = markdownTarget(project, path, text);
  const old = planFileTargets(project).get(path);
  if (old?.kind === "security") {
    let front: unknown;
    try { const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text); front = match ? parse(match[1]) : null; } catch { front = null; }
    if (!front || typeof front !== "object" || !("type" in front) || String(front.type).toLowerCase() !== "security") throw new Error("Keep the security record type in this file's header.");
  }
  if (old && "id" in old) {
    const next = targetByHeader(project, text);
    if (!next || !("id" in next) || next.id !== old.id || next.kind !== old.kind) throw new Error("Keep this file's existing id and record type. Create a new file to add a different record.");
  }
  const read = readPlanFiles({ ...files, [path]: text }, null);
  const errors = read.problems.filter((p) => p.level === "error" || /not found|was skipped|not read|became/i.test(p.text));
  if (errors.length) throw new Error(errors.slice(0, 5).map((p) => `${p.file}: ${p.text}`).join("\n") + "\nFor a plain note, use a folder such as notes or docs.");
  const blank: Project = { name: project.name, elements: [], relations: [], features: [], views: [] };
  const result = planImport(blank, read, { mode: "replace", deleteMissing: true });
  if (result.review.blocked) throw new Error("This file could not be applied to the plan.");
  return target || read.elements.length !== project.elements.length || read.features.length !== project.features.length || (read.scenarios?.length ?? 0) !== (project.scenarios?.length ?? 0) || (path.toLowerCase() === "security.md") ? result.project : null;
}

/** Use the planner's deletion rules so a file cannot leave orphaned parts or dangling connections. */
export function previewMarkdownDelete(project: Project, path: string, text: string): { project: Project | null; details: string[] } {
  const target = markdownTarget(project, path, text);
  if (!target || target.kind === "project") return { project: null, details: [path] };
  const next = structuredClone(project);
  if (target.kind === "element") removeElements(next, [target.id]);
  else if (target.kind === "feature") {
    next.features = next.features.filter((f) => f.id !== target.id);
    for (const scenario of next.scenarios ?? []) scenario.features = scenario.features.filter((id) => id !== target.id);
  } else if (target.kind === "scenario") next.scenarios = next.scenarios?.filter((s) => s.id !== target.id);
  else if (target.kind === "security") next.security = emptySecurity();
  const details = [path];
  const count = (n: number, word: string) => { if (n > 0) details.push(`${n} ${word}${n === 1 ? "" : "s"} removed from the plan`); };
  count(project.elements.length - next.elements.length, "part");
  count(project.relations.length - next.relations.length, "connection");
  count(project.views.length - next.views.length, "inner diagram");
  if (target.kind === "element") details.push("References in features, flows, groups and security are updated too.");
  return { project: next, details };
}
