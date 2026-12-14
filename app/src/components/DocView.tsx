import { useEffect, useMemo } from "react";
import { architectureDocument } from "../model/document";
import { slugify } from "../model/paths";
import { useStore } from "../store/useStore";
import { Icon } from "./Icon";
import { MarkdownView } from "./right/MarkdownView";

/**
 * A document over the window: the architecture document (to read, save as Markdown, or print and save as PDF), or a
 * Markdown file of the project's folder opened from the Explorer's Files view, to read.
 */
export function DocView() {
  const open = useStore((s) => s.docOpen);
  const file = useStore((s) => s.fileDoc);
  const project = useStore((s) => s.project);
  const text = useMemo(() => (open ? architectureDocument(project, new Date().toISOString().slice(0, 10)) : ""), [open, project]);
  const shown = open || !!file;
  const close = () => (file ? useStore.getState().openFileDoc(null) : useStore.getState().setDocOpen(false));
  useEffect(() => {
    if (!shown) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  });
  if (file) return <FileDoc path={file.path} text={file.text} close={close} />;
  if (!open) return null;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(project.name) || "project"}-architecture.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    useStore.getState().showToast(`Saved ${a.download}.`);
  };
  return (
    <div className="doc-overlay" role="dialog" aria-modal="true" aria-label="Architecture document">
      <div className="doc-bar">
        <span className="doc-title">
          <Icon name="file" size={15} /> Architecture document <span className="doc-sub">{project.name}</span>
        </span>
        <button type="button" className="btn ghost small" onClick={download}>
          <Icon name="download" size={13} /> Markdown
        </button>
        <button type="button" className="btn primary small" onClick={() => window.print()} title="Print it, or choose Save as PDF">
          <Icon name="file" size={13} /> Print or PDF
        </button>
        <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" onClick={close}>
          <Icon name="x" size={15} />
        </button>
      </div>
      <div className="doc-scroll">
        <article className="doc-page">
          <MarkdownView text={text} className="doc-md" maxLines={700} />
        </article>
      </div>
    </div>
  );
}

/** A Markdown file of the folder, to read: its header (between --- lines) as it is written, then its text. */
function FileDoc({ path, text, close }: { path: string; text: string; close: () => void }) {
  const head = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const body = head ? text.slice(head[0].length) : text;
  const json = !path.endsWith(".md");
  const copy = () =>
    navigator.clipboard
      .writeText(text)
      .then(() => useStore.getState().showToast(`Copied ${path}.`))
      .catch(() => useStore.getState().showToast("The browser did not allow copying."));
  return (
    <div className="doc-overlay" role="dialog" aria-modal="true" aria-label={path}>
      <div className="doc-bar">
        <span className="doc-title">
          <Icon name="file" size={15} /> {path.split("/").pop()} <span className="doc-sub">{path}</span>
        </span>
        <button type="button" className="btn ghost small" onClick={copy}>
          <Icon name="copy" size={13} /> Copy
        </button>
        <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" onClick={close}>
          <Icon name="x" size={15} />
        </button>
      </div>
      <div className="doc-scroll">
        <article className="doc-page">
          {head && <pre className="doc-front">{head[1]}</pre>}
          {json ? <pre className="doc-front">{text}</pre> : <MarkdownView text={body} className="doc-md" maxLines={5000} />}
          {!text.trim() && <p className="muted-text">The file is empty.</p>}
        </article>
      </div>
    </div>
  );
}
