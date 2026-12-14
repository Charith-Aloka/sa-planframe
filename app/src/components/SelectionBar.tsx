import { useNodes, useReactFlow, useViewport } from "@xyflow/react";
import { useState } from "react";
import { useStore } from "../store/useStore";
import { Icon } from "./Icon";
import { MOD } from "./right/common";

/**
 * Floats at the top-left of the selection once two or more symbols are selected,
 * so grouping, duplicating and deleting them is one click away.
 */
export function SelectionBar() {
  const nodes = useNodes();
  useViewport(); // follow panning and zooming
  const rf = useReactFlow();
  const { groupSelection, duplicateSelection, askDelete, createFeatureFromSelection, setBuild, alignSelection } = useStore.getState();
  const [aligning, setAligning] = useState(false);

  const picked = nodes.filter((n) => n.type === "element" && n.selected);
  if (picked.length < 2) return null;

  const area = document.querySelector(".flow-area")?.getBoundingClientRect();
  const corner = rf.flowToScreenPosition({
    x: Math.min(...picked.map((n) => n.position.x)),
    y: Math.min(...picked.map((n) => n.position.y)),
  });
  const left = Math.max(8, corner.x - (area?.left ?? 0));
  const top = Math.max(8, corner.y - (area?.top ?? 0) - 46);

  return (
    <div className="sel-bar" style={{ left, top }} role="toolbar" aria-label="Selected symbols">
      <span className="sb-count">{picked.length} selected</span>
      <button type="button" className="sb-group" onClick={groupSelection} title={`Put them in a box (${MOD}+G)`}>
        <Icon name="group" size={14} /> Group
        <kbd>{MOD}+G</kbd>
      </button>
      <button type="button" className="sb-feature" onClick={createFeatureFromSelection} title="Create a feature that goes through these symbols">
        <Icon name="feature" size={14} /> Feature
      </button>
      <button type="button" className="sb-built" onClick={() => setBuild(picked.map((n) => n.id), "done")} title="Mark them as built (the Build section keeps track)">
        <Icon name="check" size={14} /> Built
      </button>
      <span className="sb-align-wrap">
        <button type="button" className={`sb-icon${aligning ? " on" : ""}`} onClick={() => setAligning(!aligning)} title="Line them up or space them evenly" aria-label="Align" aria-expanded={aligning}>
          <AlignIcon />
        </button>
        {aligning && (
          <span className="sb-align" role="menu" aria-label="Align">
            {ALIGN.map(([how, label, keys]) => (
              <button
                key={how}
                type="button"
                role="menuitem"
                title={`${label}${keys ? ` (${keys})` : ""}`}
                aria-label={label}
                onClick={() => {
                  alignSelection(how);
                  setAligning(false);
                }}
              >
                <AlignGlyph how={how} />
              </button>
            ))}
          </span>
        )}
      </span>
      <button type="button" className="sb-icon" onClick={duplicateSelection} title={`Duplicate (${MOD}+D)`} aria-label="Duplicate">
        <Icon name="copy" size={14} />
      </button>
      <button type="button" className="sb-icon danger" onClick={askDelete} title="Delete (Del)" aria-label="Delete">
        <Icon name="trash" size={14} />
      </button>
    </div>
  );
}

type How = "left" | "center" | "right" | "top" | "middle" | "bottom" | "spread-x" | "spread-y";
const ALIGN: [How, string, string][] = [
  ["left", "Line up left edges", ""],
  ["center", "Line up centers", ""],
  ["right", "Line up right edges", ""],
  ["top", "Line up tops", ""],
  ["middle", "Line up middles", ""],
  ["bottom", "Line up bottoms", ""],
  ["spread-x", "Space evenly across", ""],
  ["spread-y", "Space evenly down", ""],
];

function AlignIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M2 2v12" />
      <rect x="4" y="3.5" width="9" height="3" rx="0.8" />
      <rect x="4" y="9.5" width="6" height="3" rx="0.8" />
    </svg>
  );
}

/** Small drawings of each way to line boxes up. */
function AlignGlyph({ how }: { how: How }) {
  const bars: Record<How, string> = {
    left: "M2 2v12 M4 4h9 M4 10h6",
    center: "M8 2v12 M3 5h10 M5 11h6",
    right: "M14 2v12 M3 4h9 M6 10h6",
    top: "M2 2h12 M4 4v9 M10 4v6",
    middle: "M2 8h12 M5 3v10 M11 5v6",
    bottom: "M2 14h12 M4 3v9 M10 6v6",
    "spread-x": "M2 3v10 M14 3v10 M7 5v6 M9 5v6",
    "spread-y": "M3 2h10 M3 14h10 M5 7h6 M5 9h6",
  };
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d={bars[how]} />
    </svg>
  );
}
