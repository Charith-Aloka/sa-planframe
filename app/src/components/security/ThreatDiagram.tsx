import {
  Background, BackgroundVariant, BaseEdge, ConnectionMode, Controls, EdgeLabelRenderer, Handle, MarkerType, NodeResizer, Position, ReactFlow,
  ReactFlowProvider, applyNodeChanges, getBezierPath, useReactFlow,
  type Connection, type Edge, type EdgeProps, type FinalConnectionState, type Node, type NodeChange, type NodeProps,
} from "@xyflow/react";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { plural, TYPES } from "../../model/catalog";
import { threatDrawingContent } from "../../model/content";
import { addThreat } from "../../model/security";
import { STRIDE, ZONES } from "../../model/securityLists";
import { DFD_KINDS, DFD_SIZE, KIND_LABEL, dfdKind, factLabel, factsFor, nextTmId, threatModelOf, type ThreatCount, type ThreatModel, type TmFlowRef } from "../../model/threatModel";
import { analysedIds, reviewOf, threatsFor, threatsToGenerate } from "../../model/threatRules";
import type { DfdKind, ThreatModelDoc, TmFact, Zone } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { short } from "../ConfirmDelete";
import { exportImage } from "../exportImage";
import { Icon, type IconName } from "../Icon";
import { useTheme } from "../Theme";
import { Toast } from "../Toast";
import { SecSideResizer, useSecSideWidth } from "./Security";
import { ThreatCard, ThreatTabs, useThreatTargets } from "./ThreatsPage";

// The threat model drawn: a data flow diagram as in Microsoft's Threat Modeling Tool. It starts drawn from the plan:
// its parts in their trust zones, its lines as data flows. Everything can then be changed here: parts and boundaries
// moved and resized, boundaries of one's own drawn, shapes and flows added that the plan does not have, parts left
// off, facts set, things put out of scope. A part dropped into a trust zone's boundary moves to that zone in the plan;
// a flow drawn between two parts of the plan is a line in the plan. The rest is kept in threat-model.json.

type DfdData = { name: string; sub: string; icon: IconName; kind: DfdKind; count: ThreatCount; on: boolean; out: boolean; editing: boolean; only: boolean };
type Box = { x: number; y: number; w: number; h: number };
type BoundaryData = { name: string; zone?: Zone; on: boolean; editing: boolean; resize: (box: Box) => void };
type FlowData = { label: string; count: ThreatCount; tone: "bad" | "ok" | "plain"; on: boolean; out: boolean; pick: () => void };
type Save = (change: (doc: ThreatModelDoc) => void, opts?: { zone?: { id: string; zone: Zone }; toast?: string; key?: string }) => void;

const SIDES = [Position.Left, Position.Right, Position.Top, Position.Bottom];
const zoneInfo = (z?: Zone | null) => ZONES.find((x) => x.id === z);
const SHAPE_ICON: Record<DfdKind, IconName> = { interactor: "actor", process: "service", store: "database" };
const NEW_NAME: Record<DfdKind, string> = { interactor: "New external interactor", process: "New process", store: "New data store" };
const DRAG = "application/x-nex6one-threat";

function Badge({ count }: { count: ThreatCount }) {
  if (!count.total) return null;
  return count.open ? (
    <span className={`dfd-badge sev-${count.worst}`} title={`${count.open} open threat${count.open === 1 ? "" : "s"} of ${count.total}`}>
      {count.open}
    </span>
  ) : (
    <span className="dfd-badge done" title={`${count.total} threat${count.total === 1 ? "" : "s"}, none open`}>
      <Icon name="check" size={10} />
    </span>
  );
}

function DfdNode({ data }: NodeProps<Node<DfdData>>) {
  return (
    <div className={`dfd dfd-${data.kind}${data.on ? " on" : ""}${data.out ? " out" : ""}${data.only ? " only" : ""}`} title={`${KIND_LABEL[data.kind]}: ${data.name}`}>
      {SIDES.map((side) => (
        <Handle key={side} type="source" id={side} position={side} isConnectable={data.editing} />
      ))}
      <span className="dfd-icon">
        <Icon name={data.icon} size={15} />
      </span>
      <span className="dfd-name">{data.name}</span>
      <span className="dfd-type">{data.out ? "Out of scope" : data.sub}</span>
      <Badge count={data.count} />
    </div>
  );
}

function BoundaryNode({ data }: NodeProps<Node<BoundaryData>>) {
  return (
    <div className={`dfd-boundary${data.zone ? ` zone-${data.zone}` : " own"}${data.on ? " on" : ""}`}>
      {data.editing && (
        <NodeResizer
          isVisible={data.on}
          minWidth={120}
          minHeight={90}
          lineClassName="dfd-resize-line"
          handleClassName="dfd-resize-handle"
          onResizeEnd={(_e, b) => data.resize({ x: b.x, y: b.y, w: b.width, h: b.height })}
        />
      )}
      {/* Its border and its name take the clicks; inside it, what it holds does. */}
      <span className="dfd-edge top" />
      <span className="dfd-edge bottom" />
      <span className="dfd-edge left" />
      <span className="dfd-edge right" />
      <span className="dfd-boundary-label">
        Trust boundary · <b>{data.name}</b>
      </span>
    </div>
  );
}

function FlowEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, data }: EdgeProps<Edge<FlowData>>) {
  const [path, x, y] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  if (!data) return null;
  return (
    <>
      <BaseEdge path={path} markerEnd={markerEnd} className={`dfd-flow tone-${data.tone}${data.on ? " on" : ""}${data.out ? " out" : ""}`} interactionWidth={16} />
      {/* What travels is written on the flows of what is picked; the others show only their threats, so many flows stay readable. */}
      {(data.on || data.count.total > 0) && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className={`dfd-flow-label nodrag nopan tone-${data.tone}${data.on ? " on" : " bare"}`}
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
            title={data.label}
            onClick={data.pick}
          >
            {data.on && (data.label || "data flow")}
            <Badge count={data.count} />
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { dfd: DfdNode, boundary: BoundaryNode };
const edgeTypes = { flow: FlowEdge };

/** Which sides a flow leaves and reaches its ends by, from where they are drawn. */
function sides(a: Box, b: Box): [Position, Position] {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  if (Math.abs(dx) > 60) return dx > 0 ? [Position.Right, Position.Left] : [Position.Left, Position.Right];
  return dy > 0 ? [Position.Bottom, Position.Top] : [Position.Top, Position.Bottom];
}
const boxOf = (n: Node): Box => ({ x: n.position.x, y: n.position.y, w: Number(n.width ?? 0), h: Number(n.height ?? 0) });
const centerIn = (n: Box, b: Box) => n.x + n.w / 2 >= b.x && n.x + n.w / 2 <= b.x + b.w && n.y + n.h / 2 >= b.y && n.y + n.h / 2 <= b.y + b.h;
const within = (n: Box, b: Box) => n.x >= b.x && n.y >= b.y && n.x + n.w <= b.x + b.w && n.y + n.h <= b.y + b.h;
const isTyping = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

/** Keep the drawing, starting from the drawing as it stands now (all of it placed). */
const save: Save = (change, opts) => {
  const doc = structuredClone(threatModelOf(useStore.getState().project).doc);
  change(doc);
  useStore.getState().saveThreatModel(doc, opts);
};

export function ThreatDiagram() {
  return (
    <ReactFlowProvider>
      <Diagram />
    </ReactFlowProvider>
  );
}

function Diagram() {
  const project = useStore((s) => s.project);
  const theme = useTheme();
  const editing = useEditing();
  const rf = useReactFlow();
  const area = useRef<HTMLDivElement>(null);
  const model = useMemo(() => threatModelOf(project), [project]);
  const sideWidth = useSecSideWidth();
  const [sel, setSel] = useState<string | null>(null);
  const picked = sel && (model.node(sel) || model.flow(sel) || model.boundaries.some((b) => b.id === sel)) ? sel : null;

  const computed = useMemo<Node[]>(() => {
    const boundaries: Node[] = [...model.boundaries]
      // Larger boundaries under smaller ones, so one drawn inside another can be picked.
      .sort((a, b) => b.w * b.h - a.w * a.h)
      .map((b, i) => ({
        id: b.id, type: "boundary", position: { x: b.x, y: b.y }, width: b.w, height: b.h, zIndex: -100 + i,
        draggable: editing, selectable: false, focusable: false,
        data: { name: b.name, zone: b.zone, on: picked === b.id, editing, resize: (box: Box) => save((d) => Object.assign(d.boundaries.find((x) => x.id === b.id) ?? {}, box)) },
      }));
    const elements: Node[] = model.nodes.map((n) => ({
      id: n.id, type: "dfd", position: { x: n.x, y: n.y }, width: n.w, height: n.h, draggable: editing,
      data: {
        name: n.name, kind: n.kind, count: model.count(n.id), on: picked === n.id, out: model.outOfScope(n.id) !== null, editing, only: !n.el,
        sub: n.el ? TYPES[n.el.type].label : "Drawn here", icon: n.el ? n.el.type : SHAPE_ICON[n.kind],
      },
    }));
    return [...boundaries, ...elements];
  }, [model, picked, editing]);
  const [nodes, setNodes] = useState<Node[]>(computed);
  useEffect(() => setNodes(computed), [computed]);
  const current = useRef(nodes);
  current.current = nodes;

  const edges = useMemo<Edge[]>(() => {
    const box = new Map(nodes.map((n) => [n.id, boxOf(n)]));
    return model.flows.flatMap((f) => {
      const a = box.get(f.from);
      const b = box.get(f.to);
      if (!a || !b) return [];
      const [from, to] = sides(a, b);
      const tone: FlowData["tone"] = model.crossing(f).crosses ? (model.fact(f.id, "encrypted").value ? "ok" : "bad") : "plain";
      const on = picked === f.id || picked === f.from || picked === f.to;
      const edge: Edge<FlowData> = {
        id: f.id, source: f.from, target: f.to, sourceHandle: from, targetHandle: to, type: "flow",
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: tone === "bad" ? "var(--danger)" : "var(--ink-3)" },
        data: { label: f.label, count: model.count(f.id), tone, on, out: model.outOfScope(f.id) !== null, pick: () => setSel(f.id) },
      };
      return [edge];
    });
  }, [model, nodes, picked]);

  // Dragging a boundary carries what is in it.
  const drag = useRef<{ id: string; at: Map<string, { x: number; y: number }> } | null>(null);
  const onDragStart = (node: Node) => {
    const at = new Map([[node.id, { ...node.position }]]);
    if (node.type === "boundary") {
      const b = boxOf(node);
      for (const n of current.current) {
        if (n.id === node.id) continue;
        if (n.type === "dfd" ? centerIn(boxOf(n), b) : within(boxOf(n), b)) at.set(n.id, { ...n.position });
      }
    }
    drag.current = { id: node.id, at };
  };
  const onDrag = (node: Node) => {
    const d = drag.current;
    if (!d || node.type !== "boundary") return;
    const start = d.at.get(node.id) as { x: number; y: number };
    const dx = node.position.x - start.x;
    const dy = node.position.y - start.y;
    setNodes((ns) => ns.map((n) => (n.id !== node.id && d.at.has(n.id) ? { ...n, position: { x: (d.at.get(n.id)?.x ?? 0) + dx, y: (d.at.get(n.id)?.y ?? 0) + dy } } : n)));
  };
  const onDragStop = (node: Node) => {
    const d = drag.current;
    drag.current = null;
    const moved = d ? [...d.at.keys()] : [node.id];
    const byId = new Map(current.current.map((n) => [n.id, n]));
    let zone: { id: string; zone: Zone } | undefined;
    let toast: string | undefined;
    // A part of the plan dropped into another trust zone's boundary moves to that zone.
    const n = model.node(node.id);
    if (n?.el) {
      const box = boxOf(byId.get(node.id) ?? node);
      const into = model.boundaries.filter((b) => b.zone && centerIn(box, b)).sort((a, b) => a.w * a.h - b.w * b.h)[0];
      if (into?.zone && into.zone !== n.zone) {
        zone = { id: n.id, zone: into.zone };
        toast = `${n.name} is now in the ${zoneInfo(into.zone)?.label} zone: its zone field says so, and the Security checks read it.`;
      }
    }
    save(
      (doc) => {
        for (const id of moved) {
          const at = byId.get(id)?.position;
          if (!at) continue;
          const b = doc.boundaries.find((x) => x.id === id);
          const s = doc.shapes.find((x) => x.id === id);
          if (b) Object.assign(b, { x: at.x, y: at.y });
          else if (s) Object.assign(s, { x: at.x, y: at.y });
          else doc.at[id] = { x: at.x, y: at.y };
        }
      },
      { zone, toast },
    );
  };

  // A new shape or boundary: where it was dropped, or in the middle of the view.
  const place = (kind: DfdKind | "boundary", at?: { x: number; y: number }) => {
    const r = area.current?.getBoundingClientRect();
    const want = at ?? (r ? rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 });
    // A shape goes where it was put, or the nearest place where it covers nothing else.
    const size = kind === "boundary" ? { w: 0, h: 0 } : DFD_SIZE[kind];
    const taken = current.current.filter((n) => n.type === "dfd").map(boxOf);
    const free = (x: number, y: number) => !taken.some((b) => x - size.w / 2 < b.x + b.w + 16 && b.x < x + size.w / 2 + 16 && y - size.h / 2 < b.y + b.h + 16 && b.y < y + size.h / 2 + 16);
    let pos = want;
    if (kind !== "boundary" && !free(want.x, want.y)) {
      search: for (let ring = 1; ring < 30; ring++) {
        for (let i = -ring; i <= ring; i++) {
          for (const [dx, dy] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
            const x = want.x + dx * 60;
            const y = want.y + dy * 50;
            if (free(x, y)) {
              pos = { x, y };
              break search;
            }
          }
        }
      }
    }
    let id = "";
    save(
      (doc) => {
        if (kind === "boundary") {
          id = nextTmId(doc, "TB");
          doc.boundaries.push({ id, name: "New trust boundary", x: pos.x - 160, y: pos.y - 110, w: 320, h: 220 });
        } else {
          id = nextTmId(doc, "TM");
          const size = DFD_SIZE[kind];
          doc.shapes.push({ id, kind, name: NEW_NAME[kind], note: "", x: pos.x - size.w / 2, y: pos.y - size.h / 2 });
        }
      },
      {
        toast: kind === "boundary"
          ? "Added a trust boundary. Name it on the right, and drag its corners to fit what it holds."
          : `Added a ${KIND_LABEL[kind].toLowerCase()} drawn here only. Name it on the right, and draw its data flows from its edges.`,
      },
    );
    setSel(id);
  };
  const onDrop = (e: DragEvent) => {
    const kind = e.dataTransfer.getData(DRAG) as DfdKind | "boundary";
    if (!kind) return;
    e.preventDefault();
    place(kind, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
  };

  // A flow drawn from one element to another: between two parts of the plan it is a line of the plan; else it is
  // kept on the threat model.
  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    const a = model.node(c.source);
    const b = model.node(c.target);
    if (!a || !b) return;
    if (a.el && b.el) {
      useStore.getState().addRelation(a.id, b.id);
      const r = useStore.getState().project.relations.find((x) => x.from === a.id && x.to === b.id);
      if (r) setSel(r.id);
      return;
    }
    let id = "";
    save(
      (doc) => {
        id = nextTmId(doc, "DF");
        doc.flows.push({ id, from: a.id, to: b.id, label: "", protects: "" });
      },
      { toast: `Added a data flow from ${a.name} to ${b.name}. Say what it carries and what protects it on the right.` },
    );
    setSel(id);
  };

  // Delete or Backspace: what is drawn here only goes (asking when it holds something); a part or line of the plan
  // is left off the diagram, and stays in the plan.
  const remove = (id: string) => removeFrom(model, id, () => setSel(null));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!picked || isTyping() || useStore.getState().pendingDelete) return;
      if ((e.key === "Delete" || e.key === "Backspace") && editing) {
        e.preventDefault();
        remove(picked);
      }
      if (e.key === "Escape") setSel(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const generate = () => {
    const list = threatsToGenerate(model);
    const n = list.reduce((s, x) => s + x.threats.length, 0);
    if (!n) return useStore.getState().showToast("Every element and every flow across a trust boundary has its usual threats already.");
    useStore.getState().askFirst({
      title: `Add ${n} threat${n === 1 ? "" : "s"}?`,
      intro: `STRIDE for each element and each flow across a trust boundary that does not list them yet. All start open for review:`,
      details: list.map((x) => `${model.nameOf(x.on)}: ${x.threats.length}`),
      note: "Keep the ones that apply, and mark the others Accepted with why. One Undo takes them all back.",
      confirm: "Add them",
      icon: "sparkle",
      safe: true,
      run: () => useStore.getState().editSecurity((sec) => list.forEach((x) => x.threats.forEach((t) => addThreat(sec, t))), "", `Added ${n} threats. Click an element or a flow to see its own.`),
    });
  };
  const relayout = () =>
    useStore.getState().askFirst({
      title: "Lay the diagram out again?",
      intro: "The parts of the plan go back to their trust zones' boundaries, laid out in columns:",
      details: [plural("part", model.nodes.filter((n) => n.el).length) + " move", "the trust zones' boundaries are drawn again around them"],
      note: "Shapes and boundaries drawn here, the facts and what is out of scope stay. One Undo puts it all back.",
      confirm: "Lay out again",
      icon: "board",
      safe: true,
      run: () =>
        save((doc) => {
          const fresh = threatModelOf({ ...useStore.getState().project, threatModel: undefined });
          doc.at = fresh.doc.at;
          doc.boundaries = [...fresh.doc.boundaries, ...doc.boundaries.filter((b) => !b.zone)];
        }, { toast: "Laid out again from the plan." }),
    });

  return (
    <div className="sec-zones th-model">
      <div className="toolbar-wrap">
        <div className="toolbar sec-zone-bar" role="toolbar" aria-label="Threat model">
          <ThreatTabs />
          {editing && (
            <span className="tm-palette" aria-label="Add to the diagram">
              {DFD_KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  className={`tm-stencil st-${k.id}`}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData(DRAG, k.id)}
                  onClick={() => place(k.id)}
                  title={`${k.says}. Click, or drag it onto the diagram.`}
                >
                  <i /> {k.label}
                </button>
              ))}
              <button
                type="button"
                className="tm-stencil st-boundary"
                draggable
                onDragStart={(e) => e.dataTransfer.setData(DRAG, "boundary")}
                onClick={() => place("boundary")}
                title="A trust boundary of your own: a cloud account, a network, a browser. Click, or drag it onto the diagram."
              >
                <i /> Trust boundary
              </button>
            </span>
          )}
          <span className="th-model-acts">
            {editing && (
              <button type="button" className="btn small soft" onClick={generate} title="STRIDE for every element and every flow across a trust boundary">
                <Icon name="sparkle" size={12} /> Generate threats
              </button>
            )}
            {editing && model.drawn && (
              <button type="button" className="btn small ghost" onClick={relayout} title="Put the parts of the plan back in their zones, laid out in columns">
                <Icon name="board" size={12} /> Lay out again
              </button>
            )}
            <button
              type="button"
              className="btn small ghost"
              title="Save the diagram as a picture"
              onClick={() =>
                exportImage("png", `${project.name} threat model`)
                  .then((name) => useStore.getState().showToast(`Saved ${name}.`))
                  .catch((e: Error) => useStore.getState().showToast(e.message))
              }
            >
              <Icon name="download" size={12} /> Image
            </button>
          </span>
        </div>
      </div>
      <div className="sec-zone-body" style={{ gridTemplateColumns: `minmax(0, 1fr) ${sideWidth}px` }}>
        <SecSideResizer />
        <div className="flow-area" ref={area} onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()} onDrop={onDrop}>
          {model.nodes.length || model.boundaries.length ? (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={(changes: NodeChange[]) => setNodes((ns) => applyNodeChanges(changes, ns))}
              onNodeDragStart={(_e, n) => onDragStart(n)}
              onNodeDrag={(_e, n) => onDrag(n)}
              onNodeDragStop={(_e, n) => onDragStop(n)}
              onNodeClick={(_e, n) => setSel(n.id)}
              onEdgeClick={(_e, e) => setSel(e.id)}
              onPaneClick={() => setSel(null)}
              onConnect={onConnect}
              onConnectEnd={(e, state: FinalConnectionState) => {
                // Let go anywhere on an element, not only on its small dot, and the flow is drawn to it.
                if (state.isValid || !state.fromNode) return;
                const pt = "changedTouches" in e ? e.changedTouches[0] : e;
                const hit = document.elementFromPoint(pt.clientX, pt.clientY)?.closest(".react-flow__node-dfd");
                const to = hit?.getAttribute("data-id");
                if (to && to !== state.fromNode.id) onConnect({ source: state.fromNode.id, target: to, sourceHandle: null, targetHandle: null });
              }}
              connectionMode={ConnectionMode.Loose}
              nodesConnectable={editing}
              elementsSelectable={false}
              fitView
              fitViewOptions={{ padding: 0.08, maxZoom: 1 }}
              minZoom={0.15}
              maxZoom={2}
              zoomOnDoubleClick={false}
              deleteKeyCode={null}
              colorMode={theme}
              className={picked ? "dfd-flow-area picking" : "dfd-flow-area"}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} />
              <Controls showInteractive={false} />
            </ReactFlow>
          ) : (
            <div className="sec-empty tm-empty">
              <Icon name="policy" size={22} />
              <b>Nothing to draw yet</b>
              <p>Add the people, apps, services and data stores of the system on the system diagram, or draw shapes here with the buttons above.</p>
            </div>
          )}
          <Toast />
        </div>
        <ThreatSide model={model} sel={picked} pick={setSel} remove={remove} />
      </div>
    </div>
  );
}

/** Take something off the diagram: delete what is drawn here only, leave off what the plan has. */
function removeFrom(m: ThreatModel, id: string, done: () => void) {
  const s = useStore.getState();
  const n = m.node(id);
  const f = m.flow(id);
  const b = m.boundaries.find((x) => x.id === id);
  if (n?.el || (f && f.rels.length)) {
    const name = m.nameOf(id);
    save(
      (doc) => {
        if (n) doc.hidden.push(id);
        else if (f) doc.hidden.push(...f.rels.map((r) => r.id));
      },
      { toast: `Left ${name} off the threat model. It stays in the plan; bring it back from the panel when nothing is picked.` },
    );
    return done();
  }
  if (n?.shape) {
    return s.askFirst({
      title: `Delete ${n.name}?`,
      intro: "It is drawn here only. Linked threats are preserved for review. Deletion affects:",
      details: threatDrawingContent({ ...s.project, threatModel: m.doc }, id),
      run: () => {
        save((doc) => {
          doc.shapes = doc.shapes.filter((x) => x.id !== id);
          doc.flows = doc.flows.filter((x) => x.from !== id && x.to !== id);
          delete doc.facts[id];
          delete doc.outOfScope[id];
        }, { toast: `Deleted ${n.name}.` });
        done();
      },
    });
  }
  if (f?.drawn) {
    return s.askFirst({
      title: `Delete the flow ${m.nameOf(id)}?`,
      intro: "It is drawn here only. Linked threats are preserved for review. Deletion affects:",
      details: threatDrawingContent({ ...s.project, threatModel: m.doc }, id),
      run: () => {
        save((doc) => {
          doc.flows = doc.flows.filter((x) => x.id !== id);
          delete doc.facts[id];
          delete doc.outOfScope[id];
        }, { toast: "Deleted the flow." });
        done();
      },
    });
  }
  if (b) {
    const holds = m.nodes.filter((x) => m.inside(x.id).some((y) => y.id === id));
    if (b.zone && holds.some((x) => x.el && x.zone === b.zone)) {
      return s.showToast(`The ${b.name} boundary holds parts of the plan in the ${zoneInfo(b.zone)?.label.toLowerCase()} zone. Move them to other zones first.`);
    }
    return s.askFirst({
      title: `Delete the ${b.name} boundary?`,
      intro: "What is in it stays on the diagram. This goes:",
      details: [...(b.name !== "New trust boundary" && !b.zone ? [`its name: ${b.name}`] : []), ...(holds.length ? [`the boundary around ${plural("element", holds.length)}`] : [])],
      run: () => {
        save((doc) => {
          doc.boundaries = doc.boundaries.filter((x) => x.id !== id);
        }, { toast: `Deleted the ${b.name} boundary.` });
        done();
      },
    });
  }
}

// ---------------------------------------------------------------- the panel beside it

function ThreatSide({ model, sel, pick, remove }: { model: ThreatModel; sel: string | null; pick: (id: string | null) => void; remove: (id: string) => void }) {
  const editing = useEditing();
  const node = sel ? model.node(sel) : undefined;
  const flow = sel && !node ? model.flow(sel) : undefined;
  const boundary = sel && !node && !flow ? model.boundaries.find((b) => b.id === sel) : undefined;

  if (boundary) {
    const holds = model.nodes.filter((n) => model.inside(n.id).some((b) => b.id === boundary.id));
    const z = zoneInfo(boundary.zone);
    return (
      <aside className="zn-side th-side" aria-label={`Trust boundary ${boundary.name}`}>
        <p className="th-kind">Trust boundary{z ? ` · the ${z.label.toLowerCase()} trust zone` : " drawn here"}</p>
        <label className="zn-field wide">
          <span>Name</span>
          <input
            className="crit-text"
            value={boundary.name}
            readOnly={!editing}
            aria-label="Boundary name"
            onChange={(e) => save((doc) => Object.assign(doc.boundaries.find((b) => b.id === boundary.id) ?? {}, { name: e.target.value }), { key: `tm:name:${boundary.id}` })}
          />
        </label>
        <p className="zn-says">
          {z
            ? `${z.says}. A part of the plan dropped in here moves to this zone.`
            : "A boundary of your own, such as a cloud account, a network or a browser. A flow in or out of it crosses it, and gets the threats of a crossing."}
        </p>
        <h6>In it ({holds.length})</h6>
        {holds.length ? (
          holds.map((n) => (
            <button key={n.id} type="button" className="th-look" onClick={() => pick(n.id)}>
              <span>{n.name}</span>
              <span className="th-none">{KIND_LABEL[n.kind]}</span>
            </button>
          ))
        ) : (
          <p className="ov-none">Nothing yet: drag elements into it.</p>
        )}
        {editing && (
          <button type="button" className="btn small danger-outline" onClick={() => remove(boundary.id)}>
            <Icon name="trash" size={12} /> Delete the boundary
          </button>
        )}
      </aside>
    );
  }

  if (node || flow) {
    const id = (node?.id ?? flow?.id) as string;
    const planned = !!node?.el || !!flow?.rels.length;
    return (
      <aside className="zn-side th-side" aria-label={`Threats to ${model.nameOf(id)}`}>
        {node ? <NodeHead model={model} id={id} /> : <FlowHead model={model} f={flow as TmFlowRef} />}
        <Facts model={model} id={id} />
        <Scope model={model} id={id} />
        <Threats model={model} id={id} />
        {node && <NodeFlows model={model} id={id} pick={pick} />}
        <span className="th-side-acts">
          {node?.el && (
            <button type="button" className="btn small ghost" onClick={() => useStore.getState().showInExplorer(id)}>
              <Icon name="files" size={12} /> Open in Explorer
            </button>
          )}
          {flow?.rels.length ? (
            <button type="button" className="btn small ghost" onClick={() => useStore.getState().showInExplorer(flow.rels[0].id)}>
              <Icon name="files" size={12} /> Open the line
            </button>
          ) : null}
          {editing && (
            <button type="button" className="btn small ghost" onClick={() => remove(id)} title={planned ? "It stays in the plan" : undefined}>
              <Icon name={planned ? "eye" : "trash"} size={12} /> {planned ? "Leave off the diagram" : "Delete"}
            </button>
          )}
        </span>
      </aside>
    );
  }
  return <Overview model={model} pick={pick} />;
}

function NodeHead({ model, id }: { model: ThreatModel; id: string }) {
  const editing = useEditing();
  const n = model.node(id);
  if (!n) return null;
  const typeKind = n.el ? dfdKind(n.el.type) : null;
  const zones = model.inside(id);
  return (
    <>
      <div className="ov-card-head">
        <span className={`sw${n.el ? ` tone-${TYPES[n.el.type].tone}` : ""}`} />
        <b>{n.name}</b>
        <span className="ov-id">{n.el?.id ?? n.id}</span>
      </div>
      <p className="th-kind">
        {KIND_LABEL[n.kind]} · {n.el ? TYPES[n.el.type].label : "drawn here only"} · in {zones.map((b) => b.name).join(" › ") || "no boundary"}
      </p>
      {!n.el && (
        <label className="zn-field wide">
          <span>Name</span>
          <input className="crit-text" value={n.name} readOnly={!editing} aria-label="Name" onChange={(e) => save((doc) => Object.assign(doc.shapes.find((s) => s.id === id) ?? {}, { name: e.target.value }), { key: `tm:name:${id}` })} />
        </label>
      )}
      <label className="zn-field wide">
        <span>Drawn as</span>
        <select
          value={n.kind}
          disabled={!editing}
          aria-label="Drawn as"
          onChange={(e) =>
            save((doc) => {
              const kind = e.target.value as DfdKind;
              const s = doc.shapes.find((x) => x.id === id);
              if (s) s.kind = kind;
              else if (kind === typeKind) delete doc.kinds[id];
              else doc.kinds[id] = kind;
            })
          }
        >
          {DFD_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
              {n.el && k.id === typeKind ? " (as its type)" : ""}
            </option>
          ))}
        </select>
      </label>
      {n.el && (
        <label className="zn-field wide">
          <span>Zone</span>
          <select value={n.zone ?? ""} disabled={!editing} aria-label="Zone" onChange={(e) => useStore.getState().setField(id, "zone", e.target.value, true)}>
            {ZONES.map((z) => (
              <option key={z.id} value={z.id}>
                {z.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!n.el && (
        <label className="zn-field wide">
          <span>Note</span>
          <input
            className="crit-text"
            value={n.shape?.note ?? ""}
            readOnly={!editing}
            placeholder={editing ? "What it is, who runs it" : ""}
            aria-label="Note"
            onChange={(e) => save((doc) => Object.assign(doc.shapes.find((s) => s.id === id) ?? {}, { note: e.target.value }), { key: `tm:note:${id}` })}
          />
        </label>
      )}
    </>
  );
}

function FlowHead({ model, f }: { model: ThreatModel; f: TmFlowRef }) {
  const editing = useEditing();
  const c = model.crossing(f);
  const encrypted = model.fact(f.id, "encrypted").value;
  const rel = f.rels[0];
  const where = [...c.leaves.map((b) => `out of ${b.name}`), ...c.enters.map((b) => `into ${b.name}`)].join(", ");
  return (
    <>
      <div className="ov-card-head">
        <Icon name="relation" size={14} />
        <b>{model.nameOf(f.id)}</b>
      </div>
      <p className="th-kind">Data flow{f.rels.length ? ` · ${f.label}` : " drawn here only"}</p>
      <p className={`th-cross${c.crosses ? (encrypted ? " ok" : " bad") : ""}`}>
        {c.crosses ? (
          <>
            <Icon name={encrypted ? "check" : "warn"} size={12} /> Crosses a trust boundary{where ? `: ${where}` : ""}.{c.inward ? " It goes into a more trusted zone." : ""}{" "}
            {encrypted ? "" : "Nothing says it is encrypted."}
          </>
        ) : (
          <>Stays inside the same trust boundaries.</>
        )}
      </p>
      {f.drawn ? (
        <>
          <label className="zn-field wide">
            <span>Carries</span>
            <input
              className="crit-text"
              value={f.drawn.label}
              readOnly={!editing}
              placeholder={editing ? "What travels, e.g. order details" : ""}
              aria-label="What it carries"
              onChange={(e) => save((doc) => Object.assign(doc.flows.find((x) => x.id === f.id) ?? {}, { label: e.target.value }), { key: `tm:label:${f.id}` })}
            />
          </label>
          <label className="zn-field wide">
            <span>Protected by</span>
            <input
              className="crit-text"
              value={f.drawn.protects}
              readOnly={!editing}
              placeholder={editing ? "e.g. HTTPS + JWT, mTLS" : ""}
              aria-label="What protects it"
              onChange={(e) => save((doc) => Object.assign(doc.flows.find((x) => x.id === f.id) ?? {}, { protects: e.target.value }), { key: `tm:protects:${f.id}` })}
            />
          </label>
        </>
      ) : (
        (editing || rel.auth) && (
          <label className="zn-field wide">
            <span>Protected by</span>
            <input
              className="crit-text zn-auth"
              value={rel.auth ?? ""}
              readOnly={!editing}
              placeholder={editing ? "e.g. HTTPS + JWT, mTLS, API key from the vault" : ""}
              aria-label="What protects it"
              onChange={(e) => useStore.getState().updateRelation(rel.id, { auth: e.target.value })}
            />
          </label>
        )
      )}
      {f.rels.length > 1 && <p className="muted-text th-rels">Drawn from {f.rels.length} lines of the plan, between the parts and the parts inside them.</p>}
    </>
  );
}

/** The facts that decide its threats: as the plan says, or set here. */
function Facts({ model, id }: { model: ThreatModel; id: string }) {
  const editing = useEditing();
  const facts = factsFor(model, id);
  if (!facts.length) return null;
  const isFlow = !!model.flow(id);
  const set = (fact: TmFact, value: boolean | null) =>
    save((doc) => {
      const mine = { ...(doc.facts[id] ?? {}) };
      if (value === null) delete mine[fact];
      else mine[fact] = value;
      if (Object.keys(mine).length) doc.facts[id] = mine;
      else delete doc.facts[id];
    });
  return (
    <>
      <h6>Documented facts</h6>
      <p className="muted-text">Design statements only. Checked controls still need implementation and verification evidence.</p>
      <div className="tm-facts">
        {facts.map((fact) => {
          const v = model.fact(id, fact);
          return (
            <div key={fact} className={`tm-fact${v.value ? " yes" : ""}`}>
              <label>
                <input type="checkbox" checked={v.value} disabled={!editing} onChange={(e) => set(fact, e.target.checked)} />
                {factLabel(fact, isFlow)}
              </label>
              <span className="tm-why">
                {v.set ? (
                  <>
                    set here{" "}
                    {editing && (
                      <button type="button" className="link-btn" onClick={() => set(fact, null)}>
                        use the plan's
                      </button>
                    )}
                  </>
                ) : (
                  `from the plan: ${v.why}`
                )}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Out of scope, with why: no threats are generated for it, and the review asks for the reason. */
function Scope({ model, id }: { model: ThreatModel; id: string }) {
  const editing = useEditing();
  const why = model.outOfScope(id);
  return (
    <div className="tm-scope">
      <label>
        <input
          type="checkbox"
          checked={why !== null}
          disabled={!editing}
          onChange={(e) =>
            save((doc) => {
              if (e.target.checked) doc.outOfScope[id] = "";
              else delete doc.outOfScope[id];
            })
          }
        />
        Out of scope
      </label>
      {why !== null && (
        <input
          className="crit-text"
          value={why}
          readOnly={!editing}
          placeholder={editing ? "Why, e.g. run by the payment provider" : ""}
          aria-label="Why it is out of scope"
          onChange={(e) => save((doc) => { doc.outOfScope[id] = e.target.value; }, { key: `tm:scope:${id}` })}
        />
      )}
    </div>
  );
}

function Threats({ model, id }: { model: ThreatModel; id: string }) {
  const editing = useEditing();
  const targets = useThreatTargets();
  const list = model.threats(id);
  const name = model.nameOf(id);
  const suggest = () => {
    const more = threatsFor(model, id);
    if (!more.length) return useStore.getState().showToast(model.outOfScope(id) !== null ? `${name} is out of scope.` : `No more usual threats for ${name}: they are all listed.`);
    useStore.getState().editSecurity(
      (sec) => more.forEach((t) => addThreat(sec, t)),
      "",
      `Added ${more.length} threat${more.length === 1 ? "" : "s"} for ${name}; all start open for review. Keep the ones that apply.`,
    );
  };
  return (
    <>
      <h6>Threats ({list.length})</h6>
      {list.length ? list.map((t) => <ThreatCard key={t.id} t={t} targets={targets} />) : <p className="ov-none">None listed yet.</p>}
      {editing && (
        <span className="th-side-acts">
          <button type="button" className="btn small soft" onClick={suggest}>
            <Icon name="sparkle" size={12} /> Suggest threats (STRIDE)
          </button>
          <button type="button" className="btn small ghost" onClick={() => useStore.getState().editSecurity((sec) => { addThreat(sec, { on: id }); }, "", "Added a threat. Say what could go wrong and what stops it.")}>
            <Icon name="plus" size={12} /> Add one
          </button>
        </span>
      )}
    </>
  );
}

function NodeFlows({ model, id, pick }: { model: ThreatModel; id: string; pick: (id: string) => void }) {
  const flows = model.flows.filter((f) => f.from === id || f.to === id);
  return (
    <>
      <h6>Data flows ({flows.length})</h6>
      {flows.length ? (
        flows.map((f) => {
          const bad = model.crossing(f).crosses && !model.fact(f.id, "encrypted").value;
          return (
            <button key={f.id} type="button" className={`th-look${bad ? " bad" : ""}`} onClick={() => pick(f.id)} title={bad ? "Crosses a trust boundary, and nothing says it is encrypted" : undefined}>
              <span>
                {model.nameOf(f.from)} <span className="zn-kind">{f.label || "flow"}</span> {model.nameOf(f.to)}
              </span>
              {bad && <Icon name="warn" size={12} />}
            </button>
          );
        })
      ) : (
        <p className="ov-none">None: drag from its edge to another element to draw one.</p>
      )}
    </>
  );
}

/** Nothing picked: the model as a whole, the review, and what was left off. */
function Overview({ model, pick }: { model: ThreatModel; pick: (id: string | null) => void }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const review = reviewOf(project, model);
  const about = new Set([...analysedIds(model), ...model.flows.flatMap((f) => f.rels.map((r) => r.id))]);
  const mine = (project.security?.threats ?? []).filter((t) => about.has(t.on));
  const crossing = model.flows.filter((f) => model.crossing(f).crosses);
  const unencrypted = crossing.filter((f) => !model.fact(f.id, "encrypted").value);
  const left = [
    ...model.hiddenNodes.map((e) => ({ id: e.id, name: e.name, ids: [e.id] })),
    ...model.hiddenFlows.map((f) => ({ id: f.id, name: model.nameOf(f.id), ids: f.rels.map((r) => r.id) })),
  ];
  return (
    <aside className="zn-side th-side" aria-label="The threat model">
      <p className="zn-says">
        The plan as a data flow diagram, with its trust boundaries. Click an element, a flow or a boundary to see and change it; drag to move it; draw a
        flow from an element's edge; add shapes and boundaries of your own with the buttons above.
      </p>
      <div className="th-stats">
        {DFD_KINDS.map((k) => (
          <span key={k.id}>{plural(k.label, model.nodes.filter((n) => n.kind === k.id).length)}</span>
        ))}
        <span>{plural("data flow", model.flows.length)}</span>
        <span>
          {crossing.length} across a boundary{unencrypted.length ? `, ${unencrypted.length} not encrypted` : ""}
        </span>
      </div>
      <h6>Did we do a good job?</h6>
      <ul className="tm-review">
        {review.map((r) => (
          <li key={r.id} className={r.ok ? "ok" : "no"}>
            <Icon name={r.ok ? "check" : "warn"} size={12} />
            <span>
              {r.text} <em>{r.detail}</em>
              {!r.ok && r.targets.length > 0 && (
                <span className="tm-review-targets">
                  {r.targets.slice(0, 6).map((t) => (
                    <button key={t} type="button" className="link-btn" onClick={() => pick(t)}>
                      {short(model.nameOf(t), 34)}
                    </button>
                  ))}
                  {r.targets.length > 6 && <span className="muted-text">and {r.targets.length - 6} more</span>}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <h6>Threats by kind ({mine.length})</h6>
      <dl className="stride th-stride">
        {STRIDE.map((s) => (
          <div key={s.id} title={s.says}>
            <dt className={`stride-l st-${s.id}`}>{s.letter}</dt>
            <dd>
              {s.label} <b>{mine.filter((t) => t.stride === s.id).length}</b>
            </dd>
          </div>
        ))}
      </dl>
      {left.length > 0 && (
        <>
          <h6>Left off the diagram ({left.length})</h6>
          {left.map((x) => (
            <div key={x.id} className="th-look">
              <span>{x.name}</span>
              {editing && (
                <button type="button" className="link-btn" onClick={() => save((doc) => { doc.hidden = doc.hidden.filter((h) => !x.ids.includes(h)); }, { toast: `${x.name} is back on the diagram.` })}>
                  Bring back
                </button>
              )}
            </div>
          ))}
        </>
      )}
      {editing && !model.drawn && (
        <p className="muted-text">Drawn from the plan until you change something: then it is kept in threat-model.json, and new parts of the plan join their zone's boundary.</p>
      )}
    </aside>
  );
}
