// Builds the Markdown "context pack" an AI coding tool receives for a
// selection or the whole system. Moves to crates/core once the CLI and MCP
// server need it.

import { buildOf, isBuildable } from "./build";
import { KIND_TEXT, TYPES } from "./catalog";
import { elementById } from "./paths";
import { endpointOf } from "./api";
import { childrenOf, findFrame, nameOf } from "./queries";
import { featuresOf, scenarioActors, scenarioById, scenarioProgress, scenariosOf, scenariosWith } from "./scenarios";
import { isDataStore, splitFields, tableLinks, tablesForUseCase, tablesOf, type Table } from "./data";
import { screenParts, screenPath, usedIn } from "./screens";
import { phaseLabel } from "./phases";
import { keyPlace, marksOf, securityOf, strideText } from "./security";
import { featureSequence, sequenceMermaid, useCaseSequence } from "./sequence";
import type { PlanElement, Project, Relation } from "./types";

const plain = (v: string) => v.replace(/\[\[([^\]]+)\]\]/g, "$1");
const mmId = (id: string) => `n${id.replace(/[^A-Za-z0-9]/g, (c) => `_${c.charCodeAt(0).toString(16)}_`)}`;
const mmLabel = (name: string) => JSON.stringify(name.replace(/"/g, "#quot;").replace(/[\r\n]/g, " ").replace(/</g, "#lt;").replace(/>/g, "#gt;"));

function mmNode(n: PlanElement): string {
  const label = mmLabel(n.name);
  switch (n.type) {
    case "actor": return `([${label}])`;
    case "database":
    case "nosql":
    case "graphdb":
    case "cache": return `[(${label})]`;
    case "decision": return `{${label}}`;
    case "startend": return `([${label}])`;
    case "inputoutput": return `[/${label}/]`;
    case "subprocess": return `[[${label}]]`;
    case "preparation": return `{{${label}}}`;
    case "connector": return `((${label}))`;
    case "manualinput": return `@{ shape: sl-rect, label: ${label} }`;
    case "manualoperation": return `@{ shape: trap-t, label: ${label} }`;
    case "multidocument": return `@{ shape: docs, label: ${label} }`;
    case "document": return `@{ shape: doc, label: ${label} }`;
    case "display": return `@{ shape: curv-trap, label: ${label} }`;
    case "timer": return `@{ shape: delay, label: ${label} }`;
    case "queue":
    case "adapter": return `[[${label}]]`;
    case "gateway": return `{{${label}}}`;
    case "cdn": return `((${label}))`;
    case "external": return `>${label}]`;
    case "endpoint": return `[/${label}/]`;
    default: return `[${label}]`;
  }
}

/** A Mermaid flowchart of these parts and lines: the parts inside another one in a box named after it. */
export function flowMermaid(p: Project, els: PlanElement[], rels: Relation[]): string {
  const set = new Set(els.map((e) => e.id));
  const L = ["flowchart LR"];
  els.filter((n) => !n.parent).forEach((n) => L.push(`  ${mmId(n.id)}${mmNode(n)}`));
  const owners = [...new Set(els.filter((n) => n.parent).map((n) => n.parent as string))];
  owners.forEach((owner) => {
    L.push(`  subgraph ${mmId(owner)}_inner[${mmLabel(`Inside ${nameOf(p, owner)}`)}]`);
    els.filter((n) => n.parent === owner).forEach((n) => L.push(`    ${mmId(n.id)}${mmNode(n)}`));
    L.push("  end");
  });
  rels.forEach((r) => {
    const frame = findFrame(p, r.to);
    const to = frame?.members ? frame.members.filter((m) => set.has(m)).map(mmId).join(" & ") : mmId(r.to);
    if (to && set.has(r.from)) L.push(`  ${mmId(r.from)} ${r.async ? "-.->" : "-->"}|${mmLabel(r.kind === "then" && r.note?.trim() ? r.note.trim() : r.kind)}| ${to}`);
  });
  return L.join("\n");
}

export function rulesOf(n: PlanElement): string[] {
  const out: string[] = [];
  let inRules = false;
  for (const line of n.body.split("\n")) {
    if (line.startsWith("## ")) inRules = line.slice(3).trim() === "Rules";
    else if (inRules && line.startsWith("- ") && line.slice(2).trim()) out.push(line.slice(2).trim());
  }
  return out;
}

/**
 * How to build from the pack, said first: what the selection is for the coding tool (the whole system as a reference;
 * a feature, a scenario or a part to build), and what in it is a requirement.
 */
function howToBuild(p: Project, o: { title: string; feature: boolean; scenario: boolean; whole: boolean; selType?: string; data: boolean; built: boolean; endpoints: boolean; sensitive: boolean; rules: boolean }): string[] {
  const what = o.whole
    ? `This is the plan of the whole system. Use it as the reference while you build any part of it, one feature at a time.`
    : o.feature
      ? `Build the feature ${o.title} as this plan describes. It is done when every acceptance criterion is met, each with a test.`
      : o.scenario
        ? `Build the business scenario ${o.title}: its features in order, each working and tested before the next.`
        : o.selType === "usecase"
          ? `Build ${o.title} as this plan describes, following its flow, the failure paths too.`
          : o.data
            ? `Build ${o.title}: its tables as listed here, with their columns, keys and links, as migrations.`
            : `Build ${o.title} as this plan describes.`;
  const L = ["## How to build from this", "", what, ""];
  L.push("- The names, paths, fields, request and response shapes and error answers here are the design: keep to them.");
  L.push("- This pack is selected context. Work within the requested task and necessary dependencies. Missing parts are not deletion instructions. Preserve IDs and unrelated work.");
  L.push("- Record code evidence and tests actually run. Mark implementation done and tick acceptance criteria only after verification; keep partial work building. Report failures and unknowns.");
  L.push("- Generated threats stay open. Closing a threat requires explicit implementation review and validation, with evidence and reviewer in security notes. Preserve existing review evidence and separate acceptance reasons. Never include secret values.");
  L.push("- Propose risk acceptance for user review; mark accepted only when the user explicitly accepted that risk.");
  L.push("- If the plan has a checker, report errors and warnings separately. OK with warnings does not prove security or completion. If checks cannot run, say they were not run.");
  if (o.rules) L.push("- Every rule under \"Rules to respect\" is a requirement: build it, and test it.");
  if (o.built) L.push("- Parts marked built exist in the code already: reuse them, and change them only where this needs it.");
  if (o.endpoints || o.sensitive) L.push("- Security comes with it: let in only the roles each endpoint's auth names, never log sensitive columns, and read keys from where they are kept, never from code.");
  L.push(
    p.info?.code?.trim()
      ? "- The plan's folder is in the code, with an AGENTS.md: mark there what you build, and add what you build that the plan does not have."
      : "- Where the code has to differ from this plan, or needs a part it does not have, say so when you finish, with the plan's IDs.",
  );
  return [...L, ""];
}

export function buildContext(p: Project, selection: string | string[] | null, today: string): string {
  const multiple = Array.isArray(selection) ? [...new Set(selection)].filter((id) => elementById(p, id)) : [];
  const sel = typeof selection === "string" ? selection : multiple.length === 1 ? multiple[0] : null;
  const ids: string[] = [];
  const feature = sel ? p.features.find((f) => f.id === sel) : undefined;
  const scenario = scenarioById(p, sel);
  const relation = sel ? p.relations.find((r) => r.id === sel) : undefined;
  const group = sel ? findFrame(p, sel) : undefined;
  let title: string;

  if (multiple.length > 1) {
    const selected = new Set(multiple);
    for (const id of selected) for (const e of p.elements) if (e.parent === id) selected.add(e.id);
    ids.push(...selected);
    for (const r of p.relations) if (selected.has(r.from) || selected.has(r.to)) ids.push(r.from, r.to);
    title = `${multiple.length} selected parts: ${multiple.map((id) => nameOf(p, id)).join(", ")}`;
  } else if (!sel || (!feature && !scenario && !relation && !group?.members && !elementById(p, sel))) {
    p.elements.forEach((e) => ids.push(e.id));
    title = `Whole system, ${p.name}`;
  } else if (feature || scenario) {
    // A scenario brings everything its features go through.
    for (const f of feature ? [feature] : featuresOf(p, scenario!)) {
      ids.push(...f.actors, ...f.touches, ...Object.keys(f.steps));
      Object.values(f.steps).forEach((st) => st.forEach((s) => { if (s.from) ids.push(s.from); if (s.to) ids.push(s.to); }));
    }
    title = feature ? `${feature.id} ${feature.name}` : `${scenario!.id} ${scenario!.name}`;
  } else if (relation) {
    for (const end of [relation.from, relation.to]) ids.push(...(findFrame(p, end)?.members ?? [end]));
    title = `${nameOf(p, relation.from)} ${relation.kind} ${nameOf(p, relation.to)}`;
  } else if (group?.members) {
    ids.push(...group.members);
    p.relations.forEach((r) => {
      if (r.to === sel && elementById(p, r.from)) ids.push(r.from);
      if (r.from === sel && elementById(p, r.to)) ids.push(r.to);
    });
    title = `${group.label || sel} group`;
  } else {
    const around = new Set([sel]);
    p.relations.forEach((r) => {
      if (r.from === sel || r.to === sel) around.add(r.from).add(r.to);
    });
    around.forEach((id) => ids.push(...(findFrame(p, id)?.members ?? [id])));
    const descendants = new Set([sel]);
    for (const id of descendants) for (const c of childrenOf(p, id)) { descendants.add(c.id); ids.push(c.id); }
    // A screen comes with what it is built from and what that calls, down to the API.
    const type = elementById(p, sel)?.type;
    if (type === "screen" || type === "uicomponent") {
      screenParts(p, sel).forEach((x) => ids.push(x.el.id));
      screenPath(p, sel).forEach((e) => ids.push(e.id));
    }
    title = `${sel} ${nameOf(p, sel)} and its connections`;
  }

  // Written flows can name participants that have no direct line to the use case itself.
  for (const e of p.elements) if (ids.includes(e.id)) for (const st of e.flow ?? []) {
    if (st.from) ids.push(st.from);
    if (st.to) ids.push(st.to);
  }
  const set = new Set(ids);
  const inSet = (id: string) => {
    const frame = findFrame(p, id);
    return frame?.members ? frame.members.some((m) => set.has(m)) : set.has(id);
  };
  const els = p.elements.filter((e) => set.has(e.id));
  const rels = p.relations.filter((r) => inSet(r.from) && inSet(r.to));
  const relName = (id: string) => {
    const frame = findFrame(p, id);
    if (!frame?.members) return nameOf(p, id);
    return `${frame.label ?? id} (${frame.members.filter((m) => set.has(m)).map((m) => nameOf(p, m)).join(", ")})`;
  };

  const L: string[] = [
    `# Build context: ${title}`,
    `> Project: ${p.name} · generated ${today} · ${els.length} elements · ${rels.length} relations`,
  ];
  const selEl = sel ? elementById(p, sel) : undefined;
  // What the guidance at the top needs to know: what is in the pack.
  const whole = multiple.length < 2 && !feature && !scenario && !relation && !group?.members && !selEl;
  const sec = securityOf(p);
  const sensitive = tablesOf(p)
    .filter((t) => (t.el && set.has(t.el.id)) || (t.db && set.has(t.db.id)))
    .flatMap((t) => t.columns.filter((c) => marksOf(c).length).map((c) => `${t.name}.${c.name} (${marksOf(c).join(", ")})`));
  const rules = els.flatMap((n) => rulesOf(n).map((r) => `- ${r} (${n.id})`));
  if (selEl?.parent) L.push(`> Part of: ${nameOf(p, selEl.parent)} (${selEl.parent}), inner view`);
  // What the project is, so the coding tool knows the kind of system and its technologies.
  const about = [p.info?.kind && `> Kind: ${p.info.kind}`, p.info?.size?.trim() && `> Size: ${p.info.size.trim()}`, p.info?.stack.trim() && `> Main technologies: ${p.info.stack.trim()}`, p.info?.description.trim() && `> ${p.info.description.trim()}`];
  L.push(...about.filter((x): x is string => !!x));
  L.push("");
  L.push(
    ...howToBuild(p, {
      title: feature ? `${feature.id} ${feature.name}` : scenario ? `${scenario.id} ${scenario.name}` : selEl ? `${selEl.name} (${selEl.id})` : title,
      feature: !!feature, scenario: !!scenario, whole, selType: selEl?.type, data: !!selEl && (selEl.type === "entity" || isDataStore(selEl.type)),
      built: els.some((n) => n.build || n.code), endpoints: els.some((n) => n.type === "endpoint"), sensitive: sensitive.length > 0, rules: rules.length > 0,
    }),
  );

  if (feature) {
    L.push(
      "## Feature",
      `**Status:** ${feature.status} · **Priority:** ${feature.priority}${feature.phase ? ` · **Phase:** ${phaseLabel(p, feature.phase)}` : ""} · **Actors:** ${feature.actors.map((a) => nameOf(p, a)).join(", ") || "none"}`,
      "", "### User story", feature.story || "_Not written yet._",
      "", "### Acceptance criteria",
      ...(feature.criteria.length ? feature.criteria.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`) : ["_None yet._"]),
      "",
    );
    for (const [owner, steps] of Object.entries(feature.steps)) {
      if (!steps.length) continue;
      L.push(`## Inside ${nameOf(p, owner)} (${owner})`,
        ...steps.map((s, k) => `${k + 1}. ${s.from && s.to ? `${nameOf(p, s.from)} → ${nameOf(p, s.to)}: ` : ""}${s.text}`), "");
    }
    // The whole path in order, as the Sequence view draws it.
    const seq = featureSequence(p, feature);
    if (seq.rows.length) L.push("## Sequence", "```mermaid", sequenceMermaid(seq), "```", "");
    // The business scenarios it is part of, and what comes before and after it there.
    const within = scenariosWith(p, feature.id);
    if (within.length) {
      L.push("## Part of", ...within.map(({ s, at }) => {
        const near = [s.features[at - 2] && `after ${nameOf(p, s.features[at - 2])}`, s.features[at] && `before ${nameOf(p, s.features[at])}`].filter(Boolean).join(", ");
        return `- **${s.id} ${s.name}**, a business scenario: step ${at} of ${s.features.length}${near ? `, ${near}` : ""}.${s.goal.trim() ? ` Its goal: ${s.goal.trim()}` : ""}`;
      }), "");
    }
  }
  if (scenario) {
    const list = featuresOf(p, scenario);
    const prog = scenarioProgress(p, scenario);
    const people = scenarioActors(p, scenario).map((a) => nameOf(p, a));
    L.push(
      "## Business scenario",
      `**Status:** ${prog.status} (${prog.done} of ${prog.total} features done)${people.length ? ` · **People:** ${people.join(", ")}` : ""}`,
      "", "### Goal", scenario.goal.trim() || "_Not written yet._",
      "", "### Its features, in the order they happen",
      ...(list.length ? list.map((f, i) => `${i + 1}. ${f.id} ${f.name} (${f.status}, ${f.priority})${f.story.trim() ? `: ${f.story.trim()}` : ""}`) : ["_None yet._"]),
      "", "### Outcomes",
      ...(scenario.outcomes.length ? scenario.outcomes.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`) : ["_None yet._"]),
      "",
    );
    for (const f of list) {
      if (!f.criteria.length) continue;
      L.push(`## ${f.id} ${f.name}: acceptance criteria`, ...f.criteria.map((c) => `- [${c.done ? "x" : " "}] ${c.text}`), "");
    }
  }
  // The selected part's own file: every field it has, and its notes (a table's columns come under Tables).
  for (const detail of multiple.length > 1 ? els.filter((e) => multiple.includes(e.id)) : selEl ? [selEl] : []) {
    const fields = detail.props.filter(([k, v]) => k.trim() && v.trim());
    const notes = (detail.type === "entity" ? splitFields(detail.body).notes : detail.body).trim().replace(/^(#{1,5})(\s)/gm, "#$1$2");
    if (fields.length || notes || detail.sub) {
      L.push(`## ${detail.name}`, ...(detail.sub ? [`_${detail.sub}_`, ""] : []), ...fields.map(([k, v]) => `- **${k}:** ${plain(v)}`), ...(notes ? ["", notes] : []), "");
    }
  }
  if (selEl && (selEl.type === "screen" || selEl.type === "uicomponent")) {
    const parts = screenParts(p, selEl.id);
    const inside = new Set([selEl.id, ...parts.map((x) => x.el.id)]);
    if (parts.length) {
      L.push(
        `## How ${selEl.name} is built`,
        ...parts.map(({ el, depth }) => {
          const facts = el.props.filter(([, v]) => v.trim()).map(([k, v]) => `${k}: ${plain(v)}`).join("; ");
          const elsewhere = usedIn(p, el.id).filter((u) => !inside.has(u.id));
          return `${"  ".repeat(depth)}- ${el.name} (${el.id})${facts ? `: ${facts}` : ""}${elsewhere.length ? `. Shared, also on ${elsewhere.map((u) => u.name).join(", ")}` : ""}`;
        }),
        "",
      );
    }
    const path = screenPath(p, selEl.id);
    if (path.length) {
      L.push(`## What ${selEl.name} calls`, "From the screen and its components to the server, nearest first:",
        ...path.map((e) => `- ${e.name} (${e.id}, ${TYPES[e.type].label.toLowerCase()})`), "");
    }
  }
  if (whole) {
    const scenarios = scenariosOf(p);
    if (scenarios.length) {
      L.push("## Business scenarios", "| ID | Scenario | Its features, in order | Features done |", "|---|---|---|---|",
        ...scenarios.map((s) => `| ${s.id} | ${s.name} | ${s.features.join(", ")} | ${scenarioProgress(p, s).done} of ${s.features.length} |`), "");
    }
    L.push("## Features", "| ID | Feature | Status | Priority |", "|---|---|---|---|",
      ...p.features.map((f) => `| ${f.id} | ${f.name} | ${f.status} | ${f.priority} |`), "");
  }

  // Once the plan says what is built, the coding tool reuses what exists and builds only the rest.
  const built = els.some((n) => n.build || n.code);
  if (built) L.push("## Elements", "Parts marked built exist in the code already: use them and change them only where this needs it; build the rest.", "", "| ID | Name | Type | Built | Key facts |", "|---|---|---|---|---|");
  else L.push("## Elements", "| ID | Name | Type | Key facts |", "|---|---|---|---|");
  els.forEach((n) => {
    const facts = (n.type === "endpoint" ? n.props.slice(2, 4) : n.props.slice(0, 2))
      .filter(([, v]) => v.trim())
      .map(([k, v]) => `${k}: ${plain(v)}`)
      .join("; ");
    const b = buildOf(n);
    const state = !isBuildable(n.type) ? "" : `${b === "done" ? "built" : b === "building" ? "being built" : "not yet"}${n.code ? ` in \`${n.code}\`` : ""}${n.unplanned ? ", added while building" : ""}`;
    L.push(`| ${n.id} | ${n.name} | ${TYPES[n.type].label.toLowerCase()}${n.parent ? ` (in ${n.parent})` : ""} |${built ? ` ${state} |` : ""} ${facts} |`);
  });

  L.push("", "## Relations");
  rels.forEach((r) =>
    L.push(`- ${relName(r.from)} **${KIND_TEXT[r.kind] ?? r.kind}** ${relName(r.to)}${r.note ? ` (${r.note})` : ""}${r.async ? ", async" : ""}${r.auth ? `; protected by ${r.auth}` : ""}`),
  );

  // A use case: its flow in order, and the tables it reads and writes with their columns.
  if (selEl?.type === "usecase") {
    const seq = useCaseSequence(p, selEl);
    if (seq.rows.length) L.push("", `## Flow of ${selEl.name}${seq.derived ? " (from its lines; no written flow yet)" : ""}`, "```mermaid", sequenceMermaid(seq), "```");
    const tables = tablesForUseCase(p, selEl.id);
    if (tables.length) {
      L.push("", "## Data it touches");
      for (const { table, access } of tables) {
        L.push("", `### ${table.name} (${access}${table.db ? `, in ${table.db.name}` : ""})`, "| column | type | rules |", "|---|---|---|");
        for (const c of table.columns) L.push(`| ${c.name} | ${c.type} | ${[c.pk ? "primary key" : "", c.rules].filter(Boolean).join("; ")} |`);
      }
    }
  }

  // A table, or a database: the columns of its tables, and the tables a table links to or is linked from.
  if (selEl && (selEl.type === "entity" || isDataStore(selEl.type))) {
    const all = tablesOf(p);
    const own = all.filter((t) => t.key === selEl.id || t.db?.id === selEl.id);
    const links = tableLinks(all).filter((l) => own.some((t) => t.key === l.from || t.key === l.to));
    const near = all.filter((t) => !own.includes(t) && links.some((l) => l.from === t.key || l.to === t.key));
    const list: Table[] = [...own, ...near];
    if (list.length) {
      L.push("", "## Tables");
      for (const t of list) {
        L.push("", `### ${t.name}${t.db ? ` (in ${t.db.name})` : ""}${near.includes(t) ? ", linked" : ""}`, "| column | type | rules |", "|---|---|---|");
        for (const c of t.columns) L.push(`| ${c.name} | ${c.type} | ${[c.pk && !/primary key|\bpk\b/i.test(c.rules) ? "primary key" : "", c.rules].filter(Boolean).join("; ")} |`);
      }
      if (links.length) {
        L.push("", "Links:", ...links.map((l) => `- ${all.find((t) => t.key === l.from)?.name}.${l.column} → ${all.find((t) => t.key === l.to)?.name}: ${l.one ? "one to one" : "many to one"}${l.optional ? ", optional" : ""}`));
      }
    }
  }

  const endpoints = els.filter((n) => n.type === "endpoint").map((n) => endpointOf(p, n));
  if (endpoints.length) {
    L.push("", "## API contracts");
    for (const e of endpoints) {
      L.push("", `### ${`${e.method} ${e.path}`.trim()} (${e.el.id})`);
      for (const [k, v] of [["Auth", e.auth], ["Request", e.request], ["Response", e.response], ...e.extra] as [string, string][]) {
        if (v.trim()) L.push(`- ${k}: ${plain(v)}`);
      }
      if (e.errors.length) L.push(`- Errors: ${e.errors.map((x) => [x.code, plain(x.text)].filter(Boolean).join(" ")).join("; ")}`);
    }
  }

  // Security: sensitive columns, keys and threats of what is in this pack, so the code keeps them.
  const keys = sec.secrets.filter((s) => s.usedBy.some((id) => set.has(id)));
  const threats = sec.threats.filter((t) => t.status !== "accepted" && (t.on ? set.has(t.on) || rels.some((r) => r.id === t.on) : !sel));
  if (sensitive.length || keys.length || threats.length) {
    L.push("", "## Security");
    if (sensitive.length) L.push("", "Sensitive columns: never log them, and return them only to whoever may see them.", ...sensitive.map((s) => `- ${s}`));
    if (keys.length) {
      L.push("", "Keys: read them from where they are kept; never put them in code or config files.",
        ...keys.map((s) => `- ${s.name || s.id}${s.kind ? ` (${s.kind.toLowerCase()})` : ""}, kept in ${keyPlace(p, s).label || "a place not said yet"}${s.rotation ? `, changed ${s.rotation.charAt(0).toLowerCase()}${s.rotation.slice(1)}` : ""}`));
    }
    if (threats.length) {
      L.push("", "Threats to guard against:",
        ...threats.map((t) => `- ${t.threat}${t.on ? ` (${nameOf(p, t.on)})` : ""}: ${strideText(t.stride)}, ${t.severity}${t.mitigation ? `. Mitigation: ${t.mitigation}` : ""}${t.status === "accepted" ? `. Acceptance reason: ${t.acceptanceReason ?? t.mitigation}` : ""}${t.removedTarget ? `. Removed target: ${t.removedTarget}; needs reassignment/review` : ""}`));
    }
  }

  L.push("", "## Diagram", "```mermaid", flowMermaid(p, els, rels), "```");

  if (rules.length) L.push("", "## Rules to respect", ...rules);
  if (feature) {
    const open = feature.criteria.filter((c) => !c.done);
    if (open.length) L.push("", "## Still to build", ...open.map((c) => `- ${c.text}`));
  }
  if (scenario) {
    const open = featuresOf(p, scenario).filter((f) => f.status !== "Done");
    if (open.length) L.push("", "## Still to build", ...open.map((f) => `- ${f.id} ${f.name} (${f.status})`));
  }
  return L.join("\n");
}
