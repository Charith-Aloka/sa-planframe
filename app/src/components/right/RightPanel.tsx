import { elementById, featurePath, filePath, scenarioPath, viewFile } from "../../model/paths";
import { scenarioById } from "../../model/scenarios";
import { currentView, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { MOD } from "./common";
import { ContextPanel } from "./ContextPanel";
import { ElementFile } from "./ElementFile";
import { FeatureView } from "./FeatureView";
import { GroupFile } from "./GroupFile";
import { MultiFile } from "./MultiFile";
import { ProjectFile } from "./ProjectFile";
import { RelationFile } from "./RelationFile";
import { ScenarioView } from "./ScenarioView";

export function RightPanel() {
  const project = useStore((s) => s.project);
  const sel = useStore((s) => s.sel);
  const tab = useStore((s) => s.tab);
  const scope = useStore((s) => s.scope);
  const setTab = useStore((s) => s.setTab);
  const view = useStore(currentView);
  const selection = useStore((s) => s.selection);
  const multi = selection.length > 1;

  const el = sel ? elementById(project, sel) : undefined;
  const feature = sel ? project.features.find((f) => f.id === sel) : undefined;
  const scenario = scenarioById(project, sel);
  const relation = sel ? project.relations.find((r) => r.id === sel) : undefined;
  const relFrom = relation ? elementById(project, relation.from) : undefined;
  const group = sel ? view.frames.find((f) => f.id === sel && f.tone === "group") : undefined;
  // Selecting an inner view's outline shows the file of the element it belongs to.
  const outlineOwner = sel && view.owner && view.frames.some((f) => f.id === sel && f.tone === "boundary") ? elementById(project, view.owner) : undefined;

  let path = "planner.json";
  if (tab === "context") path = `exports/context-${scope === "system" || (!sel && !multi) ? "system" : multi ? "selection" : sel!.toLowerCase()}.md`;
  else if (multi) path = `${selection.length} symbols selected`;
  else if (el) path = filePath(project, el);
  else if (feature) path = featurePath(feature);
  else if (scenario) path = scenarioPath(scenario);
  else if (relFrom) path = `${filePath(project, relFrom)} · relations`;
  else if (group) path = `${viewFile(project, view)} · groups`;
  else if (outlineOwner) path = filePath(project, outlineOwner);

  let body = <ProjectFile />;
  if (tab === "context") body = <ContextPanel />;
  else if (multi) body = <MultiFile ids={selection} />;
  else if (el) body = <ElementFile el={el} />;
  else if (feature) body = <FeatureView f={feature} />;
  else if (scenario) body = <ScenarioView s={scenario} />;
  else if (relation) body = <RelationFile r={relation} />;
  else if (group) body = <GroupFile frame={group} />;
  else if (outlineOwner) body = <ElementFile el={outlineOwner} />;

  return (
    <aside className="pane-right" aria-label="Details and context">
      <div className="right-head">
        <div className="rpath-row">
          <div className="rpath" title={path}>{path}</div>
          <button type="button" className="icon-btn" title={`Hide the file view (${MOD}+Alt+B)`} aria-label="Hide the file view" onClick={() => useStore.getState().setRightOpen(false)}>
            <Icon name="x" size={12} />
          </button>
        </div>
        <div className="rtabs" role="tablist" aria-label="Right panel">
          <button type="button" id="details-tab" role="tab" aria-controls="inspector-body" aria-selected={tab === "file"} className={tab === "file" ? "on" : ""} onClick={() => setTab("file")}>Details</button>
          <button type="button" id="context-tab" role="tab" aria-controls="inspector-body" aria-selected={tab === "context"} className={tab === "context" ? "on" : ""} onClick={() => setTab("context")}>Context</button>
        </div>
      </div>
      <div className="right-body" id="inspector-body" role="tabpanel" aria-labelledby={tab === "file" ? "details-tab" : "context-tab"} key={`${tab}:${multi ? selection.join(",") : (sel ?? "readme")}`}>
        {body}
      </div>
    </aside>
  );
}
