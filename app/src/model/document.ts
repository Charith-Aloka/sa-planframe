// The architecture document: the whole plan as one Markdown file a team can read, review or print. Built from the
// same files as every view, so it never says something the plan does not.

import { endpointOf } from "./api";
import { buildCount, buildOf, isBuildable } from "./build";
import { KIND_TEXT, plural, TYPES } from "./catalog";
import { flowMermaid } from "./context";
import { isDataStore, splitFields, tableLinks, tablesOf } from "./data";
import { childrenOf, nameOf } from "./queries";
import { featuresOf, looseFeatures, scenarioActors, scenarioProgress, scenariosOf } from "./scenarios";
import { hasSecurity, securityFindings, securityOf, strideText } from "./security";
import { featureSequence, sequenceMermaid } from "./sequence";
import { shiftHeadings } from "./sections";
import type { PlanElement, Project } from "./types";

const plain = (v: string) => v.replace(/\[\[([^\]]+)\]\]/g, "$1");
const cell = (v: string) => plain(v).replace(/\|/g, "/").replace(/\s*\n\s*/g, " ").trim();
/** Notes under a heading of this document: their own headings one level deeper. */
const notesUnder = (body: string, depth: number) => shiftHeadings(body.trim(), depth);
/** The first sentence or line of a part's notes: what it is for. */
const summary = (el: PlanElement) => {
  const line = el.body.split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#") && !l.startsWith("|") && !/^[-*]\s*$/.test(l)) ?? "";
  return cell(line.replace(/^[-*]\s+/, "")).slice(0, 160);
};

const GROUPS: { label: string; test: (t: PlanElement["type"]) => boolean }[] = [
  { label: "People", test: (t) => TYPES[t].tone === "actor" },
  { label: "Apps", test: (t) => TYPES[t].tone === "front" },
  { label: "The way in and the backend", test: (t) => TYPES[t].tone === "gate" || TYPES[t].tone === "svc" },
  { label: "Data", test: (t) => TYPES[t].tone === "data" },
  { label: "Messaging", test: (t) => TYPES[t].tone === "queue" },
  { label: "Outside systems", test: (t) => TYPES[t].tone === "ext" },
  { label: "Infrastructure, security and the rest", test: () => true },
];

export function architectureDocument(p: Project, today: string): string {
  const L: string[] = [];
  const info = p.info;
  const tops = p.elements.filter((e) => !e.parent);
  const build = buildCount(p.elements);
  const tracking = p.elements.some((e) => e.build);

  L.push(`# ${p.name}: architecture`, "");
  const facts = [
    info?.kind && `**Kind:** ${info.kind}`,
    info?.size?.trim() && `**Size:** ${info.size.trim()}`,
    info?.stack.trim() && `**Main technologies:** ${info.stack.trim()}`,
    `**Written:** ${today}`,
  ].filter(Boolean);
  if (info?.description.trim()) L.push(info.description.trim(), "");
  const nScn = scenariosOf(p).length;
  L.push(`> ${facts.join(" · ")}`, `> ${plural("part", tops.length)} on the system diagram, ${plural("part", p.elements.length - tops.length)} inside them, ${plural("feature", p.features.length)}${nScn ? ` in ${plural("business scenario", nScn)}` : ""}, ${plural("line", p.relations.length)}.`, "");

  // 1. The system
  L.push("## 1. The system", "");
  const sysRels = p.relations.filter((r) => tops.some((e) => e.id === r.from) && tops.some((e) => e.id === r.to));
  L.push("```mermaid", flowMermaid(p, tops, sysRels), "```", "");
  for (const g of GROUPS) {
    const list = tops.filter((e) => g.test(e.type) && !GROUPS.slice(0, GROUPS.indexOf(g)).some((h) => h.test(e.type)));
    if (!list.length) continue;
    L.push(`### ${g.label}`, "", `| Part | Type | Technology | What it is for |${tracking ? " Built |" : ""}`, `|---|---|---|---|${tracking ? "---|" : ""}`);
    for (const e of list) {
      const b = isBuildable(e.type) ? buildOf(e) : "";
      L.push(`| **${cell(e.name)}** | ${TYPES[e.type].label} | ${cell(e.sub ?? "")} | ${summary(e)} |${tracking ? ` ${b === "done" ? "done" : b === "building" ? "building" : b ? "not yet" : ""} |` : ""}`);
    }
    L.push("");
  }
  if (sysRels.length) {
    L.push("### How they connect", "", ...sysRels.map((r) => `- ${nameOf(p, r.from)} **${KIND_TEXT[r.kind] ?? r.kind}** ${nameOf(p, r.to)}${r.note ? ` (${plain(r.note)})` : ""}${r.auth ? `; protected by ${r.auth}` : ""}`), "");
  }

  // 2. Each part
  L.push("## 2. The parts", "");
  for (const e of tops) {
    const fields = e.props.filter(([k, v]) => k.trim() && v.trim());
    const kids = childrenOf(p, e.id);
    const notes = e.type === "entity" ? splitFields(e.body).notes : e.body;
    if (!fields.length && !notes.trim() && !kids.length) continue;
    L.push(`### ${e.name}`, "", `_${TYPES[e.type].label}${e.sub ? ` · ${e.sub}` : ""}_`, "");
    if (fields.length) L.push(...fields.map(([k, v]) => `- **${k}:** ${plain(v)}`), "");
    if (notes.trim()) L.push(notesUnder(notes, 2), "");
    if (kids.length && !isDataStore(e.type)) {
      const types = [...new Set(kids.map((k) => k.type))];
      L.push("**Inside it**", "", ...types.map((t) => `- ${plural(TYPES[t].label, kids.filter((k) => k.type === t).length)}: ${kids.filter((k) => k.type === t).map((k) => k.name).join(", ")}`), "");
      const inner = p.elements.filter((x) => x.parent === e.id);
      const innerRels = p.relations.filter((r) => inner.some((x) => x.id === r.from) && inner.some((x) => x.id === r.to));
      if (innerRels.length && inner.length <= 60) L.push("```mermaid", flowMermaid(p, inner, innerRels), "```", "");
    }
  }

  // 3. Data
  const stores = tops.filter((e) => isDataStore(e.type));
  const all = tablesOf(p);
  if (all.length) {
    L.push("## 3. Data", "");
    const links = tableLinks(all);
    for (const db of [...stores, undefined]) {
      const tables = all.filter((t) => (db ? t.db?.id === db.id : !t.db));
      if (!tables.length) continue;
      L.push(`### ${db ? db.name : "Other tables"}`, "");
      for (const t of tables) {
        L.push(`#### ${t.name}`, "", "| Column | Type | Rules |", "|---|---|---|", ...t.columns.map((c) => `| ${cell(c.name)} | ${cell(c.type)} | ${cell([c.pk && !/primary key|\bpk\b/i.test(c.rules) ? "primary key" : "", c.rules].filter(Boolean).join("; "))} |`), "");
      }
      const own = links.filter((l) => tables.some((t) => t.key === l.from));
      if (own.length) {
        L.push("**Links**", "", ...own.map((l) => `- ${all.find((t) => t.key === l.from)?.name}.${l.column} → ${all.find((t) => t.key === l.to)?.name}: ${l.one ? "one to one" : "many to one"}${l.optional ? ", optional" : ""}`), "");
      }
    }
  }

  // 4. Features, with the business scenarios they make up first
  const scenarios = scenariosOf(p);
  if (p.features.length || scenarios.length) {
    L.push("## 4. Features", "");
    if (scenarios.length) {
      L.push("What the business needs to happen from start to end, and the features that do it, in order.", "");
      for (const s of scenarios) {
        const prog = scenarioProgress(p, s);
        const people = scenarioActors(p, s).map((a) => nameOf(p, a));
        L.push(`### ${s.name}`, "", `_Business scenario · ${prog.status} · ${prog.done} of ${prog.total} features done${people.length ? ` · for ${people.join(", ")}` : ""}_`, "");
        if (s.goal.trim()) L.push(s.goal.trim(), "");
        const list = featuresOf(p, s);
        if (list.length) L.push(...list.map((f, i) => `${i + 1}. ${cell(f.name)} (${f.status})`), "");
        if (s.outcomes.length) L.push("**It works when**", "", ...s.outcomes.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`), "");
      }
      const loose = looseFeatures(p);
      if (loose.length) L.push("**Not in a business scenario:** " + loose.map((f) => cell(f.name)).join(", "), "");
    }
    L.push("| Feature | Status | Priority | Criteria met |", "|---|---|---|---|");
    for (const f of p.features) L.push(`| ${cell(f.name)} | ${f.status} | ${f.priority} | ${f.criteria.filter((c) => c.done).length} of ${f.criteria.length} |`);
    L.push("");
    for (const f of p.features) {
      L.push(`### ${f.name}`, "", `_${f.status} · ${f.priority}${f.actors.length ? ` · for ${f.actors.map((a) => nameOf(p, a)).join(", ")}` : ""}_`, "");
      if (f.story.trim()) L.push(f.story.trim(), "");
      if (f.criteria.length) L.push("**Done when**", "", ...f.criteria.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`), "");
      const seq = featureSequence(p, f);
      if (seq.rows.length) L.push("```mermaid", sequenceMermaid(seq), "```", "");
    }
  }

  // 5. API
  const endpoints = p.elements.filter((e) => e.type === "endpoint").map((e) => endpointOf(p, e));
  if (endpoints.length) {
    L.push("## 5. API", "");
    const owners = [...new Set(endpoints.map((e) => e.el.parent ?? ""))];
    for (const o of owners) {
      L.push(`### ${o ? nameOf(p, o) : "Other endpoints"}`, "", "| Endpoint | Auth | Request | Response |", "|---|---|---|---|");
      for (const e of endpoints.filter((x) => (x.el.parent ?? "") === o)) {
        L.push(`| \`${`${e.method} ${e.path}`.trim()}\` | ${cell(e.auth) || "_not written_"} | ${cell(e.request)} | ${cell(e.response)} |`);
      }
      L.push("");
    }
  }

  // 6. Security
  const sec = securityOf(p);
  const findings = securityFindings(p).open;
  if (findings.length || hasSecurity(sec)) {
    L.push("## 6. Security", "");
    if (sec.notes.trim()) L.push("### Security decisions", "", notesUnder(sec.notes, 2), "");
    if (sec.secrets.length) {
      L.push("### Keys and secrets", "", "| Key | Opens | Kept in | Changed |", "|---|---|---|---|", ...sec.secrets.map((s) => `| ${cell(s.name || s.id)} | ${cell(nameOf(p, s.for) || s.for)} | ${cell(nameOf(p, s.storedIn) || s.storedIn)} | ${cell(s.rotation)} |`), "");
    }
    if (sec.threats.length) {
      L.push("### Threats", "", "| Threat | On | Kind | Severity | Status | Stopped by |", "|---|---|---|---|---|---|", ...sec.threats.map((t) => `| ${cell(t.threat)} | ${cell(t.on ? nameOf(p, t.on) : "the system")} | ${strideText(t.stride)} | ${t.severity} | ${t.status} | ${cell(t.mitigation)} |`), "");
    }
    if (sec.checklist.length) L.push("### Security checklist", "", "| Check | Standard | Done | Notes | Evidence |", "|---|---|---|---|---|", ...sec.checklist.map((c) => `| ${cell(c.text)} | ${cell(c.standard)} | ${c.done ? "yes" : "no"} | ${cell(c.note)} | ${cell(c.links.join(", "))} |`), "");
    if (sec.accepted.length) L.push("### Accepted findings", "", "| Finding | Reason |", "|---|---|", ...sec.accepted.map((a) => `| ${cell(a.key)} | ${cell(a.why)} |`), "");
    const acceptedThreats = sec.threats.filter((t) => t.acceptanceReason?.trim());
    if (acceptedThreats.length) L.push("### Threat acceptance reasons", "", ...acceptedThreats.map((t) => `- **${cell(t.id)}:** ${plain(t.acceptanceReason ?? "")}`), "");
    if (findings.length) {
      L.push("### Still to fix", "", ...findings.map((f) => `- **${f.severity}**: ${f.text}`), "");
    }
  }

  // 7. Build
  if (tracking) {
    L.push("## 7. How far it is built", "", `${build.done} of ${build.total} parts are built and ${build.building} are being built.`, "");
  }
  return L.join("\n");
}
