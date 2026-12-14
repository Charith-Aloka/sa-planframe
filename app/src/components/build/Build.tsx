import { useMemo, useState } from "react";
import {
  BUILD_STATES, buildCount, buildGroup, buildLabel, buildOf, featureCount, featureParts, isBuildable, nextUp, partsInside, percentDone, unplannedCount, unplannedItems,
} from "../../model/build";
import { STATUSES, TYPES } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { childrenOf, nameOf } from "../../model/queries";
import type { BuildStatus, Feature, PlanElement } from "../../model/types";
import { useFolderLog } from "../../storage/projects";
import { currentView, useEditing, useStore, type BuildPage } from "../../store/useStore";
import { Canvas } from "../Canvas";
import { statusClass } from "../features/FeaturesSidebar";
import { ScenarioBar } from "../features/ScenarioEditor";
import { scenarioProgress, scenariosOf } from "../../model/scenarios";
import { partPhases, phaseLabel, phaseOfPart, phaseSummary } from "../../model/phases";
import { Icon, type IconName } from "../Icon";
import { PartLink, SecEmpty } from "../security/Security";
import { Toast } from "../Toast";
import { BuildBar, BuildSwitch } from "./BuildSwitch";

// The Build section: how far the plan is built. Parts are marked planned, being built or built here, in their file, or
// by right-clicking them on the diagram; a coding agent working in the code marks them in the files. What was added
// while building, without being planned first, waits here for the architect to keep it.

export const BUILD_PAGES: { id: BuildPage; label: string; icon: IconName; says: string }[] = [
  { id: "progress", label: "Progress", icon: "hammer", says: "What is built, part by part, and what to build next" },
  { id: "diagram", label: "On the diagram", icon: "canvas", says: "The system colored by how far each part is built" },
  { id: "review", label: "Added while building", icon: "flag", says: "Parts and features built without being planned first, to keep or not" },
];

/** Side panel: the pages, with how far the plan is built. */
export function BuildSidebar() {
  const project = useStore((s) => s.project);
  const page = useStore((s) => s.buildPage);
  const aiTools = useStore((s) => s.aiTools);
  const parts = useMemo(() => buildCount(project.elements), [project]);
  const feats = useMemo(() => featureCount(project), [project]);
  const added = unplannedCount(project);
  const badge: Record<BuildPage, { text: string; tone?: string; title: string } | null> = {
    progress: parts.total ? { text: `${percentDone(parts)}%`, tone: parts.done === parts.total ? "ok" : undefined, title: `${parts.done} of ${parts.total} parts built` } : null,
    diagram: parts.building ? { text: String(parts.building), tone: "medium", title: `${parts.building} being built` } : null,
    review: added ? { text: String(added), tone: "added", title: `${added} added while building, to review` } : null,
  };
  return (
    <aside className="pane-left side-panel sec-side" aria-label="Build">
      <div className="side-head">
        <span>Build</span>
      </div>
      <p className="side-intro">
        {parts.total ? `${parts.done} of ${parts.total} parts built, ${parts.building} being built.` : "Nothing to build yet."}{" "}
        {project.features.length ? `${feats.Done} of ${project.features.length} features done.` : ""}
      </p>
      <nav className="sec-nav" aria-label="Build pages">
        {BUILD_PAGES.map((pg) => {
          const b = badge[pg.id];
          return (
            <button key={pg.id} type="button" className={`sec-nav-row${page === pg.id ? " on" : ""}`} aria-current={page === pg.id ? "page" : undefined} title={pg.says} onClick={() => useStore.getState().setBuildPage(pg.id)}>
              <Icon name={pg.icon} size={14} />
              <span className="sec-nav-label">{pg.label}</span>
              {b && (
                <span className={`sec-count${b.tone ? ` sev-${b.tone}` : ""}`} title={b.title}>
                  {b.text}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      <p className="side-foot">
        Mark parts as you build them: here, in a part's file, or by right-clicking it on the diagram.
        {aiTools && (
          <>
            {" "}A coding agent working in your code marks them too:{" "}
            <button type="button" className="link-btn" onClick={() => useStore.setState({ activity: "ai", aiMode: "agent", aiStep: 1, sidebarOpen: true })}>
              AI › Coding agent
            </button>
          </>
        )}
      </p>
    </aside>
  );
}

/** The middle of the window in the Build section. */
export function BuildMain() {
  const page = useStore((s) => s.buildPage);
  if (page === "diagram") return <BuildDiagram />;
  return (
    <div className="features-main sec-main">
      <div className="fe-scroll">
        <div className="fe-page sec-page bd-page">{page === "review" ? <ReviewPage /> : <ProgressPage />}</div>
      </div>
      <Toast />
    </div>
  );
}

function BuildHead({ page, children, actions }: { page: BuildPage; children?: React.ReactNode; actions?: React.ReactNode }) {
  const info = BUILD_PAGES.find((p) => p.id === page);
  return (
    <header className="sec-head bd-head">
      <h1>
        {info && <Icon name={info.icon} size={20} />} {info?.label}
        {actions && <span className="sec-head-actions">{actions}</span>}
      </h1>
      {children && <p>{children}</p>}
    </header>
  );
}

const GROUPS = ["Apps", "Backend", "Data", "Messaging", "Other"];
type Filter = "all" | BuildStatus;

/** Matches the filter: the part itself, or for "not built" anything still to do inside it. */
const shows = (els: PlanElement[], f: Filter) => f === "all" || els.some((e) => isBuildable(e.type) && buildOf(e) === f);

function ProgressPage() {
  const project = useStore((s) => s.project);
  const aiTools = useStore((s) => s.aiTools);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const parts = useMemo(() => buildCount(project.elements), [project]);
  const feats = useMemo(() => featureCount(project), [project]);
  const next = useMemo(() => nextUp(project), [project]);
  const added = unplannedCount(project);
  const q = query.trim().toLowerCase();
  const tops = project.elements.filter((e) => !e.parent && (isBuildable(e.type) || partsInside(project, e.id).length));
  const matches = (e: PlanElement) => {
    const all = [e, ...partsInside(project, e.id)];
    return shows(all, filter) && (!q || all.some((x) => `${x.id} ${x.name} ${x.code ?? ""}`.toLowerCase().includes(q)));
  };
  return (
    <>
      <BuildHead page="progress">
        What is built, part by part. Mark a part here, in its file in Explorer, or by right-clicking it on the diagram.
        {aiTools ? " A coding agent working in the code marks what it builds in the same files." : " The marks are kept in the parts' own files, so the plan in Git shows them too."}
      </BuildHead>

      <div className="bd-stats">
        <div className="bd-stat">
          <span className="bd-stat-n">{percentDone(parts)}%</span>
          <span className="bd-stat-label">of the parts built</span>
          <BuildBar c={parts} />
          <span className="bd-stat-sub">
            {parts.done} built · {parts.building} being built · {parts.planned} not yet
          </span>
        </div>
        <div className="bd-stat">
          <span className="bd-stat-n">
            {feats.Done}/{project.features.length}
          </span>
          <span className="bd-stat-label">features done</span>
          <span className="bd-stat-sub">
            {feats["In progress"]} in progress · {feats.Planned} planned · {feats.Backlog} in the backlog
          </span>
        </div>
        <button type="button" className={`bd-stat as-btn${added ? " has-added" : ""}`} onClick={() => useStore.getState().setBuildPage("review")} title="Review what was added while building">
          <span className="bd-stat-n">{added}</span>
          <span className="bd-stat-label">added while building</span>
          <span className="bd-stat-sub">{added ? "Not planned first: keep them or not" : "Everything built was planned"}</span>
        </button>
      </div>

      <PhasesBlock />

      {scenariosOf(project).length > 0 && (
        <section className="fe-section">
          <h3>
            Business scenarios
            <span className="fe-count">
              {scenariosOf(project).filter((sc) => scenarioProgress(project, sc).status === "Done").length} of {scenariosOf(project).length} done
            </span>
          </h3>
          <p className="fe-help">A scenario is done when all of its features are.</p>
          <div className="bd-scns">
            {scenariosOf(project).map((sc) => (
              <button key={sc.id} type="button" className="bd-scn" onClick={() => useStore.getState().openFeature(sc.id)} title="Open it in the Features section">
                <span className="fl-scn-ic"><Icon name="scenario" size={13} /></span>
                <span className="nm">{sc.name}</span>
                <ScenarioBar s={sc} />
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="fe-section">
        <h3>
          Next up <span className="fe-count">{next.length}</span>
        </h3>
        <p className="fe-help">Features not done yet: the ones in progress first, then planned, then the backlog, each by priority, with the parts they still need.</p>
        {next.length ? (
          <div className="bd-next">
            {next.slice(0, 8).map((f) => (
              <NextRow key={f.id} f={f} />
            ))}
            {next.length > 8 && <p className="fe-help">and {next.length - 8} more in the Features section.</p>}
          </div>
        ) : (
          <SecEmpty icon="check" title={project.features.length ? "Every feature is done" : "No features yet"}>
            {project.features.length ? "Mark a feature In progress in the Features section when work on it starts again." : "Write features in the Features section; they show here until they are done."}
          </SecEmpty>
        )}
      </section>

      <section className="fe-section">
        <h3>
          Parts <span className="fe-count">{parts.total}</span>
        </h3>
        <div className="bd-tools">
          <div className="seg" role="radiogroup" aria-label="Show">
            {(["all", "planned", "building", "done"] as Filter[]).map((f) => (
              <button key={f} type="button" role="radio" aria-checked={filter === f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : f === "planned" ? "Not built" : buildLabel(f)}
              </button>
            ))}
          </div>
          <label className="search bd-search">
            <Icon name="search" size={13} />
            <input type="search" placeholder="Find a part or a code path" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find a part" />
          </label>
        </div>
        {GROUPS.map((g) => {
          const list = tops.filter((e) => buildGroup(e.type) === g && matches(e));
          return list.length ? (
            <div key={g} className="bd-group">
              <h4>{g}</h4>
              {list.map((e) => (
                <PartRow key={e.id} el={e} filter={filter} query={q} />
              ))}
            </div>
          ) : null;
        })}
        {!tops.some(matches) && <p className="muted-text">{tops.length ? "Nothing matches." : "The plan has no parts yet. Draw them in Explorer."}</p>}
      </section>
    </>
  );
}

/**
 * The phases, in order: each one's features done, the parts it needs by its end built, whether it is a release, and
 * which one is being built now (the first whose features are not all done).
 */
function PhasesBlock() {
  const project = useStore((s) => s.project);
  const summary = useMemo(() => phaseSummary(project), [project]);
  const need = useMemo(() => partPhases(project), [project]);
  if (!summary.length) return null;
  const now = summary.find((s) => s.features.length && s.done < s.features.length)?.phase.id;
  const open = () => {
    useStore.getState().setBoardBy("phase");
    useStore.setState({ activity: "features", featureView: "board", sidebarOpen: true });
  };
  return (
    <section className="fe-section">
      <h3>
        Phases
        <span className="fe-count">
          {summary.filter((s) => s.features.length && s.done === s.features.length).length} of {summary.length} done
        </span>
      </h3>
      <p className="fe-help">The product is built and shipped in these phases. A phase is done when its features are; the parts are those it needs by its end, its own and the earlier phases'.</p>
      <div className="bd-phases">
        {summary.map((s) => {
          const parts = buildCount(project.elements.filter((e) => isBuildable(e.type) && (phaseOfPart(project, need, e.id) ?? Infinity) <= s.index));
          return (
            <button key={s.phase.id} type="button" className={`bd-phase${s.phase.id === now ? " now" : ""}`} onClick={open} title="See the phases on the features board">
              <span className="bd-phase-head">
                <b>{phaseLabel(project, s.phase)}</b>
                {s.phase.release && <span className="phase-release">Release</span>}
                {s.phase.id === now && <span className="bd-phase-now">Now</span>}
                {s.phase.target && <span className="bd-phase-target">{s.phase.target}</span>}
              </span>
              <span className="bd-phase-row">
                <span>{s.done} of {s.features.length} features done</span>
                <span className="progress" aria-hidden="true"><i style={{ width: `${s.features.length ? (s.done / s.features.length) * 100 : 0}%` }} /></span>
              </span>
              <span className="bd-phase-row">
                <span>{parts.done} of {parts.total} parts built</span>
                <BuildBar c={parts} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** A feature still to finish: its status, priority, criteria met, and the parts it needs that are not built. */
function NextRow({ f }: { f: Feature }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const parts = featureParts(project, f);
  const todo = parts.filter((e) => buildOf(e) !== "done");
  const met = f.criteria.filter((c) => c.done).length;
  return (
    <div className="bd-next-row" data-build={f.id}>
      <div className="bd-next-head">
        <span className={`st-dot ${statusClass(f.status)}`} />
        <button type="button" className="sec-part strong" onClick={() => useStore.getState().openFeature(f.id)} title="Open it in the Features section">
          {f.name}
        </button>
        <span className="fid">{f.id}</span>
        <span className={`prio ${f.priority.toLowerCase()}`}>{f.priority}</span>
        {f.unplanned && <span className="bd-added-tag">Added</span>}
        <span className="bd-crit" title="Acceptance criteria met">
          <Icon name="check" size={11} /> {met}/{f.criteria.length}
        </span>
        <select value={f.status} disabled={!editing} aria-label={`Status of ${f.name}`} onChange={(e) => useStore.getState().updateFeature(f.id, { status: e.target.value as Feature["status"] })}>
          {STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="bd-next-parts">
        {parts.length ? (
          <>
            <BuildBar c={buildCount(parts)} />
            {todo.slice(0, 8).map((e) => (
              <span key={e.id} className={`bd-chip b-${buildOf(e)}`}>
                <PartLink id={e.id} />
              </span>
            ))}
            {todo.length > 8 && <span className="bd-more">+{todo.length - 8}</span>}
            {!todo.length && <span className="bd-ok">Every part it goes through is built.</span>}
            {todo.length > 0 && editing && (
              <button type="button" className="link-btn" onClick={() => useStore.getState().setBuild(todo.map((e) => e.id), "done")}>
                Mark them built
              </button>
            )}
          </>
        ) : (
          <span className="bd-more">It does not go through any part yet.</span>
        )}
      </div>
    </div>
  );
}

/** A top-level part: its status, how much inside it is built, and the parts inside when opened. */
function PartRow({ el, filter, query }: { el: PlanElement; filter: Filter; query: string }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const inside = partsInside(project, el.id).filter((e) => isBuildable(e.type));
  const [open, setOpen] = useState(false);
  const c = buildCount(inside);
  const kids = inside.filter((e) => (filter === "all" || buildOf(e) === filter) && (!query || `${e.id} ${e.name} ${e.code ?? ""}`.toLowerCase().includes(query)));
  const shown = open || (!!query && kids.length > 0);
  return (
    <div className={`bd-part${shown ? " open" : ""}`} data-build={el.id}>
      <div className="bd-row">
        <button type="button" className={`bd-car${inside.length ? "" : " none"}`} aria-expanded={shown} aria-label={shown ? "Hide the parts inside" : "Show the parts inside"} disabled={!inside.length} onClick={() => setOpen(!shown)}>
          <Icon name="caret" size={12} />
        </button>
        <PartLink id={el.id} strong />
        <span className="bd-type">{TYPES[el.type].label}</span>
        {el.unplanned && <span className="bd-added-tag">Added</span>}
        {el.code && <code className="bd-code" title="Where it is in the code">{el.code}</code>}
        <span className="bd-fill" />
        {inside.length > 0 && <BuildBar c={c} />}
        {isBuildable(el.type) ? <BuildSwitch el={el} small /> : <span className="bd-type">not built</span>}
      </div>
      {shown && (
        <div className="bd-kids">
          {kids.map((k) => (
            <div key={k.id} className="bd-row kid" data-build={k.id}>
              <PartLink id={k.id} />
              <span className="bd-type">{TYPES[k.type].label}</span>
              {k.unplanned && <span className="bd-added-tag">Added</span>}
              {k.code && <code className="bd-code">{k.code}</code>}
              <span className="bd-fill" />
              <BuildSwitch el={k} small />
            </div>
          ))}
          {!kids.length && <p className="bd-more">Nothing inside matches.</p>}
          {editing && c.done < c.total && (
            <button type="button" className="link-btn" onClick={() => useStore.getState().setBuild([el.id], "done", true)}>
              <Icon name="check" size={12} /> Mark {el.name} and everything inside it built
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** What was built without being planned first: keep each in the plan, open it, or delete it. */
function ReviewPage() {
  const project = useStore((s) => s.project);
  const aiTools = useStore((s) => s.aiTools);
  const editing = useEditing();
  const log = useFolderLog((s) => s.changes);
  const { elements, features } = unplannedItems(project);
  const all = [...elements.map((e) => e.id), ...features.map((f) => f.id)];
  return (
    <>
      <BuildHead
        page="review"
        actions={
          editing && all.length > 1 ? (
            <button type="button" className="btn small soft" onClick={() => useStore.getState().keepInPlan(all)}>
              <Icon name="check" size={12} /> Keep all {all.length}
            </button>
          ) : null
        }
      >
        Parts and features built without being planned first: by a developer{aiTools ? ", or by a coding agent that needed them" : ""} (<code>unplanned: true</code>{" "}
        in their files). Keep each one in the plan, or delete it from the plan.
      </BuildHead>
      {all.length ? (
        <div className="bd-review">
          {elements.map((e) => (
            <AddedCard key={e.id} id={e.id} />
          ))}
          {features.map((f) => (
            <AddedCard key={f.id} id={f.id} />
          ))}
        </div>
      ) : (
        <SecEmpty icon="check" title="Nothing to review">
          Everything in the plan was planned first. When {aiTools ? "a developer or a coding agent" : "a developer"} adds a part the plan did not have, it shows here until you keep it.
        </SecEmpty>
      )}
      {log.length > 0 && (
        <section className="fe-section">
          <h3>Saved in the folder lately</h3>
          <ul className="bd-log">
            {log.map((c) => (
              <li key={c.at}>
                <span className="mono">{new Date(c.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span> {c.text}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** First lines of the notes: usually why it was added. */
const why = (body: string) =>
  body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("|"))
    .slice(0, 2)
    .join(" ")
    .slice(0, 260);

function AddedCard({ id }: { id: string }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const el = elementById(project, id);
  const f = el ? undefined : project.features.find((x) => x.id === id);
  if (!el && !f) return null;
  const a = useStore.getState();
  const note = why(el ? el.body : (f?.story ?? ""));
  return (
    <div className="bd-card" data-build={id}>
      <Icon name={el ? el.type : "feature"} size={16} />
      <div className="bd-card-body">
        <div className="bd-card-head">
          {el ? <PartLink id={id} strong /> : (
            <button type="button" className="sec-part strong" onClick={() => a.openFeature(id)}>
              {f?.name}
            </button>
          )}
          <span className="fid">{id}</span>
          <span className="bd-type">{el ? TYPES[el.type].label : "Feature"}{el?.parent ? ` in ${nameOf(project, el.parent)}` : ""}</span>
          {el && isBuildable(el.type) && <span className={`bd-chip b-${buildOf(el)}`}>{buildLabel(buildOf(el))}</span>}
        </div>
        {el?.code && <code className="bd-code">{el.code}</code>}
        {note && <p className="bd-why">{note}</p>}
        {editing && (
          <div className="sec-find-actions">
            <button type="button" className="btn small primary" onClick={() => a.keepInPlan([id])}>
              <Icon name="check" size={12} /> Keep in the plan
            </button>
            <button type="button" className="btn small ghost" onClick={() => (el ? a.showInExplorer(id) : a.openFeature(id))}>
              <Icon name="files" size={12} /> Open
            </button>
            <button type="button" className="btn small ghost danger" onClick={() => (el ? a.askDeleteElement(id) : a.askDeleteFeature(id))}>
              <Icon name="trash" size={12} /> Delete from the plan
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The system diagram colored by how far each part is built, and a panel to mark the one picked. */
function BuildDiagram() {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const sel = useStore((s) => s.sel);
  const counts = useMemo(() => {
    const n = { planned: 0, building: 0, done: 0, added: 0 };
    for (const i of view.items) {
      const el = elementById(project, i.id);
      if (!el) continue;
      if (el.unplanned) n.added++;
      if (isBuildable(el.type)) n[buildOf(el)]++;
    }
    return n;
  }, [project, view]);
  return (
    <div className="sec-zones">
      <div className="toolbar-wrap">
        <div className="toolbar sec-zone-bar" role="toolbar" aria-label="Build status">
          <span className="ov-title">
            <Icon name="hammer" size={14} /> How far it is built
          </span>
          <span className="zn-legend">
            {BUILD_STATES.map((b) => (
              <span key={b.id} className={`zn-chip bd-legend b-${b.id}`} title={b.says}>
                <i /> {b.label} <b>{counts[b.id]}</b>
              </span>
            ))}
            <span className="zn-chip bd-legend b-added" title="Added while building, not planned first">
              <i /> Added <b>{counts.added}</b>
            </span>
          </span>
          <span className="tb-hint">Click a box to mark it · the number on a box is how much inside it is built</span>
        </div>
      </div>
      <div className="sec-zone-body">
        <div className="flow-area">
          <Canvas build />
          <Toast />
        </div>
        <BuildPanel sel={sel} />
      </div>
    </div>
  );
}

function BuildPanel({ sel }: { sel: string | null }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const el = sel ? elementById(project, sel) : undefined;
  if (!el) {
    const c = buildCount(project.elements);
    return (
      <aside className="zn-side" aria-label="Build">
        <p className="zn-says">Click a box to mark how far it is built, and to see the parts inside it.</p>
        <h6>The whole system</h6>
        <BuildBar c={c} />
        <p className="zn-says">
          {c.done} built, {c.building} being built, {c.planned} not built yet.
        </p>
      </aside>
    );
  }
  const kids = childrenOf(project, el.id);
  const inside = partsInside(project, el.id).filter((e) => isBuildable(e.type));
  const c = buildCount(inside);
  return (
    <aside className="zn-side" aria-label={`Build of ${el.name}`}>
      <div className="ov-card-head">
        <span className={`sw tone-${TYPES[el.type].tone}`} />
        <b>{el.name}</b>
        <span className="ov-id">{el.id}</span>
      </div>
      {isBuildable(el.type) ? <BuildSwitch el={el} /> : <p className="zn-says">{TYPES[el.type].label}s are not built, so they have no build status.</p>}
      <CodeField el={el} />
      {el.unplanned && <AddedNote id={el.id} />}
      {inside.length > 0 && (
        <>
          <h6>
            Inside: {c.done} of {c.total} built
          </h6>
          <BuildBar c={c} label={false} />
          <div className="bd-panel-kids">
            {kids
              .filter((k) => isBuildable(k.type))
              .map((k) => (
                <div key={k.id} className="bd-row kid">
                  <PartLink id={k.id} />
                  <span className="bd-fill" />
                  <BuildSwitch el={k} small />
                </div>
              ))}
          </div>
          {editing && c.done < c.total && (
            <button type="button" className="btn small soft" onClick={() => useStore.getState().setBuild([el.id], "done", true)}>
              <Icon name="check" size={12} /> Mark it and everything inside built
            </button>
          )}
        </>
      )}
      <button type="button" className="btn small ghost" onClick={() => useStore.getState().showInExplorer(el.id)}>
        <Icon name="files" size={12} /> Open in Explorer
      </button>
    </aside>
  );
}

/** Where a part is in the code, typed by hand or written by a coding agent. */
export function CodeField({ el }: { el: PlanElement }) {
  const editing = useEditing();
  if (!isBuildable(el.type) && !el.code) return null;
  return (
    <label className="bd-codefield">
      <Icon name="code" size={13} />
      <input
        className="crit-text mono"
        value={el.code ?? ""}
        readOnly={!editing}
        placeholder={editing ? "Where it is in the code, e.g. src/tickets/" : "Not said where it is in the code"}
        aria-label={`Where ${el.name} is in the code`}
        onChange={(e) => useStore.getState().setCode(el.id, e.target.value)}
      />
    </label>
  );
}

/** Says a part or feature was added while building, with the button that keeps it. */
export function AddedNote({ id }: { id: string }) {
  const editing = useEditing();
  return (
    <div className="bd-added" role="note">
      <Icon name="flag" size={13} />
      <span>Added while building, not planned first.</span>
      {editing && (
        <button type="button" className="btn small soft" onClick={() => useStore.getState().keepInPlan([id])}>
          Keep in the plan
        </button>
      )}
    </div>
  );
}
