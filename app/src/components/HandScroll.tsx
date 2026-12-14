import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { restingSel, useStore } from "../store/useStore";

/** Fields and the zoom buttons keep their own mouse handling. */
const KEEP = "input, textarea, select, [contenteditable], .zoom-bar";

/**
 * With the Hand tool, dragging anywhere in a scrolling view moves it, as on the drawn diagram.
 * A press that barely moves is still a click, so lifelines, rows and cards open as usual.
 */
export function useHandPan(ref: RefObject<HTMLElement | null>) {
  const tool = useStore((s) => s.tool);
  useEffect(() => {
    const el = ref.current;
    if (!el || tool !== "hand") return;
    let start: { x: number; y: number; left: number; top: number; id: number } | null = null;
    let moved = false;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest(KEEP)) return;
      start = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, id: e.pointerId };
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) {
        moved = true;
        el.setPointerCapture(start.id);
        el.classList.add("panning");
      }
      el.scrollLeft = start.left - dx;
      el.scrollTop = start.top - dy;
    };
    const up = () => {
      if (start && moved) {
        el.classList.remove("panning");
        // The click that ends a drag is not a click on what the mouse happens to be over.
        const swallow = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        el.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => el.removeEventListener("click", swallow, { capture: true }), 0);
      }
      start = null;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.classList.remove("panning");
    };
  }, [ref, tool]);
  return tool;
}

/** What a click on these does is their own; a click anywhere else in a view is on empty space. */
const HITS = "button, a, input, textarea, select, label, [tabindex], [role='button'], [data-anchor], .zoom-bar";

/**
 * A click on empty space in a view clears the selection, as on the drawn diagram: back to what the view is the
 * inside of (a use case on its own page, the feature in the Features section). A drag with the Hand tool is not
 * a click, and neither is selecting text.
 */
export function useClickAway(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.defaultPrevented || (e.target as HTMLElement).closest(HITS)) return;
      if (window.getSelection()?.toString()) return;
      const s = useStore.getState();
      const rest = restingSel(s);
      if (s.sel !== rest) s.select(rest, true);
    };
    el.addEventListener("click", click);
    return () => el.removeEventListener("click", click);
  }, [ref]);
}

/** The scrolling area of a view built from the plan, which the Hand tool can drag. */
export function ScrollArea({ className = "", children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const tool = useHandPan(ref);
  useClickAway(ref);
  return (
    <div ref={ref} className={`lens-scroll tool-${tool}${className ? ` ${className}` : ""}`}>
      {children}
    </div>
  );
}
