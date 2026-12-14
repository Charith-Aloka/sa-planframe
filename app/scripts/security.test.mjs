// Real model, store, file round trips and the exported Python checker; synthetic plans only.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { createServer } from "vite";

const memory = new Map();
globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) };
globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, visibilityState: "visible" };
const server = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: fileURLToPath(new URL("../node_modules/.vite-tests/security/", import.meta.url)), server: { middlewareMode: true, watch: null, ws: false }, appType: "custom" });
after(() => server.close());
const sec = await server.ssrLoadModule("/src/model/security.ts");
const { controlState, TRANSPORT, AUTHENTICATION } = await server.ssrLoadModule("/src/model/controls.ts");
const { threatModelOf, emptyThreatModel } = await server.ssrLoadModule("/src/model/threatModel.ts");
const { threatsFor, reviewOf } = await server.ssrLoadModule("/src/model/threatRules.ts");
const { threatReport } = await server.ssrLoadModule("/src/model/threatReport.ts");
const { projectFiles, readPlanFiles } = await server.ssrLoadModule("/src/model/files.ts");
const { useStore } = await server.ssrLoadModule("/src/store/useStore.ts");
const { elementContent, relationContent, threatDrawingContent } = await server.ssrLoadModule("/src/model/content.ts");
const { planSpec } = await server.ssrLoadModule("/src/model/skillData.ts");
const el = (id, type = "service", name = id, props = [], parent) => ({ id, type, name, props, slug: name.toLowerCase().replaceAll(" ", "-"), body: "", ...(parent ? { parent } : {}) });
const rel = (id = "R-001", auth = "", from = "FE-01", to = "SVC-01") => ({ id, from, to, kind: "calls", auth });
const plan = () => ({ name: "Security regression", elements: [el("FE-01", "frontend"), el("SVC-01")], relations: [], features: [], views: [{ id: "overview", name: "Overview", level: "system", frames: [], items: [] }], security: sec.emptySecurity() });
const threat = (patch = {}) => ({ id: "THR-01", on: "SVC-01", stride: "disclosure", severity: "high", status: "open", threat: "Data is exposed", mitigation: "Encrypt it", ...patch });
const openKeys = (p) => sec.securityFindings(p).open.map((f) => f.key);
const load = (p) => useStore.setState({ project: p, viewId: "overview", source: null, sel: null, selection: [], viewOnly: false, past: [], future: [], lastEdit: { key: "", at: 0 }, pendingDelete: null });
beforeEach(() => load(plan()));

for (const input of ["no TLS; no JWT", "TLS disabled", "TLS not enabled", "TLS planned", "will be encrypted", "no TLS; TLS", "private network", "something custom"]) {
  test(`transport does not become present from '${input}'`, () => assert.notEqual(controlState(input, TRANSPORT), "present"));
}
test("positive and absent controls retain distinct states", () => {
  assert.equal(controlState("HTTPS + JWT", TRANSPORT), "present");
  assert.equal(controlState("no JWT", AUTHENTICATION), "absent");
  assert.equal(controlState("mystery", AUTHENTICATION), "unknown");
});
test("negative MFA and encryption-at-rest descriptions keep findings open", () => {
  const p = plan();
  p.elements.push(el("ACT-01", "actor", "Admin", [["auth", "Password; MFA disabled"]]), el("DB-01", "database", "Users DB", [["encryption", "none"]]));
  const table = el("ENT-01", "entity", "users", [], "DB-01");
  table.body = "## Fields\n\n| Name | Type | Rules |\n|---|---|---|\n| email | text | personal |\n";
  p.elements.push(table);
  assert.equal(sec.signIns(p)[0].mfa, false);
  assert.ok(openKeys(p).includes("admin-no-mfa:ACT-01"));
  assert.ok(openKeys(p).includes("data-unencrypted:DB-01"));
  assert.equal(threatModelOf(p).fact("DB-01", "encryptedAtRest").value, false);
  p.elements.find((e) => e.id === "DB-01").props[0][1] = "AES-256 at rest";
  assert.ok(!openKeys(p).includes("data-unencrypted:DB-01"));
});
test("negative column rules cannot establish encryption or hashing", () => {
  assert.equal(sec.isGuarded({ name: "password", type: "text", rules: "secret; no encryption; hashing disabled" }), false);
  assert.equal(sec.isGuarded({ name: "password_hash", type: "text", rules: "secret; bcrypt" }), true);
});
test("negative line controls and a key inventory cannot hide crossing findings", () => {
  const p = plan();
  p.relations.push(rel("R-001", "no TLS; no JWT"));
  sec.addSecret(p.security, { for: "SVC-01", usedBy: ["FE-01"], storedIn: "vault" });
  const m = threatModelOf(p);
  assert.equal(m.fact("R-001", "encrypted").value, false);
  assert.equal(m.fact("R-001", "authenticates").value, false);
  assert.ok(openKeys(p).includes("crossing:R-001"));
  p.relations[0].auth = "";
  assert.equal(sec.guardOf(p, p.relations[0]).authenticates, false);
});
test("each connection in an aggregate must document encryption and sender authentication", () => {
  const p = plan();
  p.relations.push(rel("R-001", "TLS; JWT"), rel("R-002"));
  let m = threatModelOf(p);
  assert.equal(m.flows.length, 1);
  assert.equal(m.fact("R-001", "encrypted").value, false);
  assert.equal(m.fact("R-001", "authenticates").value, false);
  p.relations[1].auth = "mTLS";
  m = threatModelOf(p);
  assert.equal(m.fact("R-001", "encrypted").value, true);
  assert.equal(m.fact("R-001", "authenticates").value, true);
  p.relations[1].auth = "TLS; no JWT";
  m = threatModelOf(p);
  assert.equal(m.fact("R-001", "encrypted").value, true);
  assert.equal(m.fact("R-001", "authenticates").value, false);
});
test("every generated threat stays open even with positive or manually set facts", () => {
  const p = plan(); p.relations.push(rel("R-001", "mTLS; JWT"));
  p.threatModel = emptyThreatModel();
  p.threatModel.facts["R-001"] = { encrypted: true, authenticates: true };
  const list = threatsFor(threatModelOf(p), "R-001");
  assert.ok(list.length >= 3);
  assert.ok(list.every((t) => t.status === "open"));
});
test("roles with the same last word stay separate and stable actor IDs work", () => {
  const p = plan();
  p.elements.push(el("ACT-01", "actor", "Branch Staff"), el("ACT-02", "actor", "Support Staff"));
  const ep = { el: el("EP-01", "endpoint"), auth: "Branch Staff JWT", method: "GET", path: "/branch" };
  let row = sec.accessRow(p, ep, sec.rolesOf(p));
  assert.equal(row.cells["ACT-01"], "yes"); assert.equal(row.cells["ACT-02"], "no");
  row = sec.accessRow(p, { ...ep, auth: "ACT-02 JWT" }, sec.rolesOf(p));
  assert.equal(row.cells["ACT-01"], "no"); assert.equal(row.cells["ACT-02"], "yes");
});
test("blank acceptance cannot suppress a finding in memory or after import", () => {
  const p = plan(); p.security.threats.push(threat());
  p.security.accepted.push({ key: "threat-open:THR-01", why: "  " });
  assert.ok(openKeys(p).includes("threat-open:THR-01"));
  const read = readPlanFiles(projectFiles(p, "2026-10-22"), null);
  assert.ok(read.problems.some((p) => JSON.stringify(p).includes("remains open")));
  assert.ok(openKeys({ ...p, security: read.security }).includes("threat-open:THR-01"));
  sec.acceptFinding(p.security, "threat-open:THR-01", "Reviewed risk");
  assert.ok(!openKeys(p).includes("threat-open:THR-01"));
});
test("shorter role names, empty names and negative permissions cannot grant access", () => {
  const p = plan(); p.elements.push(el("ACT-01", "actor", "Admin"), el("ACT-02", "actor", "Super Admin"), el("ACT-03", "actor", ""));
  const ep = { el: el("EP-01", "endpoint"), auth: "Super Admin JWT", method: "GET", path: "/data" };
  const row = sec.accessRow(p, ep, sec.rolesOf(p));
  assert.equal(row.cells["ACT-01"], "no"); assert.equal(row.cells["ACT-02"], "yes"); assert.equal(row.cells["ACT-03"], "no");
  assert.deepEqual(sec.accessRow(p, { ...ep, auth: "no Admin; Super Admin JWT" }, sec.rolesOf(p)).roles, ["ACT-02"]);
  assert.equal(sec.accessRow(p, { ...ep, auth: "not public" }, sec.rolesOf(p)).kind, "missing");
  assert.equal(sec.accessRow(p, { ...ep, auth: "public; no auth" }, sec.rolesOf(p)).kind, "anyone");
});
test("explicitly disabled MFA is not overridden by an inherited identity rule", () => {
  const p = plan();
  p.elements.push(el("ACT-01", "actor", "Admin", [["enters via", "[[Identity]]; MFA disabled"]]), el("ID-01", "identity", "Identity", [["policy", "Admin requires MFA"]]));
  assert.equal(sec.signIns(p)[0].mfa, false);
});
test("negative process rules cannot establish validation, auditing or least privilege", () => {
  const p = plan(); p.elements[1].body = "## Rules\n\n- Input validation disabled\n- No audit logging\n- Least privilege planned\n";
  const m = threatModelOf(p);
  for (const fact of ["validatesInput", "logs", "leastPrivilege"]) assert.equal(m.fact("SVC-01", fact).value, false, fact);
});
test("a negative connection note cannot inherit positive authentication", () => {
  const p = plan(); p.elements[1].props.push(["auth check", "JWT verified"]);
  p.relations.push({ ...rel(), note: "TLS; no JWT" });
  assert.equal(sec.guardOf(p, p.relations[0]).encrypted, true);
  assert.equal(sec.guardOf(p, p.relations[0]).authenticates, false);
});
test("diagram deletion asks for notes, names, facts and scope decisions even without flows", () => {
  const p = plan(); p.threatModel = emptyThreatModel();
  const fresh = { id: "TM-01", name: "New process", kind: "process", note: "", x: 0, y: 0 };
  p.threatModel.shapes.push(fresh);
  assert.deepEqual(threatDrawingContent(p, "TM-01"), []);
  fresh.note = "Keep this note";
  assert.ok(threatDrawingContent(p, "TM-01").includes("its notes"));
  fresh.note = ""; fresh.name = "New partner design";
  assert.ok(threatDrawingContent(p, "TM-01").some((s) => s.includes("its name")));
  fresh.name = "New process"; p.threatModel.facts["TM-01"] = { authenticates: false };
  assert.ok(threatDrawingContent(p, "TM-01").some((s) => s.includes("security decision")));
  delete p.threatModel.facts["TM-01"]; p.threatModel.outOfScope["TM-01"] = "Reviewed separately";
  assert.ok(threatDrawingContent(p, "TM-01").some((s) => s.includes("security decision")));
});
test("all severities appear in Checks, unknown key storage needs review", () => {
  const p = plan(); p.security.threats.push(threat({ severity: "medium" }), threat({ id: "THR-02", severity: "low" }));
  sec.addSecret(p.security, { name: "Service key", storedIn: "The special box" });
  assert.equal(sec.keyPlace(p, p.security.secrets[0]).place, "unknown");
  assert.ok(openKeys(p).includes("secret-place:KEY-01"));
  assert.deepEqual(sec.securityFindings(p).open.filter((f) => f.key.startsWith("threat-open:")).map((f) => f.severity), ["medium", "low"]);
});
test("deleting a part asks, preserves its threat, survives file round trips and can be undone", () => {
  const p = plan(); p.security.threats.push(threat()); load(p);
  useStore.getState().askDeleteElement("SVC-01");
  assert.ok(useStore.getState().pendingDelete?.details.some((s) => s.includes("linked threat")));
  useStore.getState().confirmDelete();
  let saved = useStore.getState().project;
  assert.equal(saved.security.threats[0].on, "");
  assert.equal(saved.security.threats[0].removedTarget, "SVC-01");
  assert.ok(openKeys(saved).includes("threat-target:THR-01"));
  const read = readPlanFiles(projectFiles(saved, "2026-10-22"), null);
  assert.equal(read.security.threats[0].removedTarget, "SVC-01");
  useStore.getState().undo();
  saved = useStore.getState().project;
  assert.equal(saved.security.threats[0].on, "SVC-01"); assert.equal(saved.security.threats[0].removedTarget, undefined);
});
test("deletion preview includes descendant threats, line threats, keys, checklist and control decisions", () => {
  const p = plan(); p.elements.push(el("EP-01", "endpoint", "GET /data", [], "SVC-01"));
  p.relations.push(rel("R-001", "", "FE-01", "EP-01"));
  p.security.threats.push(threat({ on: "R-001" }));
  sec.addSecret(p.security, { usedBy: ["EP-01"] }); sec.addCheckItem(p.security, { links: ["EP-01"] });
  p.threatModel = emptyThreatModel(); p.threatModel.facts["EP-01"] = { authenticates: true };
  const details = elementContent(p, "SVC-01").join(" ");
  for (const word of ["linked threat", "key", "checklist", "security decision"]) assert.ok(details.includes(word), details);
  assert.ok(relationContent(p, "R-001").some((s) => s.includes("linked threat")));
});
test("removing a custom diagram shape or flow preserves its threats", () => {
  const p = plan(); p.threatModel = emptyThreatModel();
  p.threatModel.shapes.push({ id: "TM-01", name: "Partner", kind: "interactor", note: "Important", x: 0, y: 0 });
  p.threatModel.flows.push({ id: "TF-01", from: "TM-01", to: "SVC-01", label: "Data", protects: "mTLS" });
  p.security.threats.push(threat({ on: "TF-01" })); load(p);
  const doc = structuredClone(p.threatModel); doc.shapes = []; doc.flows = [];
  useStore.getState().saveThreatModel(doc);
  assert.equal(useStore.getState().project.security.threats[0].removedTarget, "TF-01");
});
test("blank acceptance stays blank through saves even when a mitigation is written", () => {
  const p = plan(); p.security.threats.push(threat({ status: "accepted", acceptanceReason: "" }));
  const read = readPlanFiles(projectFiles(p, "2026-10-22"), null);
  assert.equal(read.security.threats[0].acceptanceReason, "");
  assert.ok(openKeys({ ...p, security: read.security }).includes("threat-acceptance:THR-01"));
});
test("legacy accepted threats retain their old reason without losing the mitigation", () => {
  const p = plan(); p.security.threats.push(threat({ status: "accepted" }));
  const files = Object.fromEntries(Object.entries(projectFiles(p, "2026-10-22")).map(([path, content]) => [path, content.replace(/^\s*acceptance reason:.*\r?\n/gm, "")]));
  const read = readPlanFiles(files, null);
  assert.equal(read.security.threats[0].acceptanceReason, "Encrypt it");
  assert.equal(read.security.threats[0].mitigation, "Encrypt it");
});
test("empty and entirely hidden models cannot pass coverage or the full review", () => {
  for (const p of [{ ...plan(), elements: [] }, { ...plan(), threatModel: { ...emptyThreatModel(), hidden: ["FE-01", "SVC-01"] } }]) {
    const review = reviewOf(p, threatModelOf(p));
    assert.equal(review.find((r) => r.id === "covered").ok, false);
    assert.equal(review.find((r) => r.id === "assessed").ok, false);
    assert.ok(review.some((r) => r.detail.includes("Not assessed") || r.detail.includes("not assessed")));
  }
});
test("hidden nodes and their implicit flows remain in coverage unless explicitly excluded", () => {
  const p = plan(); p.relations.push(rel()); p.threatModel = emptyThreatModel(); p.threatModel.hidden = ["FE-01"];
  let m = threatModelOf(p);
  assert.equal(m.hiddenFlows.length, 1);
  assert.equal(reviewOf(p, m).find((r) => r.id === "assessed").targets.length, 2);
  p.threatModel.outOfScope = { "FE-01": "Reviewed external client separately", "R-001": "Connection reviewed separately" };
  m = threatModelOf(p);
  assert.equal(reviewOf(p, m).find((r) => r.id === "assessed").ok, true);
  p.threatModel.outOfScope["FE-01"] = "";
  assert.equal(reviewOf(p, threatModelOf(p)).find((r) => r.id === "scope").ok, false);
});
test("nested connections participate in crossing checks", () => {
  const p = plan(); p.elements.push(el("EP-01", "endpoint", "GET /data", [], "SVC-01")); p.relations.push(rel("R-001", "", "FE-01", "EP-01"));
  assert.ok(openKeys(p).includes("crossing:R-001"));
});
test("report includes removed targets, acceptance reasons and coverage limitations", () => {
  const p = plan(); p.security.threats.push(threat({ on: "", removedTarget: "OLD-01", status: "accepted", acceptanceReason: "Reviewed separately" }));
  const report = threatReport(p, threatModelOf(p), "2026-10-22");
  for (const word of ["OLD-01", "Reviewed separately", "implementation has not been verified", "Review coverage"]) assert.ok(report.includes(word), word);
});

test("exported Python checker flags disabled controls, blank acceptance, unknown keys and all threat severities", async () => {
  const temporaryBase = resolve(tmpdir());
  const dir = await mkdtemp(join(temporaryBase, "planner-security-"));
  try {
    await writeFile(join(dir, "plan_spec.json"), JSON.stringify(planSpec()));
    await writeFile(join(dir, "check_plan.py"), await readFile(new URL("../src/skill/scripts/check_plan.py", import.meta.url)));
    const p = plan(); p.relations.push(rel("R-001", "no TLS; no JWT"), { ...rel("R-002"), note: "TLS; no JWT" });
    p.elements[1].props.push(["auth check", "JWT verified"]);
    p.elements.push(el("ACT-01", "actor", "Admin", [["auth", "Password; MFA disabled"]]));
    p.security.threats.push(threat({ severity: "medium" }), threat({ id: "THR-02", severity: "low" }), threat({ id: "THR-03", severity: "low", status: "accepted", acceptanceReason: "" }));
    const db = el("DB-01", "database", "Users DB", [["encryption", "none"]]);
    const table = el("ENT-01", "entity", "users", [], "DB-01");
    table.body = "## Fields\n\n| Name | Type | Rules |\n|---|---|---|\n| email | text | personal |\n| password | text | secret; no encryption |\n";
    p.elements.push(db, table);
    p.threatModel = emptyThreatModel(); p.threatModel.hidden = ["FE-01", "SVC-01", "ACT-01", "DB-01"];
    p.security.accepted.push({ key: "threat-open:THR-01", why: "" });
    sec.addSecret(p.security, { name: "Key", storedIn: "Special box" });
    for (const [path, content] of Object.entries(projectFiles(p, "2026-10-22"))) {
      const target = resolve(dir, "project", path);
      assert.ok(target.startsWith(resolve(dir, "project") + sep));
      await mkdir(resolve(target, ".."), { recursive: true }); await writeFile(target, content);
    }
    const result = spawnSync("python", [join(dir, "check_plan.py"), join(dir, "project")], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    for (const key of ["crossing:R-001", "crossing:R-002", "admin-no-mfa:ACT-01", "threat-open:THR-01", "threat-open:THR-02", "threat-acceptance:THR-03", "secret-place:KEY-01", "data-unencrypted:DB-01", "secret-column:ENT-01.password", "model-unassessed", "model-coverage:SVC-01"]) assert.ok(result.stdout.includes(`[security ${key}]`), result.stdout);
  } finally {
    assert.ok(resolve(dir).startsWith(temporaryBase + sep) && dir.includes("planner-security-"));
    await rm(dir, { recursive: true, force: true });
  }
});
