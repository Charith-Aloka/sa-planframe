import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from "react";
import {
  Background,
  BackgroundVariant,
  ControlButton,
  Controls,
  MiniMap,
  ReactFlow,
  SelectionMode,
  applyNodeChanges,
  useReactFlow,
  useStore as useFlowStore,
  type Connection,
  type FinalConnectionState,
  type Node,
  type NodeChange,
  type NodeDimensionChange,
} from "@xyflow/react";
import { buildCount, buildOf, isBuildable, partsInside } from "../model/build";
import { isFlowOwner } from "../model/flowchart";
import { canHaveInner, TYPES } from "../model/catalog";
import { apiBoxesFor, apiSplit, type ApiSplit } from "../model/clients";
import { NOT_SCHEDULED, partPhases, phaseIndex, phaseOfPart } from "../model/phases";
import { sizeOf } from "../model/edits";
import { bandsFor, bandsOf, layerIndex, layersOf, reflowColumns } from "../model/layers";
import { elementById } from "../model/paths";
import { focusFor, frameLabel, frameMembers, homeViewId, innerViewOf, relationsInView, shiftAround, type Rect } from "../model/queries";
import { isFeatureOrScenario } from "../model/scenarios";
import { routeLines, type Box, type Side } from "../model/routing";
import { crossings, zoneOf } from "../model/security";
import type { ElementType } from "../model/types";
import { arrivedViewport, noteViewport, useArrival } from "../store/history";
import { currentView, focusOf, restingSel, useStore } from "../store/useStore";
import { ContextMenu, type MenuTarget } from "./ContextMenu";
import { ArrowDefs, BandNode, ElementNode, FrameNode, QUICK_ADD, RelationEdge, type BandNodeT, type ElementNodeT, type FrameNodeT, type QuickAddEvent, type RelationEdgeT } from "./nodes";
import { Icon } from "./Icon";
import { QuickAddMenu, type QuickTarget } from "./QuickAdd";
import { FeatureEditBanner } from "./FeatureEditBanner";
import { SelectionBar } from "./SelectionBar";
import { SHAPE_OF, SHAPES } from "./shapes";
import { SYMBOL_DRAG } from "./SymbolLibrary";
import { useTheme } from "./Theme";

type XY = { x: number; y: number };

const nodeTypes = { element: ElementNode, frame: FrameNode, band: BandNode };
const edgeTypes = { relation: RelationEdge };
/** The node handles a line leaves from and arrives at, by side. */
const SOURCE: Record<Side, string> = { right: "r", left: "ls", top: "ts", bottom: "bs" };
const TARGET: Record<Side, string> = { left: "l", right: "rt", top: "tt", bottom: "bt" };

/**
 * The drawn diagram. In the Overview section (overview) it is the high-level picture: the boxes, with a box's lines
 * shown only while it is selected or the mouse is over it. In the Security section (zones) each box shows its trust
 * zone, and each line between two zones whether anything protects it; nothing moves there. In the Build section (build)
 * each box is colored by how far it is built, with how much of what is inside it is built; nothing moves there either.
 */
export function Canvas({ overview = false, zones = false, build = false }: { overview?: boolean; zones?: boolean; build?: boolean }) {
  const project = useStore((s) => s.project);
  const viewId = useStore((s) => s.viewId);
  const sel = useStore((s) => s.sel);
  const selection = useStore((s) => s.selection);
  const tool = useStore((s) => s.tool);
  const theme = useTheme();
  const view = currentView({ project, viewId });
  const { select, setSelection, dropItems, moveGroup, addRelation, addElement, enterView, showToast, setTab } = useStore.getState();
  const rf = useReactFlow();
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [quick, setQuick] = useState<QuickTarget | null>(null);
  const snap = useStore((s) => s.snap);
  const minimap = useStore((s) => s.minimap);
  // Zoomed far out, a box shows only its name, larger, so a big system still reads.
  const far = useFlowStore((s) => s.transform[2] < 0.62);
  // Arrange, a template or the first box on an empty diagram: the view fits what is there.
  const fitNonce = useStore((s) => s.fitNonce);
  const fitSeen = useRef(fitNonce);
  useEffect(() => {
    if (fitNonce === fitSeen.current) return;
    fitSeen.current = fitNonce;
    const t = setTimeout(() => void rf.fitView({ padding: 0.12, maxZoom: 1, duration: 300 }), 60);
    return () => clearTimeout(t);
  }, [fitNonce, rf]);
  // Back or Forward to this diagram: where it was moved and zoomed to then, instead of fitting it to the window. A new
  // diagram opens there; one already showing moves there.
  const arrived = useArrival();
  const restore = useMemo(() => arrivedViewport(view.id), [view.id, arrived]);
  useEffect(() => {
    if (!arrived) return;
    const vp = arrivedViewport(view.id);
    if (vp) void rf.setViewport(vp);
  }, [arrived, rf, view.id]);
  // The "+" beside a box opens the quick-add menu where it was clicked.
  useEffect(() => {
    const open = (e: Event) => {
      const d = (e as QuickAddEvent).detail;
      const area = document.querySelector(".flow-area")?.getBoundingClientRect();
      if (!area) return;
      setMenu(null);
      setQuick({ from: d.from, side: d.side, x: d.x - area.left + 10, y: d.y - area.top + 10 });
    };
    window.addEventListener(QUICK_ADD, open);
    return () => window.removeEventListener(QUICK_ADD, open);
  }, []);

  const featureEdit = useStore((s) => s.featureEdit);
  const viewOnly = useStore((s) => s.viewOnly);
  // Usually the selection; in the Features section the feature shown there, whatever else is clicked.
  const lit = useStore(focusOf);
  // Pages that color the diagram by one thing (zones, build) only look; nothing is drawn or moved there.
  const still = zones || build;
  const focus = useMemo(() => {
    // Selecting a layout group keeps the surrounding diagram readable; its outline and resize handles show selection.
    if (still || view.frames.some((f) => f.id === lit && f.tone === "group")) return null;
    const f = focusFor(project, view, lit);
    // A feature that does not go through anything yet highlights nothing, instead of greying out the whole diagram.
    // While picking its symbols, everything not yet in it stays faded so the choice is visible.
    if (f && !featureEdit && f.nodes.size === 0 && isFeatureOrScenario(project, lit)) return null;
    return f;
  }, [project, view, lit, featureEdit, still]);
  // Build marks show once building has started, and always on the Build section's diagram.
  const tracking = useMemo(() => build || project.elements.some((e) => e.build || e.unplanned), [build, project]);
  // Showing the system at the end of a phase (on the main diagram): the parts that only come later, and when.
  const phaseView = useStore((s) => s.phaseView);
  const laterOf = useMemo(() => {
    const k = !zones && !build && !overview ? phaseIndex(project, phaseView) : -1;
    if (k < 0) return null;
    const need = partPhases(project);
    return (id: string): string | undefined => {
      const at = phaseOfPart(project, need, id);
      return at === undefined || at <= k ? undefined : at >= NOT_SCHEDULED ? "no phase yet" : `Phase ${at + 1}`;
    };
  }, [project, phaseView, zones, build, overview]);
  // Inside a backend several apps call: which app each endpoint is for, boxed together in the API band.
  const split = useMemo(() => (view.owner ? apiSplit(project, view.owner) : null), [project, view.owner]);
  const splitRef = useRef(split);
  splitRef.current = split;
  const apiBoxes = useMemo(
    () =>
      apiBoxesFor(split, view.items.flatMap((i) => {
        const el = i.ref ? undefined : elementById(project, i.id);
        return el && el.parent === view.owner ? [{ id: i.id, x: i.x, y: i.y, ...sizeOf(el.type) }] : [];
      })),
    [split, project, view],
  );
  // Split by app, but drawn before that (or dragged since) with the apps' endpoints mixed or too close for their
  // boxes: no boxes, so say what Arrange does.
  const apiMixed = !!split && !apiBoxes.length && view.items.some((i) => !i.ref && split.of.has(i.id));

  const derivedNodes = useMemo<Node[]>(() => {
    const owner = view.owner ? elementById(project, view.owner) : undefined;
    const frames: FrameNodeT[] = view.frames.map((f) => {
      const isGroup = f.tone === "group";
      return {
        id: f.id,
        type: "frame",
        position: { x: f.x, y: f.y },
        width: f.w,
        height: f.h,
        // Frames are dragged by their title bar only, so empty space inside still pans the canvas.
        draggable: !viewOnly,
        dragHandle: ".frame-head",
        selectable: false,
        connectable: isGroup,
        focusable: false,
        zIndex: -1,
        style: { pointerEvents: "none" },
        data: {
          label: frameLabel(project, f),
          tone: f.tone,
          color: isGroup || !owner ? "gate" : TYPES[owner.type].tone,
          hi: !!focus?.nodes.has(f.id) || (!isGroup && sel === view.owner),
          selected: sel === f.id,
          resizable: !viewOnly,
          count: frameMembers(project, view, f).length,
        },
      };
    });
    const picked = new Set(selection);
    const elements: ElementNodeT[] = view.items.flatMap((it) => {
      const el = elementById(project, it.id);
      if (!el) return [];
      const isPicked = picked.has(it.id) || sel === it.id;
      const state = isPicked ? "sel" : focus && !focus.nodes.has(it.id) ? "dim" : "";
      return [{
        id: it.id, type: "element", position: { x: it.x, y: it.y }, selected: picked.has(it.id),
        data: {
          el, isRef: !!it.ref, state, hasInner: !!innerViewOf(project, el.id), ...(zones ? { zone: zoneOf(project, el.id) } : {}),
          quick: !viewOnly && !overview && !still && !it.ref && !featureEdit,
          ...(laterOf?.(el.id) ? { later: laterOf(el.id) } : {}),
          ...(tracking && (isBuildable(el.type) || el.unplanned)
            ? { build: { status: buildOf(el), unplanned: !!el.unplanned, view: build, inside: build ? buildCount(partsInside(project, el.id)) : null } }
            : {}),
        },
      }];
    });
    // Layer bands (API, Application, Domain, Infrastructure) behind the parts of a service; they follow where the parts
    // sit. In the API band of a backend several apps call, a box around each app's endpoints.
    const boxes = apiBoxes;
    const bands: BandNodeT[] = bandsOf(project, view, boxes).map((b, index) => ({
      id: b.id, type: "band", position: { x: b.x, y: b.y }, width: b.w, height: b.h,
      draggable: false, selectable: false, connectable: false, focusable: false, zIndex: -2,
      style: { pointerEvents: "none" }, data: { label: b.label, index },
    }));
    const boxNodes: BandNodeT[] = boxes.map((b) => ({
      id: b.id, type: "band", position: { x: b.x, y: b.y }, width: b.w, height: b.h,
      draggable: false, selectable: false, connectable: false, focusable: false, zIndex: -1,
      style: { pointerEvents: "none" }, data: { label: b.label, index: 0, box: { app: b.app ?? null } },
    }));
    return [...bands, ...frames, ...boxNodes, ...elements];
  }, [project, view, sel, selection, focus, viewOnly, zones, build, tracking, overview, still, featureEdit, apiBoxes, laterOf]);

  // Overview and zones: the box the mouse is over shows its lines too.
  const [hover, setHover] = useState<string | null>(null);
  const peek = overview || still;
  const crossing = useMemo(() => (zones ? new Map(crossings(project).map((c) => [c.rel.id, c])) : null), [zones, project]);

  const edges = useMemo<RelationEdgeT[]>(() => {
    const at = new Map(view.items.map((i) => [i.id, i]));
    const boxes = new Map<string, Box>();
    for (const it of view.items) {
      const el = elementById(project, it.id);
      if (el) boxes.set(it.id, { x: it.x, y: it.y, ...sizeOf(el.type) });
    }
    const rels = relationsInView(project, view);
    const owner = view.owner ? elementById(project, view.owner) : undefined;
    const routes = routeLines(rels, boxes, !!owner && isFlowOwner(owner.type));
    const picked = new Set(selection);
    const lines = rels.map((r) => {
      const steps = focus?.steps.get(r.id);
      const hi = sel === r.id || !!focus?.edges.has(r.id) || (peek && (picked.has(r.from) || picked.has(r.to)));
      const hov = peek && !hi && !!hover && (r.from === hover || r.to === hover);
      const route = routes.get(r.id);
      // A line to a group box from below leaves the symbol's top, since the box's connection point is at its bottom.
      const from = at.get(r.from);
      const box = view.frames.find((f) => f.id === r.to);
      const upward = !!from && !!box && from.y > box.y + box.h;
      // Green means both transport and sender authentication are documented; it does not verify implementation.
      const c = crossing?.get(r.id);
      const zone = crossing ? (c ? (c.guard.encrypted && c.guard.authenticates ? "ok" : "bad") : "none") : undefined;
      const label = steps ? steps.join(" · ") : c && (hi || hov) ? c.guard.text || "protection not documented" : r.kind === "then" && r.note?.trim() ? r.note.trim() : hi || hov ? r.kind : "";
      return {
        id: r.id,
        source: r.from,
        target: r.to,
        sourceHandle: route ? SOURCE[route.from] : upward ? "ts" : "r",
        targetHandle: route ? TARGET[route.to] : undefined,
        type: "relation",
        hidden: overview && !hi && !hov,
        data: {
          kind: r.kind, async: !!r.async, state: hi ? "hi" : hov ? "hov" : focus ? "dim" : "",
          label, isStep: !!steps, ...(zone ? { zone } : {}), ...(laterOf && (laterOf(r.from) || laterOf(r.to)) ? { later: true } : {}),
          sourceOffset: route?.fromOffset, targetOffset: route?.toOffset,
          ...(route?.loopY !== undefined ? { loopY: route.loopY } : {}),
        },
      } satisfies RelationEdgeT;
    });
    // Lines in focus are drawn last, over the others; in zones, the ones between zones.
    const weight = (e: RelationEdgeT) => (e.data?.state === "hi" ? 3 : e.data?.state === "hov" ? 2 : e.data?.zone === "bad" || e.data?.zone === "ok" ? 1 : 0);
    return lines.sort((a, b) => weight(a) - weight(b));
  }, [project, view, sel, focus, selection, overview, hover, peek, crossing, laterOf]);

  // While an inner view's outline is being resized: its size when the drag began, and what sits outside it.
  const resizing = useRef<{ id: string; rect: Rect; outside: (Rect & { id: string })[] } | null>(null);

  // React Flow keeps measured sizes on its node objects; merge store data into them instead of replacing them.
  const [nodes, setNodes] = useState<Node[]>(derivedNodes);
  useEffect(() => {
    resizing.current = null;
    setNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      return derivedNodes.map((n) => {
        const old = byId.get(n.id);
        return old ? { ...old, ...n } : n;
      });
    });
  }, [derivedNodes]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      // Clicks, Ctrl+click and Shift+drag select through React Flow; the store keeps the result.
      const picks = changes.filter((c) => c.type === "select");
      if (picks.length) {
        const next = new Set(useStore.getState().selection);
        for (const c of picks) c.selected ? next.add(c.id) : next.delete(c.id);
        setSelection([...next].filter((id) => !!elementById(useStore.getState().project, id)));
      }
      const resize = changes.find((c): c is NodeDimensionChange => c.type === "dimensions" && !!c.resizing);
      setNodes((nds) => {
        let next = applyNodeChanges(changes.filter((c) => c.type === "position" || c.type === "dimensions" || c.type === "select"), nds);
        if (resize && !resizing.current) {
          const st = useStore.getState();
          const v = currentView(st);
          const f = v.frames.find((x) => x.id === resize.id && x.tone === "boundary");
          if (f) {
            const inside = new Set(frameMembers(st.project, v, f));
            const outside = v.items.flatMap((i) => {
              const n = nds.find((x) => x.id === i.id);
              if (inside.has(i.id) || !n) return [];
              return [{ id: i.id, x: i.x, y: i.y, w: n.measured?.width ?? 172, h: n.measured?.height ?? 60 }];
            });
            resizing.current = { id: f.id, rect: { x: f.x, y: f.y, w: f.w, h: f.h }, outside };
          }
        }
        // Layer bands follow their parts while they are dragged, keeping the same margin around them.
        if (changes.some((c) => c.type === "position" || c.type === "dimensions")) {
          const st = useStore.getState();
          const v = currentView(st);
          const owner = v.owner ? elementById(st.project, v.owner) : undefined;
          if (owner) {
            const partNodes = () =>
              next.flatMap((n) => {
                const d = (n as ElementNodeT).data;
                if (n.type !== "element" || d.isRef || d.el.parent !== owner.id) return [];
                const z = SHAPES[SHAPE_OF[d.el.type]];
                return [{ id: n.id, type: d.el.type, x: n.position.x, y: n.position.y, w: z.w, h: z.h }];
              });
            // While parts are dragged, the layers after theirs slide along so the gap between bands stays the same.
            const layers = layersOf(owner.type);
            const dragged = changes.flatMap((c) => (c.type === "position" && c.dragging ? [c.id] : []));
            if (layers && dragged.length) {
              const typeOf = (id: string) => (next.find((n) => n.id === id) as ElementNodeT | undefined)?.data.el?.type;
              const own = dragged.flatMap((id) => {
                const t = typeOf(id);
                return t ? [layerIndex(layers, t)] : [];
              });
              if (own.length) {
                const first = Math.min(...own);
                const keep = new Set([...own, ...Array.from({ length: first }, (_, k) => k)]);
                const moves = reflowColumns(owner.type, partNodes(), keep);
                next = next.map((n) => (moves.has(n.id) ? { ...n, position: { x: moves.get(n.id) as number, y: n.position.y } } : n));
              }
            }
            const parts = partNodes();
            const box = next.find((n) => n.type === "frame" && (n as FrameNodeT).data.tone === "boundary");
            const outline = box ? { x: box.position.x, y: box.position.y, w: box.width ?? box.measured?.width ?? 0, h: box.height ?? box.measured?.height ?? 0 } : undefined;
            const boxes = apiBoxesFor(splitRef.current, parts);
            const bands = new Map<string, { x: number; y: number; w: number; h: number }>([...bandsFor(owner.type, parts, outline, boxes), ...boxes].map((b) => [b.id, b]));
            next = next.map((n) => {
              const b = n.type === "band" ? bands.get(n.id) : undefined;
              return b ? { ...n, position: { x: b.x, y: b.y }, width: b.w, height: b.h } : n;
            });
          }
        }
        // Symbols outside the outline follow the edge they sit next to, live while dragging.
        const r = resizing.current;
        const frame = r && next.find((n) => n.id === r.id);
        if (r && frame) {
          const now = { x: frame.position.x, y: frame.position.y, w: frame.width ?? frame.measured?.width ?? r.rect.w, h: frame.height ?? frame.measured?.height ?? r.rect.h };
          const moves = shiftAround(r.rect, now, r.outside);
          const back = new Map(r.outside.map((o) => [o.id, { x: o.x, y: o.y }]));
          next = next.map((n) => {
            const to = moves.get(n.id) ?? back.get(n.id);
            return to ? { ...n, position: to } : n;
          });
        }
        return next;
      });
    },
    [setSelection],
  );

  // While a group box is dragged, its members move with it by the same offset.
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const groupDrag = useRef<{ id: string; start: XY; members: Map<string, XY> } | null>(null);

  const onDragStart = (node: Node) => {
    setMenu(null);
    if (node.type !== "frame") return;
    const frame = view.frames.find((f) => f.id === node.id);
    const members = frame ? frameMembers(project, view, frame) : [];
    const starts = members.flatMap((m): [string, XY][] => {
      const n = nodesRef.current.find((x) => x.id === m);
      return n ? [[m, { ...n.position }]] : [];
    });
    groupDrag.current = { id: node.id, start: { ...node.position }, members: new Map(starts) };
  };

  const onDrag = (node: Node) => {
    const g = groupDrag.current;
    if (!g || node.id !== g.id) return;
    const dx = node.position.x - g.start.x;
    const dy = node.position.y - g.start.y;
    setNodes((nds) =>
      nds.map((n) => {
        const s = g.members.get(n.id);
        return s ? { ...n, position: { x: s.x + dx, y: s.y + dy } } : n;
      }),
    );
  };

  const onDragStop = (node: Node, dragged: Node[]) => {
    const g = groupDrag.current;
    if (g && node.id === g.id) {
      groupDrag.current = null;
      const dx = node.position.x - g.start.x;
      const dy = node.position.y - g.start.y;
      moveGroup(view.id, g.id, node.position, [...g.members].map(([id, s]) => ({ id, x: s.x + dx, y: s.y + dy })));
      return;
    }
    // Moving a symbol changes its position only; group membership is explicit.
    const drops = dragged
      .filter((n) => n.type === "element")
      .map((n) => ({ id: n.id, x: n.position.x, y: n.position.y }));
    if (drops.length) dropItems(view.id, drops);
  };

  // A symbol dragged in from the toolbar or the library lands where it is dropped.
  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(SYMBOL_DRAG)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (e: DragEvent) => {
    const type = e.dataTransfer.getData(SYMBOL_DRAG) as ElementType;
    if (!(type in TYPES)) return;
    e.preventDefault();
    const at = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const pos = { x: at.x - 86, y: at.y - 28 };
    addElement(type, pos);
  };

  // Picking a feature's symbols: a click adds or removes a symbol; inside a service a click on a line adds a step.
  const onPick = (id: string) => {
    const fe = useStore.getState().featureEdit;
    if (!fe) return false;
    if (view.owner) showToast("Inside here, click the lines between symbols in the order they happen. Each one becomes a numbered step.");
    else useStore.getState().toggleTouch(fe, id);
    return true;
  };

  const onNodeDoubleClick = (id: string) => {
    const el = elementById(project, id);
    if (!el || still) return;
    // The Overview goes inside symbols and to a reference's home diagram itself; opening a part goes on in Explorer.
    const isRef = !!view.items.find((i) => i.id === id)?.ref;
    if (overview && !isRef && !innerViewOf(project, id)) useStore.setState({ activity: "explorer", overviewFrom: null });
    if (useStore.getState().featureEdit) {
      // Keep picking: go inside to add steps there.
      const inner = innerViewOf(project, id);
      if (inner) enterView(inner.id);
      return;
    }
    setTab("file");
    if (el.type === "usecase" && !view.items.find((i) => i.id === id)?.ref) {
      useStore.getState().openUseCase(id);
      return;
    }
    if (view.items.find((i) => i.id === id)?.ref) {
      enterView(homeViewId(project, id, view.id));
      select(id);
      return;
    }
    const inner = innerViewOf(project, id);
    if (inner) {
      select(id);
      enterView(inner.id);
      return;
    }
    if (canHaveInner(el.type)) {
      useStore.getState().createInnerView(id);
      return;
    }
    select(id);
  };

  // Right-click menus open where the mouse is, inside the canvas area.
  const openMenu = (e: ReactMouseEvent | MouseEvent, target: Omit<MenuTarget, "x" | "y">) => {
    e.preventDefault();
    // The menus are for changing things, so View only, the Overview and the zones have none.
    if (useStore.getState().viewOnly || overview || still) return;
    const area = document.querySelector(".flow-area")?.getBoundingClientRect();
    if (!area) return;
    setMenu({ ...target, x: e.clientX - area.left, y: e.clientY - area.top });
  };

  return (
    <>
      <ArrowDefs />
      <ReactFlow
        key={view.id}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStart={(_e, node) => onDragStart(node)}
        onNodeDrag={(_e, node) => onDrag(node)}
        onNodeDragStop={(_e, node, dragged) => onDragStop(node, dragged)}
        onNodeClick={(_e, node) => {
          if (node.type === "element" && onPick(node.id)) return;
          if (node.type === "frame" && !useStore.getState().featureEdit) select(node.id);
        }}
        onNodeDoubleClick={(_e, node) => node.type === "element" && onNodeDoubleClick(node.id)}
        onNodeMouseEnter={(_e, node) => peek && node.type === "element" && setHover(node.id)}
        onNodeMouseLeave={() => peek && setHover(null)}
        onEdgeClick={(_e, edge) => {
          const fe = useStore.getState().featureEdit;
          if (!fe) return select(edge.id, still);
          if (view.owner) useStore.getState().toggleStep(fe, view.owner, edge.id);
        }}
        onPaneClick={() => {
          setMenu(null);
          const s = useStore.getState();
          if (!s.featureEdit) select(restingSel(s));
        }}
        onNodeContextMenu={(e, node) => {
          if (node.type === "frame") {
            select(node.id);
            openMenu(e, { kind: (node as FrameNodeT).data.tone === "group" ? "group" : "boundary", id: node.id });
            return;
          }
          if (!useStore.getState().selection.includes(node.id)) select(node.id);
          openMenu(e, { kind: "element", id: node.id });
        }}
        onSelectionContextMenu={(e) => openMenu(e, { kind: "element" })}
        onEdgeContextMenu={(e, edge) => {
          select(edge.id);
          openMenu(e, { kind: "edge", id: edge.id });
        }}
        onPaneContextMenu={(e) => openMenu(e, { kind: "pane" })}
        onMoveStart={() => {
          setMenu(null);
          setQuick(null);
        }}
        onConnect={(c: Connection) => c.source && c.target && addRelation(c.source, c.target)}
        onConnectEnd={(e, state: FinalConnectionState) => {
          // Let go anywhere on a box, not only on its small dot, and it connects; on empty space, pick a new box there.
          if (state.isValid || !state.fromNode || useStore.getState().viewOnly) return;
          const pt = "changedTouches" in e ? e.changedTouches[0] : e;
          const hit = document.elementFromPoint(pt.clientX, pt.clientY)?.closest(".react-flow__node");
          const to = hit?.getAttribute("data-id");
          const fromId = state.fromNode.id;
          const backwards = state.fromHandle?.type === "target";
          if (to && to !== fromId) return backwards ? addRelation(to, fromId) : addRelation(fromId, to);
          if (hit || !elementById(useStore.getState().project, fromId)) return;
          const area = document.querySelector(".flow-area")?.getBoundingClientRect();
          if (!area) return;
          const at = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
          setQuick({ from: fromId, side: backwards ? "left" : "right", x: pt.clientX - area.left + 6, y: pt.clientY - area.top + 6, at: { x: at.x - 20, y: at.y - 30 } });
        }}
        onDragOver={onDragOver}
        onDrop={onDrop}
        fitView={!restore}
        {...(restore ? { defaultViewport: restore } : {})}
        onMoveEnd={(_, vp) => noteViewport(view.id, vp)}
        fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={2}
        // Hand tool: drag the empty canvas to move around, Shift+drag to draw a selection box.
        // Select tool: drag draws a selection box, Space+drag or the middle button moves around.
        // The mouse wheel zooms with both.
        className={`tool-${tool}${featureEdit ? " feature-edit" : ""}${overview ? " overview" : ""}${zones ? " zones" : ""}${build ? " build" : ""}${far ? " far" : ""}`}
        snapToGrid={snap}
        snapGrid={[10, 10]}
        elementsSelectable={!featureEdit}
        nodesDraggable={!viewOnly && !still}
        nodesConnectable={!viewOnly && !overview && !still}
        selectionOnDrag={tool === "select"}
        selectionKeyCode="Shift"
        selectionMode={SelectionMode.Partial}
        panOnDrag={tool === "hand" ? true : [1]}
        panActivationKeyCode="Space"
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        disableKeyboardA11y
        colorMode={theme}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} />
        <Controls showInteractive={false}>
          <ControlButton onClick={() => useStore.getState().setMinimap(!minimap)} title={minimap ? "Hide the map" : "Show the map"} aria-label={minimap ? "Hide the map" : "Show the map"} className={minimap ? "on" : ""}>
            <Icon name="grid" size={13} />
          </ControlButton>
        </Controls>
        {minimap && (
          <MiniMap
            pannable
            zoomable
            className="mini"
            nodeClassName={(n) => (n.type === "frame" ? "mm-frame" : n.type === "band" ? "mm-band" : `mm-${TYPES[(n as ElementNodeT).data.el.type].tone}`)}
          />
        )}
      </ReactFlow>
      {!viewOnly && !overview && !still && <SelectionBar />}
      <FeatureEditBanner />
      {apiMixed && split && !viewOnly && !overview && !still && !featureEdit && <ApiSplitNote key={`split-${view.id}`} split={split} />}
      {menu && <ContextMenu target={menu} onClose={() => setMenu(null)} />}
      {quick && <QuickAddMenu target={quick} onClose={() => setQuick(null)} />}
    </>
  );
}

/**
 * Inside a backend several apps call whose drawing has no room for a box around each app's endpoints (drawn before
 * the API was split by app, or moved since): what Arrange would do, with the button. Closed, it stays away until the
 * inside is opened again.
 */
function ApiSplitNote({ split }: { split: ApiSplit }) {
  const [closed, setClosed] = useState(false);
  const owner = useStore((s) => (currentView(s).owner ? elementById(s.project, currentView(s).owner as string) : undefined));
  if (closed || !owner) return null;
  const apps = split.apps.map((a) => a.name);
  const listed = apps.length < 2 ? apps.join("") : `${apps.slice(0, -1).join(", ")} and ${apps[apps.length - 1]}`;
  return (
    <div className="split-note" role="status">
      <Icon name="layers" size={15} />
      <span>
        <b>{listed} have their own endpoints here.</b> Arrange to draw a box around each app's.
      </span>
      <button type="button" className="split-go" onClick={() => useStore.getState().askArrange()} title="Lay the inside out again by layer, each app's endpoints together. One Undo puts it back.">
        <Icon name="board" size={13} /> Arrange
      </button>
      <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={() => setClosed(true)}>
        <Icon name="x" size={12} />
      </button>
    </div>
  );
}
