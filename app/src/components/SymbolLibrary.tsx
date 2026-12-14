import { useEffect, useRef, useState, type DragEvent } from "react";
import { CATEGORIES, SYMBOL_COUNT, TYPES, type Category } from "../model/catalog";
import type { ElementType } from "../model/types";
import { useStore } from "../store/useStore";
import { Icon } from "./Icon";

/** Drag-and-drop payload type for a symbol dragged from the toolbar or library onto the canvas. */
export const SYMBOL_DRAG = "application/x-nex6one-symbol";

export function startSymbolDrag(e: DragEvent, type: ElementType) {
  e.dataTransfer.setData(SYMBOL_DRAG, type);
  e.dataTransfer.effectAllowed = "copy";
}

type Props = {
  /** Suggested symbols for the inner view that is open, if any. */
  inside?: { name: string; types: ElementType[] };
  onPick: (type: ElementType) => void;
  onClose: () => void;
};

export function SymbolLibrary({ inside, onPick, onClose }: Props) {
  const pinned = useStore((s) => s.pinned);
  const recent = useStore((s) => s.recent);
  const togglePin = useStore((s) => s.togglePin);
  const categories: Category[] = [
    ...(inside ? [{ id: "inside", label: `Inside ${inside.name}`, types: inside.types }] : []),
    { id: "pinned", label: "Pinned", types: pinned },
    ...(recent.length ? [{ id: "recent", label: "Recently used", types: recent }] : []),
    ...CATEGORIES,
  ];
  const [query, setQuery] = useState("");
  const [catId, setCatId] = useState(inside ? "inside" : CATEGORIES[0].id);
  const [dragging, setDragging] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => search.current?.focus(), []);

  // Close on a click outside the panel (the Symbols button toggles it itself) or on Esc.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!panel.current?.contains(target) && !target.closest(".tb-lib")) onClose();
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

  const q = query.trim().toLowerCase();
  const matches = q
    ? CATEGORIES.flatMap((c) => c.types).filter((t) => {
        const info = TYPES[t];
        return `${info.label} ${info.desc} ${info.keywords ?? ""} ${t}`.toLowerCase().includes(q);
      })
    : [];
  const shown = q ? matches : (categories.find((c) => c.id === catId)?.types ?? []);
  const empty = q
    ? `No symbol matches “${query}”. Add a Note and describe it, or pick the closest symbol and rename it.`
    : catId === "pinned"
      ? "Nothing pinned yet. Use the pin on any symbol to keep it on the toolbar."
      : "";

  return (
    <div ref={panel} className={`library${dragging ? " is-dragging" : ""}`} role="dialog" aria-label="Symbol library">
      <label className="lib-search">
        <Icon name="search" size={14} />
        <input
          ref={search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && shown[0] && onPick(shown[0])}
          placeholder={`Search ${SYMBOL_COUNT} symbols: database, mobile app, Kafka, ERP, sensor…`}
          aria-label="Search symbols"
        />
      </label>
      <div className="lib-body">
        {!q && (
          <nav className="lib-cats" aria-label="Categories">
            {categories.map((c, i) => (
              <button
                key={c.id}
                type="button"
                className={`${c.id === catId ? "on" : ""}${i === categories.length - CATEGORIES.length - 1 ? " last-special" : ""}`}
                onClick={() => setCatId(c.id)}
              >
                <span className="lc-name">
                  {c.id === "pinned" && <Icon name="pin" size={12} />}
                  {c.label}
                </span>
                <span className="n">{c.types.length}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="lib-grid">
          {shown.map((type) => {
            const info = TYPES[type];
            const isPinned = pinned.includes(type);
            return (
              <div key={type} className={`lib-tile tone-${info.tone}`}>
                <button
                  type="button"
                  className="lt-main"
                  draggable
                  onDragStart={(e) => {
                    startSymbolDrag(e, type);
                    setDragging(true);
                  }}
                  onDragEnd={() => {
                    setDragging(false);
                    onClose();
                  }}
                  onClick={() => onPick(type)}
                  title={`${info.label}: ${info.desc}`}
                >
                  <span className="lt-icon"><Icon name={type} size={18} /></span>
                  <span className="lt-text">
                    <span className="lt-name">{info.label}</span>
                    <span className="lt-desc">{info.desc}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className={`lt-pin${isPinned ? " on" : ""}`}
                  aria-pressed={isPinned}
                  aria-label={`${isPinned ? "Unpin" : "Pin"} ${info.label} ${isPinned ? "from" : "to"} the toolbar`}
                  title={isPinned ? "Unpin from the toolbar" : "Pin to the toolbar"}
                  onClick={() => togglePin(type)}
                >
                  <Icon name="pin" size={13} />
                </button>
              </div>
            );
          })}
          {!shown.length && empty && <p className="lib-empty">{empty}</p>}
        </div>
      </div>
      <div className="lib-foot">Click a symbol to add it, or drag it to where you want it. Use the pin to keep a symbol on the toolbar.</div>
    </div>
  );
}
