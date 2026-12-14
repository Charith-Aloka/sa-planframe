// A coding agent (Claude Code, Codex, Cursor, Copilot…) working in the code can read and write the plan too, when the
// plan's folder sits in the code's folder. The folder then holds AGENTS.md, the agent's instructions, and .guide/, the
// same guide the AI section hands to any AI: the format, the types, how to plan well and the checker. The app writes
// them; the agent maps the code into the plan, builds from it, and marks what it built.

import { plural } from "./catalog";
import { buildCount, featureParts, nextUp } from "./build";
import { elementById, featurePath, filePath, scenarioPath } from "./paths";
import { featuresOf, scenarioById } from "./scenarios";
import { partPhases, phaseLabel, phaseOfPart, phasesOf } from "./phases";
import { securityOf } from "./security";
import type { PlanFiles } from "./files";
import type { Project, Threat } from "./types";
import { AI_REVIEW_RULES } from "./aiInstructions";

/** The folder the guide lives in, inside the project's folder. The app and the checker skip it when reading the plan. */
export const GUIDE_DIR = ".guide";

/** The plan's folder inside a code folder: the project's name in lowercase, with _planner after it. */
export function plannerFolderName(name: string): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${base || "project"}_planner`;
}

/** Where the code is, said for people: ".." is the folder the plan sits in. */
export const codeWhere = (code: string) => (code.trim() === ".." ? "the folder above this one (`..`)" : `\`${code.trim()}\``);

/** The checker, run from the code's top folder on the plan's folder there. */
/** PowerShell single-quoted arguments also preserve spaces, apostrophes and shell metacharacters. */
export const shellPath = (path: string) => `'${path.replaceAll("'", "''")}'`;
export const checkCommand = (folder: string) => `python ${shellPath(`${folder}/${GUIDE_DIR}/scripts/check_plan.py`)} ${shellPath(folder)}`;

/** AGENTS.md: what the folder is and the agent's jobs in it. */
export function agentGuide(p: Project, folder: string): string {
  const code = p.info?.code?.trim() ?? "";
  const counts = buildCount(p.elements);
  // The plan sits inside the code: the agent works from the code's top folder.
  const inCode = code === "..";
  const L = [
    `# ${p.name}: the plan, for coding agents`,
    "",
    `This folder (\`${folder}\`) is the software plan of ${p.name}, made with SA Planframe${code ? `. The code is in ${codeWhere(code)}` : ""}.`,
    "Every part of the system is one Markdown file here: the apps, services, endpoints, use cases, tables and features, with typed lines between them. The SA Planframe app draws the diagrams from these files and reloads them as soon as you save one, so the people you work for see your changes on the diagrams.",
    "",
    `Read this file first. Before you write a plan file, read \`${GUIDE_DIR}/reference/format.md\`; before you plan, \`${GUIDE_DIR}/SKILL.md\`.`,
    "",
    "## What is here",
    "",
    "| Path | What it holds |",
    "|---|---|",
    "| `planner.json` | The project: what it is, its size, its main technologies, the phases it ships in, and where its code is (`code`). |",
    "| `README.md` | Every part, feature and business scenario with its ID and file. The app writes it when it saves; do not edit it. |",
    "| `actors/`, `apps/`, `services/`, `data/`, `messaging/`, `external/`, … | One file per part. The parts inside a part sit in a folder named like its file, such as `services/ticket-service/api/post-tickets.md`. |",
    "| `features/` | One file per feature: its status, phase, story, acceptance criteria, the parts it goes through and its steps. |",
    "| `scenarios/` | One file per business scenario: its goal, outcomes, and its features in the order they happen. |",
    "| `security.md` | The keys and where they are kept, the threats with what stops them, the security checklist, and findings accepted with their reason. |",
    "| `threat-model.json` | The threat model diagram, drawn in the app's Security section. Never edit it. |",
    "| `views/*.canvas`, `**/inner.canvas` | Where things sit on the diagrams. Never edit them; the app places new parts itself. |",
    "| Other Markdown files, such as `docs/` | The team's own notes: requirements, decisions, meeting notes. Read the ones about your task. They are not plan parts: they have no header, and the app shows them as they are. |",
    `| \`${GUIDE_DIR}/\` | \`SKILL.md\` (how to plan well), \`reference/format.md\` (the file format), \`reference/types.md\` (every type, its folder, ID prefix, fields and usual sections), \`scripts/check_plan.py\` (the checker). |`,
    "",
    "## Before you start",
    "",
    "1. Read `planner.json`: what the system is, how big it is, its main technologies and its phases.",
    "2. Find the parts and features your task is about in `README.md`, then read their files and the files they link to.",
    "3. Read the team's notes that are about your task.",
    "",
    "## How far it is built",
    "",
    "Each part says how far it is built, in its header:",
    "",
    "```yaml",
    "build: done          # planned (or left out), building, or done",
    "code: src/tickets/   # where it is in the code, from the code's top folder; several paths with commas",
    "unplanned: true      # only on what was added while building, not planned first",
    "```",
    "",
    "A feature says it with `status:` (Backlog, Planned, In progress, Done) and ticks its acceptance criteria (`- [x]`).",
    counts.total ? `Now: ${counts.done} of ${counts.total} parts are done and ${counts.building} are being built.` : "",
    "",
    "## Your jobs",
    "",
    "The prompt you get names one of these.",
    "",
    "### Map the code",
    "",
    "Draw what the code really has into the plan, when the plan is empty or behind the code.",
    "",
    "1. Read the code: what runs (apps, services, workers, scheduled jobs), what it keeps data in (databases, caches, file storage), what it talks to (queues, outside systems, sign-in), and how people get in.",
    `2. Write one file for each, with the lines between them, as \`${GUIDE_DIR}/reference/format.md\` says. Inside each service or app server: endpoints from its routes (an admin app's routes, such as \`/admin/...\`, are its own endpoints, with the line from the app or its data access that calls them), use cases from its handlers, adapters from its repositories and clients, tables from its migrations or models (with their columns, keys and links). Inside each app: screens from its routes, and the components several screens share.`,
    "3. Write its security as the code has it: each endpoint's `auth` from its guards or middleware (the roles it lets in), how each kind of user signs in, what protects each connection (TLS, tokens, keys) in the line's `auth`, the columns that hold personal, secret or payment data marked in their rules, and in `security.md` the keys and passwords the code uses, by name, with where they are read from. **Never copy a key's or a password's value into the plan.**",
    "4. Write the main features: what people can do with the system, each with a story, acceptance criteria ticked where the code does them, `touches` and steps. Then the business scenarios they make up (a customer from sign-up to first order, say), each listing its features in order.",
    "5. Record `code:` paths for observed implementation. Mark a complete, verified part `build: done`; use `building` for a partial implementation and leave uncertain parts planned. Record what you inspected, which tests ran and what remains unverified under `## Build notes`. Do not mark it `unplanned`: mapping is not adding.",
    "6. Write only what is in the code. Where you are not sure, say so in the notes (`Not sure: …`).",
    "",
    "A big codebase: map the system first (the top-level parts and their lines), run the checker, then go inside one service or app at a time.",
    "",
    "### Build from the plan",
    "",
    "Build a feature or a part as the plan says. When `planner.json` lists `phases`, build in their order: a phase's features (each feature's `phase`) before the next phase's, so each phase can ship.",
    "",
    "1. Read its file, the files it links to, and its feature's steps. Fields and `## Rules` are requirements, `## Errors` are the error answers, a use case's `flow` is the order of its steps with what happens when one fails, and each acceptance criterion is a test to write.",
    "2. Build its security with it: let in only the roles each endpoint's `auth` names; never log a column marked personal, secret or payment, or return it to someone who may not see it; read keys from where `security.md` says they are kept. For each open threat in `security.md` on what you build, implement and test its mitigation; only after explicit review and validation set `status: handled`, recording evidence and reviewer in security notes.",
    "3. Mark the plan as you go: `build: building` on a part when you start it; `build: done` and `code:` when it works and its tests pass. A feature is `In progress` while you work on it; tick each criterion the code meets, and make it `Done` when all are met.",
    "4. **Anything you add that the plan does not have** goes into the plan too, with its actual build status, `code:` and `unplanned: true`, and a note on why it was needed. Parts and features get their own files; columns stay in their table's `## Fields`, with the owning table flagged `unplanned: true` if it was changed beyond the plan. The architect reviews these in the app.",
    "5. **Built it differently from the plan** (another path, another table shape, another library)? Change the plan to match the code, and add a line under `## Build notes` in its notes saying what changed and why. The plan must never say something the code does not do.",
    "6. Never delete a part of the plan. If something planned is not needed, say so under `## Build notes` and in your reply.",
    "",
    "### Bring the plan up to date",
    "",
    "After code was written without updating the plan: compare each part with the code. Mark verified complete implementation `done` with its `code:`, partial work `building`, and leave uncertain parts planned. Record inspected code and tests actually run under `## Build notes`. Add implementation missing from the plan with `unplanned: true`; fix differences with reasons. Close threats only after explicit review and validation with evidence and reviewer in security notes. Keep generated threats open. List what you changed.",
    "",
    "### Plan",
    "",
    `Plan new parts or features, or change the plan, as \`${GUIDE_DIR}/SKILL.md\` says (skip its zip steps: edit the files here in place). New parts have no \`build\` key: they are planned.`,
    "",
    "## Rules",
    "",
    ...AI_REVIEW_RULES.filter((rule) => !rule.startsWith("Planning changes")).map((rule) => `- ${rule}`),
    "- **IDs never change.** A new part gets its type's prefix and the next free number (`SVC-05` after `SVC-04`, `FEAT-012` after `FEAT-011`); the prefixes are in `reference/types.md`. `README.md` falls behind while you work, so search the files for the highest number in use (`id: SVC-`) before you add one. Refer to parts by ID in `parent`, `relations`, `touches`, `steps` and `flow`.",
    "- A line lives in the file of the part it starts from, under `relations`.",
    "- Never write `.canvas` files, `threat-model.json` or coordinates, and never edit `README.md`. The app does them.",
    "- Keep `build`, `code` and `unplanned` as they are, unless your work changes them. Only the architect removes `unplanned`, in the app.",
    "- Leave the team's notes as they are, unless your task is to change them.",
    `- After writing plan files, run the checker: \`${inCode ? checkCommand(folder) : `python ${GUIDE_DIR}/scripts/check_plan.py .`}\` ${inCode ? "from the code's top folder" : "in this folder"} (it needs PyYAML: \`pip install pyyaml\`; where \`python\` is not found, try \`python3\` or \`py\`). Fix every error and run it again until it prints OK. If you cannot run Python, check your files against the checklist at the end of \`${GUIDE_DIR}/reference/format.md\`.`,
    "",
    "## When you finish",
    "",
    "Say what you built, mapped or planned, with IDs, code evidence and tests actually run. List unplanned additions, proposed deletions and remaining unknowns. Report checker errors and warnings separately; never claim checks ran when they did not.",
    "",
  ];
  return L.filter((line, i, all) => !(line === "" && all[i - 1] === "")).join("\n");
}

/** Files the project's folder gets when its code is set: AGENTS.md for every agent, and CLAUDE.md pointing Claude Code at it. */
export function agentFiles(p: Project, folder: string): PlanFiles {
  if (!p.info?.code?.trim()) return {};
  return {
    "AGENTS.md": agentGuide(p, folder),
    "CLAUDE.md": `# ${p.name}: the plan\n\nThis folder is the software plan, made with SA Planframe. The instructions for coding agents are in AGENTS.md:\n\n@AGENTS.md\n`,
  };
}

/** The marker around the note the app adds to the code's own AGENTS.md and CLAUDE.md, so it is added once. */
export const ROOT_NOTE_START = "<!-- nex6one-planner -->";
export const ROOT_NOTE_END = "<!-- /nex6one-planner -->";

/** A note for the code's own AGENTS.md and CLAUDE.md, so every task there keeps the plan in step. */
export function rootNote(folder: string): string {
  return [
    ROOT_NOTE_START,
    "## The software plan",
    "",
    `The plan of this software is in \`${folder}/\`, made with SA Planframe: one Markdown file per part and feature, with what each must do, its rules and its security. Read \`${folder}/AGENTS.md\` before working on a feature, and build what the plan says.`,
    "",
    `Keep the plan in step for the requested task: mark each part \`build: building\` when you start it and \`build: done\` with \`code:\` only when it works and its tests pass; add new implementation with \`unplanned: true\`; record differences under \`## Build notes\`. Planning tasks change design files only and preserve implementation status. Do not delete existing parts without an explicit deletion request. After changing plan files, run \`${checkCommand(folder)}\`; report errors, warnings and tests actually run. If it cannot run, say so. Keep generated threats open; closing one needs explicit review, validation evidence and reviewer in security notes. Never include secret values.`,
    ROOT_NOTE_END,
  ].join("\n");
}

/** A file with the note added, or the same text when it has it already. */
export function withRootNote(text: string, folder: string): string {
  const note = rootNote(folder);
  const start = text.indexOf(ROOT_NOTE_START);
  const end = text.indexOf(ROOT_NOTE_END);
  if (start >= 0 && end > start) return text.slice(0, start) + note + text.slice(end + ROOT_NOTE_END.length);
  return text.trim() ? `${text.trimEnd()}\n\n${note}\n` : `${note}\n`;
}

/** What the coding agent is asked to do. */
export type AgentJob = "map" | "build" | "sync" | "plan";

export const AGENT_JOBS: { id: AgentJob; label: string; says: string }[] = [
  { id: "map", label: "Map existing code", says: "Document the code and record what is verified or still incomplete" },
  { id: "build", label: "Build from the plan", says: "Build a feature, a part or what is next, marking the plan as it goes" },
  { id: "sync", label: "Bring the plan up to date", says: "Mark what was built without the plan, add what the code has" },
  { id: "plan", label: "Plan", says: "Plan new parts or features, with the same choices as an AI chat" },
];

/** Each job's heading in AGENTS.md. */
export const JOB_HEADING: Record<AgentJob, string> = { map: "Map the code", build: "Build from the plan", sync: "Bring the plan up to date", plan: "Plan" };

/** The open threats on these parts, the parts inside them, and the lines to and from them. */
function openThreatsOn(p: Project, ids: string[]): Threat[] {
  const near = new Set(ids);
  const within = (id: string | undefined): boolean => {
    for (let at = id, n = 0; at && n < 8; at = elementById(p, at)?.parent, n++) if (ids.includes(at)) return true;
    return false;
  };
  for (const e of p.elements) if (within(e.parent)) near.add(e.id);
  for (const r of p.relations) if (near.has(r.from) || near.has(r.to)) near.add(r.id);
  return securityOf(p).threats.filter((t) => t.status === "open" && !!t.on && near.has(t.on));
}

const MAX_THREATS = 8;

/** The line naming the open threats on what is built, so the agent builds what stops them. */
function threatLine(list: Threat[]): string | null {
  if (!list.length) return null;
  const shown = list.slice(0, MAX_THREATS).map((t) => `${t.id} ${t.threat.trim().replace(/\.$/, "")} (${t.severity})`);
  const more = list.length > MAX_THREATS ? ` and ${list.length - MAX_THREATS} more` : "";
  return `Open threats on what it builds: ${shown.join("; ")}${more}. Build what stops each (its mitigation in security.md), then explicitly review and validate it before marking handled; record evidence and reviewer in security notes.`;
}

/** The prompt for a job other than planning (that one is the AI section's prompt, pointed at the folder). */
export function agentPrompt(p: Project, job: Exclude<AgentJob, "plan">, folder: string, target: string | null, extra: string): string {
  const L: string[] = [`Read ${folder}/AGENTS.md and do its job "${JOB_HEADING[job]}".`, ""];
  const more = extra.trim();
  if (job === "map") {
    const empty = !p.elements.length;
    L.push(
      empty
        ? `The plan in ${folder}/ is empty. Draw this codebase into it: every app, service, worker, database, queue and outside system it really has, with the lines between them, the parts inside them and the tables, and the main features.`
        : `Draw what this codebase has and the plan in ${folder}/ does not yet: the apps, services, databases, queues and outside systems, the parts inside them, the tables and the main features. Keep what the plan already has and its IDs.`,
      "Write its security as the code has it too: who may call each endpoint, how people sign in, what protects each connection, the sensitive columns, and the keys it reads (by name and where they are kept, never their values).",
      "Record code: paths for what you inspect. Mark done only for verified complete implementation; partial work is building. Record test results and anything unverified under ## Build notes.",
    );
    const el = target ? elementById(p, target) : undefined;
    if (el) L.push("", `Start with ${el.name} (${el.id}, ${folder}/${filePath(p, el)}).`);
  } else if (job === "build") {
    const f = target ? p.features.find((x) => x.id === target) : undefined;
    const sc = scenarioById(p, target);
    const ph = phasesOf(p).find((x) => x.id === target);
    const el = !f && !sc && !ph && target ? elementById(p, target) : undefined;
    if (ph) {
      // A whole phase: its features not done yet, in order, and the parts it needs by its end that are not built.
      const todo = nextUp(p).filter((x) => x.phase === ph.id);
      const need = partPhases(p);
      const k = phasesOf(p).indexOf(ph);
      const parts = p.elements.filter((e) => !e.parent && e.build !== "done" && (phaseOfPart(p, need, e.id) ?? Infinity) <= k);
      L.push(`Build ${phaseLabel(p, ph)} (${ph.id} in ${folder}/planner.json): its features, one at a time, each one working and tested before the next.`);
      if (ph.goal.trim()) L.push(`Its goal: ${ph.goal.trim().replace(/\s+/g, " ")}`);
      if (todo.length) L.push(`Features not done yet: ${todo.map((x) => `${x.id} ${x.name} (${x.status})`).join(", ")}.`);
      if (parts.length) L.push(`Parts it needs that are not built yet: ${parts.map((e) => `${e.name} (${e.id})`).join(", ")}.`);
      const threats = threatLine(openThreatsOn(p, parts.map((e) => e.id)));
      if (threats) L.push(threats);
      L.push(`It is done when every feature in it is done${ph.release ? ", and then it is released to the people who use it" : ""}. Do not start the next phase's features.`);
    } else if (sc) {
      const todo = featuresOf(p, sc).filter((x) => x.status !== "Done");
      L.push(`Build the business scenario ${sc.id} ${sc.name} (${folder}/${scenarioPath(sc)}): its features in order, each one working and tested before the next.`);
      if (sc.goal.trim()) L.push(`Its goal: ${sc.goal.trim().replace(/\s+/g, " ")}`);
      if (todo.length) L.push(`Features not done yet: ${todo.map((x) => `${x.id} ${x.name} (${x.status})`).join(", ")}.`);
      const threats = threatLine(openThreatsOn(p, [...new Set(todo.flatMap((x) => featureParts(p, x).map((e) => e.id)))]));
      if (threats) L.push(threats);
      L.push("It is done when every one of its features is done.");
    } else if (f) {
      const parts = featureParts(p, f);
      const todo = parts.filter((e) => e.build !== "done");
      L.push(`Build the feature ${f.id} ${f.name} (${folder}/${featurePath(f)}).`);
      if (f.story.trim()) L.push(`Its story: ${f.story.trim().replace(/\s+/g, " ")}`);
      if (todo.length) L.push(`Parts it needs that are not built yet: ${todo.map((e) => `${e.name} (${e.id})`).join(", ")}.`);
      const threats = threatLine(openThreatsOn(p, parts.map((e) => e.id)));
      if (threats) L.push(threats);
      L.push("It is done when every acceptance criterion in its file is met, each with a test.");
    } else if (el) {
      L.push(`Build ${el.name} (${el.id}, ${folder}/${filePath(p, el)}) and the parts inside it that are not built yet.`);
      const threats = threatLine(openThreatsOn(p, [el.id]));
      if (threats) L.push(threats);
    } else {
      const next = nextUp(p).slice(0, 3);
      L.push(
        next.length
          ? `Build what is next in the plan: ${next.map((x) => `${x.id} ${x.name} (${x.status}, ${x.priority})`).join(", ")}, one at a time, in that order.`
          : "Build the parts of the plan that are not built yet, the backend before the apps that call it.",
      );
    }
    L.push("", "Work within the requested target and its necessary dependencies. As you go: build: building when you start a part, build: done with code: only when it works and its tests pass. Tick only verified acceptance criteria. Record test results and unknowns in Build notes. Add necessary unplanned implementation with unplanned: true.");
  } else {
    const c = buildCount(p.elements);
    L.push(
      `The code has moved on since the plan in ${folder}/ was last updated (${c.done} of ${plural("part", c.total)} marked done). Compare each part with the code: mark verified complete implementation done with its code path, partial work building, and leave uncertain parts planned. Record inspected code and tests actually run under ## Build notes. Add implementation missing from the plan with unplanned: true; document differences and reasons. Keep new threats open; closing existing threats requires explicit review and validation with evidence and reviewer in security notes.`,
    );
  }
  if (more) L.push("", more);
  L.push("", `Run ${checkCommand(folder)} from the code's top folder until it prints OK, then tell me in a few lines what you did, with IDs.`);
  L.push("", ...AI_REVIEW_RULES.filter((rule) => !rule.startsWith("Planning changes")), "Preserve IDs, existing security review evidence and unrelated work. Do not delete plan parts unless explicitly requested. Checker commands use PowerShell quoting; adapt them for another shell.");
  return L.join("\n");
}
