import { useRef, useState } from "react";
import { canHaveInner, INSIDE_FIELDS, insideType, plural, TYPES } from "../../model/catalog";
import { fieldsHere, modulesOf, needsOf } from "../../model/fields";
import { choicesFor } from "../../model/fieldChoices";
import { FieldValue } from "./FieldValue";
import { childrenOf, featuresUsing, homeViewId, innerViewOf } from "../../model/queries";
import type { PlanElement } from "../../model/types";
import { currentView, useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { DeleteButton, ElLink, FileHead, useNameFocus } from "./common";
import { isComposition } from "../../model/screens";
import { FlowEditor } from "./FlowEditor";
import { NoteSections } from "./NoteSections";
import { short } from "../ConfirmDelete";
import { ScreenParts } from "./ScreenParts";
import { isDataStore, tablesOf } from "../../model/data";
import { elementById } from "../../model/paths";
import { DatabaseTables, TableColumns, TableLinks } from "./TableColumns";
import { securityOf, securityPage, zoneIsSet, zoneOf, marksOf, type SecPage } from "../../model/security";
import { ZONES } from "../../model/securityLists";
import { buildCount, buildOf, isBuildable, partsInside } from "../../model/build";
import { AddedNote, CodeField } from "../build/Build";
import { BuildBar, BuildSwitch } from "../build/BuildSwitch";
import { DetailSection } from "./DetailSection";

/** How far the part is built, where it is in the code, and whether it was added while building. */
function BuildBlock({ el }: { el: PlanElement }) {
  const project = useStore((s) => s.project);
  const inside = partsInside(project, el.id).filter((e) => isBuildable(e.type));
  const buildable = isBuildable(el.type);
  if (!buildable && !el.unplanned && !el.code) return null;
  return (
    <section className="fbuild" aria-label="Build">
      <div className="fbuild-row">
        <span className="fbuild-label">
          <Icon name="hammer" size={12} /> Build
        </span>
        {buildable && <BuildSwitch el={el} small />}
        {inside.some((e) => buildOf(e) !== "planned") && (
          <span className="fbuild-inside" title="How much of what is inside it is built">
            <BuildBar c={buildCount(inside)} /> inside
          </span>
        )}
      </div>
      {(buildOf(el) !== "planned" || el.code) && <CodeField el={el} />}
      {el.unplanned && <AddedNote id={el.id} />}
    </section>
  );
}

/**
 * What the security plan says about a part, read-only: its zone, the threats to it, the keys it uses and the sensitive
 * columns of a table. Changing any of it happens in the Security section.
 */
function SecurityBlock({ el }: { el: PlanElement }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const sec = securityOf(project);
  const zone = zoneOf(project, el.id);
  const threats = sec.threats.filter((t) => t.on === el.id);
  const keys = sec.secrets.filter((s) => s.usedBy.includes(el.id) || s.for === el.id);
  const table = el.type === "entity" ? tablesOf(project).find((t) => t.key === el.id) : undefined;
  const marked = table?.columns.filter((c) => marksOf(c).length) ?? [];
  if (!zone && !threats.length && !keys.length) return null;
  const go = (page: SecPage) => useStore.getState().openSecurity(page, page === "keys" ? (keys[0]?.id ?? el.id) : page === "threats" ? (threats[0]?.id ?? null) : el.id);
  // The page where most of this part's security is changed.
  const home: SecPage =
    el.type === "endpoint" ? "access"
    : table ? "data"
    : ["actor", "frontend", "mobile", "desktop", "cli", "kiosk", "extension", "identity", "gateway", "loadbalancer"].includes(el.type) ? "signin"
    : isDataStore(el.type) ? "data"
    : el.type === "secrets" ? "keys"
    : el.parent ? "threats" : "zones";
  return (
    <section className="block sec-block" aria-label="Security">
      <div className="block-head">
        <h5>Security</h5>
        <button type="button" className="link-btn" onClick={() => go(home)}>
          <Icon name="shield" size={12} /> {editing ? "Edit in Security" : "Open in Security"}
        </button>
      </div>
      <ul className="sec-facts">
        {zone && (
          <li>
            <button type="button" className="k-btn" onClick={() => go("zones")}>Zone</button> {ZONES.find((z) => z.id === zone)?.label}
            {!el.parent && !zoneIsSet(el) && <span className="k"> (as its type)</span>}
            {el.parent && <span className="k"> (as what it is inside)</span>}
          </li>
        )}
        {marked.length > 0 && (
          <li>
            <button type="button" className="k-btn" onClick={() => go("data")}>Sensitive</button> {marked.map((c) => `${c.name} (${marksOf(c).join(", ")})`).join(", ")}
          </li>
        )}
        {threats.length > 0 && (
          <li>
            <button type="button" className="k-btn" onClick={() => go("threats")}>Threats</button> {threats.length}, {threats.filter((t) => t.status === "open").length} open
          </li>
        )}
        {keys.length > 0 && (
          <li>
            <button type="button" className="k-btn" onClick={() => go("keys")}>Keys</button> {keys.map((k) => k.name || k.id).join(", ")}
          </li>
        )}
      </ul>
    </section>
  );
}

export function ElementFile({ el }: { el: PlanElement }) {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const a = useStore.getState();
  const editing = useEditing();
  const nameRef = useRef<HTMLInputElement>(null);
  useNameFocus(nameRef);

  const t = TYPES[el.type];
  const [connectTo, setConnectTo] = useState("");
  const [direction, setDirection] = useState("out");
  const inner = innerViewOf(project, el.id);
  const kids = childrenOf(project, el.id);
  // Which components a screen is built from has its own list, so those lines are not listed again here.
  const outgoing = project.relations.filter((r) => r.from === el.id && !isComposition(project, r));
  const incoming = project.relations.filter((r) => r.to === el.id && !isComposition(project, r));
  const features = featuresUsing(project, el.id);
  const addable = el.parent ? [] : project.features.filter((f) => !f.touches.includes(el.id));
  const onView = view.items.some((i) => i.id === el.id);
  const kidTypes = [...new Set(kids.map((k) => k.type))];
  const summary = kidTypes.length
    ? kidTypes.map((t) => plural(TYPES[t].label, kids.filter((k) => k.type === t).length)).join(" · ")
    : "Nothing drawn inside yet";
  const suggested = (t.inner ?? []).map((x) => TYPES[x].label.toLowerCase()).join(", ");
  // The fields every symbol of this type has keep their names and stay in its file, so every file of a type keeps
  // the same structure; their values change as usual. Only fields added here can be renamed or removed. A name being
  // typed stays a name being typed, even when it reaches one of those names. Inside some symbols a type has other
  // fields than on the system diagram (a table inside a database, a route inside a gateway): those are the ones. In
  // an app server, a database or a symbol split into modules, every part has a module field too; and the fields the
  // plan needs of it once they apply (an adapter's maps, an extra part's why, a sensitive store's encryption).
  const [naming, setNaming] = useState<number | null>(null);
  const inType = insideType(project, el);
  // "API gateway" keeps its capitals; "App server" reads "app server" in a sentence.
  const lower = (s: string) => s.replace(/^(\w)(\w*)/, (m, first: string, rest: string) => (/[A-Z]/.test(rest) ? m : first.toLowerCase() + rest));
  const place = inType && INSIDE_FIELDS[el.type]?.[inType] ? lower(TYPES[inType].label) : null;
  const needs = needsOf(project, el);
  const common = [...fieldsHere(project, el), ...needs.map((n) => n.field)];
  const modules = el.parent && common.includes("module") ? modulesOf(project, el.parent) : null;
  const inLabel = inType ? lower(TYPES[inType].label) : "";
  const ownerName = el.parent ? (elementById(project, el.parent)?.name ?? "") : "";
  const order = common.map((f) => f.toLowerCase());
  const firsts = new Set<number>();
  const seen = new Set<string>();
  el.props.forEach(([k], i) => {
    const key = k.trim().toLowerCase();
    if (!order.includes(key) || seen.has(key)) return;
    seen.add(key);
    firsts.add(i);
  });
  const fixed = new Set([...firsts].filter((i) => i !== naming));
  // The type's fields a file leaves out (an AI or a coding agent may write fewer) show too, empty, where the type has
  // them: after the type's field before them, else before the one after them, else first. A value typed in writes
  // the field at that place. Rows of the type's fields are keyed by name, so the box typed in stays the same box.
  type Row = { i: number } | { missing: string };
  const rows: Row[] = el.props.map((_, i) => ({ i }));
  const rank = (r: Row) => ("i" in r ? (firsts.has(r.i) ? order.indexOf(el.props[r.i][0].trim().toLowerCase()) : -1) : order.indexOf(r.missing.toLowerCase()));
  for (const f of common) {
    if (seen.has(f.toLowerCase())) continue;
    const want = order.indexOf(f.toLowerCase());
    let at = -1;
    rows.forEach((r, n) => {
      const k = rank(r);
      if (k >= 0 && k < want) at = n + 1;
    });
    if (at < 0) {
      const n = rows.findIndex((r) => rank(r) > want);
      at = n < 0 ? 0 : n;
    }
    rows.splice(at, 0, { missing: f });
  }
  // "an endpoint", "an API gateway", but "a use case", "a UI component".
  const withA = (w: string) => `${/^[aeiou]/i.test(w) && !/^(us|ui|uni)/i.test(w) ? "an" : "a"} ${w}`;
  const lockTitle = `Every ${lower(t.label)}${place ? ` inside ${withA(place)}` : ""} has this field, so its name stays and it stays in the file. Change its value, or leave it empty.`;
  const moduleWhy =
    modules === "split" ? `${ownerName} is split into modules, so every part inside it says which module it is in.`
    : modules && inType === "server" ? "Every part inside an app server says which module it is in: the Layers view groups and filters by it."
    : modules ? `Every table inside ${withA(inLabel)} says which area of the system it belongs to, and so which module or service owns it.`
    : "";
  const lockFor = (k: string) => {
    const key = k.trim().toLowerCase();
    const need = needs.find((n) => n.field.toLowerCase() === key);
    if (need) return `${need.why} Change its value, or leave it empty.`;
    return modules && key === "module" ? `${moduleWhy} Change its value, or leave it empty.` : lockTitle;
  };

  return (
    <div className="fileview">
      <FileHead tone={t.tone} icon={el.type} label={t.label} id={el.id} />
      <input ref={nameRef} className="ftitle" value={el.name} readOnly={!editing} onChange={(e) => a.updateElement(el.id, { name: e.target.value })} aria-label="Name" />
      <input className="fsub" value={el.sub ?? ""} readOnly={!editing} placeholder={editing ? "Short line under the name, e.g. the technology" : ""} onChange={(e) => a.updateElement(el.id, { sub: e.target.value })} aria-label="Subtitle" />
      <p className="inspector-hint">{editing ? "Changes save automatically. Use Undo to restore an edit." : "View only. Switch to Edit in the top bar to make changes."}</p>

      <section className="props" aria-label="Properties">
        {(place || modules) && (
          <p
            className="props-place"
            title={[
              place ? `On a system diagram ${withA(lower(t.label))} has other fields: ${t.template.props.join(", ")}.` : "",
              moduleWhy,
            ].filter(Boolean).join(" ")}
          >
            Fields of {withA(lower(t.label))} inside {withA(inLabel)}
            {modules === "split" ? " split into modules" : ""}
          </p>
        )}
        {rows.map((r, n) => {
          const missing = "missing" in r ? r.missing : null;
          const i = "i" in r ? r.i : -1;
          const [k, v] = missing !== null ? [missing, ""] : el.props[i];
          const key = missing !== null || firsts.has(i) ? `c-${k.trim().toLowerCase()}` : `p-${i}`;
          // Security fields are changed in the Security section only; here they show what they say, and the way there.
          const page = securityPage(el, k);
          if (missing !== null && !page) {
            // Where the field goes in the list when a value is typed: after the fields shown above it.
            const at = rows.slice(0, n).filter((x) => "i" in x).length;
            return (
              <div className="prop fixed missing" key={key}>
                <span className="pk static" title={lockFor(k)}>{k}</span>
                <FieldValue value="" choices={choicesFor(project, el, k)} editing={editing} label={`Value of ${k}`} onChange={(value) => value && a.insertProp(el.id, at, k, value)} />
                <span className="prop-lock edit-only" title={lockFor(k)} aria-hidden="true">
                  <Icon name="lock" size={12} />
                </span>
              </div>
            );
          }
          return page ? (
            <div className="prop sec-prop" key={key}>
              <span className="pk static">{k}</span>
              <span className="sec-val" aria-label={`Value of ${k}`}>{v.trim() || <i>not written</i>}</span>
              <button type="button" className="icon-btn" title={`${editing ? "Edit" : "See"} in Security`} aria-label={`Edit ${k} in Security`} onClick={() => a.openSecurity(page, el.id)}>
                <Icon name="shield" size={13} />
              </button>
            </div>
          ) : (
            <div className={`prop${fixed.has(i) ? " fixed" : ""}`} key={key}>
              {fixed.has(i) ? (
                <span className="pk static" title={lockFor(k)}>
                  {k}
                </span>
              ) : (
                <input
                  className="pk"
                  value={k}
                  readOnly={!editing}
                  onFocus={() => setNaming(i)}
                  onBlur={() => setNaming(null)}
                  onChange={(e) => a.setProp(el.id, i, e.target.value, v)}
                  aria-label="Field name"
                />
              )}
              {/* The type's fields offer their choices: common ones, or the parts of this plan they name. */}
              <FieldValue value={v} choices={fixed.has(i) ? choicesFor(project, el, k) : null} editing={editing} label={`Value of ${k}`} onChange={(value) => a.setProp(el.id, i, k, value)} />
              {fixed.has(i) ? (
                <span className="prop-lock edit-only" title={lockFor(k)} aria-hidden="true">
                  <Icon name="lock" size={12} />
                </span>
              ) : (
                <button
                  type="button"
                  className="icon-btn edit-only"
                  title="Remove field"
                  aria-label={`Remove ${k}`}
                  onClick={() =>
                    a.askFirst({ title: `Remove the field ${k || "without a name"}?`, intro: "Its value goes with it:", details: v.trim() ? [`${k}: ${short(v)}`] : [], confirm: "Remove", run: () => a.removeProp(el.id, i) })
                  }
                >
                  <Icon name="x" size={12} />
                </button>
              )}
            </div>
          );
        })}
        <button type="button" className="link-btn edit-only" onClick={() => a.addProp(el.id)}>
          <Icon name="plus" size={12} /> Add field
        </button>
      </section>

      {el.type === "entity" && (
        <>
          <TableColumns el={el} />
          <TableLinks el={el} />
        </>
      )}
      {isDataStore(el.type) && <DatabaseTables el={el} />}

      {/* Its notes, a box for each section; a table's columns are edited in rows above, so not here. */}
      <NoteSections el={el} />

      {el.type === "usecase" && <FlowEditor uc={el} />}
      {(el.type === "screen" || el.type === "uicomponent") && <ScreenParts el={el} />}
      <DetailSection title="Security" summary="Zones, threats and keys"><SecurityBlock el={el} /></DetailSection>

      {(isBuildable(el.type) || el.unplanned || el.code) && <DetailSection title="Build tracking" summary={buildOf(el) === "done" ? "Built" : buildOf(el) === "building" ? "Being built" : "Planned"}><BuildBlock el={el} /></DetailSection>}

      {(inner || (editing && canHaveInner(el.type))) && (
        <DetailSection title="Inside this part" summary={kids.length ? plural("part", kids.length) : "No parts yet"}>
          {inner ? (
            <>
              <p className="muted-text">{summary}</p>
              {!isDataStore(el.type) && kids.length > 0 && (
                <div className="inner-parts">
                  {kidTypes.map((type) => {
                    const list = kids.filter((k) => k.type === type);
                    return (
                      <div key={type} className="inner-group">
                        <span className="inner-kind">
                          <Icon name={type} size={12} /> {plural(TYPES[type].label, list.length)}
                        </span>
                        <span className="inner-list">
                          {list.slice(0, 12).map((k) => (
                            <ElLink key={k.id} id={k.id} />
                          ))}
                          {list.length > 12 && <span className="muted-text">and {list.length - 12} more</span>}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {view.id === inner.id ? (
                <button type="button" className="btn soft" onClick={a.goUp}>
                  <Icon name="up" size={13} /> Back to {project.views.find((v) => v.id === homeViewId(project, el.id, ""))?.name ?? "overview"}
                </button>
              ) : (
                <button type="button" className="btn soft" onClick={() => a.enterView(inner.id)}>
                  <Icon name="layers" size={13} /> Open inner view
                </button>
              )}
            </>
          ) : (
            <>
              <p className="muted-text">Draw what is inside it, for example: {suggested}.</p>
              <button type="button" className="btn soft" onClick={() => a.createInnerView(el.id)}>
                <Icon name="layers" size={13} /> Create inner view
              </button>
            </>
          )}
        </DetailSection>
      )}

      <DetailSection title="Connections and features" summary={`${outgoing.length + incoming.length} connections · ${features.length} features`}>
      <section className="links">
        {el.parent && (
          <>
            <h5>Part of</h5>
            <div><ElLink id={el.parent} /> <span className="k">inner view</span></div>
          </>
        )}
        {outgoing.length > 0 && (
          <>
            <h5>Outgoing</h5>
            <ul>
              {outgoing.map((r) => (
                <li key={r.id}>
                  <button type="button" className="k-btn" onClick={() => a.inspect(r.id)}>{r.kind} →</button> <ElLink id={r.to} />
                </li>
              ))}
            </ul>
          </>
        )}
        {incoming.length > 0 && (
          <>
            <h5>Backlinks</h5>
            <ul>
              {incoming.map((r) => (
                <li key={r.id}>
                  <ElLink id={r.from} /> <button type="button" className="k-btn" onClick={() => a.inspect(r.id)}>→ {r.kind}</button>
                </li>
              ))}
            </ul>
          </>
        )}
        <h5>Used by features</h5>
        {features.length ? (
          <div className="chips">
            {features.map((f) => (
              <button key={f.id} type="button" className="fchip" onClick={() => a.inspect(f.id)}>
                <b>{f.id}</b>{f.name}
              </button>
            ))}
          </div>
        ) : (
          <p className="muted-text">No feature uses this yet.</p>
        )}
        {addable.length > 0 && (
          <select className="add-to edit-only" value="" onChange={(e) => e.target.value && a.toggleTouch(e.target.value, el.id)} aria-label="Add to a feature">
            <option value="">Add to a feature…</option>
            {addable.map((f) => (
              <option key={f.id} value={f.id}>{f.id} {f.name}</option>
            ))}
          </select>
        )}
      </section>
      {editing && <div className="inspector-connect" aria-label="Add connection">
        <h5>Add connection</h5>
        <select value={direction} onChange={(e) => setDirection(e.target.value)} aria-label="Connection direction"><option value="out">This part connects to</option><option value="in">This part receives from</option></select>
        <select value={connectTo} onChange={(e) => setConnectTo(e.target.value)} aria-label="Connect with part"><option value="">Choose a part…</option>{project.elements.filter((e) => e.id !== el.id).map((e) => <option key={e.id} value={e.id}>{e.name} · {e.id}</option>)}</select>
        <button type="button" className="btn soft small" disabled={!connectTo} onClick={() => direction === "out" ? a.addRelation(el.id, connectTo) : a.addRelation(connectTo, el.id)}><Icon name="plus" size={12} /> Connect</button>
      </div>}
      </DetailSection>

      <DetailSection title="Diagram and deletion">
      <section className="actions edit-only">
        {onView && (
          <button type="button" className="btn ghost" onClick={() => a.removeFromView(el.id)}>
            Hide from this diagram
          </button>
        )}
        {!onView && view.owner !== el.id && <button type="button" className="btn ghost" onClick={() => a.showOnView(el.id)}>Show on this diagram</button>}
        <DeleteButton label="Delete element" onClick={() => a.askDeleteElement(el.id)} />
      </section>
      <p className="muted-text">Hiding keeps the part and its connections in the plan. Deleting removes it and everything inside it.</p>
      </DetailSection>
    </div>
  );
}
