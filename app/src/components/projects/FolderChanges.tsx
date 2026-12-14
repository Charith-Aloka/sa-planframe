import { useEffect, useRef, useState } from "react";
import { applyFolderChanges, previewFolderChanges, useExternalReview } from "../../storage/projects";
import { useStore } from "../../store/useStore";
import { Icon } from "../Icon";

export function FolderChanges() {
  const open = useExternalReview((s) => s.open && s.pending);
  return open ? <FolderChangesForm /> : null;
}
function FolderChangesForm() {
  const project = useStore((s) => s.project);
  const editing = useStore((s) => !s.viewOnly);
  const files = useExternalReview((s) => s.files);
  const [disk, setDisk] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const preview = previewFolderChanges(disk);
  const close = () => useExternalReview.setState({ open: false });
  useEffect(() => { setDisk([]); }, [files]);
  useEffect(() => {
    closeRef.current?.focus();
    const esc = (e: KeyboardEvent) => {
      if (useStore.getState().pendingDelete) return;
      if (e.key === "Escape") { e.stopPropagation(); close(); }
      if (e.key === "Tab") {
        const controls = closeRef.current?.closest('.dialog')?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, []);
  const apply = async (keep = false) => {
    setBusy(true); setError("");
    try { if (!(await applyFolderChanges(disk, keep))) setError("The folder changed again or saving needs attention. Review the latest values and retry."); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const show = (value: unknown) => value === undefined ? "Removed" : typeof value === "string" ? value || "(empty)" : JSON.stringify(value, null, 2);
  return <div className="dialog-backdrop"><div className="dialog folder-review" role="dialog" aria-modal="true" aria-labelledby="folder-review-title">
    <header><h2 id="folder-review-title"><Icon name="folder" size={18} /> Review folder changes</h2><button ref={closeRef} type="button" className="icon-btn" aria-label="Close folder review" onClick={close}><Icon name="x" size={14} /></button></header>
    <p><strong>{project.name}</strong> has overlapping changes in this window and its folder. Independent changes merge automatically. Choose a version for each remaining difference.</p>
    <p className="muted-text">Your window version is selected by default. You can close this review and keep editing.</p>
    <div className="folder-conflicts">{preview?.conflicts.map((conflict) => <fieldset key={conflict.path}>
      <legend>{conflict.path}</legend>
      <div className="folder-versions">{[false, true].map((fromDisk) => <label key={String(fromDisk)}>
        <span><input type="radio" name={`folder-${conflict.path}`} checked={disk.includes(conflict.path) === fromDisk} onChange={() => setDisk((old) => fromDisk ? [...old.filter((p) => p !== conflict.path), conflict.path] : old.filter((p) => p !== conflict.path))} /> {fromDisk ? "Folder version" : "This window"}</span>
        <pre>{show(fromDisk ? conflict.disk : conflict.local)}</pre>
      </label>)}</div>
    </fieldset>)}</div>
    {preview?.problems.map((p, i) => <p key={i} className="pd-error">{p.file}: {p.text}</p>)}
    {error && <p className="pd-error" role="alert">{error}</p>}
    <footer>
      <button type="button" className="btn ghost" onClick={close}>Keep editing</button>
      <button type="button" className="btn ghost" disabled={busy || !editing || !preview} onClick={() => useStore.getState().askFirst({ title: "Save this window over the folder version?", intro: "This keeps your whole current plan. All folder changes since the last save will be replaced:", details: preview?.conflicts.length ? preview.conflicts.map((c) => c.path) : ["Changes made in the folder"], confirm: "Use this window", icon: "folder", safe: true, run: () => void apply(true) })}>Use this window</button>
      <button type="button" className="btn primary" disabled={busy || !editing || !preview || !!preview.problems.length} onClick={() => void apply()}>{busy ? "Saving…" : "Save selected versions"}</button>
    </footer>
  </div></div>;
}
