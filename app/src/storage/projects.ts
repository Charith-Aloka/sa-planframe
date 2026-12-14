// Projects kept in folders: creating one, opening one, and keeping its folder in step with the app. A change is
// written to the project's Markdown files and to its SQLite index (.planner/index.sqlite) a moment after it is made.
// A project can sit in its code's folder (as <name>_planner); it then gets AGENTS.md and the skill in .guide/, so a
// coding agent there can map the code into the plan and mark what it builds. Changes saved in the folder by an agent
// or an editor show up in the app within a moment.

import { create } from "zustand";
import { agentFiles, plannerFolderName, withRootNote } from "../model/agent";
import { guideFiles } from "../model/skill";
import { projectFiles, readPlanFiles, type PlanFiles, type Problem } from "../model/files";
import { planImport, type Review } from "../model/importPlan";
import { plural } from "../model/catalog";
import { emptyProject, projectFolderName } from "../model/project";
import { copySample, isUnchangedSample } from "../model/samples";
import { isFeatureOrScenario } from "../model/scenarios";
import type { Project, ProjectInfo } from "../model/types";
import { useStore, type ProjectSource } from "../store/useStore";
import { folderNames, folderStamps, mayWrite, ownFiles, pickFolder, planFolderIn, readFolder, readText, writeFile, writeFiles } from "./folder";
import { findByFolder, forgetProject, getProject, putProject, updateEntry, type ProjectEntry } from "./registry";
import { INDEX_FILE, buildIndex } from "./sqliteIndex";
import { flushWindowState, hasPendingWindowState, useWindowSave } from "./windowState";
import { mergeFolderProjects, type FolderConflict } from "../model/folderMerge";
import { generatedMarkdown, markdownFiles, markdownPath, newMarkdownNote, previewMarkdownDelete, previewMarkdownSave } from "../model/markdownWorkspace";
import { createMarkdownDirectory, markdownDirectories, markdownEntryExists, removeMarkdownEntry } from "./folder";

export type SaveStatus =
  | { state: "none" }
  | { state: "connecting" }
  | { state: "saving" }
  | { state: "saved"; at: number; warning?: string }
  /** A stored grant expired; the browser requires a click before it can ask again. */
  | { state: "reconnect"; text?: string }
  | { state: "error"; text: string; kind?: "folder" | "registry" | "review" };

/** How saving to the folder is going, for the top bar. */
export const useSave = create<SaveStatus>(() => ({ state: "none" }));
const status = (s: SaveStatus) => useSave.setState(s, true);

/** Changes that came in from the folder (a coding agent or an editor saved files there), newest first. */
export type FolderChange = { at: number; text: string };
export const useFolderLog = create<{ changes: FolderChange[] }>(() => ({ changes: [] }));
/** A rejected or conflicting external batch never replaces the last valid working plan. */
export const useExternalReview = create<{ pending: boolean; problems: Problem[]; open: boolean; files: PlanFiles | null; base: Project | null }>(() => ({ pending: false, problems: [], open: false, files: null, base: null }));
let externalFiles: PlanFiles | null = null;
function clearExternalReview() {
  externalFiles = null;
  useExternalReview.setState({ pending: false, problems: [], open: false, files: null, base: null });
}
export function reviewExternalChanges() {
  if (!externalFiles || useExternalReview.getState().problems.length) return;
  useExternalReview.setState({ open: true });
}
export function finishExternalReview() {
  if (externalFiles) setDisk(externalFiles);
  clearExternalReview();
  status({ state: "saving" });
}

const today = () => new Date().toISOString().slice(0, 10);
const toast = (text: string) => useStore.getState().showToast(text);

/** The open project's folder once the planner may write there, and what that folder holds as last read or written. */
let folder: FileSystemDirectoryHandle | null = null;
let folderId: string | null = null;
let folderEntry: ProjectEntry | null = null;
let onDisk: PlanFiles = {};
let lastFolderProject: Project | null = null;
let attemptedFiles: PlanFiles | null = null;
/**
 * The folder's file stamps (when each file was saved, and its size) as last looked at, to notice changes made outside
 * the planner. The planner's own writes change them too; the next look then reads those files and finds nothing new,
 * so a file an agent saves while the planner is writing is never missed. Only files whose stamp changed are read.
 */
let stamps = new Map<string, string>();
/** The folder whose .guide/ is known to be current. */
let guided: FileSystemDirectoryHandle | null = null;
/**
 * The planner's files in the folder that the plan as read holds nothing from: a part file it could not read (its
 * header broken, its type unknown), or a diagram of a part it did not find. Saving never removes them, so nothing an
 * AI or an agent wrote is lost while it is fixed; the checker says what is wrong with them.
 */
let unread = new Set<string>();

/**
 * What the folder holds, for the Explorer's Files view: every Markdown file in it (the plan's and any other notes), and
 * the plan's files it could not read. Kept current as the planner reads and writes the folder.
 */
export const useFolderFiles = create<{ files: PlanFiles; unread: string[]; directories: string[] }>(() => ({ files: {}, unread: [], directories: [] }));
function setDisk(files: PlanFiles) {
  onDisk = files;
  useFolderFiles.setState({ files });
}
function setUnread(paths: Set<string>) {
  unread = paths;
  useFolderFiles.setState({ unread: [...paths] });
}
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let saving: Promise<boolean> | null = null;
async function waitForWrites() { while (running) await running.catch(() => undefined); }
/** Set while a project is put in place, so that is not taken for a change to save. */
let loading = false;
let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
let recoveryAttempt = 0;
let connection: { id: string; ask: boolean; promise: Promise<boolean> } | null = null;

function cancelRecovery() {
  clearTimeout(recoveryTimer); recoveryTimer = undefined; recoveryAttempt = 0;
}
/** Retry temporary failures with a capped delay. Background work never opens a permission prompt. */
function scheduleRecovery() {
  if (recoveryTimer || !useStore.getState().source || useExternalReview.getState().pending) return;
  const id = useStore.getState().source!.id;
  const delay = [2000, 5000, 15000, 30000][Math.min(recoveryAttempt++, 3)];
  recoveryTimer = setTimeout(() => {
    recoveryTimer = undefined;
    if (useStore.getState().source?.id !== id) return cancelRecovery();
    if (document.visibilityState === "hidden") return scheduleRecovery();
    void resumeFolder();
  }, delay);
}
function folderFailure(error: unknown, action: string) {
  const e = error as Error;
  if (e.name === "NotAllowedError" || e.name === "SecurityError") {
    status({ state: "reconnect", text: "Folder access needs permission. Click Allow folder access to reconnect this same folder. Choose ongoing access in the browser prompt if it offers that option." });
  } else status({ state: "error", kind: "folder", text: `${action}: ${e.message || String(error)}. Your working plan is kept open.` });
  scheduleRecovery();
}

/** Protect the remembered handle against storage eviction where the browser supports persistent site storage. */
function retainFolderStorage() {
  if (typeof navigator !== "undefined") void navigator.storage?.persist?.().catch(() => false);
}

/** These files are rebuildable; their failures must not turn a successful plan save into a lost connection. */
async function saveExtras(dir: FileSystemDirectoryHandle, project: Project, _files: PlanFiles, id: string): Promise<string[]> {
  const warnings: string[] = [];
  try { await ensureGuide(dir, project); } catch (e) { warnings.push(`Agent guide: ${(e as Error).message}`); }
  try { await writeFile(dir, INDEX_FILE, await buildIndex(project, await readFolder(dir), dir.name, new Date().toISOString())); }
  catch (e) { warnings.push(`Search index: ${(e as Error).message}`); }
  try {
    const patch = { name: project.name, info: project.info, saved: Date.now() };
    if (folderEntry?.id === id) { folderEntry = { ...folderEntry, ...patch }; await putProject(folderEntry); }
    else await updateEntry(id, patch);
  }
  catch (e) { warnings.push(`Recent-project list: ${(e as Error).message}`); }
  return warnings;
}

function quietly(change: () => void) {
  loading = true;
  try {
    change();
  } finally {
    loading = false;
  }
}

/** Every file the planner keeps in the project's folder: the plan, and AGENTS.md once the code is set. */
const folderFiles = (p: Project, dir: FileSystemDirectoryHandle): PlanFiles => ({ ...projectFiles(p, today()), ...agentFiles(p, dir.name) });

/** Files the planner writes for people and agents rather than the plan itself: README.md, AGENTS.md and CLAUDE.md. */
const isGuideFile = (path: string) => /^(readme|agents|claude)\.md$/i.test(path);

/** The ID a planner file says it holds: a part's, feature's or scenario's from its header, a diagram's from its JSON. */
function fileId(path: string, text: string): string | null {
  if (path.endsWith(".canvas")) {
    try {
      const id = (JSON.parse(text) as { planner?: { id?: unknown } }).planner?.id;
      return typeof id === "string" && id.trim() ? id.trim() : null;
    } catch {
      return null;
    }
  }
  const head = /^﻿?---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const id = head && /^id:[ \t]*["']?([^"'\r\n#]*?)["']?[ \t]*$/m.exec(head[1]);
  return id && id[1].trim() ? id[1].trim() : null;
}

/** The planner's files in `files` whose ID is not in the plan read from them (see `unread`). */
function unreadIn(files: PlanFiles, asRead: Project): Set<string> {
  const ids = new Set(
    [...asRead.elements, ...asRead.features, ...(asRead.scenarios ?? []), ...asRead.views].map((x) => x.id.toUpperCase()),
  );
  return new Set(ownFiles(files).filter((path) => {
    const id = fileId(path, files[path]);
    return !!id && !ids.has(id.toUpperCase());
  }));
}

/** What the folder holds that saving may replace or remove: all of it but the files the plan holds nothing from. */
const replaceable = (files: PlanFiles): PlanFiles => Object.fromEntries(Object.entries(files).filter(([path]) => !unread.has(path)));

/** Put the skill in .guide/ when the project's code is set, writing only what is not current. Returns how many files it wrote. */
async function ensureGuide(dir: FileSystemDirectoryHandle, p: Project): Promise<number> {
  if (!p.info?.code?.trim() || guided === dir) return 0;
  let n = 0;
  for (const [path, text] of Object.entries(guideFiles())) {
    if ((await readText(dir, path)) === text) continue;
    await writeFile(dir, path, text);
    n++;
  }
  guided = dir;
  return n;
}

/**
 * Use a folder from now on, with what it holds and the plan read from it. Its first look reads it again, in case
 * something changed since.
 */
function useFolder(dir: FileSystemDirectoryHandle, files: PlanFiles, asRead: Project, id: string) {
  if (folder !== dir) { clearExternalReview(); attemptedFiles = null; useFolderFiles.setState({ directories: [] }); }
  if (folderId !== id) folderEntry = null;
  folder = dir;
  folderId = id;
  if (!useExternalReview.getState().pending) lastFolderProject = asRead;
  setDisk(files);
  setUnread(unreadIn(files, asRead));
  guided = null;
  stamps = new Map();
}

/** What the folder holds after writing `files` over `before`: the planner's own files that are gone were removed, other files stay. */
function afterWrite(before: PlanFiles, files: PlanFiles): PlanFiles {
  const own = new Set(ownFiles(replaceable(before)).map((p) => p.toLowerCase()));
  return { ...Object.fromEntries(Object.entries(before).filter(([p]) => !own.has(p.toLowerCase()))), ...files };
}

/**
 * Bring what the planner writes for people and agents up to this version of the planner, as soon as a project is
 * opened: README.md, AGENTS.md and CLAUDE.md, and the guide in .guide/. The plan's own files are written when
 * something in the plan changes, so files an agent is working on are not rewritten under it. Returns how many files
 * it wrote.
 */
async function refreshGuides(dir: FileSystemDirectoryHandle, project: Project): Promise<number> {
  while (running) await running;
  let n = 0;
  running = (async () => {
    const files = Object.fromEntries(Object.entries(folderFiles(project, dir)).filter(([path]) => isGuideFile(path)));
    for (const [path, text] of Object.entries(files)) {
      if (onDisk[path] === text) continue;
      await writeFile(dir, path, text);
      n++;
    }
    setDisk({ ...onDisk, ...files });
    n += await ensureGuide(dir, project);
  })().finally(() => {
    running = null;
  });
  await running;
  return n;
}

/** Save the latest project, including edits made while writing. False leaves unsaved edits open for retry. */
export function saveNow(): Promise<boolean> {
  if (saving) return saving;
  const work = saveLatest();
  saving = work;
  return work.finally(() => { if (saving === work) saving = null; });
}

async function saveLatest(): Promise<boolean> {
  clearTimeout(timer);
  timer = undefined;
  await waitForWrites();
  const current = useStore.getState();
  if (current.source && (!folder || folderId !== current.source.id)) {
    if (!(await recoverConnection(false))) return false;
  }
  // Restoring a clean connection may start a guide refresh. Its writes finish before this save begins.
  await waitForWrites();
  const { project, source } = useStore.getState();
  if (!source) return flushWindowState();
  if (!folder) {
    status({ state: "reconnect" });
    return false;
  }
  const dir = folder;
  // A local edit can be saved before the next poll. Never write over unseen agent edits.
  try {
    if (!(await mayWrite(dir, false))) {
      status({ state: "reconnect", text: `Access to ${dir.name} expired. Click Allow folder access to resume saving in the same folder.` });
      scheduleRecovery(); return false;
    }
    const fresh = await readFolder(dir);
    if (folder !== dir || useStore.getState().source?.id !== source.id) return false;
    const owned = new Set([...ownFiles(onDisk), ...ownFiles(fresh)]);
    if (useExternalReview.getState().pending || [...owned].some((path) => isPlanFile(path) && withoutDate(fresh[path]) !== withoutDate(onDisk[path]) && (!attemptedFiles || withoutDate(fresh[path]) !== withoutDate(attemptedFiles[path])))) {
      await takeFromDisk(fresh);
      if (useExternalReview.getState().pending) return false;
      return useStore.getState().dirty ? saveLatest() : true;
    }
    setDisk(fresh);
  } catch (e) { folderFailure(e, "Could not check the folder before saving"); return false; }
  let saved = false;
  useStore.setState({ dirty: true });
  running = (async () => {
    status({ state: "saving" });
    const files = folderFiles(project, dir);
    const owned = new Set(ownFiles(onDisk).map((path) => path.toLowerCase()));
    const existing = new Map(Object.entries(onDisk).map(([path, text]) => [path.toLowerCase(), text]));
    const collision = Object.keys(files).find((path) => existing.has(path.toLowerCase()) && files[path] !== existing.get(path.toLowerCase()) && !owned.has(path.toLowerCase()) && !isGuideFile(path));
    if (collision) throw new Error(`A team note already exists at ${collision}. Keep that note under another name before saving this planner record`);
    attemptedFiles = files;
    await writeFiles(dir, files, replaceable(onDisk));
    setDisk(afterWrite(onDisk, files));
    lastFolderProject = project;
    quietly(() => useStore.setState({ folderSnapshot: { id: source.id, project } }));
    attemptedFiles = null;
    const warnings = await saveExtras(dir, project, files, source.id);
    // A change made while this was writing is saved by the next round.
    if (useStore.getState().project === project) useStore.setState({ dirty: false });
    saved = true;
    cancelRecovery();
    status({ state: "saved", at: Date.now(), ...(warnings.length ? { warning: `Plan files are saved. ${warnings.join("; ")}. Retry to rebuild the supporting files.` } : {}) });
  })()
    .catch((e: Error) => folderFailure(e, `Could not save in ${dir.name}`))
    .finally(() => {
      running = null;
    });
  await running;
  if (!saved || useStore.getState().source?.id !== source.id) return false;
  return useStore.getState().dirty ? saveLatest() : true;
}

/** A failed folder save must never be followed by replacing the only working copy with another project. */
async function saveBeforeLeaving(): Promise<boolean> {
  const s = useStore.getState();
  if (Object.keys(s.markdownDrafts).length || useMarkdownOperation.getState().busy) {
    if (s.activity !== "markdown") s.setActivity("markdown");
    toast("Save or discard your Markdown drafts before switching projects.");
    return false;
  }
  if (!s.source) {
    if (flushWindowState() || !hasPendingWindowState()) return true;
    toast("This window could not save its recovery copy. Your project is still open. Save it to a folder or retry saving before switching projects.");
    return false;
  }
  if ((!s.dirty && !timer && !running && !useExternalReview.getState().pending) || await saveNow()) return true;
  const save = useSave.getState();
  toast(save.state === "error"
    ? `${save.text} Your project is still open. Retry saving or save a copy to another folder.`
    : "Your changes are not saved. Reconnect the folder or save a copy before switching projects.");
  return false;
}

/** Ctrl+S reports the actual result, including failures of a window-only recovery copy. */
export async function saveManually(): Promise<void> {
  if (await saveNow()) {
    const source = useStore.getState().source;
    const drafts = Object.keys(useStore.getState().markdownDrafts).length;
    toast(drafts ? `Plan changes saved. ${plural("Markdown draft", drafts)} still need saving in the Markdown section.` : source ? `Saved in ${source.folder}.` : "Saved in this window. Save to a folder or download a backup to keep a separate copy.");
  } else {
    const save = useSave.getState();
    toast(useWindowSave.getState().error ?? (save.state === "error" ? save.text : "Changes are not saved. Reconnect the project folder and try again."));
  }
}

// A change to a project in a folder is saved a moment later, so a burst of changes is written once.
useStore.subscribe((s, prev) => {
  if (loading || s.project === prev.project || !s.source || s.source.id !== prev.source?.id) return;
  if (!s.dirty) useStore.setState({ dirty: true });
  clearTimeout(timer);
  timer = setTimeout(() => void saveNow(), 400);
});

// Closing the window while a save waits: start it, and let the window ask before it closes.
window.addEventListener("beforeunload", (e) => {
  if (!timer && !running && !useStore.getState().dirty && !useWindowSave.getState().error && !Object.keys(useStore.getState().markdownDrafts).length) return;
  void saveNow();
  e.preventDefault();
});

/** Put a project in place as the open one. */
function show(project: Project, source: ProjectSource | null) {
  cancelRecovery();
  if (!source) { folder = null; folderId = null; folderEntry = null; useFolderFiles.setState({ directories: [] }); }
  clearExternalReview();
  quietly(() => useStore.getState().loadProject(project, source));
  if (source) quietly(() => useStore.setState({ folderSnapshot: { id: source.id, project } }));
  status(source ? { state: "saved", at: Date.now() } : { state: "none" });
  useFolderLog.setState({ changes: [] });
}

/** Ask before leaving a project that is in no folder and has changes, since they would be lost. */
export function leaveThen(next: () => void) {
  const s = useStore.getState();
  if (s.source || isUnchangedSample(s.project)) return next();
  const p = s.project;
  useStore.setState({
    pendingDelete: {
      title: `Leave ${p.name} without saving it?`,
      intro: "It is not saved in a folder, so what it holds now is lost:",
      details: [`${plural("symbol", p.elements.length)}, ${plural("line", p.relations.length)} and ${plural("feature", p.features.length)}`],
      confirm: "Leave it",
      note: "To keep it, cancel and choose Save to a folder in the project menu.",
      run: next,
    },
  });
}

export type NewProject = {
  name: string;
  info: ProjectInfo;
  /**
   * The folder the user picked. The project gets a folder of its own inside it: named after the project, or with
   * `inCode`, <name>_planner inside the code's folder.
   */
  parent: FileSystemDirectoryHandle;
  /** The open project, when it is being saved to a folder rather than a new one made. */
  current?: Project;
  /** The folder picked is the code's: the plan goes in <name>_planner there, with AGENTS.md for a coding agent. */
  inCode?: boolean;
};

/** Make the project's folder, write its files and index, add it to the list of projects and open it. */
export async function createProject(req: NewProject): Promise<void> {
  if (!req.name.trim()) throw new Error("Enter a project name.");
  const name = req.inCode ? plannerFolderName(req.name) : projectFolderName(req.name);
  const existing = await req.parent.getDirectoryHandle(name).catch((error: Error) => {
    if (error.name === "NotFoundError") return null;
    throw error;
  });
  if (existing && (await folderNames(existing)).length) {
    throw new Error(
      req.inCode && (await existing.getFileHandle("planner.json").then(() => true, () => false))
        ? `${req.parent.name} already has a plan in ${name}. Open it with Open project folder.`
        : `The folder ${req.parent.name}/${name} already has files in it. Pick another name or another place.`,
    );
  }
  // Saving a copy is the recovery path when the original folder is unavailable. A different project must wait.
  if (!req.current && !(await saveBeforeLeaving())) throw new Error("The current project's changes must be saved before creating another project.");
  clearTimeout(timer);
  timer = undefined;
  while (running) await running;
  const dir = existing ?? (await req.parent.getDirectoryHandle(name, { create: true }));
  const info: ProjectInfo = req.inCode ? { ...req.info, code: ".." } : req.info;
  const project: Project = req.current ? { ...req.current, name: req.name, info } : emptyProject(req.name, info);
  const copied = req.current && useStore.getState().source ? useFolderFiles.getState().files : {};
  const owned = new Set(ownFiles(copied));
  const files = {
    // A folder copy keeps the team's Markdown alongside the plan, including notes made in the Markdown workspace.
    ...Object.fromEntries(Object.entries(copied).filter(([path]) => !owned.has(path))),
    ...folderFiles(project, dir),
  };
  await writeFiles(dir, files, {});
  const id = (await findByFolder(dir).catch(() => undefined))?.id ?? crypto.randomUUID();
  const entry: ProjectEntry = {
    id, name: project.name, info: project.info, folder: dir.name, handle: dir, opened: Date.now(), saved: Date.now(), ...(req.inCode ? { code: req.parent } : {}),
  };
  useFolder(dir, files, project, id);
  folderEntry = entry;
  const warnings = await saveExtras(dir, project, files, id);
  retainFolderStorage();
  const where = req.inCode ? `${req.parent.name}/${dir.name}, next to its code` : `the folder ${dir.name}`;
  if (req.current) {
    // Saving the open project: it stays where the user is, now with a folder behind it.
    quietly(() => useStore.setState({ project, source: { id, folder: dir.name }, folderSnapshot: { id, project }, dirty: false, projectDialog: null }));
    status({ state: "saved", at: Date.now() });
    useFolderLog.setState({ changes: [] });
    toast(`Saved ${project.name} in ${where}. From now on every change is saved there.`);
  } else {
    show(project, { id, folder: dir.name });
    if (req.inCode) toast(`Made ${dir.name} in ${req.parent.name}, with AGENTS.md for your coding agent. The AI section says what to ask it.`);
  }
  if (warnings.length) status({ state: "saved", at: Date.now(), warning: `Plan files are saved. ${warnings.join("; ")}. Retry to repair supporting files and remember the folder.` });
}

/** Read the project in a folder and open it. A code folder with its plan inside (<name>_planner) opens that plan. */
async function openFrom(picked: FileSystemDirectoryHandle, entry?: ProjectEntry): Promise<void> {
  if (!(await mayWrite(picked, true))) return toast(`The planner needs your permission to save in ${picked.name}.`);
  let plan: FileSystemDirectoryHandle | null;
  try { plan = entry ? picked : await planFolderIn(picked); }
  catch (e) { toast((e as Error).message); return; }
  const dir = plan ?? picked;
  const code = plan && plan !== picked ? picked : entry?.code;
  let files: PlanFiles;
  try {
    files = await readFolder(dir);
  } catch (e) {
    return toast(`Could not read ${entry?.folder ?? dir.name}: ${(e as Error).message}`);
  }
  const read = readPlanFiles(files, null);
  if (!files["planner.json"] && !read.read) {
    return toast(`There is no project in ${dir.name}. To plan the code in it, choose New project and put it in its code's folder.`);
  }
  const blank: Project = { name: dir.name, elements: [], relations: [], views: [], features: [] };
  const { project, review } = planImport(blank, read, { mode: "replace", deleteMissing: true });
  if (review.blocked) return toast(`Could not open ${dir.name}: fix the invalid plan files first. ${review.problems.filter((p) => p.level === "error").map((p) => `${p.file}: ${p.text}`).join(" ")}`);
  if (!(await saveBeforeLeaving())) return;
  const id = entry?.id ?? (await findByFolder(dir).catch(() => undefined))?.id ?? crypto.randomUUID();
  const remembered: ProjectEntry = { id, name: project.name, info: project.info, folder: dir.name, handle: dir, opened: Date.now(), saved: entry?.saved, ...(code ? { code } : {}) };
  let warning = "";
  try { await putProject(remembered); } catch (e) { warning = `The folder is connected for this session, but could not be remembered: ${(e as Error).message}. Retry saving to remember it.`; }
  useFolder(dir, files, project, id);
  folderEntry = remembered;
  retainFolderStorage();
  show(project, { id, folder: dir.name });
  if (warning) status({ state: "saved", at: Date.now(), warning });
  void refreshGuides(dir, project).catch(() => undefined);
  const errors = read.problems.filter((p) => p.level === "error").length;
  if (errors) toast(`Opened ${project.name}. ${plural("file", errors)} could not be read; the AI section's checker lists why.`);
}

/** Pick a folder and open the project in it. */
export async function openProjectFolder(): Promise<void> {
  const dir = await pickFolder();
  if (dir) await openFrom(dir);
}

/** Open a project from the list of projects. */
export async function openListed(id: string): Promise<void> {
  const entry = await getProject(id);
  if (!entry) throw new Error("This project is no longer in Recent projects. Open its folder to reconnect it.");
  await openFrom(entry.handle, entry);
}

/** Leave the open project for the sample, which is kept in the window only. */
export async function openSample(id = "itsm"): Promise<boolean> {
  const sample = copySample(id);
  if (!(await saveBeforeLeaving())) return false;
  folder = null;
  setDisk({});
  stamps = new Map();
  show(sample, null);
  return true;
}

/** Start a blank plan when a folder is not chosen or directory access is unavailable. */
export async function createWindowProject(name: string, info: ProjectInfo): Promise<void> {
  if (!name.trim()) throw new Error("Enter a project name.");
  if (!(await saveBeforeLeaving())) throw new Error("Save the current project's changes before creating another project.");
  const details = { ...info };
  delete details.code;
  folder = null; setDisk({}); stamps = new Map();
  show(emptyProject(name.trim(), details), null);
}

/** A new AI plan gets a separate window project, after the current project's pending work is saved. */
export async function createFromAnswer(project: Project): Promise<boolean> {
  if (!(await saveBeforeLeaving())) return false;
  if (!useStore.getState().source) {
    const previous = useStore.getState().previousWindowProject;
    useStore.setState({ previousWindowProject: structuredClone(useStore.getState().project) });
    if (!flushWindowState()) { useStore.setState({ previousWindowProject: previous }); toast("The current window project could not be backed up. Save it to a folder before creating another project."); return false; }
  }
  folder = null; setDisk({}); stamps = new Map();
  const next = structuredClone(project);
  if (next.info) delete next.info.code;
  show(next, null);
  toast(`Created ${next.name} as a separate project. Save it to its own folder.`);
  return true;
}

export async function restoreWindowProject(): Promise<void> {
  const previous = useStore.getState().previousWindowProject;
  if (!previous || !(await saveBeforeLeaving())) return;
  useStore.setState({ previousWindowProject: structuredClone(useStore.getState().project) });
  if (!flushWindowState()) { useStore.setState({ previousWindowProject: previous }); return toast("Could not preserve the current project before restoring. Save a folder copy first."); }
  folder = null; setDisk({}); stamps = new Map();
  show(structuredClone(previous), null);
}

/** Take a project off the list. Its folder and files stay as they are. */
export async function forget(id: string): Promise<void> {
  await forgetProject(id);
}

/** Put the open project's plan into its code's folder, as <name>_planner, and go on saving there. */
export async function moveIntoCode(): Promise<void> {
  const parent = await pickFolder();
  if (!parent) return;
  const s = useStore.getState();
  const p = s.project;
  await createProject({
    name: p.name, info: p.info ?? { description: "", kind: "", stack: "", created: today() }, parent, current: p, inCode: true,
  });
}

/**
 * Write every file the planner keeps in the open project's folder again, the way this version of the planner writes
 * them: the plan's Markdown files and diagrams, README.md, and for a plan in its code AGENTS.md, CLAUDE.md and the
 * guide in .guide/. What the folder holds now is taken in first, so nothing saved there meanwhile is lost; files the
 * plan holds nothing from (see `unread`) stay as they are. Says how many files changed.
 */
export async function updateFolderFiles(): Promise<void> {
  if (!useStore.getState().source) return toast("This project is kept in this window only. Save it to a folder first.");
  if (!folder) await reconnect(true);
  const dir = folder;
  if (!dir) return;
  // A change that waits to be saved goes first; saving writes every file, so then only what it left is counted.
  if ((timer || useStore.getState().dirty) && !(await saveNow())) return;
  while (running) await running;
  const fresh = await readFolder(dir).catch(() => null);
  if (!fresh) return toast(`The folder ${dir.name} cannot be found. It may have been moved or deleted.`);
  if (Object.keys({ ...fresh, ...onDisk }).some((p) => isPlanFile(p) && withoutDate(fresh[p]) !== withoutDate(onDisk[p]))) await takeFromDisk(fresh);
  if (useExternalReview.getState().pending) return;
  while (running) await running;
  let changed = 0;
  status({ state: "saving" });
  running = (async () => {
    const { project } = useStore.getState();
    const now = await readFolder(dir);
    setUnread(unreadIn(now, project));
    const files = folderFiles(project, dir);
    const res = await writeFiles(dir, files, replaceable(now));
    setDisk(afterWrite(now, files));
    guided = null;
    changed = res.written + res.removed + (await ensureGuide(dir, project));
    await writeFile(dir, INDEX_FILE, await buildIndex(project, files, dir.name, new Date().toISOString()));
    status({ state: "saved", at: Date.now() });
  })()
    .catch((e: Error) => {
      changed = -1;
      status({ state: "error", text: `Could not update the files in ${dir.name}: ${e.message}` });
    })
    .finally(() => {
      running = null;
    });
  await running;
  if (changed < 0) return;
  const kept = unread.size ? ` ${plural("file", unread.size)} it could not read ${unread.size === 1 ? "is" : "are"} left as ${unread.size === 1 ? "it is" : "they are"}.` : "";
  toast(
    changed
      ? `Updated ${plural("file", changed)} in ${dir.name} to this version of the planner.${kept}`
      : `Every file in ${dir.name} is already up to date with this version of the planner.${kept}`,
  );
}

/** Whether the planner knows the code's folder of the open project, so it can add its note to AGENTS.md and CLAUDE.md there. */
export async function knowsCodeFolder(): Promise<boolean> {
  const id = useStore.getState().source?.id;
  return !!id && !!(await getProject(id).catch(() => undefined))?.code;
}

/**
 * Add a short note about the plan to AGENTS.md and CLAUDE.md in the code's top folder (making them when missing), so
 * a coding agent keeps the plan in step on every task. Returns the files changed, or why it could not.
 */
export async function addNoteToCode(): Promise<{ done: string[] } | { error: string }> {
  const s = useStore.getState();
  const entry = s.source ? await getProject(s.source.id).catch(() => undefined) : undefined;
  if (!entry?.code || !s.source) return { error: "The planner does not know this project's code folder. Copy the note instead." };
  if (!(await mayWrite(entry.code, true))) return { error: `The planner needs your permission to write in ${entry.code.name}.` };
  const done: string[] = [];
  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    const before = (await readText(entry.code, name)) ?? "";
    const after = withRootNote(before, s.source.folder);
    if (after === before) continue;
    await writeFile(entry.code, name, after);
    done.push(name);
  }
  return { done };
}

/** Files that hold the plan itself; the ones the planner writes for people (README, AGENTS.md, CLAUDE.md) do not count. */
const isPlanFile = (path: string) => path === "planner.json" || path === "threat-model.json" || path.endsWith(".canvas") || (path.endsWith(".md") && !isGuideFile(path));
const withoutDate = (text = "") => text.replace(/^\s*"exported": .*\n/m, "");

/** What changed in the plan, said briefly, from an import's review. */
function changeText(review: Review): string {
  const parts = [
    review.newSymbols.length && plural("new part", review.newSymbols.length),
    review.changedSymbols.length && plural("changed part", review.changedSymbols.length),
    review.newFeatures.length && plural("new feature", review.newFeatures.length),
    review.changedFeatures.length && plural("changed feature", review.changedFeatures.length),
    review.newScenarios.length && plural("new business scenario", review.newScenarios.length),
    review.changedScenarios.length && plural("changed business scenario", review.changedScenarios.length),
    review.removed.length && `${review.removed.length} gone`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "lines and details";
}

/** The last synchronized plan is the common ancestor for manual edits in the window and folder. */
function folderBase(): Project | null {
  const s = useStore.getState();
  return useExternalReview.getState().base ?? (s.folderSnapshot?.id === s.source?.id ? s.folderSnapshot?.project : null) ?? lastFolderProject;
}
function stageFolderChanges(files: PlanFiles, problems: Problem[], base: Project | null) {
  externalFiles = files;
  useExternalReview.setState({ pending: true, problems, files, base });
  useFolderFiles.setState({ files, unread: problems.map((p) => p.file) });
  status({ state: "error", kind: "review", text: problems.length
    ? "Some folder files need repair. Your edits stay in this window; fix the listed files in your editor and synchronization will retry."
    : "This window and the folder changed the same details. Keep editing, then choose the versions to save in Review folder changes." });
}
function readFolderProject(files: PlanFiles, current: Project) {
  const read = readPlanFiles(files, null);
  const blank: Project = { name: current.name, elements: [], relations: [], views: [], features: [] };
  return { read, ...planImport(blank, read, { mode: "replace", deleteMissing: true }) };
}
function mergedProblems(project: Project) {
  return readPlanFiles(projectFiles(project, today()), null).problems.filter((p) => p.level === "error" || /not found|was skipped|not read/i.test(p.text));
}
export function previewFolderChanges(useDisk: string[] = []): { project: Project; conflicts: FolderConflict[]; problems: Problem[] } | null {
  const state = useExternalReview.getState();
  if (!state.files || state.problems.length) return null;
  const local = useStore.getState().project;
  const disk = readFolderProject(state.files, local).project;
  const result = mergeFolderProjects(state.base, local, disk, useDisk);
  return { ...result, problems: mergedProblems(result.project) };
}
export async function applyFolderChanges(useDisk: string[] = [], keepWindow = false): Promise<boolean> {
  const s = useStore.getState(), dir = folder, staged = externalFiles;
  if (s.viewOnly || !s.source || !dir || !staged || useExternalReview.getState().problems.length) return false;
  try {
    const fresh = await readFolder(dir);
    if (folder !== dir || useStore.getState().source?.id !== s.source.id) return false;
    const paths = new Set([...Object.keys(staged), ...Object.keys(fresh)]);
    if ([...paths].some((p) => isPlanFile(p) && withoutDate(staged[p]) !== withoutDate(fresh[p]))) {
      await takeFromDisk(fresh);
      if (useExternalReview.getState().pending) { useExternalReview.setState({ open: true }); return false; }
      return saveNow();
    }
    const preview = previewFolderChanges(useDisk);
    if (!preview || (!keepWindow && preview.problems.length)) return false;
    const project = keepWindow ? useStore.getState().project : preview.project;
    const disk = readFolderProject(fresh, project).project;
    finishExternalReview();
    quietly(() => {
      useStore.getState().applyFolderProject(project);
      useStore.setState({ dirty: true, folderSnapshot: { id: s.source!.id, project: disk } });
    });
    return saveNow();
  } catch (e) { folderFailure(e, "Could not apply folder changes"); return false; }
}

async function takeFromDisk(files: PlanFiles): Promise<Review | null> {
  const s = useStore.getState();
  const { read, project: disk, review } = readFolderProject(files, s.project);
  const problems = read.problems.filter((p) => p.level === "error" || /not found|was skipped|not read/i.test(p.text));
  const base = folderBase();
  if (problems.length) { stageFolderChanges(files, problems, base); return null; }
  let project = disk;
  if (s.dirty) {
    const result = mergeFolderProjects(base, s.project, disk);
    const invalid = mergedProblems(result.project);
    if (result.conflicts.length || invalid.length) { stageFolderChanges(files, [], base); return null; }
    project = result.project;
  }
  clearExternalReview();
  setDisk(files);
  lastFolderProject = disk;
  setUnread(unreadIn(files, disk));
  const viewId = project.views.some((v) => v.id === s.viewId) ? s.viewId : project.views[0].id;
  const exists = (id: string) => project.elements.some((e) => e.id === id) || isFeatureOrScenario(project, id) || project.relations.some((r) => r.id === id);
  quietly(() => useStore.setState({
    project, viewId, sel: s.sel && exists(s.sel) ? s.sel : null, selection: s.selection.filter(exists),
    ...(s.dirty ? {} : { past: [], future: [] }),
    folderSnapshot: s.source ? { id: s.source.id, project: disk } : null,
    useCase: s.useCase && exists(s.useCase) ? s.useCase : null,
  }));
  // Local edits remain queued. The normal save cycle writes their merged version, without an AI workflow.
  if (s.dirty) return review;
  status({ state: "saved", at: Date.now() });
  const dir = folder;
  if (dir) {
    await waitForWrites();
    running = (async () => {
      if (review.placed) {
        const views = Object.fromEntries(Object.entries(folderFiles(project, dir)).filter(([path]) => path.endsWith(".canvas")));
        await writeFiles(dir, { ...onDisk, ...views }, onDisk);
        setDisk({ ...onDisk, ...views });
      }
      await writeFile(dir, INDEX_FILE, await buildIndex(project, onDisk, dir.name, new Date().toISOString()));
    })().catch(() => undefined).finally(() => { running = null; });
    await running;
  }
  return review;
}

let looking = false;
let candidateStamps = "";
/** Look for changes saved in the folder outside the planner, and take them in while nothing here waits to be saved. */
async function look(): Promise<void> {
  const dir = folder;
  const s = useStore.getState();
  if (!dir || folderId !== s.source?.id || looking || loading || timer || running || (s.dirty && !useExternalReview.getState().pending) || !s.source || document.visibilityState === "hidden") return;
  looking = true;
  try {
    const now = await folderStamps(dir);
    if (dir !== folder) return;
    const touched = new Set([...now].filter(([path, stamp]) => stamps.get(path) !== stamp).map(([path]) => path));
    if (!touched.size && now.size === stamps.size) return;
    lastChange = Date.now();
    const signature = JSON.stringify([...now].sort(([a], [b]) => a.localeCompare(b)));
    if (candidateStamps !== signature) { candidateStamps = signature; return; }
    // Read only the files saved since the last look; the rest are as they were. The first look after opening has
    // nothing to compare with, so it reads the folder whole.
    const files: PlanFiles = stamps.size ? {} : await readFolder(dir);
    if (stamps.size) {
      for (const path of now.keys()) {
        const text = touched.has(path) || !(path in onDisk) ? await readText(dir, path) : onDisk[path];
        if (text !== null) files[path] = text;
      }
    }
    // Something changed here meanwhile: its save goes first, and the next look takes the rest.
    if (dir !== folder || timer || running || (useStore.getState().dirty && !useExternalReview.getState().pending)) return;
    const afterRead = await folderStamps(dir);
    if (JSON.stringify([...afterRead].sort(([a], [b]) => a.localeCompare(b))) !== signature) return;
    stamps = now;
    const changed = Object.keys({ ...files, ...onDisk }).filter((p) => isPlanFile(p) && withoutDate(files[p]) !== withoutDate(onDisk[p]));
    if (!changed.length && !useExternalReview.getState().pending) {
      setDisk(files);
      return;
    }
    const review = await takeFromDisk(files);
    if (!review) return;
    if (useStore.getState().dirty) await saveNow();
    const text = `Loaded what changed in ${dir.name}: ${changeText(review)}.`;
    useFolderLog.setState((l) => ({ changes: [{ at: Date.now(), text }, ...l.changes].slice(0, 30) }));
    toast(text);
  } catch (e) {
    if (folder === dir && useStore.getState().source?.id === s.source.id) folderFailure(e, `Could not check ${dir.name}`);
  } finally {
    looking = false;
  }
}

/**
 * How often the folder is looked at for changes made outside the planner: every 1.5 seconds while files are changing
 * (a coding agent at work, or this window saving), and every 5 seconds once they have rested a minute, so a big plan
 * left open does not keep the disk busy. Coming back to the window looks at once.
 */
export const WATCH_MS = 1500;
const RESTING_MS = 5000;
let lastChange = Date.now();
const lookLater = () => setTimeout(() => void look().finally(lookLater), Date.now() - lastChange > 60_000 ? RESTING_MS : WATCH_MS);
lookLater();
document.addEventListener("visibilitychange", () => void resumeFolder());
window.addEventListener("focus", () => void resumeFolder());
window.addEventListener("online", () => void resumeFolder());

let started = false;
/** Once when the app starts. The browser only asks the user's OK after a click, so this never asks. */
export function reconnectAtStart() {
  if (started) return;
  started = true;
  void reconnect(false);
}

/**
 * Get the open project's folder back: at start, and when the user clicks Reconnect. Changes made here while the
 * folder was away are written to it; otherwise the files win, so edits made outside the planner (in an editor,
 * with Git, by Claude) show up.
 */
export async function reconnect(ask: boolean): Promise<void> {
  if (!(await recoverConnection(ask))) return;
  if (useStore.getState().dirty) await saveNow();
}

/** Serialize restoration; a user click can still request access after a silent attempt finishes. */
async function recoverConnection(ask: boolean): Promise<boolean> {
  const id = useStore.getState().source?.id;
  if (!id) { status({ state: "none" }); return false; }
  const existing = connection;
  if (existing?.id === id) {
    const restored = await existing.promise;
    if (ask && !existing.ask && !restored && useStore.getState().source?.id === id) return recoverConnection(true);
    return restored;
  }
  const pending = { id, ask, promise: restoreConnection(ask) };
  connection = pending;
  try { return await pending.promise; }
  finally { if (connection === pending) connection = null; }
}

async function restoreConnection(ask: boolean): Promise<boolean> {
  const s = useStore.getState();
  const source = s.source;
  if (!source) return false;
  const current = () => useStore.getState().source?.id === source.id;
  status({ state: "connecting" });
  try {
    // An open folder remains usable when IndexedDB is temporarily unavailable. Never replace its live baseline
    // with a freshly deserialized handle just because a save needs retrying.
    const active = folderId === source.id ? folder : null;
    const entry = active ? folderEntry ?? { id: source.id, name: s.project.name, info: s.project.info, folder: active.name, handle: active, opened: Date.now() }
      : await getProject(source.id);
    if (!current()) return false;
    if (!entry) {
      status({ state: "error", kind: "registry", text: "The remembered folder handle is missing. Use Locate folder to reconnect the original project folder. Your working plan is kept open." });
      return false;
    }
    if (!(await mayWrite(entry.handle, ask))) {
      if (current()) {
        status({ state: "reconnect", text: `The browser needs permission to save in ${entry.folder}. Click Allow folder access. If offered, choose access on every visit to keep it connected after restarting.` });
        scheduleRecovery();
      }
      return false;
    }
    if (!current()) return false;
    const files = await readFolder(entry.handle);
    if (!current()) return false;
    let dirty = useStore.getState().dirty;
    const blank: Project = { name: entry.folder, elements: [], relations: [], views: [], features: [] };
    const connected = folder === entry.handle && folderId === source.id;
    const previous = onDisk;
    const owned = new Set([...ownFiles(files), ...ownFiles(connected ? previous : projectFiles(s.project, today()))]);
    const mine = connected ? previous : projectFiles(s.project, today());
    const externalChanged = [...owned].some((p) => isPlanFile(p) && withoutDate(files[p]) !== withoutDate(mine[p]) && (!connected || !attemptedFiles || withoutDate(files[p]) !== withoutDate(attemptedFiles[p])));
    const lastValid = (s.folderSnapshot?.id === source.id ? s.folderSnapshot.project : null) ?? (connected ? lastFolderProject : null);
    useFolder(entry.handle, connected && dirty ? previous : files, lastValid ?? (dirty ? planImport(blank, readPlanFiles(files, null), { mode: "replace", deleteMissing: true }).project : s.project), source.id);
    if (dirty && !lastValid) lastFolderProject = null;
    folderEntry = { ...entry, opened: Date.now() };
    let warning = "";
    try { await putProject(folderEntry); }
    catch (e) { warning = `Folder connected, but the recent-project list could not be updated: ${(e as Error).message}. Retry saving to remember it.`; }
    if (!current()) return false;
    dirty ||= useStore.getState().dirty;
    if (dirty) {
      if (useExternalReview.getState().pending || externalChanged) {
        await takeFromDisk(files); return !useExternalReview.getState().pending;
      }
      return true;
    }
    const currentFiles = projectFiles(s.project, today());
    const paths = new Set([...Object.keys(currentFiles), ...ownFiles(files)]);
    const same = [...paths].every((p) => withoutDate(currentFiles[p]) === withoutDate(files[p]));
    if (!same) {
      const review = await takeFromDisk(files);
      if (!current()) return false;
      if (review) toast(`Loaded the changes made in ${entry.folder}: ${changeText(review)}.`);
    }
    if (useExternalReview.getState().pending) return false;
    void refreshGuides(entry.handle, useStore.getState().project).catch(() => undefined);
    cancelRecovery();
    status({ state: "saved", at: Date.now(), ...(warning ? { warning } : {}) });
    return true;
  } catch (e) {
    if (current()) folderFailure(e, `Could not reconnect ${source.folder}`);
    return false;
  }
}

/** Resume automatically after focus, permission changes, or temporary disk failures. Never asks for permission. */
export async function resumeFolder(): Promise<void> {
  if (document.visibilityState === "hidden" || !useStore.getState().source || loading || running) return;
  if (useExternalReview.getState().pending) { await look(); return; }
  const state = useSave.getState().state;
  if (!folder || folderId !== useStore.getState().source?.id || state === "error" || state === "reconnect" || state === "none") await reconnect(false);
  else if (useStore.getState().dirty) await saveNow();
  await look();
}

/** Recover a lost or moved handle by choosing the original folder, without creating another project. */
export async function locateProjectFolder(): Promise<void> {
  const source = useStore.getState().source;
  if (!source) return;
  try {
    // Keep the picker in the click handler, before any registry reads can lose browser user activation.
    const picked = await pickFolder();
    if (!picked || useStore.getState().source?.id !== source.id) return;
    const dir = await planFolderIn(picked) ?? picked;
    const files = await readFolder(dir);
    if (useStore.getState().source?.id !== source.id) return;
    const read = readPlanFiles(files, null);
    if (!files["planner.json"] || read.problems.some((p) => p.level === "error")) throw new Error("Choose the original project folder containing a valid planner.json and its plan files");
    const same = folderId === source.id && folder ? await folder.isSameEntry(dir).catch(() => false) : false;
    if (!same && read.name !== useStore.getState().project.name) throw new Error(`That folder contains ${read.name || "another project"}. Choose the folder for ${useStore.getState().project.name}`);
    const entry: ProjectEntry = { id: source.id, name: useStore.getState().project.name, info: useStore.getState().project.info, folder: dir.name, handle: dir, opened: Date.now(), ...(same && folderEntry?.code ? { code: folderEntry.code } : {}) };
    // Keep the prior disk baseline when this is the same folder. Unknown locations still go through conflict review.
    const previous = folderId === source.id ? folder : null;
    folder = dir; folderId = source.id; folderEntry = entry;
    if (!same || !previous) { setDisk({}); lastFolderProject = null; attemptedFiles = null; }
    quietly(() => useStore.setState({ source: { id: source.id, folder: dir.name } }));
    retainFolderStorage();
    await reconnect(true);
  } catch (e) { folderFailure(e, `Could not locate ${source.folder}`); }
}

/** Markdown operations share the planner's connection and write queue. */
export const useMarkdownOperation = create<{ busy: boolean }>(() => ({ busy: false }));

export async function refreshMarkdownFiles(): Promise<void> {
  if (useMarkdownOperation.getState().busy) return;
  const id = useStore.getState().source?.id;
  if (!id) return;
  if (!folder || folderId !== id) await reconnect(false);
  const dir = folder;
  if (!dir || folderId !== id) throw new Error("Reconnect the project folder to read its files.");
  await waitForWrites();
  if (useStore.getState().dirty && !(await saveNow())) throw new Error("Save or reconnect the project folder before refreshing files.");
  const [directories, files] = await Promise.all([markdownDirectories(dir), readFolder(dir)]);
  if (folder !== dir || useStore.getState().source?.id !== id || running) return;
  useFolderFiles.setState({ directories });
  const changed = Object.keys({ ...files, ...onDisk }).some((p) => isPlanFile(p) && withoutDate(files[p]) !== withoutDate(onDisk[p]));
  if (changed || useExternalReview.getState().pending) await takeFromDisk(files);
  else setDisk(files);
}

type MarkdownChange = { kind: "save" | "create" | "delete"; path: string; text?: string; base?: string }
  | { kind: "folder" | "delete-folder"; path: string };

/** Explicit saves use optimistic text checks; an editor's newer version is never silently replaced. */
export async function changeMarkdown(change: MarkdownChange): Promise<void> {
  if (useMarkdownOperation.getState().busy) throw new Error("Wait for the current file operation to finish.");
  const start = useStore.getState();
  if (start.viewOnly) throw new Error("Switch to Edit to change files.");
  if (!start.source) throw new Error("Save this project to a folder before creating or changing Markdown files.");
  const id = start.source.id;
  const isFolder = change.kind === "folder" || change.kind === "delete-folder";
  const path = markdownPath(change.path, isFolder ? "folder" : "file");
  if (!isFolder && generatedMarkdown(path)) throw new Error("This file is generated by the planner. Edit the project details and records that it describes.");
  if (change.kind === "create" && path.toLowerCase() === "security.md") throw new Error("security.md is reserved for the security plan. Use docs/security.md for a free-form note.");
  const current = () => {
    const state = useStore.getState();
    if (state.source?.id !== id || state.viewOnly) throw new Error("The project or editing mode changed. Your draft is kept.");
    return state;
  };
  useMarkdownOperation.setState({ busy: true });
  try {
    // A broken external record is precisely the file its owner needs to repair here. Save only that validated
    // text, then reevaluate the folder; never use the last valid plan to overwrite the rest of an invalid batch.
    const review = useExternalReview.getState();
    const repairing = change.kind === "save" && review.pending && review.problems.some((p) => p.file === path);
    if (repairing && change.kind === "save") {
      await waitForWrites();
      const dir = folder;
      if (!dir || folderId !== id || !(await mayWrite(dir, false))) throw new Error("Reconnect the project folder before repairing this file. Your draft is kept.");
      const fresh = await readFolder(dir);
      current();
      if (fresh[path] === undefined || fresh[path] !== change.base) throw new Error("This file changed or was deleted since you opened it. Your draft is kept; reload to review the current version.");
      previewMarkdownSave(current().project, path, change.text ?? "");
      running = writeFile(dir, path, change.text ?? "", change.base).finally(() => { running = null; });
      await running;
      current();
      await takeFromDisk(await readFolder(dir));
      const live = current();
      const drafts = { ...live.markdownDrafts };
      if (drafts[path]?.text === change.text) delete drafts[path];
      useStore.setState({ markdownDrafts: drafts });
      if (!useExternalReview.getState().pending && live.dirty) await saveNow();
      return;
    }
    if (!(await saveNow())) throw new Error("The folder could not be synchronized. Reconnect it or resolve the folder changes, then retry. Your draft is kept.");
    const dir = folder;
    if (!dir || folderId !== id) throw new Error("Reconnect the project folder and try again.");
    current();
    const fresh = await readFolder(dir);
    current();
    const changed = Object.keys({ ...fresh, ...onDisk }).some((p) => isPlanFile(p) && withoutDate(fresh[p]) !== withoutDate(onDisk[p]));
    if (changed) await takeFromDisk(fresh);
    else setDisk(fresh);
    if (useExternalReview.getState().pending) throw new Error("Review the folder changes before changing this file. Your draft is kept.");
    if (change.kind === "save" || change.kind === "delete") {
      if (fresh[path] === undefined || fresh[path] !== change.base) throw new Error("This file changed or was deleted since you opened it. Your draft is kept. Reload the file to review the current version, or copy your draft into a new note.");
    }
    if ((change.kind === "create" || change.kind === "folder") && await markdownEntryExists(dir, path)) throw new Error("That name already exists. Choose another name.");
    const state = current();
    let next: Project | null = null;
    const text = "text" in change ? change.kind === "create" ? newMarkdownNote(path, change.text ?? "") : change.text ?? "" : "";
    if (change.kind === "save" || change.kind === "create") next = previewMarkdownSave(state.project, path, text);
    if (change.kind === "delete") next = previewMarkdownDelete(state.project, path, fresh[path]).project;
    if (next) {
      current().applyFolderProject(next);
      if (!(await saveNow())) throw new Error("The plan has been updated in this window, but its folder save failed. Your draft is kept. Retry saving.");
    } else {
      // Holding `running` makes autosave and the external watcher wait for a direct note/folder write.
      status({ state: "saving" });
      running = (async () => {
        if (change.kind === "folder") await createMarkdownDirectory(dir, path);
        else if (change.kind === "delete-folder" || change.kind === "delete") await removeMarkdownEntry(dir, path);
        else if (change.kind === "save" || change.kind === "create") await writeFile(dir, path, text, fresh[path] ?? null);
        current();
        const files = { ...onDisk };
        if (change.kind === "delete") delete files[path];
        else if (change.kind === "save" || change.kind === "create") files[path] = text;
        setDisk(files);
        const warnings = await saveExtras(dir, current().project, files, id);
        status({ state: "saved", at: Date.now(), ...(warnings.length ? { warning: warnings.join('; ') } : {}) });
      })().catch((e) => { folderFailure(e, `Could not change ${path}`); throw e; }).finally(() => { running = null; });
      await running;
    }
    const live = current();
    const drafts = { ...live.markdownDrafts };
    if (change.kind === "delete" || (change.kind === "save" && drafts[path]?.text === change.text)) delete drafts[path];
    // A plan edit can change its canonical path (for example when changing ownership).
    const all = markdownFiles(live.project, onDisk);
    useStore.setState({ markdownDrafts: drafts, ...(isFolder ? {} : { markdownPath: path in all ? path : Object.keys(all)[0] ?? null }) });
    const directories = await markdownDirectories(dir);
    if (folder === dir && useStore.getState().source?.id === id) useFolderFiles.setState({ directories });
  } finally { useMarkdownOperation.setState({ busy: false }); }
}
