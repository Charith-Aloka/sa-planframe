// Real AI models and server-rendered review UI. UI state/folder services are isolated from saved projects.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { strToU8, zipSync } from "fflate";

globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, visibilityState: "hidden" };
const server = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: fileURLToPath(new URL("../node_modules/.vite-tests/ai/", import.meta.url)), appType: "custom", server: { middlewareMode: true, watch: null, ws: false }, plugins: [{
  name: "isolated-ai-ui", enforce: "pre", load(id) {
    if (id.replaceAll("\\", "/").endsWith("/storage/projects.ts")) return `
      export const useFolderFiles = (fn) => fn({files:{},unread:[]}); export const useFolderLog = (fn) => fn({changes:[]});
      export const useExternalReview = (fn) => fn({pending:false,problems:[]}); export const useSave = (fn) => fn({state:'none'});
      export const WATCH_MS = 1500; export const addNoteToCode = async()=>({done:[]}); export const knowsCodeFolder = async()=>false;
      export const moveIntoCode = async()=>{}; export const createFromAnswer = async()=>true; export const restoreWindowProject=async()=>{}; export const finishExternalReview=()=>{}; export const reviewExternalChanges=()=>{}; export const saveManually=async()=>{};`;
    if (id.replaceAll("\\", "/").endsWith("/store/useStore.ts")) return `
      export const useStore = (fn) => fn(globalThis.__aiState); useStore.getState = () => globalThis.__aiState;
      export const useEditing = () => !globalThis.__aiState.viewOnly; export const currentView=()=>globalThis.__aiState.project.views[0];`;
  },
}] });
after(() => server.close());
const { projectFiles, readPlanFiles } = await server.ssrLoadModule("/src/model/files.ts");
const { planImport } = await server.ssrLoadModule("/src/model/importPlan.ts");
const { answerFiles } = await server.ssrLoadModule("/src/model/answerFiles.ts");
const { captureBaseline, combineAnswerFiles, prepareAnswer, validateBundle, safePath, AI_LIMITS } = await server.ssrLoadModule("/src/model/aiExchange.ts");
const { focusedProject } = await server.ssrLoadModule("/src/model/aiScope.ts");
const { emptyThreatModel } = await server.ssrLoadModule("/src/model/threatModel.ts");
const { emptySecurity } = await server.ssrLoadModule("/src/model/security.ts");
const { buildPrompt, defaultAsk, threatAsk, securityAsk } = await server.ssrLoadModule("/src/model/aiPrompt.ts");
const { agentPrompt, agentGuide, rootNote, checkCommand } = await server.ssrLoadModule("/src/model/agent.ts");
const { skillFiles } = await server.ssrLoadModule("/src/model/skill.ts");
const { buildContext } = await server.ssrLoadModule("/src/model/context.ts");
const { AiMain, Review, suggestedMode, copyText } = await server.ssrLoadModule("/src/components/ai/AiMain.tsx");
const { zipFolder, unzipPlan, readPicked } = await server.ssrLoadModule("/src/components/ai/zip.ts");
const element = (id, type = "service", name = id) => ({ id, type, name, slug: name.toLowerCase().replaceAll(" ", "-"), body: "", props: [] });
function project() {
  const p = { name: "AI regression", info: { description: "Example", kind: "Web app", stack: "TypeScript", created: "2026-10-22", code: "..", size: "Small" },
    elements: [element("SVC-01"), element("SVC-02", "service", "Other service"), element("ACT-01", "actor", "Branch Staff"), element("ACT-02", "actor", "Support Staff")], relations: [],
    features: [{ id: "FEAT-001", name: "View data", slug: "view-data", priority: "P1", status: "Planned", story: "Read data", actors: ["ACT-01"], touches: ["SVC-01"], steps: {}, criteria: [{ text: "Data appears", done: false }], phase: "PH-1" }],
    phases: [{ id: "PH-1", name: "First release", goal: "First use", release: true }], security: { ...emptySecurity(), notes: "Original notes" }, threatModel: emptyThreatModel(),
    views: [{ id: "overview", name: "Overview", level: "system", frames: [], items: ["SVC-01", "SVC-02", "ACT-01", "ACT-02"].map((id, i) => ({ id, x: i * 400, y: 0 })) }] };
  return planImport(p, readPlanFiles(projectFiles(p, "exchange"), null), { mode: "replace", deleteMissing: false }).project;
}
let base;
beforeEach(() => { base = project(); globalThis.__aiState = { project: base, viewOnly: false, aiBaseline: captureBaseline(base), setAiImport() {}, applyImport() {}, showToast() {} }; });
const files = (p) => projectFiles(p, "2026-10-22");
const imported = (next, mode = "merge") => planImport(base, readPlanFiles(files(next), mode === "merge" ? base : null), { mode, deleteMissing: false });
const render = (input, extra = {}) => renderToStaticMarkup(React.createElement(Review, { imp: { fileName: "answer.zip", files: input, ...extra } }));

test("pasted answers with another name default to merge and expose both choices", () => {
  const next = { ...base, name: "Another project", elements: [base.elements[0]], features: [] };
  assert.equal(suggestedMode(base, files(next)).mode, "merge");
  const html = render(files(next), { pasted: true });
  assert.ok(html.includes('aria-label="How to bring the files in"'));
  assert.ok(html.includes('aria-checked="true" class="on">Merge into this project'));
  assert.ok(html.includes("Create as another project"));
});
for (const [name, update, expected] of [
  ["security notes", p => p.security.notes = "Changed notes", "security"],
  ["phase goals", p => p.phases[0].goal = "Changed goal", "phases"],
  ["feature roles", p => p.features[0].actors = ["ACT-02"], "features.FEAT-001.actors"],
  ["threat facts", p => p.threatModel.facts["SVC-01"] = { authenticates: true }, "threatModel"],
  ["diagram layout", p => p.views[0].items[0].x += 30, "views"],
  ["metadata", p => p.info.stack = "Rust", "info.stack"],
]) test(`${name} enable Apply and appear in the full before/after review`, () => {
  const next = structuredClone(base); update(next);
  const result = imported(next); assert.equal(result.review.changed, true);
  assert.ok(result.review.details.some(d => d.path.includes(expected)), JSON.stringify(result.review.details));
  const html = render(files(next));
  assert.ok(!html.includes('class="btn primary" disabled=""'));
  assert.ok(html.includes("Before and after"));
});
test("complete unchanged project files do not manufacture changes", () => {
  const result = imported(base); assert.equal(result.review.changed, false); assert.deepEqual(result.review.details, []);
});
test("metadata patches update supplied fields while preserving code linkage and omitted fields", () => {
  const read = readPlanFiles({ "planner.json": JSON.stringify({ stack: "Rust", code: "C:/unrelated" }) }, base);
  const result = planImport(base, read, { mode: "merge", deleteMissing: false });
  assert.equal(result.project.info.stack, "Rust"); assert.equal(result.project.info.description, base.info.description); assert.equal(result.project.info.code, "..");
  assert.ok(result.review.metadata.includes("info.stack"));
});
test("explicitly clearing metadata and security notes is a real change", () => {
  const next = structuredClone(base); next.info.description = ""; next.security.notes = "";
  const input = { ...files(next), "security.md": "---\nid: SECURITY\ntype: security\n---\n" };
  const result = planImport(base, readPlanFiles(input, base), { mode: "merge", deleteMissing: false }); assert.equal(result.project.security.notes, ""); assert.equal(result.project.info.description, "");
});
test("parse errors block replacement, missing-file deletion and the real UI", () => {
  const bad = files(base); bad["services/svc-01.md"] = "---\nid: SVC-01\ntype: [broken\n---\n";
  for (const mode of ["merge", "replace"]) {
    const result = planImport(base, readPlanFiles(bad, null), { mode, deleteMissing: true });
    assert.equal(result.review.blocked, true); assert.deepEqual(result.project, base);
  }
  const html = render(bad); assert.ok(html.includes("fix these before applying")); assert.ok(html.includes('class="btn primary" disabled=""'));
});
test("invalid project JSON and missing plan headers cannot become deletions", () => {
  for (const input of [{ "planner.json": "{broken" }, { "services/svc-01.md": "partial write" }]) assert.ok(readPlanFiles(input, base).problems.some(p => p.level === "error"));
});
test("unclosed and duplicate pasted file blocks are rejected; nested fences remain supported", () => {
  assert.ok(answerFiles("File: services/a.md\n~~~~\n---\nid: SVC-01\n---\npartial").problems.length);
  assert.ok(answerFiles("File: a.md\n~~~~\na\n~~~~\nFile: a.md\n~~~~\nb\n~~~~").problems.length);
  const good = answerFiles("File: services/a.md\n~~~~\n```json\n{}\n```\n~~~~");
  assert.deepEqual(good.problems, []); assert.ok(good.files["services/a.md"].includes("```json"));
});
test("an unchanged stale answer preserves a newer local name", () => {
  const baseline = captureBaseline(base), old = files(base), local = structuredClone(base);
  local.elements.find(e => e.id === "SVC-01").name = "Local name";
  const result = prepareAnswer(local, old, baseline);
  assert.ok(result.preserved.includes("services/svc-01.md")); assert.equal(result.conflicts.length, 0);
  const merged = planImport(local, readPlanFiles(result.files, local), { mode: "merge", deleteMissing: false });
  assert.equal(merged.project.elements.find(e => e.id === "SVC-01").name, "Local name");
});
test("concurrent edits conflict and the answer needs explicit file selection", () => {
  const baseline = captureBaseline(base), local = structuredClone(base), answer = structuredClone(base);
  local.elements.find(e => e.id === "SVC-01").name = "Local name"; answer.elements.find(e => e.id === "SVC-01").name = "AI name";
  let result = prepareAnswer(local, files(answer), baseline); const key = "id:SVC-01";
  assert.ok(result.conflicts.some(c => c.key === key)); assert.equal(result.files["services/svc-01.md"], undefined);
  result = prepareAnswer(local, files(answer), baseline, [key]); assert.ok(result.files["services/svc-01.md"]);
});
test("without a baseline existing changes stay local; additions can be reviewed", () => {
  const answer = structuredClone(base); answer.elements[0].name = "AI changed name"; answer.elements.push(element("SVC-03"));
  const result = prepareAnswer(base, files(answer), null);
  assert.ok(result.conflicts.length); assert.ok(result.files["services/svc-03.md"]);
});
test("renaming a file cannot bypass stable-ID conflict detection", () => {
  const baseline = captureBaseline(base), local = structuredClone(base), answer = structuredClone(base);
  local.elements.find(e => e.id === "SVC-01").name = "Local"; answer.elements.find(e => e.id === "SVC-01").slug = "renamed";
  assert.ok(prepareAnswer(local, files(answer), baseline).conflicts.some(c => c.key === "id:SVC-01"));
});
test("a response from an older request cannot borrow the newest export baseline", () => {
  const included = files(base), baseline = captureBaseline(base, included), answer = structuredClone(base);
  answer.info.stack = "An older answer";
  let result = prepareAnswer(base, { ...files(answer), "ai-request.json": '{"request":"older-request"}' }, baseline);
  assert.ok(result.conflicts.some(c => c.key === "file:planner.json"));
  result = prepareAnswer(base, { ...files(answer), "ai-request.json": JSON.stringify({ request: baseline.requestId }) }, baseline);
  assert.ok(!result.conflicts.some(c => c.key === "file:planner.json"));
});
test("an answer changing a file outside the shared scope needs explicit review", () => {
  const selected = { "services/svc-01.md": files(base)["services/svc-01.md"] }, baseline = captureBaseline(base, selected), answer = structuredClone(base);
  answer.elements.find(e => e.id === "SVC-02").body = "Unrequested change";
  const result = prepareAnswer(base, { ...files(answer), "ai-request.json": JSON.stringify({ request: baseline.requestId }) }, baseline);
  assert.ok(result.conflicts.some(c => c.key === "id:SVC-02" && c.reason.includes("outside")));
});
test("metadata-only responses and completed scenario outcomes are reviewable", () => {
  assert.ok(!render({ "planner.json": '{"stack":"Rust"}' }).includes('class="btn primary" disabled=""'));
  base.scenarios = [{ id: "SCN-001", name: "First use", slug: "first-use", goal: "Use it", features: ["FEAT-001"], outcomes: [{ text: "Works", done: false }] }];
  const next = structuredClone(base); next.scenarios[0].outcomes[0].done = true;
  const result = imported(next); assert.ok(result.review.changedScenarios.some(s => s.id === "SCN-001"));
});
test("duplicate IDs, unsafe paths and multiple project roots are rejected", () => {
  assert.throws(() => prepareAnswer(base, { "services/a.md": "---\nid: SVC-01\n---\n", "services/b.md": "---\nid: SVC-01\n---\n" }, null), /same target/);
  for (const path of ["../a.md", "C:/a.md", "/a.md", "x/../a.md"]) assert.throws(() => safePath(path));
  assert.throws(() => validateBundle({ "a/planner.json": "{}", "b/planner.json": "{}" }), /More than one project/);
  assert.throws(() => validateBundle({ "a.md": "a", "A.md": "b" }), /Duplicate/);
});
test("ZIP and loose input reject the same oversize file instead of skipping it", async () => {
  const large = "x".repeat(AI_LIMITS.fileBytes);
  assert.throws(() => unzipPlan(zipFolder("plan", { "large.md": large })), /4 MB/);
  await assert.rejects(readPicked([{ name: "large.md", size: large.length, text: async () => large }]), /4 MB/);
});
test("aggregate limits reject excessive expanded data or file counts", () => {
  assert.throws(() => validateBundle(Object.fromEntries(Array.from({ length: AI_LIMITS.files + 1 }, (_, i) => [`${i}.md`, "x"]))), /1500 files/);
  const text = "x".repeat(3_900_000);
  assert.throws(() => validateBundle(Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`${i}.md`, text]))), /32 MB/);
});
test("normal ZIPs and asynchronous file input preserve all plan files", async () => {
  const bytes = zipSync({ "plan/planner.json": strToU8('{"name":"Plan"}'), "plan/services/a.md": strToU8("---\nid: SVC-01\ntype: service\n---\n") });
  const input = await readPicked([{ name: "answer.zip", size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }]);
  assert.ok(validateBundle(input)["services/a.md"]);
});
test("focused exports omit unrelated parts and focused prompts omit unrelated gaps", () => {
  const p = focusedProject(base, "SVC-01"); assert.ok(p.elements.some(e => e.id === "SVC-01")); assert.ok(!p.elements.some(e => e.id === "SVC-02"));
  const prompt = buildPrompt({ ...defaultAsk(), focus: "SVC-01", scope: ["inside"], gaps: true }, base);
  assert.ok(!prompt.includes("Other service"));
});
test("focused handoffs retain required parents and related feature references", () => {
  base.elements.push({ ...element("EP-01", "endpoint"), parent: "SVC-01" });
  base.relations.push({ id: "R-001", from: "SVC-01", to: "SVC-02", kind: "calls" });
  const p = focusedProject(base, "FEAT-001"); assert.ok(p.elements.some(e => e.id === "SVC-02"));
  const read = readPlanFiles(files(p), null); assert.ok(!read.problems.some(p => /not found/.test(p.text)));
});
test("every planning/security entry point keeps generated threats open and requests evidence", () => {
  for (const ask of [defaultAsk(), { ...defaultAsk(), ...threatAsk() }, { ...defaultAsk(), ...securityAsk() }]) {
    const prompt = buildPrompt(ask, base);
    assert.ok(prompt.includes("Keep generated threats open")); assert.ok(prompt.includes("warning counts")); assert.ok(!prompt.includes("so the threats they stop show as handled"));
  }
  assert.ok(agentPrompt(base, "sync", "My plan", null, "").includes("review and validation"));
});
test("PowerShell checker commands quote spaces, apostrophes and metacharacters", () => {
  const command = checkCommand("My plan's $folder");
  assert.equal(command, "python 'My plan''s $folder/.guide/scripts/check_plan.py' 'My plan''s $folder'");
});
test("failed clipboard fallback returns false; a real copy returns true", async () => {
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async () => { throw Error("Denied"); } } } });
  globalThis.document = { ...globalThis.document, createElement: () => ({ select() {}, remove() {} }), body: { appendChild() {} }, execCommand: () => false };
  assert.equal(await copyText("prompt"), false);
  globalThis.document.execCommand = () => true; assert.equal(await copyText("prompt"), true);
});
test("view-only review cannot apply otherwise valid changes", () => {
  globalThis.__aiState.viewOnly = true; const answer = structuredClone(base); answer.info.stack = "Rust";
  assert.ok(render(files(answer)).includes('class="btn primary" disabled=""'));
});

test("chat instructions support partial answers, complete batches and explicit risk review", () => {
  const prompt = buildPrompt({ ...defaultAsk(), text: "Improve this design" }, base, { partial: true });
  for (const expected of ["partial handoff", "omission is not a deletion", "ai-request.json", "every answer batch", "complete file boundary", "32 MB", "1500 files", "user has explicitly accepted", "never claim it passed"]) assert.ok(prompt.includes(expected), expected);
  assert.ok(!prompt.includes("whole project back"));
});

test("planning a new system through an agent preserves the original folder", () => {
  const prompt = buildPrompt({ ...defaultAsk(), mode: "new", text: "New system" }, base, { folder: "Existing plan" });
  assert.ok(prompt.includes("separate sibling folder"));
  assert.ok(prompt.includes("do not replace existing files"));
  assert.ok(prompt.includes("'<new sibling project folder>'"));
});

test("agent guide, job prompts, root note and build context require verification", () => {
  const entries = [agentGuide(base, "Plan"), rootNote("Plan"), buildContext(base, "FEAT-001", "2026-10-22"), ...["map", "build", "sync"].map(job => agentPrompt(base, job, "Plan", null, ""))];
  for (const text of entries) {
    assert.match(text, /evidence/i);
    assert.match(text, /warning/i);
    assert.match(text, /tests|test results|tests actually run/i);
    assert.ok(!text.includes("Mark everything you find as built"));
  }
  const guide = agentGuide(base, "Plan");
  assert.ok(guide.includes("Columns") || guide.includes("columns stay"));
  assert.ok(guide.includes("uncertain parts planned"));
});

test("downloaded guide and format agree on omitted files, request markers and incomplete answers", () => {
  const bundle = skillFiles();
  for (const path of ["SKILL.md", "reference/format.md"]) {
    const text = bundle[path];
    assert.match(text, /[Oo]mitted files stay local/);
    assert.ok(text.includes("ai-request.json"));
    assert.ok(text.includes("complete file boundary"));
    assert.ok(text.includes("warnings does not prove security"));
    assert.ok(!text.includes("To delete, leave the file out"));
  }
});

test("complete answer batches can repeat their request marker without replacing files or combining different requests", () => {
  const first = { "ai-request.json": '{"request":"one"}', "services/a.md": "first" };
  const result = combineAnswerFiles(first, { "ai-request.json": '{ "request": "one" }', "services/b.md": "second" });
  assert.deepEqual(Object.keys(result).sort(), ["ai-request.json", "services/a.md", "services/b.md"]);
  assert.equal(result["services/a.md"], "first");
  assert.throws(() => combineAnswerFiles(first, { "ai-request.json": '{"request":"two"}' }), /different or invalid request/);
  assert.throws(() => combineAnswerFiles(first, { "services/a.md": "conflicting" }), /already in this answer/);
});

for (const mode of ["chat", "agent"]) for (const step of [1, 2, 3]) test(`${mode} UI shows only workflow step ${step} and indicates its position`, () => {
  Object.assign(globalThis.__aiState, { aiMode: mode, aiStep: step, aiAsk: { ...defaultAsk(), text: "Improve the plan" }, agentAsk: { job: "plan", target: null, text: "" }, source: null, setAiMode() {}, setAiAsk() {}, setAgentAsk() {} });
  const html = renderToStaticMarkup(React.createElement(AiMain));
  for (const n of [1, 2, 3]) assert.equal(html.includes(`id="ai-step-${n}"`), n === step);
  assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
  assert.equal(html.includes('id="ai-ask"'), mode === "chat" && step === 1 || mode === "agent" && step === 2);
  assert.equal(html.includes('aria-label="Chat prompt for manual copying"'), mode === "chat" && step === 2);
  assert.equal(html.includes('aria-label="Choose the zip from the AI"'), mode === "chat" && step === 3);
});
