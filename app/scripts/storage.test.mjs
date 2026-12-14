// Real project/store/import code against an in-memory File System Access API. Only IndexedDB's registry and the
// derived SQLite index are substituted; no user's folders, browser profile or saved projects are accessed.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

// The production folder watcher runs for a window's lifetime. Clear its timers when this isolated test window ends.
const timers = new Set();
const nativeSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (callback, delay, ...args) => {
  const timer = nativeSetTimeout(callback, delay, ...args);
  timers.add(timer);
  return timer;
};

const memory = new Map();
let blockedStorage = false;
globalThis.localStorage = {
  getItem: (key) => { if (blockedStorage) throw new Error("Storage blocked"); return memory.get(key) ?? null; },
  setItem: (key, value) => { if (blockedStorage) throw new Error("Storage full"); memory.set(key, value); },
  removeItem: (key) => memory.delete(key),
};
const events = new Map();
globalThis.window = { addEventListener(name, callback) { events.set(name, [...(events.get(name) ?? []), callback]); } };
globalThis.document = { addEventListener() {}, visibilityState: "hidden" };
globalThis.__plannerRegistry = new Map();
globalThis.__indexHook = null;
globalThis.__registryReadError = false;
globalThis.__registryWriteError = false;
globalThis.__registryGetHook = null;
globalThis.__registryPutHook = null;

const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  cacheDir: fileURLToPath(new URL("../node_modules/.vite-tests/storage/", import.meta.url)),
  server: { middlewareMode: true, watch: null, ws: false }, appType: "custom",
  plugins: [{
    name: "memory-project-dependencies", enforce: "pre",
    load(id) {
      if (id.replaceAll("\\", "/").endsWith("/src/storage/registry.ts")) return `
        const entries = globalThis.__plannerRegistry;
        export const getProject = async (id) => { await globalThis.__registryGetHook?.(); if(globalThis.__registryReadError) throw new Error('Project list unavailable'); return entries.get(id); };
        export const listProjects = async () => [...entries.values()];
        export const putProject = async (entry) => { await globalThis.__registryPutHook?.(entry); if(globalThis.__registryWriteError) throw new Error('Project list unavailable'); entries.set(entry.id, entry); };
        export const forgetProject = async (id) => { entries.delete(id); };
        export const updateEntry = async (id, patch) => { if (entries.has(id)) entries.set(id, {...entries.get(id), ...patch}); };
        export const findByFolder = async (dir) => [...entries.values()].find((entry) => entry.handle === dir);
      `;
      if (id.replaceAll("\\", "/").endsWith("/src/storage/sqliteIndex.ts")) return `
        export const INDEX_FILE = '.planner/index.sqlite';
        export async function buildIndex(project, files) {
          await globalThis.__indexHook?.(project, files);
          return new Uint8Array([1, 2, 3]);
        }
      `;
    },
  }],
});
const { useStore } = await server.ssrLoadModule("/src/store/useStore.ts");
const projects = await server.ssrLoadModule("/src/storage/projects.ts");
const fs = await server.ssrLoadModule("/src/storage/folder.ts");
const { flushWindowState, useWindowSave } = await server.ssrLoadModule("/src/storage/windowState.ts");
const { projectFiles, readPlanFiles } = await server.ssrLoadModule("/src/model/files.ts");
const { planImport } = await server.ssrLoadModule("/src/model/importPlan.ts");
const { mergeFolderProjects } = await server.ssrLoadModule("/src/model/folderMerge.ts");
const { zipFolder, unzipPlan } = await server.ssrLoadModule("/src/components/ai/zip.ts");
const { SAMPLE_PROJECTS, copySample, isUnchangedSample } = await server.ssrLoadModule("/src/model/samples.ts");
const markdown = await server.ssrLoadModule("/src/model/markdownWorkspace.ts");
const { folderTree } = await server.ssrLoadModule("/src/model/folderTree.ts");
const state = () => useStore.getState();
const info = { description: "Regression project", kind: "Web app", stack: "TypeScript", created: "2026-10-22" };
const makeProject = (name) => ({
  name, info: { ...info },
  elements: [{ id: "SVC-01", type: "service", name: "Service", slug: "service", props: [], body: "## Notes\nOriginal\n" }],
  relations: [], features: [],
  views: [{ id: "overview", name: "Overview", level: "system", frames: [], items: [{ id: "SVC-01", x: 20, y: 40 }] }],
});
function notFound() { const error = new Error("Not found"); error.name = "NotFoundError"; return error; }

class Directory {
  constructor(name, controls = {}, path = name) {
    this.name = name; this.kind = "directory"; this.controls = controls; this.path = path; this.children = new Map();
  }
  async queryPermission() { return this.controls.permission ?? "granted"; }
  async requestPermission() { this.controls.requests = (this.controls.requests ?? 0) + 1; if (this.controls.grantOnRequest) this.controls.permission = 'granted'; return this.queryPermission(); }
  async isSameEntry(dir) { return dir === this; }
  async *keys() { yield* this.children.keys(); }
  async *entries() {
    if (this.controls.readError) throw this.controls.readError;
    await this.controls.onRead?.();
    for (const [name, entry] of this.children) yield [name, entry.kind === "directory" ? entry : await this.getFileHandle(name)];
  }
  async getDirectoryHandle(name, options = {}) {
    if (!this.children.has(name)) {
      if (!options.create) throw notFound();
      this.children.set(name, new Directory(name, this.controls, `${this.path}/${name}`));
    }
    const dir = this.children.get(name);
    if (dir.kind !== "directory") throw new Error("Not a directory");
    return dir;
  }
  async getFileHandle(name, options = {}) {
    if (!this.children.has(name)) {
      if (!options.create) throw notFound();
      this.children.set(name, { kind: "file", name, data: "", modified: 1 });
    }
    const entry = this.children.get(name);
    const path = `${this.path}/${name}`;
    return {
      kind: "file", name,
      getFile: async () => ({
        size: typeof entry.data === "string" ? new TextEncoder().encode(entry.data).length : entry.data.length,
        lastModified: entry.modified, text: async () => String(entry.data),
      }),
      createWritable: async () => {
        if (this.controls.failWrite?.(path)) throw new Error(`Write denied: ${path}`);
        let next;
        return {
          write: async (data) => { if(this.controls.streamError) throw this.controls.streamError; await this.controls.onWrite?.(path); next = data; },
          close: async () => { entry.data = next; entry.modified++; },
          abort: async () => { this.controls.aborted = (this.controls.aborted ?? 0) + 1; },
        };
      },
    };
  }
  async removeEntry(name) {
    if (this.controls.failDelete?.(`${this.path}/${name}`)) throw new Error(`Delete denied: ${name}`);
    const entry = this.children.get(name);
    if (!entry) throw notFound();
    if (entry.kind === "directory" && entry.children.size) throw new Error("Directory not empty");
    this.children.delete(name);
  }
}

let parent;
beforeEach(async () => {
  blockedStorage = false;
  globalThis.__indexHook = null;
  globalThis.__registryReadError = false;
  globalThis.__registryWriteError = false;
  globalThis.__registryGetHook = null;
  globalThis.__registryPutHook = null;
  state().loadProject(makeProject("Window project"), null);
  await projects.saveNow(); // drain any previous autosave before resetting its dependencies
  await projects.openSample(); // release the previous folder handle, just as a real window switch does
  state().loadProject(makeProject("Window project"), null);
  flushWindowState();
  parent = new Directory("Projects");
  globalThis.__plannerRegistry.clear();
  projects.useSave.setState({ state: "none" }, true);
  window.showDirectoryPicker = async () => parent;
});
after(async () => {
  blockedStorage = false;
  state().loadProject(makeProject("End"), null);
  await projects.saveNow();
  await server.close();
  for (const timer of timers) clearTimeout(timer);
  globalThis.setTimeout = nativeSetTimeout;
});

async function savedProject(name = "Plan A") {
  const p = makeProject(name);
  state().loadProject(p, null);
  await projects.createProject({ name, info, parent, current: p });
  return parent.getDirectoryHandle(name);
}

test('oversized external files preserve the last valid working plan and block saving', async () => {
  const dir = await savedProject();
  const before = structuredClone(state().project);
  await fs.writeFile(dir, 'notes/large.md', 'x'.repeat(4_000_000));
  assert.equal(await projects.saveNow(), false);
  assert.deepEqual(state().project, before);
  assert.match(projects.useSave.getState().text, /large.md.*4 MB/);
});

test('index inventory follows note create edit delete and subsequent plan saves', async () => {
  await savedProject();
  let indexed;
  globalThis.__indexHook = (_project, files) => { indexed = structuredClone(files); };
  await projects.changeMarkdown({ kind: 'create', path: 'docs/test.md', text: 'First' });
  assert.equal(indexed['docs/test.md'], 'First');
  await projects.changeMarkdown({ kind: 'save', path: 'docs/test.md', base: 'First', text: 'Second' });
  assert.equal(indexed['docs/test.md'], 'Second');
  state().updateElement('SVC-01', { sub: 'Plan edit' });
  await projects.saveNow();
  assert.equal(indexed['docs/test.md'], 'Second');
  await projects.changeMarkdown({ kind: 'delete', path: 'docs/test.md', base: 'Second' });
  assert.equal(indexed['docs/test.md'], undefined);
});

test('concurrent edits during a staged write are kept and reported', async () => {
  const dir = new Directory('Race');
  await fs.writeFile(dir, 'notes/a.md', 'Before');
  dir.controls.onWrite = async path => {
    if (path.endsWith('/a.md')) {
      dir.controls.onWrite = null;
      await fs.writeFile(dir, 'notes/a.md', 'External edit');
    }
  };
  await assert.rejects(fs.writeFiles(dir, { 'notes/a.md': 'Local edit' }, { 'notes/a.md': 'Before' }), /changed in another editor/);
  assert.equal(await fs.readText(dir, 'notes/a.md'), 'External edit');
});

test('interrupted batches retain a rollback journal and recovery rejects newer work', async () => {
  const dir = new Directory('Interrupted');
  await fs.writeFile(dir, 'docs/a.md', 'Before A');
  await fs.writeFile(dir, 'docs/b.md', 'Before B');
  dir.controls.failWrite = path => path.endsWith('/b.md');
  await assert.rejects(fs.writeFiles(dir, { 'docs/a.md': 'After A', 'docs/b.md': 'After B' }, { 'docs/a.md': 'Before A', 'docs/b.md': 'Before B' }));
  dir.controls.failWrite = null;
  const journal = await fs.readSaveJournal(dir);
  await fs.restoreSaveJournal(dir, journal);
  assert.equal(await fs.readText(dir, 'docs/a.md'), 'Before A');
  assert.equal(await fs.readText(dir, 'docs/b.md'), 'Before B');
  await fs.writeFile(dir, 'docs/a.md', 'New external work');
  await assert.rejects(fs.restoreSaveJournal(dir, journal), /newer changes/);
});

test("creating a window project saves pending folder changes before switching", async () => {
  const dir = await savedProject();
  state().updateElement("SVC-01", { body: "Latest notes before creating a blank plan" });
  await projects.createWindowProject("  Blank plan  ", { ...info, code: ".." });
  assert.equal(state().source, null);
  assert.equal(state().project.name, "Blank plan");
  assert.equal(state().project.elements.length, 0);
  assert.equal(state().project.views.length, 1);
  assert.equal(state().project.info.code, undefined);
  assert.ok((await fs.readFolder(dir))["services/service.md"].includes("Latest notes"));
});

test("a failed folder save blocks creating a window project", async () => {
  const dir = await savedProject();
  dir.controls.failWrite = () => true;
  state().updateElement("SVC-01", { body: "Do not replace this work" });
  const original = state().project;
  await assert.rejects(projects.createWindowProject("Other", info), /Save the current/);
  assert.equal(state().project, original);
  assert.ok(state().source);
});

test("a failed window snapshot blocks a new window project and sample switch", async () => {
  blockedStorage = true;
  state().updateElement("SVC-01", { body: "Latest unsaved draft" });
  const original = state().project;
  await assert.rejects(projects.createWindowProject("Other", info), /Save the current/);
  assert.equal(await projects.openSample("itsm"), false);
  assert.equal(state().project, original);
});

test("blank project names are rejected before creating folders or replacing state", async () => {
  const original = state().project;
  await assert.rejects(projects.createProject({ name: "  ", info, parent }), /Enter a project name/);
  await assert.rejects(projects.createWindowProject("  ", info), /Enter a project name/);
  assert.equal(parent.children.size, 0);
  assert.equal(state().project, original);
});

test("folder lookup failures are not treated as a missing destination", async () => {
  let creates = 0;
  const unavailable = { name: "Locked", async getDirectoryHandle(name, options) {
    if (options?.create) creates++;
    const error = new Error("Folder permission denied"); error.name = "NotAllowedError"; throw error;
  } };
  const original = state().project;
  await assert.rejects(projects.createProject({ name: "New", info, parent: unavailable }), /permission denied/);
  assert.equal(creates, 0);
  assert.equal(state().project, original);
});

test("every registered sample has a unique ID, independent copies and valid file round trips", () => {
  assert.ok(SAMPLE_PROJECTS.length > 0);
  assert.equal(new Set(SAMPLE_PROJECTS.map((sample) => sample.id)).size, SAMPLE_PROJECTS.length);
  for (const sample of SAMPLE_PROJECTS) {
    const copy = copySample(sample.id);
    assert.ok(isUnchangedSample(copy));
    copy.elements[0].body += "\nManual sample edits";
    assert.equal(isUnchangedSample(copy), false);
    assert.notEqual(copy.elements[0].body, copySample(sample.id).elements[0].body);
    const parsed = readPlanFiles(projectFiles(copySample(sample.id), "test"), null);
    assert.deepEqual(parsed.problems.filter((problem) => problem.level === "error"), []);
    assert.equal(parsed.elements.length, sample.project.elements.length);
  }
});

test("sample selection rejects an unknown ID without changing the current plan", async () => {
  const original = state().project;
  await assert.rejects(projects.openSample("missing-sample"), /no longer available/);
  assert.equal(state().project, original);
});

test("opening a sample again produces a fresh copy and protects its bundled data", async () => {
  assert.equal(await projects.openSample("itsm"), true);
  state().updateElement(state().project.elements[0].id, { body: "Edited example" });
  assert.equal(await projects.openSample("itsm"), true);
  assert.ok(isUnchangedSample(state().project));
  assert.notEqual(state().project, SAMPLE_PROJECTS[0].project);
});

test("a removed recent-project ID reports the missing entry without replacing the plan", async () => {
  const original = state().project;
  await assert.rejects(projects.openListed("removed"), /no longer in Recent projects/);
  assert.equal(state().project, original);
});

test("permission errors deleting files reject instead of reporting a successful removal", async () => {
  const dir = await savedProject();
  const before = await fs.readFolder(dir);
  dir.controls.failDelete = (path) => path.endsWith("services/service.md");
  const next = { ...before };
  delete next["services/service.md"];
  await assert.rejects(fs.writeFiles(dir, next, before), /Delete denied/);
  assert.ok((await fs.readFolder(dir))["services/service.md"]);
});

test("already-absent files are harmless and are not counted as removed again", async () => {
  const dir = new Directory("Empty");
  assert.deepEqual(await fs.writeFiles(dir, {}, { "services/gone.md": "---\nid: SVC-01\n---\n" }), { written: 0, removed: 0 });
});

test("a failed save prevents switching to the sample and preserves the working copy", async () => {
  await savedProject();
  state().updateElement("SVC-01", { body: "Unsaved changes" });
  parent.controls.failWrite = () => true;
  const working = state().project;
  await projects.openSample();
  assert.equal(state().project, working);
  assert.equal(state().source.folder, "Plan A");
  assert.equal(state().dirty, true);
  assert.equal(projects.useSave.getState().state, "error");
});

test("a failed save prevents creating a different project", async () => {
  await savedProject();
  state().updateElement("SVC-01", { body: "Unsaved changes" });
  parent.controls.failWrite = () => true;
  await assert.rejects(projects.createProject({ name: "Plan B", info, parent }), /must be saved/);
  assert.equal(state().project.name, "Plan A");
  assert.equal(parent.children.has("Plan B"), false);
});

test("a failed save prevents opening another project folder", async () => {
  await savedProject();
  const other = new Directory("Other");
  await fs.writeFiles(other, projectFiles(makeProject("Plan B"), "2026-10-22"), {});
  window.showDirectoryPicker = async () => other;
  state().updateElement("SVC-01", { body: "Unsaved changes" });
  parent.controls.failWrite = () => true;
  await projects.openProjectFolder();
  assert.equal(state().project.name, "Plan A");
  assert.equal(state().project.elements[0].body, "Unsaved changes");
});

test("updating folder files stops after a failed save instead of importing over unsaved edits", async () => {
  await savedProject();
  state().updateElement("SVC-01", { body: "Unsaved changes" });
  parent.controls.failWrite = () => true;
  await projects.updateFolderFiles();
  assert.equal(state().project.elements[0].body, "Unsaved changes");
  assert.equal(state().dirty, true);
});

test("reconnecting an unavailable folder never discards dirty edits", async () => {
  useStore.setState({ source: { id: "offline", folder: "Offline" }, dirty: true });
  const working = state().project;
  await projects.reconnect(false);
  await projects.openSample();
  assert.equal(state().project, working);
  assert.equal(state().dirty, true);
});

test("saving a copy to a working folder recovers edits when the original save fails", async () => {
  const original = await savedProject();
  state().updateElement("SVC-01", { body: "Recovered changes" });
  parent.controls.failWrite = (path) => path.includes("/Plan A/");
  assert.equal(await projects.saveNow(), false);
  await projects.createProject({ name: "Recovered", info, parent, current: state().project });
  assert.equal(state().source.folder, "Recovered");
  assert.equal(state().dirty, false);
  assert.match((await fs.readFolder(await parent.getDirectoryHandle("Recovered")))["services/service.md"], /Recovered changes/);
  assert.match((await fs.readFolder(original))["services/service.md"], /Original/);
});

test("retrying a failed deletion saves it correctly without resurrecting the removed element", async () => {
  const dir = await savedProject();
  state().deleteElement("SVC-01");
  parent.controls.failDelete = (path) => path.endsWith("services/service.md");
  assert.equal(await projects.saveNow(), false);
  assert.equal(state().dirty, true);
  assert.equal(state().project.elements.length, 0);
  parent.controls.failDelete = null;
  assert.equal(await projects.saveNow(), true);
  assert.equal((await fs.readFolder(dir))["services/service.md"], undefined);
  await projects.reconnect(false);
  assert.equal(state().project.elements.length, 0);
});

test("edits arriving during a save are written before a project switch completes", async () => {
  const dir = await savedProject();
  state().updateElement("SVC-01", { body: "First edit" });
  let changed = false;
  parent.controls.onWrite = (path) => {
    if (!changed && path.endsWith("services/service.md")) {
      changed = true;
      state().updateElement("SVC-01", { body: "Edit during save" });
    }
  };
  await projects.openSample();
  assert.equal(state().source, null);
  assert.match((await fs.readFolder(dir))["services/service.md"], /Edit during save/);
});

test("create, edit, save and reopen preserve the complete current project", async () => {
  const dir = await savedProject();
  state().updateElement("SVC-01", { body: "Saved changes" });
  assert.equal(await projects.saveNow(), true);
  const id = state().source.id;
  const expected = state().project;
  await projects.openSample();
  await projects.openListed(id);
  assert.equal(state().project.name, expected.name);
  assert.equal(state().project.elements[0].body.trim(), "Saved changes");
  assert.equal(state().dirty, false);
  assert.ok((await fs.readFolder(dir))["planner.json"]);
});

test("external file edits reload through reconnect without rewriting their notes", async () => {
  const dir = await savedProject();
  const files = await fs.readFolder(dir);
  await fs.writeFile(dir, "services/service.md", files["services/service.md"].replace("Original", "Changed by agent"));
  await projects.reconnect(false);
  assert.match(state().project.elements[0].body, /Changed by agent/);
  assert.match((await fs.readFolder(dir))["services/service.md"], /Changed by agent/);
});

test("invalid agent writes preserve the working plan and undo history and pause folder writes", async () => {
  const dir = await savedProject();
  state().updateElement("SVC-01", { body: "Last valid work" }); await projects.saveNow();
  const before = structuredClone(state().project), history = state().past.length;
  await fs.writeFile(dir, "services/service.md", "---\nid: SVC-01\ntype: [broken\n---\n");
  await projects.reconnect(true);
  assert.deepEqual(state().project, before); assert.equal(state().past.length, history);
  assert.equal(projects.useExternalReview.getState().pending, true);
  assert.ok(projects.useExternalReview.getState().problems.length);
  assert.equal(await projects.saveNow(), false);
  assert.ok((await fs.readText(dir, "services/service.md")).includes("[broken"));
});

test("a repaired agent batch reloads when there are no local changes", async () => {
  const dir = await savedProject(); const original = (await fs.readFolder(dir))["services/service.md"];
  await fs.writeFile(dir, "services/service.md", "partial write"); await projects.reconnect(true);
  assert.equal(projects.useExternalReview.getState().pending, true);
  await fs.writeFile(dir, "services/service.md", original.replace("Original", "Agent repaired")); await projects.reconnect(true);
  assert.equal(projects.useExternalReview.getState().pending, false);
  assert.ok(state().project.elements[0].body.includes("Agent repaired"));
});

test("local edits during an invalid agent batch survive repair and require conflict review", async () => {
  const dir = await savedProject(); const original = (await fs.readFolder(dir))["services/service.md"];
  await fs.writeFile(dir, "services/service.md", "partial write"); await projects.reconnect(true);
  state().updateElement("SVC-01", { body: "My local edits" }); assert.equal(await projects.saveNow(), false);
  await fs.writeFile(dir, "services/service.md", original.replace("Original", "Agent edits")); await projects.reconnect(true);
  assert.equal(state().project.elements[0].body, "My local edits");
  assert.equal(projects.useExternalReview.getState().pending, true); assert.deepEqual(projects.useExternalReview.getState().problems, []);
  projects.reviewExternalChanges(); assert.equal(projects.useExternalReview.getState().open, true); assert.equal(state().aiImport, null); assert.equal(state().activity, "explorer");
  assert.equal(await projects.applyFolderChanges(), true);
  assert.ok((await fs.readText(dir, "services/service.md")).includes("My local edits"));
});

test("AI baselines and pending answers persist and are cleared on switching projects", () => {
  const baseline = { at: 1, documents: { "id:SVC-01": { path: "services/service.md", hash: "test" } } };
  useStore.setState({ aiBaseline: baseline }); state().setAiImport({ fileName: "answer", files: { "planner.json": "{}" } });
  flushWindowState(); const value = JSON.parse(memory.get("nex6one-planner/project"));
  assert.deepEqual(value.state.aiBaseline, baseline); assert.equal(value.state.aiImport.fileName, "answer");
  state().loadProject(makeProject("Next"), null); assert.equal(state().aiBaseline, null); assert.equal(state().aiImport, null);
});

test("saving before the next poll cannot overwrite unseen agent changes", async () => {
  const dir = await savedProject(); const before = (await fs.readFolder(dir))["services/service.md"];
  state().updateElement("SVC-01", { body: "My local work" });
  await fs.writeFile(dir, "services/service.md", before.replace("Original", "Unseen agent work"));
  assert.equal(await projects.saveNow(), false);
  assert.equal(state().project.elements[0].body, "My local work");
  assert.ok((await fs.readText(dir, "services/service.md")).includes("Unseen agent work"));
  assert.equal(projects.useExternalReview.getState().pending, true);
});

test("manual reconnect cannot overwrite concurrent agent changes", async () => {
  const dir = await savedProject(); const before = (await fs.readFolder(dir))["services/service.md"];
  state().updateElement("SVC-01", { body: "My local work" });
  await fs.writeFile(dir, "services/service.md", before.replace("Original", "Agent work"));
  await projects.reconnect(true);
  assert.equal(state().project.elements[0].body, "My local work");
  assert.ok((await fs.readText(dir, "services/service.md")).includes("Agent work"));
  assert.equal(projects.useExternalReview.getState().pending, true);
});

test("updating folder files and opening another invalid folder cannot erase the current plan", async () => {
  const dir = await savedProject(); const before = structuredClone(state().project);
  await fs.writeFile(dir, "services/service.md", "partial agent write");
  await projects.updateFolderFiles(); assert.deepEqual(state().project, before);
  assert.equal(await fs.readText(dir, "services/service.md"), "partial agent write");
  projects.finishExternalReview(); await projects.saveNow();
  const bad = await parent.getDirectoryHandle("Broken", { create: true });
  await fs.writeFile(bad, "planner.json", '{"format":"nex6one-planner","version":2}');
  await fs.writeFile(bad, "services/broken.md", "---\ntype: [invalid\n---\n");
  window.showDirectoryPicker = async () => bad;
  await projects.openProjectFolder(); assert.deepEqual(state().project, before);
});

test("a new AI project is separate and leaves the saved source files intact", async () => {
  const dir = await savedProject(); state().updateElement("SVC-01", { body: "Keep in original" });
  const next = makeProject("AI project");
  assert.equal(await projects.createFromAnswer(next), true);
  assert.equal(state().source, null); assert.equal(state().project.name, "AI project");
  assert.ok((await fs.readText(dir, "services/service.md")).includes("Keep in original"));
});

test("a broken security header cannot remove the security plan", async () => {
  const dir = await savedProject(); state().editSecurity((s) => { s.notes = "Important decisions"; }); await projects.saveNow();
  await fs.writeFile(dir, "security.md", "partial security write"); await projects.reconnect(true);
  assert.equal(state().project.security.notes, "Important decisions"); assert.equal(projects.useExternalReview.getState().pending, true);
});

test("creating an AI project preserves and can restore a window-only project", async () => {
  const before = structuredClone(state().project);
  assert.equal(await projects.createFromAnswer(makeProject("Another AI plan")), true);
  assert.deepEqual(state().previousWindowProject, before);
  flushWindowState(); assert.deepEqual(JSON.parse(memory.get("nex6one-planner/project")).state.previousWindowProject, before);
  await projects.restoreWindowProject(); assert.deepEqual(state().project, before);
  assert.equal(state().previousWindowProject.name, "Another AI plan");
});

test("a failed window backup prevents creation/restoration without replacing the existing recovery slot", async () => {
  const previous = makeProject("Previous window"); useStore.setState({ previousWindowProject: previous });
  const current = state().project; blockedStorage = true;
  assert.equal(await projects.createFromAnswer(makeProject("New AI plan")), false);
  assert.equal(state().project, current); assert.equal(state().previousWindowProject, previous);
  await projects.restoreWindowProject(); assert.equal(state().project, current); assert.equal(state().previousWindowProject, previous);
});

test("storage failures keep the latest snapshot pending, expose an error and recover on retry", () => {
  blockedStorage = true;
  state().updateElement("SVC-01", { body: "First pending edit" });
  assert.equal(flushWindowState(), false);
  assert.ok(useWindowSave.getState().error);
  state().updateElement("SVC-01", { body: "Latest pending edit" });
  assert.equal(flushWindowState(), false);
  blockedStorage = false;
  assert.equal(flushWindowState(), true);
  assert.equal(useWindowSave.getState().error, null);
  const saved = JSON.parse(memory.get("nex6one-planner/project"));
  assert.equal(saved.state.project.elements[0].body, "Latest pending edit");
});

test("manual save never reports success when browser storage is unavailable", async () => {
  blockedStorage = true;
  state().updateElement("SVC-01", { body: "Not persisted" });
  await projects.saveManually();
  assert.ok(useWindowSave.getState().error);
  assert.match(state().toast.text, /could not save/);
  assert.doesNotMatch(state().toast.text, /^Saved/);
});

test("a failed window recovery write prevents switching to the sample until retry succeeds", async () => {
  blockedStorage = true;
  state().updateElement("SVC-01", { body: "Only current copy" });
  assert.equal(flushWindowState(), false);
  const before = state().project;
  await projects.openSample();
  assert.equal(state().project, before);
  assert.match(state().toast.text, /still open/);
  blockedStorage = false;
  assert.equal(flushWindowState(), true);
  await projects.openSample();
  assert.notEqual(state().project.name, before.name);
});

test("a failed window recovery write prevents creating an unrelated project", async () => {
  blockedStorage = true;
  state().updateElement("SVC-01", { body: "Keep before new project" });
  const before = state().project;
  await assert.rejects(projects.createProject({ name: "New unrelated", info, parent }), /must be saved/);
  assert.equal(state().project, before);
  assert.equal(parent.children.has("New unrelated"), false);
});

test("saving a window copy into a folder remains available when browser storage is full", async () => {
  blockedStorage = true;
  state().updateElement("SVC-01", { body: "Recovered into a folder" });
  await projects.createProject({ name: "Window recovery", info, parent, current: state().project });
  const dir = await parent.getDirectoryHandle("Window recovery");
  assert.match(await fs.readText(dir, "services/service.md"), /Recovered into a folder/);
  assert.equal(state().source.folder, "Window recovery");
});

test("manual save reports a disconnected folder accurately even when it has no pending edits", async () => {
  useStore.setState({ source: { id: "disconnected", folder: "Disconnected" }, dirty: false });
  await projects.saveManually();
  assert.equal(projects.useSave.getState().state, "error");
  assert.equal(projects.useSave.getState().kind, "registry");
  assert.match(projects.useSave.getState().text, /Locate folder/);
  assert.doesNotMatch(state().toast.text, /^Saved/);
  await projects.openSample(); // already-saved work does not unnecessarily block switching
  assert.equal(state().source, null);
});

test("a successful retry saves pending edits and allows project switching", async () => {
  const dir = await savedProject();
  state().updateElement("SVC-01", { body: "Preserved after retry" });
  parent.controls.failWrite = () => true;
  await projects.openSample();
  assert.equal(state().source.folder, "Plan A");
  parent.controls.failWrite = null;
  await projects.openSample();
  assert.equal(state().source, null);
  assert.match((await fs.readFolder(dir))["services/service.md"], /Preserved after retry/);
});

test("closing warns when unsaved edits remain after a failed save", async () => {
  await savedProject();
  state().updateElement("SVC-01", { body: "Not persisted" });
  parent.controls.failWrite = () => true;
  await projects.saveNow();
  let prevented = false;
  for (const handler of events.get("beforeunload") ?? []) handler({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
});

test("saved grouping preferences reload and a removed section falls back without losing the project", async () => {
  for (const group of ["phase", "status", "scenario"]) {
    state().setFeatureGroup(group);
    flushWindowState();
    await useStore.persist.rehydrate();
    assert.equal(state().featureGroup, group);
  }
  const before = structuredClone(state().project);
  const saved = JSON.parse(memory.get("nex6one-planner/project"));
  saved.state.activity = "tools";
  saved.state.toolsPage = "git-preview";
  memory.set("nex6one-planner/project", JSON.stringify(saved));
  await useStore.persist.rehydrate();
  assert.equal(state().activity, "explorer");
  assert.deepEqual(state().project, before);
});

test("AI answers open review, navigation persists, and switching projects resets the workflow", async () => {
  state().setAiMode("chat");
  useStore.setState({ aiStep: 2 });
  flushWindowState(); await useStore.persist.rehydrate();
  assert.equal(state().aiStep, 2);
  state().setAiImport({ fileName: "answer", files: { "planner.json": "{}" } });
  assert.equal(state().aiStep, 3);
  state().setAiMode("agent"); assert.equal(state().aiStep, 1);
  state().setAiMode("chat"); assert.equal(state().aiStep, 3);
  await projects.openSample();
  assert.equal(state().aiStep, 1); assert.equal(state().aiImport, null);
});

test("a downloadable ZIP backup round-trips the working project even when browser storage is blocked", () => {
  blockedStorage = true;
  state().updateElement("SVC-01", { body: "Backup of unsaved changes" });
  const bytes = zipFolder("backup", projectFiles(state().project, "2026-10-22"));
  const read = readPlanFiles(unzipPlan(bytes), null);
  const blank = { name: "Blank", elements: [], relations: [], features: [], views: [] };
  const { project } = planImport(blank, read, { mode: "replace", deleteMissing: true });
  assert.equal(project.name, "Window project");
  assert.match(project.elements[0].body, /Backup of unsaved changes/);
});

test('automatic save restores a remembered handle after restarting the folder session', async()=>{
 const dir=await savedProject();const source=state().source;const project=structuredClone(state().project);
 await projects.openSample();state().loadProject(project,source);
 assert.equal(await projects.saveNow(),true);state().updateElement('SVC-01',{body:'Saved without pressing reconnect'});assert.equal(await projects.saveNow(),true);
 assert.match((await fs.readFolder(dir))['services/service.md'],/Saved without pressing reconnect/);
});
test('permission expiry keeps the handle and pending work; granting access resumes the same folder',async()=>{
 const dir=await savedProject();parent.controls.permission='prompt';state().updateElement('SVC-01',{body:'Waiting for permission'});
 assert.equal(await projects.saveNow(),false);assert.equal(projects.useSave.getState().state,'reconnect');assert.equal(parent.controls.requests??0,0);assert.equal(state().dirty,true);
 parent.controls.grantOnRequest=true;await projects.reconnect(true);assert.equal(parent.controls.requests,1);assert.equal(state().dirty,false);assert.equal(projects.useSave.getState().state,'saved');assert.match((await fs.readFolder(dir))['services/service.md'],/Waiting for permission/);
});
test('focus recovery saves a temporary write failure without a retry click',async()=>{
 const dir=await savedProject();parent.controls.failWrite=()=>true;state().updateElement('SVC-01',{body:'Recovered automatically'});assert.equal(await projects.saveNow(),false);
 parent.controls.failWrite=null;document.visibilityState='visible';try{await projects.resumeFolder()}finally{document.visibilityState='hidden'};
 assert.equal(state().dirty,false);assert.equal(projects.useSave.getState().state,'saved');assert.match((await fs.readFolder(dir))['services/service.md'],/Recovered automatically/);
});
test('a rebuildable index failure leaves plan files saved and the folder connected',async()=>{
 const dir=await savedProject();globalThis.__indexHook=()=>{throw new Error('Index is busy')};state().updateElement('SVC-01',{body:'Plan safely saved'});
 assert.equal(await projects.saveNow(),true);assert.equal(state().dirty,false);assert.equal(projects.useSave.getState().state,'saved');assert.match(projects.useSave.getState().warning,/Search index: Index is busy/);assert.match((await fs.readFolder(dir))['services/service.md'],/Plan safely saved/);
 globalThis.__indexHook=null;assert.equal(await projects.saveNow(),true);assert.equal(projects.useSave.getState().warning,undefined);
});
test('creating a project connects its folder even if its derived index needs retrying',async()=>{
 globalThis.__indexHook=()=>{throw new Error('Index failed')};const dir=await savedProject();assert.ok(state().source);assert.equal(state().dirty,false);assert.equal(projects.useSave.getState().state,'saved');assert.ok(projects.useSave.getState().warning);assert.ok((await fs.readFolder(dir))['planner.json']);
});
test('an active folder remains writable when recent-project storage is temporarily unavailable',async()=>{
 const dir=await savedProject();globalThis.__registryReadError=true;globalThis.__registryWriteError=true;state().updateElement('SVC-01',{body:'Saved despite registry outage'});await projects.reconnect(true);
 assert.equal(state().dirty,false);assert.equal(projects.useSave.getState().state,'saved');assert.match(projects.useSave.getState().warning,/Recent-project list/);assert.match((await fs.readFolder(dir))['services/service.md'],/Saved despite registry outage/);
 globalThis.__registryReadError=false;globalThis.__registryWriteError=false;assert.equal(await projects.saveNow(),true);assert.equal(projects.useSave.getState().warning,undefined);
});
test('a revoked read grant is reported as permission needed, not a missing project',async()=>{
 await savedProject();const error=new Error('Permission revoked');error.name='NotAllowedError';parent.controls.readError=error;await projects.reconnect(false);assert.equal(projects.useSave.getState().state,'reconnect');assert.match(projects.useSave.getState().text,/permission/);parent.controls.readError=null;
});
test('a failed stream is aborted so the same file can be saved again',async()=>{
 const dir=new Directory('Streams');dir.controls.streamError=new Error('Stream interrupted');await assert.rejects(fs.writeFile(dir,'note.md','First'),/Stream interrupted/);assert.equal(dir.controls.aborted,1);dir.controls.streamError=null;await fs.writeFile(dir,'note.md','Retry');assert.equal(await fs.readText(dir,'note.md'),'Retry');
});
test('readText propagates access failures instead of making files appear deleted',async()=>{
 const root={getFileHandle:async()=>{const e=new Error('No access');e.name='NotAllowedError';throw e}};await assert.rejects(fs.readText(root,'note.md'),/No access/);assert.equal(await fs.readText(new Directory('Empty'),'absent.md'),null);
});
test('a late startup reconnect cannot replace a newly opened project',async()=>{
 const dir=await savedProject();const source=state().source;const previous=structuredClone(state().project);await projects.openSample();state().loadProject(previous,source);
 let release;let started;const entered=new Promise(r=>started=r);globalThis.__registryGetHook=()=>{started();return new Promise(r=>release=r)};
 const work=projects.reconnect(false);await entered;state().loadProject(makeProject('New current project'),null);release();await work;assert.equal(state().project.name,'New current project');assert.equal(state().source,null);
});
test('Locate folder reconnects the original folder without creating a copy or changing its ID',async()=>{
 const dir=await savedProject();const source=state().source;const previous=structuredClone(state().project);await projects.openSample();state().loadProject(previous,source);globalThis.__plannerRegistry.clear();window.showDirectoryPicker=async()=>dir;
 await projects.locateProjectFolder();assert.equal(state().source.id,source.id);assert.equal(state().source.folder,dir.name);assert.equal(projects.useSave.getState().state,'saved');assert.ok(globalThis.__plannerRegistry.has(source.id));assert.equal(parent.children.size,1);
});
test('Locate folder rejects another project and preserves unsaved local work',async()=>{
 await savedProject();state().updateElement('SVC-01',{body:'Keep this draft'});const source=state().source;const other=new Directory('Other');await fs.writeFiles(other,projectFiles(makeProject('Different project'),'test'),{});window.showDirectoryPicker=async()=>other;
 await projects.locateProjectFolder();assert.equal(state().source.id,source.id);assert.equal(state().project.elements[0].body,'Keep this draft');assert.match(projects.useSave.getState().text,/Choose the folder/);
});
test('Locate folder with concurrent changes requires review rather than overwriting the folder',async()=>{
 const dir=await savedProject();const source=state().source;const draft=structuredClone(state().project);draft.elements[0].body='Local draft';await projects.openSample();state().loadProject(draft,source);useStore.setState({dirty:true});globalThis.__plannerRegistry.clear();const before=(await fs.readFolder(dir))['services/service.md'];await fs.writeFile(dir,'services/service.md',before.replace('Original','Outside edit'));window.showDirectoryPicker=async()=>dir;
 await projects.locateProjectFolder();assert.equal(projects.useExternalReview.getState().pending,true);assert.equal(state().project.elements[0].body,'Local draft');assert.match((await fs.readFolder(dir))['services/service.md'],/Outside edit/);
});

test('an edit during a reconnect registry update is saved instead of reloaded over',async()=>{
 const dir=await savedProject();let started,release;const entered=new Promise(r=>started=r);globalThis.__registryPutHook=()=>{started();return new Promise(r=>release=r)};
 const work=projects.reconnect(false);await entered;state().updateElement('SVC-01',{body:'Edited while reconnecting'});globalThis.__registryPutHook=null;release();await work;assert.equal(state().project.elements[0].body,'Edited while reconnecting');assert.match((await fs.readFolder(dir))['services/service.md'],/Edited while reconnecting/);
});
test('an outside edit and a late local edit during reconnect require review',async()=>{
 const dir=await savedProject();const file=(await fs.readFolder(dir))['services/service.md'];await fs.writeFile(dir,'services/service.md',file.replace('Original','Outside update'));
 let started,release;const entered=new Promise(r=>started=r);globalThis.__registryPutHook=()=>{started();return new Promise(r=>release=r)};
 const work=projects.reconnect(false);await entered;state().updateElement('SVC-01',{body:'Local update'});globalThis.__registryPutHook=null;release();await work;assert.equal(state().project.elements[0].body,'Local update');assert.equal(projects.useExternalReview.getState().pending,true);assert.match((await fs.readFolder(dir))['services/service.md'],/Outside update/);
});
test('simultaneous manual and automatic saves serialize their folder writes',async()=>{
 const dir=await savedProject();state().updateElement('SVC-01',{body:'Concurrent save'});let active=0,max=0;parent.controls.onWrite=async()=>{max=Math.max(max,++active);await new Promise(r=>nativeSetTimeout(r,1));active--};
 const results=await Promise.all([projects.saveNow(),projects.saveNow(),projects.saveNow()]);assert.deepEqual(results,[true,true,true]);assert.equal(max,1);assert.match((await fs.readFolder(dir))['services/service.md'],/Concurrent save/);
});

test('a temporary folder failure retries on its timer without focus or a button click',async()=>{
 const dir=await savedProject();parent.controls.failWrite=()=>true;state().updateElement('SVC-01',{body:'Recovered by timed retry'});assert.equal(await projects.saveNow(),false);parent.controls.failWrite=null;document.visibilityState='visible';
 try{for(let n=0;n<40&&state().dirty;n++)await new Promise(r=>nativeSetTimeout(r,100));assert.equal(state().dirty,false);assert.equal(projects.useSave.getState().state,'saved');assert.match((await fs.readFolder(dir))['services/service.md'],/Recovered by timed retry/)}finally{document.visibilityState='hidden'}
});

test('ordinary manual edits save with AI disabled and without creating an AI review',async()=>{
 const dir=await savedProject();useStore.setState({aiTools:false,activity:'explorer'});
 state().updateElement('SVC-01',{name:'Developer service',body:'Written by hand'});
 assert.equal(await projects.saveNow(),true);assert.equal(projects.useExternalReview.getState().pending,false);assert.equal(state().aiImport,null);assert.equal(state().activity,'explorer');assert.equal(state().dirty,false);
 assert.ok(Object.values(await fs.readFolder(dir)).some(text=>text.includes('Written by hand')));
});

test('manual folder notes and an independent window field merge and save automatically',async()=>{
 const dir=await savedProject();const original=await fs.readText(dir,'services/service.md');
 state().updateElement('SVC-01',{sub:'Edited in this window'});await fs.writeFile(dir,'services/service.md',original.replace('Original','Edited in a text editor'));
 assert.equal(await projects.saveNow(),true);assert.equal(projects.useExternalReview.getState().pending,false);
 assert.equal(state().project.elements[0].sub,'Edited in this window');assert.match(state().project.elements[0].body,/Edited in a text editor/);
 const saved=await fs.readText(dir,'services/service.md');assert.match(saved,/Edited in this window/);assert.match(saved,/Edited in a text editor/);
});

test('folder additions merge with unrelated window changes',async()=>{
 const dir=await savedProject();const disk=structuredClone(state().project);disk.elements.push({id:'SVC-02',type:'service',name:'New service',slug:'new-service',props:[],body:'Added outside'});
 state().updateElement('SVC-01',{body:'Local developer note'});await fs.writeFiles(dir,projectFiles(disk,'test'),await fs.readFolder(dir));
 assert.equal(await projects.saveNow(),true);assert.equal(state().project.elements.length,2);assert.match(state().project.elements.find(e=>e.id==='SVC-01').body,/Local developer note/);assert.match((await fs.readFolder(dir))['services/new-service.md'],/Added outside/);
});

test('saved folder snapshots survive restart and merge independent changes made while closed',async()=>{
 const dir=await savedProject();const source=state().source;state().updateElement('SVC-01',{sub:'Offline window change'});flushWindowState();
 const persisted=JSON.parse(memory.get('nex6one-planner/project')).state;assert.equal(persisted.folderSnapshot.id,source.id);
 const original=await fs.readText(dir,'services/service.md');await fs.writeFile(dir,'services/service.md',original.replace('Original','Offline editor change'));
 state().loadProject(makeProject('Temporary'),null);await projects.openSample();state().loadProject(persisted.project,persisted.source);useStore.setState({dirty:true,folderSnapshot:persisted.folderSnapshot});
 await projects.reconnect(false);assert.equal(state().source.id,source.id);assert.equal(state().dirty,false);assert.equal(projects.useExternalReview.getState().pending,false);assert.equal(state().project.elements[0].sub,'Offline window change');assert.match(state().project.elements[0].body,/Offline editor change/);
});

test('a real overlapping manual edit opens a folder review without changing AI state or activity',async()=>{
 const dir=await savedProject();const original=await fs.readText(dir,'services/service.md');useStore.setState({aiTools:false,activity:'explorer'});
 state().updateElement('SVC-01',{body:'Window version'});await fs.writeFile(dir,'services/service.md',original.replace('Original','Folder version'));assert.equal(await projects.saveNow(),false);
 projects.reviewExternalChanges();assert.equal(projects.useExternalReview.getState().open,true);assert.equal(state().activity,'explorer');assert.equal(state().aiTools,false);assert.equal(state().aiImport,null);assert.equal(state().aiBaseline,null);
 const preview=projects.previewFolderChanges();assert.deepEqual(preview.conflicts.map(c=>c.path),['elements[SVC-01].body']);assert.equal(await projects.applyFolderChanges(preview.conflicts.map(c=>c.path)),true);
 assert.match(state().project.elements[0].body,/Folder version/);assert.equal(state().activity,'explorer');assert.equal(projects.useExternalReview.getState().pending,false);assert.equal(state().dirty,false);
});

test('selecting window conflict values still includes independent folder changes',async()=>{
 const dir=await savedProject();const original=await fs.readText(dir,'services/service.md');state().updateElement('SVC-01',{body:'Keep my notes'});
 await fs.writeFile(dir,'services/service.md',original.replace('Original','Other notes').replace('name: Service','name: Folder service'));
 assert.equal(await projects.saveNow(),false);assert.equal(await projects.applyFolderChanges(),true);assert.equal(state().project.elements[0].name,'Folder service');assert.equal(state().project.elements[0].body,'Keep my notes');
});

test('a folder edit that arrives while reviewing must be reviewed again before writing',async()=>{
 const dir=await savedProject();const original=await fs.readText(dir,'services/service.md');state().updateElement('SVC-01',{body:'Window note'});
 await fs.writeFile(dir,'services/service.md',original.replace('Original','First folder note'));assert.equal(await projects.saveNow(),false);
 await fs.writeFile(dir,'services/service.md',original.replace('Original','Newer folder note'));assert.equal(await projects.applyFolderChanges(),false);assert.match(projects.previewFolderChanges().conflicts[0].disk,/Newer folder note/);assert.match(await fs.readText(dir,'services/service.md'),/Newer folder note/);
});

test('saving after a broken folder file is repaired reevaluates and merges without opening review',async()=>{
 const dir=await savedProject();const original=await fs.readText(dir,'services/service.md');await fs.writeFile(dir,'services/service.md','partial file');await projects.reconnect(false);
 state().updateElement('SVC-01',{sub:'Local update'});await fs.writeFile(dir,'services/service.md',original.replace('Original','Repaired editor notes'));
 assert.equal(await projects.saveNow(),true);assert.equal(projects.useExternalReview.getState().pending,false);assert.equal(state().project.elements[0].sub,'Local update');assert.match(state().project.elements[0].body,/Repaired editor notes/);
});

test('reverting an external conflicting edit resumes saving the pending window version',async()=>{
 const dir=await savedProject();const original=await fs.readText(dir,'services/service.md');state().updateElement('SVC-01',{body:'My pending note'});await fs.writeFile(dir,'services/service.md',original.replace('Original','Conflict'));assert.equal(await projects.saveNow(),false);
 await fs.writeFile(dir,'services/service.md',original);assert.equal(await projects.saveNow(),true);assert.equal(projects.useExternalReview.getState().pending,false);assert.match(await fs.readText(dir,'services/service.md'),/My pending note/);
});

test('folder review respects View only and preserves the staged changes',async()=>{
 const dir=await savedProject();const original=await fs.readText(dir,'services/service.md');state().updateElement('SVC-01',{body:'Local note'});await fs.writeFile(dir,'services/service.md',original.replace('Original','Outside note'));await projects.saveNow();useStore.setState({viewOnly:true});
 assert.equal(await projects.applyFolderChanges(),false);assert.equal(projects.useExternalReview.getState().pending,true);assert.match(await fs.readText(dir,'services/service.md'),/Outside note/);useStore.setState({viewOnly:false});
});

test('three-way merge keeps independent deletions and additions without reviving removed records',()=>{
 const base=makeProject('Merge');base.elements.push({...base.elements[0],id:'SVC-02',slug:'second'});const local=structuredClone(base),disk=structuredClone(base);
 local.elements=local.elements.filter(e=>e.id!=='SVC-02');disk.elements.push({...disk.elements[0],id:'SVC-03',slug:'third'});
 const merged=mergeFolderProjects(base,local,disk);assert.deepEqual(merged.conflicts,[]);assert.deepEqual(merged.project.elements.map(e=>e.id),['SVC-01','SVC-03']);
});

test('delete versus edit needs an explicit record choice',()=>{
 const base=makeProject('Merge'),local=structuredClone(base),disk=structuredClone(base);local.elements=[];disk.elements[0].body='Edited outside';
 const merged=mergeFolderProjects(base,local,disk);assert.equal(merged.conflicts[0].path,'elements[SVC-01]');assert.equal(merged.project.elements.length,0);assert.equal(mergeFolderProjects(base,local,disk,['elements[SVC-01]']).project.elements[0].body,'Edited outside');
});

test('three-way merging properties combines independent fields and ignores note-edge whitespace',()=>{
 const base=makeProject('Merge');base.elements[0].props=[['language','TS'],['port','80']];const local=structuredClone(base),disk=structuredClone(base);local.elements[0].props[0][1]='JS';disk.elements[0].props[1][1]='443';disk.elements[0].body=base.elements[0].body.trim();
 const result=mergeFolderProjects(base,local,disk);assert.deepEqual(result.conflicts,[]);assert.deepEqual(result.project.elements[0].props,[['language','JS'],['port','443']]);
});

test('concurrent phase order changes are reviewed rather than silently reordered',()=>{
 const base=makeProject('Merge');base.phases=[{id:'a',name:'A'},{id:'b',name:'B'}];const local=structuredClone(base),disk=structuredClone(base);local.phases.reverse();disk.phases[0].name='Changed';assert.equal(mergeFolderProjects(base,local,disk).conflicts[0].path,'phases');
});

test('Markdown creates nested notes and empty folders in the connected project', async () => {
  const dir = await savedProject();
  await projects.changeMarkdown({ kind: 'folder', path: 'docs/decisions' });
  assert.ok(projects.useFolderFiles.getState().directories.includes('docs/decisions'));
  await projects.changeMarkdown({ kind: 'create', path: 'docs/decisions/auth.md', text: '# Authentication\n\nUse sessions.\n' });
  assert.match(await fs.readText(dir, 'docs/decisions/auth.md'), /Use sessions/);
  assert.equal(state().project.elements.length, 1);
  state().updateElement('SVC-01', { sub: 'After note creation' });
  assert.equal(await projects.saveNow(), true);
  assert.match(await fs.readText(dir, 'docs/decisions/auth.md'), /Use sessions/);
});

test('Markdown rejects duplicate names regardless of case and never overwrites a file', async () => {
  const dir = await savedProject();
  await projects.changeMarkdown({ kind: 'create', path: 'docs/Idea.md', text: 'Keep this' });
  await assert.rejects(projects.changeMarkdown({ kind: 'create', path: 'docs/idea.MD', text: 'Replace' }), /already exists/);
  await assert.rejects(projects.changeMarkdown({ kind: 'folder', path: 'docs/Idea.md' }), /already exists/);
  assert.equal(await fs.readText(dir, 'docs/Idea.md'), 'Keep this');
});

test('Markdown saves a plain note and clears only the submitted draft', async () => {
  const dir = await savedProject();
  await fs.writeFile(dir, 'docs/meeting.md', 'Original note');
  useStore.setState({ markdownDrafts: { 'docs/meeting.md': { base: 'Original note', text: 'Edited note' }, 'docs/other.md': { base: '', text: 'Other draft' } } });
  await projects.changeMarkdown({ kind: 'save', path: 'docs/meeting.md', base: 'Original note', text: 'Edited note' });
  assert.equal(await fs.readText(dir, 'docs/meeting.md'), 'Edited note');
  assert.equal(state().markdownDrafts['docs/meeting.md'], undefined);
  assert.equal(state().markdownDrafts['docs/other.md'].text, 'Other draft');
});

test('Markdown rejects stale saves and deletions, preserving external text and the draft', async () => {
  const dir = await savedProject();
  await fs.writeFile(dir, 'docs/a.md', 'Newer external note');
  useStore.setState({ markdownDrafts: { 'docs/a.md': { base: 'Original', text: 'My draft' } } });
  await assert.rejects(projects.changeMarkdown({ kind: 'save', path: 'docs/a.md', base: 'Original', text: 'My draft' }), /changed or was deleted/);
  await assert.rejects(projects.changeMarkdown({ kind: 'delete', path: 'docs/a.md', base: 'Original' }), /changed or was deleted/);
  assert.equal(await fs.readText(dir, 'docs/a.md'), 'Newer external note');
  assert.equal(state().markdownDrafts['docs/a.md'].text, 'My draft');
});

test('Markdown does not recreate a note deleted outside the planner', async () => {
  const dir = await savedProject();
  await assert.rejects(projects.changeMarkdown({ kind: 'save', path: 'docs/gone.md', base: 'Original', text: 'Draft' }), /changed or was deleted/);
  assert.equal(await fs.readText(dir, 'docs/gone.md'), null);
});

test('Markdown plan edits update the real record and survive save/reopen', async () => {
  const dir = await savedProject();
  const base = await fs.readText(dir, 'services/service.md');
  const text = base.replace('Original', 'Edited in Markdown');
  await projects.changeMarkdown({ kind: 'save', path: 'services/service.md', base, text });
  assert.match(state().project.elements[0].body, /Edited in Markdown/);
  assert.match(await fs.readText(dir, 'services/service.md'), /Edited in Markdown/);
  const read = readPlanFiles(await fs.readFolder(dir), null);
  assert.match(read.elements[0].body, /Edited in Markdown/);
  assert.ok(state().past.length > 0, 'plan edit enters normal history');
});

test('Markdown validates plan IDs and YAML before writing', async () => {
  const dir = await savedProject();
  const base = await fs.readText(dir, 'services/service.md');
  await assert.rejects(projects.changeMarkdown({ kind: 'save', path: 'services/service.md', base, text: base.replace('SVC-01', 'SVC-02') }), /existing id/);
  await assert.rejects(projects.changeMarkdown({ kind: 'save', path: 'services/service.md', base, text: base.replace('type: service', 'type: nonsense') }), /Unknown type/);
  assert.equal(await fs.readText(dir, 'services/service.md'), base);
  assert.equal(state().project.elements[0].id, 'SVC-01');
});

test('Markdown deletes a service with the planner ownership and reference cleanup', async () => {
  const dir = await savedProject();
  const p = structuredClone(state().project);
  p.elements.push({ id: 'API-01', type: 'endpoint', name: 'Route', slug: 'api/route', parent: 'SVC-01', props: [], body: '' });
  p.views.push({ id: 'inner', owner: 'SVC-01', name: 'Inner', level: 'detail', frames: [], items: [{ id: 'API-01', x: 0, y: 0 }] });
  p.relations.push({ id: 'R-001', from: 'SVC-01', to: 'API-01', kind: 'calls' });
  state().applyFolderProject(p); assert.equal(await projects.saveNow(), true);
  const base = await fs.readText(dir, 'services/service.md');
  const preview = markdown.previewMarkdownDelete(state().project, 'services/service.md', base);
  assert.ok(preview.details.some((t) => /2 parts/.test(t)));
  await projects.changeMarkdown({ kind: 'delete', path: 'services/service.md', base });
  assert.equal(state().project.elements.length, 0);
  assert.equal(state().project.relations.length, 0);
  assert.equal(state().project.views.length, 1);
  assert.equal(await fs.readText(dir, 'services/service.md'), null);
  assert.equal(Object.keys(await fs.readFolder(dir)).filter((p) => p.startsWith('services/')).length, 0);
});

test('Markdown blocks View only, window-only, generated files, traversal and tool folders', async () => {
  await assert.rejects(projects.changeMarkdown({ kind: 'create', path: 'note.md', text: 'x' }), /Save this project to a folder/);
  await savedProject();
  useStore.setState({ viewOnly: true });
  await assert.rejects(projects.changeMarkdown({ kind: 'create', path: 'note.md', text: 'x' }), /Switch to Edit/);
  useStore.setState({ viewOnly: false });
  await assert.rejects(projects.changeMarkdown({ kind: 'save', path: 'README.md', text: 'x', base: '' }), /generated/);
  for (const path of ['../out.md', '/out.md', 'C:/out.md', 'notes\\out.md', '.git/note.md', '.guide/note.md', 'node_modules/note.md', 'docs/../out.md', 'docs/NUL.md']) {
    await assert.rejects(projects.changeMarkdown({ kind: 'create', path, text: 'x' }), /relative path/);
  }
});

test('Markdown keeps drafts when a folder write fails and allows retry', async () => {
  const dir = await savedProject(); await fs.writeFile(dir, 'docs/a.md', 'Base');
  useStore.setState({ markdownDrafts: { 'docs/a.md': { base: 'Base', text: 'Draft' } } });
  parent.controls.failWrite = (path) => path.endsWith('docs/a.md');
  await assert.rejects(projects.changeMarkdown({ kind: 'save', path: 'docs/a.md', base: 'Base', text: 'Draft' }), /Write denied/);
  assert.equal(state().markdownDrafts['docs/a.md'].text, 'Draft');
  assert.equal(await fs.readText(dir, 'docs/a.md'), 'Base');
  parent.controls.failWrite = null;
  await projects.changeMarkdown({ kind: 'save', path: 'docs/a.md', base: 'Base', text: 'Draft' });
  assert.equal(await fs.readText(dir, 'docs/a.md'), 'Draft');
});

test('Markdown drafts persist in the recovery copy and prevent project switching', async () => {
  await savedProject(); const id = state().source.id;
  useStore.setState({ markdownDrafts: { 'docs/a.md': { base: 'Base', text: 'Keep me' } } });
  flushWindowState();
  const snapshot = JSON.parse(memory.get('nex6one-planner/project'));
  assert.equal(snapshot.state.markdownDrafts['docs/a.md'].text, 'Keep me');
  assert.equal(await projects.openSample(), false);
  assert.equal(state().source.id, id); assert.equal(state().activity, 'markdown');
  assert.match(state().toast.text, /Save or discard/);
});

test('Markdown metadata stays a plain note and uppercase extensions are readable', async () => {
  const dir = await savedProject();
  const text = '---\ntitle: Team notes\ntags: [planning]\n---\n# Team\nSome notes';
  await projects.changeMarkdown({ kind: 'create', path: 'docs/team.MD', text });
  assert.equal(await fs.readText(dir, 'docs/team.MD'), text);
  assert.equal(readPlanFiles(await fs.readFolder(dir), null).problems.filter((p) => p.level === 'error').length, 0);
  assert.equal(state().project.elements.length, 1);
});

test('Markdown folder deletion is nonrecursive and cannot delete contained notes', async () => {
  const dir = await savedProject();
  await projects.changeMarkdown({ kind: 'create', path: 'docs/keep.md', text: 'Keep me' });
  await assert.rejects(projects.changeMarkdown({ kind: 'delete-folder', path: 'docs' }), /not empty/);
  assert.equal(await fs.readText(dir, 'docs/keep.md'), 'Keep me');
  await projects.changeMarkdown({ kind: 'folder', path: 'empty/nested' });
  await projects.changeMarkdown({ kind: 'delete-folder', path: 'empty/nested' });
  assert.ok(!projects.useFolderFiles.getState().directories.includes('empty/nested'));
});

test('Markdown refresh includes external notes and empty folders immediately', async () => {
  const dir = await savedProject();
  await fs.writeFile(dir, 'docs/new.md', '# Outside');
  await (await dir.getDirectoryHandle('docs')).getDirectoryHandle('empty', { create: true });
  await projects.refreshMarkdownFiles();
  assert.equal(projects.useFolderFiles.getState().files['docs/new.md'], '# Outside');
  assert.ok(projects.useFolderFiles.getState().directories.includes('docs/empty'));
  const tree = folderTree(['docs/new.md'], ['docs/empty']);
  assert.equal(tree.dirs[0].dirs[0].name, 'empty');
  assert.equal(tree.dirs[0].count, 1);
});

test('a project folder copy keeps Markdown notes alongside the plan', async () => {
  const dir = await savedProject();
  await projects.changeMarkdown({ kind: 'create', path: 'docs/decision.md', text: '# Decision\nKeep notes in copies.' });
  const copyParent = new Directory('Copies');
  await projects.createProject({ name: 'Copied project', info, parent: copyParent, current: state().project });
  const copy = await copyParent.getDirectoryHandle('Copied project');
  assert.match(await fs.readText(copy, 'docs/decision.md'), /Keep notes in copies/);
  assert.match(await fs.readText(dir, 'docs/decision.md'), /Keep notes in copies/);
});

test('new free-form notes in planner folders are explicitly distinguished from broken records', async () => {
  const dir = await savedProject();
  await projects.changeMarkdown({ kind: 'create', path: 'notes/idea.md', text: '# Idea\nA free-form note' });
  const text = await fs.readText(dir, 'notes/idea.md');
  assert.match(text, /planner-note: true/);
  assert.equal(readPlanFiles(await fs.readFolder(dir), null).problems.filter((p) => p.level === 'error').length, 0);
  await projects.changeMarkdown({ kind: 'save', path: 'notes/idea.md', base: text, text: text + '\nMore ideas' });
  assert.equal(state().project.elements.length, 1);
  assert.match(await fs.readText(dir, 'notes/idea.md'), /More ideas/);
});

test('a new planner record cannot overwrite a team note, including a Windows case-only match', async () => {
  const dir = await savedProject();
  await projects.changeMarkdown({ kind: 'create', path: 'services/New-service.md', text: '# Keep this note' });
  state().addElement('service', {x: 500, y: 500});
  assert.equal(await projects.saveNow(), false);
  assert.match(projects.useSave.getState().text, /team note already exists/);
  assert.match(await fs.readText(dir, 'services/New-service.md'), /Keep this note/);
  assert.equal(await fs.readText(dir, 'services/new-service.md'), null);
  assert.equal(state().dirty, true);
});

test('Markdown link resolution keeps relative and wiki links in the file workspace', () => {
  const project = makeProject('Links');
  const files = { 'README.md':'', 'docs/a.md':'', 'docs/child/b.md':'', 'docs/c.md':'', 'services/service.md':'' };
  assert.equal(markdown.markdownLink(project, files, 'docs/child/b.md', '../a.md#heading'), 'docs/a.md');
  assert.equal(markdown.markdownLink(project, files, 'docs/a.md', 'README|Project inventory'), 'README.md');
  assert.equal(markdown.markdownLink(project, files, 'docs/a.md', 'Service'), 'services/service.md');
  assert.equal(markdown.markdownLink(project, files, 'docs/a.md', 'c'), 'docs/c.md');
  for (const link of ['../../../outside.md', 'javascript:alert(1)', '//example.com/x', 'https://example.com', '%zz']) assert.equal(markdown.markdownLink(project, files, 'docs/a.md', link), null);
  files['elsewhere/c.md']='';
  assert.equal(markdown.markdownLink(project, files, 'README.md', 'c'), null);
});

test('Markdown can repair a broken external record without overwriting the remaining folder files', async () => {
  const dir = await savedProject();
  const base = await fs.readText(dir, 'services/service.md');
  await fs.writeFile(dir, 'services/service.md', 'Broken header');
  await fs.writeFile(dir, 'docs/keep.md', 'An external note to preserve');
  await projects.reconnect(false);
  assert.equal(projects.useExternalReview.getState().pending, true);
  const text = base.replace('Original', 'Repaired through Markdown');
  useStore.setState({ markdownDrafts: { 'services/service.md': { base: 'Broken header', text } } });
  await projects.changeMarkdown({ kind: 'save', path: 'services/service.md', base: 'Broken header', text });
  assert.equal(projects.useExternalReview.getState().pending, false);
  assert.match(state().project.elements[0].body, /Repaired through Markdown/);
  assert.equal(await fs.readText(dir, 'docs/keep.md'), 'An external note to preserve');
  assert.equal(state().markdownDrafts['services/service.md'], undefined);
});

test('repairing one invalid record keeps other invalid files and pauses synchronization until they are fixed', async () => {
  const dir = await savedProject(); const base = await fs.readText(dir, 'services/service.md');
  await fs.writeFile(dir, 'services/service.md', 'Broken first');
  await fs.writeFile(dir, 'services/other.md', 'Broken second');
  await projects.reconnect(false);
  await projects.changeMarkdown({ kind: 'save', path: 'services/service.md', base: 'Broken first', text: base });
  assert.equal(projects.useExternalReview.getState().pending, true);
  assert.ok(projects.useExternalReview.getState().problems.some((p) => p.file === 'services/other.md'));
  assert.equal(await fs.readText(dir, 'services/other.md'), 'Broken second');
  assert.equal(await fs.readText(dir, 'services/service.md'), base);
});

test('repairing an unread file preserves independent pending planner edits and displays the actual broken text', async () => {
  const dir = await savedProject(); const base = await fs.readText(dir, 'services/service.md');
  await fs.writeFile(dir, 'services/service.md', 'Broken external text');
  await projects.reconnect(false);
  state().updateElement('SVC-01', { sub: 'Independent local edit' });
  const listed = markdown.markdownFiles(state().project, projects.useFolderFiles.getState().files, true, ['services/service.md']);
  assert.equal(listed['services/service.md'], 'Broken external text');
  await projects.changeMarkdown({ kind: 'save', path: 'services/service.md', base: 'Broken external text', text: base.replace('Original', 'Repaired note') });
  assert.equal(projects.useExternalReview.getState().pending, false);
  assert.equal(state().project.elements[0].sub, 'Independent local edit');
  assert.match(state().project.elements[0].body, /Repaired note/);
  assert.match(await fs.readText(dir, 'services/service.md'), /Independent local edit/);
});
