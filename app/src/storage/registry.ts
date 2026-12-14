// The projects this app knows: their details and where their folder is. The list lives in the app's own
// database in the window (IndexedDB), the only place a folder's handle can be kept between runs. Each project's
// details are also in its own folder, in planner.json and .planner/index.sqlite.

import type { ProjectInfo } from "../model/types";

export type ProjectEntry = {
  id: string;
  name: string;
  info?: ProjectInfo;
  /** Name of the project's folder. The browser does not tell the full path. */
  folder: string;
  handle: FileSystemDirectoryHandle;
  /** The code's folder, when the project's folder was made inside it (or picked through it): where its own AGENTS.md is. */
  code?: FileSystemDirectoryHandle;
  /** When it was last opened and last saved, in ms. */
  opened: number;
  saved?: number;
};

const DB = "nex6one-planner";
const STORE = "projects";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("The project list is busy in another planner window. Close that window and retry."));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      // A successful request is not a committed transaction. A later abort must not lose a saved folder handle.
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? req.error ?? new Error("The project list could not be saved."));
      tx.onerror = () => reject(tx.error ?? req.error ?? new Error("The project list could not be saved."));
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/** Every known project, the most recently opened first. */
export async function listProjects(): Promise<ProjectEntry[]> {
  const all = await run<ProjectEntry[]>("readonly", (s) => s.getAll());
  return all.sort((a, b) => b.opened - a.opened);
}

export const getProject = (id: string) => run<ProjectEntry | undefined>("readonly", (s) => s.get(id));
export const putProject = (entry: ProjectEntry) => run("readwrite", (s) => s.put(entry)).then(() => undefined);
/** Takes a project off the list. Its folder and files are not touched. */
export const forgetProject = (id: string) => run("readwrite", (s) => s.delete(id)).then(() => undefined);

/** Change some details of a listed project. */
export async function updateEntry(id: string, patch: Partial<Omit<ProjectEntry, "id" | "handle">>): Promise<void> {
  const entry = await getProject(id);
  if (entry) await putProject({ ...entry, ...patch });
}

/** The listed project kept in this folder, if any. */
export async function findByFolder(dir: FileSystemDirectoryHandle): Promise<ProjectEntry | undefined> {
  for (const entry of await listProjects()) {
    if (await entry.handle.isSameEntry(dir).catch(() => false)) return entry;
  }
  return undefined;
}
