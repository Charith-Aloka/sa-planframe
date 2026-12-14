import { useEffect, useRef, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { TYPES, type Tone } from "../../model/catalog";
import { sizeOf } from "../../model/edits";
import { layerIndex, layersOf } from "../../model/layers";
import { elementById } from "../../model/paths";
import { homeViewId, innerViewOf, nameOf, relationsInView } from "../../model/queries";
import type { PlanElement } from "../../model/types";
import { currentView, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { ToolSwitch } from "../ToolSwitch";

// The Overview section: the whole system at a glance, and the inside of any symbol the same way. The diagram shows
// the boxes; a box's lines appear while it is selected (or the mouse is over it), and this panel lists every box
// and, for the selected one, all its lines.

const GROUPS: { label: string; tones: Tone[] }[] = [
  { label: "People", tones: ["actor"] },
  { label: "Apps", tones: ["front"] },
  { label: "Way in", tones: ["gate", "sec"] },
  { label: "Backend", tones: ["svc", "ai"] },
  { label: "Data", tones: ["data"] },
  { label: "Messaging", tones: ["queue"] },
  { label: "Outside systems", tones: ["ext"] },
];

/** The bar above the Overview's diagram: where it is, and the way back up from inside a symbol. */
export function OverviewBar() {
  const viewOnly = useStore((s) => s.viewOnly);
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const owner = view.owner ? elementById(project, view.owner) : undefined;
  const upName = owner ? (project.views.find((v) => v.id === homeViewId(project, owner.id, ""))?.name ?? "Up") : "";
  return (
    <div className="toolbar-wrap">
      <div className="toolbar ov-bar" role="toolbar" aria-label="Overview">
        <ToolSwitch canvas />
        {owner ? (
          <span className="ov-title ov-crumbs">
            <button type="button" className="ov-up" onClick={() => useStore.getState().goUp()} title={`Back to ${upName} (Esc)`}>
              <Icon name="up" size={12} /> {upName}
            </button>
            <span aria-hidden="true">›</span>
            <span>Inside {owner.name}</span>
          </span>
        ) : (
          <span className="ov-title">
            <Icon name="eye" size={14} /> High-level view
          </span>
        )}
        <span className="tb-hint">
          Click a box to see all its lines · hover to peek · double-click goes inside{owner ? " · Esc goes back up" : ""}
        </span>
        {!viewOnly && (
          <button
            type="button"
            className="tb-lib ov-arrange"
            title={
              owner
                ? "Arrange the inside: its layers left to right, each part level with what it calls, so the lines run straight. One Undo puts it back."
                : "Arrange the diagram: the backend down the middle; people, apps, the gateway, CDN and file storage on the left; databases, queues and caches on the right; outside systems above and below. One Undo puts it back."
            }
            onClick={() => useStore.getState().askArrange()}
          >
            <Icon name="board" size={14} /> Arrange
          </button>
        )}
      </div>
    </div>
  );
}

/** The Overview's left panel: every box on the system diagram, and the lines of the one selected. */
export function OverviewSidebar() {
  const project = useStore((s) => s.project);
  const viewId = useStore((s) => s.viewId);
  const sel = useStore((s) => s.sel);
  const view = currentView({ project, viewId });
  const rf = useReactFlow();
  const [query, setQuery] = useState("");
  // Groups folded away by the user; a search shows every match whatever is folded.
  const [folded, setFolded] = useState<string[]>([]);
  const lines = relationsInView(project, view);
  const owner = view.owner ? elementById(project, view.owner) : undefined;
  const refs = new Set(view.items.filter((i) => i.ref).map((i) => i.id));
  const boxes = view.items.flatMap((i) => elementById(project, i.id) ?? []);
  const picked = sel ? boxes.find((b) => b.id === sel) : undefined;
  const count = (id: string) => lines.filter((r) => r.from === id || r.to === id).length;
  // A box picked on the diagram brings its lines into view at the top of the panel.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked) scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [picked?.id]);

  // Select a box and bring it to the middle of the diagram.
  const show = (id: string) => {
    useStore.getState().select(id, true);
    const it = view.items.find((i) => i.id === id);
    const el = elementById(project, id);
    if (!it || !el) return;
    const z = sizeOf(el.type);
    void rf.setCenter(it.x + z.w / 2, it.y + z.h / 2, { zoom: rf.getZoom(), duration: 300 });
  };
  const openInExplorer = (id: string) => {
    useStore.setState({ activity: "explorer", overviewFrom: null, sidebarOpen: true });
    useStore.getState().select(id);
  };

  const q = query.trim().toLowerCase();
  const found = boxes.filter((b) => !q || `${b.name} ${b.id} ${b.sub ?? ""} ${TYPES[b.type].label}`.toLowerCase().includes(q));
  // Inside a service or an app: its layers, then what it connects to outside. Elsewhere: by kind.
  const layers = owner ? layersOf(owner.type) : null;
  const inside = found.filter((b) => !refs.has(b.id));
  const grouped = (
    layers
      ? [
          ...layers.map((l, k) => ({ label: l.label, items: inside.filter((b) => layerIndex(layers, b.type) === k) })),
          { label: "Around it", items: found.filter((b) => refs.has(b.id)) },
        ]
      : [
          ...GROUPS.map((g) => ({ label: g.label, items: inside.filter((b) => g.tones.includes(TYPES[b.type].tone)) })),
          { label: "Other", items: inside.filter((b) => !GROUPS.some((g) => g.tones.includes(TYPES[b.type].tone))) },
          { label: "Around it", items: found.filter((b) => refs.has(b.id)) },
        ]
  ).filter((g) => g.items.length);

  const row = (b: PlanElement) => {
    const n = count(b.id);
    return (
      <button
        key={b.id}
        type="button"
        className={`ov-row${sel === b.id ? " on" : ""}${refs.has(b.id) ? " ref" : ""}`}
        onClick={() => show(b.id)}
        onDoubleClick={() => openInExplorer(b.id)}
        title={`${b.name} · ${TYPES[b.type].label} · ${b.id}${b.sub ? ` · ${b.sub}` : ""}\nClick to see its lines, double-click to open it in Explorer`}
      >
        <span className={`ov-ic tone-${TYPES[b.type].tone}`}>
          <Icon name={b.type} size={14} />
        </span>
        <span className="ov-text">
          <span className="ov-name">{b.name}</span>
          <span className="ov-sub">
            {TYPES[b.type].label}
            {b.sub ? ` · ${b.sub}` : ""}
          </span>
        </span>
        <span className={`ov-count${n ? "" : " none"}`} title={`${n} line${n === 1 ? "" : "s"} to and from it`}>
          <Icon name="relation" size={11} />
          {n}
        </span>
      </button>
    );
  };

  return (
    <aside className="pane-left side-panel overview-side" aria-label="Overview">
      <div className="side-head">
        <span>Overview</span>
      </div>
      <p className="side-intro">
        {owner ? `Inside ${owner.name}: ${boxes.length - refs.size} parts, ${lines.length} lines.` : `The whole system at a glance: ${boxes.length} boxes, ${lines.length} lines.`} The
        diagram shows a box's lines when you select it, so you follow one at a time.
      </p>
      <div className="left-top ov-find">
        <label className="search">
          <Icon name="search" size={13} />
          <input type="search" placeholder="Find a box" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find a box" />
        </label>
      </div>
      <div className="ov-scroll" ref={scroller}>
        {picked && <Lines el={picked} show={show} openInExplorer={openInExplorer} />}
        <div className="search-results ov-list">
          {!found.length && <p className="side-empty">{boxes.length ? `No box matches “${query}”.` : "Nothing is drawn here yet."}</p>}
          {grouped.map((g) => {
            const shut = !q && folded.includes(g.label);
            return (
              <div key={g.label} className="ov-group">
                <button
                  type="button"
                  className={`ov-group-head${shut ? " shut" : ""}`}
                  aria-expanded={!shut}
                  onClick={() => setFolded(shut ? folded.filter((x) => x !== g.label) : [...folded, g.label])}
                >
                  <Icon name="caret" size={11} />
                  <span>{g.label}</span>
                  <span className="ov-group-n">{g.items.length}</span>
                </button>
                {!shut && g.items.map(row)}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

/** Every line of the selected box, both ways; a click goes to the box at the other end. */
function Lines({ el, show, openInExplorer }: { el: PlanElement; show: (id: string) => void; openInExplorer: (id: string) => void }) {
  const project = useStore((s) => s.project);
  const viewId = useStore((s) => s.viewId);
  const view = currentView({ project, viewId });
  const lines = relationsInView(project, view);
  const out = lines.filter((r) => r.from === el.id);
  const into = lines.filter((r) => r.to === el.id);
  const inner = innerViewOf(project, el.id);
  const end = (id: string, kind: string, arrow: "to" | "from") => {
    const other = elementById(project, id);
    return (
      <button key={`${arrow}-${id}-${kind}`} type="button" className="ov-line" onClick={() => show(id)} title={`${arrow === "to" ? `${el.name} ${kind}` : `${nameOf(project, id)} ${kind}`} ${arrow === "to" ? nameOf(project, id) : el.name}`}>
        <span className="ov-kind">{kind || "line"}</span>
        {other && (
          <span className={`ov-end-ic tone-${TYPES[other.type].tone}`}>
            <Icon name={other.type} size={12} />
          </span>
        )}
        <span className="ov-end">{nameOf(project, id)}</span>
      </button>
    );
  };
  return (
    <section className="ov-card" aria-label={`Lines of ${el.name}`}>
      <div className="ov-card-head">
        <span className={`ov-ic tone-${TYPES[el.type].tone}`}>
          <Icon name={el.type} size={14} />
        </span>
        <b>{el.name}</b>
        <span className="ov-id">{el.id}</span>
      </div>
      <div className="ov-type">
        {TYPES[el.type].label}
        {el.sub ? ` · ${el.sub}` : ""}
      </div>
      {out.length > 0 && (
        <>
          <h6>Goes to ({out.length})</h6>
          {out.map((r) => end(r.to, r.kind, "to"))}
        </>
      )}
      {into.length > 0 && (
        <>
          <h6>Comes from ({into.length})</h6>
          {into.map((r) => end(r.from, r.kind, "from"))}
        </>
      )}
      {!out.length && !into.length && <p className="ov-none">No lines to or from it yet.</p>}
      <div className="ov-actions">
        <button type="button" className="btn small ghost" onClick={() => openInExplorer(el.id)}>
          <Icon name="files" size={12} /> Open in Explorer
        </button>
        {inner && (
          <button type="button" className="btn small ghost" onClick={() => useStore.getState().enterView(inner.id)}>
            <Icon name="layers" size={12} /> Go inside
          </button>
        )}
      </div>
    </section>
  );
}
