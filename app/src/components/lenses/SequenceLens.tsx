import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TYPES } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { featuresOf, scenarioById } from "../../model/scenarios";
import { featureSequence, type Sequence } from "../../model/sequence";
import type { Feature, Project, View } from "../../model/types";
import { arrivedZoom, noteZoom } from "../../store/history";
import { currentView, focusOf, useStore } from "../../store/useStore";
import { statusClass } from "../features/FeaturesSidebar";
import { useClickAway, useHandPan } from "../HandScroll";
import { ZoomLevel } from "../inside/Connectors";
import { Icon } from "../Icon";
import { ToolSwitch } from "../ToolSwitch";
import { LensEmpty } from "./LensTabs";

/** Features worth showing first: inside a service, the ones that pass through it. */
function relevantFeatures(p: Project, v: View): Feature[] {
  if (!v.owner) return p.features;
  const owner = v.owner;
  const here = p.features.filter((f) => f.steps[owner]?.length || f.touches.includes(owner));
  return here.length ? here : p.features;
}

/**
 * The feature the Sequence view shows: the selected one (in the Features section, the one it shows), else the last
 * one shown, else the first that fits.
 */
function useSubject() {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const sel = useStore(focusOf);
  const seqFeature = useStore((s) => s.seqFeature);
  const scn = scenarioById(project, sel);
  const relevant = useMemo(() => (scn ? featuresOf(project, scn) : relevantFeatures(project, view)), [project, view, scn]);
  const feature = project.features.find((f) => f.id === sel) ?? relevant.find((f) => f.id === seqFeature) ?? (scn ? undefined : project.features.find((f) => f.id === seqFeature)) ?? relevant[0] ?? null;
  return { project, view, relevant, feature };
}

export function SequenceBar() {
  const { project, view, relevant, feature } = useSubject();
  const { select, setSeqFeature, openFeature } = useStore.getState();
  const others = project.features.filter((f) => !relevant.includes(f));
  const owner = view.owner ? elementById(project, view.owner) : undefined;
  const option = (f: Feature) => (
    <option key={f.id} value={f.id}>
      {f.id} · {f.name}
    </option>
  );
  return (
    <div className="toolbar-wrap">
      <div className="toolbar lens-bar" role="toolbar" aria-label="Sequence">
        <ToolSwitch />
        <Icon name="feature" size={15} className="lens-bar-icon" />
        {feature ? (
          <select
            className="lens-select"
            value={feature.id}
            aria-label="Feature to show"
            onChange={(e) => {
              select(e.target.value, true);
              setSeqFeature(e.target.value);
            }}
          >
            {others.length ? <optgroup label={owner ? `Through ${owner.name}` : "Features"}>{relevant.map(option)}</optgroup> : relevant.map(option)}
            {others.length > 0 && <optgroup label="Other features">{others.map(option)}</optgroup>}
          </select>
        ) : (
          <span className="lens-count">No features yet</span>
        )}
        {feature && (
          <>
            <span className="fv-status">
              <span className={`st-dot ${statusClass(feature.status)}`} /> {feature.status}
            </span>
            <button type="button" className="btn small ghost" onClick={() => openFeature(feature.id)}>
              <Icon name="feature" size={12} /> Edit in Features
            </button>
          </>
        )}
        <span className="tb-hint">
          <span className="seq-key" /> waits for an answer · <span className="seq-key async" /> sent without waiting · click a box or an arrow to open it
        </span>
      </div>
    </div>
  );
}

export function SequenceView() {
  const { project, view, feature } = useSubject();
  const sel = useStore((s) => s.sel);
  const seqFeature = useStore((s) => s.seqFeature);
  const { select, setSeqFeature, openFeature, setActivity, setLens } = useStore.getState();
  useEffect(() => {
    if (feature && feature.id !== seqFeature) setSeqFeature(feature.id);
  }, [feature, seqFeature, setSeqFeature]);
  const seq = useMemo(() => (feature ? featureSequence(project, feature) : null), [project, feature]);

  if (!feature || !seq) {
    return (
      <LensEmpty icon="sequence" title="No features yet" action={["Open Features", () => setActivity("features")]}>
        A sequence shows one feature step by step: who calls whom, in order. Features are written in the Features section.
      </LensEmpty>
    );
  }
  if (!seq.rows.length) {
    return (
      <LensEmpty icon="sequence" title={`${feature.name} has no path yet`} action={["Edit in Features", () => openFeature(feature.id)]}>
        The sequence is drawn from the parts a feature goes through and its steps inside services. Add them in the Features section.
      </LensEmpty>
    );
  }
  return (
    <ZoomBox key={feature.id}>
      <SequenceDiagram
        seq={seq}
        sel={sel}
        here={view.owner}
        onPick={(id) => select(id, true)}
        onOpen={(id) => {
          select(id, true);
          setLens("architecture");
        }}
      />
    </ZoomBox>
  );
}

const ZOOM_MIN = 0.4;
const clampZoom = (z: number) => Math.min(1.5, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

/** How much one wheel event zooms: a mouse wheel's notch by a tenth, a touchpad's small steps by as little. */
function wheelFactor(e: WheelEvent): number {
  const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
  return Math.min(1.25, Math.max(0.8, 1.1 ** (-px / 100)));
}

/**
 * A scrolling area whose content can be zoomed with the buttons or Ctrl+wheel, toward the mouse; the wheel alone
 * scrolls. A wide diagram opens zoomed out just enough to fit, but not below 75%, so the text stays readable.
 */
export function ZoomBox({ children, floor = 0.75 }: { children: ReactNode; floor?: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  const tool = useHandPan(scroller);
  useClickAway(scroller);
  // Back or Forward to this page: the zoom it had then, instead of fitting the width.
  const restored = useRef(arrivedZoom());
  const [zoom, setZoom] = useState(() => restored.current ?? 1);
  useEffect(() => noteZoom(zoom), [zoom]);
  // The zoom as the wheel turns it, unrounded, so a touchpad's small steps add up; and the point to keep under the mouse.
  const exact = useRef(1);
  const shownZoom = useRef(1);
  const anchor = useRef<{ x: number; y: number; mx: number; my: number; to: number } | null>(null);
  // After a wheel zoom, scroll so the point that was under the mouse is under it again.
  useLayoutEffect(() => {
    shownZoom.current = zoom;
    exact.current = zoom;
    const box = scroller.current;
    const at = anchor.current;
    anchor.current = null;
    if (!box || !at || at.to !== zoom) return;
    box.scrollLeft = at.x * zoom - at.mx;
    box.scrollTop = at.y * zoom - at.my;
  }, [zoom]);
  const fit = (floor: number) => {
    const box = scroller.current;
    if (!box) return;
    // The scroll width is what shows at the current zoom; divide it back to full size.
    const natural = box.scrollWidth / zoom;
    setZoom(clampZoom(Math.max(floor, Math.min(1, (box.clientWidth - 8) / natural))));
  };
  useEffect(() => {
    if (restored.current === undefined) fit(floor);
    // Only when first shown; after that the user decides.
  }, []);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    // Ctrl+wheel (and a touchpad's pinch) zooms the diagram instead of the whole window. React's wheel handler
    // cannot stop the browser's zoom.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const was = exact.current;
      const next = Math.min(1.5, Math.max(ZOOM_MIN, was * wheelFactor(e)));
      exact.current = next;
      const shown = clampZoom(next);
      if (shown === (anchor.current?.to ?? shownZoom.current)) return;
      // The point under the mouse, at the zoom on screen; events that come before the next drawing keep the first.
      if (!anchor.current) {
        const r = box.getBoundingClientRect();
        const mx = e.clientX - r.left;
        const my = e.clientY - r.top;
        anchor.current = { x: (box.scrollLeft + mx) / shownZoom.current, y: (box.scrollTop + my) / shownZoom.current, mx, my, to: shown };
      } else anchor.current.to = shown;
      setZoom(shown);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, []);
  return (
    <>
      <div className={`lens-scroll tool-${tool}`} ref={scroller}>
        {/* A percentage width is not scaled by zoom, so 100% is the window's width at any zoom. */}
        <div className="zoom-content" style={{ zoom, minWidth: "100%" }}>
          <ZoomLevel.Provider value={zoom}>{children}</ZoomLevel.Provider>
        </div>
      </div>
      <div className="zoom-bar" role="group" aria-label="Zoom">
        <button type="button" className="icon-btn" aria-label="Zoom out" title="Zoom out (Ctrl+wheel)" onClick={() => setZoom((z) => clampZoom(z - 0.1))}>
          −
        </button>
        <button type="button" className="zoom-pct" title="Back to 100%" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="icon-btn" aria-label="Zoom in" title="Zoom in (Ctrl+wheel)" onClick={() => setZoom((z) => clampZoom(z + 0.1))}>
          +
        </button>
        <button type="button" className="zoom-fit" title="Fit the width of the window" onClick={() => fit(ZOOM_MIN)}>
          Fit width
        </button>
      </div>
    </>
  );
}

/**
 * Lifelines as grid columns and messages as grid rows, so long texts wrap and set their own row height.
 * Rows 1 and 2 hold the service names and the participants; each stretch inside a service gets a titled frame.
 */
export function SequenceDiagram({ seq, sel, here, onPick, onOpen }: { seq: Sequence; sel: string | null; here?: string; onPick: (id: string) => void; onOpen: (id: string) => void }) {
  const col = new Map(seq.participants.map((pp, i) => [pp.id, i]));
  const colsOf = (ids: string[]) => ids.map((id) => col.get(id)).filter((c): c is number => c !== undefined);
  const span = (ids: string[]) => {
    const cs = colsOf(ids);
    return cs.length ? `${Math.min(...cs) + 1} / ${Math.max(...cs) + 2}` : "1 / 2";
  };

  // A note on one lifeline also takes the columns beside it.
  const wide = (ids: string[]) => {
    const cs = colsOf(ids);
    if (cs.length !== 1 && new Set(cs).size !== 1) return span(ids);
    const c = cs[0] ?? 0;
    return `${Math.max(0, c - 1) + 1} / ${Math.min(seq.participants.length - 1, c + 1) + 2}`;
  };

  // Grid rows: each frame gets a title row before its first message.
  const rowOf: number[] = [];
  const frameRows = new Map<string, { title: number; end: number }>();
  let next = 3;
  seq.rows.forEach((_, i) => {
    const f = seq.frames.find((x) => x.first === i);
    if (f) frameRows.set(f.owner, { title: next++, end: 0 });
    rowOf[i] = next++;
    const closing = seq.frames.find((x) => x.last === i);
    if (closing) (frameRows.get(closing.owner) as { end: number }).end = rowOf[i];
  });

  const cells: ReactNode[] = [];
  cells.push(<div key="headbg" className="seq-headbg" style={{ gridColumn: `1 / ${seq.participants.length + 1}`, gridRow: "1 / 3" }} />);
  for (const g of seq.groups) {
    cells.push(
      <div key={`g-${g.owner}`} className={`seq-group${g.owner === here ? " is-here" : ""}`} style={{ gridColumn: span(g.ids), gridRow: 1 }}>
        <Icon name="layers" size={11} /> {g.name}
      </div>,
    );
  }
  seq.participants.forEach((pp, i) => {
    cells.push(
      <button
        key={`p-${pp.id}`}
        type="button"
        className={`seq-head tone-${TYPES[pp.type].tone}${sel === pp.id ? " on" : ""}`}
        style={{ gridColumn: i + 1, gridRow: 2 }}
        title={`${TYPES[pp.type].label}: ${pp.name}. Click to open its file; double-click to show it on the diagram.`}
        onClick={() => onPick(pp.id)}
        onDoubleClick={() => onOpen(pp.id)}
      >
        <Icon name={pp.type} size={15} />
        <span className="seq-name">{pp.name}</span>
        <span className="fid">{pp.id}</span>
      </button>,
    );
    cells.push(<div key={`l-${pp.id}`} className="seq-life" style={{ gridColumn: i + 1, gridRow: `3 / ${next}` }} />);
  });
  for (const f of seq.frames) {
    const rows = frameRows.get(f.owner);
    if (!rows) continue;
    const ids = seq.rows.slice(f.first, f.last + 1).flatMap((r) => (r.kind === "msg" ? [r.from, r.to] : seq.groups.find((g) => g.owner === r.frame)?.ids ?? [r.frame]));
    cells.push(
      <div key={`f-${f.owner}`} className={`seq-frame${f.owner === here ? " is-here" : ""}`} style={{ gridColumn: span(ids), gridRow: `${rows.title} / ${rows.end + 1}` }}>
        <span className="seq-frame-label">Inside {f.name}</span>
      </div>,
      // Gives the frame's title row its height.
      <div key={`fg-${f.owner}`} className="seq-gap" style={{ gridColumn: 1, gridRow: rows.title }} />,
    );
  }
  seq.rows.forEach((r, i) => {
    if (r.kind === "note") {
      const g = seq.groups.find((x) => x.owner === r.frame);
      // A feature's reply spans the service; a use case's note sits on the lifelines it names.
      cells.push(
        <div key={`r-${i}`} className={`seq-note${r.fail ? " fail" : ""}${r.over ? " on-line" : ""}`} style={{ gridColumn: wide(r.over ?? g?.ids ?? [r.frame]), gridRow: rowOf[i] }}>
          {r.fail ? <Icon name="warn" size={12} /> : !r.over && <Icon name="undo" size={12} />}
          {r.fail && <b>If it fails:</b>} {r.text}
        </div>,
      );
      return;
    }
    const a = col.get(r.from) ?? 0;
    const b = col.get(r.to) ?? 0;
    const dir = b >= a ? "right" : "left";
    const cls = `seq-msg to-${dir}${r.async || r.reply ? " async" : ""}${r.reply ? " reply" : ""}${r.relation && sel === r.relation ? " on" : ""}`;
    const body = (
      <>
        <span className="seq-text">
          <span className="seq-n">{r.n}</span>
          {r.text}
          {r.sub && <span className="seq-sub">{r.sub}</span>}
        </span>
        <span className="seq-arrow" />
      </>
    );
    const style = { gridColumn: `${Math.min(a, b) + 1} / ${Math.max(a, b) + 2}`, gridRow: rowOf[i] };
    cells.push(
      r.relation ? (
        <button key={`r-${i}`} type="button" className={cls} style={style} onClick={() => onPick(r.relation as string)} title="Click to open this line">
          {body}
        </button>
      ) : (
        <div key={`r-${i}`} className={cls} style={style}>
          {body}
        </div>
      ),
    );
  });

  return (
    <div className="seq" style={{ gridTemplateColumns: `repeat(${seq.participants.length}, var(--seq-col))` }} aria-label="Sequence diagram">
      {cells}
    </div>
  );
}
