import { useStore } from "../store/useStore";
import { Icon } from "./Icon";

/**
 * The Hand and Select tools, shown at the start of every view's bar. One choice for all views:
 * on the drawn diagram Hand drags the canvas and Select draws a selection box; in the other views
 * Hand drags the page around and Select leaves the mouse free to click and select text.
 */
export function ToolSwitch({ canvas = false }: { canvas?: boolean }) {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const hand = canvas
    ? "Hand (H): drag to move around the diagram, mouse wheel to zoom, Shift+drag to select several"
    : "Hand (H): drag anywhere to move around; a click still opens things";
  const select = canvas
    ? "Select (V): drag to select several, Space+drag to move around, mouse wheel to zoom"
    : "Select (V): click to pick things and drag to select text; the wheel scrolls";
  return (
    <div className="tb-tools" role="radiogroup" aria-label="Mouse tool">
      <button type="button" role="radio" aria-label="Hand tool" aria-checked={tool === "hand"} className={`tb tool${tool === "hand" ? " on" : ""}`} title={hand} onClick={() => setTool("hand")}>
        <Icon name="hand" size={17} />
      </button>
      <button type="button" role="radio" aria-label="Select tool" aria-checked={tool === "select"} className={`tb tool${tool === "select" ? " on" : ""}`} title={select} onClick={() => setTool("select")}>
        <Icon name="select" size={16} />
      </button>
    </div>
  );
}
