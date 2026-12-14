import { Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Image from "@tiptap/extension-image";

/** Keep the file header verbatim; document formatting only operates on its body. */
export function splitDocument(text: string) {
  const header = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)?.[0] ?? "";
  return { header, body: text.slice(header.length) };
}

/** Unsupported source stays editable verbatim instead of being normalized by the rich editor. */
export function sourceEditingReason(text: string): string | null {
  let fence = ''; let length = 0;
  const body = splitDocument(text).body.split(/\r?\n/).filter(line => {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark) { if (!fence) { fence = mark[0]; length = mark.length; } else if (mark[0] === fence && mark.length >= length && /^\s{0,3}(`+|~+)\s*$/.test(line)) fence = ''; return false; }
    return !fence;
  }).join('\n').replace(/(`+)[\s\S]*?\1/g, '');
  if (/<!--[\s\S]*?-->|<\/?[a-z][^>]*>/i.test(body)) return 'This document contains HTML or comments. Source editing preserves them unchanged.';
  if (/\[\^[^\]]+\]/.test(body)) return 'This document contains footnotes. Source editing preserves their definitions and links.';
  if (/^\s*(?:\$\$|:::)\s*/m.test(body)) return 'This document contains extended Markdown. Source editing preserves its formatting.';
  return null;
}

export function joinDocument(original: string, body: string): string {
  const { header, body: before } = splitDocument(original);
  const ending = /\r?\n$/.test(before) ? "\n" : "";
  const next = body + (body && !body.endsWith("\n") ? ending : "");
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  return header + (header && next && !header.endsWith("\n") ? eol : "") + (eol === "\r\n" ? next.replace(/\r?\n/g, "\r\n") : next);
}

// A wiki link remains a wiki link when editing other text, rather than becoming escaped bracket text.
const WikiLink = Node.create({
  name: "wikiLink",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ target: { default: "" }, label: { default: "" } }),
  parseHTML: () => [{ tag: "span[data-wiki-link]", getAttrs: (el) => ({ target: el.getAttribute("data-wiki-link"), label: el.textContent }) }],
  renderHTML: ({ node, HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { "data-wiki-link": node.attrs.target, class: "mw-wiki-link", title: node.attrs.target }), node.attrs.label || node.attrs.target],
  renderText: ({ node }) => node.attrs.label || node.attrs.target,
  markdownTokenName: "wikiLink",
  markdownTokenizer: {
    name: "wikiLink", level: "inline", start: (src) => src.indexOf("[["),
    tokenize: (src) => {
      const hit = /^\[\[([^\]\n]+)\]\]/.exec(src);
      if (hit) return { type: "wikiLink", raw: hit[0], target: hit[1] };
    },
  },
  parseMarkdown: (token) => {
    const target = String(token.target ?? "");
    return { type: "wikiLink", attrs: { target, label: target.split("|").at(-1) } };
  },
  renderMarkdown: (node) => `[[${node.attrs?.target ?? ""}]]`,
});

/** A fresh set per editor/manager: extensions carry their own editor context. */
export const documentExtensions = () => [
  StarterKit.configure({ underline: false, link: { openOnClick: false, autolink: false }, trailingNode: false }),
  TableKit.configure({ table: { resizable: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Image.configure({ inline: true, allowBase64: false }),
  WikiLink,
  Markdown,
];
