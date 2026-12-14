import { useEffect, useState } from "react";
import { featureMatches } from "../../model/features";
import { phaseLabel, phasesOf } from "../../model/phases";
import { STATUSES } from "../../model/catalog";
import { featuresOf, looseFeatures, scenarioProgress, scenariosOf } from "../../model/scenarios";
import type { Feature } from "../../model/types";
import { featureOnDiagram, lensOf, useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";

export const statusClass = (s: string) => `st-${s.split(" ").pop()?.toLowerCase()}`;

/**
 * Side panel of the Features section: the business scenarios with their features in order, then the features that
 * are in none; or every feature by status.
 */
export function FeaturesSidebar() {
  const project = useStore((s) => s.project);
  const features = project.features;
  const scenarios = scenariosOf(project);
  const featureView = useStore((s) => s.featureView);
  const group = useStore((s) => s.featureGroup);
  // While a feature is lit on the diagram, picking another one lights that one up; otherwise it opens in the editor.
  const onDiagram = useStore(featureOnDiagram);
  const current = useStore((s) => (featureOnDiagram(s) ? s.shownFeature : s.featureView === "editor" ? s.sel : null));
  const { addFeature, addScenario, openFeature, setFeatureView, showFeatureOnDiagram, setFeatureGroup } = useStore.getState();
  const editing = useEditing();
  const filter = useStore((s) => s.featureQuery);
  const setFilter = useStore((s) => s.setFeatureQuery);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const f = filter.trim().toLowerCase();
  const hits = (x: { id: string; name: string }) => !f || `${x.id} ${x.name}`.toLowerCase().includes(f);
  const featureHits = (x: Feature) => featureMatches(project, x, filter);
  const open = (id: string) => (onDiagram ? showFeatureOnDiagram(id, lensOf(useStore.getState())) : openFeature(id));
  const toggle = (key: string) => setCollapsed(collapsed.includes(key) ? collapsed.filter((c) => c !== key) : [...collapsed, key]);
  useEffect(() => { setCollapsed([]); }, [current, group]);
  const noResults = !!f && !features.some(featureHits) && !(group === "scenario" && scenarios.some(hits));

  const row = (x: Feature, n?: number) => (
    <button key={`${n ?? ""}${x.id}`} type="button" className={`fl-row${current === x.id ? " on" : ""}`} onClick={() => open(x.id)} title={`${x.name} · ${x.status} · ${x.priority} · ${x.id}`}>
      {n !== undefined ? <span className="fl-n">{n}</span> : <span className={`st-dot ${statusClass(x.status)}`} />}
      <span className="fl-name">{x.name}</span>
      {n !== undefined && <span className={`st-dot ${statusClass(x.status)}`} aria-label={x.status} />}
      <span className="fl-id">{x.id.replace("FEAT-", "")}</span>
    </button>
  );

  const byScenario = () => {
    const loose = looseFeatures(project).filter(featureHits);
    const looseOpen = !!f || !collapsed.includes("loose");
    return (
      <>
        {scenarios.map((s) => {
          const list = featuresOf(project, s);
          const shown = hits(s) ? list : list.filter(featureHits);
          if (f && !shown.length && !hits(s)) return null;
          const isOpen = !collapsed.includes(s.id) || !!f;
          const prog = scenarioProgress(project, s);
          return (
            <section key={s.id} className="fl-scn-sec">
              <div className={`fl-scn${current === s.id ? " on" : ""}`}>
                <button type="button" className={`fl-car${isOpen ? "" : " closed"}`} aria-expanded={isOpen} aria-label={`${isOpen ? "Fold" : "Show"} the features of ${s.name}`} onClick={() => toggle(s.id)}>
                  <Icon name="caret" size={11} />
                </button>
                <button type="button" className="fl-scn-main" onClick={() => open(s.id)} title={`${s.name} · business scenario · ${prog.done} of ${prog.total} features done · ${s.id}`}>
                  <span className="fl-scn-ic"><Icon name="scenario" size={13} /></span>
                  <span className="fl-name">{s.name}</span>
                  <span className={`fl-prog${prog.total && prog.done === prog.total ? " done" : ""}`}>{prog.done}/{prog.total}</span>
                </button>
              </div>
              {isOpen && (
                <div className="fl-scn-list">
                  {shown.map((x) => row(x, list.indexOf(x) + 1))}
                  {!list.length && <p className="fl-empty">No features yet.</p>}
                  {editing && !f && (
                    <button type="button" className="fl-add" onClick={() => addFeature("Backlog", s.id)}>
                      <Icon name="plus" size={11} /> Feature
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
        {(loose.length > 0 || !scenarios.length) && (
          <section className="fl-loose">
            {scenarios.length > 0 && (
              <button type="button" className={`fl-group${looseOpen ? "" : " closed"}`} aria-expanded={looseOpen} onClick={() => toggle("loose")}>
                <span className="car"><Icon name="caret" size={12} /></span>
                Not in a scenario
                <span className="cnt">{loose.length}</span>
              </button>
            )}
            {(looseOpen || !scenarios.length) && loose.map((x) => row(x))}
          </section>
        )}
        {!scenarios.length && !f && (
          <div className="fl-intro">
            <p>
              <b>Business scenarios</b> say what the business needs to happen from start to end, such as a customer renting a car, and list the features that do it, in order.
            </p>
            {editing && (
              <button type="button" className="btn soft small" onClick={() => addScenario()}>
                <Icon name="scenario" size={12} /> New business scenario
              </button>
            )}
          </div>
        )}
      </>
    );
  };

  // By the phase each feature ships in, in order, then those in no phase.
  const byPhase = () => {
    const phases = phasesOf(project);
    const groups = [...phases.map((ph) => ({ key: ph.id, label: phaseLabel(project, ph), release: ph.release, list: features.filter((x) => x.phase === ph.id && featureHits(x)) })),
      { key: "nophase", label: "In no phase", release: false, list: features.filter((x) => !phases.some((ph) => ph.id === x.phase) && featureHits(x)) }];
    return (
      <>
        {groups.map((g) => {
          if (g.key === "nophase" && !g.list.length && phases.length) return null;
          const isOpen = !!f || !collapsed.includes(g.key);
          const done = g.list.filter((x) => x.status === "Done").length;
          return (
            <section key={g.key}>
              <button type="button" className={`fl-group${isOpen ? "" : " closed"}`} aria-expanded={isOpen} onClick={() => toggle(g.key)}>
                <span className="car"><Icon name="caret" size={12} /></span>
                <Icon name="flag" size={12} />
                {g.label}
                {g.release && <span className="phase-release" title="Published at the end of this phase">Release</span>}
                <span className="cnt">{g.list.length ? `${done}/${g.list.length}` : 0}</span>
              </button>
              {isOpen && g.list.map((x) => row(x))}
            </section>
          );
        })}
        {!phases.length && !f && (
          <div className="fl-intro">
            <p>
              <b>Phases</b> say what ships when: real products are built in steps, an MVP first, then more. Put each feature in the phase it ships in.
            </p>
            {editing && (
              <button type="button" className="btn soft small" onClick={() => useStore.getState().addPhase()}>
                <Icon name="flag" size={12} /> New phase
              </button>
            )}
          </div>
        )}
      </>
    );
  };

  const byStatus = () =>
    STATUSES.map((status) => {
      const list = features.filter((x) => x.status === status && featureHits(x));
      const isOpen = !!f || !collapsed.includes(status);
      return (
        <section key={status}>
          <button type="button" className={`fl-group${isOpen ? "" : " closed"}`} aria-expanded={isOpen} onClick={() => toggle(status)}>
            <span className="car"><Icon name="caret" size={12} /></span>
            <span className={`st-dot ${statusClass(status)}`} />
            {status}
            <span className="cnt">{list.length}</span>
          </button>
          {isOpen &&
            list.map((x) => (
              <button key={x.id} type="button" className={`fl-row${current === x.id ? " on" : ""}`} onClick={() => open(x.id)}>
                <span className="fl-id">{x.id.replace("FEAT-", "")}</span>
                <span className="fl-name">{x.name}</span>
                <span className={`prio p${x.priority.slice(1)}`}>{x.priority}</span>
              </button>
            ))}
        </section>
      );
    });

  return (
    <aside className="pane-left side-panel" aria-label="Features">
      <div className="side-head">
        <span>Features</span>
        <button type="button" className="icon-btn edit-only" title="New business scenario: features that together do one thing the business needs" aria-label="New business scenario" onClick={() => addScenario()}>
          <Icon name="scenario" size={14} />
        </button>
        <button type="button" className="icon-btn edit-only" title="New feature" aria-label="New feature" onClick={() => addFeature()}>
          <Icon name="plus" size={14} />
        </button>
      </div>
      <div className="left-top">
        <div className="seg feature-nav" role="group" aria-label="Features view">
          <button type="button" className={featureView !== "board" ? "on" : ""} aria-pressed={featureView !== "board"} onClick={() => setFeatureView("editor")}>Editor</button>
          <button type="button" className={featureView === "board" ? "on" : ""} aria-pressed={featureView === "board"} onClick={() => setFeatureView("board")}><Icon name="board" size={12} /> Board</button>
        </div>
        <label className="search">
          <Icon name="search" size={13} />
          <input type="search" placeholder={scenarios.length ? "Filter scenarios and features" : "Filter features"} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter features" />
          {filter && <button type="button" className="icon-btn" aria-label="Clear feature filter" onClick={() => setFilter("")}><Icon name="x" size={12} /></button>}
        </label>
        <div className="seg fl-mode" role="radiogroup" aria-label="Group features">
          <button type="button" role="radio" aria-checked={group === "scenario"} className={group === "scenario" ? "on" : ""} onClick={() => setFeatureGroup("scenario")} title="By business scenario, each with its features in order">
            Scenario
          </button>
          <button type="button" role="radio" aria-checked={group === "status"} className={group === "status" ? "on" : ""} onClick={() => setFeatureGroup("status")} title="Every feature by its status">
            Status
          </button>
          <button type="button" role="radio" aria-checked={group === "phase"} className={group === "phase" ? "on" : ""} onClick={() => setFeatureGroup("phase")} title="Every feature by the phase it ships in">
            Phase
          </button>
        </div>
      </div>
      <div className="feature-list">{noResults ? <p className="fl-empty" role="status">No scenarios or features match this search.</p> : group === "scenario" ? byScenario() : group === "phase" ? byPhase() : byStatus()}</div>
      <p className="side-foot">{onDiagram ? "Pick a feature to highlight it, or open Editor to write it." : "Select a scenario or feature to edit its details."}</p>
    </aside>
  );
}
