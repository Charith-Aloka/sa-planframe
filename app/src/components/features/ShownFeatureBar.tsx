import { scenarioById, scenarioProgress } from "../../model/scenarios";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { statusClass } from "./FeaturesSidebar";

/** Above the diagram in the Features section: the feature that stays lit there, and the way back to its editor. */
export function ShownFeatureBar() {
  const f = useStore((s) => s.project.features.find((x) => x.id === s.shownFeature));
  const scn = useStore((s) => scenarioById(s.project, s.shownFeature));
  const project = useStore((s) => s.project);
  const picking = useStore((s) => !!s.featureEdit);
  const openFeature = useStore((s) => s.openFeature);
  const editing = useEditing();
  if (scn) {
    const prog = scenarioProgress(project, scn);
    return (
      <div className="shown-feature shown-scenario" role="status" aria-label="Business scenario on the diagram">
        <Icon name="scenario" size={15} />
        <span className="fid">{scn.id}</span>
        <b className="sf-name">{scn.name}</b>
        <span className="fv-status">
          <span className={`st-dot ${statusClass(prog.status)}`} /> {prog.done} of {prog.total} features done
        </span>
        <span className="sf-hint">Everything its features go through · pick one of them on the left to see just that one</span>
        <button type="button" className="btn small primary" onClick={() => openFeature(scn.id)}>
          <Icon name="scenario" size={12} /> {editing ? "Edit this scenario" : "Open this scenario"}
        </button>
      </div>
    );
  }
  if (!f) return null;
  return (
    <div className="shown-feature" role="status" aria-label="Feature on the diagram">
      <Icon name="feature" size={15} />
      <span className="fid">{f.id}</span>
      <b className="sf-name">{f.name}</b>
      <span className="fv-status">
        <span className={`st-dot ${statusClass(f.status)}`} /> {f.status}
      </span>
      <span className="sf-hint">
        {picking ? "Picking its parts on the diagram." : "Stays lit while you click around · empty space brings it back"}
      </span>
      <button type="button" className="btn small primary" onClick={() => openFeature(f.id)}>
        <Icon name="feature" size={12} /> {editing ? "Edit this feature" : "Open this feature"}
      </button>
    </div>
  );
}
