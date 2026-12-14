import { useEffect } from "react";
import { go } from "../store/history";
import { useReactFlow } from "@xyflow/react";
import { insideKind } from "../model/layers";
import { elementById } from "../model/paths";
import { innerViewOf } from "../model/queries";
import { currentView, featureOnDiagram, lensOf, restingSel, showsDiagram, useStore } from "../store/useStore";
import { Icon } from "./Icon";
import { MOD } from "./right/common";
import { saveManually } from "../storage/projects";

function isTyping() {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Keyboard shortcuts for the whole app. Renders nothing. */
export function Shortcuts() {
  const rf = useReactFlow();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Sections of the activity bar, as in VS Code. These work even while typing in a field.
      const openSection = (activity: "explorer" | "search" | "features") => {
        e.preventDefault();
        if (s.activity !== activity) s.setActivity(activity);
        else useStore.setState({ sidebarOpen: true, featureEdit: null, featureEditFrom: null });
        if (activity === "search") setTimeout(() => document.getElementById("file-search")?.focus(), 0);
      };
      // Back and forward, as in a browser. These work even while typing in a field.
      if (e.altKey && !mod && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        return go(e.key === "ArrowLeft" ? -1 : 1);
      }
      if (mod && e.shiftKey && key === "e") return openSection("explorer");
      if (mod && e.shiftKey && key === "f") return openSection("search");
      if (mod && e.shiftKey && key === "u") return openSection("features");
      if (mod && !e.shiftKey && !e.altKey && key === ',') {
        e.preventDefault();
        if (s.activity !== 'settings') s.setActivity('settings');
        return;
      }
      // Reading uses the browser's Find; the Markdown editor keeps CodeMirror's own Find.
      if (mod && !e.shiftKey && key === "f" && s.activity === "markdown") return;
      if (mod && (key === "k" || key === "f") && !(s.activity === "markdown" && isTyping())) return openSection("search");
      // The command palette: every action, or any part by name.
      if (mod && e.shiftKey && key === "p") {
        e.preventDefault();
        return s.setPalette(s.palette === "actions" ? null : "actions");
      }
      if (mod && !e.shiftKey && !e.altKey && key === "p") {
        e.preventDefault();
        return s.setPalette(s.palette === "parts" ? null : "parts");
      }
      if (mod && e.altKey && key === "b") {
        e.preventDefault();
        return s.setRightOpen(!s.rightOpen);
      }
      if (mod && key === ".") {
        e.preventDefault();
        return s.toggleFocusMode();
      }
      if (mod && key === "b") {
        if (s.activity === "markdown" && document.activeElement?.closest(".mw-rich-body")) return;
        e.preventDefault();
        s.toggleSidebar();
        return;
      }
      if (mod && key === "s") {
        e.preventDefault();
        if (s.activity === "markdown") { window.dispatchEvent(new Event("planner:save-markdown")); return; }
        void saveManually();
        return;
      }
      // Esc in a text box leaves the box (and finishes picking a feature's symbols, if that is on).
      if (e.key === "Escape" && isTyping() && !s.libraryOpen && !s.shortcutsOpen && !s.pendingDelete) {
        (document.activeElement as HTMLElement | null)?.blur();
        if (s.featureEdit) s.setFeatureEdit(null);
        return;
      }
      // Open dialogs and panels handle their own keys; fields keep native editing keys.
      if (s.libraryOpen || s.shortcutsOpen || s.pendingDelete || document.querySelector('[aria-modal="true"]') || isTyping()) return;

      const view = currentView(s);
      const run = (action: () => void) => {
        e.preventDefault();
        action();
      };

      // View only: keys that would change the project only say so, before any question such as "Delete this?".
      const changes =
        e.key === "Delete" || e.key === "Backspace" || e.key === "F2" ||
        (mod && ["x", "v", "d", "g", "z", "y"].includes(key)) || (!mod && !!ARROWS[e.key] && s.selection.length > 0);
      if (s.viewOnly && changes && showsDiagram(s)) return run(() => s.showToast("View only. Switch to Edit in the top bar to change the project."));

      if (s.activity === "markdown" && mod && ["z", "y"].includes(key)) return;
      if (mod && key === "z" && !e.shiftKey) return run(s.undo);
      if (mod && (key === "y" || (key === "z" && e.shiftKey))) return run(s.redo);
      // The Features and AI sections are pages, not the diagram: the diagram's shortcuts stay off there,
      // unless Features is showing one of its features on the diagram.
      if (!showsDiagram(s)) {
        if (!mod && e.key === "?") run(() => s.setShortcutsOpen(true));
        // The Security section's zone diagram: Esc lets go of the selected box or line.
        if (e.key === "Escape" && s.activity === "security" && s.sel) run(() => s.select(null, true));
        return;
      }
      // The Hand and Select tools work in every view of the diagram.
      if (!mod && !e.shiftKey && !e.altKey && key === "h") return run(() => s.setTool("hand"));
      if (!mod && !e.shiftKey && !e.altKey && key === "v") return run(() => s.setTool("select"));
      // The Overview is for looking: Esc lets go of the selected box, then goes back up; changes are made in Explorer.
      if (s.activity === "overview") {
        if (!mod && e.key === "?") return run(() => s.setShortcutsOpen(true));
        if (e.key === "Escape") {
          if (s.sel && s.sel !== restingSel(s)) return run(() => s.select(restingSel(s), true));
          if (view.owner) return run(s.goUp);
        }
        return;
      }
      // A use case's page: Esc goes back up to its service.
      if (s.useCase) {
        if (!mod && e.key === "?") return run(() => s.setShortcutsOpen(true));
        if (e.key === "F2") return run(s.requestRename);
        if (e.key === "Escape") return run(s.closeUseCase);
        return;
      }
      // The Sequence and API tabs are built from the plan, not drawn: the canvas keys stay off there.
      // Deleting happens in the Architecture view or with the Delete button of the file on the right.
      if (lensOf(s) !== "architecture") {
        if (!mod && e.key === "?") return run(() => s.setShortcutsOpen(true));
        if (e.key === "F2") return run(s.requestRename);
        // In the Features section Esc brings its feature back rather than clearing it.
        if (e.key === "Escape" && s.sel && !(featureOnDiagram(s) && s.sel === s.shownFeature)) return run(() => s.select(null, true));
        return;
      }
      // Inside a service (layers) or a database (ER diagram) the parts are listed, not drawn.
      const owner = view.owner ? elementById(s.project, view.owner) : undefined;
      // A database is its ER diagram or its classic drawing, both built from its tables: the same keys for both.
      if (owner && insideKind(owner.type) !== "canvas" && (s.innerLayout === "auto" || insideKind(owner.type) === "erd") && !s.featureEdit) {
        if (!mod && e.key === "?") return run(() => s.setShortcutsOpen(true));
        if (e.key === "Delete" || e.key === "Backspace") return run(s.askDelete);
        if (e.key === "F2") return run(s.requestRename);
        if (e.key === "Enter") {
          const el = s.sel ? elementById(s.project, s.sel) : undefined;
          if (el?.type === "usecase") run(() => s.openUseCase(el.id));
          return;
        }
        if (e.key === "Escape") {
          const somethingSelected = !!s.sel && s.sel !== restingSel(s);
          return run(() => (somethingSelected ? s.select(restingSel(s), true) : s.goUp()));
        }
        return;
      }

      if (mod) {
        // Leave normal copy/cut alone when the user has selected page text, e.g. in the Context tab.
        if ((key === "c" || key === "x") && window.getSelection()?.toString()) return;
        if (key === "c") return run(s.copySelection);
        if (key === "x") return run(s.cutSelection);
        if (key === "v") return run(s.paste);
        if (key === "d") return run(s.duplicateSelection);
        if (key === "a") return run(s.selectAll);
        if (key === "g" && e.shiftKey) {
          return run(() => {
            const box = view.frames.find((f) => f.tone === "group" && (f.id === s.sel || (s.selection.length === 1 && f.members?.includes(s.selection[0]))));
            if (box) s.askDeleteGroup(box.id);
            else s.showToast("Select a box (or a symbol in one) first.");
          });
        }
        if (key === "g") return run(s.groupSelection);
        if (key === "=" || key === "+") return run(() => rf.zoomIn({ duration: 150 }));
        if (key === "-") return run(() => rf.zoomOut({ duration: 150 }));
        if (key === "0") return run(() => rf.zoomTo(1, { duration: 150 }));
        return;
      }

      if (e.shiftKey && e.code === "Digit1") return run(() => rf.fitView({ padding: 0.12, duration: 200 }));
      if (e.key === "?") return run(() => s.setShortcutsOpen(true));
      if (e.key === "/") return run(() => s.setLibraryOpen(true));
      if ((e.key === "Delete" || e.key === "Backspace") && s.featureEdit) {
        return run(() => s.showToast("While editing a feature, click a symbol to take it out. Press Esc when you are done."));
      }
      if (e.key === "Delete" || e.key === "Backspace") return run(s.askDelete);
      if (e.key === "F2") return run(s.requestRename);

      if (e.key === "Enter") {
        // Only from the canvas or page, so Enter still presses a focused button.
        const onButton = (document.activeElement as HTMLElement | null)?.closest("button, a, [role=menuitem]");
        const inner = s.sel ? innerViewOf(s.project, s.sel) : undefined;
        if (!onButton && inner) run(() => s.enterView(inner.id));
        return;
      }

      if (e.key === "Escape" && s.featureEdit) return run(() => s.setFeatureEdit(null));
      if (e.key === "Escape") {
        // First Esc clears the selection; the next one goes back up out of an inner view.
        const somethingSelected = s.selection.length > 0 || (!!s.sel && s.sel !== restingSel(s));
        return run(() => (somethingSelected ? s.select(restingSel(s)) : s.goUp()));
      }

      const arrow = ARROWS[e.key];
      const groupSelected = !!s.sel && view.frames.some((f) => f.id === s.sel && f.tone === "group");
      if (arrow && (s.selection.length || groupSelected)) {
        const step = e.shiftKey ? 1 : 10;
        return run(() => s.nudge(arrow[0] * step, arrow[1] * step));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rf]);

  return null;
}

export const SHORTCUT_GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: "Edit",
    rows: [
      ["Undo", `${MOD}+Z`], ["Redo", `${MOD}+Y  or  ${MOD}+Shift+Z`], ["Delete", "Delete  or  Backspace"],
      ["Copy / Cut / Paste", `${MOD}+C / ${MOD}+X / ${MOD}+V`], ["Duplicate", `${MOD}+D`], ["Rename", "F2"],
      ["Put selected in a box", `${MOD}+G`], ["Delete the box, keep the symbols", `${MOD}+Shift+G`],
    ],
  },
  {
    title: "Select and move",
    rows: [
      ["Hand tool: drag to move around", "H"], ["Select tool: drag to select an area", "V"], ["Select an area with the hand tool", "Shift+drag"], ["Select all on this view", `${MOD}+A`], ["Add to the selection", `${MOD}+click`],
      ["Move selected", "Arrow keys (10 px)"], ["Move by 1 px", "Shift+arrow keys"], ["Clear selection, then go up", "Esc"],
    ],
  },
  {
    title: "View",
    rows: [
      ["Go inside the selected symbol", "Enter  or  double-click"], ["Zoom in / out", `${MOD}+=  /  ${MOD}+-`], ["Zoom to 100%", `${MOD}+0`],
      ["Fit to screen", "Shift+1"], ["Move around", "Drag empty canvas (hand)  or  Space+drag  or  Middle-button drag"], ["Zoom", "Mouse wheel  or  Pinch"],
    ],
  },
  {
    title: "Other",
    rows: [
      ['Open settings', `${MOD}+,`],
      ["All symbols", "/"], ["Search", `${MOD}+Shift+F  or  ${MOD}+K`], ["Explorer / Features", `${MOD}+Shift+E  /  ${MOD}+Shift+U`], ["Back / Forward to where you were", "Alt+←  /  Alt+→"], ["Run any action", `${MOD}+Shift+P`], ["Go to a part or feature", `${MOD}+P`], ["Hide or show the side panel", `${MOD}+B`], ["Hide or show the file view", `${MOD}+Alt+B`], ["Focus mode: hide both panels", `${MOD}+.`], ["Save (automatic)", `${MOD}+S`],
      ["Right-click menu", "Right-click a symbol, line, box or the canvas"], ["This list", "?"],
    ],
  },
];

export function ShortcutsDialog() {
  const open = useStore((s) => s.shortcutsOpen);
  const setOpen = useStore((s) => s.setShortcutsOpen);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "?") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!open) return null;
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <header>
          <h2 id="shortcuts-title"><Icon name="keyboard" size={18} /> Keyboard shortcuts</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}>
            <Icon name="x" size={14} />
          </button>
        </header>
        <div className="sc-grid">
          {SHORTCUT_GROUPS.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <dl>
                {g.rows.map(([what, keys]) => (
                  <div key={what}>
                    <dt>{what}</dt>
                    <dd>{keys.split("  or  ").map((k, i) => <kbd key={i}>{k}</kbd>)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
