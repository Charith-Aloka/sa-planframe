// The diagram on screen as a picture, for documents and slides: the whole of it at full size, not just the part in
// view. A drawn diagram (the system, a drawn inner view, an ER diagram) is taken from its canvas; a built view (the
// layers of a service, a sequence) from its page.

import { toPng, toSvg } from "html-to-image";
import { slugify } from "../model/paths";

export type ImageFormat = "png" | "svg";

/** What the middle of the window shows that can become a picture, or null. */
export function exportable(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".flow-area .react-flow__viewport") ?? document.querySelector<HTMLElement>(".flow-area .zoom-content");
}

const box = (el: HTMLElement) => {
  const m = /translate\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(el.style.transform);
  return m ? { x: Number(m[1]), y: Number(m[2]), w: el.offsetWidth, h: el.offsetHeight } : null;
};

function save(name: string, url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Save the diagram shown as an image file named after the project and the view. Returns the file name. */
export async function exportImage(format: ImageFormat, title: string): Promise<string> {
  const target = exportable();
  if (!target) throw new Error("Open a diagram first: the system, a service's inside or a database.");
  const background = getComputedStyle(document.body).getPropertyValue("--canvas").trim() || "#ffffff";
  const name = `${slugify(title) || "diagram"}.${format}`;
  const pad = 40;
  let options: Parameters<typeof toPng>[1];
  if (target.classList.contains("react-flow__viewport")) {
    // Every box on the diagram, wherever the view is: the picture is their bounds at full size.
    const boxes = [...target.querySelectorAll<HTMLElement>(".react-flow__node")].flatMap((n) => {
      const b = box(n);
      return b && b.w > 0 && !n.classList.contains("react-flow__node-band") ? [b] : [];
    });
    if (!boxes.length) throw new Error("There is nothing on this diagram yet.");
    const x = Math.min(...boxes.map((b) => b.x)) - pad;
    const y = Math.min(...boxes.map((b) => b.y)) - pad - 12;
    const width = Math.ceil(Math.max(...boxes.map((b) => b.x + b.w)) + pad - x);
    const height = Math.ceil(Math.max(...boxes.map((b) => b.y + b.h)) + pad - y);
    options = { backgroundColor: background, width, height, pixelRatio: 2, style: { width: `${width}px`, height: `${height}px`, transform: `translate(${-x}px, ${-y}px) scale(1)` } };
  } else {
    // A built view: the whole page at 100%, whatever the zoom on screen.
    const width = Math.ceil(target.scrollWidth / (Number(target.style.zoom) || 1));
    const height = Math.ceil(target.scrollHeight / (Number(target.style.zoom) || 1));
    options = { backgroundColor: background, width, height, pixelRatio: 2, style: { zoom: "1" } };
  }
  // The selection bar, hover buttons and handles are not part of the picture.
  const filter = (n: HTMLElement) => !(n.classList?.contains("node-plus") || n.classList?.contains("react-flow__handle") || n.classList?.contains("sel-bar"));
  const url = format === "png" ? await toPng(target, { ...options, filter }) : await toSvg(target, { ...options, filter });
  save(name, url);
  return name;
}
