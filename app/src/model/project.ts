import type { Project, ProjectInfo } from "./types";

/** Kinds of system offered when a project is created. The kind is kept as its label, so Claude reads it as written. */
export const PROJECT_KINDS = [
  "Web app",
  "E-commerce",
  "ERP / business system",
  "Business website",
  "Mobile app + API",
  "Internal tool",
  "Other",
] as const;

export type SizeLevel = "small" | "medium" | "large";

/**
 * How big a system is: who builds it and how many use it. A practical design depends on it (one app server and
 * one database for one team; a service and database per team for many), so Claude and the checkers read it.
 * Kept as its text, like the kind.
 */
export const PROJECT_SIZES: { id: SizeLevel; label: string; says: string }[] = [
  { id: "small", label: "Small", says: "one team, up to tens of thousands of users" },
  { id: "medium", label: "Medium", says: "a few teams, up to a million users" },
  { id: "large", label: "Large", says: "many teams, millions of users" },
];
export const sizeText = (s: { label: string; says: string }) => `${s.label}: ${s.says}`;

/** The size a project's text names, or null when it names none. */
export function sizeLevel(size: string | undefined): SizeLevel | null {
  const m = /^\s*(small|medium|large)\b/i.exec(size ?? "");
  return m ? (m[1].toLowerCase() as SizeLevel) : null;
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/**
 * The folder a project gets: its name as written, with what Windows does not allow in a folder name
 * (\ / : * ? " < > |) turned into a hyphen, and no dot or space at the end.
 */
export function projectFolderName(name: string): string {
  const clean = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/-{2,}/g, "-")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 100)
    .trim();
  if (!clean) return "Project";
  return RESERVED.test(clean) ? `${clean} project` : clean;
}

/** A new project with nothing drawn yet: only its details and an empty system diagram. */
export function emptyProject(name: string, info: ProjectInfo): Project {
  return {
    name,
    info,
    elements: [],
    relations: [],
    views: [{ id: "overview", name: "System overview", level: "Level 1 · system", items: [], frames: [] }],
    features: [],
  };
}
