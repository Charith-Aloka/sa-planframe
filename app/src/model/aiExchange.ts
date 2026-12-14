import { parse } from "yaml";
import { projectFiles, normalizeFiles, type PlanFiles } from "./files";
import type { Project } from "./types";

export const AI_LIMITS = { fileBytes: 4_000_000, totalBytes: 32_000_000, files: 1500, archiveBytes: 32_000_000 };
export const textBytes = (s: string) => new TextEncoder().encode(s).length;
/** Reject ambiguity rather than importing a partial archive as a complete replacement. */
export function safePath(path: string): string {
  const clean = path.replaceAll("\\", "/").replace(/^(\.\/)+/, "").normalize("NFC");
  if (!clean || clean.startsWith("/") || /[:\x00-\x1f]/.test(clean) || clean.split("/").some((p) => !p || p === "." || p === "..")) throw new Error(`Invalid file path: ${path}`);
  return clean;
}
export function validateBundle(files: PlanFiles): PlanFiles {
  const paths = new Set<string>(); let bytes = 0;
  for (const [path, text] of Object.entries(files)) {
    const key = safePath(path).toLowerCase();
    if (paths.has(key)) throw new Error(`Duplicate file path: ${path}`);
    paths.add(key);
    const size = textBytes(text); bytes += size;
    if (size >= AI_LIMITS.fileBytes) throw new Error(`${path} is too large. Each plan file must be smaller than 4 MB. Nothing was imported.`);
  }
  if (paths.size > AI_LIMITS.files || bytes > AI_LIMITS.totalBytes) throw new Error("The answer exceeds 1500 files or 32 MB of text. Split it into smaller batches. Nothing was imported.");
  const roots = [...paths].filter((p) => p === "planner.json" || p.endsWith("/planner.json"));
  if (roots.length > 1) throw new Error("More than one project was found. Choose one project's files.");
  return normalizeFiles(files);
}

/** Answer batches may repeat the unchanged request marker, but never replace another file silently. */
export function combineAnswerFiles(existing: PlanFiles, incoming: PlanFiles): PlanFiles {
  const files = { ...validateBundle(existing) };
  for (const [path, text] of Object.entries(validateBundle(incoming))) {
    if (path in files) {
      if (path === "ai-request.json") {
        try {
          const before = JSON.parse(files[path]).request, after = JSON.parse(text).request;
          if (typeof before === "string" && before.length && before === after) continue;
        } catch { /* invalid or mismatched markers cannot combine requests */ }
        throw new Error("The answer batches have different or invalid request identifiers. Review each request separately.");
      }
      throw new Error(`${path} is already in this answer. Keep one version before combining.`);
    }
    files[path] = text;
  }
  return validateBundle(files);
}

/** Stable identity survives file renaming. Hashes are for conflict detection, not security verification. */
export function documentKey(path: string, text: string): string {
  if (/\.md$/i.test(path)) {
    const head = /^---\s*\n([\s\S]*?)\n---/.exec(text.replaceAll("\r\n", "\n"));
    if (head) { try { const id = parse(head[1])?.id; if (typeof id === "string") return `id:${id.toUpperCase()}`; } catch { /* parser reports invalid files */ } }
  }
  if (/\.canvas$/i.test(path)) { try { const id = JSON.parse(text).planner?.id; if (id) return `view:${id}`; } catch { /* parser reports invalid files */ } }
  return `file:${path.toLowerCase()}`;
}
function fingerprint(text: string): string {
  let a = 2166136261, b = 3339675911;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 2246822519); }
  return `${a >>> 0}:${b >>> 0}:${text.length}`;
}
const planDocuments = (files: PlanFiles) => Object.entries(files).filter(([path]) => !/^(README|AGENTS|CLAUDE)\.md$/i.test(path) && !path.startsWith(".guide/"));
export type AiBaseline = { at: number; documents: Record<string, { path: string; hash: string }>; included?: string[]; partial?: boolean; requestId?: string };
export function captureBaseline(project: Project, included?: PlanFiles): AiBaseline {
  const documents = Object.fromEntries(planDocuments(projectFiles(project, "exchange")).map(([path, text]) => [documentKey(path, text), { path, hash: fingerprint(text) }]));
  const keys = included ? planDocuments(included).map(([path, text]) => documentKey(path, text)) : undefined;
  return { at: Date.now(), documents, ...(keys ? { included: keys, partial: Object.keys(documents).some((k) => !keys.includes(k)), requestId: crypto.randomUUID() } : {}) };
}
export type AiConflict = { key: string; path: string; reason: string; current: string; answer: string };
export function prepareAnswer(project: Project, incoming: PlanFiles, baseline: AiBaseline | null, take: string[] = [], excluded: string[] = []): { files: PlanFiles; conflicts: AiConflict[]; preserved: string[] } {
  const validated = validateBundle(incoming);
  if (baseline?.requestId) {
    let returned: unknown;
    try { returned = JSON.parse(validated["ai-request.json"] ?? "{}").request; } catch { throw new Error("ai-request.json is invalid. Return the original request marker unchanged."); }
    if (returned !== baseline.requestId) baseline = null;
  }
  const current = new Map(planDocuments(projectFiles(project, "exchange")).map(([path, text]) => [documentKey(path, text), { path, text }]));
  const files: PlanFiles = {}, conflicts: AiConflict[] = [], preserved: string[] = [], seen = new Set<string>();
  for (const [path, text] of Object.entries(validated)) {
    if (excluded.includes(path)) continue;
    const key = documentKey(path, text);
    if (seen.has(key)) throw new Error(`Two files identify the same target (${key}). Keep one version before importing.`);
    seen.add(key);
    const localDoc = current.get(key), local = localDoc?.text, original = baseline?.documents[key];
    // planner.json's export date is not a design change.
    const hash = (value: string) => fingerprint(path === "planner.json" ? value.replace(/"exported":\s*"[^"]*"/g, '"exported": "exchange"') : value);
    const localChanged = original ? local === undefined || hash(local) !== original.hash || localDoc?.path !== original.path : local !== undefined;
    const answerChanged = !original || hash(text) !== original.hash || path !== original.path;
    if (localChanged && !answerChanged) { preserved.push(path); continue; }
    const outside = baseline?.included && !baseline.included.includes(key) && current.has(key);
    if (((localChanged && answerChanged) || (outside && answerChanged)) && local !== text) {
      conflicts.push({ key, path, reason: outside ? "This existing file was outside the exported scope" : original ? "Both the local plan and the answer changed since export" : "No export baseline is available for this existing file", current: local ?? "(deleted locally)", answer: text });
      if (!take.includes(key)) continue;
    }
    files[path] = text;
  }
  return { files, conflicts, preserved };
}
