import { useMemo, useState } from "react";
import { buildContext } from "../../model/context";
import { useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { MarkdownView } from "./MarkdownView";
import { nameOf } from "../../model/queries";
import { slugify } from "../../model/paths";

function highlight(text: string) {
  let fence = false;
  return text.split("\n").map((line, i) => {
    let cls = "";
    if (line.startsWith("```")) {
      fence = !fence;
      cls = "h-fence";
    } else if (fence) cls = "h-mermaid";
    else if (line.startsWith("#")) cls = "h-head";
    else if (line.startsWith(">")) cls = "h-quote";
    else if (line.startsWith("|")) cls = "h-table";
    return (
      <span key={i} className={cls || undefined}>
        {line}
        {"\n"}
      </span>
    );
  });
}

export function ContextPanel() {
  const project = useStore((s) => s.project);
  const sel = useStore((s) => s.sel);
  const selection = useStore((s) => s.selection);
  const scope = useStore((s) => s.scope);
  const setScope = useStore((s) => s.setScope);
  const view = useStore((s) => s.ctxView);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  const target = selection.length > 1 ? selection : sel;
  const selected = !!target && (!Array.isArray(target) || target.length > 0);
  const label = scope === "system" || !selected ? "Whole system" : Array.isArray(target) ? `${target.length} selected parts` : nameOf(project, target);
  const text = useMemo(() => buildContext(project, scope === "system" ? null : target, today), [project, target, scope, today]);
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `context-${slugify(label)}.md`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyError("");
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopyError("Copy was blocked. Download the Markdown, or select and copy the text below.");
      const range = document.createRange();
      const pre = document.querySelector(".ctx, .ctx-read");
      if (!pre) return;
      range.selectNodeContents(pre);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    }
  };

  return (
    <div className="fileview">
      <div className="ctx-bar">
        <div className="seg" role="group" aria-label="Scope">
          <button type="button" disabled={!selected} aria-pressed={scope === "selection" && selected} className={scope === "selection" && selected ? "on" : ""} onClick={() => setScope("selection")}>Selection</button>
          <button type="button" aria-pressed={scope === "system" || !selected} className={scope === "system" || !selected ? "on" : ""} onClick={() => setScope("system")}>Whole system</button>
        </div>
        <div className="seg" role="radiogroup" aria-label="Show it as">
          <button type="button" role="radio" aria-checked={view === "read"} className={view === "read" ? "on" : ""} title="As a page to read, with the diagrams drawn" onClick={() => useStore.getState().setCtxView("read")}>
            <Icon name="eye" size={12} /> Read
          </button>
          <button type="button" role="radio" aria-checked={view === "source"} className={view === "source" ? "on" : ""} title="The Markdown that Copy gives an AI coding tool" onClick={() => useStore.getState().setCtxView("source")}>
            <Icon name="code" size={12} /> Markdown
          </button>
        </div>
        <span className="tok">≈ {Math.round(text.length / 4).toLocaleString("en-US")} tokens</span>
        <button type="button" className="btn ghost small" onClick={copy}>
          <Icon name="copy" size={13} /> {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" className="btn ghost small" onClick={download}>Download .md</button>
      </div>
      <p className="muted-text">Context for <strong>{label}</strong>. Connected parts may be included.</p>
      {copyError && <p className="muted-text" role="status">{copyError}</p>}
      {view === "read" ? <MarkdownView text={text} className="ctx-read" /> : <pre className="ctx">{highlight(text)}</pre>}
    </div>
  );
}
