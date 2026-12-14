import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Decoration, EditorView, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { scenariosOf } from "../../model/scenarios";
import { useEditing, useStore } from "../../store/useStore";
import { useTheme } from "../Theme";

// Notes written in Markdown that read like a page while they are edited: headings are larger, bold is bold, the
// marks (#, *, `) are faint, and a [[link]] to another part is a link that opens it with Ctrl+click.

const look = HighlightStyle.define([
  { tag: tags.heading1, class: "cmk-h1" },
  { tag: tags.heading2, class: "cmk-h2" },
  { tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], class: "cmk-h3" },
  { tag: tags.strong, class: "cmk-strong" },
  { tag: tags.emphasis, class: "cmk-em" },
  { tag: tags.monospace, class: "cmk-code" },
  { tag: [tags.processingInstruction, tags.contentSeparator], class: "cmk-mark" },
  { tag: [tags.link, tags.url], class: "cmk-link" },
  { tag: tags.quote, class: "cmk-quote" },
]);

/** The part a [[link]] names, by name or ID. */
function partNamed(text: string) {
  const p = useStore.getState().project;
  const k = text.trim().toLowerCase();
  return (
    p.elements.find((e) => e.id.toLowerCase() === k || e.name.toLowerCase() === k) ??
    p.features.find((f) => f.id.toLowerCase() === k || f.name.toLowerCase() === k) ??
    scenariosOf(p).find((sc) => sc.id.toLowerCase() === k || sc.name.toLowerCase() === k)
  );
}

const linkMarks = new MatchDecorator({
  regexp: /\[\[([^\]\n]+)\]\]/g,
  decoration: (m) => Decoration.mark({ class: partNamed(m[1]) ? "cmk-wiki" : "cmk-wiki missing", attributes: { title: partNamed(m[1]) ? `${m[1]}: Ctrl+click to open it` : `${m[1]}: no part is called that` } }),
});

const wikiLinks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = linkMarks.createDeco(view);
    }
    update(u: ViewUpdate) {
      this.decorations = linkMarks.updateDeco(u, this.decorations);
    }
  },
  {
    decorations: (v) => v.decorations,
    eventHandlers: {
      mousedown(e) {
        const link = (e.target as HTMLElement).closest(".cmk-wiki");
        if (!link || !(e.ctrlKey || e.metaKey)) return false;
        const hit = partNamed((link.textContent ?? "").replace(/^\[\[|\]\]$/g, ""));
        if (!hit) return false;
        e.preventDefault();
        const s = useStore.getState();
        if ("type" in hit) s.showInExplorer(hit.id);
        else s.openFeature(hit.id);
        return true;
      },
    },
  },
);

const extensions = [markdown(), syntaxHighlighting(look), wikiLinks, EditorView.lineWrapping];
const fileExtensions = [markdown(), syntaxHighlighting(look), EditorView.lineWrapping];

type Props = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  /** Shown faint while the notes are empty. */
  placeholder?: string;
  minHeight?: string;
  className?: string;
  wikiNavigation?: boolean;
  disabled?: boolean;
};

export function MarkdownEditor({ value, onChange, label, placeholder, minHeight = "120px", className, wikiNavigation = true, disabled = false }: Props) {
  const theme = useTheme();
  // View only: the notes can be read and copied, not changed.
  const editing = useEditing() && !disabled;
  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      editable={editing}
      readOnly={!editing}
      extensions={wikiNavigation ? extensions : fileExtensions}
      theme={theme}
      placeholder={editing ? placeholder : undefined}
      basicSetup={{ lineNumbers: false, foldGutter: false, highlightActiveLine: false, highlightActiveLineGutter: false }}
      className={className ? `md-editor ${className}` : "md-editor"}
      minHeight={minHeight}
      aria-label={label}
    />
  );
}
