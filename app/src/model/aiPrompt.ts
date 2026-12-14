// The prompt the AI section writes for any AI (a chat, or a coding agent): what the user asks, what to plan and how deep, what to focus on,
// what the plan is missing, and how to work and give the plan back. The guide (SKILL.md, "Reading the prompt") reads the same
// headings, so the two stay in step.

import { buildCount } from "./build";
import { plural, TYPES } from "./catalog";
import { appsCalling } from "./clients";
import { isDataStore } from "./data";
import { planGaps, type Gap, type GapArea } from "./gaps";
import { layersOf } from "./layers";
import { elementById, filePath, featurePath, scenarioPath, slugify } from "./paths";
import { phasesOf } from "./phases";
import { featuresOf, scenarioById, scenariosOf } from "./scenarios";
import { sizeLevel, type SizeLevel } from "./project";
import { threatModelOf } from "./threatModel";
import { reviewOf } from "./threatRules";
import { GUIDE_DIR, shellPath } from "./agent";
import { focusedProject, focusIds } from "./aiScope";
import { AI_ANSWER_RULES, AI_REVIEW_RULES } from "./aiInstructions";
import type { Project } from "./types";

export type AiScope = "system" | "inside" | "screens" | "flows" | "tables" | "features" | "security";
export type AiDepth = "main" | "all";
/** What the user asks the AI for in the AI section. */
export type AiAsk = {
  mode: "change" | "new";
  text: string;
  /** The kinds of parts the AI plans. */
  scope: AiScope[];
  /** The main parts in depth, or everything. */
  depth: AiDepth;
  /** One part to work on (a service, app, database or feature), or the whole plan. */
  focus: string | null;
  /** Put the list of what the plan is missing into the prompt. */
  gaps: boolean;
  /** How big the new system is, for a new plan; a change uses the project's own size. */
  size: string;
};

export const SCOPES: { id: AiScope; label: string; says: string }[] = [
  { id: "system", label: "The system", says: "actors, apps, the way in, the backend, the data stores, and the queues and outside systems it needs, with typed lines between them" },
  { id: "inside", label: "Inside services", says: "each service in layers: endpoints (API), use cases (Application), entities, events and rules (Domain), adapters (Infrastructure), with lines from the gateway to each endpoint, endpoint to use case, use case to adapter, adapter to the database or queue; a service several apps call gives each app its own endpoints (its own path and auth roles) on shared use cases" },
  { id: "screens", label: "Screens and components", says: "each app's screens with their routes, the UI components each screen uses (a shared component is one file with a uses line from every screen), the logic they call and the data access adapters that call the API" },
  { id: "flows", label: "Use case flows", says: "a flow for every use case, step by step along its lines, with what happens when a step fails and the answer back" },
  { id: "tables", label: "Database tables", says: "the tables in each database: typed columns, a primary key, and foreign keys with how many on each side (many to one by default, unique for one to one, nullable when optional, a join table for many to many)" },
  {
    id: "features", label: "Features and business scenarios",
    says: "the main features, each with a story, acceptance criteria, the parts it goes through and numbered steps inside every service it passes, and the business scenarios they make up, each with its goal, outcomes and its features in order; when the project has phases, each feature in the phase it ships in",
  },
  {
    id: "security", label: "Security",
    says: "who may call each endpoint (its auth naming the roles by their actor names), how each actor signs in (MFA for admins), what protects each line between trust zones (auth on the line), sensitive columns marked personal, secret or payment in their rules, each part's protections written where the app's threat model reads them (input checks, least privilege and audit logs under ## Rules, encryption fields), and security.md with the keys and where they are kept, the threats (STRIDE) to each part that matters and each line across a trust zone with what stops them, and a checklist",
  },
];
export const ALL_SCOPES = SCOPES.map((s) => s.id);

/** Which kinds of planning each kind of gap belongs to; a gap goes in the prompt when one of them is asked for. */
const GAP_SCOPES: Record<GapArea, AiScope[] | null> = {
  project: null, practical: ["system"], security: ["security"], inside: ["inside", "screens", "tables"], api: ["inside"], flows: ["flows"],
  screens: ["screens"], tables: ["tables"], features: ["features"], lines: ["system"],
};

export const DEPTHS: Record<AiDepth, { label: string; says: string }> = {
  main: { label: "The main parts", says: "the two or three most important services, apps and databases in depth, the rest as symbols with their lines" },
  all: { label: "Everything", says: "every service, app and database in depth" },
};

/** The security review the AI section's quick start and the Security section's checks ask the AI for. */
export const securityAsk = (): Partial<AiAsk> => ({
  mode: "change",
  text: "Review the plan's security as a security architect. Make every endpoint's auth name the roles that may call it (by their actor names), make every actor say how they sign in (with MFA for admins), write what protects each line between trust zones, mark sensitive columns, and write each part's design protections where the app reads them (input checks, least privilege and audit logs under ## Rules, encryption at rest in its encryption field). In security.md, list the keys and where they are kept, and specific STRIDE threats with severity and mitigation. Keep generated threats open. Fix findings within the design scope; propose any risk acceptance with its key and reason for the user's review, without marking it accepted yourself.",
  focus: null, gaps: true, scope: ["security"],
});

/** The threat model the Threats page and the AI section's quick start ask the AI for. */
export const threatAsk = (): Partial<AiAsk> => ({
  mode: "change",
  text: "Write the threat model, as the guide's \"Threat model\" section says. For each part and line across a trust zone, write system-specific STRIDE threats with severity and mitigation. Keep generated threats open. Write documented design controls where the app reads them (TLS and caller checks on lines, input checks, least privilege and audit logs under ## Rules, encryption fields). Preserve existing reviewed statuses and evidence; do not infer implementation or acceptance from plan text. Specific threats beat generic ones: name the endpoint, field or role.",
  focus: null, gaps: true, scope: ["security"],
});

export const defaultAsk = (): AiAsk => ({ mode: "change", text: "", scope: [...ALL_SCOPES], depth: "main", focus: null, gaps: false, size: "" });

/** What a practical design looks like at each size; the skill's "Keep it practical" section says the same. */
const PRACTICAL: Record<SizeLevel, string> = {
  small:
    "one backend (one app server split into modules, or two services at most), one database with a schema per area rather than a database per service, one backend language, and a queue, cache or extra store only where a use case needs one",
  medium:
    "a service only where a team, its load or its risk needs one of its own, services sharing database servers with a schema each, at most two backend languages, one message broker, and a cache or extra store only where a use case needs one",
  large:
    "services along team and domain lines, each owning its data (a database per service is fine), but one message broker, few engines and languages, and caches, search and warehouses only where the load needs them",
};

/** Parts a prompt can focus on: services and apps (their layers), databases (their tables) and features. */
export function focusOptions(p: Project): { group: string; items: { id: string; label: string }[] }[] {
  const tops = p.elements.filter((e) => !e.parent);
  const pick = (test: (t: string) => boolean) => tops.filter((e) => test(e.type)).map((e) => ({ id: e.id, label: `${e.name} · ${TYPES[e.type].label}` }));
  return [
    { group: "Services", items: pick((t) => !!layersOf(t as never) && layersOf(t as never)?.[0]?.id === "api") },
    { group: "Apps", items: pick((t) => layersOf(t as never)?.[0]?.id === "ui") },
    { group: "Databases", items: pick((t) => isDataStore(t as never)) },
    { group: "Business scenarios", items: scenariosOf(p).map((s) => ({ id: s.id, label: `${s.id} ${s.name}` })) },
    { group: "Features", items: p.features.map((f) => ({ id: f.id, label: `${f.id} ${f.name}` })) },
  ].filter((g) => g.items.length);
}

/** What focusing on a part means: which of its insides the AI works on. */
function focusLine(p: Project, id: string): string | null {
  const sc = scenarioById(p, id);
  if (sc) {
    const list = featuresOf(p, sc).map((x) => `${x.id} ${x.name}`).join(", ");
    return `Focus on the business scenario ${sc.id} ${sc.name} (${scenarioPath(sc)}): its goal, its outcomes and its features in order${list ? ` (now ${list})` : ""}, adding the features it is missing with their steps, and the parts and lines they need.`;
  }
  const f = p.features.find((x) => x.id === id);
  if (f) return `Focus on the feature ${f.id} ${f.name} (${featurePath(f)}): its story, acceptance criteria, the parts it goes through and its steps, adding the parts and lines it needs.`;
  const el = elementById(p, id);
  if (!el) return null;
  const inside = isDataStore(el.type)
    ? "its tables, their columns, keys and links"
    : layersOf(el.type)?.[0]?.id === "ui"
      ? "its screens, the components they use, its logic and its data access"
      : "its endpoints, use cases, domain and adapters, and the use cases' flows";
  // Called by several apps: each its own endpoints, on use cases they share.
  const apps = layersOf(el.type)?.[0]?.id === "api" ? appsCalling(p, el.id) : [];
  const split = apps.length > 1 ? ` ${apps.map((a) => a.name).join(" and ")} call it: give each its own endpoints, under its own path and with auth naming its roles, on use cases they share.` : "";
  return `Focus on ${el.name} (${el.id}, ${filePath(p, el)}): ${inside}.${split} Change other parts only where this needs it.`;
}

const MAX_GAPS = 40;
const MAX_NAMED = 12;

/** Names in a sentence, the first few and how many more. */
const some = (names: string[]) => (names.length > MAX_NAMED ? `${names.slice(0, MAX_NAMED).join(", ")} and ${names.length - MAX_NAMED} more` : names.join(", "));

/** The size line, and what keeping it practical means at that size. */
function sizeLines(size: string): { size: string; practical: string } {
  const level = sizeLevel(size) ?? (size ? null : "small");
  return {
    size: size ? `Size: ${size.replace(/\.$/, "")}.` : "Size: not given, so plan it as a small system (one team) and say so.",
    practical: level
      ? `Keep it practical for this size, as the guide's "Keep it practical" section says: ${PRACTICAL[level]}. Give anything beyond that a why field saying what needs it.`
      : `Keep it practical for this size, as the guide's "Keep it practical" section says, and give anything beyond what it needs a why field saying what needs it.`,
  };
}

/** The phases the product ships in, in a line. */
function phasesLine(p: Project): string | null {
  const list = phasesOf(p);
  if (!list.length) return null;
  const one = list.map((ph) => {
    const about = [ph.release ? "a release" : "", ph.target?.trim() ? `target ${ph.target.trim()}` : ""].filter(Boolean).join(", ");
    return `${ph.id} ${ph.name}${about ? ` (${about})` : ""}${ph.goal.trim() ? `: ${ph.goal.trim().replace(/\s+/g, " ").replace(/\.$/, "")}` : ""}`;
  });
  return `It ships in phases, first to last: ${one.join("; ")}. Put each new feature in the phase it ships in.`;
}

/** A gap as the prompt lists it: a security finding with the key that accepts it. */
const gapLine = (g: Gap) => `- ${g.text}${g.key ? ` (key: ${g.key})` : ""}`;

/** What the threat model still needs, from its review: parts and lines with no threats yet, flows not said to be encrypted. */
function threatLines(p: Project): string[] {
  const m = threatModelOf(p);
  const review = reviewOf(p, m);
  const targets = (id: string) => review.find((r) => r.id === id && !r.ok)?.targets ?? [];
  const out: string[] = [];
  const bare = targets("covered");
  if (bare.length) out.push(`- Targets needing coverage review (including hidden targets): ${some(bare.map((id) => `${m.nameOf(id)} (${m.flow(id)?.rels[0]?.id ?? id})`))}.`);
  const assessment = review.find((r) => r.id === "assessed");
  if (assessment && !assessment.ok) out.push(`- Coverage: ${assessment.detail}. Hidden targets need review or explicit exclusions with reasons.`);
  const plain = targets("encrypted");
  if (plain.length) out.push(`- These lines cross a trust zone and do not say they are encrypted: ${some(plain.map((id) => `${m.nameOf(id)} (${m.flow(id)?.rels[0]?.id ?? id})`))}.`);
  const noFix = targets("fix");
  if (noFix.length) out.push(`- Threats that do not say what stops them, on: ${some(noFix.map((id) => m.nameOf(id)))}.`);
  const why = targets("accepted");
  if (why.length) out.push(`- Accepted threats without a reason, on: ${some(why.map((id) => m.nameOf(id)))}.`);
  return out;
}

/** What else the prompt can say about the project's folder: the team's notes in it, and files the planner could not read. */
export type PromptFolder = {
  /** A coding agent's view: the plan's folder, as the agent sees it from the code's top folder. */
  folder?: string;
  /** The team's own notes (a PRD, meeting notes), by path in the project. */
  notes?: string[];
  /** Files of the plan the planner could not read, by path. */
  unread?: string[];
  partial?: boolean;
};

/**
 * The prompt for any AI. With `folder`, it is for a coding agent working in the project's folder (in the code's
 * folder), which reads AGENTS.md there and edits the files in place, instead of a chat with the project's zip.
 */
export function buildPrompt(ask: AiAsk, p: Project, at: PromptFolder = {}): string {
  const { folder } = at;
  const change = ask.mode === "change";
  const want = ask.text.trim() || (change ? "[Describe the change you want]" : "[Describe the software you want to build]");
  const size = sizeLines(((change ? p.info?.size : ask.size) ?? "").trim());
  const L: string[] = [];
  // A chat with any AI gets the guide in the zip; a coding agent finds it through AGENTS.md in the plan's folder.
  const guide = folder ? `${folder}/${GUIDE_DIR}` : GUIDE_DIR;
  const readGuide = `Its ${GUIDE_DIR}/ folder is the guide to this app's files: read ${GUIDE_DIR}/SKILL.md first, then ${GUIDE_DIR}/reference/format.md (the file format) and ${GUIDE_DIR}/reference/types.md (every kind of part), and follow them. (If you have the nex6one-planner skill, it is the same guide.)`;
  const top = chatFolder(p);
  if (change) {
    const tops = p.elements.filter((e) => !e.parent).length;
    const info = p.info;
    const scn = scenariosOf(p).length;
    L.push(
      folder
        ? `Read ${folder}/AGENTS.md and do its job "Plan".`
        : "You are a senior software architect. Help me change the plan of a software system made with SA Planframe, a desktop app that draws architecture diagrams from a folder of Markdown files.",
      "",
      `${folder ? `The folder ${folder}/ holds` : `The attached ${chatZipName(p)} holds`} my project "${p.name}"${info?.kind ? ` (${info.kind})` : ""}: ${plural("symbol", tops)}, ${plural("part", p.elements.length - tops)} inside them, ${plural("feature", p.features.length)}${scn ? ` in ${plural("business scenario", scn)}` : ""}.${folder ? "" : ` ${readGuide}`}`,
    );
    if (info?.description.trim()) L.push(`What it is: ${info.description.trim()}`);
    if (info?.stack.trim()) L.push(`Main technologies: ${info.stack.trim()}`);
    L.push(size.size);
    const phases = phasesLine(p);
    if (phases) L.push(phases);
    const notes = at.notes ?? [];
    if (notes.length) {
      const where = folder ? `in ${folder}/` : "in the zip";
      L.push(`My notes ${where} say more about what the system must do: ${some(notes)}. Read them before you plan, and leave them as they are.`);
    }
    const unread = at.unread ?? [];
    if (unread.length) L.push(`The app could not read ${unread.length === 1 ? "this file" : "these files"}: ${some(unread)}. Fix ${unread.length === 1 ? "it" : "them"} so it can, keeping the IDs (the checker says what is wrong).`);
    L.push("", "What I want:", want);
    const focus = ask.focus ? focusLine(p, ask.focus) : null;
    if (focus) L.push("", focus);
  } else {
    L.push(
      folder
        ? `Read ${folder}/AGENTS.md and do its job "Plan". The user wants a new design. Preserve the existing project in ${folder}/; write the new project in a separate sibling folder with its own name. Report the new path; do not replace existing files.`
        : `You are a senior software architect. Plan a new software system from scratch as files for SA Planframe, a desktop app that draws architecture diagrams from a folder of Markdown files. The attached ${GUIDE_ZIP} holds the guide. ${readGuide} Write the project in a new folder named after it (lowercase, with hyphens).`,
      "", "What I want to build:", want, "", size.size,
    );
  }

  const scope = SCOPES.filter((s) => ask.scope.includes(s.id));
  if (scope.length) {
    L.push("", `Plan these, as ${guide}/reference/format.md describes. How much: ${DEPTHS[ask.depth].says}.`, ...scope.map((s) => `- ${s.label}: ${s.says}.`));
  }
  L.push("", size.practical);

  if (change && ask.gaps) {
    // Only the gaps in what is being planned: a security review gets the security findings, not the missing flows.
    const focused = ask.focus ? focusIds(p, ask.focus) : null;
    const gaps = planGaps(p).filter((g) => (!focused || focused.has(g.id)) && (GAP_SCOPES[g.area]?.some((s) => ask.scope.includes(s)) ?? true));
    const extra = gaps.filter((g) => g.area === "practical");
    const missing = gaps.filter((g) => g.area !== "practical");
    if (extra.length) L.push("", "What looks like more than this project needs (from the app's own check):", ...extra.map(gapLine));
    if (missing.length) {
      L.push("", "What the plan is missing now (from the app's own check):", ...missing.slice(0, MAX_GAPS).map(gapLine));
      if (missing.length > MAX_GAPS) L.push(`- and ${missing.length - MAX_GAPS} more; the guide's checker lists them all.`);
    }
    // The threat model's own review, when security is planned.
    const threats = ask.scope.includes("security") ? threatLines(ask.focus ? focusedProject(p, ask.focus) : p) : [];
    if (threats.length) L.push("", "What the threat model still needs (Security › Threats in the app):", ...threats);
  }

  // Parts already built are code that exists: the plan around them can grow, but they change only where asked.
  const built = buildCount(p.elements);
  if (change && built.done) {
    L.push("", `${built.done} of ${plural("part", built.total)} are already built (build: done). Keep their build and code keys, and change them only where the request needs it; a change to one is a change to the code.`);
  }

  L.push(
    "",
    "How to work:",
    `- First read the guide${change ? " and the files you will change, with the files they link to" : ""}; then plan the change; then write the files.`,
    "- Where I have not said, choose what a good team would, and list your choices at the end.",
    change
      ? "- Keep every existing ID, and keep the files you do not change exactly as they are. Do not write .canvas files, threat-model.json or coordinates: the app places everything."
      : "- Write the project's description, kind of system, size and main technologies in planner.json, and tell me what you chose. Do not write .canvas files or coordinates: the app places everything.",
  );
  const check = folder ? `python ${shellPath(`${folder}/${GUIDE_DIR}/scripts/check_plan.py`)} ${change ? shellPath(folder) : "'<new sibling project folder>'"}` : change ? `python ${shellPath(`${top}/${GUIDE_DIR}/scripts/check_plan.py`)} ${shellPath(top)}` : `python ${shellPath(`new-plan/${GUIDE_DIR}/scripts/check_plan.py`)} '<your project folder>'`;
  if (folder) {
    L.push(
      "",
      "When you are done:",
      `- Run ${check} from the code's top folder, and fix what it reports until it prints OK.`,
      "- Then tell me in a few lines what you added, changed and suggest deleting (with IDs), the choices you made, and anything you left out and why.",
    );
  } else {
    // Any AI: one that can run code checks its work and hands back a zip; one that cannot writes the files out.
    L.push(
      "",
      "When you are done:",
      `- If you can run Python, unzip the zip and run ${check}, and fix what it reports until it prints OK.`,
      `- Give me the answer as one zip file I can download, ${change ? "with the same top folder" : "in its own top folder"}.`,
      ...AI_ANSWER_RULES.map((rule) => `- ${rule}`),
      "- Then tell me in a few lines what you added, changed and suggest deleting, with IDs, the choices you made, and anything you left out and why.",
    );
  }
  if (at.partial) L.push("", "The attachment is a partial handoff. Work only on the selected target and its included context. Return a partial answer for merge. Do not infer missing parts or deletions from this attachment.");
  if (!change) L.push("", "Replace the checker command's project-folder placeholder with the actual new project path before running it. The guide may be outside that new project; use the checker's actual location.");
  L.push("", ...AI_REVIEW_RULES, "Checker commands above use PowerShell quoting; adapt quoting if you use another shell.");
  return L.join("\n");
}

/** The top folder of the project's zip for a chat. */
export const chatFolder = (p: Project) => slugify(p.name) || "project";
/** The project as a zip for a chat: its files, and the guide that teaches any AI the format. */
export const chatZipName = (p: Project) => `${chatFolder(p)}.zip`;
/** The guide alone, for planning a new system in a chat. */
export const GUIDE_ZIP = "sa-planframe-guide.zip";
