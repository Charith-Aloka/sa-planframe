import { nameOf } from "../../model/queries";
import { featuresOf, scenarioActors, scenarioProgress } from "../../model/scenarios";
import type { Scenario } from "../../model/types";
import { featureOnDiagram, useEditing, useStore } from "../../store/useStore";
import { statusClass } from "../features/FeaturesSidebar";
import { Icon } from "../Icon";
import { FileHead } from "./common";

/**
 * A business scenario as seen from the diagram: its goal, its features in order and its outcomes, read-only.
 * Writing and changing it happens in the Features section.
 */
export function ScenarioView({ s, page = false }: { s: Scenario; page?: boolean }) {
  const project = useStore((st) => st.project);
  const editing = useEditing();
  // Already lit on the Features section's diagram: no need to offer it again.
  const lit = useStore((st) => featureOnDiagram(st) && st.shownFeature === s.id);
  const { openFeature, select, showFeatureOnDiagram } = useStore.getState();
  const list = featuresOf(project, s);
  const prog = scenarioProgress(project, s);
  const people = scenarioActors(project, s);
  // On the Features section's own page a feature opens there; beside the diagram it shows in this panel.
  const openOne = (id: string) => (page ? openFeature(id) : select(id, true));

  return (
    <div className="fileview feature-view scenario-view">
      <FileHead tone="biz" icon="scenario" label="Business scenario" id={s.id} />
      <h3 className="ftitle static">{s.name}</h3>
      <div className="fv-pills">
        <span className="fv-status">
          <span className={`st-dot ${statusClass(prog.status)}`} /> {prog.status}
        </span>
        <span className="fv-note">{prog.done}/{prog.total} features done</span>
        {s.outcomes.length > 0 && <span className="fv-note">{s.outcomes.filter((c) => c.done).length}/{s.outcomes.length} outcomes met</span>}
      </div>
      {!page && (
        <div className="fv-actions">
          <button type="button" className="btn primary" onClick={() => openFeature(s.id)}>
            <Icon name="scenario" size={13} /> {editing ? "Edit in Features" : "Open in Features"}
          </button>
          {list.length > 0 && !lit && (
            <button type="button" className="btn ghost" onClick={() => showFeatureOnDiagram(s.id)} title="Light up everything its features go through">
              <Icon name="canvas" size={13} /> Show on diagram
            </button>
          )}
        </div>
      )}

      <section className="block">
        <h5>Goal</h5>
        {s.goal.trim() ? <p className="fv-story">{s.goal}</p> : <p className="muted-text">Not written yet.</p>}
        {people.length > 0 && <p className="muted-text">For {people.map((id) => nameOf(project, id)).join(", ")}</p>}
      </section>

      <section className="block">
        <h5>Features, in order ({list.length})</h5>
        {list.length ? (
          <ol className="scn-list">
            {list.map((f, i) => (
              <li key={f.id}>
                <span className="n">{i + 1}</span>
                <button type="button" className="scn-list-link" onClick={() => openOne(f.id)} title={`${f.name} · ${f.status} · ${f.id}`}>
                  <span className={`st-dot ${statusClass(f.status)}`} />
                  <span className="nm">{f.name}</span>
                  <span className="fid">{f.id.replace("FEAT-", "")}</span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted-text">No features yet.</p>
        )}
      </section>

      {s.outcomes.length > 0 && (
        <section className="block">
          <h5>Outcomes</h5>
          <ul className="fv-criteria">
            {s.outcomes.map((c, i) => (
              <li key={i} className={c.done ? "done" : ""}>
                <span className="cb" aria-label={c.done ? "Met" : "Not met yet"} />
                <span>{c.text || <i className="muted-text">empty</i>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
