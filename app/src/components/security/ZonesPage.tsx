import { useEffect, useMemo } from "react";
import { TYPES } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { nameOf } from "../../model/queries";
import { checkOf, crossings, fieldOf, rawField, securityFindings, typeZone, zoneOf, type Crossing } from "../../model/security";
import { ZONES } from "../../model/securityLists";
import type { Zone } from "../../model/types";
import { currentView, useEditing, useStore } from "../../store/useStore";
import { Canvas } from "../Canvas";
import { choicesFor } from "../../model/fieldChoices";
import { Icon } from "../Icon";
import { FieldValue } from "../right/FieldValue";
import { Toast } from "../Toast";
import { SecSideResizer, SeverityTag, useSecSideWidth } from "./Security";

const zoneLabel = (z: Zone | null) => ZONES.find((x) => x.id === z)?.label ?? "None";
const FROM: Record<string, string> = { target: "from what it goes to", key: "from the listed key", note: "from the line's note" };

/** The system diagram colored by trust zone, with what protects each line between zones, and a panel to set both. */
export function ZonesPage() {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const sel = useStore((s) => s.sel);
  const focus = useStore((s) => s.secFocus);
  const sideWidth = useSecSideWidth();
  const all = useMemo(() => crossings(project), [project]);
  const counts = useMemo(() => {
    const n: Record<Zone, number> = { public: 0, edge: 0, internal: 0, private: 0 };
    for (const i of view.items) {
      const z = zoneOf(project, i.id);
      if (z) n[z]++;
    }
    return n;
  }, [project, view]);
  // A check that pointed at a part or line selects it here.
  useEffect(() => {
    const p = useStore.getState().project;
    if (!focus) return;
    if (elementById(p, focus) || p.relations.some((r) => r.id === focus)) useStore.getState().select(focus, true);
    useStore.setState({ secFocus: null });
  }, [focus]);
  const bad = all.filter((c) => (!c.guard.encrypted || !c.guard.authenticates)).length;
  return (
    <div className="sec-zones">
      <div className="toolbar-wrap">
        <div className="toolbar sec-zone-bar" role="toolbar" aria-label="Trust zones">
          <span className="ov-title">
            <Icon name="canvas" size={14} /> Trust zones
          </span>
          <span className="zn-legend">
            {ZONES.map((z) => (
              <span key={z.id} className={`zn-chip zone-${z.id}`} title={z.says}>
                <i /> {z.label} <b>{counts[z.id]}</b>
              </span>
            ))}
            <span className="zn-chip line-ok" title="Something protects it">
              <i /> Protection documented
            </span>
            <span className="zn-chip line-bad" title="Encryption or authentication is absent or not documented">
              <i /> Protection incomplete <b>{bad}</b>
            </span>
          </span>
          <span className="tb-hint">Click a box or a line · hover to see what protects its lines</span>
        </div>
      </div>
      <div className="sec-zone-body" style={{ gridTemplateColumns: `minmax(0, 1fr) ${sideWidth}px` }}>
        <SecSideResizer />
        <div className="flow-area">
          <Canvas zones />
          <Toast />
        </div>
        <ZonePanel sel={sel} all={all} />
      </div>
    </div>
  );
}

function ZonePanel({ sel, all }: { sel: string | null; all: Crossing[] }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const el = sel ? elementById(project, sel) : undefined;
  const line = sel ? all.find((c) => c.rel.id === sel) : undefined;
  const plainLine = sel && !line ? project.relations.find((r) => r.id === sel) : undefined;
  const noWaf = useMemo(() => new Set(securityFindings(project).open.filter((f) => checkOf(f.key) === "no-waf").map((f) => f.target)), [project]);
  if (el && !el.parent) {
    const set = fieldOf(el, "zone");
    const auto = typeZone(el.type);
    const mine = all.filter((c) => c.rel.from === el.id || c.rel.to === el.id);
    return (
      <aside className="zn-side" aria-label={`Zone of ${el.name}`}>
        <div className="ov-card-head">
          <span className={`sw tone-${TYPES[el.type].tone}`} />
          <b>{el.name}</b>
          <span className="ov-id">{el.id}</span>
        </div>
        <label className="zn-field">
          <span>Zone</span>
          <select
            value={set ? (zoneOf(project, el.id) ?? "") : ""}
            disabled={!editing}
            aria-label="Zone"
            onChange={(e) => useStore.getState().setField(el.id, "zone", e.target.value, true)}
          >
            <option value="">As its type: {zoneLabel(auto)}</option>
            {ZONES.map((z) => (
              <option key={z.id} value={z.id}>
                {z.label}
              </option>
            ))}
          </select>
        </label>
        <p className="zn-says">{ZONES.find((z) => z.id === zoneOf(project, el.id))?.says}</p>
        {el.type === "waf" && (
          <label className="zn-field wide">
            <span>Protects</span>
            <FieldValue className="crit-text" value={rawField(el, "protects")} choices={choicesFor(project, el, "protects")} editing={editing} placeholder={editing ? "What it stands in front of, e.g. API Gateway" : ""} label="What it protects" onChange={(v) => useStore.getState().setField(el.id, "protects", v)} />
          </label>
        )}
        {noWaf.has(el.id) && (
          <div className="zn-note">
            <Icon name="warn" size={12} /> The internet reaches it with no firewall (WAF) in front.
            {editing && (
              <button type="button" className="btn small soft" onClick={() => useStore.getState().addSecurityPart("waf", el.id)}>
                <Icon name="plus" size={12} /> Add a WAF in front
              </button>
            )}
          </div>
        )}
        <h6>Lines to other zones ({mine.length})</h6>
        {mine.length ? mine.map((c) => <CrossingRow key={c.rel.id} c={c} />) : <p className="ov-none">None: every line stays in its zone.</p>}
        <button type="button" className="btn small ghost" onClick={() => useStore.getState().showInExplorer(el.id)}>
          <Icon name="files" size={12} /> Open in Explorer
        </button>
      </aside>
    );
  }
  if (line) {
    return (
      <aside className="zn-side" aria-label="Line between zones">
        <h6>Line between zones</h6>
        <CrossingRow c={line} open />
        <button type="button" className="btn small ghost" onClick={() => useStore.getState().showInExplorer(line.rel.id)}>
          <Icon name="files" size={12} /> Open in Explorer
        </button>
      </aside>
    );
  }
  if (plainLine) {
    // A line that stays in one zone needs nothing, but can still say what protects it.
    const z = zoneOf(project, plainLine.from);
    return (
      <aside className="zn-side" aria-label="Line">
        <h6>Line</h6>
        <div className="zn-line ok on" data-sec={plainLine.id}>
          <span className="zn-ends">
            {nameOf(project, plainLine.from)} <span className="zn-kind">{plainLine.kind}</span> {nameOf(project, plainLine.to)}
          </span>
          <span className="zn-cross">{z ? `Stays in the ${zoneLabel(z).toLowerCase()} zone: nothing is asked for` : "Not in a zone"}</span>
          <input
            className="crit-text zn-auth"
            value={plainLine.auth ?? ""}
            readOnly={!editing}
            placeholder={editing ? "What protects it, if you want to say" : ""}
            aria-label={`What protects ${nameOf(project, plainLine.from)} to ${nameOf(project, plainLine.to)}`}
            onChange={(e) => useStore.getState().updateRelation(plainLine.id, { auth: e.target.value })}
          />
        </div>
        <button type="button" className="btn small ghost" onClick={() => useStore.getState().showInExplorer(plainLine.id)}>
          <Icon name="files" size={12} /> Open in Explorer
        </button>
      </aside>
    );
  }
  const open = all.filter((c) => (!c.guard.encrypted || !c.guard.authenticates));
  const done = all.filter((c) => c.guard.encrypted && c.guard.authenticates);
  return (
    <aside className="zn-side" aria-label="Lines between zones">
      <p className="zn-says">
        A line from one zone to another carries requests or data across a boundary. Say what protects each one: TLS, and how the caller proves
        who it is.
      </p>
      <h6>Protection incomplete ({open.length})</h6>
      {open.length ? open.map((c) => <CrossingRow key={c.rel.id} c={c} />) : <p className="ov-none">None.</p>}
      <h6>Protection documented ({done.length})</h6>
      {done.map((c) => (
        <CrossingRow key={c.rel.id} c={c} />
      ))}
    </aside>
  );
}

/** One line between zones: where it goes, what protects it, and the line's own auth to write. */
function CrossingRow({ c, open = false }: { c: Crossing; open?: boolean }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const sel = useStore((s) => s.sel);
  const derived = c.guard.from !== "line" && !!c.guard.text;
  return (
    <div className={`zn-line${c.guard.encrypted && c.guard.authenticates ? " ok" : " bad"}${sel === c.rel.id ? " on" : ""}`} data-sec={c.rel.id}>
      <button type="button" className="zn-line-head" onClick={() => useStore.getState().select(c.rel.id, true)} title="Show it on the diagram">
        <span className="zn-ends">
          {nameOf(project, c.rel.from)} <span className="zn-kind">{c.rel.kind}</span> {nameOf(project, c.rel.to)}
        </span>
        <span className="zn-cross">
          {zoneLabel(c.from)} → {zoneLabel(c.to)}
        </span>
        {(!c.guard.encrypted || !c.guard.authenticates) && <SeverityTag s={c.severity} />}
      </button>
      {derived && (
        <p className="zn-guard">
          <Icon name={c.guard.encrypted && c.guard.authenticates ? "check" : "warn"} size={11} /> {c.guard.text} <span>({FROM[c.guard.from]})</span>
        </p>
      )}
      {/* In the list, only the line picked has its box to write in; the others say what protects them, if anything. */}
      {!open && sel !== c.rel.id && c.rel.auth && !derived && (
        <p className="zn-guard">
          <Icon name={c.guard.encrypted && c.guard.authenticates ? "check" : "warn"} size={11} /> {c.rel.auth}
        </p>
      )}
      {(open || sel === c.rel.id) && (editing || c.rel.auth) && (
        <input
          className="crit-text zn-auth"
          value={c.rel.auth ?? ""}
          readOnly={!editing}
          placeholder={editing ? (derived ? "Write it on the line to say more" : "e.g. TLS + JWT, mTLS, API key from the vault") : ""}
          aria-label={`What protects ${nameOf(project, c.rel.from)} to ${nameOf(project, c.rel.to)}`}
          onChange={(e) => useStore.getState().updateRelation(c.rel.id, { auth: e.target.value })}
        />
      )}
    </div>
  );
}
