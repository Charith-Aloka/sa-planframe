import { useEffect, useRef, useState } from "react";
import { STATUSES } from "../model/catalog";
import { phaseLabel, phasesOf, phaseSummary, phaseProblems } from "../model/phases";
import { featureMatches } from "../model/features";
import { looseFeatures, scenariosOf, scenariosWith } from "../model/scenarios";
import type { Feature, Phase } from "../model/types";
import { useEditing, useStore } from "../store/useStore";
import { statusClass } from "./features/FeaturesSidebar";
import { Icon } from "./Icon";
import { short } from "./ConfirmDelete";

const FEATURE_DRAG = "application/x-nex6one-feature";

/** A column of the board: a status, or a phase (or no phase). */
type Column = { key: string; status?: (typeof STATUSES)[number]; phase?: Phase; index?: number };

/**
 * All features as cards in columns: by status, or by the phase each ships in. Drag a card to another column to change
 * its status or its phase; click it to edit it. By phase, each phase's head has its name, whether it is a release,
 * and a menu for its goal, target, order and removal.
 */
export function FeatureBoard() {
  const project = useStore((s) => s.project);
  const all = project.features;
  const scenarios = scenariosOf(project);
  const phases = phasesOf(project);
  const sel = useStore((s) => s.sel);
  const by = useStore((s) => s.boardBy);
  // Which features the board shows: all of them, one scenario's, or those in none.
  const [scenarioFilter, setOnly] = useState("");
  const only = scenarioFilter === "loose" || scenarios.some((s) => s.id === scenarioFilter) ? scenarioFilter : "";
  const query = useStore((s) => s.featureQuery);
  const shown = only === "" ? all : only === "loose" ? looseFeatures(project) : all.filter((f) => scenarios.find((s) => s.id === only)?.features.includes(f.id));
  const into = only && only !== "loose" ? only : undefined;
  const features = (only && only !== "loose" ? (scenarios.find((s) => s.id === only)?.features ?? []).flatMap((id) => shown.find((f) => f.id === id) ?? []) : shown).filter((f) => featureMatches(project, f, query));
  const { addFeature, updateFeature, openFeature, showFeatureOnDiagram, setBoardBy, addPhase } = useStore.getState();
  const [over, setOver] = useState<string | null>(null);
  const editing = useEditing();

  const columns: Column[] =
    by === "phase"
      ? [...phases.map((phase, index) => ({ key: `phase:${phase.id}`, phase, index })), { key: "unassigned-phase" }]
      : STATUSES.map((status) => ({ key: status, status }));
  const inColumn = (c: Column) => (by === "phase" ? features.filter((f) => (c.phase ? f.phase === c.phase.id : !phases.some((p) => p.id === f.phase))) : features.filter((f) => f.status === c.status));
  const drop = (c: Column, id: string) => { if (!editing || !features.some((f) => f.id === id)) return; return by === "phase" ? updateFeature(id, { phase: c.phase?.id }) : updateFeature(id, { status: c.status }); };
  const summary = by === "phase" ? phaseSummary(project) : [];
  const problems = by === "phase" ? phaseProblems(project) : [];

  return (
    <div className="board-wrap">
      <div className="board-bar">
        <button type="button" className="btn primary small edit-only" onClick={() => addFeature("Backlog", into)}>
          <Icon name="plus" size={12} /> New feature
        </button>
        <div className="seg" role="radiogroup" aria-label="Columns">
          <button type="button" role="radio" aria-checked={by === "status"} className={by === "status" ? "on" : ""} onClick={() => setBoardBy("status")} title="A column for each status">
            By status
          </button>
          <button type="button" role="radio" aria-checked={by === "phase"} className={by === "phase" ? "on" : ""} onClick={() => setBoardBy("phase")} title="A column for each phase the product is built and shipped in">
            <Icon name="flag" size={12} /> By phase
          </button>
        </div>
        {scenarios.length > 0 && (
          <select className="board-scn" value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Show the features of">
            <option value="">All features</option>
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="loose">Not in a scenario</option>
          </select>
        )}
        <span className="tb-hint">
          {features.length} of {all.length} features
        </span>
      </div>
      {problems.length > 0 && <details className="board-problems"><summary>{problems.length} phase planning {problems.length === 1 ? "issue" : "issues"}</summary><ul>{problems.map((p, i) => <li key={i}><button type="button" className="link-btn" onClick={() => {
        if (project.features.some((f) => f.id === p.focus)) openFeature(p.focus);
        else { [...document.querySelectorAll<HTMLInputElement>('.phase-name')].find((input) => input.closest<HTMLElement>('[data-phase]')?.dataset.phase === p.focus)?.focus(); }
      }}>{p.text}</button></li>)}</ul></details>}
      {(query || only) && !features.length && <p className="board-no-results" role="status">No features match the current filters. <button type="button" className="link-btn" onClick={() => { useStore.getState().setFeatureQuery(""); setOnly(""); }}>Clear filters</button></p>}
      <div className="board" aria-label="Features board" style={by === "phase" ? { gridTemplateColumns: `repeat(${columns.length + (editing ? 1 : 0)}, minmax(230px, 1fr))` } : undefined}>
        {columns.map((c) => {
          const list = inColumn(c);
          const s = c.phase ? summary.find((x) => x.phase.id === c.phase?.id) : undefined;
          return (
            <section
              key={c.key}
              className={`board-col${over === c.key ? " over" : ""}${c.phase ? " phase-col" : ""}${c.phase?.release ? " release" : ""}`}
              aria-label={c.phase ? phaseLabel(project, c.phase) : c.status ?? "In no phase"}
              data-col={c.phase?.id ?? c.key}
              data-phase={c.phase?.id}
              onDragOver={(e) => {
                if (!editing || !e.dataTransfer.types.includes(FEATURE_DRAG)) return;
                e.preventDefault();
                setOver(c.key);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData(FEATURE_DRAG);
                setOver(null);
                if (id) drop(c, id);
              }}
            >
              {c.phase ? (
                <PhaseHead phase={c.phase} index={c.index ?? 0} count={list.length} done={list.filter((f) => f.status === "Done").length} total={s?.features.length ?? 0} completes={s?.complete.map((x) => x.name) ?? []} onAdd={() => addFeature("Backlog", into, c.phase?.id)} />
              ) : (
                <header>
                  {c.status ? <span className={`st-dot ${statusClass(c.status)}`} /> : <Icon name="flag" size={13} />}
                  <b>{c.status ?? "In no phase"}</b>
                  <span className="n">{list.length}</span>
                  <button type="button" className="icon-btn edit-only" title={`New feature ${c.status ? `in ${c.status}` : "in no phase"}`} aria-label={`New feature ${c.status ? `in ${c.status}` : "in no phase"}`} onClick={() => addFeature(c.status ?? "Backlog", into)}>
                    <Icon name="plus" size={13} />
                  </button>
                </header>
              )}
              <div className="cards">
                {list.map((f) => (
                  <Card key={f.id} f={f} on={sel === f.id} by={by} editing={editing} open={openFeature} show={showFeatureOnDiagram} />
                ))}
                {!list.length && <p className="board-empty">{!editing ? "No features here." : c.phase ? "Drop a feature here, or use + to add one." : !c.status ? "Drop here to remove a feature's phase, or use + to add one." : "Drop a card here, or use + to add one."}</p>}
              </div>
            </section>
          );
        })}
        {by === "phase" && editing && (
          <button type="button" className="board-addphase" onClick={() => addPhase()} title="A new phase after the last one">
            <Icon name="plus" size={14} />
            <b>Add a phase</b>
            <span>{phases.length ? "What comes after the last one" : "Build and ship in phases: an MVP first, then more"}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function Card({ f, on, by, editing, open, show }: { f: Feature; on: boolean; by: "status" | "phase"; editing: boolean; open: (id: string) => void; show: (id: string) => void }) {
  const project = useStore((s) => s.project);
  const done = f.criteria.filter((c) => c.done).length;
  return (
    <article
      className={`card${on ? " on" : ""}`}
      draggable={editing}
      data-feature={f.id}
      title={editing ? `Click to edit. Drag to another column to change its ${by}.` : "Click to open it."}
      onClick={(e) => { if (!(e.target as Element).closest('button, input, select, label')) open(f.id); }}
      onDragStart={(e) => {
        e.dataTransfer.setData(FEATURE_DRAG, f.id);
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      <div className="card-top">
        <span className="fid">{f.id}</span>
        <span className={`prio p${f.priority.slice(1)}`}>{f.priority}</span>
        {by === "status" && f.phase && <span className="phase-tag" title={phaseLabel(project, f.phase)}>{phaseLabel(project, f.phase).split(" · ")[0]}</span>}
        <button
          type="button"
          className="icon-btn card-diagram"
          title="Show on the diagram"
          aria-label={`Show ${f.name} on the diagram`}
          onClick={(e) => {
            e.stopPropagation();
            show(f.id);
          }}
        >
          <Icon name="canvas" size={12} />
        </button>
      </div>
      <button type="button" className="card-name card-open" onClick={() => open(f.id)}>{f.name || "Unnamed feature"}</button>
      {scenariosWith(project, f.id).length > 0 && (
        <div className="card-scn" title="Business scenarios it is part of">
          <Icon name="scenario" size={11} /> {scenariosWith(project, f.id).map(({ s, at }) => `${s.name} · ${at}`).join(", ")}
        </div>
      )}
      <div className="card-meta">
        {by === "phase" && (
          <span className="card-status">
            <span className={`st-dot ${statusClass(f.status)}`} /> {f.status}
          </span>
        )}
        <span>{new Set([...f.actors, ...f.touches]).size} parts</span>
        {f.criteria.length > 0 && <span>{done}/{f.criteria.length} criteria done</span>}
      </div>
      {f.criteria.length > 0 && (
        <div className="progress" aria-hidden="true">
          <i style={{ width: `${(done / f.criteria.length) * 100}%` }} />
        </div>
      )}
      {editing && <label className="card-move"><span>{by === "status" ? "Status" : "Phase"}</span><select aria-label={`${by === "status" ? "Status" : "Phase"} of ${f.name}`} value={by === "status" ? f.status : f.phase ?? ""} onChange={(e) => useStore.getState().updateFeature(f.id, by === "status" ? { status: e.target.value as Feature["status"] } : { phase: e.target.value || undefined })}>
        {by === "status" ? STATUSES.map((st) => <option key={st}>{st}</option>) : <><option value="">In no phase</option>{phasesOf(project).map((ph) => <option key={ph.id} value={ph.id}>{phaseLabel(project, ph)}</option>)}</>}
      </select></label>}
    </article>
  );
}

/** A phase's head on the board: its number and name, release and target, and a menu to change the rest. */
function PhaseHead({ phase, index, count, done, total, completes, onAdd }: { phase: Phase; index: number; count: number; done: number; total: number; completes: string[]; onAdd: () => void }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const { updatePhase, movePhase, deletePhase } = useStore.getState();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const last = index === phasesOf(project).length - 1;
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  return (
    <header className="phase-head" ref={box}>
      <div className="phase-line">
        <span className="phase-num">Phase {index + 1}</span>
        {phase.release && <span className="phase-release" title="Published to the people who use it at the end of this phase">Release</span>}
        <span className="n">{count}</span>
        <button type="button" className="icon-btn edit-only" title={`New feature in Phase ${index + 1}`} aria-label={`New feature in Phase ${index + 1}`} onClick={onAdd}>
          <Icon name="plus" size={13} />
        </button>
        <button type="button" className={`icon-btn${open ? " on" : ""}`} title="The phase's goal, target and order" aria-label={`About Phase ${index + 1}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="edit" size={12} />
        </button>
      </div>
      <input className="phase-name" value={phase.name} readOnly={!editing} placeholder={editing ? "Name it, e.g. MVP" : ""} aria-label={`Name of Phase ${index + 1}`} onChange={(e) => updatePhase(phase.id, { name: e.target.value })} />
      <div className="phase-sub">
        {phase.target && <span title="When it should be ready">{phase.target}</span>}
        {count > 0 && <span>{done} of {count} done</span>}
        {completes.length > 0 && <span className="phase-completes" title={`Business scenarios complete by the end of this phase: ${completes.join(", ")}`}>completes {completes.length === 1 ? completes[0] : `${completes.length} scenarios`}</span>}
      </div>
      {open && (
        <div className="phase-menu" role="dialog" aria-label={`Phase ${index + 1}`}>
          <label>
            <span>Goal</span>
            <textarea rows={3} value={phase.goal} readOnly={!editing} placeholder="What this phase delivers, and why it comes now" onChange={(e) => updatePhase(phase.id, { goal: e.target.value })} aria-label="Goal" />
          </label>
          <label>
            <span>Target</span>
            <input value={phase.target ?? ""} readOnly={!editing} placeholder="e.g. 2026-12, or end of Q1" onChange={(e) => updatePhase(phase.id, { target: e.target.value })} aria-label="Target" />
          </label>
          <label className="phase-check">
            <input type="checkbox" checked={phase.release} disabled={!editing} onChange={(e) => updatePhase(phase.id, { release: e.target.checked })} />
            <span>A release: people get it at the end of this phase</span>
          </label>
          {editing && (
            <div className="phase-actions">
              <button type="button" className="btn small soft" disabled={index === 0} onClick={() => movePhase(phase.id, -1)}>
                <Icon name="back" size={12} /> Earlier
              </button>
              <button type="button" className="btn small soft" disabled={last} onClick={() => movePhase(phase.id, 1)}>
                Later <Icon name="forward" size={12} />
              </button>
              <button
                type="button"
                className="btn small danger-outline"
                title={total ? `Its ${total} feature${total === 1 ? "" : "s"} stay, in no phase` : "Remove this phase"}
                onClick={() => {
                  setOpen(false);
                  useStore.getState().askFirst({
                    title: `Remove the phase ${phase.name || index + 1}?`,
                    intro: "This goes with it:",
                    details: [
                      phase.name.trim() && `its name: ${phase.name}`,
                      phase.goal?.trim() && `its goal: ${short(phase.goal)}`,
                      phase.target?.trim() && `its target date: ${phase.target.trim()}`,
                      phase.release && "it is marked as a release",
                      total > 0 && `${total} feature${total === 1 ? "" : "s"} in the whole project (they stay, in no phase)`,
                    ].filter((x): x is string => !!x),
                    confirm: "Remove",
                    run: () => deletePhase(phase.id),
                  });
                }}
              >
                <Icon name="trash" size={12} /> Remove
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
