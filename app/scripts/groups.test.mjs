// Exercise the real store and file format without opening a browser or touching saved projects.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: (key) => memory.delete(key),
};
globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, visibilityState: "visible" };

const server = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  cacheDir: fileURLToPath(new URL("../node_modules/.vite-tests/groups/", import.meta.url)),
  server: { middlewareMode: true, watch: null, ws: false },
  appType: "custom",
});
after(() => server.close());
const { useStore } = await server.ssrLoadModule("/src/store/useStore.ts");
const { sizeOf } = await server.ssrLoadModule("/src/model/edits.ts");
const { frameMembers } = await server.ssrLoadModule("/src/model/queries.ts");
const { projectFiles, readPlanFiles } = await server.ssrLoadModule("/src/model/files.ts");
const { w, h } = sizeOf("service");
const element = (id) => ({ id, type: "service", name: id, slug: id.toLowerCase(), props: [], body: "" });
const state = () => useStore.getState();
const view = () => state().project.views[0];
const box = (id = "GRP-01") => view().frames.find((f) => f.id === id);
const item = (id) => view().items.find((it) => it.id === id);

beforeEach(() => {
  useStore.setState({
    project: {
      name: "Grouping regression", elements: ["SVC-01", "SVC-02", "SVC-03"].map(element),
      relations: [], features: [],
      views: [{ id: "overview", name: "Overview", level: "system", frames: [], items: [
        { id: "SVC-01", x: 20, y: 40 },
        { id: "SVC-02", x: 300 - w / 2, y: 40 }, // overlaps the edge, but is not fully inside
        { id: "SVC-03", x: 700, y: 40 },
      ] }],
    },
    viewId: "overview", source: null, sel: null, selection: [], viewOnly: false,
    past: [], future: [], lastEdit: { key: "", at: 0 }, pendingDelete: null,
  });
});

test("creating, resizing and moving an empty box never captures underlying symbols", () => {
  state().addGroup({ x: 150, y: 110 });
  assert.deepEqual(box().members, []);
  state().resizeFrame("GRP-01", { x: 0, y: 0, w: 1000, h: 500 });
  assert.deepEqual(box().members, []);
  state().nudge(100, 0);
  assert.equal(box().x, 100);
  assert.equal(item("SVC-01").x, 20);
  assert.deepEqual(frameMembers(state().project, view(), box()), []);
});

test("dropping an existing or newly added symbol into a box never groups it", () => {
  state().addGroup({ x: 150, y: 110 });
  state().dropItems("overview", [{ id: "SVC-03", x: 40, y: 80 }]);
  state().addElement("service", { x: 30, y: 60 });
  assert.deepEqual(box().members, []);
  assert.equal(item("SVC-03").x, 40);
});

test("explicit grouping includes fully enclosed symbols, not partial overlaps, and is undoable", () => {
  assert.ok(20 + w <= 300 && 40 + h <= 220);
  state().addGroup({ x: 150, y: 110 });
  state().groupContents("GRP-01");
  assert.deepEqual(box().members, ["SVC-01"]);
  assert.deepEqual(frameMembers(state().project, view(), box()), ["SVC-01"]);
  state().undo();
  assert.deepEqual(box().members, []);
  state().redo();
  assert.deepEqual(box().members, ["SVC-01"]);
  const history = state().past.length;
  state().groupContents("GRP-01");
  assert.equal(state().past.length, history);
});

test("resizing or dragging members out does not silently remove or transfer them", () => {
  state().addGroup({ x: 150, y: 110 });
  state().groupContents("GRP-01");
  state().resizeFrame("GRP-01", { x: 800, y: 300, w: 200, h: 110 });
  state().dropItems("overview", [{ id: "SVC-01", x: 1200, y: 700 }]);
  assert.deepEqual(box().members, ["SVC-01"]);
  state().addGroup({ x: 1250, y: 750 });
  assert.deepEqual(box("GRP-02").members, []);
  assert.deepEqual(box().members, ["SVC-01"]);
});

test("grouping into another box transfers membership only on the explicit action", () => {
  state().addGroup({ x: 150, y: 110 });
  state().groupContents("GRP-01");
  state().addGroup({ x: 150, y: 110 });
  state().groupContents("GRP-02");
  assert.deepEqual(box().members, []);
  assert.deepEqual(box("GRP-02").members, ["SVC-01"]);
  state().undo();
  assert.deepEqual(box().members, ["SVC-01"]);
  assert.deepEqual(box("GRP-02").members, []);
});

test("moving a group moves only explicitly grouped symbols; clearing preserves positions", () => {
  state().addGroup({ x: 150, y: 110 });
  state().groupContents("GRP-01");
  state().nudge(100, 50);
  assert.equal(item("SVC-01").x, 120);
  assert.equal(item("SVC-02").x, 300 - w / 2);
  const positions = structuredClone(view().items);
  const rect = { x: box().x, y: box().y, w: box().w, h: box().h };
  state().clearGroup("GRP-01");
  assert.deepEqual(box().members, []);
  assert.deepEqual(view().items, positions);
  assert.deepEqual({ x: box().x, y: box().y, w: box().w, h: box().h }, rect);
  state().undo();
  assert.deepEqual(box().members, ["SVC-01"]);
});

test("Ctrl+G still groups the selection explicitly and membership survives file round trips", () => {
  state().setSelection(["SVC-01", "SVC-03"]);
  state().groupSelection();
  assert.deepEqual(box().members, ["SVC-01", "SVC-03"]);
  const read = readPlanFiles(projectFiles(state().project, "2026-10-22"), null);
  assert.equal(read.problems.filter((p) => p.level === "error").length, 0);
  assert.deepEqual(read.views[0].frames[0].members, ["SVC-01", "SVC-03"]);
});

test("view-only mode blocks explicit grouping and ungrouping", () => {
  state().addGroup({ x: 150, y: 110 });
  state().setViewOnly(true);
  state().groupContents("GRP-01");
  assert.deepEqual(box().members, []);
  state().setViewOnly(false);
  state().groupContents("GRP-01");
  state().setViewOnly(true);
  state().clearGroup("GRP-01");
  assert.deepEqual(box().members, ["SVC-01"]);
});

test("an untouched empty box can be deleted immediately without affecting symbols", () => {
  state().addGroup({ x: 150, y: 110 });
  state().updateElement("SVC-01", { name: "Renamed service" });
  assert.equal(box().edited, false); // unrelated edits do not change the box
  state().askDelete();
  assert.equal(state().pendingDelete, null);
  assert.equal(box(), undefined);
  assert.equal(state().project.elements.length, 3);
});

test("a populated default-name box asks before Delete; cancel preserves its grouping", () => {
  state().setSelection(["SVC-01", "SVC-03"]);
  state().groupSelection();
  state().askDelete();
  assert.ok(state().pendingDelete);
  assert.ok(state().pendingDelete.details.some((d) => d.includes("grouping of 2 symbols")));
  assert.deepEqual(box().members, ["SVC-01", "SVC-03"]);
  state().cancelDelete();
  assert.equal(state().pendingDelete, null);
  assert.deepEqual(box().members, ["SVC-01", "SVC-03"]);
});

test("an empty box asks after resizing, keyboard movement, mouse movement or renaming", () => {
  const changes = [
    () => state().resizeFrame("GRP-01", { x: 0, y: 0, w: 500, h: 400 }),
    () => state().nudge(10, 0),
    () => state().moveGroup("overview", "GRP-01", { x: 100, y: 100 }, []),
    () => state().updateFrame("GRP-01", { label: "Frontend" }),
  ];
  for (const change of changes) {
    useStore.setState({ project: { ...state().project, views: [{ ...view(), frames: [] }] }, pendingDelete: null });
    state().addGroup({ x: 150, y: 110 });
    change();
    assert.equal(box().edited, true);
    state().askDeleteGroup("GRP-01");
    assert.ok(state().pendingDelete);
    assert.ok(box());
    state().cancelDelete();
  }
});

test("a changed box still asks after its contents are ungrouped or its name is restored", () => {
  state().addGroup({ x: 150, y: 110 });
  state().groupContents("GRP-01");
  state().clearGroup("GRP-01");
  state().updateFrame("GRP-01", { label: "Temporary name" });
  state().updateFrame("GRP-01", { label: "New group" });
  assert.deepEqual(box().members, []);
  assert.equal(box().edited, true);
  state().askDeleteGroup("GRP-01");
  assert.ok(state().pendingDelete);
});

test("confirming deletion removes the box and its connections, preserves symbols and supports undo", () => {
  state().addGroup({ x: 150, y: 110 });
  state().groupContents("GRP-01");
  state().addRelation("SVC-03", "GRP-01");
  const before = structuredClone(state().project);
  state().askDeleteGroup("GRP-01");
  assert.ok(state().pendingDelete);
  assert.deepEqual(state().project, before);
  state().confirmDelete();
  assert.equal(state().pendingDelete, null);
  assert.equal(box(), undefined);
  assert.equal(state().project.relations.length, 0);
  assert.deepEqual(state().project.elements, before.elements);
  assert.deepEqual(view().items, before.views[0].items);
  state().undo();
  assert.deepEqual(state().project, before);
});

test("changed and untouched deletion rules survive saving and reopening", () => {
  state().addGroup({ x: 150, y: 110 });
  const fresh = readPlanFiles(projectFiles(state().project, "2026-10-22"), null);
  assert.equal(fresh.views[0].frames[0].edited, false);
  state().resizeFrame("GRP-01", { x: 0, y: 0, w: 500, h: 300 });
  const read = readPlanFiles(projectFiles(state().project, "2026-10-22"), null);
  assert.equal(read.views[0].frames[0].edited, true);
  state().loadProject({ ...state().project, views: read.views }, null);
  state().askDeleteGroup("GRP-01");
  assert.ok(state().pendingDelete);
});

test("older saved boxes without change tracking ask before deletion", () => {
  state().addGroup({ x: 150, y: 110 });
  const project = structuredClone(state().project);
  delete project.views[0].frames[0].edited;
  state().loadProject(project, null);
  state().askDeleteGroup("GRP-01");
  assert.ok(state().pendingDelete);
  assert.ok(box());
});

test("undoing a box's first change restores its untouched state", () => {
  state().addGroup({ x: 150, y: 110 });
  state().resizeFrame("GRP-01", { x: 0, y: 0, w: 500, h: 300 });
  assert.equal(box().edited, true);
  state().undo();
  assert.equal(box().edited, false);
  state().askDeleteGroup("GRP-01");
  assert.equal(state().pendingDelete, null);
  assert.equal(box(), undefined);
});
