// An AI's answer pasted as text, for the AIs that write the files in the chat instead of giving back a zip: each file
// under a line with its path (such as "File: features/feat-005-rate-the-help.md"), in a code block, and the files to
// delete as "Delete: <path>" lines.

import { TOP_FOLDERS } from "./catalog";
import type { PlanFiles } from "./files";
import { safePath } from "./aiExchange";

/** A plan file's path: folders and a name ending in .md, .canvas or .json. */
const PATH = /(?:\.\/)?[\w.-]+(?:[\\/][\w. -]+)*\.(?:md|canvas|json)\b/;

/** Where the plan's files sit; a path starting anywhere else starts with the project's own folder. */
const KNOWN = new Set([...TOP_FOLDERS, "views", "scenarios", "planner.json", "security.md", "threat-model.json", "ai-request.json", "README.md"]);

export type Answer = { files: PlanFiles; deletes: string[]; problems: string[] };

/** A path as the plan has it: forward slashes, and without the project's folder in front when the AI put it there. */
function clean(path: string): string {
  const parts = path.trim().replace(/\\/g, "/").replace(/^\.\//, "").split("/");
  safePath(parts.join("/"));
  return (parts.length > 1 && !KNOWN.has(parts[0]) && KNOWN.has(parts[1]) ? parts.slice(1) : parts).join("/");
}

/**
 * The path a line names, when the line is mostly that path: "File: x.md", "### `x.md`", "**x.md** (new)". A sentence
 * that mentions a path in passing names none.
 */
function pathLine(line: string): string | null {
  const bare = line
    .replace(/^\s*(?:#{1,6}|[-*+]|\d+[.)])\s*/, "")
    .replace(/[*`]/g, "")
    .replace(/^\s*(?:new|changed|updated|edited)?\s*(?:file|path|filename)\s*(?:\d+\s*(?:of\s*\d+)?)?\s*[:-]?\s*/i, "")
    .trim();
  const m = PATH.exec(bare);
  if (!m) return null;
  const rest = (bare.slice(0, m.index) + bare.slice(m.index + m[0].length)).replace(/[():—–-]/g, " ").trim();
  return rest.split(/\s+/).filter(Boolean).length <= 3 ? clean(m[0]) : null;
}

/** The files an answer holds, by path, and the paths it says to delete. */
export function answerFiles(text: string): Answer {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const files: PlanFiles = {};
  const deletes: string[] = [];
  const problems: string[] = [];
  // The path named on the last line before a code block (blank lines between are fine).
  let named: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      const mark = fence[1];
      // A code block ends at a line of the same mark, at least as long: so ~~~~ around a file can hold ``` inside it.
      const close = new RegExp(`^\\s*${mark[0] === "`" ? "`" : "~"}{${mark.length},}\\s*$`);
      const body: string[] = [];
      let j = i + 1;
      for (; j < lines.length && !close.test(lines[j]); j++) body.push(lines[j]);
      const inInfo = PATH.exec(fence[2]);
      const path = inInfo ? clean(inInfo[0]) : named;
      if (path) {
        if (j === lines.length) problems.push(`${path}: the closing code fence is missing. Paste the complete file.`);
        else if (Object.keys(files).some((p) => p.toLowerCase() === path.toLowerCase())) problems.push(`${path}: this file is listed twice. Keep one complete version.`);
        else files[path] = `${body.join("\n").replace(/\s+$/, "")}\n`;
      }
      named = null;
      i = j;
      continue;
    }
    const del = /^\s*(?:[-*+]\s*)?[*_`]*(?:delete|remove)d?[*_`]*\s*:?\s*(.*)$/i.exec(line);
    if (del) {
      const p = PATH.exec(del[1].replace(/[*`]/g, ""));
      if (p) {
        deletes.push(clean(p[0]));
        named = null;
        continue;
      }
    }
    if (!line.trim()) continue;
    named = pathLine(line);
  }
  return { files, deletes: [...new Set(deletes)].filter((p) => !(p in files)), problems };
}
