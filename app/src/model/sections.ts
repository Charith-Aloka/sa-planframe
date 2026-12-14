// A symbol's notes in sections: the text before the first "## " heading (what it is), then one section per heading
// (## Rules, ## Errors, ## Steps). The right panel shows each section on its own and offers the sections a symbol
// of that type usually has; the file keeps them as plain Markdown, exactly as written.

import { CATEGORIES, TYPES } from "./catalog";
import type { ElementType } from "./types";

export type NoteSection = {
  /** The heading as people read it: "Rules". */
  heading: string;
  /** The heading line as written: "## Rules". */
  head: string;
  /** Everything under the heading up to the next one, as written. */
  text: string;
  /** No line at all under the heading: the next heading follows at once. */
  bare?: boolean;
};
/** `intro` is null when the notes start with a heading. */
export type Notes = { intro: string | null; sections: NoteSection[] };

const HEADING = /^##\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

/** Shift document headings without changing code, including examples with nested or tilde fences. */
export function shiftHeadings(body: string, depth: number): string {
  let fence: { char: string; length: number } | null = null;
  return body.split("\n").map((line) => {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence.char && mark.length >= fence.length && line.trim() === mark) fence = null;
      return line;
    }
    if (mark) { fence = { char: mark[0], length: mark.length }; return line; }
    return line.replace(/^(#{1,6})([ \t]+)/, (_match, heading: string, gap: string) => `${"#".repeat(Math.max(1, Math.min(6, heading.length + depth)))}${gap}`);
  }).join("\n");
}

/** The notes in their sections. Headings inside code blocks are not sections. joinNotes gives back the same text. */
export function splitNotes(body: string): Notes {
  const lines = body.split("\n");
  const heads: number[] = [];
  let fence: { char: string; length: number } | null = null;
  lines.forEach((line, i) => {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence.char && mark.length >= fence.length && line.trim() === mark) fence = null;
    } else if (mark) fence = { char: mark[0], length: mark.length };
    else if (HEADING.test(line)) heads.push(i);
  });
  const first = heads.length ? heads[0] : lines.length;
  return {
    intro: first > 0 ? lines.slice(0, first).join("\n") : null,
    sections: heads.map((at, n) => ({
      heading: (HEADING.exec(lines[at]) as RegExpExecArray)[1],
      head: lines[at],
      ...under(lines.slice(at + 1, n + 1 < heads.length ? heads[n + 1] : lines.length)),
    })),
  };
}

const under = (lines: string[]) => ({ text: lines.join("\n"), ...(lines.length ? {} : { bare: true }) });
/** A section with this text under its heading. */
const withText = (s: NoteSection, text: string): NoteSection => ({ heading: s.heading, head: s.head, text });

export function joinNotes(n: Notes): string {
  const lines = n.intro === null ? [] : [n.intro];
  for (const s of n.sections) lines.push(s.bare ? s.head : `${s.head}\n${s.text}`);
  return lines.join("\n");
}

// The text shown in a section's box leaves out the empty line that keeps it apart from the next heading, and gives
// it back when the text is changed, so what is typed (even a new line at the end) comes back exactly.
/** The text of a section (or of what comes before the first one) as its box shows it. */
export const shownText = (raw: string | null, apart: boolean) => (raw === null ? "" : apart && raw.endsWith("\n") ? raw.slice(0, -1) : raw);
const kept = (typed: string, apart: boolean) => (apart ? `${typed}\n` : typed);

/** The notes with what comes before the first heading changed. */
export function setIntro(body: string, typed: string): string {
  const n = splitNotes(body);
  const apart = n.sections.length > 0;
  return joinNotes({ ...n, intro: typed === "" && apart ? null : kept(typed, apart) });
}

/** The notes with one section's text changed. */
export function setSectionText(body: string, index: number, typed: string): string {
  const n = splitNotes(body);
  return joinNotes({ ...n, sections: n.sections.map((s, i) => (i === index ? withText(s, kept(typed, i < n.sections.length - 1)) : s)) });
}

/** The notes with one section's heading changed. */
export function renameSection(body: string, index: number, heading: string): string {
  const n = splitNotes(body);
  const name = heading.replace(/\s+/g, " ").trim();
  if (!name) return body;
  return joinNotes({ ...n, sections: n.sections.map((s, i) => (i === index ? { ...s, heading: name, head: `## ${name}` } : s)) });
}

/** The notes without one section and its text. */
export function removeSection(body: string, index: number): string {
  const n = splitNotes(body);
  const sections = n.sections.filter((_, i) => i !== index);
  // The one now last needs no empty line after it; what came before the first heading neither, when none is left.
  const last = sections[sections.length - 1];
  if (last && index === n.sections.length - 1) {
    const text = last.bare ? "" : last.text.replace(/\n+$/, "");
    sections[sections.length - 1] = text ? withText(last, text) : { ...withText(last, ""), bare: true };
  }
  const intro = !sections.length && n.intro !== null ? n.intro.replace(/\n+$/, "") : n.intro;
  return joinNotes({ intro: intro === "" ? null : intro, sections });
}

/** The notes with a section moved one place up (-1) or down (+1). */
export function moveSection(body: string, index: number, by: -1 | 1): string {
  const n = splitNotes(body);
  const to = index + by;
  if (to < 0 || to >= n.sections.length) return body;
  // Each keeps an empty line after it, except the last.
  const tidy = n.sections.map((s) => withText(s, s.bare ? "" : s.text.replace(/\n+$/, "")));
  [tidy[index], tidy[to]] = [tidy[to], tidy[index]];
  return joinNotes({ ...n, sections: tidy.map((s, i) => (i < tidy.length - 1 ? withText(s, `${s.text}\n`) : s.text ? s : { ...s, bare: true })) });
}

/** The notes with a new section at the end, with its usual start (a list, numbered steps, a table). */
export function addSection(body: string, heading: string, type?: ElementType): string {
  const n = splitNotes(body);
  const name = heading.replace(/\s+/g, " ").trim();
  // An empty line between the last section and the new one.
  const sections = n.sections.map((s, i) => (i === n.sections.length - 1 && (s.bare || !s.text.endsWith("\n")) ? withText(s, s.bare ? "" : `${s.text}\n`) : s));
  const intro = n.intro !== null && n.intro.trim() && !sections.length ? `${n.intro.replace(/\s+$/, "")}\n` : n.intro !== null && !n.intro.trim() ? null : n.intro;
  sections.push({ heading: name, head: `## ${name}`, text: starterOf(name, type) });
  return joinNotes({ intro, sections });
}

// ---------------------------------------------------------------- the sections a type usually has

export type SectionInfo = { name: string; hint?: string };

/** What the app and the AI read from some sections, said where the section is shown. */
const READ: Record<string, string> = {
  rules: "Rules it must follow, one a line. The app gives them to the AI with this part, and shows an endpoint's on the API page.",
  errors: "One a line: the status code and when, such as 404: no such ticket. The API page and the AI read them.",
  entities: "One table a line: `name`: its columns. They count as this database's tables until they are drawn inside it.",
  tables: "One table a line: `name`: its columns. They count as this database's tables until they are drawn inside it.",
  collections: "One a line: `name`: its fields. They count as this database's collections until they are drawn inside it.",
  steps: "In order, one a line.",
  changes: "One row for each way the status can change: from, to, when and who.",
  values: "One row for each value and what it means.",
};

/** How a new section of this name starts. */
function starterOf(name: string, type?: ElementType): string {
  const k = name.toLowerCase();
  if (k === "steps" || k === "stages") return "1. ";
  if (k === "errors") return type === "endpoint" ? "- 400: " : "- ";
  if (k === "changes") return "| from | to | when | who |\n|---|---|---|---|\n|  |  |  |  |";
  if (k === "values") return "| value | means |\n|---|---|\n|  |  |";
  if (k === "fields" || k === "columns") return "| field | type | rules |\n|---|---|---|\n| id | uuid | primary key |";
  return "- ";
}

const COMMON = ["Rules", "Notes", "Examples", "Open questions"];

/** More sections by category, then by type. */
const BY_CATEGORY: Record<string, string[]> = {
  people: ["Goals", "Permissions", "Pain points"],
  apps: ["Screens", "Navigation", "State", "Offline", "Accessibility", "Performance"],
  backend: ["Errors", "Data it owns", "Events", "Scaling", "Retries"],
  data: ["Entities", "Indexes", "Access", "Migrations", "Backups and retention"],
  messaging: ["Payload", "Ordering", "Retries", "Dead letters"],
  infra: ["Sizing", "Access", "Costs", "Backups"],
  security: ["Access", "Rotation", "Audit"],
  integration: ["Data exchanged", "Limits", "If it is down", "Contract"],
  ai: ["Guardrails", "Data used", "Evaluation", "Costs"],
  devices: ["Messages", "Power", "Updates"],
  ops: ["Access", "Alerts", "Rollback"],
  business: ["Exceptions", "Roles", "SLA"],
  flowcharts: ["Steps", "Inputs and outputs", "Exceptions"],
  code: ["Responsibilities", "Public API", "Dependencies"],
  notes: ["Links"],
};
const BY_TYPE: Partial<Record<ElementType, string[]>> = {
  team: ["Responsibilities", "Members", "Contacts"],
  organization: ["Contract", "Contacts", "Data shared"],
  cli: ["Commands", "Options", "Exit codes"],
  screen: ["Layout", "States", "Validation", "Empty state"],
  uicomponent: ["States", "Props", "Events", "Accessibility"],
  statestore: ["What it holds", "Actions"],
  gateway: ["Routes", "Security headers", "CORS", "Errors"],
  service: ["API", "Modules"],
  server: ["Modules", "API"],
  api: ["Operations", "Versioning", "Authentication", "Errors"],
  endpoint: ["Errors", "Validation", "Paging"],
  usecase: ["Steps", "Validation", "Errors", "Events"],
  adapter: ["Queries", "Mapping", "Retries"],
  middleware: ["Order", "Errors"],
  cache: ["Keys", "Invalidation"],
  searchindex: ["Indexes", "Sync"],
  storage: ["Folders", "Lifecycle"],
  warehouse: ["Tables", "Sources", "Refresh"],
  entity: ["Indexes", "Retention"],
  enum: ["Values"],
  statemachine: ["Changes"],
  workflow: ["Steps", "If a step fails"],
  job: ["Steps", "On failure"],
  worker: ["Jobs", "Retries"],
  function: ["Steps", "Limits"],
  notification: ["Message", "When it is not sent"],
  realtime: ["Channels", "Reconnecting"],
  agent: ["Steps", "Tools", "Guardrails"],
  prompt: ["Instructions", "Examples", "Output"],
  aitool: ["Input", "Output", "Errors"],
  mcp: ["Tools", "Resources"],
  knowledge: ["Sources", "Refresh"],
  evaluation: ["Cases", "Results"],
  cicd: ["Stages", "Approvals"],
  test: ["Cases", "Data"],
  runbook: ["Steps", "Check it worked"],
  process: ["Steps", "Exceptions"],
  rule: ["Examples", "Exceptions"],
  adr: ["Context", "Decision", "Consequences", "Options considered"],
  question: ["Options", "Answer"],
  risk: ["If it happens", "Warning signs"],
};

/** The headings of a type's starting notes, such as Steps and Rules for a use case. */
const templateHeadings = (type: ElementType) => [...TYPES[type].template.body.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());

/**
 * The sections a symbol of this type usually has, most usual first: the ones its notes start with, then the type's,
 * its category's and the common ones. A table's fields are edited as columns, so they are not offered there.
 */
export function sectionsFor(type: ElementType): SectionInfo[] {
  const category = CATEGORIES.find((c) => c.types.includes(type))?.id ?? "";
  const names = [...templateHeadings(type), ...(BY_TYPE[type] ?? []), ...(BY_CATEGORY[category] ?? []), ...COMMON];
  const seen = new Set<string>(type === "entity" ? ["fields", "columns"] : []);
  return names
    .filter((n) => !seen.has(n.toLowerCase()) && !!seen.add(n.toLowerCase()))
    .map((name) => ({ name, hint: READ[name.toLowerCase()] }));
}

/** What the app reads from a section of this name, when it reads it. */
export const sectionHint = (name: string) => READ[name.trim().toLowerCase()];
