import { useEffect, useRef } from "react";
import { useReactFlow } from "@xyflow/react";
import { buildOf, isBuildable } from "../model/build";
import { layersOf } from "../model/layers";
import { elementById } from "../model/paths";
import { innerViewOf } from "../model/queries";
import { currentView, useStore } from "../store/useStore";
import { Icon, type IconName } from "./Icon";
import { MOD } from "./right/common";

export type MenuTarget = { x: number; y: number; kind: "element" | "edge" | "group" | "boundary" | "pane"; id?: string };

type Item = { label: string; keys?: string; icon?: IconName; danger?: boolean; disabled?: boolean; run: () => void } | "divider";

export function ContextMenu({ target, onClose }: { target: MenuTarget; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const rf = useReactFlow();
  const s = useStore.getState();
  const project = useStore((st) => st.project);
  const selection = useStore((st) => st.selection);
  const hasClip = useStore((st) => !!st.clipboard?.elements.length);
  const canUndo = useStore((st) => st.past.length > 0);
  const canRedo = useStore((st) => st.future.length > 0);
  const view = currentView({ project, viewId: s.viewId });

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

  const paste: Item = { label: "Paste", keys: `${MOD}+V`, icon: "copy", disabled: !hasClip, run: s.paste };
  // Inside a service or an app: lay everything out again by layer, one undo step.
  const insideOwner = view.owner ? elementById(project, view.owner) : undefined;
  const arrange: Item = {
    label: insideOwner && layersOf(insideOwner.type) ? "Arrange by layers" : "Arrange automatically",
    icon: "grid",
    run: s.askArrange,
  };
  let items: Item[] = [];

  if (target.kind === "element") {
    const ids = selection.length ? selection : target.id ? [target.id] : [];
    const one = ids.length === 1 ? elementById(project, ids[0]) : undefined;
    const inner = one ? innerViewOf(project, one.id) : undefined;
    const item = one ? view.items.find((i) => i.id === one.id) : undefined;
    const box = one ? view.frames.find((f) => f.tone === "group" && f.members?.includes(one.id)) : undefined;
    // How far they are built: only the marks that change something, and with what is inside when there is any.
    const buildable = ids.flatMap((id) => {
      const el = elementById(project, id);
      return el && isBuildable(el.type) ? [el] : [];
    });
    const allAre = (b: string) => buildable.length > 0 && buildable.every((e) => buildOf(e) === b);
    const hasInside = buildable.some((e) => project.elements.some((x) => x.parent === e.id));
    const many = buildable.length > 1 ? ` ${buildable.length}` : "";
    const marks: Item[] = buildable.length
      ? [
          "divider",
          ...(!allAre("done") ? [{ label: `Mark${many} as built`, icon: "check" as IconName, run: () => s.setBuild(buildable.map((e) => e.id), "done") }] : []),
          ...(hasInside ? [{ label: "Mark built, with everything inside", icon: "hammer" as IconName, run: () => s.setBuild(buildable.map((e) => e.id), "done", true) }] : []),
          ...(!allAre("building") ? [{ label: `Mark${many} as being built`, run: () => s.setBuild(buildable.map((e) => e.id), "building") }] : []),
          ...(!allAre("planned") ? [{ label: `Mark${many} as not built yet`, run: () => s.setBuild(buildable.map((e) => e.id), "planned") }] : []),
        ]
      : [];
    items = [
      ...(inner ? [{ label: "Go inside", keys: "Enter", icon: "layers" as IconName, run: () => s.enterView(inner.id) }] : []),
      ...(one ? [{ label: "Rename", keys: "F2", run: s.requestRename }] : []),
      { label: "Duplicate", keys: `${MOD}+D`, run: s.duplicateSelection },
      { label: "Copy", keys: `${MOD}+C`, icon: "copy", run: s.copySelection },
      { label: "Cut", keys: `${MOD}+X`, run: s.cutSelection },
      paste,
      "divider",
      { label: ids.length > 1 ? `Put ${ids.length} in a box` : "Put in a box", keys: `${MOD}+G`, icon: "group", run: s.groupSelection },
      { label: ids.length > 1 ? "Create a feature from these" : "Create a feature from this", icon: "feature", run: s.createFeatureFromSelection },
      ...(one && box ? [{ label: `Take out of ${box.label || "the box"}`, run: () => s.removeFromGroup(box.id, one.id) }] : []),
      ...(one && item && !item.ref ? [{ label: "Remove from this view", run: () => s.removeFromView(one.id) }] : []),
      ...marks,
      "divider",
      {
        label: item?.ref ? "Remove reference" : ids.length > 1 ? `Delete ${ids.length} symbols` : "Delete",
        keys: "Del", icon: "trash", danger: true, run: s.askDelete,
      },
    ];
  } else if (target.kind === "edge" && target.id) {
    const id = target.id;
    items = [
      { label: "Change kind or note", icon: "relation", run: () => s.setTab("file") },
      "divider",
      { label: "Delete line", keys: "Del", icon: "trash", danger: true, run: () => s.askDeleteRelation(id) },
    ];
  } else if (target.kind === "group" && target.id) {
    const id = target.id;
    items = [
      { label: "Rename box", keys: "F2", run: s.requestRename },
      { label: "Group everything inside", icon: "group", run: () => s.groupContents(id) },
      { label: "Ungroup all symbols", disabled: !view.frames.find((f) => f.id === id)?.members?.length, run: () => s.clearGroup(id) },
      { label: "Fit box to contents", icon: "group", run: () => s.fitFrame(id) },
      paste,
      "divider",
      { label: "Delete box (symbols stay)", keys: `${MOD}+Shift+G`, icon: "trash", danger: true, run: () => s.askDeleteGroup(id) },
    ];
  } else if (target.kind === "boundary" && target.id) {
    const id = target.id;
    const owner = view.owner ? elementById(project, view.owner) : undefined;
    items = [
      { label: `Rename ${owner?.name ?? "it"}`, keys: "F2", run: s.requestRename },
      { label: "Fit outline to contents", icon: "layers", run: () => s.fitFrame(id) },
      arrange,
      { label: "Add symbol inside…", keys: "/", icon: "grid", run: () => s.setLibraryOpen(true) },
      paste,
      "divider",
      { label: "Back up one level", keys: "Esc", icon: "up", run: s.goUp },
    ];
  } else {
    items = [
      { label: "Add symbol…", keys: "/", icon: "grid", run: () => s.setLibraryOpen(true) },
      paste,
      { label: "Select all", keys: `${MOD}+A`, run: s.selectAll },
      { label: "Fit to screen", keys: "Shift+1", run: () => rf.fitView({ padding: 0.12, duration: 200 }) },
      arrange,
      "divider",
      { label: "Undo", keys: `${MOD}+Z`, disabled: !canUndo, run: s.undo },
      { label: "Redo", keys: `${MOD}+Y`, disabled: !canRedo, run: s.redo },
      "divider",
      { label: "Keyboard shortcuts", keys: "?", run: () => s.setShortcutsOpen(true) },
    ];
  }

  // Keep the menu inside the canvas area.
  const area = document.querySelector(".flow-area")?.getBoundingClientRect();
  const height = items.length * 30;
  const x = Math.min(target.x, (area?.width ?? 9999) - 236);
  const y = Math.min(target.y, (area?.height ?? 9999) - height - 12);

  return (
    <div ref={ref} className="ctx-menu" role="menu" style={{ left: Math.max(4, x), top: Math.max(4, y) }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) =>
        it === "divider" ? (
          <div key={i} className="cm-sep" role="separator" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            className={it.danger ? "danger" : undefined}
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.run();
            }}
          >
            <span className="cm-icon">{it.icon && <Icon name={it.icon} size={14} />}</span>
            <span className="cm-label">{it.label}</span>
            {it.keys && <kbd>{it.keys}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}
