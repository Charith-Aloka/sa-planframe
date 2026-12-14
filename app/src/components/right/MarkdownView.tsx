import { useEffect, useState, type ReactNode } from "react";
import { useTheme } from "../Theme";
import { Icon } from "../Icon";

// Markdown as a page to read: headings, paragraphs, lists and checklists, tables, quotes and code, with Mermaid
// blocks drawn as diagrams. Built as React elements, never as HTML from the text, so nothing in a plan's notes can
// run as code. It covers the Markdown the planner writes (context packs, notes), not every corner of the syntax.

type Item = { text: string; depth: number; check: boolean | null };
type Block =
  | { kind: "h"; level: number; text: string }
  | { kind: "p"; text: string }
  | { kind: "quote"; lines: string[] }
  | { kind: "list"; ordered: boolean; items: Item[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; lang: string; code: string }
  | { kind: "hr" };

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.replace(/\\\|/g, "|").trim());
const isRule = (row: string) => /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{0,}:?\s*\|?\s*$/.test(row) && row.includes("-");
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/;
const startsBlock = (line: string) => /^(#{1,6})\s/.test(line) || FENCE.test(line) || /^>/.test(line) || LIST.test(line) || /^\s*\|/.test(line) || /^\s*(---|\*\*\*)\s*$/.test(line);

export function parseMarkdown(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length) {
        const end = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[i]);
        if (end && end[1][0] === fence[1][0] && end[1].length >= fence[1].length) { i++; break; }
        code.push(lines[i++]);
      }
      out.push({ kind: "code", lang: fence[2].trim().split(/\s+/)[0].toLowerCase(), code: code.join("\n") });
      continue;
    }
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      out.push({ kind: "h", level: h[1].length, text: h[2] });
      i++;
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      out.push({ kind: "hr" });
      i++;
      continue;
    }
    if (line.startsWith(">")) {
      const q: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) q.push(lines[i++].replace(/^>\s?/, ""));
      out.push({ kind: "quote", lines: q });
      continue;
    }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && isRule(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push({ kind: "table", head, rows });
      continue;
    }
    const li = LIST.exec(line);
    if (li) {
      const ordered = /\d/.test(li[2]);
      const items: Item[] = [];
      while (i < lines.length) {
        const m = LIST.exec(lines[i]);
        if (!m) {
          // A line that carries on the item above it.
          if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) items[items.length - 1].text += ` ${lines[i].trim()}`;
          else break;
          i++;
          continue;
        }
        const task = /^\[([ xX])\]\s+(.*)$/.exec(m[3]);
        items.push({ text: task ? task[2] : m[3], depth: Math.min(3, Math.floor(m[1].replace(/\t/g, "  ").length / 2)), check: task ? task[1] !== " " : null });
        i++;
      }
      out.push({ kind: "list", ordered, items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !startsBlock(lines[i]))) para.push(lines[i++].trim());
    out.push({ kind: "p", text: para.join(" ") });
  }
  return out;
}

const decodeEntity = (text: string) => {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
  if (text in named) return named[text];
  const number = text.startsWith("#x") ? parseInt(text.slice(2), 16) : parseInt(text.slice(1), 10);
  return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : "\ufffd";
};
const decodedLabel = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, entity: string) => decodeEntity(entity.toLowerCase())).replace(/\\([\\`*_[\]~])/g, "$1");

/** Inline formatting remains React text, including decoded entities and literal escaped Markdown characters. */
export function inline(text: string, openLink?: (target: string) => void): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /`([^`]+)`|\*\*(.+?)\*\*|\[\[([^\]]+)\]\]|\[([^\]]+)\]\(([^)]+)\)|(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])|(?<![\w_])_(?!\s)([^_]+?)_(?![\w_])|\\([\\`*_[\]~])|&(#x[\da-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[8] !== undefined) out.push(m[8]);
    else if (m[9] !== undefined) out.push(decodeEntity(m[9]));
    else if (m[1] !== undefined) out.push(<code key={k++}>{m[1]}</code>);
    else if (m[2] !== undefined) out.push(<strong key={k++}>{inline(m[2], openLink)}</strong>);
    else if (m[3] !== undefined || m[4] !== undefined) {
      const target = m[3] ?? m[5], label = decodedLabel(m[3]?.split("|").at(-1) ?? m[4]), cls = m[3] !== undefined ? "md-ref" : "md-link";
      out.push(openLink ? <button type="button" key={k++} className={cls} title={target} onClick={() => openLink(target)}>{label}</button> : <span key={k++} className={cls} title={target}>{label}</span>);
    }
    else out.push(<em key={k++}>{inline(m[6] ?? m[7], openLink)}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Markdown drawn as a page. */
export function MarkdownView({ text, className = "", maxLines = MAX_LINES, diagrams = true, onOpenLink }: { text: string; className?: string; maxLines?: number; diagrams?: boolean; onOpenLink?: (target: string) => void }) {
  const blocks = parseMarkdown(text);
  const content = (value: string) => inline(value, onOpenLink);
  return (
    <div className={`md-view ${className}`.trim()}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h": {
            const H = `h${Math.min(6, b.level)}` as "h1";
            return <H key={i}>{content(b.text)}</H>;
          }
          case "p":
            return <p key={i}>{content(b.text)}</p>;
          case "hr":
            return <hr key={i} />;
          case "quote":
            return (
              <blockquote key={i}>
                {b.lines.map((l, k) => (
                  <div key={k}>{content(l)}</div>
                ))}
              </blockquote>
            );
          case "list": {
            const L = b.ordered ? "ol" : "ul";
            return (
              <L key={i} className={b.items.some((x) => x.check !== null) ? "md-tasks" : undefined}>
                {b.items.map((it, k) => (
                  <li key={k} className={`${it.depth ? `md-d${it.depth}` : ""}${it.check === true ? " done" : ""}`.trim() || undefined}>
                    {it.check !== null && <span className={`md-box${it.check ? " on" : ""}`} aria-label={it.check ? "done" : "not done"}>{it.check && <Icon name="check" size={10} />}</span>}
                    {content(it.text)}
                  </li>
                ))}
              </L>
            );
          }
          case "table":
            return (
              <div key={i} className="md-table">
                <table>
                  <thead>
                    <tr>
                      {b.head.map((c, k) => (
                        <th key={k}>{content(c)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, k) => (
                      <tr key={k}>
                        {b.head.map((_, n) => (
                          <td key={n}>{content(r[n] ?? "")}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "code":
            return b.lang === "mermaid" && diagrams ? <Mermaid key={i} code={b.code} maxLines={maxLines} /> : (
              <pre key={i} className="md-code">
                <code>{b.code}</code>
              </pre>
            );
        }
        return null;
      })}
    </div>
  );
}

/** Diagrams bigger than this are not drawn here: they would be too small to read in a side panel, and slow. */
const MAX_LINES = 220;
let drawn = 0;

/** A Mermaid diagram, drawn by Mermaid (loaded the first time one is shown), with a larger view on click. */
function Mermaid({ code, maxLines }: { code: string; maxLines: number }) {
  const theme = useTheme();
  const lines = code.split("\n").length;
  const big = lines > maxLines;
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    if (big) return;
    let live = true;
    const id = `mmd-${++drawn}`;
    setFailed(false);
    import("mermaid")
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: theme === "dark" ? "dark" : "default", fontFamily: "Segoe UI, system-ui, sans-serif", flowchart: { useMaxWidth: true }, sequence: { useMaxWidth: true } });
        const out = await mermaid.render(id, code);
        if (live) setSvg(out.svg);
      })
      .catch(() => {
        // Mermaid leaves its error drawing in the page; take it away.
        document.getElementById(`d${id}`)?.remove();
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [code, theme, big]);
  useEffect(() => {
    if (!large) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setLarge(false);
    };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [large]);
  const kind = /^\s*sequenceDiagram/.test(code) ? "Sequence" : /^\s*(flowchart|graph)/.test(code) ? "Diagram" : "Mermaid";
  if (big || failed) {
    return (
      <details className="md-diagram md-diagram-off">
        <summary>
          <Icon name="sequence" size={12} /> {kind} {big ? `(${lines} lines): too big to draw here. The diagrams in Explorer show it.` : ": it could not be drawn."} Its Mermaid source
        </summary>
        <pre className="md-code">
          <code>{code}</code>
        </pre>
      </details>
    );
  }
  return (
    <figure className="md-diagram">
      {svg ? (
        <div
          className="md-mermaid"
          role="button"
          tabIndex={0}
          title="Open it larger"
          aria-label={`${kind}: open it larger`}
          onClick={() => setLarge(true)}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setLarge(true))}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="md-mermaid loading">Drawing the {kind.toLowerCase()}…</div>
      )}
      {large && svg && (
        <div className="md-large" role="dialog" aria-label={kind} onMouseDown={(e) => e.target === e.currentTarget && setLarge(false)}>
          <div className="md-large-box">
            <header>
              <b>{kind}</b>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setLarge(false)}>
                <Icon name="x" size={14} />
              </button>
            </header>
            <div className="md-large-body" dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
        </div>
      )}
    </figure>
  );
}
