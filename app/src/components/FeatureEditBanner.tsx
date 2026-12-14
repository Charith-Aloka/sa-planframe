import { elementById } from "../model/paths";
import { innerViewOf } from "../model/queries";
import { currentView, useStore } from "../store/useStore";
import { Icon } from "./Icon";

/** Shown at the top of the canvas while picking a feature's symbols or steps. */
export function FeatureEditBanner() {
  const featureEdit = useStore((s) => s.featureEdit);
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const setFeatureEdit = useStore((s) => s.setFeatureEdit);
  const fromEditor = useStore((s) => s.featureEditFrom === "features");
  const feature = featureEdit ? project.features.find((f) => f.id === featureEdit) : undefined;
  if (!feature) return null;

  const owner = view.owner ? elementById(project, view.owner) : undefined;
  const steps = owner ? (feature.steps[owner.id] ?? []).length : 0;
  const canGoInside = !owner && feature.touches.some((t) => innerViewOf(project, t));

  return (
    <div className="fe-banner" role="status">
      <Icon name="feature" size={15} />
      <span className="fe-text">
        <b>Editing {feature.id} {feature.name}.</b>{" "}
        {owner
          ? `Click the lines inside ${owner.name} in the order they happen. ${steps ? `${steps} step${steps === 1 ? "" : "s"} so far.` : ""}`
          : `Click symbols to add them to the feature or take them out (${feature.touches.length} in it).${canGoInside ? " Double-click a service to add steps inside it." : ""}`}
      </span>
      <button type="button" onClick={() => setFeatureEdit(null)}>
        {fromEditor ? "Done, back to the editor" : "Done"} <kbd>Esc</kbd>
      </button>
    </div>
  );
}
