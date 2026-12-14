import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useReactFlow } from "@xyflow/react";
import { TYPES } from "../model/catalog";
import { isFlowOwner } from "../model/flowchart";
import { phaseLabel, phasesOf } from "../model/phases";
import { elementById } from "../model/paths";
import { insideKind, layersOf } from "../model/layers";
import { homeViewId } from "../model/queries";
import type { ElementType } from "../model/types";
import { currentView, lensOf, useStore } from "../store/useStore";
import { Icon } from "./Icon";
import { UseCaseTabs } from "./inside/UseCasePage";
import { LensTabs } from "./lenses/LensTabs";
import { SymbolLibrary, startSymbolDrag } from "./SymbolLibrary";
import { ToolSwitch } from "./ToolSwitch";
import { useDropdown } from "./useDropdown";

type Section = "inside" | "pinned" | "recent";

/** What Arrange does on this diagram: the system, the inside of an app or a service, or the inside of anything else. */
function arrangeHint(ownerType?: ElementType): string {
  if (!ownerType) {
    return "Arrange the diagram: the backend down the middle; people, apps, the gateway, CDN and file storage on the left; databases, queues and caches on the right; outside systems above and below.";
  }
  if (isFlowOwner(ownerType)) return "Arrange steps from left to right by their connections, with separate branches, merges and return loops.";
  const layers = layersOf(ownerType);
  if (layers?.some((l) => l.id === "ui")) {
    return "Arrange the inside by layer: UI, logic, data access. The UI in up to three columns: the screens people open first, then the screens and components they lead to, then the components those use.";
  }
  if (layers) return "Arrange the inside by layer: what calls in on the left, then API, application, domain and infrastructure, and what it uses on the right. When several apps call it, each app's endpoints together in a box of their own.";
  return "Arrange the inside in columns: what calls in on the left, what it uses on the right.";
}

export function Toolbar() {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const recent = useStore((s) => s.recent);
  const pinned = useStore((s) => s.pinned);
  const libraryOpen = useStore((s) => s.libraryOpen);
  const viewOnly = useStore((s) => s.viewOnly);
  const { addElement, addGroup, setLibraryOpen } = useStore.getState();
  const rf = useReactFlow();
  const wrap = useRef<HTMLDivElement>(null);
  const quick = useDropdown();
  const [menu, setMenu] = useState<{ type: ElementType; section: Section; x: number } | null>(null);
  useEffect(() => { quick.setOpen(false); setMenu(null); }, [view.id, viewOnly, quick.setOpen]);

  const owner = view.owner ? elementById(project, view.owner) : undefined;
  const inside = owner ? (TYPES[owner.type].inner ?? []) : [];
  const choices = [
    ...inside.map((type) => ({ type, section: "inside" as const })),
    ...pinned.filter((type) => !inside.includes(type)).map((type) => ({ type, section: "pinned" as const })),
  ];
  const [quickStyle, setQuickStyle] = useState<CSSProperties>();
  useLayoutEffect(() => {
    if (!quick.open || !wrap.current || !quick.trigger.current) return;
    const position = () => {
      if (!wrap.current || !quick.trigger.current) return;
      const bounds = wrap.current.getBoundingClientRect();
      const anchor = quick.trigger.current.getBoundingClientRect();
      const width = Math.min(320, Math.max(0, bounds.width - 16));
      const left = Math.max(8, Math.min(anchor.left - bounds.left, bounds.width - width - 8));
      const top = anchor.bottom - bounds.top + 8;
      const maxHeight = Math.min(560, Math.max(0, window.innerHeight - anchor.bottom - 20));
      setQuickStyle((before) => before?.left === left && before.top === top && before.width === width && before.maxHeight === maxHeight
        ? before : { left, top, width, maxHeight });
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(wrap.current);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [quick.open, quick.trigger, choices.length]);

  // New symbols and boxes land near the middle of what is on screen.
  const screenMiddle = () => {
    const pane = document.querySelector(".flow-area")?.getBoundingClientRect();
    return pane ? rf.screenToFlowPosition({ x: pane.left + pane.width / 2, y: pane.top + pane.height / 2 }) : { x: 0, y: 0 };
  };
  // In a free place: beside the selected box, or near the middle of the screen. Never on top of another.
  const add = (type: ElementType) => {
    const mid = screenMiddle();
    addElement(type, { x: mid.x - 86, y: mid.y - 30 }, true);
    setLibraryOpen(false);
    quick.setOpen(false);
  };
  const closeLibrary = useCallback(() => setLibraryOpen(false), [setLibraryOpen]);
  const closeMenu = useCallback(() => setMenu(null), []);

  const symbol = (type: ElementType, section: Section) => {
    const info = TYPES[type];
    const isPinned = pinned.includes(type);
    return (
      <button
        key={`${section}-${type}`}
        type="button"
        className={`tb tb-quick-symbol tone-${info.tone}`}
        title={`${info.label}: ${info.desc}\nClick to add, or drag onto the canvas. Right-click to ${isPinned ? "unpin" : "pin"}.`}
        aria-label={`Add ${info.label.toLowerCase()}`}
        draggable
        onDragStart={(e) => startSymbolDrag(e, type)}
        onClick={() => add(type)}
        onContextMenu={(e) => {
          e.preventDefault();
          quick.setOpen(false);
          setLibraryOpen(false);
          const left = wrap.current?.getBoundingClientRect().left ?? 0;
          setMenu({ type, section, x: e.clientX - left });
        }}
      >
        <Icon name={type} size={18} />
      </button>
    );
  };

  // View only: the tools to move around stay; adding symbols and boxes goes.
  if (viewOnly) {
    return (
      <div className="toolbar-wrap" ref={wrap}>
        <div className="toolbar diagram-toolbar" role="toolbar" aria-label="Diagram tools">
          <ToolSwitch canvas />
          <span className="tb-viewonly">
            <Icon name="eye" size={14} /> View only
          </span>
          <span className="tb-view-note">Switch to Edit in the top bar to make changes</span>
        </div>
      </div>
    );
  }

  return (
    <div className="toolbar-wrap" ref={wrap}>
      <div className="toolbar diagram-toolbar" role="toolbar" aria-label="Diagram tools">
        <ToolSwitch canvas />
        <button
          type="button"
          className={`tb-lib tb-symbols${libraryOpen ? " on" : ""}`}
          aria-label="Open symbol library"
          aria-expanded={libraryOpen}
          aria-haspopup="dialog"
          title="All symbols (/)"
          onClick={() => { quick.setOpen(false); setMenu(null); setLibraryOpen(!libraryOpen); }}
        >
          <Icon name="grid" size={14} />
          Symbols
          <kbd>/</kbd>
        </button>
        <div className="tb-quick" role="group" aria-label={owner ? "Suggested and pinned symbols" : "Pinned symbols"}>
          <span className="tb-quick-label">{inside.length ? "Suggested" : "Quick add"}</span>
          <div className="tb-quick-icons">{choices.slice(0, 8).map(({ type, section }) => symbol(type, section))}</div>
          <div ref={quick.root} className="tb-overflow">
            <button
              ref={quick.trigger}
              type="button"
              className={`tb-quick-trigger${quick.open ? " on" : ""}`}
              aria-label="Quick add: suggested, pinned and recent symbols"
              aria-expanded={quick.open}
              aria-haspopup="menu"
              title="Suggested, pinned and recently used symbols"
              onKeyDown={quick.onTriggerKeyDown}
              onClick={() => { setLibraryOpen(false); setMenu(null); quick.toggle(); }}
            >
              <Icon name="plus" size={14} /><Icon name="caret" size={11} />
            </button>
            {quick.open && (
              <div className="tb-quick-menu" role="menu" aria-label="Quick add symbols" style={quickStyle}>
                {[
                  { label: owner ? `Inside ${owner.name}` : "Suggested", types: inside, section: "inside" as const },
                  { label: "Pinned", types: pinned, section: "pinned" as const },
                  { label: "Recently used", types: recent, section: "recent" as const },
                ].filter((group) => group.types.length).map((group) => (
                  <div key={group.section} role="group" aria-label={group.label} className="tb-choice-group">
                    <div className="tb-choice-heading" title={group.label}>{group.label}</div>
                    {group.types.map((type) => (
                      <button
                        key={type}
                        type="button"
                        role="menuitem"
                        className={`tb-choice tone-${TYPES[type].tone}`}
                        title={`${TYPES[type].desc} Right-click to ${pinned.includes(type) ? "unpin" : "pin"}.`}
                        draggable
                        onDragStart={(e) => startSymbolDrag(e, type)}
                        onDragEnd={() => quick.setOpen(false)}
                        onClick={() => add(type)}
                        onContextMenu={(e) => {
                          e.preventDefault(); quick.setOpen(false);
                          setMenu({ type, section: group.section, x: e.clientX - (wrap.current?.getBoundingClientRect().left ?? 0) });
                        }}
                      >
                        <span className="tb-choice-icon"><Icon name={type} size={17} /></span>
                        <span className="tb-choice-text"><span>{TYPES[type].label}</span><small>{TYPES[type].desc}</small></span>
                        {pinned.includes(type) && <Icon name="pin" size={11} className="tb-choice-pin" />}
                      </button>
                    ))}
                  </div>
                ))}
                <div className="tb-choice-footer">
                  <button type="button" role="menuitem" onClick={() => { quick.setOpen(false); setLibraryOpen(true); }}><Icon name="grid" size={14} /> All symbols and pins</button>
                  {!!recent.length && <button type="button" role="menuitem" onClick={() => { useStore.getState().clearRecent(); quick.setOpen(false); }}><Icon name="x" size={14} /> Clear recent symbols</button>}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="tb-diagram-actions" role="group" aria-label="Diagram actions">
          <button type="button" className="tb-lib tb-action" title="Add an empty group box (Ctrl+G groups the selection)" aria-label="Add group box" onClick={() => addGroup(screenMiddle())}>
            <Icon name="group" size={16} /><span className="tb-action-label">Group</span>
          </button>
          <button
            type="button"
            className="tb-lib tb-action"
            aria-label="Arrange diagram"
            title={`${arrangeHint(owner?.type)} One Undo puts it back.`}
            onClick={() => useStore.getState().askArrange()}
          >
            <Icon name="board" size={15} /><span className="tb-action-label">Arrange</span>
          </button>
        </div>
      </div>
      {menu && <SymbolMenu {...menu} onAdd={() => add(menu.type)} onClose={closeMenu} />}
      {libraryOpen && (
        <SymbolLibrary inside={owner && inside.length ? { name: owner.name, types: inside } : undefined} onPick={add} onClose={closeLibrary} />
      )}
    </div>
  );
}

/** Right-click menu for a toolbar symbol: add it, pin or unpin it, clear the recent list. */
function SymbolMenu({ type, section, x, onAdd, onClose }: { type: ElementType; section: Section; x: number; onAdd: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useStore((s) => s.pinned.includes(type));
  const { togglePin, clearRecent } = useStore.getState();

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  const items: { label: string; icon?: "plus" | "pin" | "x"; run: () => void }[] = [
    { label: `Add ${TYPES[type].label.toLowerCase()}`, icon: "plus", run: onAdd },
    { label: pinned ? "Unpin from toolbar" : "Pin to toolbar", icon: "pin", run: () => togglePin(type) },
    ...(section === "recent" ? [{ label: "Clear recent symbols", icon: "x" as const, run: clearRecent }] : []),
  ];

  return (
    <div ref={ref} className="ctx-menu tb-menu" role="menu" style={{ left: `clamp(8px, ${x - 20}px, max(8px, calc(100% - 252px)))` }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it) => (
        <button
          key={it.label}
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            it.run();
          }}
        >
          <span className="cm-icon">{it.icon && <Icon name={it.icon} size={14} />}</span>
          <span className="cm-label">{it.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Crumbs() {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const lens = useStore(lensOf);
  const layout = useStore((s) => s.innerLayout);
  const featureEdit = useStore((s) => s.featureEdit);
  const useCase = useStore((s) => s.useCase);
  const { goUp, closeUseCase, setInnerLayout } = useStore.getState();
  const owner = view.owner ? elementById(project, view.owner) : undefined;
  const uc = useCase ? elementById(project, useCase) : undefined;
  const upName = owner ? (project.views.find((v) => v.id === homeViewId(project, owner.id, ""))?.name ?? "Up") : "";
  const kind = owner ? insideKind(owner.type) : "canvas";
  const here = owner ?? { name: view.name };
  return (
    <div className="crumbs">
      <nav className="crumb-path" aria-label="Diagram location">
        <Icon name={uc ? "usecase" : owner?.type ?? "canvas"} size={14} className="crumb-icon" />
        {owner && (
          <>
            <button type="button" onClick={() => (uc ? closeUseCase() : goUp())} title={`${uc ? `Back to ${owner.name}` : `Back to ${upName}`} (Esc)`}>
              <Icon name="up" size={12} />
              <span>{uc ? owner.name : upName}</span>
            </button>
            <span aria-hidden="true">›</span>
          </>
        )}
        {uc ? (
          <>
            {!owner && (
              <>
                <button type="button" title={here.name} onClick={closeUseCase}><span>{here.name}</span></button>
                <span aria-hidden="true">›</span>
              </>
            )}
            <b title={uc.name} aria-current="page">{uc.name}</b>
            <span className="crumb-note">use case</span>
          </>
        ) : <b title={here.name} aria-current="page">{here.name}</b>}
      </nav>
      <div className="crumb-controls">
        {!uc && lens === "architecture" && <PhasePicker />}
        <div className="crumb-modes">
          {/* Services/apps offer layers and a canvas; database owners keep their ER diagram. */}
          {!uc && kind === "layers" && lens === "architecture" && !featureEdit && (
            <div className="seg layout-seg" role="radiogroup" aria-label="How to draw the inside">
              <button type="button" role="radio" aria-checked={layout === "auto"} className={layout === "auto" ? "on" : ""} onClick={() => setInnerLayout("auto")}
                title="Parts listed by layer, with lines for the part in focus">
                Layers
              </button>
              <button type="button" role="radio" aria-checked={layout === "canvas"} className={layout === "canvas" ? "on" : ""} onClick={() => setInnerLayout("canvas")} title="Draw and arrange freely">
                Canvas
              </button>
            </div>
          )}
          {uc ? <UseCaseTabs /> : <LensTabs />}
        </div>
      </div>
    </div>
  );
}

/**
 * The system at the end of a phase: what it needs by then shows as usual, what only comes later fades, with the phase
 * it comes in. Only when the project has phases.
 */
function PhasePicker() {
  const project = useStore((s) => s.project);
  const phaseView = useStore((s) => s.phaseView);
  const phases = phasesOf(project);
  if (!phases.length) return null;
  const on = phases.some((p) => p.id === phaseView);
  return (
    <label className={`phase-pick${on ? " on" : ""}`} title="Show the system at the end of a phase: what it needs by then as usual, what only comes later faded">
      <Icon name="flag" size={13} />
      <select value={on ? (phaseView as string) : ""} onChange={(e) => useStore.getState().setPhaseView(e.target.value || null)} aria-label="Show the system at the end of a phase">
        <option value="">All phases</option>
        {phases.map((ph) => (
          <option key={ph.id} value={ph.id}>Up to {phaseLabel(project, ph)}</option>
        ))}
      </select>
    </label>
  );
}
