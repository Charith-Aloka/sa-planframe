import type { ReactNode } from "react";
import { currentView, featureOnDiagram, lensHere, lensOf, useStore } from "../../store/useStore";
import { Icon, type IconName } from "../Icon";
import { LENSES } from "./lenses";

/** Tabs that switch how the current view is shown: the drawn diagram, or views built from the plan. */
export function LensTabs() {
  const lens = useStore(lensOf);
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const setLens = useStore((s) => s.setLens);
  // Sequence is offered in the Features section, API in Explorer and Search.
  const inFeatures = useStore(featureOnDiagram);
  return (
    <div className="lens-tabs" role="tablist" aria-label="How to show this view">
      {LENSES.filter((l) => l.available(project, view) && lensHere(l.id, inFeatures)).map((l) => (
        <button key={l.id} type="button" role="tab" aria-selected={lens === l.id} className={lens === l.id ? "on" : ""} title={l.hint} onClick={() => setLens(l.id)}>
          <Icon name={l.icon} size={13} />
          {l.label}
        </button>
      ))}
    </div>
  );
}

/** What a view shows when it has nothing to draw yet. */
export function LensEmpty({ icon, title, children, action }: { icon: IconName; title: string; children: ReactNode; action?: [string, () => void] }) {
  return (
    <div className="lens-empty">
      <Icon name={icon} size={26} />
      <h2>{title}</h2>
      <p>{children}</p>
      {action && (
        <button type="button" className="btn primary" onClick={action[1]}>
          {action[0]}
        </button>
      )}
    </div>
  );
}
