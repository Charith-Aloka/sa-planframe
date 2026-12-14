import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { plural, TYPES } from "../../model/catalog";
import { apiSplit, sliceOf } from "../../model/clients";
import { NOT_SCHEDULED, partPhases, phaseIndex, phaseOfPart } from "../../model/phases";
import { isDataStore } from "../../model/data";
import { sizeOf } from "../../model/edits";
import { layerIndex, layersOf, type Layer } from "../../model/layers";
import { elementById } from "../../model/paths";
import { componentsOf, isComposition, screenParts, uiTree, type Placed } from "../../model/screens";
import type { ElementType, PlanElement, Project } from "../../model/types";
import { currentView, focusOf, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { ZoomBox } from "../lenses/SequenceLens";
import { ToolSwitch } from "../ToolSwitch";
import { Connectors, type Link } from "./Connectors";

const prop = (el: PlanElement, key: string) => el.props.find(([k]) => k.toLowerCase() === key)?.[1].trim() ?? "";
const moduleOf = (el: PlanElement) => prop(el, "module");

/** A table outside the service is shown as its database, so "Uses" lists stores, not every table. */
function shownAs(p: Project, id: string): string {
  const el = elementById(p, id);
  const parent = el?.parent ? elementById(p, el.parent) : undefined;
  return parent && isDataStore(parent.type) ? parent.id : id;
}

/** The parts of the service whose inside is open, and what sits around it. */
function useInside() {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const owner = view.owner ? elementById(project, view.owner) : undefined;
  return useMemo(() => {
    if (!owner) return null;
    const parts = project.elements.filter((e) => e.parent === owner.id);
    const inside = new Set([owner.id, ...parts.map((e) => e.id)]);
    // Everything outside with a line to or from the inside, and which way its lines go.
    const outsiders: string[] = [];
    const callsIn = new Set<string>();
    const isUsed = new Set<string>();
    for (const r of project.relations) {
      const fromIn = inside.has(r.from);
      const toIn = inside.has(r.to);
      const other = !fromIn && toIn ? r.from : fromIn && !toIn ? r.to : null;
      if (!other || !elementById(project, other)) continue;
      const id = shownAs(project, other);
      if (!outsiders.includes(id)) outsiders.push(id);
      (other === r.from ? callsIn : isUsed).add(id);
    }
    // Each goes on the side it is drawn on around the outline on the drawn diagram. Not drawn there,
    // the lines decide: what only calls in goes left, what the service uses goes right.
    const outline = view.frames.find((f) => f.tone === "boundary");
    const drawnParts = view.items.filter((i) => inside.has(i.id));
    const middle = outline ? outline.x + outline.w / 2 : drawnParts.length ? drawnParts.reduce((s, i) => s + i.x, 0) / drawnParts.length : 0;
    const drawnAt = (id: string) => view.items.find((i) => i.id === id || shownAs(project, i.id) === id);
    const onLeft = (id: string) => {
      const at = drawnAt(id);
      return at ? at.x + sizeOf(elementById(project, at.id)?.type ?? "note").w / 2 < middle : !isUsed.has(id);
    };
    const left = outsiders.filter(onLeft);
    const right = outsiders.filter((id) => !onLeft(id));
    // Called by several apps: which app each endpoint is for.
    const split = apiSplit(project, owner.id);
    return { project, view, owner, parts, left, right, callsIn, isUsed, split };
  }, [project, view, owner]);
}

/** What a column of outside things is, from which way their lines go. */
function sideKind(ids: string[], callsIn: Set<string>, isUsed: Set<string>): "in" | "out" | "both" {
  if (ids.every((id) => callsIn.has(id) && !isUsed.has(id))) return "in";
  if (ids.every((id) => isUsed.has(id) && !callsIn.has(id))) return "out";
  return "both";
}

export function LayerBar() {
  const data = useInside();
  const query = useStore((s) => s.layerQuery);
  const module = useStore((s) => s.layerModule);
  const app = useStore((s) => s.layerApp);
  const { setLayerQuery, setLayerModule, setLayerApp } = useStore.getState();
  const ownerId = data?.owner.id;
  useEffect(() => {
    setLayerQuery("");
    setLayerModule(null);
    setLayerApp(null);
  }, [ownerId, setLayerQuery, setLayerModule, setLayerApp]);
  if (!data) return null;
  const modules = [...new Set(data.parts.map(moduleOf).filter(Boolean))].sort();
  return (
    <div className="toolbar-wrap">
      <div className="toolbar lens-bar" role="toolbar" aria-label={`Inside ${data.owner.name}`}>
        <ToolSwitch />
        <label className="search lens-search">
          <Icon name="search" size={13} />
          <input id="layer-search" type="search" value={query} onChange={(e) => setLayerQuery(e.target.value)} placeholder={`Find in ${data.owner.name}`} aria-label={`Find in ${data.owner.name}`} />
        </label>
        {data.split && (
          <div className="seg" role="radiogroup" aria-label="App" title="What one app uses here: its endpoints, and the use cases, rules and data code behind them">
            {[null, ...data.split.apps].map((a) => (
              <button key={a?.id ?? "all"} type="button" role="radio" aria-checked={app === (a?.id ?? null)} className={app === (a?.id ?? null) ? "on" : ""} onClick={() => setLayerApp(a?.id ?? null)}>
                {a ? <><Icon name={a.type} size={12} /> {a.name}</> : "All apps"}
              </button>
            ))}
          </div>
        )}
        {modules.length > 0 && (
          <div className="seg" role="radiogroup" aria-label="Module">
            {[null, ...modules].map((m) => (
              <button key={m ?? "all"} type="button" role="radio" aria-checked={module === m} className={module === m ? "on" : ""} onClick={() => setLayerModule(m)}>
                {m ?? "All modules"}
              </button>
            ))}
          </div>
        )}
        <span className="lens-count">{plural("part", data.parts.length)}</span>
        <span className="tb-hint">Ctrl+wheel to zoom · hover a part to see what it connects to · double-click a use case to open its flow</span>
      </div>
    </div>
  );
}

/**
 * The inside of a service or an app as columns: who calls it, one column per layer, and what it uses.
 * Parts are listed, not drawn, so a service with 40 endpoints stays readable; lines show only for the part
 * in focus (hovered or selected), or for the selected feature's steps, numbered.
 */
export function LayerView() {
  const data = useInside();
  const sel = useStore((s) => s.sel);
  const lit = useStore(focusOf);
  // A feature lit here with steps inside this service: its numbered steps need the columns outside it shown.
  const showsSteps = useStore((s) => {
    const f = s.project.features.find((x) => x.id === lit);
    const owner = currentView(s).owner;
    return !!f && !!owner && (f.steps[owner]?.length ?? 0) > 0;
  });
  const query = useStore((s) => s.layerQuery).trim().toLowerCase();
  const module = useStore((s) => s.layerModule);
  const app = useStore((s) => s.layerApp);
  // Showing the system at the end of a phase: the parts that only come later fade, with when they come.
  const phaseView = useStore((s) => s.phaseView);
  const project0 = useStore((s) => s.project);
  const laterOf = useMemo(() => {
    const k = phaseIndex(project0, phaseView);
    if (k < 0) return null;
    const need = partPhases(project0);
    return (id: string): string | undefined => {
      const at = phaseOfPart(project0, need, id);
      return at === undefined || at <= k ? undefined : at >= NOT_SCHEDULED ? "no phase yet" : `Phase ${at + 1}`;
    };
  }, [project0, phaseView]);
  const [hover, setHover] = useState<string | null>(null);
  // The screen or component whose + menu is open.
  const [adding, setAdding] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // In a narrow window the columns outside the service start as slim strips, so its layers fit at a readable size.
  // Not while a feature's steps are numbered there, since some of its steps start or end outside.
  const [slim] = useState(() => (document.querySelector(".flow-area")?.clientWidth ?? 2000) < 900);
  const [opened, setOpened] = useState<("left" | "right")[]>([]);
  const { select, openUseCase, addElement, addToScreen } = useStore.getState();

  useEffect(() => {
    if (!adding) return;
    const away = (e: MouseEvent) => !(e.target as Element).closest?.(".lv-menu, .lv-plus") && setAdding(null);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setAdding(null);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [adding]);

  const layout = useMemo(() => {
    if (!data) return null;
    const { project, owner, parts, split } = data;
    const layers = layersOf(owner.type) as Layer[];
    // One app picked: its endpoints and every part they lead to.
    const slice = split && app && split.apps.some((a) => a.id === app) ? sliceOf(project, owner.id, split, app) : null;
    const matches = (e: PlanElement) =>
      (!slice || slice.has(e.id)) &&
      (!module || moduleOf(e) === module) && (!query || [e.name, e.id, e.sub ?? "", prop(e, "path"), prop(e, "method")].join(" ").toLowerCase().includes(query));
    const shown = parts.filter(matches);
    const shownIds = new Set([...shown.map((e) => e.id), ...data.left, ...data.right]);
    // Lines between what is listed, with tables folded into their database.
    const lines = project.relations
      .map((r) => ({ ...r, from: shownAs(project, r.from), to: shownAs(project, r.to) }))
      .filter((r) => shownIds.has(r.from) && shownIds.has(r.to) && r.from !== r.to);
    return { layers, shown, shownIds, lines, filtered: !!slice };
  }, [data, query, module, app]);

  if (!data || !layout) return null;
  const { project, owner, left, right } = data;
  const { layers, shown, shownIds, lines, filtered } = layout;

  // What is in focus: the hovered part, else the selected feature's steps here, else the selected part.
  // In the Features section its feature stays in focus even when a part is clicked.
  const feature = project.features.find((f) => f.id === lit);
  const steps = feature ? (feature.steps[owner.id] ?? []) : [];
  const focus = hover ?? (!feature && sel && shownIds.has(sel) ? sel : null);
  let links: Link[] = [];
  let related = new Set<string>();
  if (focus) {
    const focusType = elementById(project, focus)?.type;
    // A screen brings its components along: what it is built from, and what they call.
    const built = focusType === "screen" || focusType === "uicomponent" ? new Set([focus, ...screenParts(project, focus).map((x) => x.el.id)]) : new Set([focus]);
    const out = lines.filter((r) => built.has(r.from));
    const into = lines.filter((r) => r.to === focus);
    // A use case also shows where its adapters lead: the database, the queue, the outside system.
    const onward = focusType === "usecase" ? lines.filter((r) => out.some((o) => o.to === r.from)) : [];
    const all = [...out, ...into, ...onward];
    // Which components a screen uses shows by indenting them under it, so those lines are not drawn again.
    links = all.filter((r) => !isComposition(project, r)).map((r) => ({ from: r.from, to: r.to, tone: "hi" as const, dashed: !!r.async }));
    related = new Set([focus, ...all.flatMap((r) => [r.from, r.to])]);
  } else if (steps.length) {
    links = steps.flatMap((s, k) =>
      s.from && s.to && shownIds.has(shownAs(project, s.from)) && shownIds.has(shownAs(project, s.to))
        ? [{ from: shownAs(project, s.from), to: shownAs(project, s.to), tone: "step" as const, label: String(k + 1) }]
        : [],
    );
    related = new Set(links.flatMap((l) => [l.from, l.to]));
  }
  const dimming = related.size > 0;

  const open = (el: PlanElement) => {
    if (el.type === "usecase") return openUseCase(el.id);
    if (el.type === "endpoint") {
      const uc = project.relations.map((r) => (r.from === el.id ? elementById(project, r.to) : undefined)).find((x) => x?.type === "usecase");
      if (uc) return openUseCase(uc.id);
    }
    if (el.parent !== owner.id) return select(el.id);
    select(el.id, true);
  };

  const row = (el: PlanElement) => {
    const isEndpoint = el.type === "endpoint";
    const method = isEndpoint ? (prop(el, "method") || el.name.split(" ")[0]).toUpperCase() : "";
    const path = isEndpoint ? prop(el, "path") || el.name.split(" ").slice(1).join(" ") : "";
    const later = laterOf?.(el.id);
    const cls = ["lv-row", `tone-${TYPES[el.type].tone}`, sel === el.id ? "on" : "", dimming ? (related.has(el.id) ? "hi" : "dim") : "", later ? "later" : ""].filter(Boolean).join(" ");
    const hint = el.type === "usecase" ? "Double-click to open its flow" : isEndpoint ? "Double-click to open the use case it calls" : el.parent === owner.id ? "" : "Double-click to go to it";
    return (
      <button
        key={el.id}
        type="button"
        data-anchor={el.id}
        className={cls}
        title={[`${TYPES[el.type].label}: ${el.name}`, hint, later ? `Needed only from ${later}` : ""].filter(Boolean).join(". ")}
        onMouseEnter={() => setHover(el.id)}
        onMouseLeave={() => setHover(null)}
        onFocus={() => setHover(el.id)}
        onBlur={() => setHover(null)}
        onClick={() => select(el.id, true)}
        onDoubleClick={() => open(el)}
      >
        {isEndpoint ? <span className={`api-method m-${method.toLowerCase()}`}>{method || "?"}</span> : <Icon name={el.type} size={14} />}
        <span className="lv-text">
          <span className={isEndpoint ? "lv-name mono" : "lv-name"}>{isEndpoint ? path : el.name}</span>
          {!isEndpoint && el.sub && <span className="lv-sub">{el.sub}</span>}
        </span>
        {el.type === "usecase" && !!el.flow?.length && <span className="lv-tag" title="Has a written flow">flow</span>}
        <span className="fid">{el.id}</span>
      </button>
    );
  };

  // A new part goes in its layer's column on the drawn inside too; an empty layer gets a column made for it.
  const add = (type: ElementType) => addElement(type, "auto");
  // What sits outside the service stands outside its outline, on the side the drawn diagram has it.
  // A column's name and the arrow beside it say which way its lines go.
  const outside = (side: "left" | "right", ids: string[]) => {
    const kind = sideKind(ids, data.callsIn, data.isUsed);
    const [title, hint] =
      kind === "in" ? ["Called by", "What calls into it"]
      : kind === "out" ? ["Uses", "Databases, queues and outside systems it depends on"]
      : ["Outside", "Connected both ways, placed as on the drawn diagram"];
    // Flow runs left to right when callers are on the left or what it uses is on the right.
    const rightward = side === "left" ? kind === "in" : kind === "out";
    const folded = slim && !opened.includes(side) && !showsSteps;
    const column = folded ? (
      <button
        key={`o-${side}`}
        type="button"
        className={`lv-col outside slim ${side}`}
        title={`${title}: ${names(els(ids))}. Click to show them.`}
        aria-label={`${title}: show them`}
        onClick={() => setOpened([...opened, side])}
      >
        <span className="lv-slim-title">{title}</span>
        <span className="cnt">{ids.length}</span>
        {els(ids).slice(0, 6).map((e) => (
          <span key={e.id} className={`lv-slim-icon tone-${TYPES[e.type].tone}`}>
            <Icon name={e.type} size={13} />
          </span>
        ))}
      </button>
    ) : (
      <section key={`o-${side}`} className={`lv-col outside ${side}`} aria-label={title}>
        <header>
          <span className="lv-title">{title}</span>
          <span className="cnt">{ids.length}</span>
          {slim && (
            <button type="button" className="icon-btn lv-fold" title="Fold it into a strip" aria-label={`Fold ${title}`} onClick={() => setOpened(opened.filter((x) => x !== side))}>
              <Icon name={side === "left" ? "up" : "down"} size={11} />
            </button>
          )}
        </header>
        <p className="lv-hint">{hint}</p>
        <div className="lv-rows">{els(ids).map(row)}</div>
      </section>
    );
    // The arrow points the way the lines flow: into the service, or out of it; none when they go both ways.
    const flow = kind === "both" ? <span key={`f-${side}`} className="lv-arrow none" aria-hidden="true" /> : arrow(`f-${side}`, rightward);
    return side === "left" ? [column, flow] : [flow, column];
  };
  const arrow = (key: string, rightward = true) => (
    <span key={key} className={`lv-arrow${rightward ? "" : " back"}`} aria-hidden="true">
      <Icon name="caret" size={14} />
    </span>
  );
  // A row's state as in `row`, for the pointers to shared components.
  const stateOf = (id: string) => [sel === id ? "on" : "", dimming ? (related.has(id) ? "hi" : "dim") : ""].filter(Boolean).join(" ");
  const names = (els: PlanElement[]) => els.map((e) => e.name).join(", ");

  // A screen or component with a + that puts a component on it: a new one, or one the app already has.
  const host = (el: PlanElement) => {
    const on = new Set(componentsOf(project, el.id).map((c) => c.id));
    const choices = data.parts.filter(
      (c) => c.type === "uicomponent" && c.id !== el.id && !on.has(c.id) && !screenParts(project, c.id).some((x) => x.el.id === el.id),
    );
    return (
      <div className="lv-line">
        {row(el)}
        <button
          type="button"
          className={`lv-plus edit-only${adding === el.id ? " open" : ""}`}
          title={`Put a component on ${el.name}`}
          aria-label={`Put a component on ${el.name}`}
          aria-expanded={adding === el.id}
          onClick={() => setAdding(adding === el.id ? null : el.id)}
        >
          <Icon name="plus" size={12} />
        </button>
        {adding === el.id && (
          <div className="lv-menu" role="menu" aria-label={`Put a component on ${el.name}`}>
            <button type="button" role="menuitem" onClick={() => { setAdding(null); addToScreen(el.id); }}>
              <Icon name="plus" size={13} /> New component
            </button>
            {choices.length > 0 && <div className="lv-menu-label">Or one the app has</div>}
            {choices.map((c) => (
              <button key={c.id} type="button" role="menuitem" onClick={() => { setAdding(null); addToScreen(el.id, c.id); }}>
                <Icon name="uicomponent" size={13} /> {c.name}
                <span className="fid">{c.id}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  // The UI layer as each screen with what it is built from under it.
  const composed = (items: PlanElement[]) => {
    const tree = uiTree(project, items);
    const node = (x: Placed, key: string, top: boolean): ReactNode => {
      // A component used in several places is listed once, under Shared; here it only points there.
      if (x.shared && !top) {
        return (
          <button
            key={key}
            type="button"
            className={`lv-ref ${stateOf(x.el.id)}`}
            title={`${x.el.name} is shared: it is also on ${names(x.usedIn.filter((u) => !key.includes(u.id)))}. It is listed under Shared components.`}
            onMouseEnter={() => setHover(x.el.id)}
            onMouseLeave={() => setHover(null)}
            onClick={() => select(x.el.id, true)}
          >
            <Icon name="uicomponent" size={12} />
            <span className="lv-name">{x.el.name}</span>
            <span className="lv-shared">shared</span>
          </button>
        );
      }
      return (
        <div key={key} className="lv-node">
          {host(x.el)}
          {x.shared && <span className="lv-usedin" title={names(x.usedIn)}>on {plural("screen", x.usedIn.length)}: {names(x.usedIn)}</span>}
          {x.kids.length > 0 && <div className="lv-kids">{x.kids.map((k) => node(k, `${key}/${k.el.id}`, false))}</div>}
        </div>
      );
    };
    return (
      <>
        {tree.screens.map((s) => node(s, s.el.id, true))}
        {tree.shared.length > 0 && (
          <div className="lv-module">
            <h6>Shared components</h6>
            {tree.shared.map((s) => node(s, s.el.id, true))}
          </div>
        )}
        {tree.loose.length > 0 && (
          <div className="lv-module">
            <h6>Not on a screen yet</h6>
            {tree.loose.map((c) => <div key={c.id} className="lv-node">{host(c)}</div>)}
          </div>
        )}
        {tree.others.map(row)}
      </>
    );
  };

  // The parts listed under their modules' names, when they have modules.
  const byModule = (items: PlanElement[]) => {
    const modules = [...new Set(items.map(moduleOf))];
    if (!modules.some(Boolean)) return items.map(row);
    return modules.sort().map((m) => (
      <div key={m || "none"} className="lv-module">
        <h6>{m || "No module"}</h6>
        {items.filter((e) => moduleOf(e) === m).map(row)}
      </div>
    ));
  };
  // A backend's API, called by several apps: each app's endpoints under its name, then those they share.
  const byApp = (items: PlanElement[]) => {
    const here = new Set(items.map((e) => e.id));
    return data.split?.groups.map((g) => {
      const mine = items.filter((e) => g.ids.includes(e.id) && here.has(e.id));
      if (!mine.length) return null;
      return (
        <div key={g.key} className={`lv-module lv-app${g.app ? ` tone-${TYPES[g.app.type].tone}` : " shared"}`}>
          <h6 title={g.app ? `The endpoints only ${g.app.name} calls` : g.key === "shared" ? "Endpoints more than one app calls" : "Endpoints no app is known to call: no line from an app, and no role in auth that signs in to one"}>
            {g.app && <Icon name={g.app.type} size={11} />} {g.label}
          </h6>
          {byModule(mine)}
        </div>
      );
    });
  };

  const column = (key: string, title: string, hint: string, items: PlanElement[], opts: { layer?: Layer } = {}) => {
    const split = !!data.split && opts.layer?.id === "api";
    // Screens show what they are built from; while searching, the matches are simply listed.
    const screensHere = !!opts.layer?.adds.includes("screen") && !query && !module;
    return (
      <section key={key} className="lv-col" aria-label={title}>
        <header>
          <span className="lv-title">{title}</span>
          <span className="cnt">{items.length}</span>
        </header>
        <p className="lv-hint">{hint}</p>
        <div className="lv-rows">
          {screensHere ? composed(items) : split ? byApp(items) : byModule(items)}
          {!items.length && <p className="lv-empty">{query || module || filtered ? "Nothing matches." : `No ${opts.layer?.label.toLowerCase()} parts yet.`}</p>}
        </div>
        {opts.layer && (
          <footer>
            {opts.layer.adds.map((t) => (
              <button key={t} type="button" className="lv-add edit-only" onClick={() => add(t)} title={`Add a ${TYPES[t].label.toLowerCase()} inside ${owner.name}`}>
                <Icon name="plus" size={11} /> {TYPES[t].label}
              </button>
            ))}
          </footer>
        )}
      </section>
    );
  };
  const els = (ids: string[]) => ids.flatMap((id) => elementById(project, id) ?? []);

  return (
    <ZoomBox key={owner.id} floor={0.62}>
      <div className="lv" ref={root}>
        {left.length > 0 && outside("left", left)}
        <section className={`lv-box tone-${TYPES[owner.type].tone}`} aria-label={`Inside ${owner.name}`}>
          <header className="lv-box-head">
            <Icon name="layers" size={12} />
            {owner.name} · {owner.id}
          </header>
          <div className="lv-layers">
            {layers.map((l, i) => {
              const items = shown.filter((e) => layerIndex(layers, e.type) === i);
              return [
                i > 0 && arrow(`a-${l.id}`),
                <div key={l.id} className={`lv-step${items.length ? "" : " empty"}`}>
                  {column(l.id, l.label, l.hint, items, { layer: l })}
                </div>,
              ];
            })}
          </div>
        </section>
        {right.length > 0 && outside("right", right)}
        <Connectors root={root} links={links} deps={[JSON.stringify(links), project, query, module]} />
      </div>
    </ZoomBox>
  );
}
