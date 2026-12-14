import {
  applyNodeChanges, Background, BackgroundVariant, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Handle, MarkerType, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type EdgeProps, type Node as FlowNode, type NodeChange, type NodeProps,
} from "@xyflow/react";
import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type Ref } from "react";
import { cardSize, erdLayout, makeRules, nextCardSpot, ruleSet, singular, columnRows, tableDepths, tableLinks, tablesOf, toggleRule, type Access, type ColumnRow, type Table, type TableLink } from "../../model/data";
import { elementById } from "../../model/paths";
import type { PlanElement } from "../../model/types";
import { currentView, restingSel, useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { ToolSwitch } from "../ToolSwitch";
import { useTheme } from "../Theme";
import { LensEmpty } from "../lenses/LensTabs";
import { Connectors, type Link } from "./Connectors";
import { short } from "../ConfirmDelete";

/** Column types offered while typing one; any other type can be written too. */
export const COLUMN_TYPES = ["uuid", "text", "varchar(255)", "integer", "bigint", "smallint", "numeric(12,2)", "boolean", "date", "timestamptz", "time", "jsonb", "bytea", "serial", "bigserial"];

/**
 * A fixed ER diagram, for a use case's Data tab: tables as cards in columns, the ones others point at on the left,
 * and a line from each foreign key to the table it points at.
 */
export function ErdDiagram({ tables, access, faded, sel, onPick }: { tables: Table[]; access?: Map<string, Access>; faded?: Set<string>; sel: string | null; onPick: (t: Table) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const links = tableLinks(tables);
  const columns = useMemo(() => {
    const depth = tableDepths(tables);
    const most = Math.max(0, ...depth.values());
    return Array.from({ length: most + 1 }, (_, d) => tables.filter((t) => depth.get(t.key) === d));
  }, [tables]);
  const pkOf = (key: string) => tables.find((t) => t.key === key)?.columns.find((c) => c.pk)?.name;
  const drawn: Link[] = links.map((l) => ({
    from: `${l.from}.${l.column}`,
    to: pkOf(l.to) ? `${l.to}.${pkOf(l.to)}` : l.to,
    ends: linkEnds(l),
    tone: faded?.has(l.from) || faded?.has(l.to) ? "plain" : "hi",
  }));
  return (
    <div className="erd" ref={root}>
      {columns.map((col, i) => (
        <div key={i} className="erd-column">
          {col.map((t) => (
            <TableCard key={t.key} t={t} how={access?.get(t.key)} faded={!!faded?.has(t.key)} selected={isSelected(t, sel)} onPick={onPick} />
          ))}
        </div>
      ))}
      <Connectors root={root} links={drawn} deps={[JSON.stringify(drawn), tables]} />
    </div>
  );
}

const isSelected = (t: Table, sel: string | null) => !!sel && (sel === t.el?.id || (!t.el && sel === t.db?.id));

/** Invisible points on both sides of a column's row, where the lines of its foreign keys start and end. */
function RowHandles({ name }: { name: string }) {
  return (
    <>
      <Handle type="source" position={Position.Right} id={`${name}:sR`} isConnectable={false} className="erd-handle" />
      <Handle type="source" position={Position.Left} id={`${name}:sL`} isConnectable={false} className="erd-handle" />
      <Handle type="target" position={Position.Right} id={`${name}:tR`} isConnectable={false} className="erd-handle" />
      <Handle type="target" position={Position.Left} id={`${name}:tL`} isConnectable={false} className="erd-handle" />
    </>
  );
}

/** A table to read: in a use case's Data tab, in View only, and for tables only listed in a database's notes. */
function TableCard({ t, how, faded, selected, onPick, handles = false }: { t: Table; how?: Access; faded: boolean; selected: boolean; onPick: (t: Table) => void; handles?: boolean }) {
  return (
    <article
      data-anchor={t.key}
      className={`erd-table${selected ? " on" : ""}${faded ? " faded" : ""}`}
      tabIndex={0}
      onClick={() => onPick(t)}
      onKeyDown={(e) => e.key === "Enter" && onPick(t)}
      title={t.el ? t.name : `${t.name} is listed in ${t.db?.name}'s notes. Make it a table to give its columns types.`}
    >
      <header>
        <Icon name="entity" size={13} />
        <span className="erd-name">{t.name}</span>
        {how && <span className={`erd-access a-${how.replace("/", "")}`}>{how}</span>}
        {!how && t.db && !handles && <span className="erd-db">{t.db.name}</span>}
      </header>
      {t.columns.length ? (
        <ul>
          {t.columns.map((c) => (
            <li key={c.name} data-anchor={`${t.key}.${c.name}`} title={c.rules || undefined}>
              <span className={`erd-key${c.pk ? " pk" : c.fk ? " fk" : ""}`}>{c.pk ? "PK" : c.fk ? "FK" : ""}</span>
              <span className="erd-col">{c.name}</span>
              <span className="erd-type">{c.type}</span>
              {handles && <RowHandles name={c.name} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="erd-none">No columns yet.</p>
      )}
    </article>
  );
}

/**
 * A name field that may be empty for a moment while it is retyped: an empty name is not saved (a table or a
 * column needs one), and leaving the field puts the saved name back.
 */
export function NameInput({ value, onSave, inputRef, ...rest }: { value: string; onSave: (v: string) => void; inputRef?: Ref<HTMLInputElement> } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...rest}
      ref={inputRef}
      value={draft ?? value}
      spellCheck={false}
      onChange={(e) => {
        setDraft(e.target.value);
        if (e.target.value.trim()) onSave(e.target.value);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** Names a new column does not share with the others. */
export const freshName = (rows: ColumnRow[]) => {
  const taken = new Set(rows.map((r) => r.name.toLowerCase()));
  let name = "new_column";
  for (let n = 2; taken.has(name); n++) name = `new_column_${n}`;
  return name;
};

/**
 * A table edited in place: its name, and each column's name, type and keys. Writes its "## Fields" table.
 * The fields and buttons are "nodrag", so typing and clicking never move the card; the rest of it drags it.
 */
function TableEditor({ t, el, tables, selected, onPick }: { t: Table; el: PlanElement; tables: Table[]; selected: boolean; onPick: (t: Table) => void }) {
  const { updateElement, setColumns, askDeleteElement, clearTableFocus } = useStore.getState();
  const tableFocus = useStore((s) => s.tableFocus);
  const nameRef = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [focus, setFocusAt] = useState<{ row: number; field: "name" | "type"; at: number } | null>(null);
  const setFocus = (f: { row: number; field: "name" | "type" } | null) => setFocusAt(f && { ...f, at: Date.now() });
  // As written, with the primary key spelt out for columns that only had it by being called "id".
  const rows: ColumnRow[] = columnRows(t);
  // The key a column's foreign key points at, as the menu names it ("tickets.id").
  const impliedTarget = (key?: string) => {
    const to = key ? tables.find((x) => x.key === key) : undefined;
    return to ? `${to.name}.${to.columns.find((c) => c.pk)?.name ?? "id"}` : undefined;
  };

  const save = (next: ColumnRow[]) => setColumns(el.id, next);
  const change = (i: number, patch: Partial<ColumnRow>) => save(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const add = (at = rows.length) => {
    save([...rows.slice(0, at), { name: freshName(rows), type: "text", rules: "" }, ...rows.slice(at)]);
    setFocus({ row: at, field: "name" });
  };
  /** A column just added and left as it was goes at once; one with a name, type or rules asks first. */
  const remove = (i: number) => {
    setMenu(null);
    const r = rows[i];
    const fresh = /^new_column(_\d+)?$/.test(r.name) && (!r.type.trim() || r.type.trim() === "text") && !r.rules.trim();
    useStore.getState().askFirst({
      title: `Remove the column ${r.name || "without a name"}?`,
      intro: "It goes from the table:",
      details: fresh ? [] : [short([r.name, r.type.trim(), r.rules.trim() && `(${r.rules.trim()})`].filter(Boolean).join(" "))],
      confirm: "Remove",
      run: () => save(rows.filter((_, k) => k !== i)),
    });
  };
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
    setFocus({ row: j, field: "name" });
  };

  // The field asked for after a change: a new column's name, or the next field after Enter. A new row reaches
  // the card a moment after the change, so this waits for it (briefly) instead of giving up.
  useEffect(() => {
    if (!focus) return;
    if (Date.now() - focus.at > 1500) return setFocus(null);
    const row = list.current?.querySelectorAll<HTMLElement>(".erd-row")[focus.row];
    const input = row?.querySelector<HTMLInputElement>(focus.field === "name" ? "input.erd-col" : "input.erd-type");
    if (!input) return;
    // Selected, so typing replaces what is there. The canvas does the scrolling, not the browser.
    input.focus({ preventScroll: true });
    input.select();
    setFocus(null);
  }, [focus, t.columns]);
  // A table just made: the view goes to it and its name takes the cursor. The canvas shows a card only once
  // it has measured it, and a hidden field cannot take the cursor, so this tries again for a few frames.
  const rf = useReactFlow();
  useEffect(() => {
    if (tableFocus !== el.id) return;
    void rf.fitView({ nodes: [{ id: el.id }], padding: 0.8, maxZoom: 1, duration: 200 });
    let tries = 0;
    let frame = 0;
    const attempt = () => {
      const input = nameRef.current;
      input?.focus({ preventScroll: true });
      if (input && document.activeElement === input) {
        input.select();
        clearTableFocus();
      } else if (tries++ < 40) frame = requestAnimationFrame(attempt);
      else clearTableFocus();
    };
    attempt();
    return () => cancelAnimationFrame(frame);
  }, [tableFocus, el.id, clearTableFocus, rf]);

  const keys = (i: number, field: "name" | "type") => (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      move(i, e.key === "ArrowUp" ? -1 : 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (field === "name") setFocus({ row: i, field: "type" });
      else if (i === rows.length - 1) add();
      else setFocus({ row: i + 1, field: "name" });
    }
  };

  return (
    <article
      data-anchor={t.key}
      className={`erd-table editable${selected ? " on" : ""}${menu !== null ? " menu-open" : ""}`}
      tabIndex={0}
      onClick={() => onPick(t)}
      aria-label={`Table ${t.name}`}
      title="Drag to move the table"
    >
      <header>
        <Icon name="entity" size={13} />
        <NameInput
          inputRef={nameRef}
          className="erd-name nodrag"
          value={el.name}
          onSave={(name) => updateElement(el.id, { name })}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            e.stopPropagation();
            rows.length ? setFocus({ row: 0, field: "name" }) : add();
          }}
          aria-label="Table name"
        />
        <button
          type="button"
          className="icon-btn erd-drop nodrag"
          title="Delete this table"
          aria-label={`Delete the table ${t.name}`}
          onClick={(e) => {
            e.stopPropagation();
            askDeleteElement(el.id);
          }}
        >
          <Icon name="trash" size={12} />
        </button>
      </header>
      <ul ref={list}>
        {t.columns.map((c, i) => {
          const r = ruleSet(rows[i].rules);
          return (
            <li key={i} className="erd-row" data-anchor={`${t.key}.${c.name}`}>
              <button
                type="button"
                className={`erd-key nodrag${c.pk ? " pk" : c.fk ? " fk" : ""}`}
                title={[c.pk ? "Primary key" : "", r.fk ? `Foreign key to ${r.fk}` : c.fk ? "Linked by its name" : "", r.other].filter(Boolean).join(" · ") || "Set a key or rules"}
                aria-label={`Keys and rules of ${c.name}`}
                aria-expanded={menu === i}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu(menu === i ? null : i);
                }}
              >
                {c.pk ? "PK" : c.fk ? "FK" : <Icon name="caret" size={10} />}
              </button>
              <NameInput className="erd-col nodrag" value={rows[i].name} onSave={(name) => change(i, { name })} onKeyDown={keys(i, "name")} aria-label={`Column ${i + 1} name`} />
              <input className="erd-type nodrag" value={rows[i].type} list="erd-types" spellCheck={false} placeholder="type" onChange={(e) => change(i, { type: e.target.value })} onKeyDown={keys(i, "type")} aria-label={`Column ${i + 1} type`} />
              <button
                type="button"
                className="icon-btn erd-del nodrag"
                title="Remove this column"
                aria-label={`Remove the column ${c.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  remove(i);
                }}
              >
                <Icon name="x" size={11} />
              </button>
              <RowHandles name={c.name} />
              {menu === i && (
                <KeyMenu
                  column={rows[i].name}
                  rules={rows[i].rules}
                  self={t}
                  tables={tables}
                  implied={impliedTarget(c.fk)}
                  onChange={(rules) => change(i, { rules })}
                  onClose={() => setMenu(null)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <footer>
        <button
          type="button"
          className="erd-addcol nodrag"
          onClick={(e) => {
            e.stopPropagation();
            add();
          }}
        >
          <Icon name="plus" size={11} /> Column
        </button>
      </footer>
    </article>
  );
}

/** A column's keys and rules: primary key, the table its foreign key points at, and anything else. */
export function KeyMenu({ column, rules, self, tables, implied, onChange, onClose }: { column: string; rules: string; self: Table; tables: Table[]; implied?: string; onChange: (rules: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const r = ruleSet(rules);
  // A column called like ticket_id links by its name: None writes "no fk" too, so the name no longer links it.
  const target = r.fk ?? implied;
  const none = () => toggleRule(makeRules({ ...r, fk: undefined }), "no fk", /_id$/i.test(column));
  const targets = tables
    .filter((x) => x.key !== self.key && (!self.db || !x.db || x.db.id === self.db.id))
    .map((x) => `${x.name}.${x.columns.find((c) => c.pk)?.name ?? "id"}`);
  useEffect(() => {
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".erd-key") && onClose();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [onClose]);
  return (
    <div ref={box} className="erd-menu nodrag nowheel" role="menu" onClick={(e) => e.stopPropagation()}>
      <button type="button" role="menuitemcheckbox" aria-checked={r.pk} className={r.pk ? "on" : ""} onClick={() => onChange(makeRules({ ...r, pk: !r.pk }))}>
        <span className="erd-tick">{r.pk && <Icon name="check" size={12} />}</span> Primary key
      </button>
      <div className="erd-menu-label">Foreign key to</div>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={!target}
        className={!target ? "on" : ""}
        onClick={() => onChange(none())}
      >
        <span className="erd-tick">{!target && <Icon name="check" size={12} />}</span> None
      </button>
      {targets.map((x) => (
        <button key={x} type="button" role="menuitemradio" aria-checked={target === x} className={target === x ? "on" : ""} onClick={() => onChange(toggleRule(makeRules({ ...r, fk: x }), "no fk", false))}>
          <span className="erd-tick">{target === x && <Icon name="check" size={12} />}</span> <span className="mono">{x}</span>
          {!r.fk && implied === x && <small className="erd-byname">by its name</small>}
        </button>
      ))}
      <div className="erd-menu-label">Other rules</div>
      <input className="erd-rules" value={r.other} spellCheck={false} placeholder="unique; not null; default now()" onChange={(e) => onChange(makeRules({ ...r, other: e.target.value }))} aria-label="Other rules" />
    </div>
  );
}

// ---------------------------------------------------------------- the database's ER diagram, on a canvas

type TableNodeData = { t: Table; tables: Table[]; selected: boolean; editable: boolean; onPick: (t: Table) => void };
type TableNodeT = FlowNode<TableNodeData, "table">;
type FkEdgeT = Edge<{ link: TableLink; open: boolean }, "fk">;

/** What each end of a foreign key's line says: N or 1 at the column's table, 1 or 0..1 at the table it points at. */
export const linkEnds = (l: TableLink): [string, string] => [l.one ? "1" : "N", l.optional ? "0..1" : "1"];

function TableNode({ data }: NodeProps<TableNodeT>) {
  const { t, tables, selected, editable, onPick } = data;
  return editable && t.el ? <TableEditor t={t} el={t.el} tables={tables} selected={selected} onPick={onPick} /> : <TableCard t={t} faded={false} selected={selected} onPick={onPick} handles />;
}

/**
 * A foreign key: from its column to the key it points at, marked at each end with how many (N or 1 at the
 * column's table, 1 or 0..1 at the other). A click on it changes that.
 */
function FkEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, data }: EdgeProps<FkEdgeT>) {
  const [path] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, curvature: 0.35 });
  const off = (pos: Position) => (pos === Position.Right ? 9 : -9);
  const [atColumn, atKey] = data ? linkEnds(data.link) : ["N", "1"];
  return (
    <>
      <BaseEdge id={id} path={path} className={`erd-edge${data?.open ? " open" : ""}`} markerEnd={markerEnd} interactionWidth={18} />
      <EdgeLabelRenderer>
        <span className="erd-end" style={{ transform: `translate(-50%, -100%) translate(${sourceX + off(sourcePosition) * (atColumn.length > 1 ? 2 : 1)}px, ${sourceY - 3}px)` }}>{atColumn}</span>
        <span className="erd-end" style={{ transform: `translate(-50%, -100%) translate(${targetX + off(targetPosition) * (atKey.length > 1 ? 2.4 : 1.4)}px, ${targetY - 3}px)` }}>{atKey}</span>
      </EdgeLabelRenderer>
    </>
  );
}

/** A click on a foreign key's line: one to many, one to one or many to many; optional or not; or no link. */
function LinkMenu({ link, tables, at, onClose }: { link: TableLink; tables: Table[]; at: { x: number; y: number }; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { setLink, askConvertLink } = useStore.getState();
  const child = tables.find((t) => t.key === link.from);
  const parent = tables.find((t) => t.key === link.to);
  useEffect(() => {
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    // After the click that opened it, so that click does not close it straight away.
    const timer = setTimeout(() => document.addEventListener("mousedown", away), 0);
    document.addEventListener("keydown", esc, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [onClose]);
  if (!child || !parent) return null;
  const one = singular(child.name);
  const other = singular(parent.name);
  // Read in the header's direction, the key's table first: comments → tickets is many to one (N — 1).
  type Kind = "n1" | "11" | "1n" | "nn";
  const kinds: { id: Kind; label: string; ends: string; says: string }[] = [
    { id: "n1", label: "Many to one", ends: "N — 1", says: `Many ${child.name} belong to one ${other}` },
    { id: "11", label: "One to one", ends: "1 — 1", says: `A ${other} has at most one ${one}` },
    { id: "1n", label: "One to many", ends: "1 — N", says: `One ${one} has many ${parent.name}: the key moves to ${parent.name}` },
    { id: "nn", label: "Many to many", ends: "N — N", says: `Adds a join table, ${child.name}_${parent.name}` },
  ];
  const current: Kind = link.one ? "11" : "n1";
  const pick = (id: Kind) => {
    if (id === "nn" || id === "1n") askConvertLink(link.from, link.column, id);
    else return setLink(link.from, link.column, { one: id === "11" });
    // The link it was is gone (a join table, or a key on the other table), so the menu closes.
    onClose();
  };
  return (
    <div ref={box} className="erd-link-menu" role="dialog" aria-label={`Link from ${child.name} to ${parent.name}`} style={{ left: at.x, top: at.y }}>
      <header>
        <span className="mono">{child.name}</span> <Icon name="relation" size={12} /> <span className="mono">{parent.name}</span>
        <small>by {child.name}.{link.column}</small>
      </header>
      <div className="erd-menu-label">How many</div>
      {kinds.map((k) => (
        <button key={k.id} type="button" role="menuitemradio" aria-checked={current === k.id} className={current === k.id ? "on" : ""} onClick={() => pick(k.id)}>
          <span className="erd-tick">{current === k.id && <Icon name="check" size={12} />}</span>
          <span className="erd-kind">
            <b>{k.label}</b>
            <small>{k.says}</small>
          </span>
          <span className="mono erd-ends">{k.ends}</span>
        </button>
      ))}
      <label className="erd-opt">
        <input type="checkbox" checked={link.optional} onChange={(e) => setLink(link.from, link.column, { optional: e.target.checked })} />
        Optional: a {one} may have no {other} <span className="mono">0..1</span>
      </label>
      <button
        type="button"
        className="erd-unlink"
        onClick={() => {
          setLink(link.from, link.column, { unlink: true });
          onClose();
        }}
      >
        <Icon name="x" size={12} /> Remove the link
      </button>
      {link.byName && <p className="erd-note">Linked by its name ({link.column}). Choosing here writes it into the column's rules.</p>}
    </div>
  );
}

const nodeTypes = { table: TableNode };
const edgeTypes = { fk: FkEdge };

/** The bar over a database's ER diagram. */
export function DbBar() {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const { addTable, arrangeTables } = useStore.getState();
  const editing = useEditing();
  const owner = view.owner ? elementById(project, view.owner) : undefined;
  if (!owner) return null;
  const count = tablesOf(project, owner.id).length;
  return (
    <div className="toolbar-wrap">
      <div className="toolbar lens-bar" role="toolbar" aria-label={`Tables in ${owner.name}`}>
        <ToolSwitch />
        <button type="button" className="btn small primary edit-only" onClick={() => addTable(owner.id)}>
          <Icon name="plus" size={12} /> Table
        </button>
        <button type="button" className="btn small ghost edit-only" title="Lay the tables out again: the ones others point at on the left"
          onClick={() =>
            useStore.getState().askFirst({
              title: `Arrange the tables of ${owner.name}?`,
              intro: "Every table moves to its usual place, and where you put them by hand is not kept:",
              details: count > 1 ? [`${count} tables move`] : [],
              note: "One Undo puts every table back where it was.",
              confirm: "Arrange",
              icon: "board",
              safe: true,
              run: () => arrangeTables(view.id),
            })
          }
        >
          <Icon name="grid" size={12} /> Arrange
        </button>
        <span className="lens-count">{count} table{count === 1 ? "" : "s"}</span>
        <span className="tb-hint">
          {editing
            ? "Drag a table to move it · wheel to zoom · click a name or type to change it · PK / FK sets keys"
            : "Wheel to zoom · each foreign key draws a line to the table it points at"}
        </span>
      </div>
    </div>
  );
}

/**
 * Inside a database: its ER diagram on a canvas, as the drawn diagram is. The wheel zooms, the Hand tool moves
 * around, and tables are dragged where they belong; the first time, they stand in columns by how they link.
 */
export function DbView() {
  const theme = useTheme();
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const sel = useStore((s) => s.sel);
  const tool = useStore((s) => s.tool);
  const editing = useEditing();
  const { select, addTable, moveTables } = useStore.getState();
  const owner = view.owner ? elementById(project, view.owner) : undefined;
  const tables = useMemo(() => (owner ? tablesOf(project, owner.id) : []), [project, owner]);

  // Until tables are moved on the ER diagram, they stand in columns by how they link. That layout is worked out
  // when tables come or go, not as columns change, so a card does not jump while it is typed into.
  const keySig = tables.map((t) => t.key).join("|");
  const auto = useMemo(() => erdLayout(tables, true), [keySig]); // eslint-disable-line react-hooks/exhaustive-deps
  const positions = useMemo(() => {
    const out = new Map<string, { x: number; y: number }>();
    if (!view.erd) return auto;
    const placed: { x: number; y: number; w: number }[] = [];
    const unplaced: Table[] = [];
    for (const t of tables) {
      const it = t.el ? view.items.find((i) => i.id === t.el?.id && !i.ref) : undefined;
      if (it) {
        out.set(t.key, { x: it.x, y: it.y });
        placed.push({ x: it.x, y: it.y, w: cardSize(t, true).w });
      } else unplaced.push(t);
    }
    // Tables that came in some other way (a zip from Claude) go right of the others.
    for (const t of unplaced) {
      const spot = nextCardSpot(placed);
      out.set(t.key, spot);
      placed.push({ ...spot, w: cardSize(t, true).w });
    }
    return out;
  }, [view, tables, auto]);

  const onPick = (t: Table) => select(t.el?.id ?? owner?.id ?? null, true);
  const derived = useMemo<TableNodeT[]>(
    () =>
      tables.map((t) => ({
        id: t.key,
        type: "table",
        position: positions.get(t.key) ?? { x: 0, y: 0 },
        draggable: editing && !!t.el,
        selectable: false,
        data: { t, tables, selected: isSelected(t, sel), editable: editing, onPick },
      })),
    // onPick only reads the store.
    [tables, positions, sel, editing], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [nodes, setNodes] = useState<TableNodeT[]>(derived);
  useEffect(() => {
    setNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      return derived.map((n) => ({ ...byId.get(n.id), ...n }));
    });
  }, [derived]);
  // The foreign key whose line was clicked, and where its menu opens in the view.
  const [linkMenu, setLinkMenu] = useState<{ from: string; column: string; x: number; y: number } | null>(null);

  const edges = useMemo<FkEdgeT[]>(() => {
    const pkOf = (key: string) => tables.find((t) => t.key === key)?.columns.find((c) => c.pk)?.name ?? tables.find((t) => t.key === key)?.columns[0]?.name;
    return tableLinks(tables).flatMap((l, i) => {
      const a = positions.get(l.from);
      const b = positions.get(l.to);
      const pk = pkOf(l.to);
      if (!a || !b || !pk) return [];
      const from = tables.find((t) => t.key === l.from) as Table;
      const to = tables.find((t) => t.key === l.to) as Table;
      const ca = a.x + cardSize(from, true).w / 2;
      const cb = b.x + cardSize(to, true).w / 2;
      // Lines leave and enter on the facing sides; tables one above the other are joined on their right.
      const stacked = Math.abs(ca - cb) < cardSize(from, true).w / 2;
      const right = cb >= ca;
      return [{
        id: `fk-${i}-${l.from}-${l.column}`,
        type: "fk" as const,
        source: l.from,
        target: l.to,
        sourceHandle: `${l.column}:s${stacked || right ? "R" : "L"}`,
        targetHandle: `${pk}:t${stacked ? "R" : right ? "L" : "R"}`,
        markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: "var(--accent)" },
        data: { link: l, open: !!linkMenu && linkMenu.from === l.from && linkMenu.column === l.column },
      }];
    });
  }, [tables, positions, linkMenu]);
  const openLink = linkMenu ? tableLinks(tables).find((l) => l.from === linkMenu.from && l.column === linkMenu.column) : undefined;

  if (!owner) return null;
  if (!tables.length) {
    return (
      <LensEmpty icon="entity" title={`No tables in ${owner.name} yet`} action={editing ? ["Add a table", () => addTable(owner.id)] : undefined}>
        Each table has its columns, their types and keys. A foreign key links two tables and draws a line between them.
      </LensEmpty>
    );
  }
  return (
    <>
      {editing && (
        <datalist id="erd-types">
          {COLUMN_TYPES.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      )}
      {/* A store of its own, apart from the drawn diagram's, so switching between them never mixes their nodes. */}
      <ReactFlowProvider>
      <ReactFlow
        key={view.id}
        className={`erd-flow tool-${tool}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={(changes: NodeChange<TableNodeT>[]) => setNodes((nds) => applyNodeChanges(changes.filter((c) => c.type === "position" || c.type === "dimensions"), nds))}
        // Keep where every table stands, so the layout seen is the one kept.
        onNodeDragStop={(_e, _node, dragged) => {
          const moved = new Map(dragged.map((n) => [n.id, n.position]));
          moveTables(
            view.id,
            nodes.flatMap((n) => (n.data.t.el ? [{ id: n.data.t.el.id, ...(moved.get(n.id) ?? n.position) }] : [])),
          );
        }}
        onPaneClick={() => {
          const s = useStore.getState();
          if (s.sel !== restingSel(s)) select(restingSel(s), true);
        }}
        onEdgeClick={(e, edge) => {
          const link = (edge as FkEdgeT).data?.link;
          const area = (e.currentTarget as Element).closest(".flow-area")?.getBoundingClientRect();
          if (!editing || !link || !area) return;
          setLinkMenu({ from: link.from, column: link.column, x: Math.min(e.clientX - area.left + 8, area.width - 330), y: Math.min(e.clientY - area.top + 8, area.height - 300) });
        }}
        onMoveStart={() => setLinkMenu(null)}
        fitView
        fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={2}
        elementsSelectable={false}
        nodesConnectable={false}
        nodesDraggable={editing}
        selectionOnDrag={false}
        panOnDrag={tool === "hand" ? true : [1]}
        panActivationKeyCode="Space"
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        disableKeyboardA11y
        colorMode={theme}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeClassName={() => "mm-data"} />
      </ReactFlow>
      {openLink && linkMenu && <LinkMenu link={openLink} tables={tables} at={linkMenu} onClose={() => setLinkMenu(null)} />}
      </ReactFlowProvider>
    </>
  );
}
