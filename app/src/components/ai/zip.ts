import { strFromU8, strToU8, unzip, unzipSync, zipSync, type UnzipFileInfo } from "fflate";
import type { PlanFiles } from "../../model/files";
import { AI_LIMITS, safePath, validateBundle } from "../../model/aiExchange";

/** Zip text files into one top folder. */
export function zipFolder(folder: string, files: PlanFiles): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(files)) entries[`${folder}/${path}`] = strToU8(text);
  return zipSync(entries, { level: 6 });
}

const PLAN_FILE = /\.(md|canvas|json)$/i;

const RECOVERY_LIMITS = { fileBytes: 64_000_000, totalBytes: 256_000_000, files: 25_000, archiveBytes: 256_000_000 };
function zipFilter(limits = AI_LIMITS) {
  const names = new Set<string>(); let total = 0; let error = "";
  const filter = (f: UnzipFileInfo) => {
    if (!PLAN_FILE.test(f.name)) return false;
    try {
      const path = safePath(f.name).toLowerCase();
      if (names.has(path)) throw new Error(`Duplicate ZIP entry: ${f.name}`);
      names.add(path); total += f.originalSize;
      if (f.originalSize >= limits.fileBytes) throw new Error(`${f.name} exceeds the ${limits.fileBytes / 1_000_000} MB file limit. Nothing was imported.`);
      if (names.size > limits.files || total > limits.totalBytes) throw new Error(`The ZIP exceeds ${limits.files} files or ${limits.totalBytes / 1_000_000} MB of expanded text. Nothing was imported.`);
      return true;
    } catch (e) { error ||= (e as Error).message; return false; }
  };
  return { filter, check: () => { if (error) throw new Error(error); } };
}

/** Explicit local recovery, separate from smaller untrusted AI-answer imports. */
export function unzipRecovery(bytes: Uint8Array): PlanFiles {
  if (bytes.length > RECOVERY_LIMITS.archiveBytes) throw new Error('Recovery archive exceeds 256 MB. Extract it with a ZIP tool.');
  const guard = zipFilter(RECOVERY_LIMITS);
  const raw = unzipSync(bytes, { filter: guard.filter }); guard.check();
  let total = 0;
  for (const data of Object.values(raw)) {
    total += data.length;
    if (data.length >= RECOVERY_LIMITS.fileBytes || total > RECOVERY_LIMITS.totalBytes) throw new Error('Recovery exceeds expanded size limits. Extract it with a ZIP tool.');
  }
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
  const decoded = Object.fromEntries(Object.entries(raw).map(([path, data]) => [safePath(path), decoder.decode(data)]));
  const roots = Object.keys(decoded).filter(p => p === 'planner.json' || p.endsWith('/planner.json'));
  if (roots.length !== 1) throw new Error('Choose a backup containing exactly one planner.json.');
  const prefix = roots[0].slice(0, -'planner.json'.length);
  if (Object.keys(decoded).some(path => !path.startsWith(prefix))) throw new Error('Backup contains files outside its project folder. Extract and inspect it manually.');
  // Recovery must preserve the original BOM, CRLF and draft text byte-for-byte.
  const files = Object.fromEntries(Object.entries(decoded).map(([path, text]) => [path.slice(prefix.length), text]));
  for (const path of Object.keys(files)) {
    if (path.split('/').some(p => ['.git', '.aws', 'node_modules'].includes(p.toLowerCase()) || /[<>:"\\|?*\u0000-\u001f]|[. ]$/.test(p) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(p))) throw new Error(`Unsafe recovery path: ${path}. Extract and rename it manually.`);
  }
  return files;
}
function decode(raw: Record<string, Uint8Array>): PlanFiles {
  const out = Object.fromEntries(Object.entries(raw).map(([path, data]) => [path, strFromU8(data)]));
  validateBundle(out);
  return out;
}
/** Reject incomplete/ambiguous archives instead of silently skipping plan files. */
export function unzipPlan(bytes: Uint8Array): PlanFiles {
  if (bytes.length > AI_LIMITS.archiveBytes) throw new Error("The ZIP exceeds 32 MB. Split the answer into smaller batches.");
  const guard = zipFilter(); const raw = unzipSync(bytes, { filter: guard.filter }); guard.check();
  return decode(raw);
}

/** Read what the user picked or dropped: zips are opened, loose .md, .canvas and .json files are taken as they are. */
export async function readPicked(list: FileList | File[]): Promise<PlanFiles> {
  const out: PlanFiles = {};
  const add = (files: PlanFiles) => {
    for (const [path, text] of Object.entries(files)) {
      if (Object.keys(out).some((p) => p.toLowerCase() === path.toLowerCase())) throw new Error(`Duplicate input file: ${path}`);
      out[path] = text;
    }
    validateBundle(out);
  };
  for (const file of Array.from(list)) {
    if (/\.zip$/i.test(file.name)) {
      if (file.size > AI_LIMITS.archiveBytes) throw new Error(`${file.name} exceeds the 32 MB archive limit.`);
      const guard = zipFilter();
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length > AI_LIMITS.archiveBytes) throw new Error(`${file.name} exceeds the 32 MB archive limit.`);
      const raw = await new Promise<Record<string, Uint8Array>>((resolve, reject) => unzip(bytes, { filter: guard.filter }, (error, files) => error ? reject(error) : resolve(files)));
      guard.check(); add(decode(raw));
    } else if (PLAN_FILE.test(file.name)) {
      if (file.size >= AI_LIMITS.fileBytes) throw new Error(`${file.name} exceeds the 4 MB file limit.`);
      add({ [safePath(file.webkitRelativePath || file.name)]: await file.text() });
    }
  }
  validateBundle(out);
  return out;
}

export function download(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
