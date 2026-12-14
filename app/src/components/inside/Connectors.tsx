import { createContext, useContext, useId, useLayoutEffect, useState, type RefObject } from "react";

/** The zoom of the view around the lines (1 when it is not zoomed). */
export const ZoomLevel = createContext(1);

export type Link = {
  from: string;
  to: string;
  tone?: "hi" | "step" | "plain";
  /** A number in the middle of the line, such as a step number. */
  label?: string;
  /** Short marks at the two ends, such as "N" and "1". */
  ends?: [string, string];
  dashed?: boolean;
};

type Drawn = { key: string; d: string; tone: string; dashed: boolean; mid: { x: number; y: number }; label?: string; ends?: [string, string]; start: { x: number; y: number; side: number }; end: { x: number; y: number; side: number } };

/**
 * Curved arrows between elements marked with data-anchor, drawn over `root` (which must be positioned).
 * Lines leave and enter on the facing sides; two things in the same column are joined by a loop on the right.
 */
export function Connectors({ root, links, deps }: { root: RefObject<HTMLElement | null>; links: Link[]; deps: unknown[] }) {
  const marker = useId().replace(/:/g, "");
  const [drawn, setDrawn] = useState<Drawn[]>([]);
  const [retry, setRetry] = useState(0);
  const scale = useContext(ZoomLevel);

  useLayoutEffect(() => {
    const el = root.current;
    // A child's layout effect runs before its parent's ref is set; try again on the next frame.
    if (!el) {
      const frame = requestAnimationFrame(() => setRetry((n) => n + 1));
      return () => cancelAnimationFrame(frame);
    }
    const measure = () => {
      const base = el.getBoundingClientRect();
      const find = (id: string) => el.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(id)}"]`);
      const out: Drawn[] = [];
      links.forEach((l, i) => {
        const a = find(l.from);
        const b = find(l.to);
        if (!a || !b || a === b) return;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        // Measured on screen; inside a zoomed view the lines are drawn at full size, so undo the zoom.
        const A = { l: (ra.left - base.left) / scale, r: (ra.right - base.left) / scale, y: (ra.top - base.top + ra.height / 2) / scale };
        const B = { l: (rb.left - base.left) / scale, r: (rb.right - base.left) / scale, y: (rb.top - base.top + rb.height / 2) / scale };
        let d: string;
        let start: Drawn["start"];
        let end: Drawn["end"];
        let mid: Drawn["mid"];
        if (B.l >= A.r - 2) {
          const dx = Math.max(28, (B.l - A.r) / 2);
          d = `M${A.r},${A.y} C${A.r + dx},${A.y} ${B.l - dx},${B.y} ${B.l},${B.y}`;
          start = { x: A.r, y: A.y, side: 1 };
          end = { x: B.l, y: B.y, side: -1 };
          mid = { x: (A.r + B.l) / 2, y: (A.y + B.y) / 2 };
        } else if (A.l >= B.r - 2) {
          const dx = Math.max(28, (A.l - B.r) / 2);
          d = `M${A.l},${A.y} C${A.l - dx},${A.y} ${B.r + dx},${B.y} ${B.r},${B.y}`;
          start = { x: A.l, y: A.y, side: -1 };
          end = { x: B.r, y: B.y, side: 1 };
          mid = { x: (A.l + B.r) / 2, y: (A.y + B.y) / 2 };
        } else {
          const bx = Math.max(A.r, B.r) + 36;
          d = `M${A.r},${A.y} C${bx},${A.y} ${bx},${B.y} ${B.r},${B.y}`;
          start = { x: A.r, y: A.y, side: 1 };
          end = { x: B.r, y: B.y, side: 1 };
          mid = { x: bx - 9, y: (A.y + B.y) / 2 };
        }
        out.push({ key: `${l.from}>${l.to}#${i}`, d, tone: l.tone ?? "plain", dashed: !!l.dashed, mid, label: l.label, ends: l.ends, start, end });
      });
      setDrawn(out);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
    // The caller says when to measure again: when the links or what they point at change.
  }, [...deps, retry, scale]);

  return (
    // Sized by CSS to cover the container: sizing it from the content would count the lines themselves and never shrink.
    <svg className="connectors" aria-hidden="true">
      <defs>
        {(["plain", "hi", "step"] as const).map((t) => (
          <marker key={t} id={`${marker}-${t}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
            <path d="M0,1 L9,5 L0,9 z" className={`conn-head conn-${t}`} />
          </marker>
        ))}
      </defs>
      {drawn.map((p) => (
        <g key={p.key}>
          <path d={p.d} className={`conn conn-${p.tone}${p.dashed ? " dashed" : ""}`} markerEnd={`url(#${marker}-${p.tone})`} />
          {p.ends && (
            <>
              <text className="conn-end" x={p.start.x + p.start.side * 9} y={p.start.y - 6} textAnchor="middle">{p.ends[0]}</text>
              <text className="conn-end" x={p.end.x + p.end.side * 11} y={p.end.y - 6} textAnchor="middle">{p.ends[1]}</text>
            </>
          )}
          {p.label && (
            <g className="conn-label">
              <circle cx={p.mid.x} cy={p.mid.y} r={9} />
              <text x={p.mid.x} y={p.mid.y} dy="0.35em" textAnchor="middle">{p.label}</text>
            </g>
          )}
        </g>
      ))}
    </svg>
  );
}
