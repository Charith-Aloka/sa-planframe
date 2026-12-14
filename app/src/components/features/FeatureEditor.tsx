import { useEffect, useRef, useState } from "react";
import { PRIORITIES, STATUSES, TYPES } from "../../model/catalog";
import { featureStepOwners } from "../../model/features";
import { elementById } from "../../model/paths";
import { innerViewOf, nameOf, relationsInView } from "../../model/queries";
import type { Feature } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { FeatureView } from "../right/FeatureView";
import { useNameFocus } from "../right/common";
import { FeatureBoard } from "../FeatureBoard";
import { Toast } from "../Toast";
import { buildCount, featureParts } from "../../model/build";
import { AddedNote } from "../build/Build";
import { BuildBar } from "../build/BuildSwitch";
import { statusClass } from "./FeaturesSidebar";
import { scenarioById, scenariosOf, scenariosWith } from "../../model/scenarios";
import { phaseLabel, phasesOf } from "../../model/phases";
import { ScenarioEditor, ScenarioReadOnly } from "./ScenarioEditor";
import { short } from "../ConfirmDelete";
import { FeatureContext } from "./FeatureContext";

/** Middle of the window in the Features section: the editor for one feature, or the board. */
export function FeaturesMain() {
  const featureView = useStore((s) => s.featureView);
  const sel = useStore((s) => s.sel);
  const feature = useStore((s) => s.project.features.find((f) => f.id === s.sel));
  const scenario = useStore((s) => scenarioById(s.project, s.sel));
  const editing = useEditing();
  return (
    <div className="features-main">
      {featureView === "board" ? (
        <FeatureBoard />
      ) : feature ? (
        editing ? <FeatureEditor key={sel} f={feature} /> : <FeatureReadOnly f={feature} />
      ) : scenario ? (
        editing ? <ScenarioEditor key={sel} s={scenario} /> : <ScenarioReadOnly s={scenario} />
      ) : (
        <NoFeature />
      )}
      <Toast />
    </div>
  );
}

/** A feature to read, in View only: the same page the diagram shows on the right, with the way to it on the diagram. */
function FeatureReadOnly({ f }: { f: Feature }) {
  const { showFeatureOnDiagram } = useStore.getState();
  return (
    <div className="fe-scroll">
      <div className="fe-page fe-readonly">
        <header className="fe-head">
          <span className="chip tone-gate">
            <Icon name="eye" size={12} /> View only
          </span>
          <span className="fe-head-actions">
            <button type="button" className="btn ghost small" onClick={() => showFeatureOnDiagram(f.id)} title="See this feature's path on the diagram">
              <Icon name="canvas" size={13} /> Show on diagram
            </button>
            <button type="button" className="btn ghost small" onClick={() => showFeatureOnDiagram(f.id, "sequence")} title="Who calls whom, step by step">
              <Icon name="sequence" size={13} /> Sequence
            </button>
          </span>
        </header>
        <FeatureView f={f} page />
        <FeatureContext id={f.id} />
      </div>
    </div>
  );
}

function NoFeature() {
  const { addFeature, addScenario, setFeatureView } = useStore.getState();
  const editing = useEditing();
  return (
    <div className="fe-empty">
      <Icon name="feature" size={28} />
      <h2>{editing ? "Pick a scenario or a feature on the left, or start a new one" : "Pick a scenario or a feature on the left"}</h2>
      <p>
        A <b>business scenario</b> is something the business needs to happen from start to end, such as a customer renting a car. It is made of
        <b> features</b>, in order: each says what someone can do, how you will know it works, which parts of the system it goes through, and the steps
        inside each service.
      </p>
      <div className="fe-empty-actions">
        <button type="button" className="btn primary edit-only" onClick={() => addScenario()}>
          <Icon name="scenario" size={13} /> New business scenario
        </button>
        <button type="button" className="btn soft edit-only" onClick={() => addFeature()}>
          <Icon name="plus" size={13} /> New feature
        </button>
        <button type="button" className="btn ghost" onClick={() => setFeatureView("board")}>
          <Icon name="board" size={13} /> See the board
        </button>
      </div>
    </div>
  );
}

function FeatureEditor({ f }: { f: Feature }) {
  const project = useStore((s) => s.project);
  const a = useStore.getState();
  const nameRef = useRef<HTMLInputElement>(null);
  useNameFocus(nameRef);
  const [picking, setPicking] = useState(false);

  // Enter in a criterion adds the next one and moves the cursor there.
  const critList = useRef<HTMLUListElement>(null);
  const critCount = useRef(f.criteria.length);
  useEffect(() => {
    if (f.criteria.length > critCount.current) {
      const inputs = critList.current?.querySelectorAll<HTMLInputElement>(".crit-text");
      inputs?.[inputs.length - 1]?.focus();
    }
    critCount.current = f.criteria.length;
  }, [f.criteria.length]);

  const owners = featureStepOwners(project, f);
  const done = f.criteria.filter((c) => c.done).length;
  const parts = featureParts(project, f);

  return (
    <div className="fe-scroll">
      <div className="fe-page">
        <header className="fe-head">
          <span className="chip tone-feat"><Icon name="feature" size={12} /> Feature</span>
          <span className="fid">{f.id}</span>
          <span className="fe-head-actions">
            <button type="button" className="btn ghost small" onClick={() => a.showFeatureOnDiagram(f.id)} title="See this feature's path on the diagram">
              <Icon name="canvas" size={13} /> Show on diagram
            </button>
            <button type="button" className="btn ghost small" onClick={() => a.showFeatureOnDiagram(f.id, "sequence")} title="Who calls whom, step by step, built from the steps below">
              <Icon name="sequence" size={13} /> Sequence
            </button>
            <button type="button" className="btn danger-outline small" onClick={() => a.askDeleteFeature(f.id)}>
              <Icon name="trash" size={13} /> Delete
            </button>
          </span>
        </header>

        <input ref={nameRef} className="fe-name" value={f.name} onChange={(e) => a.updateFeature(f.id, { name: e.target.value })} placeholder="Feature name, e.g. Submit a ticket" aria-label="Feature name" />

        <div className="fe-meta">
          <div className="seg" role="radiogroup" aria-label="Status">
            {STATUSES.map((st) => (
              <button key={st} type="button" role="radio" aria-checked={f.status === st} className={f.status === st ? `on ${statusClass(st)}` : ""} onClick={() => a.updateFeature(f.id, { status: st })}>
                {st}
              </button>
            ))}
          </div>
          <div className="seg" role="radiogroup" aria-label="Priority">
            {PRIORITIES.map((pr) => (
              <button key={pr} type="button" role="radio" aria-checked={f.priority === pr} className={f.priority === pr ? "on" : ""} onClick={() => a.updateFeature(f.id, { priority: pr })}>
                {pr}
              </button>
            ))}
          </div>
          <PhasePick f={f} />
          {parts.length > 0 && (
            <span className="fe-built" title="How many of the parts it goes through are built (the Build section marks them)">
              <BuildBar c={buildCount(parts)} /> parts built
            </span>
          )}
        </div>
        {f.unplanned && <AddedNote id={f.id} />}
        <InScenarios f={f} />

        <section className="fe-section">
          <h3><span className="fe-n">1</span> What and why</h3>
          <p className="fe-help">Who wants this, what they can do, and why it matters.</p>
          <textarea className="story" rows={4} value={f.story} placeholder="As a requester, I want to …, so that …" onChange={(e) => a.updateFeature(f.id, { story: e.target.value })} aria-label="User story" />
        </section>

        <section className="fe-section">
          <h3>
            <span className="fe-n">2</span> Acceptance criteria
            {f.criteria.length > 0 && <span className="fe-count">{done} of {f.criteria.length} done</span>}
          </h3>
          <p className="fe-help">What must be true when this works. Press Enter to add the next one.</p>
          <ul className="criteria" ref={critList}>
            {f.criteria.map((c, i) => (
              <li key={i} className={c.done ? "done" : ""}>
                <input type="checkbox" checked={c.done} onChange={(e) => a.setCriterion(f.id, i, { done: e.target.checked })} aria-label="Done" />
                <input
                  className="crit-text"
                  value={c.text}
                  placeholder="e.g. The requester gets a confirmation email within 1 minute"
                  onChange={(e) => a.setCriterion(f.id, i, { text: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && a.addCriterion(f.id)}
                  aria-label={`Criterion ${i + 1}`}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Remove criterion"
                  onClick={() =>
                    a.askFirst({ title: "Remove this acceptance criterion?", intro: "It says:", details: c.text.trim() ? [short(c.text)] : [], confirm: "Remove", run: () => a.removeCriterion(f.id, i) })
                  }
                >
                  <Icon name="x" size={12} />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="link-btn" onClick={() => a.addCriterion(f.id)}>
            <Icon name="plus" size={12} /> Add criterion
          </button>
        </section>

        <section className="fe-section">
          <h3>
            <span className="fe-n">3</span> Parts of the system it goes through
            <span className="fe-count">{new Set([...f.actors, ...f.touches]).size}</span>
          </h3>
          <p className="fe-help">Actors, apps, services and data this feature uses. They light up on the diagram when the feature is selected.</p>
          {(f.touches.length > 0 || f.actors.length > 0) && (
            <div className="chips">
              {[...new Set([...f.actors.filter((id) => !f.touches.includes(id)), ...f.touches])].map((id) => {
                const el = elementById(project, id);
                const index = f.touches.indexOf(id);
                return (
                  <span key={id} className={`touch${el ? ` tone-${TYPES[el.type].tone}` : ""}`}>
                    {el && <Icon name={el.type} size={12} />}
                    <span>{nameOf(project, id)}</span>
                    {index >= 0 && f.touches.length > 1 && <><button type="button" className="icon-btn" disabled={index === 0} aria-label={`Move ${nameOf(project, id)} earlier in the path`} onClick={() => a.moveTouch(f.id, index, -1)}><Icon name="back" size={11} /></button><button type="button" className="icon-btn" disabled={index === f.touches.length - 1} aria-label={`Move ${nameOf(project, id)} later in the path`} onClick={() => a.moveTouch(f.id, index, 1)}><Icon name="forward" size={11} /></button></>}
                    <button type="button" className="icon-btn" aria-label={`Take ${nameOf(project, id)} out`} onClick={() => a.toggleTouch(f.id, id)}>
                      <Icon name="x" size={11} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
          <div className="fe-actions">
            <button type="button" className={`btn small ${picking ? "primary" : "soft"}`} onClick={() => setPicking(!picking)}>
              <Icon name={picking ? "select" : "plus"} size={12} /> {picking ? "Done choosing" : "Choose from a list"}
            </button>
            <button type="button" className="btn small ghost" onClick={() => a.setFeatureEdit(f.id, "features")}>
              <Icon name="canvas" size={12} /> Pick on the diagram
            </button>
          </div>
          {picking && <SymbolPicker f={f} />}
        </section>

        <section className="fe-section">
          <h3><span className="fe-n">4</span> Steps inside parts</h3>
          <p className="fe-help">Describe the steps inside a service, app or other part. Follow a diagram line, choose endpoints, or write a note.</p>
          {owners.length === 0 && <p className="muted-text">No steps yet. Choose the part whose behavior you want to describe.</p>}
          <select className="fe-owner-pick" value="" aria-label="Add steps inside a part" onChange={(e) => e.target.value && a.addStep(f.id, e.target.value)}>
            <option value="">Add steps inside…</option>
            {project.elements.filter((e) => !owners.includes(e.id) && (TYPES[e.type].inner?.length || innerViewOf(project, e.id))).map((e) => <option key={e.id} value={e.id}>{e.name} ({e.id})</option>)}
          </select>
          {owners.map((owner) => (
            <StepsCard key={owner} f={f} owner={owner} />
          ))}
        </section>

        <FeatureContext id={f.id} />
      </div>
    </div>
  );
}

/**
 * The business scenarios a feature is part of, with its step in each and the features before and after it there;
 * and the way to add it to another one.
 */
function InScenarios({ f }: { f: Feature }) {
  const project = useStore((s) => s.project);
  const a = useStore.getState();
  const within = scenariosWith(project, f.id);
  const others = scenariosOf(project).filter((s) => !s.features.includes(f.id));
  return (
    <div className="fe-scn" role="group" aria-label="Business scenarios">
      <span className="fe-scn-label">
        <Icon name="scenario" size={13} /> {within.length ? "Part of" : "Not in a business scenario yet"}
      </span>
      {within.map(({ s, at }) => {
        const prev = s.features[at - 2];
        const next = s.features[at];
        return (
          <span key={s.id} className="fe-scn-chip">
            <button type="button" className="fe-scn-step" disabled={!prev} onClick={() => prev && a.openFeature(prev)} title={prev ? `Before this: ${nameOf(project, prev)}` : "This is its first step"} aria-label={`Feature before this one in ${s.name}`}>
              ‹
            </button>
            <button type="button" className="fe-scn-name" onClick={() => a.openFeature(s.id)} title={`Open the scenario ${s.name}`}>
              {s.name} <span className="fe-scn-at">{at} of {s.features.length}</span>
            </button>
            <button type="button" className="fe-scn-step" disabled={!next} onClick={() => next && a.openFeature(next)} title={next ? `After this: ${nameOf(project, next)}` : "This is its last step"} aria-label={`Feature after this one in ${s.name}`}>
              ›
            </button>
            <button type="button" className="icon-btn" aria-label={`Take it out of ${s.name}`} title="Take it out of this scenario" onClick={() => a.removeFromScenario(s.id, f.id)}>
              <Icon name="x" size={11} />
            </button>
          </span>
        );
      })}
      <select
        className="fe-scn-add"
        value=""
        aria-label="Add to a business scenario"
        onChange={(e) => {
          const v = e.target.value;
          if (v === "new") a.addScenario([f.id]);
          else if (v) a.addToScenario(v, f.id);
        }}
      >
        <option value="">{within.length ? "Add to another…" : "Add to a scenario…"}</option>
        {others.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
        <option value="new">New business scenario…</option>
      </select>
    </div>
  );
}

/** Searchable list of every system-level symbol, ticked when the feature goes through it. */
function SymbolPicker({ f }: { f: Feature }) {
  const project = useStore((s) => s.project);
  const toggleTouch = useStore((s) => s.toggleTouch);
  const [q, setQ] = useState("");
  const [nested, setNested] = useState(false);
  const query = q.trim().toLowerCase();
  const list = project.elements.filter((e) => (nested || !e.parent || f.touches.includes(e.id) || f.actors.includes(e.id)) && `${e.id} ${e.name} ${TYPES[e.type].label}`.toLowerCase().includes(query));
  return (
    <div className="picker">
      <label className="search">
        <Icon name="search" size={13} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a symbol" aria-label="Find a symbol" />
      </label>
      <label className="picker-option"><input type="checkbox" checked={nested} onChange={(e) => setNested(e.target.checked)} /> Include inner parts</label>
      <div className="picker-list">
        {list.map((e) => (
          <label key={e.id} className={`picker-row tone-${TYPES[e.type].tone}`}>
            <input type="checkbox" checked={f.touches.includes(e.id) || f.actors.includes(e.id)} onChange={() => toggleTouch(f.id, e.id)} />
            <Icon name={e.type} size={14} />
            <span className="pr-name">{e.name}</span>
            <span className="k">{TYPES[e.type].label}</span>
          </label>
        ))}
        {!list.length && <p className="muted-text">No symbol matches “{q}”.</p>}
      </div>
    </div>
  );
}

/** The numbered steps of a feature inside one service. */
function StepsCard({ f, owner }: { f: Feature; owner: string }) {
  const project = useStore((s) => s.project);
  const a = useStore.getState();
  const inner = innerViewOf(project, owner);
  const lines = inner ? relationsInView(project, inner) : [];
  const steps = f.steps[owner] ?? [];
  const lineOf = (from?: string, to?: string) => lines.find((r) => r.from === from && r.to === to)?.id ?? "";

  return (
    <div className="steps-card">
      <div className="block-head">
        <b>Inside {nameOf(project, owner)}</b>
        {inner && (
          <button
            type="button"
            className="btn small ghost"
            onClick={() => {
              a.setFeatureEdit(f.id, "features");
              a.enterView(inner.id);
            }}
          >
            <Icon name="canvas" size={12} /> Pick lines on the diagram
          </button>
        )}
      </div>
      {steps.length > 0 ? (
        <ol className="fe-steps">
          {steps.map((st, k) => (
            <li key={k}>
              <span className="n">{k + 1}</span>
              <div className="fe-step-body">
                <select value={lineOf(st.from, st.to) || (st.from || st.to ? "current" : "")} onChange={(e) => { if (e.target.value !== "current") a.setStepLine(f.id, owner, k, e.target.value || null); }} aria-label={`Line for step ${k + 1}`}>
                  <option value="">Text only (no line)</option>
                  {(st.from || st.to) && !lineOf(st.from, st.to) && <option value="current">{st.from ? nameOf(project, st.from) : "Start not chosen"} → {st.to ? nameOf(project, st.to) : "End not chosen"} (no drawn line)</option>}
                  {lines.map((r) => (
                    <option key={r.id} value={r.id}>
                      {nameOf(project, r.from)} → {nameOf(project, r.to)} ({r.kind})
                    </option>
                  ))}
                </select>
                <details className="fe-endpoints"><summary>Choose endpoints</summary><div>{(["from", "to"] as const).map((end) => <label key={end}><span>{end === "from" ? "From" : "To"}</span><select aria-label={`${end === "from" ? "From" : "To"} for step ${k + 1} inside ${nameOf(project, owner)}`} value={st[end] ?? ""} onChange={(e) => a.setStepEndpoints(f.id, owner, k, { [end]: e.target.value || undefined })}>
                  <option value="">Not chosen</option>{project.elements.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.id})</option>)}
                </select></label>)}</div></details>
                <input className="crit-text" value={st.text} placeholder="What happens in this step" onChange={(e) => a.updateStep(f.id, owner, k, e.target.value)} aria-label={`Step ${k + 1}`} />
              </div>
              <span className="step-tools">
                <button type="button" className="icon-btn" aria-label="Move up" disabled={k === 0} onClick={() => a.moveStep(f.id, owner, k, -1)}>
                  <Icon name="up" size={12} />
                </button>
                <button type="button" className="icon-btn" aria-label="Move down" disabled={k === steps.length - 1} onClick={() => a.moveStep(f.id, owner, k, 1)}>
                  <Icon name="down" size={12} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Remove step"
                  onClick={() =>
                    a.askFirst({ title: `Remove step ${k + 1}?`, intro: "This step contains:", details: [st.text.trim() && short(st.text), st.from && `From ${nameOf(project, st.from)}`, st.to && `To ${nameOf(project, st.to)}`].filter((x): x is string => !!x), confirm: "Remove", run: () => a.removeStep(f.id, owner, k) })
                  }
                >
                  <Icon name="x" size={12} />
                </button>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted-text">No steps yet.</p>
      )}
      <button type="button" className="link-btn" onClick={() => a.addStep(f.id, owner)}>
        <Icon name="plus" size={12} /> Add step
      </button>
    </div>
  );
}

/** Which phase a feature ships in: one of the project's phases, none, or a new one made right here. */
export function PhasePick({ f }: { f: Feature }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const phases = phasesOf(project);
  const a = useStore.getState();
  const [naming, setNaming] = useState<string | null>(null);
  const newPhase = phases.find((ph) => ph.id === naming);
  return (
    <><label className={`fe-phase${f.phase ? " on" : ""}`} title="The phase it ships in: the product is built and published in phases, in order">
      <Icon name="flag" size={13} />
      <select
        value={f.phase ?? ""}
        disabled={!editing}
        aria-label="Phase"
        onChange={(e) => {
          const v = e.target.value;
          if (v === "+new") setNaming(a.addPhase(f.id));
          else a.updateFeature(f.id, { phase: v || undefined });
        }}
      >
        <option value="">{phases.length ? "In no phase" : "No phases yet"}</option>
        {phases.map((ph) => (
          <option key={ph.id} value={ph.id}>{phaseLabel(project, ph)}{ph.release ? " (release)" : ""}</option>
        ))}
        {editing && <option value="+new">+ New phase…</option>}
      </select>
    </label>{newPhase && editing && <input autoFocus className="phase-new-name" aria-label="New phase name" placeholder="Name the new phase" value={newPhase.name} onChange={(e) => a.updatePhase(newPhase.id, { name: e.target.value })} onBlur={() => setNaming(null)} />}</>
  );
}
