import { buildCount } from "../../model/build";
import { PROJECT_KINDS } from "../../model/project";
import { scenariosOf } from "../../model/scenarios";
import { canUseFolders } from "../../storage/folder";
import { INDEX_FILE } from "../../storage/sqliteIndex";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { SizeSelect } from "../projects/SizeSelect";
import { FileHead } from "./common";

/** The project itself: its details (kept in planner.json and the SQLite index), where it is saved, and what it holds. */
export function ProjectFile() {
  const project = useStore((s) => s.project);
  const aiTools = useStore((s) => s.aiTools);
  const source = useStore((s) => s.source);
  const { updateProjectInfo, setProjectDialog } = useStore.getState();
  const editing = useEditing();
  const info = project.info ?? { description: "", kind: "", stack: "", created: "" };
  const inProgress = project.features.filter((f) => f.status === "In progress").length;
  const counts: [string, string][] = [
    ["elements", String(project.elements.length)],
    ["relations", String(project.relations.length)],
    ["features", `${project.features.length}, ${inProgress} in progress`],
    ...(scenariosOf(project).length ? [["scenarios", String(scenariosOf(project).length)] as [string, string]] : []),
    ["built", (() => {
      const c = buildCount(project.elements);
      return `${c.done} of ${c.total} parts, ${c.building} being built`;
    })()],
    ["views", String(project.views.length)],
  ];
  const kinds = info.kind && !PROJECT_KINDS.includes(info.kind as (typeof PROJECT_KINDS)[number]) ? [info.kind, ...PROJECT_KINDS] : PROJECT_KINDS;

  return (
    <div className="fileview">
      <FileHead tone="gate" icon="file" label="Project" id="planner.json" />
      <input className="ftitle" value={project.name} readOnly={!editing} onChange={(e) => updateProjectInfo({ name: e.target.value })} aria-label="Project name" />
      <textarea
        className="pf-desc"
        rows={3}
        value={info.description}
        readOnly={!editing}
        placeholder={editing ? `What it is: who uses it and what for.${aiTools ? " An AI reads this first." : ""}` : "No description."}
        onChange={(e) => updateProjectInfo({ description: e.target.value })}
        aria-label="What it is"
      />
      <section className="props" aria-label="Project details">
        <div className="prop">
          <span className="pk static">kind</span>
          <select className="pv pf-kind" value={info.kind} disabled={!editing} onChange={(e) => updateProjectInfo({ kind: e.target.value })} aria-label="Kind of system">
            <option value="">Not set</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div className="prop">
          <span className="pk static">size</span>
          <SizeSelect className="pv pf-kind" value={info.size ?? ""} disabled={!editing} empty="Not set: planned as small" onChange={(size) => updateProjectInfo({ size })} />
        </div>
        <div className="prop">
          <span className="pk static">stack</span>
          <input className="pv" value={info.stack} readOnly={!editing} placeholder={editing ? "Main technologies" : "Not set"} onChange={(e) => updateProjectInfo({ stack: e.target.value })} aria-label="Main technologies" />
        </div>
        {info.created && (
          <div className="prop">
            <span className="pk static">created</span>
            <span className="pv static">{info.created}</span>
          </div>
        )}
        <div className="prop">
          <span className="pk static">folder</span>
          {source ? (
            <span className="pv static mono">
              <Icon name="folder" size={12} /> {source.folder}
            </span>
          ) : (
            <span className="pv static">
              Kept in this window only.{" "}
              {canUseFolders() && (
                <button type="button" className="link-btn" onClick={() => setProjectDialog("save")}>
                  Save to a folder
                </button>
              )}
            </span>
          )}
        </div>
        <div className="prop">
          <span className="pk static">code</span>
          <input
            className="pv mono"
            value={info.code ?? ""}
            readOnly={!editing}
            placeholder={editing ? "Where its code is, e.g. .. for the folder above" : "Not linked to code"}
            title="Where the code is, seen from the project's folder. Once set, the folder gets AGENTS.md for a coding agent."
            onChange={(e) => updateProjectInfo({ code: e.target.value })}
            aria-label="Where the code is"
          />
        </div>
        <div className="prop">
          <span className="pk static">database</span>
          <span className="pv static mono">{source ? INDEX_FILE : "made when it is saved to a folder"}</span>
        </div>
        {counts.map(([k, v]) => (
          <div className="prop" key={k}>
            <span className="pk static">{k}</span>
            <span className="pv static">{v}</span>
          </div>
        ))}
      </section>
      <section className="block">
        <h5>How to use it</h5>
        <ul className="tips">
          <li>Add symbols from the toolbar. Each one gets its own Markdown file.</li>
          <li>Drag from a symbol's right edge to another symbol to connect them. Click the line to set its kind.</li>
          <li>Pick a feature in the file tree to light up the path it takes.</li>
          <li>Double-click a service to go inside it. Press Esc to come back up.</li>
          <li>Open Context to see the Markdown an AI coding tool would receive.</li>
          <li>The project's name in the top bar opens its menu: a new project, another folder, or a recent one.</li>
        </ul>
      </section>
    </div>
  );
}
