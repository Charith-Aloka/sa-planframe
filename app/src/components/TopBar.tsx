import { useEffect } from "react";
import { viewFile } from "../model/paths";
import { exportImage, exportable } from "./exportImage";
import { currentView, useStore } from "../store/useStore";
import { Icon } from "./Icon";
import { ProjectMenu, SaveStatus } from "./projects/ProjectMenu";
import { MOD } from "./right/common";
import { go, placeLabel, startHistory, useHistoryNav } from "../store/history";
import { useDropdown } from "./useDropdown";

/**
 * Back and forward, as in a browser: to the places visited in this window (a section, a diagram or the inside of a
 * symbol, a use case, a Security page), with what was selected there. Alt+← and Alt+→, and the mouse's side buttons.
 */
function NavButtons() {
  const { back, forward } = useHistoryNav();
  useEffect(() => {
    startHistory();
    // The mouse's back and forward buttons (the browser would otherwise act on them itself).
    const side = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (e.type === "mouseup") go(e.button === 3 ? -1 : 1);
    };
    window.addEventListener("mousedown", side);
    window.addEventListener("mouseup", side);
    return () => {
      window.removeEventListener("mousedown", side);
      window.removeEventListener("mouseup", side);
    };
  }, []);
  return (
    <div className="tb-nav" role="group" aria-label="Back and forward">
      <button type="button" className="icon-btn big" disabled={!back} title={back ? `Back to ${placeLabel(back)} (Alt+←)` : "Back (Alt+←): nowhere yet"} aria-label="Back" onClick={() => go(-1)}>
        <Icon name="back" size={16} />
      </button>
      <button type="button" className="icon-btn big" disabled={!forward} title={forward ? `Forward to ${placeLabel(forward)} (Alt+→)` : "Forward (Alt+→)"} aria-label="Forward" onClick={() => go(1)}>
        <Icon name="forward" size={16} />
      </button>
    </div>
  );
}

export function TopBar() {
  const project = useStore((s) => s.project);
  const viewOnly = useStore((s) => s.viewOnly);
  const markdown = useStore((s) => s.activity === "markdown");
  const setViewOnly = useStore((s) => s.setViewOnly);
  const view = useStore(currentView);
  const location = useStore((s) => placeLabel(s));
  const { undo, redo } = useStore.getState();
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);

  return (
    <header className="topbar" aria-label="Project toolbar">
      <div className="tb-identity">
        <div className="brand" title="SA Planframe">
          <Icon name="logo" size={22} className="logo" />
          <span>SA <span className="brand-planner">Planframe</span></span>
        </div>
        <NavButtons />
        <div className="tb-proj">
          <ProjectMenu />
          <span className="tb-location" title={`${location}\n${viewFile(project, view)}`}>{location}</span>
        </div>
      </div>
      <SaveStatus />
      <div className="tb-edit" role="group" aria-label="Editing controls">
        <div className="seg mode-seg" role="radiogroup" aria-label="Mode">
          <button type="button" role="radio" aria-checked={!viewOnly} className={viewOnly ? "" : "on"} title="Edit: draw, write and change the project" onClick={() => viewOnly && setViewOnly(false)}>
            <Icon name="edit" size={13} /> Edit
          </button>
          <button type="button" role="radio" aria-checked={viewOnly} className={viewOnly ? "on" : ""} title="View only: look around, open and select; nothing can change by mistake" onClick={() => !viewOnly && setViewOnly(true)}>
            <Icon name="eye" size={13} /> View only
          </button>
        </div>
        {!viewOnly && !markdown && (
          <div className="tb-history" role="group" aria-label="Undo and redo">
            <button type="button" className="icon-btn big" title={`Undo (${MOD}+Z)`} aria-label="Undo" disabled={!canUndo} onClick={undo}>
              <Icon name="undo" size={16} />
            </button>
            <button type="button" className="icon-btn big" title={`Redo (${MOD}+Y)`} aria-label="Redo" disabled={!canRedo} onClick={redo}>
              <Icon name="redo" size={16} />
            </button>
          </div>
        )}
      </div>
      <div className="tb-actions">
        <ViewMenu />
        <ExportMenu />
      </div>
    </header>
  );
}

/** Less frequent display controls have one labeled home instead of a row of unexplained icons. */
function ViewMenu() {
  const menu = useDropdown();
  const theme = useStore((s) => s.theme);
  const rightOpen = useStore((s) => s.rightOpen);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const viewOnly = useStore((s) => s.viewOnly);
  const canUndo = useStore((s) => !!s.past.length);
  const canRedo = useStore((s) => !!s.future.length);
  const actions = useStore.getState();
  const act = (run: () => void) => () => { menu.setOpen(false); menu.trigger.current?.focus(); run(); };
  return (
    <div className="view-pick" ref={menu.root}>
      <button ref={menu.trigger} type="button" className="btn ghost tb-view" aria-haspopup="menu" aria-expanded={menu.open} aria-controls="view-options-menu" onClick={menu.toggle} onKeyDown={menu.onTriggerKeyDown}>
        <Icon name="eye" size={15} /> View <Icon name="caret" size={10} />
      </button>
      {menu.open && <div className="theme-menu view-menu" id="view-options-menu" role="menu" aria-label="View options">
        <div className="theme-menu-head">Workspace</div>
        <button type="button" role="menuitemcheckbox" aria-checked={sidebarOpen} onClick={act(() => actions.toggleSidebar())}><Icon name="files" size={15} /><span>Side panel</span><kbd>{MOD}+B</kbd>{sidebarOpen && <Icon name="check" size={13} />}</button>
        <button type="button" role="menuitemcheckbox" aria-checked={rightOpen} onClick={act(() => actions.setRightOpen(!rightOpen))}><Icon name="file" size={15} /><span>Details and context</span><kbd>{MOD}+Alt+B</kbd>{rightOpen && <Icon name="check" size={13} />}</button>
        <button type="button" role="menuitem" onClick={act(actions.toggleFocusMode)}><Icon name="canvas" size={15} /><span>Focus mode</span><kbd>{MOD}+.</kbd></button>
        <div className="theme-menu-head">Theme</div>
        {([['system', 'monitor', 'System'], ['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']] as const).map(([value, icon, label]) => <button key={value} type="button" role="menuitemradio" aria-checked={theme === value} onClick={act(() => actions.setTheme(value))}><Icon name={icon} size={15} /><span>{label}</span>{theme === value && <Icon name="check" size={13} />}</button>)}
        {!viewOnly && <div className="tb-menu-history">
          <div className="theme-menu-head">Editing</div>
          <button type="button" role="menuitem" disabled={!canUndo} onClick={act(actions.undo)}><Icon name="undo" size={15} /><span>Undo</span><kbd>{MOD}+Z</kbd></button>
          <button type="button" role="menuitem" disabled={!canRedo} onClick={act(actions.redo)}><Icon name="redo" size={15} /><span>Redo</span><kbd>{MOD}+Y</kbd></button>
        </div>}
        <div className="pm-sep" />
        <button type="button" role="menuitem" onClick={act(() => actions.setShortcutsOpen(true))}><Icon name="keyboard" size={15} /><span>Keyboard shortcuts</span><kbd>?</kbd></button>
      </div>}
    </div>
  );
}

/** Share a diagram image or the whole architecture document. */
function ExportMenu() {
  const menu = useDropdown();
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const toast = useStore.getState().showToast;
  const image = (format: "png" | "svg") => async () => {
    menu.setOpen(false);
    menu.trigger.current?.focus();
    try {
      const name = await exportImage(format, `${project.name} ${view.name}`);
      toast(`Saved ${name}.`);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const canImage = menu.open && !!exportable();
  return (
    <div className="export-pick" ref={menu.root}>
      <button ref={menu.trigger} type="button" className="btn primary" aria-haspopup="menu" aria-expanded={menu.open} aria-controls="export-menu" onClick={menu.toggle} onKeyDown={menu.onTriggerKeyDown}>
        <Icon name="download" size={14} />
        <span>Export</span>
        <Icon name="caret" size={11} />
      </button>
      {menu.open && (
        <div className="theme-menu export-menu" id="export-menu" role="menu" aria-label="Export">
          <div className="theme-menu-head">This diagram</div>
          <button type="button" role="menuitem" disabled={!canImage} onClick={image("png")}>
            <Icon name="canvas" size={15} />
            <span className="theme-label">
              <b>Picture (PNG)</b>
              <span>The whole diagram, for documents and slides</span>
            </span>
          </button>
          <button type="button" role="menuitem" disabled={!canImage} onClick={image("svg")}>
            <Icon name="canvas" size={15} />
            <span className="theme-label">
              <b>Drawing (SVG)</b>
              <span>Sharp at any size, for the web and wikis</span>
            </span>
          </button>
          <div className="theme-menu-head">The whole plan</div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              menu.setOpen(false);
              menu.trigger.current?.focus();
              useStore.getState().setDocOpen(true);
            }}
          >
            <Icon name="file" size={15} />
            <span className="theme-label">
              <b>Architecture document</b>
              <span>Every part, table, feature, API and risk: read, print, PDF or Markdown</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
