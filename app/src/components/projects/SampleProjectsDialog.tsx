import { useRef, useState } from "react";
import { SAMPLE_PROJECTS } from "../../model/samples";
import { leaveThen, openSample } from "../../storage/projects";
import { useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { useProjectDialog } from "./useProjectDialog";

export function SampleProjectsDialog() {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(SAMPLE_PROJECTS[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const close = () => useStore.getState().setProjectDialog(null);
  const panel = useProjectDialog(close, busy);
  const q = query.trim().toLowerCase();
  const shown = SAMPLE_PROJECTS.filter((sample) => `${sample.title} ${sample.project.name} ${sample.description} ${sample.tags.join(" ")}`.toLowerCase().includes(q));
  const selected = shown.find((sample) => sample.id === chosen) ?? shown[0];
  const useSample = () => {
    if (!selected || busy || running.current || useStore.getState().pendingDelete) return;
    leaveThen(() => {
      running.current = true; setBusy(true); setError("");
      void openSample(selected.id).then((opened) => {
        if (!opened) setError("The current project could not be saved. It is still open; close this dialog to resolve its save warning.");
      }).catch((error: Error) => setError(error.message)).finally(() => { running.current = false; setBusy(false); });
    });
  };
  return <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !busy && close()}>
    <div ref={panel} className="dialog project-dialog sample-dialog" role="dialog" aria-modal="true" aria-labelledby="samples-title" aria-describedby="samples-intro" tabIndex={-1}>
      <header><div><h2 id="samples-title"><Icon name="grid" size={19} />Sample projects</h2><p id="samples-intro">Explore an editable copy of an example plan.</p></div><button type="button" className="icon-btn" aria-label="Close sample projects" disabled={busy} onClick={close}><Icon name="x" size={15} /></button></header>
      <div className="samples-body">
        <label className="samples-search"><Icon name="search" size={15} /><input data-initial-focus type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a sample project" aria-label="Find a sample project" disabled={busy} /></label>
        <div className="samples-layout"><div className="sample-list" role="group" aria-label="Available sample projects">
          {shown.map((sample) => <button key={sample.id} type="button" className={`sample-card${sample.id === selected?.id ? " on" : ""}`} aria-pressed={sample.id === selected?.id} disabled={busy} onClick={() => setChosen(sample.id)}><Icon name="canvas" size={19} /><span><strong>{sample.title}</strong><small>{sample.tags[0]}</small></span><Icon name="forward" size={14} /></button>)}
          {!shown.length && <div className="samples-empty"><Icon name="search" size={24} /><strong>No samples match</strong><p>Try another name or topic.</p><button type="button" className="link-btn" onClick={() => setQuery("")}>Clear search</button></div>}
        </div>
        {selected && <section className="sample-preview" aria-label="Sample preview"><span className="sample-eyebrow">Example plan</span><h3>{selected.project.name}</h3><p>{selected.description}</p><div className="sample-tags">{selected.tags.map((tag) => <span key={tag}>{tag}</span>)}</div><dl className="sample-counts"><div><dt>Parts</dt><dd>{selected.project.elements.length}</dd></div><div><dt>Features</dt><dd>{selected.project.features.length}</dd></div><div><dt>Scenarios</dt><dd>{selected.project.scenarios?.length ?? 0}</dd></div></dl><p className="sample-copy-note"><Icon name="check" size={15} />Changes to your copy do not change the example.</p></section>}
        </div>
        {error && <p className="pd-error" role="alert"><Icon name="warn" size={15} />{error}</p>}
      </div>
      <footer><p className="pd-footnote">Opens in this window. Save to a folder to keep your own copy.</p><div><button type="button" className="btn ghost" disabled={busy} onClick={close}>Cancel</button><button type="button" className="btn primary" disabled={busy || !selected} onClick={useSample}>{busy ? "Opening…" : "Use this sample"}</button></div></footer>
    </div>
  </div>;
}
