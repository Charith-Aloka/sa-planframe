import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { documentExtensions, joinDocument, sourceEditingReason, splitDocument } from "./documentFormat";
import { MarkdownEditor } from "../right/MarkdownEditor";
import { Icon } from "../Icon";

type Props = { value: string; onChange: (value: string) => void; label: string; disabled: boolean };

/** A normal document surface; Markdown remains the file format and an optional advanced view. */
export default function DocumentEditor(props: Props) {
  const [source, setSource] = useState(false);
  const reason = sourceEditingReason(props.value);
  return <div className="mw-document-editor">
    {source || reason ? <>
      <div className="mw-format-bar"><span className="mw-source-label">{reason ?? 'Markdown source'}</span>{!reason && <button type="button" className="btn ghost" onClick={() => setSource(false)}><Icon name="edit" size={13} />Back to document</button>}</div>
      <MarkdownEditor className="mw-editor" label={props.label} value={props.value} onChange={props.onChange} minHeight="100%" disabled={props.disabled} wikiNavigation={false} />
    </> : <RichDocument {...props} openSource={() => setSource(true)} />}
  </div>;
}

function RichDocument({ value, onChange, label, disabled, openSource }: Props & { openSource: () => void }) {
  const latest = useRef({ value, onChange, disabled }); latest.current = { value, onChange, disabled };
  const lastEmitted = useRef(value);
  const lastBody = useRef(splitDocument(value).body);
  const baseline = useRef({ json: "", body: lastBody.current });
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("");
  const [linkError, setLinkError] = useState("");
  const extensions = useMemo(documentExtensions, []);
  const editor = useEditor({
    extensions,
    content: splitDocument(value).body,
    contentType: "markdown",
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editable: !disabled,
    editorProps: { attributes: { class: "mw-rich-body", role: "textbox", "aria-multiline": "true", "aria-label": label, spellcheck: "true" } },
    onCreate: ({ editor: current }) => { baseline.current = { json: JSON.stringify(current.getJSON()), body: splitDocument(latest.current.value).body }; },
    onUpdate: ({ editor: current }) => {
      if (latest.current.disabled) return;
      const body = JSON.stringify(current.getJSON()) === baseline.current.json ? baseline.current.body : current.getMarkdown();
      const next = joinDocument(latest.current.value, body);
      lastEmitted.current = next;
      lastBody.current = splitDocument(next).body;
      latest.current.onChange(next);
    },
  });
  const state = useEditorState({ editor, selector: ({ editor: e }) => e ? ({
    heading: [1, 2, 3, 4, 5, 6].find((level) => e.isActive("heading", { level })) ?? 0,
    bold: e.isActive("bold"), italic: e.isActive("italic"), bullet: e.isActive("bulletList"), ordered: e.isActive("orderedList"),
    tasks: e.isActive("taskList"), quote: e.isActive("blockquote"), link: e.isActive("link"), table: e.isActive("table"),
    undo: e.can().undo(), redo: e.can().redo(),
  }) : null });
  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);
  useEffect(() => {
    if (!editor || value === lastEmitted.current) return;
    const body = splitDocument(value).body;
    if (body !== lastBody.current) {
      editor.commands.setContent(body, { contentType: "markdown", emitUpdate: false });
      baseline.current = { json: JSON.stringify(editor.getJSON()), body };
    }
    lastEmitted.current = value; lastBody.current = body;
  }, [editor, value]);

  const properties = splitDocument(value).header.replace(/^\uFEFF?---[^\n]*\r?\n/, "").replace(/\r?\n---[ \t]*(?:\r?\n|$)$/, "").replace(/^planner-note:[ \t]*true[ \t]*\r?\n?/m, "").trim();
  const showLink = () => { setHref(editor?.getAttributes("link").href ?? ""); setLinkError(""); setLinkOpen(true); };
  const applyLink = () => {
    const url = href.trim();
    if (url && (/^(?:javascript|data|vbscript|file):/i.test(url) || /[\u0000-\u0020]/.test(url))) { setLinkError("Enter a web address or a relative file path."); return; }
    if (url) editor?.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    else editor?.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  };
  const tool = (name: string, content: ReactNode, run: () => void, active?: boolean, unavailable = false) => <button type="button" className={`mw-format-tool${active ? " on" : ""}`} title={name} aria-label={name} aria-pressed={active} disabled={disabled || !editor || unavailable} onMouseDown={(e) => e.preventDefault()} onClick={run}>{content}</button>;
  return <>
    <div className="mw-format-bar" role="toolbar" aria-label="Document formatting">
      <select aria-label="Text style" value={state?.heading ?? 0} disabled={disabled || !editor} onChange={(e) => { const level = Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6; if (level) editor?.chain().focus().setHeading({ level }).run(); else editor?.chain().focus().setParagraph().run(); }}>
        <option value={0}>Normal text</option>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>Heading {n}</option>)}
      </select>
      <span className="mw-format-sep" />
      {tool("Bold", <b>B</b>, () => { editor?.chain().focus().toggleBold().run(); }, state?.bold)}
      {tool("Italic", <i>I</i>, () => { editor?.chain().focus().toggleItalic().run(); }, state?.italic)}
      {tool("Bulleted list", <span>•≡</span>, () => { editor?.chain().focus().toggleBulletList().run(); }, state?.bullet)}
      {tool("Numbered list", <span>1≡</span>, () => { editor?.chain().focus().toggleOrderedList().run(); }, state?.ordered)}
      {tool("Checklist", <Icon name="check" size={15} />, () => { editor?.chain().focus().toggleTaskList().run(); }, state?.tasks)}
      {tool("Quote", <b>“</b>, () => { editor?.chain().focus().toggleBlockquote().run(); }, state?.quote)}
      {tool("Link", <Icon name="link" size={15} />, showLink, state?.link)}
      {tool("Insert table", <Icon name="spreadsheet" size={15} />, () => { editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); })}
      <span className="mw-format-sep" />
      {tool("Undo typing", <Icon name="undo" size={14} />, () => { editor?.chain().focus().undo().run(); }, undefined, !state?.undo)}
      {tool("Redo typing", <Icon name="redo" size={14} />, () => { editor?.chain().focus().redo().run(); }, undefined, !state?.redo)}
      <button type="button" className="mw-source-toggle" title="Edit Markdown source and file properties" onClick={openSource}><Icon name="code" size={14} /><span>Source</span></button>
    </div>
    {state?.table && <div className="mw-table-tools" aria-label="Table controls"><button type="button" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().addRowAfter().run()}>Add row</button><button type="button" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().addColumnAfter().run()}>Add column</button><button type="button" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().deleteRow().run()}>Delete row</button><button type="button" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => editor?.chain().focus().deleteColumn().run()}>Delete column</button></div>}
    {linkOpen && <form className="mw-link-form" onSubmit={(e) => { e.preventDefault(); applyLink(); }}><label htmlFor="mw-link-url">Link to</label><input id="mw-link-url" autoFocus value={href} disabled={disabled} placeholder="https://… or docs/note.md" onChange={(e) => setHref(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setLinkOpen(false); editor?.commands.focus(); } }} /><button type="submit" className="btn primary" disabled={disabled}>Apply</button><button type="button" className="btn ghost" onClick={() => { setLinkOpen(false); editor?.commands.focus(); }}>Cancel</button>{linkError && <span role="alert">{linkError}</span>}</form>}
    <div className="mw-document-scroll">
      {properties && <details className="mw-properties mw-document-properties"><summary>File properties</summary><pre>{properties}</pre></details>}
      <EditorContent editor={editor} className="mw-rich-editor" />
    </div>
  </>;
}
