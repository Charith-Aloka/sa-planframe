import { useMemo, type ReactNode } from "react";
import { TYPES } from "../model/catalog";
import { folderTree, listedFile, planFileTargets, targetByHeader, type FileTarget, type FolderNode } from "../model/folderTree";
import { elementById } from "../model/paths";
import { scenarioById } from "../model/scenarios";
import { useFolderFiles } from "../storage/projects";
import { useStore } from "../store/useStore";
import { statusClass } from "./features/FeaturesSidebar";
import { Icon } from "./Icon";

/**
 * The Explorer's Files view: the project's folder as it is, every Markdown file in it, nested in its folders. A file
 * of the plan opens what it is (a part, a feature, a diagram, the security plan); any other note opens to read.
 */
export function FolderFiles({ query = "" }: { query?: string }) {
  const project = useStore((s) => s.project);
  const sel = useStore((s) => s.sel);
  const open = useStore((s) => s.openFolders);
  const viewId = useStore((s) => s.viewId);
  const source = useStore((s) => s.source);
  const disk = useFolderFiles((s) => s.files);
  const unreadList = useFolderFiles((s) => s.unread);
  const unread = useMemo(() => new Set(unreadList), [unreadList]);
  const targets = useMemo(() => planFileTargets(project), [project]);
  const onDisk = source ? disk : {};
  const tree = useMemo(() => folderTree([...new Set([...targets.keys(), ...Object.keys(onDisk).filter(listedFile)])].filter((path) => query.trim().toLowerCase().split(/\s+/).every((word) => path.toLowerCase().includes(word)))), [targets, onDisk, query]);
  const s = useStore.getState();

  const targetOf = (path: string): FileTarget | null => targets.get(path) ?? (onDisk[path] !== undefined ? targetByHeader(project, onDisk[path]) : null);
  const idOf = (t: FileTarget | null) => (t && "id" in t ? t.id : null);

  const openFile = (path: string, t: FileTarget | null) => {
    if (!t) return s.openFileDoc({ path, text: onDisk[path] ?? "" });
    if (t.kind === "view") return s.enterView(t.id);
    if (t.kind === "project") return s.inspect(null);
    if (t.kind === "security") return s.setActivity("security");
    if (t.kind === "threats") {
      s.setActivity("security");
      s.setSecPage("threats");
      return s.setThreatView("diagram");
    }
    if ("id" in t) s.inspect(t.id);
  };

  /** The mark before a file's name: its part's color, a feature's status, or what kind of file it is. */
  const mark = (path: string, t: FileTarget | null): ReactNode => {
    if (unread.has(path)) return <Icon name="warn" size={12} className="ff-warn" />;
    if (!t) return <Icon name="file" size={12} className="ff-note" />;
    if (t.kind === "element") {
      const el = elementById(project, t.id);
      return <span className={`sw tone-${el ? TYPES[el.type].tone : "ext"}`} />;
    }
    if (t.kind === "feature") {
      const f = project.features.find((x) => x.id === t.id);
      return <span className={`st-dot ${f ? statusClass(f.status) : ""}`} />;
    }
    if (t.kind === "scenario") return <span className="sw tone-biz" />;
    if (t.kind === "view") return <Icon name="canvas" size={12} />;
    if (t.kind === "security") return <Icon name="shield" size={12} />;
    if (t.kind === "threats") return <Icon name="policy" size={12} />;
    return <Icon name="file" size={12} />;
  };
  const says = (path: string, t: FileTarget | null): string => {
    if (unread.has(path)) return `${path}\nThe planner could not read this file: the AI section lists what is wrong with it.`;
    if (!t) return `${path}\nA note in the folder, not part of the plan. Click to read it.`;
    if (t.kind === "element") {
      const el = elementById(project, t.id);
      return el ? `${el.name} · ${TYPES[el.type].label} · ${el.id}` : path;
    }
    if (t.kind === "feature") return `${project.features.find((f) => f.id === t.id)?.name ?? path} · feature`;
    if (t.kind === "scenario") return `${scenarioById(project, t.id)?.name ?? path} · business scenario`;
    if (t.kind === "view") return `${path}\nA diagram's positions. Click to open the diagram.`;
    if (t.kind === "security") return "The security plan: keys, threats, checklist and accepted findings. Opens the Security section.";
    if (t.kind === "threats") return "The threat model diagram as drawn. Opens it in the Security section.";
    return path === "planner.json" ? "The project: its name, what it is, and its phases" : "The project's README, written by the planner";
  };

  const rows: ReactNode[] = [];
  const walk = (dir: FolderNode, depth: number) => {
    for (const d of dir.dirs) {
      const key = `files:${d.path}`;
      const isOpen = !!query.trim() || open.includes(key);
      rows.push(
        <div key={key} className={`row folder d${Math.min(depth, 5)}${isOpen ? "" : " closed"}`}>
          <button type="button" className="row-main" aria-expanded={isOpen} onClick={() => s.toggleFolder(key)} title={d.path}>
            <span className="car">
              <Icon name="caret" size={12} />
            </span>
            <span className="nm">{d.name}</span>
            <span className="cnt">{d.count}</span>
          </button>
        </div>,
      );
      if (isOpen) walk(d, depth + 1);
    }
    for (const name of dir.files) {
      const path = dir.path ? `${dir.path}/${name}` : name;
      const t = unread.has(path) ? null : targetOf(path);
      const id = idOf(t);
      const on = (id && (sel === id || (t?.kind === "view" && viewId === id))) || (t?.kind === "project" && sel === null && name === "README.md");
      rows.push(
        <button
          key={path}
          type="button"
          className={`row file ff-file d${Math.min(depth, 5)}${on ? " on" : ""}${t ? "" : " ff-other"}`}
          data-path={path}
          aria-current={on ? "true" : undefined}
          onClick={() => openFile(path, t)}
          title={says(path, t)}
        >
          {mark(path, t)}
          <span className="nm">{name}</span>
          {t?.kind === "view" && viewId === t.id && <span className="tag">open</span>}
        </button>,
      );
    }
  };
  walk(tree, 0);
  if (query.trim()) return rows.length ? <>{rows}</> : <p className="tree-empty" role="status">No matching files.</p>;
  rows.push(
    <div key=".planner" className={`row folder d0${open.includes("files:.planner") ? "" : " closed"}`}>
      <button type="button" className="row-main" aria-expanded={open.includes("files:.planner")} onClick={() => s.toggleFolder("files:.planner")}>
        <span className="car">
          <Icon name="caret" size={12} />
        </span>
        <span className="nm">.planner</span>
      </button>
    </div>,
  );
  if (open.includes("files:.planner")) {
    rows.push(
      <button
        key="sqlite"
        type="button"
        className="row file d1 muted"
        onClick={() =>
          s.showToast(
            source
              ? "The project's database: its details and every symbol, line and feature. It is rebuilt from the files on every save, so it is always current and safe to delete."
              : "The project's database. It is made when the project is saved to a folder (project menu › Save to a folder).",
          )
        }
      >
        <Icon name="db" size={12} />
        <span className="nm">index.sqlite</span>
      </button>,
    );
  }
  return <>{rows}</>;
}
