import { useMemo, useState } from "react";
import { buildContext } from "../../model/context";
import { useStore } from "../../store/useStore";
import { download } from "../ai/zip";
import { Icon } from "../Icon";

/** The same context is useful to developers and optional AI tools. */
export function FeatureContext({ id }: { id: string }) {
  const project = useStore((s) => s.project);
  const [open, setOpen] = useState(false);
  const context = useMemo(() => open ? buildContext(project, id, new Date().toISOString().slice(0, 10)) : "", [open, project, id]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(context); useStore.getState().showToast("Context copied."); }
    catch { useStore.getState().showToast("Could not copy. Download the Markdown file instead."); }
  };
  return <details className="fe-section fe-context" onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary>Context and handoff</summary>
    <p className="fe-help">The story, checks and design for a developer or coding tool.</p>
    {open && <><div className="fe-actions">
      <button type="button" className="btn small ghost" onClick={() => void copy()}><Icon name="copy" size={12} /> Copy context</button>
      <button type="button" className="btn small ghost" onClick={() => download(`${id.toLowerCase()}-context.md`, new TextEncoder().encode(context))}><Icon name="download" size={12} /> Download .md</button>
    </div><pre className="ctx fe-ctx">{context}</pre></>}
  </details>;
}
