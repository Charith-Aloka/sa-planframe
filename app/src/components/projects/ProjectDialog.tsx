import { useRef, useState } from "react";
import { plannerFolderName } from "../../model/agent";
import { PROJECT_KINDS, PROJECT_SIZES, projectFolderName, sizeText } from "../../model/project";
import { canUseFolders, pickFolder } from "../../storage/folder";
import { createProject, createWindowProject, leaveThen } from "../../storage/projects";
import { useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { SampleProjectsDialog } from "./SampleProjectsDialog";
import { SizeSelect } from "./SizeSelect";
import { useProjectDialog } from "./useProjectDialog";

export function ProjectDialog() {
  const mode = useStore((s) => s.projectDialog);
  if (mode === "samples") return <SampleProjectsDialog />;
  return mode ? <ProjectForm key={mode} mode={mode} /> : null;
}

type Place = "folder" | "code" | "window";

function ProjectForm({ mode }: { mode: "new" | "code" | "save" }) {
  const saving = mode === "save";
  const current = useRef(useStore.getState().project).current;
  const copying = useRef(!!useStore.getState().source).current;
  const folders = canUseFolders();
  const [name, setName] = useState(saving ? current.name : "");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState("");
  const [stack, setStack] = useState("");
  const [size, setSize] = useState(sizeText(PROJECT_SIZES[0]));
  const [place, setPlace] = useState<Place>(!folders && !saving ? "window" : mode === "code" ? "code" : "folder");
  const [parent, setParent] = useState<FileSystemDirectoryHandle | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const running = useRef(false);
  const choosing = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const close = () => useStore.getState().setProjectDialog(null);
  const panel = useProjectDialog(close, busy || picking);
  const folder = place === "code" ? plannerFolderName(name || parent?.name || "") : projectFolderName(name);
  const ready = !!name.trim() && !busy && !picking && (place === "window" && !saving || !!parent && folders);
  const title = saving ? copying ? "Save a copy" : "Save to a folder" : "New project";

  const choose = async () => {
    if (choosing.current || running.current) return;
    choosing.current = true; setPicking(true); setError("");
    try {
      const dir = await pickFolder();
      if (dir) {
        setParent(dir);
        if (place === "code" && !name.trim()) setName(dir.name);
      }
    } catch (error) { setError(error instanceof Error ? error.message : "The folder could not be opened. Try another folder."); }
    finally { choosing.current = false; setPicking(false); }
  };

  const create = () => {
    if (!ready || running.current || useStore.getState().pendingDelete) return;
    const work = async () => {
      if (running.current) return;
      running.current = true; setBusy(true); setError("");
      try {
        const live = useStore.getState().project;
        const info = saving
          ? { description: "", kind: "", stack: "", created: new Date().toISOString().slice(0, 10), ...live.info }
          : { description: description.trim(), kind, stack: stack.trim(), ...(size ? { size } : {}), created: new Date().toISOString().slice(0, 10) };
        // A copy's code association belongs to its new location, not the old folder's relative path.
        if ("code" in info) delete info.code;
        if (place === "window" && !saving) await createWindowProject(name, info);
        else if (parent) await createProject({ name: name.trim(), info, parent, inCode: place === "code", ...(saving ? { current: live } : {}) });
      } catch (error) {
        setError(error instanceof Error ? error.message : "The project could not be saved. Your current project is still open.");
        requestAnimationFrame(() => errorRef.current?.focus());
      } finally { running.current = false; setBusy(false); }
    };
    if (saving) void work();
    else leaveThen(() => void work());
  };

  return <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !busy && !picking && close()}>
    <div ref={panel} className="dialog project-dialog" role="dialog" aria-modal="true" aria-labelledby="pd-title" aria-describedby="pd-intro" tabIndex={-1}>
      <header>
        <div><h2 id="pd-title"><Icon name={saving ? "folder" : "folderPlus"} size={19} />{title}</h2><p id="pd-intro">{saving ? "Keep the current plan in a folder of its own." : "Start with an empty plan. Add the details as you go."}</p></div>
        <button type="button" className="icon-btn" aria-label="Close project dialog" disabled={busy || picking} onClick={close}><Icon name="x" size={15} /></button>
      </header>
      <form className="pd-form" onSubmit={(event) => { event.preventDefault(); create(); }} aria-busy={busy}>
        <div className="pd-scroll">
          <fieldset className="pd-fields" disabled={busy || picking}>
            <label className="pd-field"><span>Project name <em>Required</em></span><input data-initial-focus value={name} onChange={(event) => { setName(event.target.value); setError(""); }} placeholder="e.g. Exam Management System" aria-label="Project name" required maxLength={160} /></label>
            {!saving && <label className="pd-field"><span>Description <em>Optional</em></span><textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Who will use this system, and what will it do?" aria-label="Project description" /></label>}

            <section className="pd-location" aria-labelledby="pd-location-title">
              <div className="pd-section-title"><h3 id="pd-location-title">Save location</h3></div>
              <label className="pd-field"><span className="visually-hidden">Save location</span><select value={place} aria-label="Save location" onChange={(event) => { setPlace(event.target.value as Place); setParent(null); setError(""); }}>
                <option value="folder" disabled={!folders}>Project folder</option>
                <option value="code" disabled={!folders}>Inside an existing codebase</option>
                {!saving && <option value="window">This window only</option>}
              </select></label>
              {place === "window" ? <p className="pd-help">Start here without choosing a folder. Save to a folder later to keep a separate copy.</p> : <>
                <p className="pd-help">{place === "code" ? "Choose the codebase's root folder. A separate planner folder will be created inside it." : "Choose a parent folder. Your project gets its own folder inside it."}</p>
                <button type="button" className="btn ghost pd-folder-button" onClick={() => void choose()} disabled={!folders}><Icon name="folder" size={16} />{picking ? "Choosing folder…" : parent ? "Change folder…" : "Choose folder…"}</button>
                {parent && <div className="pd-destination" role="status"><span>Will be saved in</span><strong><Icon name="folder" size={14} />{parent.name} / {folder}</strong></div>}
                {!folders && <p className="pd-help">Folder access is unavailable in this window. Open the planner in a supported Edge window to save a folder copy.</p>}
              </>}
            </section>

            {!saving && <details className="pd-options"><summary>More details <span>Optional</span></summary><div className="pd-option-fields">
              <label className="pd-field"><span>Kind of system</span><select value={kind} aria-label="Kind of system" onChange={(event) => setKind(event.target.value)}><option value="">Choose later</option>{PROJECT_KINDS.map((value) => <option key={value}>{value}</option>)}</select></label>
              <label className="pd-field"><span>Project scale</span><SizeSelect value={size} onChange={setSize} empty="Choose later" /></label>
              <label className="pd-field"><span>Main technologies</span><input value={stack} onChange={(event) => setStack(event.target.value)} placeholder="e.g. React, Node.js, PostgreSQL" aria-label="Main technologies" /></label>
              <p className="pd-help">These details guide planning checks and handoffs. You can change them in Project details.</p>
            </div></details>}
          </fieldset>
          {error && <p ref={errorRef} className="pd-error" role="alert" tabIndex={-1}><Icon name="warn" size={15} />{error}</p>}
        </div>
        <footer><p className="pd-footnote" role="status">{busy ? "Saving your project…" : picking ? "Choose a folder to continue." : !name.trim() ? "Enter a project name to continue." : place !== "window" && !parent ? "Choose a folder to continue." : place === "window" ? "Kept in this window until you save a folder copy." : "Changes will save automatically."}</p><div>
          <button type="button" className="btn ghost" disabled={busy || picking} onClick={close}>Cancel</button>
          <button type="submit" className="btn primary" disabled={!ready}>{busy ? "Saving…" : saving ? copying ? "Save copy" : "Save project" : place === "window" ? "Create in this window" : "Create project"}</button>
        </div></footer>
      </form>
    </div>
  </div>;
}
