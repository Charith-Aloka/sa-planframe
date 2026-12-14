import { projectFiles } from "../../model/files";
import { slugify } from "../../model/paths";
import { canUseFolders } from "../../storage/folder";
import { discardQuarantinedRecovery, flushWindowState, useRecoveryQuarantine, useWindowSave } from "../../storage/windowState";
import { useStore } from "../../store/useStore";
import { download, zipFolder } from "../ai/zip";
import { Icon } from "../Icon";
import { locateProjectFolder, reconnect, reviewExternalChanges, saveNow, useExternalReview, useFolderFiles, useSave } from "../../storage/projects";

/** The same backup is available from Settings and the recovery warning. */
export function downloadRecoveryBackup() {
  const s = useStore.getState();
  const name = slugify(s.project.name) || 'project';
  const drafts = Object.fromEntries(Object.entries(s.markdownDrafts).map(([path, draft]) => [`.recovery/drafts/${path}`, draft.text]));
  download(`${name}-recovery.zip`, zipFolder(name, { ...(s.source ? useFolderFiles.getState().files : {}), ...projectFiles(s.project, new Date().toISOString().slice(0, 10)), ...drafts }));
}

/** Remains visible until the window's recovery copy can be saved again. Backup also works without folder access. */
export function StorageWarning() {
  const error = useWindowSave((s) => s.error);
  const quarantined = useRecoveryQuarantine(s => s.raw);
  if (!error) return null;
  return (
    <div className="storage-warning" role="alert">
      <Icon name="warn" size={16} />
      <span>{error}</span>
      <button type="button" className="btn ghost small" onClick={() => flushWindowState()}>Try again</button>
      {canUseFolders() && <button type="button" className="btn ghost small" onClick={() => useStore.getState().setProjectDialog("save")}>Save to a folder</button>}
      <button type="button" className="btn primary small" onClick={downloadRecoveryBackup}>Download backup</button>
      {quarantined !== null && <>
        <button type="button" className="btn primary small" onClick={() => download('damaged-window-recovery.json', new TextEncoder().encode(quarantined))}>Download preserved recovery</button>
        <button type="button" className="btn ghost small" onClick={() => useStore.setState({ pendingDelete: { title: 'Discard preserved recovery?', intro: 'Download the preserved recovery first if you may need to repair it.', details: ['The original recovery snapshot will be replaced by the current window.'], run: discardQuarantinedRecovery } })}>Discard preserved recovery</button>
      </>}
    </div>
  );
}

/** Show the actual folder problem without relying on a clipped top-bar label or a hover tooltip. */
export function FolderConnectionWarning() {
  const source = useStore((s) => s.source);
  const save = useSave();
  const pending = useExternalReview((s) => s.pending);
  const problems = useExternalReview((s) => s.problems);
  if (!source || (save.state !== "error" && save.state !== "reconnect" && !(save.state === "saved" && save.warning))) return null;
  const text = save.state === "error" ? save.text : save.state === "reconnect" ? save.text ?? `Allow access to ${source.folder} to continue saving.` : save.warning;
  return <div className={`storage-warning folder-warning${save.state === "saved" ? " supporting-warning" : ""}`} role={save.state === "saved" ? "status" : "alert"}>
    <Icon name={save.state === "saved" ? "info" : "warn"} size={16} />
    <span><strong>{source.folder}: </strong>{text}{problems.length > 0 && <small>{problems.slice(0, 3).map((p) => `${p.file}: ${p.text}`).join(" · ")}</small>}</span>
    {pending ? <button type="button" className="btn primary small" disabled={problems.length > 0} onClick={reviewExternalChanges}>Review folder changes</button>
      : <button type="button" className="btn primary small" onClick={() => void (save.state === "saved" ? saveNow() : reconnect(true))}>{save.state === "reconnect" ? "Allow folder access" : "Try again"}</button>}
    {!pending && save.state !== "saved" && canUseFolders() && <button type="button" className="btn ghost small" onClick={() => void locateProjectFolder()}>Locate folder</button>}
    {canUseFolders() && <button type="button" className="btn ghost small" onClick={() => useStore.getState().setProjectDialog("save")}>Save a copy</button>}
  </div>;
}
