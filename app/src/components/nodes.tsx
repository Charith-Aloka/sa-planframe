import { memo } from "react";
import { EdgeLabelRenderer, Handle, NodeResizer, Position, getBezierPath, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import { buildLabel, type BuildCount } from "../model/build";
import { TYPES } from "../model/catalog";
import { ZONES } from "../model/securityLists";
import type { BuildStatus, ElementType, PlanElement, Zone } from "../model/types";
import { useStore } from "../store/useStore";
import { Icon } from "./Icon";
import { SHAPE_OF, SHAPES } from "./shapes";

export type ElementNodeData = {
  el: PlanElement; isRef: boolean; state: "" | "sel" | "dim"; hasInner: boolean;
  /** Set on the Security section's diagram: the part's trust zone, shown as its color and a tag. */
  zone?: Zone | null;
  /**
   * How far it is built: a small mark once it is being built, built or was added while building. On the Build
   * section's diagram (`view`) it is the box's color and a tag, with how much of what is inside is built.
   */
  build?: { status: BuildStatus; unplanned: boolean; view: boolean; inside: BuildCount | null } | null;
  /** Shows "+" on its sides while hovered, to add the next box joined to it. */
  quick?: boolean;
  /** Showing the system at the end of a phase: when this part only comes later, which phase it comes in. Faded. */
  later?: string;
};

/** A "+" beside a box asks the diagram for the quick-add menu there. */
export const QUICK_ADD = "planner:quick-add";
export type QuickAddEvent = CustomEvent<{ from: string; side: "left" | "right" | "below"; x: number; y: number }>;
export type ElementNodeT = Node<ElementNodeData, "element">;

export type FrameNodeData = {
  label: string;
  tone: "group" | "boundary";
  /** Color family of the outline: the owner's category for an inner view, neutral for groups. */
  color: string;
  hi: boolean;
  selected: boolean;
  /** Off in View only: the corners do not resize it. */
  resizable: boolean;
  count: number;
};
export type FrameNodeT = Node<FrameNodeData, "frame">;

export type BandNodeData = {
  label: string; index: number;
  /** A box around one app's endpoints in a backend's API band, or the shared ones: the app's type, or null. */
  box?: { app: ElementType | null };
};
export type BandNodeT = Node<BandNodeData, "band">;

/**
 * A layer band inside a service or an app: a tinted column with its name, behind the symbols. Or, in a backend
 * several apps call, a dashed box in the API band around the endpoints one app uses, named at its top.
 */
export function BandNode({ data }: NodeProps<BandNodeT>) {
  if (data.box) {
    const { app } = data.box;
    return (
      <div className={`apibox${app ? ` tone-${TYPES[app].tone}` : " shared"}`}>
        <span className="apibox-label">
          {app && <Icon name={app} size={11} />}
          <span>{data.label}</span>
        </span>
      </div>
    );
  }
  return (
    <div className={`band band-${data.index % 2}`}>
      <span className="band-label">{data.label}</span>
    </div>
  );
}

export type RelationEdgeData = {
  kind: string; async: boolean; state: "" | "hi" | "hov" | "dim"; label: string; isStep: boolean;
  /** How far from the middle of its side each end sits, so lines on one side spread out. */
  sourceOffset?: number; targetOffset?: number;
  /** A flowchart return arrow runs on a separate rail above the steps. */
  loopY?: number;
  /** On the Security section's diagram: a line between zones that something protects (ok) or nothing does (bad). */
  zone?: "ok" | "bad" | "none";
  /** Showing the system at the end of a phase: a line to a part that only comes later. Faded. */
  later?: boolean;
};
export type RelationEdgeT = Edge<RelationEdgeData, "relation">;

const prop = (el: PlanElement, key: string) => el.props.find(([k]) => k === key)?.[1] ?? "";

/** A box is drawn again only when what it shows changes, not on every change to the project. */
const sameBuild = (a: ElementNodeData["build"], b: ElementNodeData["build"]) =>
  a === b || (!!a && !!b && a.status === b.status && a.unplanned === b.unplanned && a.view === b.view && a.inside?.done === b.inside?.done && a.inside?.total === b.inside?.total);
export const ElementNode = memo(
  ElementNodeView,
  (a, b) =>
    a.id === b.id && a.data.el === b.data.el && a.data.isRef === b.data.isRef && a.data.state === b.data.state && a.data.hasInner === b.data.hasInner &&
    a.data.zone === b.data.zone && a.data.quick === b.data.quick && a.data.later === b.data.later && sameBuild(a.data.build, b.data.build),
);

function ElementNodeView({ data }: NodeProps<ElementNodeT>) {
  const { el, isRef, state, hasInner, zone, build, quick, later } = data;
  const bview = build?.view ? build : null;
  const isEndpoint = el.type === "endpoint";
  const method = isEndpoint ? prop(el, "method") || el.name.split(" ")[0] : "";
  const path = isEndpoint ? prop(el, "path") || el.name.split(" ").slice(1).join(" ") : "";
  const info = TYPES[el.type];
  const kind = SHAPE_OF[el.type];
  const shape = SHAPES[kind];
  const [top, right, bottom, left] = shape.inset;
  const hint = isRef
    ? `${info.label}: ${el.name}. A reference; double-click to open its home view.`
    : hasInner
      ? `${info.label}: ${el.name}. Double-click to go inside.`
      : `${info.label}: ${el.name}`;
  return (
    <div
      className={`node shape-${kind} layout-${shape.layout} tone-${info.tone} type-${el.type}${isRef ? " is-ref" : ""}${state ? ` is-${state}` : ""}${zone ? ` zone-${zone}` : ""}${bview ? ` build-${bview.status}${bview.unplanned ? " build-added" : ""}` : ""}${later ? " is-later" : ""}`}
      style={{ width: shape.w, height: shape.h }}
      title={later ? `${hint}. Needed only from ${later}.` : zone ? `${info.label}: ${el.name}. ${ZONES.find((z) => z.id === zone)?.label} zone.` : build ? `${hint}. ${buildText(build)}` : hint}
    >
      {later && <span className="node-later">{later}</span>}
      {zone && <span className="node-zone">{ZONES.find((z) => z.id === zone)?.label}</span>}
      {bview && (
        <span className="node-build">
          {bview.unplanned ? "Added · " : ""}
          {buildLabel(bview.status)}
          {bview.inside && bview.inside.total > 0 && <b> {bview.inside.done}/{bview.inside.total}</b>}
        </span>
      )}
      <svg className="node-shape" width={shape.w} height={shape.h} viewBox={`0 0 ${shape.w} ${shape.h}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: shape.svg(shape.w, shape.h) }} />
      <Handle type="target" position={Position.Left} id="l" />
      {/* Routing-only handles, so a line leaves and arrives on whichever sides face the other box. */}
      <Handle type="source" position={Position.Left} id="ls" isConnectable={false} className="route-handle" />
      <Handle type="target" position={Position.Right} id="rt" isConnectable={false} className="route-handle" />
      <Handle type="source" position={Position.Top} id="ts" isConnectable={false} className="route-handle" />
      <Handle type="target" position={Position.Top} id="tt" isConnectable={false} className="route-handle" />
      <Handle type="source" position={Position.Bottom} id="bs" isConnectable={false} className="route-handle" />
      <Handle type="target" position={Position.Bottom} id="bt" isConnectable={false} className="route-handle" />
      <div className="node-content" style={{ top, right, bottom, left }}>
        {shape.layout !== "figure" && (
          <span className="node-icon">
            <Icon name={el.type} size={shape.layout === "stack" ? 24 : 22} />
          </span>
        )}
        <span className="node-text">
          <span className="node-kind">
            <span className="nk-label">{isEndpoint ? method : info.label}</span>
            <span className="nk-id">{el.id}</span>
            {isRef && <Icon name="link" size={11} className="node-badge" />}
            {build && !bview && build.unplanned && <Icon name="flag" size={11} className="node-badge node-added" />}
            {build && !bview && build.status === "done" && <Icon name="check" size={12} className="node-badge node-built" />}
            {build && !bview && build.status === "building" && <span className="node-badge node-building" aria-hidden="true" />}
            {hasInner && !isRef && <Icon name="layers" size={12} className="node-badge" />}
          </span>
          {/* Long API paths wrap after a slash, never in the middle of a word. */}
          <span className={isEndpoint ? "node-name mono" : "node-name"}>{isEndpoint ? path.replace(/\//g, "/​") : el.name}</span>
          {el.sub && !isEndpoint && <span className="node-sub">{el.sub}</span>}
        </span>
      </div>
      <Handle type="source" position={Position.Right} id="r" />
      {/* Each "+" sits in a strip that starts past the box's connection dot: the strip belongs to the box, so moving the
          mouse from the box to its "+" never leaves the box, and the strip never covers a dot. */}
      {quick &&
        (["right", "below", "left"] as const).map((side) => (
          <span key={side} className={`plus-slot slot-${side} nodrag nopan`}>
            <button
              type="button"
              className={`node-plus plus-${side} nodrag nopan`}
              title={side === "left" ? `Add what comes into ${el.name}` : `Add what ${el.name} goes to`}
              aria-label={`Add a box ${side === "left" ? "before" : "after"} ${el.name}`}
              onClick={(e) => {
                e.stopPropagation();
                window.dispatchEvent(new CustomEvent(QUICK_ADD, { detail: { from: el.id, side, x: e.clientX, y: e.clientY } }));
              }}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <Icon name="plus" size={11} />
            </button>
          </span>
        ))}
    </div>
  );
}

/** A part's build status in words, for its tooltip. */
function buildText(b: NonNullable<ElementNodeData["build"]>): string {
  const what = b.status === "done" ? "Built" : b.status === "building" ? "Being built" : "Not built yet";
  const inside = b.inside?.total ? `; ${b.inside.done} of ${b.inside.total} parts inside built` : "";
  return `${what}${inside}${b.unplanned ? ". Added while building, not planned first" : ""}.`;
}

/**
 * A group box, or the outline of the element an inner view opens from. Both move by their
 * title bar (taking what is inside along) and resize by their corners once selected.
 */
export function FrameNode({ id, data }: NodeProps<FrameNodeT>) {
  const isGroup = data.tone === "group";
  return (
    <div className={`frame frame-${data.tone} tone-${data.color}${data.hi ? " is-hi" : ""}${data.selected ? " is-sel" : ""}`}>
      <NodeResizer
        isVisible={data.selected && data.resizable}
        minWidth={180}
        minHeight={110}
        handleClassName="frame-resize-handle"
        lineClassName="frame-resize-line"
        onResizeEnd={(_e, r) => useStore.getState().resizeFrame(id, { x: r.x, y: r.y, w: r.width, h: r.height })}
      />
      <div
        className="frame-head"
        title={`Drag to move ${isGroup ? "the box and its grouped symbols" : "the outline and everything inside"}. Click to select, then drag the corners to resize.`}
      >
        <Icon name={isGroup ? "group" : "layers"} size={12} />
        <span className="frame-label">{data.label}</span>
        {isGroup && <span className="frame-count">{data.count}</span>}
      </div>
      <Handle type="target" position={Position.Bottom} isConnectable={isGroup} />
    </div>
  );
}

/** A point moved along the side it sits on. */
const along = (x: number, y: number, side: Position, by = 0): [number, number] => (side === Position.Left || side === Position.Right ? [x, y + by] : [x + by, y]);

export function RelationEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<RelationEdgeT>) {
  const [sx, sy] = along(sourceX, sourceY, sourcePosition, data?.sourceOffset);
  const [tx, ty] = along(targetX, targetY, targetPosition, data?.targetOffset);
  // Both ends on the same side (two boxes in one column, rounded past the boxes between): a bow out to that side.
  const bow = sourcePosition === targetPosition && (sourcePosition === Position.Left || sourcePosition === Position.Right);
  const reach = (sourcePosition === Position.Left ? -1 : 1) * (36 + Math.abs(ty - sy) * 0.18);
  const rail = data?.loopY;
  const [path, labelX, labelY] = rail !== undefined
    ? [`M${sx},${sy} L${sx},${rail + 12} Q${sx},${rail} ${sx - 12},${rail} L${tx + 12},${rail} Q${tx},${rail} ${tx},${rail + 12} L${tx},${ty}`, (sx + tx) / 2, rail]
    : bow
    ? [`M${sx},${sy} C${sx + reach},${sy} ${tx + reach},${ty} ${tx},${ty}`, (sx + tx) / 2 + reach * 0.75, (sy + ty) / 2]
    : getBezierPath({ sourceX: sx, sourceY: sy, sourcePosition, targetX: tx, targetY: ty, targetPosition });
  const state = data?.state ?? "";
  const zone = data?.zone;
  const marker = zone === "bad" || zone === "ok" ? `url(#arrow-${zone})` : state === "hi" || state === "hov" ? "url(#arrow-hi)" : "url(#arrow)";
  return (
    <>
      <path
        id={id}
        d={path}
        fill="none"
        className={`rel-path${data?.async ? " is-async" : ""}${state ? ` is-${state}` : ""}${zone ? ` is-zone-${zone}` : ""}${data?.later ? " is-later" : ""}`}
        markerEnd={marker}
      />
      <path d={path} fill="none" className="rel-hit" />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            className={`edge-label${data.isStep ? " is-step" : ""}${zone === "bad" || zone === "ok" ? ` is-zone-${zone}` : ""}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** Arrowheads shared by every edge; colored through CSS tokens so both themes work. */
export function ArrowDefs() {
  const marker = (id: string, cls: string) => (
    <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto">
      <path d="M0,1 L9,5 L0,9 z" className={cls} />
    </marker>
  );
  return (
    <svg className="arrow-defs" aria-hidden="true">
      <defs>
        {marker("arrow", "arrow")}
        {marker("arrow-hi", "arrow-hi")}
        {marker("arrow-ok", "arrow-ok")}
        {marker("arrow-bad", "arrow-bad")}
      </defs>
    </svg>
  );
}
