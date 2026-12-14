import { useEffect, useRef, useState } from "react";
import { canUseFolders } from "../../storage/folder";
import { forget, leaveThen, locateProjectFolder, openListed, openProjectFolder, reconnect, reviewExternalChanges, saveManually, useExternalReview, useSave } from "../../storage/projects";
import { useWindowSave } from "../../storage/windowState";
import { listProjects, type ProjectEntry } from "../../storage/registry";
import { useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { useDropdown } from "../useDropdown";

const run = (work: () => Promise<void>) => () =>
  void work().catch((e: Error) => useStore.getState().showToast(e.message));

/** The project's name in the top bar, opening creation, folder access, samples and recent projects. */
export function ProjectMenu() {
  const name = useStore((s) => s.project.name);
  const source = useStore((s) => s.source);
  const setProjectDialog = useStore((s) => s.setProjectDialog);
  const { open, setOpen, root, trigger, toggle, onTriggerKeyDown } = useDropdown();
  const [list, setList] = useState<ProjectEntry[] | null>(null);
  const [query, setQuery] = useState("");
  const [listError, setListError] = useState("");
  const [retry, setRetry] = useState(0);
  const [removing, setRemoving] = useState<string | null>(null);
  const version = useRef(0);

  useEffect(() => {
    if (!open) return;
    const generation = ++version.current;
    setList(null); setListError("");
    listProjects().then((list) => generation === version.current && setList(list), () => {
      if (generation === version.current) setListError("Recent projects could not be loaded. You can still open a project folder.");
    });
    return () => { version.current++; };
  }, [open, retry]);
  useEffect(() => { if (open) setQuery(""); }, [open]);

  const remove = async (id: string) => {
    if (removing) return;
    const generation = version.current;
    setRemoving(id); setListError("");
    try {
      await forget(id);
      const next = await listProjects();
      if (generation !== version.current) return;
      setList(next);
      requestAnimationFrame(() => (root.current?.querySelector<HTMLButtonElement>('.pm-proj:not(:disabled)') ?? root.current?.querySelector<HTMLInputElement>('.pm-search input') ?? trigger.current)?.focus());
    } catch {
      if (generation === version.current) setListError("The recent list could not be updated. Your project files have not been deleted.");
    } finally { setRemoving(null); }
  };

  // Each item closes the menu first, so a question it asks shows on its own.
  const item = (action: () => void) => () => {
    setOpen(false);
    trigger.current?.focus();
    action();
  };
  const folders = canUseFolders();
  const q = query.trim().toLowerCase();
  const shown = list?.filter((entry) => `${entry.name} ${entry.folder} ${entry.info?.kind ?? ""}`.toLowerCase().includes(q));

  return (
    <div className="pm" ref={root}>
      <button ref={trigger} type="button" className={`pm-btn${open ? " on" : ""}`} aria-label={`Projects: ${name}`} aria-haspopup="menu" aria-expanded={open} aria-controls="project-menu" title={`${name}\nProjects: new, open, recent`} onClick={toggle} onKeyDown={onTriggerKeyDown}>
        <b>{name}</b>
        <Icon name="caret" size={12} />
      </button>
      {open && (
        <div className="pm-menu" id="project-menu" role="menu" aria-label="Projects">
          <div className="pm-label">Projects</div>
          <button type="button" role="menuitem" className="pm-new" onClick={item(() => setProjectDialog("new"))}>
            <Icon name="folderPlus" size={15} /> New project…
          </button>
          <button type="button" role="menuitem" disabled={!folders} onClick={item(() => leaveThen(run(openProjectFolder)))}>
            <Icon name="folder" size={15} /> Open project folder…
          </button>
          <button type="button" role="menuitem" onClick={item(() => setProjectDialog("samples"))}><Icon name="grid" size={15} /> Sample projects…</button>
          <div className="pm-sep" />
          <div className="pm-label pm-recent-heading">Recent projects {list && <span>{list.length}</span>}</div>
          {!!list?.length && <label className="pm-search"><Icon name="search" size={14} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a recent project" aria-label="Find a recent project" /></label>}
          {listError && <div className="pm-notice" role="alert"><p>{listError}</p><button type="button" className="link-btn" role="menuitem" onClick={() => setRetry((n) => n + 1)}>Try again</button></div>}
          <div className="pm-recents">
          {list === null ? !listError && <p className="pm-empty" role="status">Loading projects…</p> : shown?.length ? (
            shown.map((e) => {
              const here = source?.id === e.id;
              return (
                <div key={e.id} className={`pm-row${here ? " on" : ""}`}>
                  <button type="button" role="menuitem" className="pm-proj" disabled={here || !!removing} title={e.folder} onClick={item(() => leaveThen(run(() => openListed(e.id))))}>
                    <span className="pm-name">{e.name}</span>
                    <span className="pm-meta">
                      {e.info?.kind && <span>{e.info.kind}</span>}
                      {e.folder !== e.name && <span>
                        <Icon name="folder" size={11} /> {e.folder}
                      </span>}
                    </span>
                  </button>
                  {here ? (
                    <span className="pm-open">Current</span>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn pm-forget"
                      disabled={!!removing}
                      role="menuitem"
                      title="Remove from Recent projects. The folder and files are kept."
                      aria-label={`Remove ${e.name} from Recent projects`}
                      onClick={() => void remove(e.id)}
                    >
                      <Icon name="x" size={12} />
                    </button>
                  )}
                </div>
              );
            })
          ) : (
            <p className="pm-empty">{q ? "No projects match your search." : "No recent projects. Create one or open a saved folder."}</p>
          )}
          </div>
          {!folders && <p className="pm-empty">Folder access is unavailable here. New projects and samples can still open in this window.</p>}
          <p className="pm-foot">Removing a recent project keeps its folder and files.</p>
        </div>
      )}
    </div>
  );
}

/** A concise status, with the folder, explanation and recovery actions one click away. */
export function SaveStatus() {
  const menu = useDropdown();
  const source = useStore((s) => s.source);
  const dirty = useStore((s) => s.dirty);
  const drafts = useStore((s) => Object.keys(s.markdownDrafts).length);
  const save = useSave();
  const windowError = useWindowSave((s) => s.error);
  const pending = useExternalReview((s) => s.pending);
  const problems = useExternalReview((s) => s.problems);
  const setProjectDialog = useStore((s) => s.setProjectDialog);
  const failed = source ? save.state === "error" || save.state === "reconnect" : !!windowError;
  const busy = !!source && (save.state === "saving" || save.state === "connecting");
  const warning = !!source && save.state === "saved" && !!save.warning;
  const review = !!source && save.state === "error" && save.kind === "review";
  const label = !source ? windowError ? "Not saved" : "Window only"
    : save.state === "error" ? review ? "Needs review" : dirty ? "Not saved" : "Folder unavailable"
    : save.state === "reconnect" ? "Access needed"
    : save.state === "connecting" ? "Connecting…"
    : save.state === "saving" ? "Saving…"
    : dirty || drafts ? "Unsaved changes"
    : save.state === "saved" ? warning ? "Saved with warning" : "Saved" : "Opening…";
  const tone = failed ? "error" : warning || (source && (dirty || drafts)) ? "warning" : busy ? "busy" : source && save.state === "saved" ? "saved" : "local";
  const at = save.state === "saved" ? new Date(save.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const description = !source ? windowError ?? "Kept in this window's browser storage. Save to a folder for a durable project you can reopen and back up."
    : save.state === "error" ? save.text
    : save.state === "reconnect" ? save.text ?? "Allow folder access to resume saving. Your pending edits are preserved."
    : warning && save.state === "saved" ? save.warning
    : busy ? "Your project is open. Folder saving is in progress."
    : drafts ? `${drafts} Markdown draft${drafts === 1 ? "" : "s"} kept in this window. Open Markdown to save or discard them.`
    : dirty ? "Your latest edits are waiting to be written to the project folder."
    : save.state === "saved" ? `All plan changes saved${at ? ` at ${at}` : ""}.` : "Opening the project folder.";
  const act = (work: () => void) => () => { menu.setOpen(false); menu.trigger.current?.focus(); work(); };
  return (
    <div className="save-pick" ref={menu.root}>
      <button ref={menu.trigger} type="button" className={`save-badge is-${tone}`} aria-label={`Save status: ${label}`} aria-haspopup="dialog" aria-expanded={menu.open} aria-controls="save-status-details" title={`${source?.folder ?? "Window only"}\n${description}`} onClick={menu.toggle}>
        <Icon name={failed || warning || (source && (dirty || drafts)) ? "warn" : busy ? "redo" : tone === "saved" ? "check" : "monitor"} size={14} />
        <span>{label}</span><Icon name="caret" size={10} />
      </button>
      <span className="visually-hidden" role="status">{label}</span>
      {menu.open && <div className="save-details" id="save-status-details" role="dialog" aria-labelledby="save-status-title" tabIndex={-1}>
        <div className="save-details-heading"><Icon name={source ? "folder" : "monitor"} size={17} /><strong id="save-status-title">{source ? "Project folder" : "Window storage"}</strong></div>
        {source && <p className="save-folder">{source.folder}</p>}
        <p>{description}</p>
        <div className="save-detail-actions">
          {!!drafts && <button type="button" className="btn primary" onClick={act(() => { if (useStore.getState().activity !== "markdown") useStore.getState().setActivity("markdown"); })}>Open Markdown drafts</button>}
          {source && pending ? <button type="button" className="btn primary" disabled={problems.length > 0} onClick={act(reviewExternalChanges)}>Review folder changes</button>
            : <button type="button" className={`btn ${source || failed ? "primary" : "ghost"}`} disabled={busy} onClick={act(() => void (source && failed ? reconnect(true) : saveManually()))}>{source && save.state === "reconnect" ? "Allow folder access" : failed || warning ? "Try again" : source ? "Save now" : "Save in this window"}</button>}
          {source && failed && !pending && canUseFolders() && <button type="button" className="btn ghost" onClick={act(() => void locateProjectFolder())}>Locate folder</button>}
          {canUseFolders() && <button type="button" className={`btn ${source || failed ? "ghost" : "primary"}`} onClick={act(() => setProjectDialog("save"))}>{source ? "Save a copy" : "Save to a folder"}</button>}
        </div>
      </div>}
    </div>
  );
}
