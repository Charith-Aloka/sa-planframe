import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { folderTree, type FolderNode } from "../../model/folderTree";
import { generatedMarkdown, markdownFiles, markdownLink, previewMarkdownDelete } from "../../model/markdownWorkspace";
import { changeMarkdown, refreshMarkdownFiles, saveManually, useFolderFiles, useMarkdownOperation } from "../../storage/projects";
import { useStore } from "../../store/useStore";
import { download } from "../ai/zip";
import { Icon } from "../Icon";
import { useProjectDialog } from "../projects/useProjectDialog";
import { MarkdownView, parseMarkdown } from "../right/MarkdownView";
import { MOD } from "../right/common";

const DocumentEditor = lazy(() => import("./DocumentEditor"));

const useMarkdownUi = create<{ query: string; folder: string; form: "file" | "folder" | null; error: string; message: string }>(() => ({ query: "", folder: "", form: null, error: "", message: "" }));
const feedback = (error = "", message = "") => useMarkdownUi.setState({ error, message });

function useFiles() {
  const project = useStore((s) => s.project);
  const source = useStore((s) => s.source);
  const dirty = useStore((s) => s.dirty);
  const disk = useFolderFiles((s) => s.files);
  const unread = useFolderFiles((s) => s.unread);
  return useMemo(() => markdownFiles(project, source ? disk : {}, dirty, source ? unread : []), [project, source, disk, dirty, unread]);
}

function openFile(path: string) {
  const s = useStore.getState();
  useStore.setState({ markdownPath: path, markdownMode: s.markdownDrafts[path] ? "edit" : "read" });
  if (window.innerWidth < 720) useStore.setState({ sidebarOpen: false });
  useMarkdownUi.setState({ folder: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "", error: "", message: "" });
}

export function MarkdownSidebar() {
  const files = useFiles();
  const directories = useFolderFiles((s) => s.directories);
  const source = useStore((s) => s.source);
  const path = useStore((s) => s.markdownPath);
  const drafts = useStore((s) => s.markdownDrafts);
  const viewOnly = useStore((s) => s.viewOnly);
  const projectName = useStore((s) => s.project.name);
  const ui = useMarkdownUi();
  const busy = useMarkdownOperation((s) => s.busy);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const words = ui.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const paths = [...new Set([...Object.keys(files), ...Object.keys(drafts)])];
  const matches = paths.filter((p) => words.every((w) => `${p}\n${drafts[p]?.text ?? files[p] ?? ""}`.toLowerCase().includes(w)));
  const tree = folderTree(matches, words.length ? [] : source ? directories : []);
  const editable = !!source && !viewOnly && !busy;

  useEffect(() => {
    const parents: string[] = [];
    const bits = (path ?? "").split("/"); bits.pop();
    while (bits.length) { parents.push(bits.join("/")); bits.pop(); }
    const folderBits = ui.folder.split("/"); folderBits.pop();
    while (folderBits.length) { parents.push(folderBits.join("/")); folderBits.pop(); }
    setExpanded((old) => [...new Set([...old, ...parents])]);
  }, [path, ui.folder]);

  const rows: ReactNode[] = [];
  const walk = (node: FolderNode, depth: number) => {
    for (const dir of node.dirs) {
      const open = !!words.length || expanded.includes(dir.path);
      rows.push(<div key={dir.path} className={`mw-folder${ui.folder === dir.path ? " current" : ""}`} style={{ paddingLeft: 8 + Math.min(depth, 10) * 14 }}>
        <button type="button" aria-expanded={open} title={dir.path} onClick={() => {
          setExpanded((old) => open ? old.filter((p) => p !== dir.path) : [...old, dir.path]);
          useMarkdownUi.setState({ folder: dir.path });
        }}><Icon name={open ? "down" : "forward"} size={10} /><Icon name="folder" size={14} /><span>{dir.name}</span><small>{dir.count || ""}</small></button>
      </div>);
      if (open) walk(dir, depth + 1);
    }
    for (const name of node.files) {
      const file = node.path ? `${node.path}/${name}` : name;
      rows.push(<button key={file} type="button" className={`mw-file${file === path ? " on" : ""}`} style={{ paddingLeft: 23 + Math.min(depth, 10) * 14 }} aria-current={file === path ? "page" : undefined} data-markdown-path={file} title={`${file}${drafts[file] ? " · Unsaved draft" : ""}`} onClick={() => openFile(file)}><Icon name="file" size={13} /><span>{name}</span>{drafts[file] && <i aria-label="Unsaved draft" />}{generatedMarkdown(file) && <Icon name="lock" size={11} />}</button>);
    }
  };
  walk(tree, 0);
  const refresh = async () => {
    setRefreshing(true); feedback();
    try { await refreshMarkdownFiles(); feedback("", "Folder checked for changes."); }
    catch (e) { feedback((e as Error).message); }
    finally { setRefreshing(false); }
  };
  const removeFolder = () => {
    const path = ui.folder, id = source?.id;
    useStore.setState({ pendingDelete: { title: "Delete this empty folder?", intro: "Only an empty folder can be removed here:", details: [path], note: "Folders containing files are kept.", run: () => {
      if (useStore.getState().source?.id !== id) return;
      void changeMarkdown({ kind: "delete-folder", path }).then(() => { useMarkdownUi.setState({ folder: "" }); feedback("", `Deleted ${path}.`); }, (e: Error) => feedback(e.message));
    } } });
  };
  return <aside className="pane-left side-panel mw-sidebar" aria-label="Markdown files">
    <div className="side-head"><span><Icon name="knowledge" size={16} /> Markdown</span><button type="button" className="icon-btn" aria-label="Refresh Markdown files" title="Refresh folder" disabled={!source || busy || refreshing} onClick={() => void refresh()}><Icon name="redo" size={15} /></button></div>
    <div className="mw-tools"><div className="mw-create"><button type="button" className="btn ghost" disabled={!editable} onClick={() => useMarkdownUi.setState({ form: "file" })}><Icon name="plus" size={14} />New note</button><button type="button" className="icon-btn" aria-label="New Markdown folder" title="New folder" disabled={!editable} onClick={() => useMarkdownUi.setState({ form: "folder" })}><Icon name="folderPlus" size={17} /></button></div><label className="search"><Icon name="search" size={13} /><input type="search" aria-label="Search Markdown files" placeholder="Find a file or text…" value={ui.query} onChange={(e) => useMarkdownUi.setState({ query: e.target.value })} /></label></div>
    <div className="mw-tree" aria-label="Files and folders"><button type="button" className={`mw-root${ui.folder ? "" : " current"}`} title="Create files in the project root" onClick={() => { useMarkdownUi.setState({ folder: "" }); setExpanded([]); }}><Icon name="folder" size={14} /><b>{projectName}</b><small>{paths.length}</small></button>{rows}{!matches.length && <p className="tree-empty" role="status">{words.length ? "No matching Markdown files." : "No Markdown files yet. Create your first note."}</p>}</div>
    <footer className="mw-side-footer"><span title={source?.folder ?? "This project is kept in this window"}>{source ? <><Icon name="folder" size={12} />{source.folder}</> : "Preview · window project"}</span>{Object.keys(drafts).length > 0 && <b>{Object.keys(drafts).length} unsaved</b>}<button type="button" className="link-btn" onClick={() => setExpanded([])}>Collapse folders</button>{ui.folder && !paths.some((p) => p.startsWith(`${ui.folder}/`)) && <button type="button" className="link-btn" disabled={!editable} onClick={removeFolder}>Delete empty folder</button>}</footer>
  </aside>;
}

export function MarkdownMain() {
  const files = useFiles();
  const source = useStore((s) => s.source);
  const project = useStore((s) => s.project);
  const path = useStore((s) => s.markdownPath);
  const drafts = useStore((s) => s.markdownDrafts);
  const mode = useStore((s) => s.markdownMode);
  const viewOnly = useStore((s) => s.viewOnly);
  const sidebar = useStore((s) => s.sidebarOpen);
  const busy = useMarkdownOperation((s) => s.busy);
  const ui = useMarkdownUi();
  const reader = useRef<HTMLDivElement>(null);
  const draft = path ? drafts[path] : undefined;
  const saved = path ? files[path] : undefined;
  const text = draft?.text ?? saved ?? "";
  const generated = !!path && generatedMarkdown(path);
  const editing = mode === "edit" && !viewOnly && !generated && !!source;
  const changedOutside = !!draft && saved !== undefined && draft.base !== saved;
  const missing = !!path && saved === undefined;
  const canEdit = !!source && !viewOnly && !generated && !busy;
  const name = path?.split("/").at(-1) ?? "Markdown";
  const front = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  const properties = front?.[1].replace(/^planner-note:[ \t]*true[ \t]*\r?\n?/m, "").trim();
  const body = front ? text.slice(front[0].length) : text;
  const headings = useMemo(() => parseMarkdown(body).flatMap((b) => b.kind === "h" && b.level <= 3 ? [{ level: b.level, text: b.text }] : []), [body]);

  useEffect(() => {
    if (!path || (!(path in files) && !drafts[path])) useStore.setState({ markdownPath: "README.md" in files ? "README.md" : Object.keys(files)[0] ?? null });
  }, [files, path, drafts]);
  useEffect(() => {
    useMarkdownUi.setState({ query: "", folder: "", form: null, error: "", message: "" });
    if (source) void refreshMarkdownFiles().catch((e: Error) => feedback(e.message));
  }, [source?.id]);
  useEffect(() => { if (reader.current) reader.current.scrollTop = 0; }, [path, mode]);

  const save = async () => {
    const s = useStore.getState(), file = s.markdownPath, d = file ? s.markdownDrafts[file] : undefined;
    if (!file || !d) { await saveManually(); return; }
    feedback();
    try { await changeMarkdown({ kind: "save", path: file, text: d.text, base: d.base }); feedback("", `Saved ${file}.`); }
    catch (e) { feedback((e as Error).message); }
  };
  const saveRef = useRef(save); saveRef.current = save;
  useEffect(() => { const run = () => void saveRef.current(); window.addEventListener("planner:save-markdown", run); return () => window.removeEventListener("planner:save-markdown", run); }, []);

  const discard = () => {
    if (!path || !draft) return;
    const file = path, previous = draft;
    useStore.setState({ pendingDelete: { title: "Discard this draft?", intro: "Your unsaved text will be replaced by the current file:", details: [file], confirm: "Discard draft", note: "The saved file stays as it is.", run: () => {
      const live = useStore.getState();
      if (live.markdownDrafts[file] !== previous) return feedback("This draft changed. Review it before discarding.");
      const next = { ...live.markdownDrafts }; delete next[file]; useStore.setState({ markdownDrafts: next, markdownMode: "read" }); feedback("", "Draft discarded. Showing the current file.");
    } } });
  };
  const remove = () => {
    if (!path || saved === undefined || !canEdit) return;
    const file = path, base = saved, id = source?.id;
    const preview = previewMarkdownDelete(project, file, saved);
    useStore.setState({ pendingDelete: { title: `Delete ${name}?`, intro: "This removes the file from the connected project folder:", details: [...preview.details, ...(draft ? ["The unsaved draft of this file is removed too."] : [])], note: "File deletion cannot be undone here. Keep a backup if you need to restore it.", run: () => {
      if (useStore.getState().source?.id !== id) return;
      feedback();
      void changeMarkdown({ kind: "delete", path: file, base }).then(() => feedback("", `Deleted ${file}.`), (e: Error) => feedback(e.message));
    } } });
  };
  const edit = (value: string) => {
    if (!path || !canEdit) return;
    const live = useStore.getState(), next = { ...live.markdownDrafts };
    const base = next[path]?.base ?? saved ?? "";
    if (value === base) delete next[path]; else next[path] = { text: value, base };
    useStore.setState({ markdownDrafts: next }); feedback();
  };
  const downloadDraft = () => download(name, new TextEncoder().encode(text));
  const followLink = (target: string) => {
    if (!path) return;
    if (/^https?:\/\//i.test(target)) { window.open(target, "_blank", "noopener,noreferrer"); return; }
    const file = markdownLink(project, files, path, target);
    if (file) openFile(file); else feedback(`No Markdown file matches “${target}”.`);
  };
  return <section className="mw-main" aria-label="Markdown workspace">
    <header className="mw-header"><div className="mw-location">{!sidebar && <button type="button" className="icon-btn" title="Show files" aria-label="Show Markdown files" onClick={() => useStore.setState({ sidebarOpen: true })}><Icon name="files" size={17} /></button>}<Icon name="file" size={18} /><div><h1>{name}</h1><span title={path ?? ""}>{path ?? "Read and write project notes"}</span></div>{draft && <span className="mw-draft-tag">Unsaved</span>}</div><div className="mw-actions"><div className="seg" role="radiogroup" aria-label="Markdown view"><button type="button" role="radio" aria-checked={!editing} className={!editing ? "on" : ""} onClick={() => useStore.setState({ markdownMode: "read" })}><Icon name="eye" size={13} />Read</button><button type="button" role="radio" aria-checked={editing} className={editing ? "on" : ""} disabled={!canEdit} onClick={() => useStore.setState({ markdownMode: "edit" })}><Icon name="edit" size={13} />Edit</button></div>{draft && <><button type="button" className="btn ghost" disabled={busy} onClick={discard}>Discard</button><button type="button" className="btn primary" title={`Save file (${MOD}+S)`} disabled={!canEdit} onClick={() => void save()}><Icon name="check" size={14} />{busy ? "Saving…" : "Save"}</button></>}<button type="button" className="icon-btn" aria-label="Delete Markdown file" title={generated ? "Generated files are managed by the planner" : "Delete file"} disabled={!path || !canEdit || missing} onClick={remove}><Icon name="trash" size={16} /></button></div></header>
    {!source && <div className="mw-notice"><Icon name="folder" size={17} /><span>Save this project to a folder to edit files and create notes and folders.</span><button type="button" className="btn ghost" onClick={() => useStore.getState().setProjectDialog("save")}>Save to a folder</button></div>}
    {generated && <div className="mw-info"><Icon name="lock" size={13} />Generated by the planner. Update project details and records to change this file.</div>}
    {viewOnly && <div className="mw-info"><Icon name="eye" size={13} />View only. Switch to Edit in the project toolbar to change files.</div>}
    {(changedOutside || missing) && <div className="mw-notice mw-conflict"><Icon name="warn" size={16} /><span>{missing ? "This file is no longer in the project folder." : "The saved file changed while you were editing. Your draft is preserved."}</span>{draft && <><button type="button" className="btn ghost" onClick={downloadDraft}>Download draft</button><button type="button" className="btn ghost" disabled={busy} onClick={discard}>Reload file</button></>}</div>}
    {ui.error && <div className="mw-feedback error" role="alert"><Icon name="warn" size={15} /><span>{ui.error}</span><button type="button" className="icon-btn" aria-label="Dismiss file error" onClick={() => feedback()}><Icon name="x" size={13} /></button></div>}
    {ui.message && <div className="mw-feedback" role="status"><Icon name="check" size={14} /><span>{ui.message}</span></div>}
    <div className={`mw-content${editing ? " editing" : ""}`}>
      {!path ? <div className="mw-empty"><Icon name="knowledge" size={36} /><h2>Your project notes</h2><p>Choose a Markdown file on the left, or create a note to start writing.</p><button type="button" className="btn primary" disabled={!canEdit} onClick={() => useMarkdownUi.setState({ form: "file" })}><Icon name="plus" size={14} />New note</button></div>
        : editing ? <Suspense fallback={<p className="mw-editor-loading" role="status">Opening document…</p>}><DocumentEditor key={path} label={`Edit ${path}`} value={text} onChange={edit} disabled={busy} /></Suspense>
        : <><div className="mw-reader" ref={reader}><article className="mw-paper">{properties && <details className="mw-properties"><summary>File properties</summary><pre>{properties}</pre></details>}{body.trim() ? <MarkdownView text={body} diagrams={false} onOpenLink={followLink} /> : <p className="mw-empty-file">This file is empty. Choose Edit to start writing.</p>}</article></div>{headings.length > 2 && <nav className="mw-outline" aria-label="On this page"><b>On this page</b>{headings.map((h, i) => <button type="button" key={i} style={{ paddingLeft: 8 + (h.level - 1) * 10 }} title={h.text} onClick={() => reader.current?.querySelectorAll("h1,h2,h3")[i]?.scrollIntoView({ block: "start", behavior: "smooth" })}>{h.text}</button>)}</nav>}</>}
    </div>
    <footer className="mw-status"><span>{editing ? "Document editor" : "Reading view"}{draft ? " · Draft kept in this window" : ""}</span><span>{text.trim() ? text.trim().split(/\s+/).length : 0} words</span></footer>
    {ui.form && <CreateMarkdownDialog kind={ui.form} />}
  </section>;
}

function CreateMarkdownDialog({ kind }: { kind: "file" | "folder" }) {
  const folder = useMarkdownUi((s) => s.folder);
  const [path, setPath] = useState(`${folder ? `${folder}/` : ""}${kind === "file" ? "untitled.md" : ""}`);
  const [error, setError] = useState("");
  const busy = useMarkdownOperation((s) => s.busy);
  const close = () => useMarkdownUi.setState({ form: null });
  const panel = useProjectDialog(close, busy);
  const submit = async () => {
    setError("");
    try {
      const name = path.split("/").at(-1)?.replace(/\.md$/i, "") ?? "Note";
      await changeMarkdown(kind === "folder" ? { kind: "folder", path } : { kind: "create", path, text: `# ${name}\n\n` });
      close();
      if (kind === "file") { openFile(path.trim()); useStore.setState({ markdownMode: "edit" }); }
      else useMarkdownUi.setState({ folder: path.trim() });
      feedback("", `Created ${path.trim()}.`);
    } catch (e) { setError((e as Error).message); }
  };
  return <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}><div ref={panel} className="dialog mw-create-dialog" role="dialog" aria-modal="true" aria-labelledby="mw-create-title"><header><h2 id="mw-create-title"><Icon name={kind === "file" ? "file" : "folderPlus"} size={18} />{kind === "file" ? "New note" : "New folder"}</h2><button type="button" className="icon-btn" aria-label="Close" disabled={busy} onClick={close}><Icon name="x" size={16} /></button></header><form onSubmit={(e) => { e.preventDefault(); void submit(); }}><label htmlFor="mw-new-path">{kind === "file" ? "File path" : "Folder path"}</label><input id="mw-new-path" data-initial-focus value={path} autoComplete="off" placeholder={kind === "file" ? "notes/meeting.md" : "notes/decisions"} disabled={busy} onFocus={(e) => { if (kind === "file") e.currentTarget.setSelectionRange(folder ? folder.length + 1 : 0, path.length - 3); }} onChange={(e) => setPath(e.target.value)} /><p>Relative to your project folder. Use / to create nested folders.{kind === "file" && " Plain notes work best in notes/ or docs/."}</p>{error && <p className="mw-form-error" role="alert">{error}</p>}<footer><button type="button" className="btn ghost" disabled={busy} onClick={close}>Cancel</button><button type="submit" className="btn primary" disabled={busy || !path.trim()}>{busy ? "Creating…" : "Create"}</button></footer></form></div></div>;
}
