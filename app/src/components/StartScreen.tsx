import { TEMPLATES, templateProject, topParts } from "../model/templates";
import { TYPES } from "../model/catalog";
import { currentView, useStore } from "../store/useStore";
import { Icon } from "./Icon";

/** How big a template is on the system diagram, and how many parts it puts inside its symbols. */
function cardCount(t: (typeof TEMPLATES)[number]) {
  const top = new Set(topParts(t).map(([key]) => key));
  const lines = t.lines.filter(([a, b]) => top.has(a) && top.has(b)).length;
  const inside = t.parts.length - top.size;
  return `${top.size} parts · ${lines} lines${inside ? ` · ${inside} inside` : ""}`;
}

/**
 * An empty system diagram's first screen: start from a usual shape of system, draw from nothing, or (with AI) let
 * Claude draft it or a coding agent draw the code. It goes once there is a box on the diagram.
 */
export function StartScreen() {
  const view = useStore(currentView);
  const viewOnly = useStore((s) => s.viewOnly);
  const aiTools = useStore((s) => s.aiTools);
  const empty = useStore((s) => s.project.elements.length === 0);
  if (view.owner || view.items.length || viewOnly || !empty) return null;
  const s = useStore.getState();
  const use = (id: string) => {
    const t = TEMPLATES.find((x) => x.id === id);
    if (t) s.applyTemplate(templateProject(t, useStore.getState().project));
  };
  return (
    <div className="start" role="region" aria-label="Start the system">
      <div className="start-box">
        <h2>Start {useStore.getState().project.name}</h2>
        <p>Pick the shape closest to what you are building and change it, or draw it from nothing.</p>
        <div className="start-templates">
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" className="start-card" onClick={() => use(t.id)}>
              <span className="start-icons" aria-hidden="true">
                {[...new Set(t.parts.map(([, type]) => type))].slice(0, 6).map((type) => (
                  <span key={type} className={`tone-${TYPES[type].tone}`}>
                    <Icon name={type} size={14} />
                  </span>
                ))}
              </span>
              <b>{t.name}</b>
              <span>{t.says}</span>
              <small>{cardCount(t)}</small>
            </button>
          ))}
        </div>
        <div className="start-other">
          <button type="button" className="btn primary" onClick={() => s.setLibraryOpen(true)}>
            <Icon name="grid" size={14} /> Draw from nothing <kbd>/</kbd>
          </button>
          {aiTools && (
            <>
              <button type="button" className="btn ghost" onClick={() => useStore.setState({ activity: "ai", aiMode: "chat", aiStep: 1, sidebarOpen: true, aiAsk: { ...s.aiAsk, mode: "new" } })}>
                <Icon name="sparkle" size={14} /> Let AI draft it
              </button>
              <button type="button" className="btn ghost" onClick={() => useStore.setState({ activity: "ai", aiMode: "agent", aiStep: 1, sidebarOpen: true, agentAsk: { ...s.agentAsk, job: "map", target: null } })}>
                <Icon name="code" size={14} /> Draw it from existing code
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
