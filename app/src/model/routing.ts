// Where each line joins its two boxes. Boxes side by side are joined by the sides facing each other, boxes in one
// column by their tops and bottoms, and the lines on one side of a box spread out along it, in the order their
// other ends lie, instead of all meeting in one point and crossing as they leave.

export type Side = "left" | "right" | "top" | "bottom";
export type Box = { x: number; y: number; w: number; h: number };
/** The sides a line leaves and arrives on, and how far from each side's middle, in pixels. */
export type Route = { from: Side; to: Side; fromOffset: number; toOffset: number; loopY?: number };

/** Boxes at least this far apart side by side are joined by their facing sides. */
const SIDE_BY_SIDE = 24;
/** Lines on one side keep this far apart, and use at most this share of the side. */
const STEP = 14;
const USE = 0.6;

const mid = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
/** Box c sits in the way of a straight line down from box a to box b. */
const between = (a: Box, b: Box, c: Box) => {
  const [top, bottom] = a.y < b.y ? [a.y + a.h, b.y] : [b.y + b.h, a.y];
  const left = Math.max(a.x, b.x);
  const right = Math.min(a.x + a.w, b.x + b.w);
  return c.y < bottom && c.y + c.h > top && c.x < right && c.x + c.w > left;
};

export function routeLines(lines: { id: string; from: string; to: string }[], boxes: Map<string, Box>, flow = false): Map<string, Route> {
  const out = new Map<string, Route>();
  let loop = 0;
  // Every line end on every side of every box: which line, which end, and where its other end lies along that side.
  const ends = new Map<string, { id: string; end: "from" | "to"; along: number }[]>();
  const note = (box: string, side: Side, id: string, end: "from" | "to", other: Box) => {
    const key = `${box}|${side}`;
    const o = mid(other);
    ends.set(key, [...(ends.get(key) ?? []), { id, end, along: side === "left" || side === "right" ? o.y : o.x }]);
  };

  for (const l of lines) {
    const a = boxes.get(l.from);
    const b = boxes.get(l.to);
    if (!a || !b || l.from === l.to) continue;
    const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
    const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
    const across = gapX >= Math.min(SIDE_BY_SIDE, gapY);
    const [ma, mb] = [mid(a), mid(b)];
    // Return arrows in a left-to-right flow use their own rail above every box between the two endpoints.
    // This separates a correction loop from the forward arrow connecting the same pair of steps.
    if (flow && ma.x > mb.x + SIDE_BY_SIDE) {
      const across = [...boxes.values()].filter((c) => c.x < a.x + a.w && c.x + c.w > b.x);
      const loopY = Math.min(a.y, b.y, ...across.map((c) => c.y)) - 52 - loop++ * 24;
      out.set(l.id, { from: "top", to: "top", fromOffset: 0, toOffset: 0, loopY });
      note(l.from, "top", l.id, "from", b);
      note(l.to, "top", l.id, "to", a);
      continue;
    }
    // One above the other with boxes in between: round them on the right, instead of straight through the boxes.
    const around = !across && [...boxes].some(([id, c]) => id !== l.from && id !== l.to && between(a, b, c));
    const from: Side = around ? "right" : across ? (mb.x >= ma.x ? "right" : "left") : mb.y >= ma.y ? "bottom" : "top";
    const to: Side = around ? "right" : ({ right: "left", left: "right", bottom: "top", top: "bottom" } as const)[from];
    out.set(l.id, { from, to, fromOffset: 0, toOffset: 0 });
    note(l.from, from, l.id, "from", b);
    note(l.to, to, l.id, "to", a);
  }

  for (const [key, list] of ends) {
    if (list.length < 2) continue;
    const [box, side] = key.split("|") as [string, Side];
    const b = boxes.get(box) as Box;
    const length = side === "left" || side === "right" ? b.h : b.w;
    const step = Math.min(STEP, (length * USE) / (list.length - 1));
    list.sort((p, q) => p.along - q.along || p.id.localeCompare(q.id));
    list.forEach((e, k) => {
      const r = out.get(e.id) as Route;
      const offset = Math.round((k - (list.length - 1) / 2) * step);
      if (e.end === "from") r.fromOffset = offset;
      else r.toOffset = offset;
    });
  }
  return out;
}
