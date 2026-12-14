import { useEffect, useRef, useState } from "react";
import { PANEL_DEFAULTS, PANEL_LIMITS, useStore } from "../store/useStore";

/** The canvas never gets narrower than this when a side panel grows. */
const MIN_CENTER = 420;
/** Width of the activity bar on the far left. */
export const ACTIVITY_BAR = 48;

/**
 * Drag handle on the border between a side panel and the canvas.
 * Drag to resize, double-click to reset, or focus it and use the arrow keys.
 */
export function PaneResizer({ side, width, offset = 0, other }: { side: "left" | "right"; width: number; offset?: number; other: number }) {
  const setPanelWidth = useStore((s) => s.setPanelWidth);
  const drag = useRef<{ startX: number; startW: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [min, max] = PANEL_LIMITS[side];

  const clamp = (w: number) => Math.max(min, Math.min(max, window.innerWidth - other - ACTIVITY_BAR - MIN_CENTER, w));

  useEffect(() => () => { document.body.classList.remove("resizing-panels"); }, []);
  const stop = () => { drag.current = null; setDragging(false); document.body.classList.remove("resizing-panels"); };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={side === "left" ? "Resize the file tree" : "Resize the file view"}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      className={`pane-resizer at-${side}${dragging ? " dragging" : ""}`}
      style={side === "left" ? { left: offset + width - 4 } : { right: width - 4 }}
      title="Drag to resize. Double-click to reset."
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { startX: e.clientX, startW: width };
        setDragging(true);
        document.body.classList.add("resizing-panels");
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.startX;
        setPanelWidth(side, clamp(side === "left" ? d.startW + dx : d.startW - dx));
      }}
      onPointerUp={(e) => {
        stop();
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onDoubleClick={() => setPanelWidth(side, PANEL_DEFAULTS[side])}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        e.stopPropagation(); // arrows here resize the panel, not move the selected symbols
        const step = e.shiftKey ? 48 : 16;
        const grow = (e.key === "ArrowRight") === (side === "left");
        setPanelWidth(side, clamp(width + (grow ? step : -step)));
      }}
    />
  );
}
