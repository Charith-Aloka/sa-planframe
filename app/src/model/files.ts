// The project as a folder of files, and back. This is the format the Claude skill writes:
//   planner.json            format, version, project name and what it is (description, kind, size, stack, created),
//                           and the phases it is built in, in order
//   <folder>/<slug>.md      one symbol: YAML header (id, type, name, fields, relations) and Markdown notes
//   <folder>/<owner>/...    symbols inside another one, e.g. services/ticket-service/api/post-tickets.md
//   features/<slug>.md      one feature: header (status, phase, touches, steps) and Markdown story and criteria
//   scenarios/<slug>.md     one business scenario: header (its features in order) and Markdown goal and outcomes
//   security.md             the security plan: keys, threats, checklist and accepted findings
//   threat-model.json       the threat model diagram as drawn: trust boundaries, where things are, shapes and flows
//                           drawn on it only, facts set by hand and what is out of scope (only once it was changed)
//   *.canvas                one diagram: positions only, in JSON Canvas format

import { parse, stringify } from "yaml";
import { ASYNC_KINDS, PRIORITIES, STATUSES, TOP_FOLDERS, TYPES, defaultKind } from "./catalog";
import { sizeOf } from "./edits";
import { elementById, featurePath, filePath, nextId, projectPaths, scenarioPath, slugify, viewFile } from "./paths";
import { scenariosOf } from "./scenarios";
import { phaseLabel, phasesOf, resolvePhase } from "./phases";
import { buildCount, buildOf, isBuildable, readBuild, readYes } from "./build";
import { hasSecurity, readSeverity, readStride, readThreatStatus, strideText } from "./security";
import type {
  BuildStatus, CheckItem, Criterion, DfdKind, ElementType, Feature, FeatureStatus, Frame, Phase, PlanElement, Priority, Project, ProjectInfo, Prop, Relation, Scenario, Secret, Security, Step, Threat,
  ThreatModelDoc, TmFact, View, ViewItem, Zone,
} from "./types";

export const FORMAT = "nex6one-planner";
/** 2 added use case flows (`flow`). Version 1 files read the same, without flows. */
export const FORMAT_VERSION = 2;

/** Text files by their path inside the project folder. */
export type PlanFiles = Record<string, string>;

export type Problem = { level: "error" | "warning"; file: string; text: string };

// ---------------------------------------------------------------- writing

const yamlText = (data: unknown) => stringify(data, { lineWidth: 0 }).trimEnd();
const markdown = (front: Record<string, unknown>, body: string) => `---\n${yamlText(front)}\n---\n${body}`;

/** Fields as a map. Blank rows are left out; repeated names get a number. */
export function propsMap(props: Prop[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const [rawKey, value] of props) {
    const k = rawKey.trim() || (value.trim() ? "field" : "");
    if (!k) continue;
    let key = k;
    for (let n = 2; out.has(key); n++) key = `${k} (${n})`;
    out.set(key, value);
  }
  return out;
}

function relationFront(r: Relation) {
  const out: Record<string, unknown> = { id: r.id, to: r.to, kind: r.kind };
  if (r.note) out.note = r.note;
  if (!!r.async !== ASYNC_KINDS.has(r.kind)) out.async = !!r.async;
  if (r.auth?.trim()) out.auth = r.auth.trim();
  return out;
}

export function elementText(p: Project, el: PlanElement): string {
  const front: Record<string, unknown> = { id: el.id, type: el.type, name: el.name };
  if (el.sub) front.sub = el.sub;
  if (el.parent) front.parent = el.parent;
  // How far it is built, where it is in the code, and whether it was added while building: header keys a coding agent writes too.
  if (el.build && el.build !== "planned") front.build = el.build;
  if (el.code?.trim()) front.code = el.code.trim();
  if (el.unplanned) front.unplanned = true;
  const fields = propsMap(el.props);
  if (fields.size) front.fields = fields;
  const lines = p.relations.filter((r) => r.from === el.id).map(relationFront);
  if (lines.length) front.relations = lines;
  if (el.flow?.length) front.flow = el.flow.map((st) => ({ ...(st.from ? { from: st.from } : {}), ...(st.to ? { to: st.to } : {}), text: st.text, ...(st.fail ? { fail: st.fail } : {}) }));
  return markdown(front, `# ${el.name}\n${el.body.trim() ? `\n${el.body.trimEnd()}\n` : ""}`);
}

export function featureText(f: Feature): string {
  const front: Record<string, unknown> = { id: f.id, type: "feature", name: f.name, status: f.status, priority: f.priority };
  if (f.phase) front.phase = f.phase;
  if (f.unplanned) front.unplanned = true;
  if (f.actors.length) front.actors = f.actors;
  front.touches = f.touches;
  const steps = Object.entries(f.steps).filter(([, list]) => list.length);
  if (steps.length) {
    front.steps = new Map(steps.map(([owner, list]) => [owner, list.map((s) => ({ ...(s.from ? { from: s.from } : {}), ...(s.to ? { to: s.to } : {}), text: s.text }))]));
  }
  const criteria = f.criteria.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`).join("\n");
  return markdown(front, `# ${f.name}\n\n## Story\n${f.story.trim() ? `${f.story.trimEnd()}\n` : ""}\n## Acceptance criteria\n${criteria ? `${criteria}\n` : ""}`);
}

export function scenarioText(s: Scenario): string {
  const front: Record<string, unknown> = { id: s.id, type: "scenario", name: s.name, features: s.features };
  const outcomes = s.outcomes.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`).join("\n");
  return markdown(front, `# ${s.name}\n\n## Goal\n${s.goal.trim() ? `${s.goal.trimEnd()}\n` : ""}\n## Outcomes\n${outcomes ? `${outcomes}\n` : ""}`);
}

export function canvasText(p: Project, v: View, paths = projectPaths(p)): string {
  const nodes: Record<string, unknown>[] = v.frames.map((f) => ({
    id: f.id, type: "group", x: f.x, y: f.y, width: f.w, height: f.h,
    ...(f.label ? { label: f.label } : {}), ...(f.tone === "boundary" ? { boundary: true } : {}), ...(f.members ? { members: f.members } : {}),
    ...(f.tone === "group" && f.edited !== undefined ? { edited: f.edited } : {}),
  }));
  for (const i of v.items) {
    const el = elementById(p, i.id);
    if (!el) continue;
    const z = sizeOf(el.type);
    nodes.push({ id: i.id, type: "file", file: paths.get(el.id) ?? filePath(p, el), x: i.x, y: i.y, width: z.w, height: z.h, ...(i.ref ? { ref: true } : {}) });
  }
  const meta = { id: v.id, name: v.name, level: v.level, ...(v.owner ? { owner: v.owner } : {}), ...(v.erd ? { erd: true } : {}) };
  return `${JSON.stringify({ planner: meta, nodes, edges: [] }, null, 2)}\n`;
}

/** Keys with nothing in them are left out; the ID, and yes/no values, always stay. */
const filled = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([k, v]) => k === "id" || typeof v === "boolean" || (Array.isArray(v) ? v.length > 0 : String(v ?? "").trim() !== "")));

/** security.md: the keys, threats, checklist and accepted findings. Null when the project has none. */
export function securityText(p: Project): string | null {
  const sec = p.security;
  if (!hasSecurity(sec)) return null;
  const front: Record<string, unknown> = { id: "SECURITY", type: "security" };
  if (sec.secrets.length) {
    front.secrets = sec.secrets.map((s) =>
      filled({ id: s.id, name: s.name, kind: s.kind, for: s.for, "used by": s.usedBy, "stored in": s.storedIn, rotation: s.rotation, note: s.note }));
  }
  if (sec.threats.length) {
    front.threats = sec.threats.map((t) =>
      ({ ...filled({ id: t.id, target: t.on, "removed target": t.removedTarget, stride: strideText(t.stride), severity: t.severity, status: t.status, threat: t.threat, mitigation: t.mitigation }), "acceptance reason": t.acceptanceReason ?? (t.status === "accepted" ? t.mitigation : "") }));
  }
  if (sec.checklist.length) {
    front.checklist = sec.checklist.map((c) => filled({ id: c.id, standard: c.standard, item: c.text, done: c.done, note: c.note, links: c.links }));
  }
  if (sec.accepted.length) front.accepted = sec.accepted.map((a) => filled({ check: a.key, why: a.why }));
  return markdown(front, `# Security\n${sec.notes.trim() ? `\n${sec.notes.trimEnd()}\n` : ""}`);
}

function readme(p: Project, files: Map<string, string>): string {
  const cell = (s: string) => s.replace(/\|/g, "\\|");
  const tops = p.elements.filter((e) => !e.parent).length;
  const info = p.info;
  const scenarios = scenariosOf(p);
  const about = info
    ? [
        ...(info.description.trim() ? [info.description.trim(), ""] : []),
        ...(info.kind ? [`- Kind: ${info.kind}`] : []),
        ...(info.size?.trim() ? [`- Size: ${info.size.trim()}`] : []),
        ...(info.stack.trim() ? [`- Main technologies: ${info.stack.trim()}`] : []),
        ...(info.created ? [`- Created: ${info.created}`] : []),
        "",
      ]
    : [];
  return [
    `# ${p.name}`,
    "",
    ...about,
    `A SA Planframe project: ${tops} system-level symbols, ${p.elements.length - tops} parts inside them, ${p.features.length} features${scenarios.length ? ` in ${scenarios.length} business scenarios` : ""} and ${p.views.length} diagrams.`,
    "Each symbol, feature and business scenario is one Markdown file. A line between two symbols is written in the file of the symbol it starts from.",
    "The .canvas files only hold positions on the diagrams. The nex6one-planner skill describes the format in full.",
    "",
    "## Symbols",
    "| ID | Name | Type | Inside | File |",
    "|---|---|---|---|---|",
    ...p.elements.map((e) => `| ${e.id} | ${cell(e.name)} | ${e.type} | ${e.parent ?? ""} | ${files.get(e.id) ?? ""} |`),
    "",
    ...(phasesOf(p).length
      ? [
          "## Phases",
          "The product is built and shipped in these phases, in order. Each feature's `phase` says which one it is in; a release is published to the people who use it.",
          "",
          "| ID | Phase | Release | Target | Features | Goal |",
          "|---|---|---|---|---|---|",
          ...phasesOf(p).map((ph) => `| ${ph.id} | ${cell(phaseLabel(p, ph))} | ${ph.release ? "yes" : ""} | ${cell(ph.target ?? "")} | ${p.features.filter((f) => f.phase === ph.id).map((f) => f.id).join(", ")} | ${cell(ph.goal.replace(/\s+/g, " ").trim())} |`),
          "",
        ]
      : []),
    "## Features",
    ...(phasesOf(p).length
      ? [
          "| ID | Name | Status | Priority | Phase | File |",
          "|---|---|---|---|---|---|",
          ...p.features.map((f) => `| ${f.id} | ${cell(f.name)} | ${f.status} | ${f.priority} | ${f.phase ?? ""} | ${files.get(f.id) ?? ""} |`),
        ]
      : [
          "| ID | Name | Status | Priority | File |",
          "|---|---|---|---|---|",
          ...p.features.map((f) => `| ${f.id} | ${cell(f.name)} | ${f.status} | ${f.priority} | ${files.get(f.id) ?? ""} |`),
        ]),
    "",
    ...(scenarios.length
      ? [
          "## Business scenarios",
          "Each lists its features in the order they happen.",
          "",
          "| ID | Name | Features | File |",
          "|---|---|---|---|",
          ...scenarios.map((sc) => `| ${sc.id} | ${cell(sc.name)} | ${sc.features.join(", ")} | ${files.get(sc.id) ?? ""} |`),
          "",
        ]
      : []),
    ...buildLines(p),
    ...(hasSecurity(p.security)
      ? [
          "## Security",
          `${files.get("SECURITY") ?? "security.md"}: ${p.security.secrets.length} keys, ${p.security.threats.length} threats (${p.security.threats.filter((t) => t.status === "open").length} open), ${p.security.checklist.length} checklist items (${p.security.checklist.filter((c) => c.done).length} done), ${p.security.accepted.length} accepted findings.`,
          "Who may call each endpoint is its auth field; what protects a line is its auth; sensitive columns are marked in their rules.",
          ...(p.threatModel
            ? [`threat-model.json: the threat model diagram as drawn in the app (${p.threatModel.boundaries.length} trust boundaries, ${p.threatModel.shapes.length} shapes drawn on it only). Keep it as it is.`]
            : []),
          "",
        ]
      : []),
  ].join("\n");
}

/** The README's Build section: how far the plan is built, and what was added while building. Nothing until something is. */
function buildLines(p: Project): string[] {
  const parts = buildCount(p.elements);
  const added = [...p.elements.filter((e) => e.unplanned), ...p.features.filter((f) => f.unplanned)];
  if (!parts.done && !parts.building && !added.length && !p.elements.some((e) => e.code)) return [];
  const open = p.elements.filter((e) => isBuildable(e.type) && buildOf(e) === "building");
  return [
    "## Build",
    `${parts.done} of ${parts.total} parts are built, ${parts.building} are being built. Each part's header says how far it is built in \`build\` (planned, building or done), and where it is in the code in \`code\`.`,
    ...(open.length ? ["", `Being built: ${open.map((e) => `${e.name} (${e.id})`).join(", ")}.`] : []),
    ...(added.length ? ["", `Added while building, not planned first (\`unplanned: true\`): ${added.map((x) => `${x.name} (${x.id})`).join(", ")}.`] : []),
    "",
  ];
}

/** Every file of the project, ready to zip. */
export function projectFiles(p: Project, today: string): PlanFiles {
  const out: PlanFiles = {};
  const where = projectPaths(p);
  const put = (path: string, id: string, text: string) => {
    const at = where.get(id) ?? path;
    out[at] = text;
    where.set(id, at);
  };
  // Where the code is, only when it is said.
  const { code, ...about } = p.info ?? ({} as Partial<ProjectInfo>);
  const phases = phasesOf(p).map((ph) => ({ id: ph.id, name: ph.name, goal: ph.goal, release: ph.release, ...(ph.target?.trim() ? { target: ph.target.trim() } : {}) }));
  out["planner.json"] = `${JSON.stringify({ format: FORMAT, version: FORMAT_VERSION, name: p.name, ...about, ...(code?.trim() ? { code: code.trim() } : {}), ...(phases.length ? { phases } : {}), exported: today }, null, 2)}\n`;
  out["README.md"] = "";
  for (const el of p.elements) put(filePath(p, el), el.id, elementText(p, el));
  for (const f of p.features) put(featurePath(f), f.id, featureText(f));
  for (const sc of scenariosOf(p)) put(scenarioPath(sc), sc.id, scenarioText(sc));
  for (const v of p.views) put(viewFile(p, v), v.id, canvasText(p, v, where));
  const sec = securityText(p);
  if (sec) put("security.md", "SECURITY", sec);
  if (p.threatModel) out["threat-model.json"] = threatModelText(p.threatModel);
  out["README.md"] = readme(p, where);
  return out;
}

// ---------------------------------------------------------------- reading

/** A plan read from files, with every reference checked. Relations without an id get one when they are applied. */
export type ReadPlan = {
  /** Metadata keys actually supplied, so partial responses do not erase omitted values. */
  metadataKeys?: string[];
  name?: string;
  info?: ProjectInfo;
  version?: number;
  elements: PlanElement[];
  relations: (Omit<Relation, "id"> & { id?: string })[];
  features: Feature[];
  scenarios: Scenario[];
  /** The phases planner.json lists, when it lists any (an empty list says there are none). */
  phases?: Phase[];
  views: View[];
  /** What security.md holds, when the files have one. */
  security?: Security;
  /** The threat model diagram as drawn, when the files have one. */
  threatModel?: ThreatModelDoc;
  problems: Problem[];
  /** Files that held a symbol, feature, scenario, diagram or the security plan. */
  read: number;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);

/** Any YAML value as text: lists become "a, b", maps become "k: v; k: v". */
function text(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (Array.isArray(v)) return v.map(text).join(", ");
  if (isObj(v)) return Object.entries(v).map(([k, x]) => `${k}: ${text(x)}`).join("; ");
  return String(v);
}

/** A YAML list, or a comma-separated string, as a list of strings. */
function list(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => text(isObj(x) ? (x.id ?? x.to ?? x.name) : x).trim()).filter(Boolean);
  if (typeof v === "string") return v.split(",").map((s) => s.trim()).filter(Boolean);
  return [];
}

const TYPE_ALIASES: Record<string, ElementType> = {
  flowdiagram: "flowchart", flowchartdiagram: "flowchart", terminator: "startend", processstep: "task",
  io: "inputoutput", dataio: "inputoutput", predefinedprocess: "subprocess", subroutine: "subprocess",
  multipledocuments: "multidocument", preparationstep: "preparation", initialization: "preparation",
  onpageconnector: "connector", onpagereference: "connector", offpageconnector: "offpage", offpagereference: "offpage",
  user: "actor", person: "actor", role: "actor", persona: "actor", customer: "actor",
  webapp: "frontend", web: "frontend", website: "frontend", spa: "frontend", ui: "frontend", site: "frontend",
  mobileapp: "mobile", ios: "mobile", android: "mobile", desktopapp: "desktop",
  microservice: "service", backend: "service", backendservice: "service", monolith: "server",
  apigateway: "gateway", bff: "gateway", db: "database", sql: "database", rdbms: "database", relationaldatabase: "database",
  documentdb: "nosql", redis: "cache", messagequeue: "queue", mq: "queue", bus: "queue", eventbus: "queue", broker: "queue",
  kafka: "topic", eventstream: "topic", thirdparty: "external", saas: "external", externalsystem: "external", externalservice: "external",
  idp: "identity", auth: "identity", identityprovider: "identity", lambda: "function", serverless: "function", serverlessfunction: "function",
  cron: "job", scheduledjob: "job", backgroundworker: "worker", table: "entity", usecases: "usecase", handler: "usecase",
  repository: "adapter", lb: "loadbalancer", llm: "mlmodel", aimodel: "mlmodel", k8s: "cluster", kubernetes: "cluster",
  bucket: "storage", objectstorage: "storage", s3: "storage", filestorage: "storage", searchengine: "searchindex", elasticsearch: "searchindex",
  pos: "kiosk", browserextension: "extension", chromeextension: "extension", addon: "extension", statemanagement: "statestore",
  saga: "workflow", orchestration: "workflow", orchestrator: "workflow", temporal: "workflow", interceptor: "middleware",
  graph: "graphdb", graphdatabase: "graphdb", neo4j: "graphdb", sheet: "spreadsheet", excel: "spreadsheet", googlesheets: "spreadsheet",
  enumeration: "enum", lookup: "enum", valuelist: "enum", email: "notification", sms: "notification", push: "notification",
  pushnotification: "notification", websocket: "realtime", signalr: "realtime", sse: "realtime", paas: "hosting", apphosting: "hosting",
  servicemesh: "mesh", istio: "mesh", cert: "certificate", tlscertificate: "certificate", auditlog: "audit", audittrail: "audit",
  ipaas: "integration", esb: "integration", zapier: "integration", systemprompt: "prompt", agenttool: "aitool", functiontool: "aitool",
  mcpserver: "mcp", rag: "knowledge", knowledgebase: "knowledge", eval: "evaluation", evals: "evaluation", tracking: "analytics",
  containerregistry: "registry", artifacts: "registry", terraform: "iac", infrastructureascode: "iac", tests: "test", testsuite: "test",
  playbook: "runbook", start: "startend", end: "startend", wait: "timer", delay: "timer", states: "statemachine", status: "statemachine",
  kpi: "goal", okr: "goal", objective: "goal", tier: "pricing", price: "pricing", seed: "script",
  openquestion: "question", tbd: "question", nfr: "quality", nonfunctional: "quality", nonfunctionalrequirement: "quality",
};

function resolveType(raw: string): ElementType | undefined {
  const k = raw.trim().toLowerCase();
  if (Object.hasOwn(TYPES, k)) return k as ElementType;
  const squashed = k.replace(/[\s_/-]+/g, "");
  if (Object.hasOwn(TYPES, squashed)) return squashed as ElementType;
  const byLabel = (Object.keys(TYPES) as ElementType[]).find((t) => TYPES[t].label.toLowerCase().replace(/[\s_/-]+/g, "") === squashed);
  return byLabel ?? (Object.hasOwn(TYPE_ALIASES, squashed) ? TYPE_ALIASES[squashed] : undefined);
}

function normStatus(raw: string): FeatureStatus | undefined {
  const k = raw.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  const hit = STATUSES.find((s) => s.toLowerCase() === k);
  if (hit) return hit;
  if (["todo", "to do", "new", "idea", "open"].includes(k)) return "Backlog";
  if (["ready", "next", "planned next", "scheduled"].includes(k)) return "Planned";
  if (["doing", "wip", "in progress", "started", "active", "inprogress"].includes(k)) return "In progress";
  if (["complete", "completed", "finished", "shipped", "released", "closed"].includes(k)) return "Done";
  return undefined;
}

function normPriority(raw: string): Priority | undefined {
  const k = raw.trim().toLowerCase();
  const hit = PRIORITIES.find((p) => p.toLowerCase() === k);
  if (hit) return hit;
  if (["1", "high", "critical", "must", "urgent"].includes(k)) return "P1";
  if (["2", "medium", "normal", "should"].includes(k)) return "P2";
  if (["3", "low", "could", "nice to have"].includes(k)) return "P3";
  return undefined;
}

function splitFront(src: string): { front: string; body: string } | null {
  const m = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)([\s\S]*)$/.exec(src);
  return m ? { front: m[1] ?? "", body: m[2] } : null;
}

/** The "# Title" line at the top of the notes, and the notes without it. */
function splitTitle(body: string): { title?: string; rest: string } {
  const m = /^\s*#[ \t]+(.+?)[ \t]*(?:\n|$)/.exec(body);
  if (!m) return { rest: body.trim() };
  return { title: m[1].replace(/\s+#+$/, "").trim(), rest: body.slice(m[0].length).replace(/^(?:[ \t]*\n)+/, "").trimEnd() };
}

function featureSections(rest: string): { story: string; criteria: Criterion[] } {
  const sections = new Map<string, string[]>([["", []]]);
  let current = "";
  for (const line of rest.split("\n")) {
    const h = /^#{2,}\s+(.+?)\s*$/.exec(line);
    if (h) {
      current = h[1].toLowerCase();
      sections.set(current, []);
    } else sections.get(current)?.push(line);
  }
  const find = (...names: string[]) => [...sections.entries()].find(([k]) => k && names.some((n) => k.startsWith(n)))?.[1];
  const story = (find("story", "user story", "what and why", "description", "why", "summary") ?? sections.get("") ?? []).join("\n").trim();
  const criteria = (find("acceptance", "criteria", "done when") ?? []).flatMap((line) => {
    const m = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/.exec(line);
    return m && m[2].trim() ? [{ done: m[1]?.toLowerCase() === "x", text: m[2].trim() }] : [];
  });
  return { story, criteria };
}

/** A scenario's notes: the goal, and the outcomes as a checklist. */
function scenarioSections(rest: string): { goal: string; outcomes: Criterion[] } {
  const sections = new Map<string, string[]>([["", []]]);
  let current = "";
  for (const line of rest.split("\n")) {
    const h = /^#{2,}\s+(.+?)\s*$/.exec(line);
    if (h) {
      current = h[1].toLowerCase();
      sections.set(current, []);
    } else sections.get(current)?.push(line);
  }
  const find = (...names: string[]) => [...sections.entries()].find(([k]) => k && names.some((n) => k.startsWith(n)))?.[1];
  const goal = (find("goal", "what and why", "why", "description", "summary", "story") ?? sections.get("") ?? []).join("\n").trim();
  const outcomes = (find("outcome", "success", "acceptance", "criteria", "done when", "measure") ?? []).flatMap((line) => {
    const m = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/.exec(line);
    return m && m[2].trim() ? [{ done: m[1]?.toLowerCase() === "x", text: m[2].trim() }] : [];
  });
  return { goal, outcomes };
}

type RawRel = { id?: string; to: string; kind: string; note: string; async?: boolean; auth: string };
type RawFlowStep = { from: string; to: string; text: string; fail: string };
type RawElement = {
  path: string; id: string; type: ElementType; name: string; sub: string; parentRef: string; props: Prop[]; body: string; rels: RawRel[]; flow: RawFlowStep[];
  build?: BuildStatus; code: string; unplanned: boolean;
};
type RawStep = { from: string; to: string; text: string };
type RawFeature = {
  path: string; id: string; name: string; status: FeatureStatus; priority: Priority; unplanned: boolean;
  actors?: string[]; touches: string[]; steps: [string, RawStep[]][]; story: string; criteria: Criterion[];
  /** The phase as written: an id, a number or a name. */
  phase: string;
};
type RawScenario = { path: string; id: string; name: string; features: string[]; goal: string; outcomes: Criterion[] };
type RawView = { path: string; meta: Obj; nodes: Obj[] };

const RESERVED = new Set(["id", "type", "name", "title", "sub", "subtitle", "parent", "inside", "fields", "props", "relations", "lines", "links", "tags", "flow", "build", "code", "unplanned"]);
const KNOWN_TOP = new Set([...TOP_FOLDERS, "views", "scenarios"]);
const IGNORE = /(^|\/)(__MACOSX|\.planner|\.guide|\.git|node_modules)(\/|$)|(^|\/)\.DS_Store$/;
const baseName = (path: string) => (path.split("/").pop() ?? path).replace(/\.[^.]+$/, "");

/** Clean up paths and find the project folder: where planner.json is, else below folders every file shares. */
export function normalizeFiles(input: PlanFiles): PlanFiles {
  const entries = Object.entries(input)
    .map(([k, v]) => [k.replace(/\\/g, "/").replace(/^\.?\/+/, ""), v.replace(/^﻿/, "").replace(/\r\n?/g, "\n")] as const)
    .filter(([k]) => k && !k.endsWith("/") && !IGNORE.test(k));
  const planner = entries.map(([k]) => k).filter((k) => k === "planner.json" || k.endsWith("/planner.json")).sort((a, b) => a.length - b.length)[0];
  let root = planner ? planner.slice(0, -"planner.json".length) : "";
  if (!planner) {
    let paths = entries.map(([k]) => k);
    while (paths.length && paths.every((k) => k.includes("/"))) {
      const heads = new Set(paths.map((k) => k.split("/")[0]));
      const head = [...heads][0];
      if (heads.size !== 1 || KNOWN_TOP.has(head)) break;
      root += `${head}/`;
      paths = paths.map((k) => k.slice(head.length + 1));
    }
  }
  return Object.fromEntries(entries.filter(([k]) => k.startsWith(root)).map(([k, v]) => [k.slice(root.length), v]));
}

/**
 * Read a project folder. References may use IDs or names. With `base`, references can also point at symbols
 * of that project that are not in the files (for merging into it).
 */
export function readPlanFiles(input: PlanFiles, base: Project | null): ReadPlan {
  const files = normalizeFiles(input);
  const problems: Problem[] = [];
  const warn = (file: string, t: string) => problems.push({ level: "warning", file, text: t });
  const fail = (file: string, t: string) => problems.push({ level: "error", file, text: t });

  let name: string | undefined;
  let info: ProjectInfo | undefined;
  let version: number | undefined;
  const rawEls: RawElement[] = [];
  const rawFeats: RawFeature[] = [];
  const rawScns: RawScenario[] = [];
  const rawViews: RawView[] = [];
  let rawSecurity: { path: string; front: Obj; notes: string } | null = null;
  let threatModel: ThreatModelDoc | undefined;
  let phases: Phase[] | undefined;
  let metadataKeys: string[] | undefined;

  for (const [path, src] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    if (path === "planner.json") {
      try {
        const meta = JSON.parse(src) as Obj;
        if (!isObj(meta)) throw new Error("Expected a project object");
        metadataKeys = Object.keys(meta);
        name = text(meta.name).trim() || undefined;
        version = typeof meta.version === "number" ? meta.version : undefined;
        const size = text(meta.size).trim();
        const code = text(meta.code).trim();
        const got = {
          description: text(meta.description).trim(), kind: text(meta.kind).trim(), stack: text(meta.stack).trim(), ...(size ? { size } : {}), created: text(meta.created).trim(),
          ...(code ? { code } : {}),
        };
        if (Object.values(got).some(Boolean) || ["description", "kind", "stack", "size", "created", "code"].some((k) => Object.hasOwn(meta, k))) info = got;
        // The phases, in order. An id is made for one written without, and a name for one written as a plain line.
        if (Array.isArray(meta.phases)) {
          const list: Phase[] = [];
          for (const raw of meta.phases) {
            const o: Obj = isObj(raw) ? raw : { name: text(raw) };
            const given = text(o.id).trim();
            const id = given && !list.some((x) => x.id.toLowerCase() === given.toLowerCase()) ? given : nextId("PH", list.map((x) => x.id), 1);
            const target = text(o.target ?? o.date ?? o.due).trim();
            list.push({ id, name: text(o.name ?? o.title).trim(), goal: text(o.goal ?? o.description).trim(), release: readYes(o.release ?? o.public), ...(target ? { target } : {}) });
          }
          phases = list;
        }
        if (version && version > FORMAT_VERSION) warn(path, `Written for a newer version of the file format (${version}). Update the app, or some parts may be read wrong.`);
      } catch {
        fail(path, "Not valid project JSON. Fix this file before importing.");
      }
      continue;
    }
    if (path === "threat-model.json") {
      try {
        threatModel = readThreatModel(JSON.parse(src) as unknown);
      } catch {
        fail(path, "Not valid JSON. The threat model diagram was not read; the app draws it from the plan again.");
      }
      continue;
    }
    if (path.endsWith(".canvas")) {
      try {
        const json = JSON.parse(src) as Obj;
        rawViews.push({ path, meta: isObj(json.planner) ? json.planner : {}, nodes: Array.isArray(json.nodes) ? json.nodes.filter(isObj) : [] });
      } catch {
        fail(path, "Not valid JSON. This diagram's positions were not read; the app lays it out again.");
      }
      continue;
    }
    if (!/\.md$/i.test(path)) continue;
    const parts = splitFront(src);
    if (!parts) {
      // A file without a header in one of the plan's own folders is a plan file gone wrong; anywhere else (docs/, the
      // top of the folder) it is one of the team's notes, which the plan does not read.
      const planFolder = path === "security.md" || (path.includes("/") && KNOWN_TOP.has(path.split("/")[0]));
      if (planFolder && !/(^|\/)(readme|claude|agents|notes?|changes?|changelog)\.md$/i.test(path)) {
        fail(path, "No header between --- lines at the top. Fix this file before importing.");
      }
      continue;
    }
    let front: unknown;
    try {
      front = parse(parts.front) ?? {};
    } catch (e) {
      fail(path, `The header could not be read (${(e as Error).message.split("\n")[0]}). The file was skipped.`);
      continue;
    }
    if (!isObj(front)) {
      fail(path, "The header is not a list of fields. The file was skipped.");
      continue;
    }
    if (front["planner-note"] === true && !front.id && !front.type) continue;
    const { title, rest } = splitTitle(parts.body);
    const typeText = text(front.type).trim();
    const id = text(front.id).trim();
    // Ordinary team notes can have Obsidian-style metadata without becoming planner records.
    const planFolder = path === "security.md" || (path.includes("/") && KNOWN_TOP.has(path.split("/")[0]));
    if (!id && !typeText && !planFolder) continue;
    const label = text(front.name ?? front.title).trim() || title || baseName(path);

    if (typeText.toLowerCase() === "security" || (!typeText && path === "security.md")) {
      if (rawSecurity) warn(path, `The security plan is already in ${rawSecurity.path}, so this file was skipped.`);
      else rawSecurity = { path, front, notes: rest };
      continue;
    }
    if (/^(business[\s_-]*)?scenario$/i.test(typeText) || (!typeText && path.startsWith("scenarios/"))) {
      rawScns.push({ path, id, name: label, features: list(front.features), ...scenarioSections(rest) });
      continue;
    }
    if (typeText.toLowerCase() === "feature" || (!typeText && path.startsWith("features/"))) {
      const statusText = text(front.status);
      const status = normStatus(statusText);
      if (statusText && !status) warn(path, `Unknown status "${statusText}", so it is Backlog. Use one of: ${STATUSES.join(", ")}.`);
      const prioText = text(front.priority);
      const priority = normPriority(prioText);
      if (prioText && !priority) warn(path, `Unknown priority "${prioText}", so it is P2. Use P1, P2 or P3.`);
      const steps: [string, RawStep[]][] = [];
      const stepOf = (s: unknown): RawStep => (isObj(s) ? { from: text(s.from).trim(), to: text(s.to).trim(), text: text(s.text ?? s.step ?? s.what ?? s.description).trim() } : { from: "", to: "", text: text(s).trim() });
      if (isObj(front.steps)) for (const [owner, l] of Object.entries(front.steps)) steps.push([owner, Array.isArray(l) ? l.map(stepOf) : []]);
      else if (Array.isArray(front.steps)) {
        for (const s of front.steps) {
          const owner = isObj(s) ? text(s.inside ?? s.owner ?? s.service ?? s.in).trim() : "";
          if (!owner) {
            warn(path, "A step does not say which service it is inside, so it was left out. Write steps under the service's ID.");
            continue;
          }
          const at = steps.find(([o]) => o === owner) ?? (steps.push([owner, []]), steps[steps.length - 1]);
          at[1].push(stepOf(s));
        }
      }
      rawFeats.push({
        path, id, name: label, status: status ?? "Backlog", priority: priority ?? "P2", unplanned: readYes(front.unplanned),
        actors: front.actors === undefined ? undefined : list(front.actors), touches: list(front.touches ?? front.goes_through ?? front.uses),
        steps, ...featureSections(rest), phase: text(front.phase).trim(),
      });
      continue;
    }

    const type = typeText ? resolveType(typeText) : undefined;
    if (!type) {
      fail(path, typeText ? `Unknown type "${typeText}". The file was skipped; see the types list in the skill.` : "No type in the header. The file was skipped.");
      continue;
    }
    if (typeText.toLowerCase() !== type) warn(path, `Type "${typeText}" was read as ${type}.`);
    const props: Prop[] = [];
    const fieldMap = front.fields ?? front.props;
    if (isObj(fieldMap)) for (const [k, v] of Object.entries(fieldMap)) props.push([k, text(v)]);
    else if (Array.isArray(fieldMap)) for (const row of fieldMap) if (Array.isArray(row) && row.length >= 2) props.push([text(row[0]), text(row[1])]);
    // Fields written straight into the header, as people often do.
    for (const [k, v] of Object.entries(front)) if (!RESERVED.has(k)) props.push([k, text(v)]);
    // Build status, code path and the unplanned flag belong in the header; written among the fields, they are moved there.
    const lift = (key: string, ok: (v: string) => boolean) => {
      const i = props.findIndex(([k, v]) => k.trim().toLowerCase() === key && ok(v));
      return i < 0 ? "" : props.splice(i, 1)[0][1];
    };
    const buildText = text(front.build).trim() || lift("build", (v) => !!readBuild(v));
    const build = readBuild(buildText);
    if (buildText && !build) warn(path, `Unknown build status "${buildText}", so it is planned. Use planned, building or done.`);
    const code = text(front.code).trim() || lift("code", (v) => /[\\/.]/.test(v));
    const unplanned = readYes(front.unplanned) || readYes(lift("unplanned", readYes));
    const rels: RawRel[] = [];
    const relList = front.relations ?? front.lines ?? front.links;
    if (Array.isArray(relList)) {
      for (const r of relList) {
        if (isObj(r)) {
          const to = text(r.to ?? r.target).trim();
          if (!to) {
            fail(path, "A line has no \"to\", so it was left out.");
            continue;
          }
          rels.push({
            id: text(r.id).trim() || undefined, to, kind: text(r.kind ?? r.type).trim().toLowerCase(),
            note: text(r.note ?? r.via ?? r.label).trim(), async: typeof r.async === "boolean" ? r.async : r.async === undefined ? undefined : text(r.async) === "true",
            auth: text(r.auth ?? r["protected by"] ?? r.protected_by ?? r.security).trim(),
          });
        } else if (typeof r === "string" && r.trim()) rels.push({ to: r.trim(), kind: "", note: "", auth: "" });
      }
    } else if (relList !== undefined) fail(path, "\"relations\" must be a list. Its lines were left out.");
    const flow: RawFlowStep[] = Array.isArray(front.flow)
      ? front.flow.map((st) =>
          isObj(st)
            ? { from: text(st.from).trim(), to: text(st.to).trim(), text: text(st.text ?? st.step ?? st.what).trim(), fail: text(st.fail ?? st.error ?? st.else).trim() }
            : { from: "", to: "", text: text(st).trim(), fail: "" },
        )
      : [];
    if (front.flow !== undefined && !Array.isArray(front.flow)) warn(path, "\"flow\" must be a list of steps, so it was left out.");
    rawEls.push({
      path, id, type, name: label, sub: text(front.sub ?? front.subtitle).trim(),
      parentRef: text(front.parent ?? front.inside).trim(), props, body: rest, rels, flow,
      ...(build && build !== "planned" ? { build } : {}), code, unplanned,
    });
  }

  // IDs: the first file to state an ID keeps it; repeated and missing ones get the next free number.
  const used = new Set<string>([
    ...(base?.elements.map((e) => e.id) ?? []), ...(base?.features.map((f) => f.id) ?? []), ...(base ? scenariosOf(base).map((sc) => sc.id) : []),
    ...rawEls.map((r) => r.id), ...rawFeats.map((r) => r.id), ...rawScns.map((r) => r.id),
  ]);
  const kept = new Set<string>();
  const assign = (r: { id: string; path: string }, prefix: string, pad: number) => {
    if (r.id && !kept.has(r.id)) {
      kept.add(r.id);
      return;
    }
    const id = nextId(prefix, [...used], pad);
    warn(r.path, r.id ? `ID ${r.id} is also used by another file, so this one became ${id}.` : `No ID in the header, so it became ${id}.`);
    r.id = id;
    used.add(id);
    kept.add(id);
  };
  rawEls.forEach((r) => assign(r, TYPES[r.type].prefix, 2));
  rawFeats.forEach((r) => assign(r, "FEAT", 3));
  rawScns.forEach((r) => assign(r, "SCN", 3));

  // Lookups for references by ID, name or path.
  const frameIds = new Set<string>([
    ...(base?.views.flatMap((v) => v.frames.filter((f) => f.members).map((f) => f.id)) ?? []),
    ...rawViews.flatMap((v) => v.nodes.filter((n) => n.type === "group" && !n.boundary).map((n) => text(n.id))),
  ]);
  const typeById = new Map<string, ElementType>([...(base?.elements.map((e) => [e.id, e.type] as const) ?? []), ...rawEls.map((e) => [e.id, e.type] as const)]);
  const byName = new Map<string, string | null>();
  const addName = (n: string, id: string) => {
    const k = n.trim().toLowerCase();
    if (!k) return;
    byName.set(k, byName.has(k) && byName.get(k) !== id ? null : id);
  };
  const baseIdsInFiles = new Set(rawEls.map((e) => e.id));
  for (const e of base?.elements ?? []) if (!baseIdsInFiles.has(e.id)) addName(e.name, e.id);
  for (const e of rawEls) addName(e.name, e.id);
  const byPath = new Map<string, string>();
  for (const e of base?.elements ?? []) byPath.set(filePath(base as Project, e).replace(/\.md$/, ""), e.id);
  for (const e of rawEls) byPath.set(e.path.replace(/\.md$/, ""), e.id);
  const upper = new Map([...typeById.keys(), ...frameIds].map((id) => [id.toUpperCase(), id]));

  const resolve = (ref: string, file: string, what: string): string | null => {
    const s = ref.trim().replace(/^\[\[(.*)\]\]$/, "$1").trim();
    if (!s) return null;
    if (typeById.has(s) || frameIds.has(s)) return s;
    const up = upper.get(s.toUpperCase());
    if (up) return up;
    const named = byName.get(s.toLowerCase());
    if (named) {
      warn(file, `${what} "${s}" is a name; read as ${named}. Use IDs.`);
      return named;
    }
    const pathed = byPath.get(s.replace(/\.md$/, ""));
    if (pathed) return pathed;
    return null;
  };

  // Parents: stated in the header, or the folder the file sits in.
  const ownerFolder = new Map<string, string>();
  for (const e of base?.elements ?? []) ownerFolder.set(`${filePath(base!, e).slice(0, -3)}/`, e.id);
  for (const e of rawEls) ownerFolder.set(`${e.path.replace(/\.md$/, "")}/`, e.id);
  const elements: PlanElement[] = rawEls.map((r) => {
    let parent: string | null = null;
    if (r.parentRef) {
      parent = resolve(r.parentRef, r.path, "Parent");
      if (!parent) warn(r.path, `Parent "${r.parentRef}" was not found, so it sits at the top level.`);
    } else {
      const hit = [...ownerFolder.entries()].sort(([a], [b]) => b.length - a.length).find(([prefix, id]) => id !== r.id && r.path.startsWith(prefix));
      if (hit && hit[1] !== r.id) parent = hit[1];
    }
    if (parent === r.id) parent = null;
    const parentFolders = parent ? [...ownerFolder.entries()].filter(([, id]) => id === parent).map(([prefix]) => prefix) : [];
    const prefix = parentFolders.sort((a, b) => b.length - a.length).find((prefix) => r.path.startsWith(prefix));
    const slug = parent
      ? prefix && r.path.startsWith(prefix) ? r.path.slice(prefix.length).replace(/\.md$/, "") : `${TYPES[r.type].folder}/${slugify(baseName(r.path))}`
      : slugify(baseName(r.path));
    return {
      id: r.id, type: r.type, name: r.name, slug, ...(r.sub ? { sub: r.sub } : {}), ...(parent ? { parent } : {}), props: r.props, body: r.body,
      ...(r.build ? { build: r.build } : {}), ...(r.code ? { code: r.code } : {}), ...(r.unplanned ? { unplanned: true } : {}),
    };
  });
  // Flows, once every ID is known: steps keep their text when an end is not found.
  rawEls.forEach((r, i) => {
    if (!r.flow.length) return;
    elements[i].flow = r.flow.map((st) => {
      const from = st.from ? resolve(st.from, r.path, "Flow step start") : null;
      const to = st.to ? resolve(st.to, r.path, "Flow step end") : null;
      if ((st.from && !from) || (st.to && !to)) warn(r.path, `A flow step goes between "${st.from}" and "${st.to}", and one of them was not found. Only the missing endpoint was left out; its text and failure handling are kept.`);
      return { ...(from ? { from } : {}), ...(to ? { to } : {}), text: st.text, ...(st.fail ? { fail: st.fail } : {}) };
    });
  });
  // A symbol cannot sit inside itself, directly or through others.
  for (const el of elements) {
    const chain = new Set([el.id]);
    for (let at = el.parent; at; at = elements.find((x) => x.id === at)?.parent ?? base?.elements.find((x) => x.id === at)?.parent) {
      if (chain.has(at)) {
        warn(rawEls[elements.indexOf(el)].path, `${el.id} ends up inside itself, so it sits at the top level.`);
        delete el.parent;
        el.slug = slugify(el.slug.split("/").pop() ?? el.slug);
        break;
      }
      chain.add(at);
    }
  }

  const relations: ReadPlan["relations"] = [];
  const relKeys = new Set<string>();
  rawEls.forEach((r) => {
    for (const rel of r.rels) {
      const to = resolve(rel.to, r.path, "Line target");
      if (!to) {
        fail(r.path, `A line goes to "${rel.to}", which is not a symbol in the project. The line was left out.`);
        continue;
      }
      if (to === r.id) {
        warn(r.path, "A line from a symbol to itself was left out.");
        continue;
      }
      const toType = typeById.get(to);
      const kind = rel.kind || (toType ? defaultKind(r.type, toType) : "calls");
      const key = `${r.id}|${to}|${kind}`;
      if (relKeys.has(key)) continue;
      relKeys.add(key);
      const isAsync = rel.async ?? ASYNC_KINDS.has(kind);
      relations.push({
        ...(rel.id ? { id: rel.id } : {}), from: r.id, to, kind, ...(rel.note ? { note: rel.note } : {}), ...(isAsync ? { async: true } : {}), ...(rel.auth ? { auth: rel.auth } : {}),
      });
    }
  });

  const features: Feature[] = rawFeats.map((r) => {
    const refs = (ids: string[], what: string) =>
      ids.flatMap((ref) => {
        const id = resolve(ref, r.path, what);
        if (!id || !typeById.has(id)) warn(r.path, `${what} "${ref}" was not found and was left out.`);
        return id && typeById.has(id) ? [id] : [];
      });
    const touches = [...new Set(refs(r.touches, "Symbol"))];
    const actors = r.actors ? [...new Set(refs(r.actors, "Actor"))] : touches.filter((t) => typeById.get(t) === "actor");
    const steps: Record<string, Step[]> = {};
    for (const [ownerRef, list] of r.steps) {
      const owner = resolve(ownerRef, r.path, "Service");
      if (!owner || !typeById.has(owner)) {
        warn(r.path, `Steps are listed inside "${ownerRef}", which was not found. Those steps were left out.`);
        continue;
      }
      steps[owner] = list.map((s) => {
        const from = s.from ? resolve(s.from, r.path, "Step start") : null;
        const to = s.to ? resolve(s.to, r.path, "Step end") : null;
        if (s.from && !from) warn(r.path, `A step starts at "${s.from}", which was not found. That endpoint was left out.`);
        if (s.to && !to) warn(r.path, `A step ends at "${s.to}", which was not found. That endpoint was left out.`);
        return { ...(from ? { from } : {}), ...(to ? { to } : {}), text: s.text };
      });
    }
    const slug = baseName(r.path) || `${r.id.toLowerCase()}-${slugify(r.name)}`;
    // The phase, as planner.json lists them (this answer's, else the project's).
    const phase = r.phase ? resolvePhase(phases ?? base?.phases ?? [], r.phase) : null;
    if (r.phase && !phase) warn(r.path, `Phase "${r.phase}" is not one of the phases in planner.json, so the feature is in no phase.`);
    return {
      id: r.id, slug, name: r.name, status: r.status, priority: r.priority, actors, touches, story: r.story, criteria: r.criteria, steps,
      ...(r.unplanned ? { unplanned: true } : {}), ...(phase ? { phase } : {}),
    };
  });

  // Scenarios list features by ID (or by name, which is read and warned about).
  const featIds = new Map<string, string>();
  const featNames = new Map<string, string | null>();
  for (const f of [...(base?.features ?? []), ...features]) {
    featIds.set(f.id.toUpperCase(), f.id);
    const k = f.name.trim().toLowerCase();
    featNames.set(k, featNames.has(k) && featNames.get(k) !== f.id ? null : f.id);
  }
  const scenarios: Scenario[] = rawScns.map((r) => {
    const ids: string[] = [];
    for (const ref of r.features) {
      const want = ref.replace(/^\[\[(.*)\]\]$/, "$1").trim();
      const byId = featIds.get(want.toUpperCase());
      const byName = byId ? undefined : featNames.get(want.toLowerCase());
      if (byName) warn(r.path, `Feature "${want}" is a name; read as ${byName}. Use IDs.`);
      const id = byId ?? byName;
      if (!id) warn(r.path, `Feature "${want}" was not found and was left out.`);
      else if (!ids.includes(id)) ids.push(id);
    }
    const slug = baseName(r.path) || `${r.id.toLowerCase()}-${slugify(r.name)}`;
    return { id: r.id, slug, name: r.name, goal: r.goal, outcomes: r.outcomes, features: ids };
  });

  const views: View[] = [];
  for (const rv of rawViews) {
    const ownerRef = text(rv.meta.owner).trim();
    let owner: string | undefined;
    if (ownerRef) {
      owner = resolve(ownerRef, rv.path, "Diagram owner") ?? undefined;
      if (!owner) {
        warn(rv.path, `This diagram belongs to "${ownerRef}", which was not found. It was left out.`);
        continue;
      }
    } else if (rv.path.endsWith("/inner.canvas")) {
      owner = ownerFolder.get(rv.path.slice(0, -"inner.canvas".length));
      if (!owner) {
        warn(rv.path, "No symbol owns this folder, so the diagram was left out.");
        continue;
      }
    }
    const id = text(rv.meta.id).trim() || (owner ? `inner-${owner.toLowerCase()}` : slugify(baseName(rv.path)));
    const items: ViewItem[] = [];
    const frames: Frame[] = [];
    const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : d);
    for (const n of rv.nodes) {
      if (n.type === "group") {
        const members = Array.isArray(n.members) ? n.members.map((m) => resolve(text(m), rv.path, "Group member")).filter((m): m is string => !!m && typeById.has(m)) : undefined;
        frames.push({
          id: text(n.id).trim() || `GRP-${frames.length + 1}`, tone: n.boundary ? "boundary" : "group",
          x: num(n.x), y: num(n.y), w: num(n.width, 240), h: num(n.height, 160),
          ...(text(n.label).trim() ? { label: text(n.label).trim() } : {}), ...(n.boundary ? {} : { members: members ?? [] }),
          ...(!n.boundary && typeof n.edited === "boolean" ? { edited: n.edited } : {}),
        });
        continue;
      }
      const ref = text(n.id).trim();
      const id2 = (ref && typeById.has(ref) ? ref : null) ?? (n.file ? byPath.get(text(n.file).replace(/\.md$/, "")) : undefined);
      if (!id2 || items.some((i) => i.id === id2)) continue;
      items.push({ id: id2, x: num(n.x), y: num(n.y), ...(n.ref ? { ref: true } : {}) });
    }
    views.push({
      id, name: text(rv.meta.name).trim() || (owner ? (rawEls.find((e) => e.id === owner)?.name ?? base?.elements.find((e) => e.id === owner)?.name ?? id) : baseName(rv.path)),
      ...(owner ? { owner } : {}), level: text(rv.meta.level).trim() || (owner ? "Level 2 · inside" : "Level 1 · system"), items, frames,
      ...(rv.meta.erd === true ? { erd: true } : {}),
    });
  }

  // The security plan, once every symbol and line is known.
  let security: Security | undefined;
  if (rawSecurity) {
    const { path, front, notes } = rawSecurity;
    const lineIds = new Set([...(base?.relations.map((r) => r.id) ?? []), ...relations.flatMap((r) => (r.id ? [r.id] : []))]);
    const items = (key: string, ...more: string[]): Obj[] => {
      const v = [key, ...more].map((k) => front[k]).find((x) => x !== undefined);
      if (v !== undefined && !Array.isArray(v)) warn(path, `"${key}" must be a list, so it was left out.`);
      return Array.isArray(v) ? v.filter(isObj) : [];
    };
    const ref = (raw: string, what: string) => (raw ? resolve(raw, path, what) : null);
    const ids = (list: string[], what: string) =>
      list.flatMap((r) => {
        const id = ref(r, what);
        if (!id || !typeById.has(id)) warn(path, `${what} "${r}" was not found and was left out.`);
        return id && typeById.has(id) ? [id] : [];
      });
    const idFor = <T extends { id: string }>(list: T[], raw: string, prefix: string) => {
      if (raw && !list.some((x) => x.id === raw)) return raw;
      const id = nextId(prefix, list.map((x) => x.id));
      warn(path, raw ? `${raw} is used twice in the security plan, so one became ${id}.` : `An item of the security plan had no ID, so it became ${id}.`);
      return id;
    };
    const secrets: Secret[] = [];
    for (const s of items("secrets", "keys")) {
      const forText = text(s.for ?? s.opens ?? s.to).trim();
      const storedText = text(s["stored in"] ?? s.stored_in ?? s.storedIn ?? s.where).trim();
      secrets.push({
        id: idFor(secrets, text(s.id).trim(), "KEY"), name: text(s.name).trim(), kind: text(s.kind ?? s.type).trim(),
        for: ref(forText, "A key's for") ?? forText, usedBy: ids(list(s["used by"] ?? s.used_by ?? s.usedBy ?? s.users), "A key's user"),
        storedIn: ref(storedText, "Where a key is stored") ?? storedText, rotation: text(s.rotation ?? s.rotate).trim(), note: text(s.note).trim(),
      });
    }
    const threats: Threat[] = [];
    for (const t of items("threats")) {
      const id = idFor(threats, text(t.id).trim(), "THR");
      // "target", not "on": YAML 1.1 readers such as PyYAML take a key called on as true.
      const onText = text(t.target ?? t.on ?? t.part).trim();
      const drawnOnly = new Set([...(threatModel?.shapes.map((s) => s.id) ?? []), ...(threatModel?.flows.map((f) => f.id) ?? [])]);
      let on = onText && (lineIds.has(onText) || drawnOnly.has(onText)) ? onText : (ref(onText, "A threat's part") ?? "");
      if (onText && !on) warn(path, `Threat ${id} is about "${onText}", which was not found, so it is kept for the whole system.`);
      if (on && !typeById.has(on) && !lineIds.has(on) && !drawnOnly.has(on)) on = "";
      const strideRaw = text(t.stride ?? t.kind ?? t.category).trim();
      const stride = readStride(strideRaw);
      if (!stride) warn(path, `Threat ${id} has ${strideRaw ? `an unknown STRIDE kind "${strideRaw}"` : "no STRIDE kind"}, so it is Spoofing. Use spoofing, tampering, repudiation, information disclosure, denial of service or elevation of privilege.`);
      threats.push({
        id, on, stride: stride ?? "spoofing", severity: readSeverity(text(t.severity ?? t.risk)) ?? "medium", status: readThreatStatus(text(t.status)) ?? "open",
        ...((text(t["removed target"]).trim() || (onText && !on)) ? { removedTarget: text(t["removed target"]).trim() || onText } : {}),
        acceptanceReason: text(t["acceptance reason"] ?? t.acceptanceReason ?? (readThreatStatus(text(t.status)) === "accepted" ? t.mitigation : "")).trim(),
        threat: text(t.threat ?? t.text ?? t.what ?? t.title).trim(), mitigation: text(t.mitigation ?? t.mitigations ?? t.fix ?? t.control).trim(),
      });
    }
    const checklist: CheckItem[] = [];
    for (const c of items("checklist", "checks")) {
      checklist.push({
        id: idFor(checklist, text(c.id).trim(), "CHK"), standard: text(c.standard).trim(), text: text(c.item ?? c.text ?? c.check).trim(),
        done: c.done === true || /^(true|yes|x|done)$/i.test(text(c.done).trim()), note: text(c.note).trim(), links: ids(list(c.links ?? c.parts), "A checklist link"),
      });
    }
    const accepted = items("accepted").flatMap((a) => {
      const key = text(a.check ?? a.key ?? a.finding).trim();
      const why = text(a.why ?? a.reason).trim();
      if (key && !why) warn(path, `Accepted finding ${key} has no reason; it remains open.`);
      return key ? [{ key, why }] : [];
    });
    security = { secrets, threats, checklist, accepted, notes };
  }

  // System diagrams first: the first one is where the project opens.
  views.sort((a, b) => Number(!!a.owner) - Number(!!b.owner));
  return {
    name, ...(info ? { info } : {}), ...(metadataKeys ? { metadataKeys } : {}), version, elements, relations, features, scenarios, ...(phases ? { phases } : {}), views, ...(security ? { security } : {}),
    ...(threatModel ? { threatModel } : {}), problems,
    read: rawEls.length + rawFeats.length + rawScns.length + rawViews.length + (security ? 1 : 0) + (threatModel ? 1 : 0),
  };
}

// ---------------------------------------------------------------- the threat model diagram

export const THREAT_MODEL_FORMAT = "nex6one-threat-model";

/** threat-model.json: the diagram as drawn, positions rounded. */
export function threatModelText(doc: ThreatModelDoc): string {
  const r = (n: number) => Math.round(n);
  return `${JSON.stringify(
    {
      format: THREAT_MODEL_FORMAT,
      version: 1,
      boundaries: doc.boundaries.map((b) => ({ id: b.id, name: b.name, ...(b.zone ? { zone: b.zone } : {}), x: r(b.x), y: r(b.y), w: r(b.w), h: r(b.h) })),
      shapes: doc.shapes.map((s) => ({ ...s, x: r(s.x), y: r(s.y) })),
      flows: doc.flows,
      positions: Object.fromEntries(Object.entries(doc.at).map(([id, at]) => [id, { x: r(at.x), y: r(at.y) }])),
      hidden: doc.hidden,
      drawAs: doc.kinds,
      facts: doc.facts,
      outOfScope: doc.outOfScope,
    },
    null,
    2,
  )}\n`;
}

const DFD: DfdKind[] = ["interactor", "process", "store"];
const ZONE_IDS: Zone[] = ["public", "edge", "internal", "private"];
const FACTS: TmFact[] = ["authenticates", "validatesInput", "logs", "leastPrivilege", "encryptedAtRest", "sensitive", "encrypted", "authenticated"];

/** The threat model diagram from threat-model.json, keeping only what is well formed. */
export function readThreatModel(raw: unknown): ThreatModelDoc {
  const o = isObj(raw) ? raw : {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const objs = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  const map = (v: unknown) => (isObj(v) ? v : {});
  return {
    boundaries: objs(o.boundaries).flatMap((b) => {
      const id = str(b.id).trim();
      const zone = ZONE_IDS.find((z) => z === b.zone);
      return id ? [{ id, name: str(b.name), ...(zone ? { zone } : {}), x: num(b.x), y: num(b.y), w: Math.max(80, num(b.w)), h: Math.max(60, num(b.h)) }] : [];
    }),
    shapes: objs(o.shapes).flatMap((s) => {
      const id = str(s.id).trim();
      const kind = DFD.find((k) => k === s.kind);
      return id && kind ? [{ id, kind, name: str(s.name), note: str(s.note), x: num(s.x), y: num(s.y) }] : [];
    }),
    flows: objs(o.flows).flatMap((f) => {
      const id = str(f.id).trim();
      return id && str(f.from) && str(f.to) ? [{ id, from: str(f.from), to: str(f.to), label: str(f.label), protects: str(f.protects) }] : [];
    }),
    at: Object.fromEntries(Object.entries(map(o.positions)).flatMap(([id, at]) => (isObj(at) ? [[id, { x: num(at.x), y: num(at.y) }]] : []))),
    hidden: Array.isArray(o.hidden) ? o.hidden.filter((x): x is string => typeof x === "string") : [],
    kinds: Object.fromEntries(Object.entries(map(o.drawAs)).flatMap(([id, k]) => (DFD.includes(k as DfdKind) ? [[id, k as DfdKind]] : []))),
    facts: Object.fromEntries(
      Object.entries(map(o.facts)).map(([id, f]) => [id, Object.fromEntries(Object.entries(map(f)).filter(([k, v]) => FACTS.includes(k as TmFact) && typeof v === "boolean"))]),
    ),
    outOfScope: Object.fromEntries(Object.entries(map(o.outOfScope)).map(([id, why]) => [id, str(why)])),
  };
}
