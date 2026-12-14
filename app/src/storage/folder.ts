// Project folders on disk, through the browser's File System Access API. It works in the planner's own window
// (npm run desktop), Edge and Chrome. Everything that touches the disk is in this file, so the Tauri build can do
// the same through its file system plugin.

import type { PlanFiles } from "../model/files";

type Mode = { mode: "read" | "readwrite" };
declare global {
  interface Window {
    showDirectoryPicker?: (options?: { id?: string; mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
  }
  interface FileSystemHandle {
    queryPermission?: (descriptor?: Mode) => Promise<PermissionState>;
    requestPermission?: (descriptor?: Mode) => Promise<PermissionState>;
  }
}

/** Whether this window can keep projects in folders (Firefox and Safari cannot). */
export const canUseFolders = () => typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";

/** Ask the user for a folder. Null when they cancel. */
export async function pickFolder(): Promise<FileSystemDirectoryHandle | null> {
  if (!window.showDirectoryPicker) throw new Error("This window cannot open folders. Use the planner's own window (npm run desktop), Edge or Chrome.");
  try {
    return await window.showDirectoryPicker({ id: "nex6one-projects", mode: "readwrite" });
  } catch (e) {
    if ((e as DOMException).name === "AbortError") return null;
    throw e;
  }
}

/**
 * Reuse any grant the browser retained. If access expired, `ask` requests it after a user click.
 */
export async function mayWrite(dir: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  const mode: Mode = { mode: "readwrite" };
  if (!dir.queryPermission) return true;
  if ((await dir.queryPermission(mode)) === "granted") return true;
  if (!ask || !dir.requestPermission) return false;
  return (await dir.requestPermission(mode)) === "granted";
}

/** Names of what is directly in a folder. */
export async function folderNames(dir: FileSystemDirectoryHandle): Promise<string[]> {
  const out: string[] = [];
  for await (const name of dir.keys()) out.push(name);
  return out;
}

/** Folders that are never part of the plan: the index, the agent's guide (the skill), and the usual tool folders. */
const SKIP_DIRS = new Set([".planner", ".guide", ".recovery", ".git", "node_modules", "__MACOSX"]);
const PLAN_FILE = /\.(md|canvas)$/i;
/** The plan's own files at the top of its folder that are not Markdown. */
const ROOT_FILES = new Set(["planner.json", "threat-model.json"]);

export const FOLDER_LIMITS = { fileBytes: 4_000_000, totalBytes: 128_000_000, files: 20_000, entries: 50_000, depth: 64 };
function checkSize(path: string, size: number) {
  if (size >= FOLDER_LIMITS.fileBytes) throw new Error(`${path} reaches the 4 MB file limit. Split or move that file and retry. The current plan is kept.`);
}
function readBudget() {
  let entries = 0, files = 0, bytes = 0;
  return (path: string, size?: number) => {
    if (++entries > FOLDER_LIMITS.entries || path.split('/').length > FOLDER_LIMITS.depth) throw new Error(`Folder scan limit reached at ${path}. Choose a smaller project folder. The current plan is kept.`);
    if (size !== undefined) {
      checkSize(path, size); bytes += size;
      if (++files > FOLDER_LIMITS.files || bytes > FOLDER_LIMITS.totalBytes) throw new Error(`Project exceeds 20,000 files or 128 MB at ${path}. The current plan is kept.`);
    }
  };
}

/** The plan files in a project folder: planner.json, threat-model.json and every .md and .canvas file below it. */
export async function readFolder(dir: FileSystemDirectoryHandle): Promise<PlanFiles> {
  const out: PlanFiles = {};
  const budget = readBudget();
  const walk = async (d: FileSystemDirectoryHandle, prefix: string) => {
    for await (const [name, h] of d.entries()) {
      if (h.kind === "directory") {
        budget(`${prefix}${name}`);
        if (!SKIP_DIRS.has(name)) await walk(h as FileSystemDirectoryHandle, `${prefix}${name}/`);
      } else if ((!prefix && ROOT_FILES.has(name)) || PLAN_FILE.test(name)) {
        const file = await (h as FileSystemFileHandle).getFile();
        budget(`${prefix}${name}`, file.size);
        out[`${prefix}${name}`] = await file.text();
      }
    }
  };
  await walk(dir, "");
  return out;
}

/** Include empty folders in the Markdown workspace without reading file bodies again. */
export async function markdownDirectories(dir: FileSystemDirectoryHandle): Promise<string[]> {
  const paths: string[] = [];
  const budget = readBudget();
  const walk = async (at: FileSystemDirectoryHandle, prefix: string) => {
    for await (const [name, handle] of at.entries()) {
      if (handle.kind !== "directory" || SKIP_DIRS.has(name)) continue;
      const path = `${prefix}${name}`;
      budget(path);
      paths.push(path);
      await walk(handle as FileSystemDirectoryHandle, `${path}/`);
    }
  };
  await walk(dir, "");
  return paths;
}

export async function createMarkdownDirectory(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  // Check all entries, since Windows compares file names without case.
  const parts = path.split("/");
  const name = parts.pop()!;
  const parent = await folderAt(root, parts, true);
  if ((await folderNames(parent)).some((n) => n.toLowerCase() === name.toLowerCase())) throw new Error("That name already exists. Choose another name.");
  await parent.getDirectoryHandle(name, { create: true });
}

/** Only remove the selected entry; folder deletion is deliberately nonrecursive. */
export async function removeMarkdownEntry(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  const parts = path.split("/");
  const name = parts.pop()!;
  await (await folderAt(root, parts, false)).removeEntry(name);
}

/** Reject case-insensitive duplicates, including non-Markdown files and folders. */
export async function markdownEntryExists(root: FileSystemDirectoryHandle, path: string): Promise<boolean> {
  const parts = path.split("/");
  const name = parts.pop()!;
  try { return (await folderNames(await folderAt(root, parts, false))).some((n) => n.toLowerCase() === name.toLowerCase()); }
  catch (e) { if ((e as Error).name === "NotFoundError") return false; throw e; }
}

/**
 * When each plan file was last saved, and its size, without reading it: a quick way to notice that a coding agent or
 * an editor saved a file, and which. By path, for the same files readFolder reads.
 */
export async function folderStamps(dir: FileSystemDirectoryHandle): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const budget = readBudget();
  const walk = async (d: FileSystemDirectoryHandle, prefix: string) => {
    for await (const [name, h] of d.entries()) {
      if (h.kind === "directory") {
        budget(`${prefix}${name}`);
        if (!SKIP_DIRS.has(name)) await walk(h as FileSystemDirectoryHandle, `${prefix}${name}/`);
      } else if ((!prefix && ROOT_FILES.has(name)) || PLAN_FILE.test(name)) {
        const file = await (h as FileSystemFileHandle).getFile();
        budget(`${prefix}${name}`, file.size);
        out.set(`${prefix}${name}`, `${file.lastModified}:${file.size}`);
      }
    }
  };
  await walk(dir, "");
  return out;
}

/** A text file's contents, or null when it is not there. */
export async function readText(root: FileSystemDirectoryHandle, path: string): Promise<string | null> {
  const parts = path.split("/");
  const name = parts.pop() as string;
  try {
    const file = await (await folderAt(root, parts, false)).getFileHandle(name);
    const blob = await file.getFile();
    checkSize(path, blob.size);
    return await blob.text();
  } catch (error) {
    if ((error as DOMException).name === "NotFoundError") return null;
    throw error;
  }
}

const hasFile = (dir: FileSystemDirectoryHandle, name: string) => dir.getFileHandle(name).then(() => true, () => false);

/**
 * The project in a folder someone picked: the folder itself when it holds planner.json, or else a folder inside it that
 * does (a plan kept in its code's folder, such as shop_planner). Null when there is none.
 */
export async function planFolderIn(dir: FileSystemDirectoryHandle): Promise<FileSystemDirectoryHandle | null> {
  if (await hasFile(dir, "planner.json")) return dir;
  const found: FileSystemDirectoryHandle[] = [];
  for await (const [name, h] of dir.entries()) {
    if (h.kind !== "directory" || SKIP_DIRS.has(name) || name.startsWith(".")) continue;
    if (await hasFile(h as FileSystemDirectoryHandle, "planner.json")) found.push(h as FileSystemDirectoryHandle);
  }
  if (found.length > 1) throw new Error(`More than one project was found: ${found.map(d => d.name).sort().join(', ')}. Open again and choose the project's own folder.`);
  return found[0] ?? null;
}

/**
 * Files the planner writes itself, and so may replace or remove: planner.json, threat-model.json, README.md, the diagrams, and every
 * Markdown file whose header has an id. Other notes in the folder are left alone.
 */
export function ownFiles(files: PlanFiles): string[] {
  return Object.entries(files)
    .filter(([path, text]) => {
      if (path === "planner.json" || path === "threat-model.json" || path === "README.md" || path.endsWith(".canvas")) return true;
      const head = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(text);
      return path.endsWith(".md") && !!head && /^id:/m.test(head[1]);
    })
    .map(([path]) => path);
}

async function folderAt(root: FileSystemDirectoryHandle, parts: string[], create: boolean): Promise<FileSystemDirectoryHandle> {
  let d = root;
  for (const part of parts) d = await d.getDirectoryHandle(part, { create });
  return d;
}

/** Write one file, making its folders as needed. */
export async function writeFile(root: FileSystemDirectoryHandle, path: string, data: string | Uint8Array, expected?: string | null): Promise<void> {
  const check = async (created = false) => {
    if (expected === undefined) return;
    const actual = await readText(root, path);
    if (actual !== expected && !(created && expected === null && actual === '')) throw new Error(`${path} changed in another editor during saving. Its newer contents were kept. Retry to review the changes.`);
  };
  await check();
  const parts = path.split("/");
  const name = parts.pop() as string;
  const file = await (await folderAt(root, parts, true)).getFileHandle(name, { create: true });
  const out = await file.createWritable();
  try {
    await out.write(data as FileSystemWriteChunkType);
    await check(true);
    await out.close();
  } catch (error) {
    // Release Windows file locks after a failed write so the next save can reopen the same file.
    await out.abort?.().catch(() => undefined);
    throw error;
  }
}

/** Remove one file, then the folders it leaves empty. A file that is already gone is fine. */
async function removeFile(root: FileSystemDirectoryHandle, path: string): Promise<boolean> {
  const parts = path.split("/");
  const name = parts.pop() as string;
  try {
    await (await folderAt(root, parts, false)).removeEntry(name);
  } catch (error) {
    if ((error as DOMException).name === "NotFoundError") return false;
    throw error;
  }
  for (let n = parts.length; n > 0; n--) {
    const dir = await folderAt(root, parts.slice(0, n), false).catch(() => null);
    if (!dir || (await folderNames(dir)).length) break;
    await (await folderAt(root, parts.slice(0, n - 1), false)).removeEntry(parts[n - 1]).catch(() => undefined);
  }
  return true;
}

/**
 * Bring the folder from `before` to `files`: write what changed and remove the planner's own files that are gone.
 * Windows ignores case in file names, so a file that only changes case is written, never removed.
 */
export async function writeFiles(root: FileSystemDirectoryHandle, files: PlanFiles, before: PlanFiles): Promise<{ written: number; removed: number }> {
  const paths = Object.keys(files).map(p => p.normalize('NFC').toLowerCase());
  if (new Set(paths).size !== paths.length) throw new Error('Two generated file paths collide. Nothing was written. Rename the records and retry.');
  let written = 0;
  let removed = 0;
  const baseline = new Map(Object.entries(before).map(([p, text]) => [p.toLowerCase(), { path: p, text }]));
  const changes = Object.entries(files).filter(([path, text]) => baseline.get(path.toLowerCase())?.text !== text);
  const keep = new Set(Object.keys(files).map((p) => p.toLowerCase()));
  const deletions = ownFiles(before).filter(path => !keep.has(path.toLowerCase()));
  // A bounded, independent recovery journal survives a process exit between individual file commits.
  if (changes.length || deletions.length) {
    const undo = Object.fromEntries([...changes.map(([p]) => p), ...deletions].map(p => [p, baseline.get(p.toLowerCase())?.text ?? null]));
    const after = Object.fromEntries([...changes, ...deletions.map(p => [p, null] as const)]);
    await writeFile(root, '.planner/last-save.json', JSON.stringify({ version: 1, before: undo, after }));
  }
  for (const [path, text] of Object.entries(files)) {
    if (before[path] === text) continue;
    const previous = baseline.get(path.toLowerCase());
    // Preserve the physical spelling of an existing Windows filename.
    await writeFile(root, previous?.path ?? path, text, previous?.text ?? null);
    written++;
  }
  for (const path of ownFiles(before)) {
    if (keep.has(path.toLowerCase())) continue;
    const current = await readText(root, path);
    if (current !== null && current !== before[path]) throw new Error(`${path} changed before deletion. Its newer contents were kept.`);
    if (await removeFile(root, path)) removed++;
  }
  return { written, removed };
}

export type SaveJournal = { version: 1; before: Record<string, string | null>; after: Record<string, string | null> };
export async function readSaveJournal(root: FileSystemDirectoryHandle): Promise<SaveJournal> {
  const handle = await (await root.getDirectoryHandle('.planner')).getFileHandle('last-save.json');
  const file = await handle.getFile();
  if (file.size > 256_000_000) throw new Error('The save journal exceeds the recovery limit. Keep a copy and recover it manually.');
  const value = JSON.parse(await file.text()) as SaveJournal;
  const valid = (map: unknown): map is Record<string, string | null> => !!map && typeof map === 'object' && !Array.isArray(map) && Object.entries(map).every(([path, text]) =>
    path.length > 0 && !/[\\:\u0000-\u001f]/.test(path) && path.split('/').every(p => p && p !== '.' && p !== '..' && !p.startsWith('.')) && (text === null || typeof text === 'string'));
  if (value.version !== 1 || !valid(value.before) || !valid(value.after) || Object.keys(value.before).length !== Object.keys(value.after).length || Object.keys(value.before).some(p => !Object.hasOwn(value.after, p))) throw new Error('Invalid save journal. Its original file has been kept.');
  return value;
}

/** Explicit rollback only; refuse to overwrite work newer than either journal version. */
export async function restoreSaveJournal(root: FileSystemDirectoryHandle, reviewed: SaveJournal): Promise<void> {
  const journal = await readSaveJournal(root);
  if (JSON.stringify(journal) !== JSON.stringify(reviewed)) throw new Error('The save journal changed. Choose the folder again to review it.');
  const current: Record<string, string | null> = {};
  for (const path of Object.keys(journal.before)) {
    const text = await readText(root, path);
    if (text !== journal.before[path] && text !== journal.after[path] && !(text === '' && journal.before[path] === null)) throw new Error(`${path} contains newer changes. Copy the folder and resolve that file manually before restoring.`);
    current[path] = text;
  }
  for (const [path, text] of Object.entries(journal.before)) {
    if (text === current[path]) continue;
    if (text === null) {
      if (await readText(root, path) !== current[path]) throw new Error(`${path} changed during recovery. Its contents were kept.`);
      await removeFile(root, path);
    } else await writeFile(root, path, text, current[path]);
  }
}
