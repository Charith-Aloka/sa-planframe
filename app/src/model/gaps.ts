// What a plan is still missing: parts with nothing inside, use cases without flows, endpoints without a contract,
// screens without components, tables without keys, features without steps; what looks like more than the project's
// size needs (practical.ts); and the Security section's findings (security.ts). The AI section lists these and can
// hand them to an AI to fix; the guide's checker warns about the same things.

import { insideType } from "./catalog";
import { isDataStore, tableLinks, tablesOf } from "./data";
import { layersOf } from "./layers";
import { elementById } from "./paths";
import { practicalNotes } from "./practical";
import { scenariosOf } from "./scenarios";
import { phaseProblems } from "./phases";
import { componentsOf, usedIn } from "./screens";
import { securityFindings } from "./security";
import type { PlanElement, Project } from "./types";

export type GapArea = "project" | "practical" | "security" | "inside" | "api" | "flows" | "screens" | "tables" | "features" | "lines";
/** `key` is a security finding's key: what security.md's accepted list names to keep it on purpose. */
export type Gap = { area: GapArea; id: string; text: string; key?: string };

/** Areas in the order the list shows them, with a heading for each. */
export const GAP_AREAS: { id: GapArea; label: string }[] = [
  { id: "project", label: "The project" },
  { id: "practical", label: "More than it needs" },
  { id: "security", label: "Security" },
  { id: "inside", label: "Nothing inside yet" },
  { id: "api", label: "API contracts" },
  { id: "flows", label: "Use case flows" },
  { id: "screens", label: "Screens and components" },
  { id: "tables", label: "Tables" },
  { id: "features", label: "Features" },
  { id: "lines", label: "Not connected" },
];

/** Parts people plan the inside of: services, app servers and apps (in layers) and databases (tables). */
const PLANNED_INSIDE = new Set(["service", "server", "frontend", "mobile", "desktop", "kiosk", "extension"]);
/** Notes and plans that may stand on their own, with no line to anything. */
const ALONE_OK = new Set(["note", "question", "risk", "quality", "goal", "pricing", "flowchart"]);
const TABLE_STORES = new Set(["database", "nosql", "warehouse"]);

const field = (e: PlanElement, key: string) => e.props.find(([k]) => k.trim().toLowerCase() === key)?.[1].trim() ?? "";
const named = (e: PlanElement) => `${e.id} ${e.name}`;
/** A response that is a list: "200 [ { id, title } ]", "200 items: …", "list of tickets". */
const LIST = /\[|\bitems\b|\blist\b|\barray\b/i;
const PAGING = /\bpage|\blimit\b|cursor|offset|per_page|page_size|\btop\b|\bskip\b/i;

export function planGaps(p: Project): Gap[] {
  const out: Gap[] = [];
  const add = (area: GapArea, id: string, text: string, key?: string) => out.push({ area, id, text, ...(key ? { key } : {}) });
  const kids = (id: string) => p.elements.filter((e) => e.parent === id);
  const linesFrom = (id: string) => p.relations.filter((r) => r.from === id);

  if (!p.info?.description.trim()) add("project", "planner.json", "The project has no description: who uses it and what for.");
  if (!p.info?.kind) add("project", "planner.json", "The project does not say what kind of system it is.");
  if (!p.info?.size?.trim()) add("project", "planner.json", "The project does not say its size (team and users), so an AI plans it as a small system.");
  for (const n of practicalNotes(p)) add("practical", n.id, n.text);
  // The Security section's findings, less the ones the team accepted with a reason, with the fix as an AI makes it.
  const sev = { high: "High", medium: "Medium", low: "Low" };
  for (const f of securityFindings(p).open) add("security", f.target, `${sev[f.severity]}: ${f.text} ${f.aiFix ?? f.fix}`, f.key);

  for (const e of p.elements) {
    if ((e.type === "flowchart" || e.type === "subprocess") && !kids(e.id).length) add("inside", e.id, `${named(e)} has no steps inside it yet: open it to add the start, steps, decisions and end.`);
    if (e.parent) continue;
    if (PLANNED_INSIDE.has(e.type) && !kids(e.id).length) {
      const client = layersOf(e.type)?.[0]?.id === "ui";
      add("inside", e.id, `${named(e)} has nothing inside it yet: ${client ? "its screens, components, logic and data access" : "its endpoints, use cases and adapters"}.`);
    }
    if (TABLE_STORES.has(e.type) && !kids(e.id).some((k) => k.type === "entity") && !/^#{2,}\s+(entities|tables|collections)/im.test(e.body)) {
      add("inside", e.id, `${named(e)} has no tables yet.`);
    }
    if (!p.relations.some((r) => r.from === e.id || r.to === e.id) && !ALONE_OK.has(e.type)) add("lines", e.id, `${named(e)} is not connected to anything.`);
  }
  for (const q of p.elements.filter((e) => e.type === "question" && !field(e, "answer"))) add("project", q.id, `${named(q)} is not answered yet.`);

  for (const e of p.elements) {
    if (e.type === "endpoint") {
      const method = (field(e, "method") || e.name.split(" ")[0]).toUpperCase();
      // A route inside a gateway says where it goes, not what it answers: the endpoint it routes to does.
      const route = insideType(p, e) === "gateway";
      const want = route ? ["method", "path", "auth", "routes to"] : ["method", "path", "auth", ...(["POST", "PUT", "PATCH"].includes(method) ? ["request"] : []), "response"];
      const missing = want.filter((k) => !field(e, k));
      if (missing.length) add("api", e.id, `${named(e)} has no ${missing.join(", ")}.`);
      if (!route && !linesFrom(e.id).some((r) => elementById(p, r.to)?.type === "usecase")) add("api", e.id, `${named(e)} calls no use case.`);
      if (method === "GET" && LIST.test(field(e, "response")) && !field(e, "paging") && !PAGING.test(`${e.props.map(([, v]) => v).join(" ")} ${e.body}`)) {
        add("api", e.id, `${named(e)} returns a list but says nothing about paging: add limit and cursor (or page) to its request, and the next cursor to its response.`);
      }
    }
    if (e.type === "usecase" && e.parent) {
      if (!e.flow?.length) add("flows", e.id, `${named(e)} has no written flow (step by step, with what happens when a step fails).`);
    }
    if (e.type === "screen") {
      if (!field(e, "route")) add("screens", e.id, `${named(e)} has no route.`);
      if (!componentsOf(p, e.id).length) add("screens", e.id, `${named(e)} uses no UI components.`);
    }
    if (e.type === "uicomponent" && !usedIn(p, e.id).length) add("screens", e.id, `${named(e)} is on no screen.`);
  }

  for (const db of p.elements.filter((e) => isDataStore(e.type))) {
    const tables = tablesOf(p, db.id).filter((t) => t.el);
    for (const t of tables) {
      const el = t.el as PlanElement;
      if (!t.columns.length) add("tables", el.id, `${named(el)} has no columns.`);
      else if (!t.columns.some((c) => c.pk)) add("tables", el.id, `${named(el)} has no primary key.`);
      const untyped = t.columns.filter((c) => !c.type.trim()).map((c) => c.name);
      if (untyped.length) add("tables", el.id, `${named(el)}: ${untyped.join(", ")} ${untyped.length === 1 ? "has" : "have"} no type.`);
    }
    // A foreign key by name alone works, but a written one says which column it points at.
    for (const l of tableLinks(tables).filter((x) => x.byName)) add("tables", l.from, `${named(elementById(p, l.from) as PlanElement)}: ${l.column} links by its name only; write its fk rule.`);
  }

  for (const f of p.features) {
    const label = `${f.id} ${f.name}`;
    if (!f.story.trim()) add("features", f.id, `${label} has no story.`);
    if (!f.criteria.length) add("features", f.id, `${label} has no acceptance criteria.`);
    if (!f.touches.length) add("features", f.id, `${label} goes through nothing yet.`);
    for (const t of f.touches) {
      const el = elementById(p, t);
      if (el && kids(t).length && layersOf(el.type) && !f.steps[t]?.length) add("features", f.id, `${label} goes through ${named(el)} but has no steps inside it.`);
    }
  }
  // A business scenario says what the business needs and which features do it.
  if (p.features.length > 1 && !scenariosOf(p).length) {
    add("features", "scenarios", `${p.features.length} features and no business scenario: group them into the business scenarios they make up.`);
  }
  // The phases the product ships in: every feature in one, none empty, a scenario's order kept, a release a whole journey.
  for (const x of phaseProblems(p)) add("features", x.focus, x.text);
  for (const sc of scenariosOf(p)) {
    const label = `${sc.id} ${sc.name}`;
    if (!sc.goal.trim()) add("features", sc.id, `${label} has no goal.`);
    if (!sc.features.length) add("features", sc.id, `${label} lists no features yet.`);
  }
  return out;
}
