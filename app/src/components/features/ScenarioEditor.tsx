import { useEffect, useRef, useState } from "react";
import { nameOf } from "../../model/queries";
import { featuresOf, scenarioActors, scenarioProgress, scenariosWith } from "../../model/scenarios";
import { phaseLabel, phasesOf } from "../../model/phases";
import type { Scenario } from "../../model/types";
import { useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { useNameFocus } from "../right/common";
import { ScenarioView } from "../right/ScenarioView";
import { statusClass } from "./FeaturesSidebar";
import { short } from "../ConfirmDelete";
import { FeatureContext } from "./FeatureContext";

/** How far a scenario has got: a bar of its features done, and the count. */
export function ScenarioBar({ s }: { s: Scenario }) {
  const project = useStore((st) => st.project);
  const prog = scenarioProgress(project, s);
  return (
    <span className="scn-bar" title={`${prog.done} of ${prog.total} features done`}>
      <span className="scn-bar-track" aria-hidden="true">
        <i style={{ width: `${prog.total ? (prog.done / prog.total) * 100 : 0}%` }} />
      </span>
      {prog.done} of {prog.total} features done
    </span>
  );
}

/** A business scenario to edit: its goal, its features in order, and the outcomes that show it works. */
export function ScenarioEditor({ s }: { s: Scenario }) {
  const project = useStore((st) => st.project);
  const a = useStore.getState();
  const nameRef = useRef<HTMLInputElement>(null);
  useNameFocus(nameRef);
  const [adding, setAdding] = useState(false);
  const list = featuresOf(project, s);
  const prog = scenarioProgress(project, s);
  const people = scenarioActors(project, s);
  const others = project.features.filter((f) => !s.features.includes(f.id));

  // Enter in an outcome adds the next one and moves the cursor there.
  const outList = useRef<HTMLUListElement>(null);
  const outCount = useRef(s.outcomes.length);
  useEffect(() => {
    if (s.outcomes.length > outCount.current) {
      const inputs = outList.current?.querySelectorAll<HTMLInputElement>(".crit-text");
      inputs?.[inputs.length - 1]?.focus();
    }
    outCount.current = s.outcomes.length;
  }, [s.outcomes.length]);

  return (
    <div className="fe-scroll">
      <div className="fe-page scn-page">
        <header className="fe-head">
          <span className="chip tone-biz"><Icon name="scenario" size={12} /> Business scenario</span>
          <span className="fid">{s.id}</span>
          <span className="fe-head-actions">
            <button type="button" className="btn ghost small" disabled={!list.length} onClick={() => a.showFeatureOnDiagram(s.id)} title="Light up everything its features go through">
              <Icon name="canvas" size={13} /> Show on diagram
            </button>
            <button type="button" className="btn danger-outline small" onClick={() => a.askDeleteScenario(s.id)} title="Its features stay">
              <Icon name="trash" size={13} /> Delete
            </button>
          </span>
        </header>

        <input ref={nameRef} className="fe-name" value={s.name} onChange={(e) => a.updateScenario(s.id, { name: e.target.value })} placeholder="Scenario name, e.g. Rent a car online" aria-label="Scenario name" />

        <div className="fe-meta scn-meta">
          <span className="fv-status">
            <span className={`st-dot ${statusClass(prog.status)}`} /> {prog.status}
          </span>
          <ScenarioBar s={s} />
          {people.length > 0 && (
            <span className="scn-people">
              <Icon name="actor" size={12} /> {people.map((id) => nameOf(project, id)).join(", ")}
            </span>
          )}
          <ScenarioPhase s={s} />
        </div>

        <section className="fe-section">
          <h3><span className="fe-n scn">1</span> Goal</h3>
          <p className="fe-help">What the business needs to happen, and why: who starts it, what happens, and what they get at the end.</p>
          <textarea className="story" rows={3} value={s.goal} placeholder="A customer finds a free car, books and pays online, and picks it up at the branch without waiting." onChange={(e) => a.updateScenario(s.id, { goal: e.target.value })} aria-label="Goal" />
        </section>

        <section className="fe-section">
          <h3>
            <span className="fe-n scn">2</span> Features, in the order they happen
            <span className="fe-count">{list.length}</span>
          </h3>
          <p className="fe-help">Each feature is one thing someone can do. One after another, they make the scenario happen. A feature can be in more than one scenario.</p>
          {list.length > 0 ? (
            <ol className="scn-flow">
              {list.map((f, i) => {
                const done = f.criteria.filter((c) => c.done).length;
                const elsewhere = scenariosWith(project, f.id).filter((x) => x.s.id !== s.id);
                return (
                  <li key={f.id} className="scn-step">
                    <span className="n">{i + 1}</span>
                    <button type="button" className="scn-feat" onClick={() => a.openFeature(f.id)} title="Open this feature">
                      <span className="scn-feat-top">
                        <span className={`st-dot ${statusClass(f.status)}`} />
                        <b>{f.name}</b>
                        <span className="fid">{f.id}</span>
                        <span className={`prio p${f.priority.slice(1)}`}>{f.priority}</span>
                        {f.phase && <span className="phase-tag" title="The phase it ships in">{phaseLabel(project, f.phase).split(" · ")[0]}</span>}
                      </span>
                      {f.story.trim() ? <span className="scn-feat-story">{f.story}</span> : <span className="scn-feat-story muted">No story yet.</span>}
                      <span className="scn-feat-meta">
                        {f.status}
                        {f.criteria.length > 0 && ` · ${done} of ${f.criteria.length} criteria done`}
                        {f.actors.length > 0 && ` · ${f.actors.map((x) => nameOf(project, x)).join(", ")}`}
                        {elsewhere.length > 0 && ` · also in ${elsewhere.map((x) => x.s.name).join(", ")}`}
                      </span>
                    </button>
                    <span className="step-tools">
                      <button type="button" className="icon-btn" aria-label={`Move ${f.name} earlier`} disabled={i === 0} onClick={() => a.moveInScenario(s.id, i, -1)}>
                        <Icon name="up" size={12} />
                      </button>
                      <button type="button" className="icon-btn" aria-label={`Move ${f.name} later`} disabled={i === list.length - 1} onClick={() => a.moveInScenario(s.id, i, 1)}>
                        <Icon name="down" size={12} />
                      </button>
                      <button type="button" className="icon-btn" aria-label={`Take ${f.name} out of this scenario`} title="Take it out of this scenario (the feature stays)" onClick={() => a.removeFromScenario(s.id, f.id)}>
                        <Icon name="x" size={12} />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="muted-text">No features yet. Write a new one here, or add one you already have.</p>
          )}
          <div className="fe-actions">
            <button type="button" className="btn small soft" onClick={() => a.addFeature("Backlog", s.id)}>
              <Icon name="plus" size={12} /> New feature here
            </button>
            <button type="button" className={`btn small ${adding ? "primary" : "ghost"}`} disabled={!others.length && !adding} onClick={() => setAdding(!adding)}>
              <Icon name={adding ? "select" : "feature"} size={12} /> {adding ? "Done adding" : "Add a feature you have"}
            </button>
          </div>
          {adding && <FeaturePicker s={s} />}
        </section>

        <section className="fe-section">
          <h3>
            <span className="fe-n scn">3</span> Outcomes
            {s.outcomes.length > 0 && <span className="fe-count">{s.outcomes.filter((c) => c.done).length} of {s.outcomes.length} met</span>}
          </h3>
          <p className="fe-help">How the business knows it works: results you can measure or check. Press Enter to add the next one.</p>
          <ul className="criteria" ref={outList}>
            {s.outcomes.map((c, i) => (
              <li key={i} className={c.done ? "done" : ""}>
                <input type="checkbox" checked={c.done} onChange={(e) => a.setOutcome(s.id, i, { done: e.target.checked })} aria-label="Met" />
                <input
                  className="crit-text"
                  value={c.text}
                  placeholder="e.g. A customer books a car in under three minutes"
                  onChange={(e) => a.setOutcome(s.id, i, { text: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && a.addOutcome(s.id)}
                  aria-label={`Outcome ${i + 1}`}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Remove outcome"
                  onClick={() =>
                    a.askFirst({ title: "Remove this outcome?", intro: "It says:", details: c.text.trim() ? [short(c.text)] : [], confirm: "Remove", run: () => a.removeOutcome(s.id, i) })
                  }
                >
                  <Icon name="x" size={12} />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="link-btn" onClick={() => a.addOutcome(s.id)}>
            <Icon name="plus" size={12} /> Add outcome
          </button>
        </section>

        <FeatureContext id={s.id} />
      </div>
    </div>
  );
}

/** The features not in this scenario yet; a click adds one at the end. */
function FeaturePicker({ s }: { s: Scenario }) {
  const project = useStore((st) => st.project);
  const addToScenario = useStore((st) => st.addToScenario);
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const list = project.features.filter((f) => !s.features.includes(f.id) && `${f.id} ${f.name}`.toLowerCase().includes(query));
  return (
    <div className="picker">
      <label className="search">
        <Icon name="search" size={13} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a feature" aria-label="Find a feature" />
      </label>
      <div className="picker-list scn-pick">
        {list.map((f) => {
          const inOther = scenariosWith(project, f.id);
          return (
            <button key={f.id} type="button" className="picker-row" onClick={() => addToScenario(s.id, f.id)} title={`Add ${f.name} as the next step`}>
              <Icon name="plus" size={12} />
              <span className={`st-dot ${statusClass(f.status)}`} />
              <span className="pr-name">{f.name}</span>
              <span className="k">{inOther.length ? `in ${inOther.length} other` : f.id}</span>
            </button>
          );
        })}
        {!list.length && <p className="muted-text">{query ? `No feature matches “${q}”.` : "Every feature is in this scenario."}</p>}
      </div>
    </div>
  );
}

/** A scenario to read, in View only: the same page the diagram shows on the right. */
export function ScenarioReadOnly({ s }: { s: Scenario }) {
  return (
    <div className="fe-scroll">
      <div className="fe-page fe-readonly">
        <header className="fe-head">
          <span className="chip tone-gate">
            <Icon name="eye" size={12} /> View only
          </span>
          <span className="fe-head-actions">
            <button type="button" className="btn ghost small" onClick={() => useStore.getState().showFeatureOnDiagram(s.id)} title="Light up everything its features go through">
              <Icon name="canvas" size={13} /> Show on diagram
            </button>
          </span>
        </header>
        <ScenarioView s={s} page />
        <FeatureContext id={s.id} />
      </div>
    </div>
  );
}

/** The phase of a scenario's features: the one they share, or several; choosing one puts them all in it. */
function ScenarioPhase({ s }: { s: Scenario }) {
  const project = useStore((st) => st.project);
  const phases = phasesOf(project);
  const list = featuresOf(project, s);
  if (!list.length || (!phases.length && !list.some((f) => f.phase))) return null;
  const shared = new Set(list.map((f) => f.phase ?? ""));
  const value = shared.size === 1 ? [...shared][0] : "several";
  return (
    <label className={`fe-phase${value && value !== "several" ? " on" : ""}`} title="The phase its features ship in. Choosing one puts every feature of the scenario in it.">
      <Icon name="flag" size={13} />
      <select value={value} aria-label="Phase of its features" onChange={(e) => {
        const phase = e.target.value || null;
        if (phase === "several") return;
        const changed = list.filter((f) => (f.phase ?? null) !== phase);
        useStore.getState().askFirst({ title: "Change the phase of this scenario's features?", intro: "These features will move, including their use in other scenarios:", details: changed.map((f) => `${f.name}: ${phase ? phaseLabel(project, phase) : "In no phase"}${scenariosWith(project, f.id).some(({ s: other }) => other.id !== s.id) ? " (shared with other scenarios)" : ""}`), confirm: "Change phases", safe: true, run: () => useStore.getState().setScenarioPhase(s.id, phase) });
      }}>
        {value === "several" && <option value="several" disabled>Its features are in several phases</option>}
        <option value="">In no phase</option>
        {phases.map((ph) => (
          <option key={ph.id} value={ph.id}>All in {phaseLabel(project, ph)}</option>
        ))}
      </select>
    </label>
  );
}
