import type { ElementType } from "../model/types";

// Outline shapes for symbols on the canvas. Each shape is drawn as SVG at its
// own size, and says where the text sits inside it. Classes used in the SVG:
//   body  — the outline: filled with the symbol's tint, stroked with its color
//   deco  — detail lines (window bars, table rows, pins)
//   tint  — a filled accent band
//   dot   — small filled marks

export type ShapeKind =
  | "box" | "rounded" | "dashbox" | "pill" | "hexagon" | "octagon" | "parallelogram" | "trapezoid" | "bucket"
  | "tag" | "chevron" | "gate" | "bracket" | "ellipse" | "cylinder" | "disk" | "pipe" | "page" | "document"
  | "folder" | "stack" | "house" | "temple" | "browser" | "window" | "terminal" | "monitor" | "phone" | "table"
  | "classbox" | "component" | "chip" | "cube" | "rack" | "wall" | "shield" | "lock" | "circle" | "doublecircle"
  | "diamond" | "cloud" | "person" | "people" | "wave" | "note"
  | "kiosk" | "list" | "sheet" | "envelope" | "platform" | "cert" | "pennant" | "bubble"
  | "processbox" | "subprocess" | "manualinput" | "connector" | "offpage" | "display" | "multidocument" | "delay";

/** row: icon left of the text. stack: icon above centered text. figure: the shape is the icon; text below. */
export type ShapeLayout = "row" | "stack" | "figure";

export type Shape = {
  w: number;
  h: number;
  layout: ShapeLayout;
  /** Text area inside the shape: top, right, bottom, left. */
  inset: [number, number, number, number];
  svg: (w: number, h: number) => string;
};

const rect = (x: number, y: number, w: number, h: number, rx = 0, cls = "body") =>
  `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const path = (d: string, cls = "body") => `<path class="${cls}" d="${d}"/>`;
const oval = (cx: number, cy: number, rx: number, ry: number, cls = "body") =>
  `<ellipse class="${cls}" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
const dot = (cx: number, cy: number, r = 2.2) => `<circle class="dot" cx="${cx}" cy="${cy}" r="${r}"/>`;

const cylinder = (w: number, h: number, ry: number) =>
  path(`M1 ${ry}V${h - ry}A${w / 2 - 1} ${ry - 1} 0 0 0 ${w - 1} ${h - ry}V${ry}`) + oval(w / 2, ry, w / 2 - 1, ry - 1);

const figure = (cx: number, scale = 1, cls = "body") => {
  const r = 13 * scale;
  const s = 26 * scale;
  const top = 32 * scale;
  const bottom = 58 * scale;
  return `<circle class="${cls}" cx="${cx}" cy="${16 * scale + 1}" r="${r}"/>` +
    path(`M${cx - s} ${bottom}C${cx - s} ${top + 8 * scale} ${cx - s / 2} ${top} ${cx} ${top}S${cx + s} ${top + 8 * scale} ${cx + s} ${bottom}Z`, cls);
};

export const SHAPES: Record<ShapeKind, Shape> = {
  processbox: { w: 176, h: 64, layout: "row", inset: [8, 10, 8, 10], svg: (w, h) => rect(1, 1, w - 2, h - 2, 2) },
  subprocess: {
    w: 186, h: 72, layout: "row", inset: [10, 24, 10, 24],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 2) + path(`M13 1V${h - 1}M${w - 13} 1V${h - 1}`, "deco"),
  },
  manualinput: {
    w: 184, h: 84, layout: "row", inset: [25, 12, 10, 12],
    svg: (w, h) => path(`M1 20L${w - 1} 1V${h - 1}H1Z`),
  },
  connector: { w: 86, h: 86, layout: "stack", inset: [14, 12, 12, 12], svg: (w, h) => oval(w / 2, h / 2, w / 2 - 1, h / 2 - 1) },
  offpage: {
    w: 158, h: 100, layout: "row", inset: [10, 12, 32, 12],
    svg: (w, h) => path(`M1 1H${w - 1}V${h - 26}L${w / 2} ${h - 1}L1 ${h - 26}Z`),
  },
  display: {
    w: 184, h: 78, layout: "row", inset: [10, 26, 10, 26],
    svg: (w, h) => path(`M22 1H${w - 27}C${w + 8} 1 ${w + 8} ${h - 1} ${w - 27} ${h - 1}H22L1 ${h / 2}Z`),
  },
  multidocument: {
    w: 186, h: 90, layout: "row", inset: [22, 28, 22, 10],
    svg: (w, h) => path(`M17 1H${w - 1}V${h - 28}Q${w * 0.75} ${h - 39} ${w / 2} ${h - 28}T17 ${h - 28}Z`) +
      path(`M9 9H${w - 9}V${h - 20}Q${w * 0.75} ${h - 31} ${w / 2} ${h - 20}T9 ${h - 20}Z`) +
      path(`M1 17H${w - 17}V${h - 12}Q${w * 0.7} ${h - 24} ${w / 2 - 8} ${h - 12}T1 ${h - 12}Z`),
  },
  delay: {
    w: 168, h: 76, layout: "row", inset: [10, 32, 10, 10],
    svg: (w, h) => path(`M1 1H${w - h / 2}A${h / 2 - 1} ${h / 2 - 1} 0 0 1 ${w - h / 2} ${h - 1}H1Z`),
  },
  box: { w: 176, h: 64, layout: "row", inset: [8, 10, 8, 10], svg: (w, h) => rect(1, 1, w - 2, h - 2, 8) },
  rounded: { w: 176, h: 64, layout: "row", inset: [8, 14, 8, 14], svg: (w, h) => rect(1, 1, w - 2, h - 2, 20) },
  dashbox: { w: 176, h: 64, layout: "row", inset: [8, 10, 8, 10], svg: (w, h) => rect(1, 1, w - 2, h - 2, 8, "body dashed") },
  pill: { w: 172, h: 52, layout: "row", inset: [6, 20, 6, 18], svg: (w, h) => rect(1, 1, w - 2, h - 2, (h - 2) / 2) },
  hexagon: { w: 190, h: 68, layout: "row", inset: [8, 24, 8, 22], svg: (w, h) => path(`M18 1H${w - 18}L${w - 1} ${h / 2}L${w - 18} ${h - 1}H18L1 ${h / 2}Z`) },
  octagon: {
    w: 178, h: 72, layout: "row", inset: [8, 20, 8, 18],
    svg: (w, h) => path(`M16 1H${w - 16}L${w - 1} 16V${h - 16}L${w - 16} ${h - 1}H16L1 ${h - 16}V16Z`),
  },
  parallelogram: { w: 190, h: 62, layout: "row", inset: [8, 26, 8, 24], svg: (w, h) => path(`M17 1H${w - 1}L${w - 17} ${h - 1}H1Z`) },
  trapezoid: { w: 182, h: 64, layout: "row", inset: [8, 24, 8, 22], svg: (w, h) => path(`M1 1H${w - 1}L${w - 15} ${h - 1}H15Z`) },
  bucket: {
    w: 176, h: 78, layout: "row", inset: [20, 22, 8, 22],
    svg: (w, h) => path(`M1 9L15 ${h - 1}H${w - 15}L${w - 1} 9`) + oval(w / 2, 9, w / 2 - 1, 8),
  },
  tag: { w: 206, h: 60, layout: "row", inset: [8, 26, 8, 12], svg: (w, h) => path(`M1 1H${w - 18}L${w - 1} ${h / 2}L${w - 18} ${h - 1}H1Z`) },
  chevron: {
    w: 194, h: 62, layout: "row", inset: [8, 26, 8, 24],
    svg: (w, h) => path(`M1 1H${w - 18}L${w - 1} ${h / 2}L${w - 18} ${h - 1}H1L17 ${h / 2}Z`),
  },
  gate: { w: 186, h: 64, layout: "row", inset: [8, 18, 8, 18], svg: (w, h) => rect(1, 1, w - 2, h - 2, 4) + path(`M9 1V${h - 1}M${w - 9} 1V${h - 1}`, "deco") },
  bracket: {
    w: 186, h: 64, layout: "row", inset: [8, 20, 8, 20],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 6) + path(`M13 8H8V${h - 8}H13M${w - 13} 8H${w - 8}V${h - 8}H${w - 13}`, "deco"),
  },
  ellipse: { w: 194, h: 74, layout: "row", inset: [10, 26, 10, 26], svg: (w, h) => oval(w / 2, h / 2, w / 2 - 1, h / 2 - 1) },
  cylinder: { w: 176, h: 86, layout: "row", inset: [22, 12, 10, 12], svg: (w, h) => cylinder(w, h, 11) },
  disk: { w: 190, h: 64, layout: "row", inset: [16, 12, 6, 12], svg: (w, h) => cylinder(w, h, 8) },
  pipe: {
    w: 198, h: 62, layout: "row", inset: [8, 28, 8, 14],
    svg: (w, h) =>
      path(`M11 1H${w - 11}A10 ${h / 2 - 1} 0 0 1 ${w - 11} ${h - 1}H11A10 ${h / 2 - 1} 0 0 1 11 1Z`) + oval(w - 11, h / 2, 10, h / 2 - 1),
  },
  page: { w: 170, h: 72, layout: "row", inset: [8, 20, 8, 10], svg: (w, h) => path(`M1 1H${w - 15}L${w - 1} 15V${h - 1}H1Z`) + path(`M${w - 15} 1V15H${w - 1}`, "deco") },
  document: {
    w: 176, h: 76, layout: "row", inset: [8, 10, 18, 10],
    svg: (w, h) => path(`M1 1H${w - 1}V${h - 12}Q${w * 0.75} ${h - 24} ${w / 2} ${h - 12}T1 ${h - 12}Z`),
  },
  folder: {
    w: 178, h: 72, layout: "row", inset: [17, 10, 8, 10],
    svg: (w, h) => path(`M1 ${h - 1}V6Q1 3 4 3H${w * 0.36}L${w * 0.36 + 8} 11H${w - 4}Q${w - 1} 11 ${w - 1} 14V${h - 1}Z`),
  },
  stack: {
    w: 180, h: 74, layout: "row", inset: [14, 16, 8, 8],
    svg: (w, h) => rect(9, 1, w - 10, h - 10, 6) + rect(5, 5, w - 10, h - 10, 6) + rect(1, 9, w - 10, h - 10, 6),
  },
  house: { w: 178, h: 88, layout: "row", inset: [28, 10, 8, 10], svg: (w, h) => path(`M1 24L${w / 2} 1L${w - 1} 24V${h - 1}H1Z`) },
  temple: {
    w: 182, h: 90, layout: "row", inset: [28, 14, 14, 14],
    svg: (w, h) => path(`M3 24L${w / 2} 1L${w - 3} 24Z`) + rect(9, 24, w - 18, h - 33) + rect(1, h - 10, w - 2, 9, 1),
  },
  browser: {
    w: 190, h: 82, layout: "row", inset: [21, 10, 8, 10],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 6) + path(`M1 15H${w - 1}`, "deco") + dot(9, 8) + dot(16, 8) + dot(23, 8),
  },
  window: { w: 182, h: 80, layout: "row", inset: [21, 10, 8, 10], svg: (w, h) => rect(1, 1, w - 2, h - 2, 4) + rect(1, 1, w - 2, 14, 4, "tint") + path(`M1 15H${w - 1}`, "deco") },
  terminal: {
    w: 190, h: 78, layout: "row", inset: [23, 10, 8, 10],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 6) + rect(1, 1, w - 2, 17, 6, "tint strong") + path("M8 5l3.5 3.5L8 12M14 12h6", "deco bold"),
  },
  monitor: {
    w: 186, h: 96, layout: "row", inset: [9, 10, 27, 10],
    svg: (w, h) =>
      rect(1, 1, w - 2, h - 19, 6) +
      path(`M${w / 2 - 7} ${h - 18}L${w / 2 - 10} ${h - 5}H${w / 2 + 10}L${w / 2 + 7} ${h - 18}`) +
      path(`M${w / 2 - 24} ${h - 3}H${w / 2 + 24}`, "deco bold"),
  },
  phone: {
    w: 118, h: 146, layout: "stack", inset: [22, 10, 20, 10],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 17) + path(`M${w / 2 - 11} 9H${w / 2 + 11}M${w / 2 - 14} ${h - 9}H${w / 2 + 14}`, "deco bold"),
  },
  table: {
    w: 182, h: 94, layout: "row", inset: [5, 10, 50, 10],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 4) + rect(1, 1, w - 2, 41, 4, "tint") + path(`M1 42H${w - 1}M1 59H${w - 1}M1 76H${w - 1}M${Math.round(w * 0.42)} 42V${h - 1}`, "deco"),
  },
  classbox: { w: 178, h: 92, layout: "row", inset: [6, 10, 48, 10], svg: (w, h) => rect(1, 1, w - 2, h - 2, 2) + path(`M1 44H${w - 1}M1 68H${w - 1}`, "deco") },
  component: {
    w: 184, h: 70, layout: "row", inset: [8, 10, 8, 26],
    svg: (w, h) => rect(12, 1, w - 13, h - 2, 4) + rect(4, Math.round(h * 0.22), 17, 11, 2) + rect(4, Math.round(h * 0.6), 17, 11, 2),
  },
  chip: {
    w: 176, h: 88, layout: "row", inset: [15, 18, 15, 18],
    svg: (w, h) => {
      const pins: string[] = [];
      for (let i = 1; i <= 5; i++) {
        const x = Math.round((w * i) / 6);
        pins.push(`M${x} 1V8M${x} ${h - 8}V${h - 1}`);
      }
      for (const f of [0.33, 0.67]) pins.push(`M1 ${Math.round(h * f)}H8M${w - 8} ${Math.round(h * f)}H${w - 1}`);
      return rect(8, 8, w - 16, h - 16, 6) + path(pins.join(""), "deco bold");
    },
  },
  cube: {
    w: 180, h: 82, layout: "row", inset: [17, 22, 8, 10],
    svg: (w, h) =>
      path(`M1 13H${w - 14}V${h - 1}H1Z`) +
      path(`M1 13L14 1H${w - 1}L${w - 14} 13Z`, "body shade") +
      path(`M${w - 14} 13L${w - 1} 1V${h - 14}L${w - 14} ${h - 1}Z`, "body shade"),
  },
  rack: {
    w: 180, h: 78, layout: "row", inset: [8, 10, 8, 28],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 4) + path(`M20 1V${h - 1}M6 ${h * 0.28}H15M6 ${h * 0.5}H15M6 ${h * 0.72}H15`, "deco"),
  },
  wall: {
    w: 180, h: 68, layout: "row", inset: [8, 10, 8, 10],
    svg: (w, h) =>
      rect(1, 1, w - 2, h - 2, 3) +
      path(`M1 ${h / 3}H${w - 1}M1 ${(2 * h) / 3}H${w - 1}M${w * 0.25} 1V${h / 3}M${w * 0.75} 1V${h / 3}M${w / 2} ${h / 3}V${(2 * h) / 3}M${w * 0.25} ${(2 * h) / 3}V${h - 1}M${w * 0.75} ${(2 * h) / 3}V${h - 1}`, "deco faint"),
  },
  shield: {
    w: 150, h: 108, layout: "stack", inset: [14, 24, 26, 24],
    svg: (w, h) =>
      path(`M${w / 2} 1L${w - 1} 13V${h * 0.46}C${w - 1} ${h * 0.74} ${w * 0.76} ${h - 10} ${w / 2} ${h - 1}C${w * 0.24} ${h - 10} 1 ${h * 0.74} 1 ${h * 0.46}V13Z`),
  },
  lock: {
    w: 154, h: 104, layout: "stack", inset: [38, 12, 8, 12],
    svg: (w, h) => path(`M${w * 0.32} 34V23A${w * 0.18} ${w * 0.18} 0 0 1 ${w * 0.68} 23V34`, "deco shackle") + rect(1, 32, w - 2, h - 33, 9),
  },
  circle: { w: 116, h: 116, layout: "stack", inset: [20, 14, 16, 14], svg: (w, h) => oval(w / 2, h / 2, w / 2 - 1, h / 2 - 1) },
  doublecircle: {
    w: 116, h: 116, layout: "stack", inset: [22, 16, 18, 16],
    svg: (w, h) => oval(w / 2, h / 2, w / 2 - 1, h / 2 - 1) + oval(w / 2, h / 2, w / 2 - 6, h / 2 - 6, "deco"),
  },
  diamond: { w: 160, h: 116, layout: "stack", inset: [24, 38, 24, 38], svg: (w, h) => path(`M${w / 2} 1L${w - 1} ${h / 2}L${w / 2} ${h - 1}L1 ${h / 2}Z`) },
  cloud: {
    w: 198, h: 106, layout: "row", inset: [38, 34, 12, 30],
    svg: (w, h) =>
      `<path class="body" transform="scale(${w / 100} ${h / 60})" d="M26 58H76A15 15 0 0 0 79 27A22 22 0 0 0 38 17A17 17 0 0 0 18 31A13 13 0 0 0 26 58Z"/>`,
  },
  person: { w: 132, h: 112, layout: "figure", inset: [62, 4, 2, 4], svg: (w) => figure(w / 2) },
  people: {
    w: 148, h: 112, layout: "figure", inset: [62, 4, 2, 4],
    svg: (w) => figure(w / 2 + 16, 0.82, "body back") + figure(w / 2 - 10),
  },
  wave: {
    w: 190, h: 70, layout: "row", inset: [12, 12, 12, 12],
    svg: (w, h) => path(`M1 7Q${w / 4} -1 ${w / 2} 7T${w - 1} 7V${h - 7}Q${w * 0.75} ${h + 1} ${w / 2} ${h - 7}T1 ${h - 7}Z`),
  },
  note: {
    w: 164, h: 96, layout: "row", inset: [10, 12, 12, 12],
    svg: (w, h) => path(`M1 1H${w - 1}V${h - 17}L${w - 17} ${h - 1}H1Z`) + path(`M${w - 1} ${h - 17}H${w - 17}V${h - 1}`, "deco"),
  },
  // A screen on a stand.
  kiosk: {
    w: 164, h: 112, layout: "row", inset: [10, 12, 36, 12],
    svg: (w, h) =>
      rect(1, 1, w - 2, h - 30, 6) + path(`M${w / 2 - 6} ${h - 29}V${h - 9}M${w / 2 + 6} ${h - 29}V${h - 9}`, "deco bold") + rect(w / 2 - 34, h - 9, 68, 8, 3),
  },
  // A list with a bullet per line.
  list: {
    w: 176, h: 72, layout: "row", inset: [8, 10, 8, 24],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 6) + path(`M10 ${h * 0.3}H14M10 ${h / 2}H14M10 ${h * 0.7}H14`, "deco bold"),
  },
  // A grid of cells with a header row and a row number column.
  sheet: {
    w: 184, h: 84, layout: "row", inset: [19, 10, 8, 24],
    svg: (w, h) =>
      rect(1, 1, w - 2, h - 2, 3) + rect(1, 1, w - 2, 14, 3, "tint") + rect(1, 15, 16, h - 16, 0, "tint") +
      path(`M1 15H${w - 1}M17 1V${h - 1}`, "deco") + path(`M${Math.round(w * 0.5)} 1V15M${Math.round(w * 0.76)} 1V15M1 ${Math.round(h * 0.55)}H17M1 ${Math.round(h * 0.78)}H17`, "deco faint"),
  },
  envelope: {
    w: 180, h: 80, layout: "row", inset: [24, 12, 8, 12],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 4) + path(`M2 2L${w / 2} 21L${w - 2} 2`, "deco"),
  },
  // Something standing on a base it runs on.
  platform: {
    w: 182, h: 74, layout: "row", inset: [8, 10, 18, 10],
    svg: (w, h) => rect(1, 1, w - 2, h - 2, 6) + rect(1, h - 14, w - 2, 13, 6, "tint strong") + path(`M1 ${h - 14}H${w - 1}`, "deco"),
  },
  // A page with a seal and two ribbons.
  cert: {
    w: 182, h: 84, layout: "row", inset: [8, 36, 14, 10],
    svg: (w, h) =>
      rect(1, 1, w - 2, h - 12, 4) +
      path(`M${w - 29} ${h - 17}L${w - 32} ${h - 1}L${w - 25} ${h - 5}ZM${w - 15} ${h - 17}L${w - 12} ${h - 1}L${w - 19} ${h - 5}Z`) +
      oval(w - 22, h - 25, 11, 11),
  },
  // A flag with a notch, as on a pole.
  pennant: { w: 188, h: 64, layout: "row", inset: [8, 28, 8, 12], svg: (w, h) => path(`M1 1H${w - 1}L${w - 19} ${h / 2}L${w - 1} ${h - 1}H1Z`) },
  // A speech bubble with its tail at the bottom left.
  bubble: {
    w: 178, h: 86, layout: "row", inset: [8, 10, 24, 10],
    svg: (w, h) =>
      path(`M8 1H${w - 8}Q${w - 1} 1 ${w - 1} 8V${h - 25}Q${w - 1} ${h - 18} ${w - 8} ${h - 18}H46L27 ${h - 1}L31 ${h - 18}H8Q1 ${h - 18} 1 ${h - 25}V8Q1 1 8 1Z`),
  },
};

/** The outline each symbol type is drawn with. Color (by category) and the large icon tell apart types that share an outline. */
export const SHAPE_OF: Record<ElementType, ShapeKind> = {
  actor: "person", team: "people", organization: "temple",
  frontend: "browser", mobile: "phone", desktop: "monitor", cli: "terminal", kiosk: "kiosk", extension: "browser", screen: "window",
  uicomponent: "pill", statestore: "disk",
  gateway: "gate", service: "hexagon", server: "rack", function: "parallelogram", worker: "octagon", job: "rounded", workflow: "chevron",
  api: "bracket", endpoint: "tag", usecase: "ellipse", adapter: "trapezoid", middleware: "gate",
  database: "cylinder", nosql: "cylinder", cache: "disk", searchindex: "stack", storage: "bucket", warehouse: "house",
  timeseries: "cylinder", vector: "cylinder", graphdb: "cylinder", spreadsheet: "sheet", file: "page", entity: "table", enum: "list",
  queue: "pipe", topic: "pipe", event: "doublecircle", webhook: "parallelogram", notification: "envelope", realtime: "wave",
  cdn: "cloud", loadbalancer: "circle", dns: "tag", vm: "rack", container: "cube", cluster: "octagon", hosting: "platform", mesh: "octagon",
  network: "dashbox", region: "cloud",
  identity: "shield", waf: "wall", secrets: "lock", policy: "shield", certificate: "cert", audit: "document",
  external: "dashbox", enterprise: "temple", integration: "rounded",
  mlmodel: "circle", agent: "rounded", prompt: "page", aitool: "pill", mcp: "hexagon", knowledge: "stack", evaluation: "box",
  pipeline: "chevron", stream: "wave", report: "document", analytics: "rounded",
  device: "chip", edge: "chip", firmware: "chip",
  repo: "folder", cicd: "chevron", registry: "bucket", iac: "page", test: "box", environment: "stack", config: "rounded", monitoring: "monitor",
  logging: "document", runbook: "document",
  flowchart: "chevron", inputoutput: "parallelogram", subprocess: "subprocess", multidocument: "multidocument",
  preparation: "hexagon", manualinput: "manualinput", manualoperation: "trapezoid", connector: "connector", offpage: "offpage", display: "display",
  process: "chevron", startend: "pill", task: "processbox", decision: "diamond", timer: "delay", statemachine: "ellipse", document: "document",
  rule: "box", capability: "rounded", goal: "pennant", pricing: "tag",
  module: "folder", component: "component", library: "stack", class: "classbox", interface: "circle", plugin: "box", script: "terminal",
  note: "note", adr: "page", question: "bubble", risk: "octagon", quality: "pennant",
};
