import { TYPES } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { innerViewOf, nameOf } from "../../model/queries";
import type { Feature } from "../../model/types";
import { lensOf, useEditing, useStore } from "../../store/useStore";
import { statusClass } from "../features/FeaturesSidebar";
import { Icon } from "../Icon";
import { ElLink, FileHead } from "./common";
import { buildCount, featureParts } from "../../model/build";
import { scenariosWith } from "../../model/scenarios";
import { phaseLabel } from "../../model/phases";

/**
 * A feature as seen from the diagram: its path, steps and details, read-only.
 * Writing and changing features happens in the Features section.
 */
export function FeatureView({ f, page = false }: { f: Feature; page?: boolean }) {
  const project = useStore((s) => s.project);
  const viewId = useStore((s) => s.viewId);
  const lens = useStore(lensOf);
  const editing = useEditing();
  // Sequences are shown in the Features section, so from Explorer this goes there.
  const { openFeature, enterView, setLens, showFeatureOnDiagram } = useStore.getState();
  const owners = [...new Set([...Object.keys(f.steps).filter((o) => f.steps[o].length), ...f.touches.filter((t) => innerViewOf(project, t) && f.steps[t]?.length)])];
  const done = f.criteria.filter((c) => c.done).length;
  const parts = featureParts(project, f);
  const within = scenariosWith(project, f.id);

  return (
    <div className="fileview feature-view">
      <FileHead tone="feat" icon="feature" label="Feature" id={f.id} />
      <h3 className="ftitle static">{f.name}</h3>
      <div className="fv-pills">
        <span className="fv-status">
          <span className={`st-dot ${statusClass(f.status)}`} /> {f.status}
        </span>
        <span className={`prio p${f.priority.slice(1)}`}>{f.priority}</span>
        {f.phase && <span className="phase-tag">{phaseLabel(project, f.phase)}</span>}
        {f.criteria.length > 0 && <span className="fv-note">{done}/{f.criteria.length} criteria done</span>}
        {parts.length > 0 && <span className="fv-note">{buildCount(parts).done}/{parts.length} parts built</span>}
        {f.unplanned && <span className="bd-added-tag" title="Added while building, not planned first">Added</span>}
      </div>
      <div className="fv-actions">
        {/* On the Features section's own page it is already open there. */}
        {!page && (
          <button type="button" className="btn primary" onClick={() => openFeature(f.id)}>
            <Icon name="feature" size={13} /> {editing ? "Edit in Features" : "Open in Features"}
          </button>
        )}
        {lens !== "sequence" && !page && (
          <button type="button" className="btn ghost" onClick={() => showFeatureOnDiagram(f.id, "sequence")} title="Who calls whom, step by step (in the Features section)">
            <Icon name="sequence" size={13} /> See the sequence
          </button>
        )}
      </div>

      {within.length > 0 && (
        <section className="block">
          <h5>Part of</h5>
          <div className="fv-scns">
            {within.map(({ s, at }) => (
              <button key={s.id} type="button" className="fv-scn" onClick={() => (page ? openFeature(s.id) : useStore.getState().select(s.id, true))} title={`Open the business scenario ${s.name}`}>
                <Icon name="scenario" size={12} />
                <span className="nm">{s.name}</span>
                <span className="fid">step {at} of {s.features.length}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="block">
        <h5>What and why</h5>
        {f.story ? <p className="fv-story">{f.story}</p> : <p className="muted-text">Not written yet.</p>}
      </section>

      {f.criteria.length > 0 && (
        <section className="block">
          <h5>Acceptance criteria</h5>
          <ul className="fv-criteria">
            {f.criteria.map((c, i) => (
              <li key={i} className={c.done ? "done" : ""}>
                <span className="cb" aria-label={c.done ? "Done" : "Not done"} />
                <span>{c.text || <i className="muted-text">empty</i>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="block links">
        {f.actors.length > 0 && <><h5>Actors</h5><div className="chips">{f.actors.map((id) => <ElLink key={id} id={id} />)}</div></>}
        <h5>Goes through ({f.touches.length})</h5>
        {f.touches.length ? (
          <div className="chips">
            {f.touches.map((id) => {
              const el = elementById(project, id);
              return (
                <span key={id} className={`touch readonly${el ? ` tone-${TYPES[el.type].tone}` : ""}`}>
                  {el && <Icon name={el.type} size={12} />}
                  <ElLink id={id} />
                </span>
              );
            })}
          </div>
        ) : (
          <p className="muted-text">No symbols yet. Add them with Edit in Features.</p>
        )}
      </section>

      {owners.map((owner) => {
        const inner = innerViewOf(project, owner);
        return (
          <section className="block" key={owner}>
            <h5>Steps inside {nameOf(project, owner)}</h5>
            <ol className="steps">
              {f.steps[owner].map((s, k) => (
                <li key={k}>
                  <span className="n">{k + 1}</span>
                  <span>
                    {s.text || <i className="muted-text">No description</i>}
                    {(s.from || s.to) && <span className="ft">{s.from ? nameOf(project, s.from) : "Start not chosen"} → {s.to ? nameOf(project, s.to) : "End not chosen"}</span>}
                  </span>
                </li>
              ))}
            </ol>
            {inner && viewId !== inner.id && (
              <button type="button" className="btn soft" onClick={() => { enterView(inner.id); setLens("architecture"); }}>
                <Icon name="layers" size={13} /> Show it inside {nameOf(project, owner)}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
