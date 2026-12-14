import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TYPES } from "../model/catalog";
import { nameOf } from "../model/queries";
import { scenariosOf } from "../model/scenarios";
import { openProjectFolder, leaveThen } from "../storage/projects";
import { currentView, useStore, type Activity } from "../store/useStore";
import { exportImage, exportable } from "./exportImage";
import { Icon, type IconName } from "./Icon";
import { MOD } from "./right/common";

// One box to do anything without hunting for its button: Ctrl+Shift+P lists every action, Ctrl+P every part and
// feature by name. Typing ">" in the parts list switches to actions, as in VS Code.

type Item = { id: string; label: string; hint?: string; icon: IconName; keys?: string; run: () => void; when?: boolean };

/** How well a text matches what was typed: letters in order, closer and earlier is better. -1 is no match. */
export function fuzzy(text: string, q: string): number {
  if (!q) return 0;
  const t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at >= 0) return at === 0 ? 1000 : 800 - at;
  let score = 0;
  let from = 0;
  for (const ch of q) {
    const i = t.indexOf(ch, from);
    if (i < 0) return -1;
    score += i === from ? 6 : 1;
    from = i + 1;
  }
  return score;
}

function useActions(): Item[] {
  const s = useStore.getState();
  const editing = useStore((st) => !st.viewOnly);
  const aiTools = useStore((st) => st.aiTools);
  const selection = useStore((st) => st.selection);
  const go = (a: Activity) => () => {
    if (useStore.getState().activity !== a) s.setActivity(a);
  };
  const toast = s.showToast;
  const image = (f: "png" | "svg") => () => {
    const st = useStore.getState();
    void exportImage(f, `${st.project.name} ${currentView(st).name}`).then((n) => toast(`Saved ${n}.`), (e: Error) => toast(e.message));
  };
  const items: Item[] = [
    { id: "explorer", label: "Go to Explorer", icon: "files", keys: `${MOD}+Shift+E`, run: go("explorer") },
    { id: "search", label: "Search the plan", icon: "search", keys: `${MOD}+Shift+F`, run: go("search") },
    { id: "overview", label: "Go to Overview", icon: "canvas", run: go("overview") },
    { id: "features", label: "Go to Features", icon: "feature", keys: `${MOD}+Shift+U`, run: go("features") },
    { id: "security", label: "Go to Security", icon: "shield", run: go("security") },
    { id: "build", label: "Go to Build", icon: "hammer", run: go("build") },
    { id: "ai", label: "Go to AI", icon: "sparkle", run: go("ai"), when: aiTools },
    { id: "markdown", label: "Go to Markdown", icon: "knowledge", run: go("markdown") },
    { id: 'settings', label: 'Open settings', icon: 'gear', keys: `${MOD}+,`, run: go('settings') },
    { id: "add", label: "Add a symbol…", icon: "grid", keys: "/", run: () => { go("explorer")(); s.setLibraryOpen(true); }, when: editing },
    { id: "feature", label: "New feature", icon: "feature", run: () => s.addFeature(), when: editing },
    { id: "scenario", label: "New business scenario", icon: "scenario", run: () => s.addScenario(), when: editing },
    { id: "arrange", label: "Arrange the diagram", icon: "grid", run: () => s.askArrange(), when: editing },
    { id: "fit", label: "Fit the diagram to the window", icon: "canvas", keys: "Shift+1", run: () => s.fitDiagram() },
    { id: "built", label: "Mark the selected boxes as built", icon: "check", run: () => s.setBuild(selection, "done"), when: editing && selection.length > 0 },
    { id: "right", label: "Show or hide the file view", icon: "files", keys: `${MOD}+Alt+B`, run: () => s.setRightOpen(!useStore.getState().rightOpen) },
    { id: "left", label: "Show or hide the side panel", icon: "files", keys: `${MOD}+B`, run: () => s.toggleSidebar() },
    { id: "focus", label: "Focus mode: hide both panels", icon: "eye", keys: `${MOD}+.`, run: () => s.toggleFocusMode() },
    { id: "map", label: "Show or hide the map of the diagram", icon: "grid", run: () => s.setMinimap(!useStore.getState().minimap) },
    { id: "snap", label: "Snap boxes to the grid, or not", icon: "grid", run: () => s.setSnap(!useStore.getState().snap) },
    { id: "png", label: "Export this diagram as a picture (PNG)", icon: "download", run: image("png"), when: !!exportable() },
    { id: "svg", label: "Export this diagram as a drawing (SVG)", icon: "download", run: image("svg"), when: !!exportable() },
    { id: "doc", label: "Architecture document: read, print or save", icon: "file", run: () => s.setDocOpen(true) },
    { id: "context", label: "Generate context for an AI coding tool", icon: "sparkle", run: () => { s.setRightOpen(true); s.setTab("context"); }, when: aiTools },
    { id: "light", label: "Theme: light", icon: "sun", run: () => s.setTheme("light") },
    { id: "dark", label: "Theme: dark", icon: "moon", run: () => s.setTheme("dark") },
    { id: "view", label: editing ? "Switch to View only" : "Switch to Edit", icon: editing ? "eye" : "edit", run: () => s.setViewOnly(editing) },
    { id: "new", label: "New project…", icon: "folderPlus", run: () => s.setProjectDialog("new") },
    { id: "samples", label: "Browse sample projects…", icon: "grid", run: () => s.setProjectDialog("samples") },
    { id: "code", label: "Plan existing code…", icon: "code", run: () => s.setProjectDialog("code") },
    { id: "open", label: "Open project folder…", icon: "folder", run: () => leaveThen(() => void openProjectFolder().catch((e: Error) => toast(e.message))) },
    { id: "undo", label: "Undo", icon: "undo", keys: `${MOD}+Z`, run: () => s.undo(), when: editing },
    { id: "redo", label: "Redo", icon: "redo", keys: `${MOD}+Y`, run: () => s.redo(), when: editing },
    { id: "keys", label: "Keyboard shortcuts", icon: "keyboard", keys: "?", run: () => s.setShortcutsOpen(true) },
  ];
  return items.filter((i) => i.when !== false);
}

export function CommandPalette() {
  const mode = useStore((s) => s.palette);
  return mode ? <Palette key={mode} start={mode} /> : null;
}

function Palette({ start }: { start: "actions" | "parts" }) {
  const project = useStore((s) => s.project);
  const actions = useActions();
  const [q, setQ] = useState(start === "actions" ? ">" : "");
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const close = () => useStore.getState().setPalette(null);
  const asActions = q.startsWith(">");
  const query = (asActions ? q.slice(1) : q).trim().toLowerCase();
  const results = useMemo((): Item[] => {
    if (asActions) {
      return actions
        .map((a) => ({ a, n: fuzzy(a.label, query) }))
        .filter((x) => x.n >= 0)
        .sort((x, y) => y.n - x.n)
        .map((x) => x.a)
        .slice(0, 40);
    }
    const parts: Item[] = [
      ...project.elements.map((e) => ({
        id: e.id, label: e.name, icon: e.type as IconName,
        hint: `${TYPES[e.type].label}${e.parent ? ` in ${nameOf(project, e.parent)}` : ""} · ${e.id}`,
        run: () => useStore.getState().showInExplorer(e.id),
      })),
      ...project.features.map((f) => ({ id: f.id, label: f.name, icon: "feature" as IconName, hint: `Feature · ${f.status} · ${f.id}`, run: () => useStore.getState().openFeature(f.id) })),
      ...scenariosOf(project).map((sc) => ({ id: sc.id, label: sc.name, icon: "scenario" as IconName, hint: `Business scenario · ${sc.features.length} features · ${sc.id}`, run: () => useStore.getState().openFeature(sc.id) })),
    ];
    return parts
      .map((x) => ({ x, n: Math.max(fuzzy(x.label, query), fuzzy(x.id, query) - 100) }))
      .filter((r) => r.n >= 0)
      .sort((a, b) => b.n - a.n || a.x.label.localeCompare(b.x.label))
      .map((r) => r.x)
      .slice(0, 60);
  }, [asActions, query, actions, project]);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => setAt(0), [q]);
  useEffect(() => {
    list.current?.querySelector(".cp-item.on")?.scrollIntoView({ block: "nearest" });
  }, [at]);
  const run = (i: Item | undefined) => {
    if (!i) return;
    close();
    i.run();
  };
  return (
    <div className="dialog-backdrop cp-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="cp" role="dialog" aria-modal="true" aria-label={asActions ? "Run an action" : "Go to a part or feature"}>
        <label className="cp-input">
          <Icon name={asActions ? "keyboard" : "search"} size={15} />
          <input
            ref={input}
            value={q}
            placeholder={asActions ? "Type an action" : "Type a part or feature name · > for actions"}
            aria-label={asActions ? "Action" : "Part or feature"}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setAt((n) => (n + (e.key === "ArrowDown" ? 1 : -1) + results.length) % Math.max(1, results.length));
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(results[at]);
              }
            }}
          />
          <kbd>Esc</kbd>
        </label>
        <div className="cp-list" ref={list} role="listbox">
          {results.map((r, i) => (
            <button key={r.id} type="button" role="option" aria-selected={i === at} className={`cp-item${i === at ? " on" : ""}`} onMouseMove={() => setAt(i)} onClick={() => run(r)}>
              <Icon name={r.icon} size={15} />
              <span className="cp-label">{highlight(r.label, query)}</span>
              {r.hint && <span className="cp-hint">{r.hint}</span>}
              {r.keys && <kbd>{r.keys}</kbd>}
            </button>
          ))}
          {!results.length && <p className="cp-none">Nothing matches.</p>}
        </div>
      </div>
    </div>
  );
}

/** The typed letters in a result, in bold. */
function highlight(text: string, q: string): ReactNode {
  if (!q) return text;
  const at = text.toLowerCase().indexOf(q);
  if (at >= 0) return [text.slice(0, at), <b key="m">{text.slice(at, at + q.length)}</b>, text.slice(at + q.length)];
  return text;
}
