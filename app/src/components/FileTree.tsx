import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildOf, isBuildable } from "../model/build";
import { canHaveInner, plural, TOP_FOLDERS, TYPES } from "../model/catalog";
import { foldersForSelection, matchingParts } from "../model/explorer";
import { innerViewOf } from "../model/queries";
import { scenariosOf } from "../model/scenarios";
import { hasSecurity } from "../model/security";
import type { PlanElement } from "../model/types";
import { useStore } from "../store/useStore";
import { statusClass } from "./features/FeaturesSidebar";
import { FolderFiles } from "./FolderFiles";
import { Icon } from "./Icon";

const GROUP_NAMES: Record<string, string> = {
  actors: "People", apps: "Apps", services: "Services", data: "Data", messaging: "Messaging", external: "Outside systems", infra: "Infrastructure",
  ops: "Operations", security: "Security parts", ai: "AI and analytics", devices: "Devices", business: "Business", code: "Code", notes: "Notes",
};

/** Names follows ownership at every depth; Files follows the saved folder structure. */
export function FileTree() {
  const project = useStore((s) => s.project);
  const sel = useStore((s) => s.sel);
  const viewId = useStore((s) => s.viewId);
  const open = useStore((s) => s.openFolders);
  const names = useStore((s) => s.treeNames);
  const viewOnly = useStore((s) => s.viewOnly);
  const [query, setQuery] = useState("");
  const tree = useRef<HTMLDivElement>(null);
  const a = useStore.getState();
  const matches = useMemo(() => matchingParts(project, query), [project, query]);
  const children = useMemo(() => {
    const out = new Map<string, PlanElement[]>();
    for (const e of project.elements) { const key = e.parent ?? ""; out.set(key, [...(out.get(key) ?? []), e]); }
    return out;
  }, [project.elements]);
  const matching = (text: string) => query.trim().toLowerCase().split(/\s+/).every((word) => text.toLowerCase().includes(word));
  useEffect(() => {
    tree.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [sel, names]);
  const inspect = (id: string | null) => a.inspect(id);
  const reveal = () => {
    setQuery("");
    if (sel) useStore.setState({ openFolders: [...new Set([...open, ...foldersForSelection(project, sel)])] });
    requestAnimationFrame(() => tree.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" }));
  };
  const folder = (key: string, label: string, count: number) => {
    const expanded = !!query.trim() || open.includes(key);
    return <div key={`folder:${key}`} className={`row folder d0${expanded ? "" : " closed"}`}>
      <button type="button" className="row-main" aria-expanded={expanded} onClick={() => a.toggleFolder(key)}>
        <span className="car"><Icon name="caret" size={12} /></span><span className="nm">{label}</span><span className="cnt">{count}</span>
      </button>
      {key === "features" && <button type="button" className="row-add edit-only" aria-label="New feature" title="New feature" onClick={() => a.addFeature()}><Icon name="plus" size={12} /></button>}
    </div>;
  };
  const openInside = (e: PlanElement) => {
    if (e.type === "usecase") return a.openUseCase(e.id);
    const inner = innerViewOf(project, e.id);
    if (inner) a.enterView(inner.id);
    else if (canHaveInner(e.type) && !viewOnly) a.createInnerView(e.id);
    else inspect(e.id);
  };
  const rows: ReactNode[] = [];
  const seen = new Set<string>();
  const part = (e: PlanElement, depth: number) => {
    if (seen.has(e.id) || (matches && !matches.has(e.id))) return;
    seen.add(e.id);
    const kids = children.get(e.id) ?? [];
    const expanded = !!query.trim() || open.includes(`inner:${e.id}`);
    const inner = innerViewOf(project, e.id);
    const canOpen = !!inner || e.type === "usecase" || (!viewOnly && canHaveInner(e.type));
    const status = isBuildable(e.type) ? buildOf(e) : "planned";
    rows.push(<div key={`part:${e.id}`} className={`row part${sel === e.id ? " on" : ""}`} style={{ paddingLeft: 4 + Math.min(depth, 8) * 16 }}>
      {kids.length ? <button type="button" className={`part-car${expanded ? "" : " closed"}`} aria-expanded={expanded} aria-label={`${expanded ? "Hide" : "Show"} the parts inside ${e.name}`} onClick={() => a.toggleFolder(`inner:${e.id}`)}><Icon name="caret" size={11} /></button> : <span className="part-car none" />}
      <button type="button" className="part-main" aria-current={sel === e.id ? "true" : undefined} data-part={e.id} title={`${e.name} · ${TYPES[e.type].label} · ${e.id}${canOpen ? " · Open inside with the arrow or double-click" : ""}`}
        onClick={() => inspect(e.id)} onDoubleClick={() => openInside(e)} onKeyDown={(ev) => {
          if (ev.key === "ArrowRight" && kids.length && !expanded) { ev.preventDefault(); ev.stopPropagation(); a.toggleFolder(`inner:${e.id}`); }
          if (ev.key === "ArrowLeft") { ev.preventDefault(); ev.stopPropagation(); if (expanded && kids.length) a.toggleFolder(`inner:${e.id}`); else if (e.parent) inspect(e.parent); }
        }}>
        <span className={`part-ic tone-${TYPES[e.type].tone}`}><Icon name={e.type} size={12} /></span><span className="nm">{e.name}</span>
        {status === "done" && <Icon name="check" size={11} className="part-built" />}{status === "building" && <span className="part-building" aria-label="being built" />}
        {kids.length > 0 && <span className="cnt">{kids.length}</span>}
      </button>
      {canOpen && <button type="button" className="tree-inside icon-btn" title={e.type === "usecase" ? "Open use-case flow" : inner ? "Open inner view" : "Create inner view"} aria-label={`Open inside ${e.name}`} onClick={() => openInside(e)}><Icon name="layers" size={12} /></button>}
    </div>);
    if (expanded) for (const child of kids) part(child, depth + 1);
  };
  rows.push(<button key="project:details" type="button" className={`row file d0${sel === null ? " on" : ""}`} aria-current={sel === null ? "true" : undefined} onClick={() => inspect(null)}><Icon name="file" size={12} /><span className="nm">Project details</span></button>);
  for (const category of TOP_FOLDERS) {
    if (category === "features") continue;
    const items = (children.get("") ?? []).filter((e) => TYPES[e.type].folder === category && (!matches || matches.has(e.id)));
    if (!items.length) continue;
    rows.push(folder(category, GROUP_NAMES[category] ?? category, items.length));
    if (query.trim() || open.includes(category)) items.forEach((e) => part(e, 0));
  }
  const orphans = project.elements.filter((e) => e.parent && !project.elements.some((p) => p.id === e.parent));
  if (orphans.length) { rows.push(folder("unassigned", "Unassigned parts", orphans.length)); if (query.trim() || open.includes("unassigned")) orphans.forEach((e) => part(e, 0)); }
  const scenarios = scenariosOf(project).filter((s) => matching(`${s.name} ${s.id} ${s.slug}`));
  if (scenarios.length) {
    rows.push(folder("scenarios", "Business scenarios", scenarios.length));
    if (query.trim() || open.includes("scenarios")) for (const s of scenarios) rows.push(<button key={`scenario:${s.id}`} type="button" className={`row file d1${sel === s.id ? " on" : ""}`} aria-current={sel === s.id ? "true" : undefined} onClick={() => inspect(s.id)}><Icon name="scenario" size={12} /><span className="nm">{s.name}</span></button>);
  }
  const features = project.features.filter((f) => matching(`${f.name} ${f.id} ${f.slug} ${f.status}`));
  if (features.length || !query.trim()) {
    rows.push(folder("features", "Features", features.length));
    if (query.trim() || open.includes("features")) for (const f of features) rows.push(<button key={`feature:${f.id}`} type="button" className={`row file d1${sel === f.id ? " on" : ""}`} aria-current={sel === f.id ? "true" : undefined} onClick={() => inspect(f.id)}><span className={`st-dot ${statusClass(f.status)}`} /><span className="nm">{f.name}</span><span className="fid-small">{f.id.replace(/^FEAT-/, "")}</span></button>);
  }
  const diagrams = project.views.filter((v) => !v.owner && matching(v.name));
  if (diagrams.length) {
    rows.push(folder("views", "Diagrams", diagrams.length));
    if (query.trim() || open.includes("views")) diagrams.forEach((v) => rows.push(<button key={`view:${v.id}`} type="button" className="row file d1 muted" onClick={() => a.enterView(v.id)}><Icon name="canvas" size={12} /><span className="nm">{v.name}</span>{viewId === v.id && <span className="tag">open</span>}</button>));
  }
  if (hasSecurity(project.security) && matching("Security plan")) rows.push(<button key="security:plan" type="button" className="row file d0" onClick={() => a.openSecurity("checks")}><Icon name="shield" size={12} /><span className="nm">Security plan</span></button>);
  return <aside className="pane-left side-panel explorer-side" aria-label="Project files">
    <div className="side-head"><span>Explorer</span><div className="seg tree-mode" role="radiogroup" aria-label="Show"><button type="button" role="radio" aria-checked={names} className={names ? "on" : ""} onClick={() => a.setTreeNames(true)}>Names</button><button type="button" role="radio" aria-checked={!names} className={names ? "" : "on"} onClick={() => a.setTreeNames(false)}>Files</button></div></div>
    <div className="explorer-tools"><label className="search"><Icon name="search" size={12} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter Explorer" placeholder={names ? "Find a part, feature or ID" : "Find a file or path"} /></label>
      <div className="tree-actions"><button type="button" className="link-btn" disabled={!sel} onClick={reveal}>Reveal selection</button><button type="button" className="link-btn" onClick={() => { setQuery(""); useStore.setState({ openFolders: [] }); }}>Collapse all</button></div>
    </div>
    <div className="proj" title={project.name}>{project.name}<small>{plural("part", project.elements.length)}</small></div>
    <div className="tree" ref={tree}>{names ? rows : <FolderFiles query={query} />}{names && query.trim() && rows.length === 1 && <p className="tree-empty" role="status">No matching parts, features or diagrams.</p>}</div>
  </aside>;
}
