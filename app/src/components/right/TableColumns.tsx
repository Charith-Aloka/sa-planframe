import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { columnRows, ruleSet, singular, tableLinks, tablesOf, type ColumnRow, type Table, type TableLink } from "../../model/data";
import { marksOf } from "../../model/security";
import type { PlanElement } from "../../model/types";
import { currentView, useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { COLUMN_TYPES, freshName, KeyMenu, NameInput } from "../inside/ErdView";
import { short } from "../ConfirmDelete";

// A table's columns and links in the file view, edited the same way as on its ER diagram: both write the "## Fields"
// table in the table's notes, so a change in one shows in the other at once.

/** The table an entity is, with the tables it may link to: those of its database, or every table when it is in none. */
function useTable(el: PlanElement): { t: Table | undefined; tables: Table[] } {
  const project = useStore((s) => s.project);
  const all = tablesOf(project);
  const t = all.find((x) => x.key === el.id);
  const tables = t?.db ? all.filter((x) => x.db?.id === t.db?.id) : all;
  return { t, tables };
}

/** Columns: key, name, type, and the key menu (primary key, foreign key, other rules); add, remove and reorder. */
export function TableColumns({ el }: { el: PlanElement }) {
  const editing = useEditing();
  const { t, tables } = useTable(el);
  const list = useRef<HTMLUListElement>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [focus, setFocusAt] = useState<{ row: number; field: "name" | "type"; at: number } | null>(null);
  const setFocus = (f: { row: number; field: "name" | "type" } | null) => setFocusAt(f && { ...f, at: Date.now() });
  const rows: ColumnRow[] = t ? columnRows(t) : [];
  const { setColumns } = useStore.getState();
  const save = (next: ColumnRow[]) => setColumns(el.id, next);
  const change = (i: number, patch: Partial<ColumnRow>) => save(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const add = (at = rows.length) => {
    save([...rows.slice(0, at), { name: freshName(rows), type: "text", rules: "" }, ...rows.slice(at)]);
    setFocus({ row: at, field: "name" });
  };
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
    setFocus({ row: j, field: "name" });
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
  useEffect(() => {
    if (!focus) return;
    if (Date.now() - focus.at > 1500) return setFocus(null);
    const input = list.current?.querySelectorAll<HTMLElement>(".tc-row")[focus.row]?.querySelector<HTMLInputElement>(focus.field === "name" ? "input.tc-name" : "input.tc-type");
    if (!input) return;
    input.focus();
    input.select();
    setFocus(null);
  }, [focus, t?.columns]);
  if (!t) return null;
  const implied = (key?: string) => {
    const to = key ? tables.find((x) => x.key === key) : undefined;
    return to ? `${to.name}.${to.columns.find((c) => c.pk)?.name ?? "id"}` : undefined;
  };
  const keys = (i: number, field: "name" | "type") => (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      move(i, e.key === "ArrowUp" ? -1 : 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (field === "name") setFocus({ row: i, field: "type" });
      else if (i === rows.length - 1) add();
      else setFocus({ row: i + 1, field: "name" });
    }
  };
  const onErd = (s: ReturnType<typeof useStore.getState>) => !!t.db && currentView(s).owner === t.db.id;
  return (
    <section className="block tc" aria-label="Columns">
      <div className="block-head">
        <h5>
          Columns <span className="tc-n">{rows.length}</span>
        </h5>
        {t.db && !onErd(useStore.getState()) && (
          <button type="button" className="link-btn" onClick={() => useStore.getState().select(el.id)} title={`Open the ER diagram of ${t.db.name}`}>
            <Icon name="entity" size={12} /> ER diagram
          </button>
        )}
      </div>
      {rows.length ? (
        <ul className="tc-table" ref={list}>
          {t.columns.map((c, i) => {
            const r = ruleSet(rows[i].rules);
            const marks = marksOf(c);
            const rest = r.other.split(";").map((x) => x.trim()).filter((x) => x && !marks.some((m) => x.toLowerCase().startsWith(m)));
            const to = c.fk ? tables.find((x) => x.key === c.fk) : undefined;
            return (
              <li key={i} className={`tc-row${menu === i ? " menu-open" : ""}`}>
                <button
                  type="button"
                  className={`erd-key tc-key${c.pk ? " pk" : c.fk ? " fk" : ""}`}
                  title={[c.pk ? "Primary key" : "", r.fk ? `Foreign key to ${r.fk}` : c.fk ? "Linked by its name" : "", r.other].filter(Boolean).join(" · ") || "Set a key or rules"}
                  aria-label={`Keys and rules of ${c.name}`}
                  aria-expanded={menu === i}
                  disabled={!editing}
                  onClick={() => setMenu(menu === i ? null : i)}
                >
                  {c.pk ? "PK" : c.fk ? "FK" : <Icon name="caret" size={10} />}
                </button>
                <NameInput className="tc-name" value={rows[i].name} readOnly={!editing} onSave={(name) => change(i, { name })} onKeyDown={keys(i, "name")} aria-label={`Column ${i + 1} name`} />
                <input className="tc-type" value={rows[i].type} list="tc-types" readOnly={!editing} spellCheck={false} placeholder="type" onChange={(e) => change(i, { type: e.target.value })} onKeyDown={keys(i, "type")} aria-label={`Column ${i + 1} type`} />
                <span className="tc-acts edit-only">
                  <button type="button" className="icon-btn" title="Move up (Alt+↑)" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <Icon name="up" size={11} />
                  </button>
                  <button type="button" className="icon-btn" title="Move down (Alt+↓)" aria-label={`Move ${c.name} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                    <Icon name="down" size={11} />
                  </button>
                  <button type="button" className="icon-btn" title="Remove this column" aria-label={`Remove the column ${c.name}`} onClick={() => remove(i)}>
                    <Icon name="x" size={11} />
                  </button>
                </span>
                {(!!to || rest.length > 0 || marks.length > 0) && (
                  <span className="tc-more">
                    {to && (
                      <span className="tc-fk">
                        → {to.name}.{to.columns.find((x) => x.pk)?.name ?? "id"}
                        {!r.fk && <em> by its name</em>}
                      </span>
                    )}
                    {rest.map((x) => (
                      <span key={x} className="tc-rule">{x}</span>
                    ))}
                    {marks.map((m) => (
                      <span key={m} className="tc-mark" title="Marked in the Security section">{m}</span>
                    ))}
                  </span>
                )}
                {menu === i && (
                  <KeyMenu column={rows[i].name} rules={rows[i].rules} self={t} tables={tables} implied={implied(c.fk)} onChange={(rules) => change(i, { rules })} onClose={() => setMenu(null)} />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted-text">No columns yet.</p>
      )}
      <button type="button" className="erd-addcol edit-only" onClick={() => add()}>
        <Icon name="plus" size={11} /> Column
      </button>
      <datalist id="tc-types">
        {COLUMN_TYPES.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </section>
  );
}

type Kind = "n1" | "11" | "1n" | "nn";

/** The table's links: its foreign keys out, and other tables' keys pointing at it, each with how many on each side. */
export function TableLinks({ el }: { el: PlanElement }) {
  const editing = useEditing();
  const { t, tables } = useTable(el);
  if (!t) return null;
  const links = tableLinks(tables).filter((l) => l.from === t.key || l.to === t.key);
  if (!links.length) return null;
  return (
    <section className="block tc-links" aria-label="Links">
      <h5>Links</h5>
      {links.map((l) => (
        <LinkRow key={`${l.from}.${l.column}`} link={l} tables={tables} self={t.key} editing={editing} />
      ))}
    </section>
  );
}

function LinkRow({ link, tables, self, editing }: { link: TableLink; tables: Table[]; self: string; editing: boolean }) {
  const { setLink, askConvertLink, select } = useStore.getState();
  const child = tables.find((x) => x.key === link.from);
  const parent = tables.find((x) => x.key === link.to);
  if (!child || !parent) return null;
  const other = link.from === self ? parent : child;
  const kinds: { id: Kind; label: string }[] = [
    { id: "n1", label: `Many ${child.name} to one ${singular(parent.name)}` },
    { id: "11", label: `One ${singular(child.name)} to one ${singular(parent.name)}` },
    { id: "1n", label: `One ${singular(child.name)} to many ${parent.name} (the key moves)` },
    { id: "nn", label: `Many to many (adds ${child.name}_${parent.name})` },
  ];
  const pick = (id: Kind) => {
    if (id === "nn" || id === "1n") askConvertLink(link.from, link.column, id);
    else setLink(link.from, link.column, { one: id === "11" });
  };
  return (
    <div className="tc-link">
      <div className="tc-link-head">
        <span className="mono">{child.name}.{link.column}</span>
        <Icon name="relation" size={12} />
        <button type="button" className="wl mono" onClick={() => other.el && select(other.el.id)} disabled={!other.el} title={`Open ${other.name}`}>
          {other.name}
        </button>
        <span className="tc-ends mono">{link.one ? "1" : "N"} — {link.optional ? "0..1" : "1"}</span>
      </div>
      <div className="tc-link-edit">
        <select value={link.one ? "11" : "n1"} disabled={!editing} aria-label={`How many: ${child.name} to ${parent.name}`} onChange={(e) => pick(e.target.value as Kind)}>
          {kinds.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
        <label className="tc-opt">
          <input type="checkbox" checked={link.optional} disabled={!editing} onChange={(e) => setLink(link.from, link.column, { optional: e.target.checked })} /> optional
        </label>
        <button type="button" className="icon-btn edit-only" title="Remove the link" aria-label={`Remove the link from ${child.name}.${link.column}`} onClick={() => setLink(link.from, link.column, { unlink: true })}>
          <Icon name="x" size={12} />
        </button>
      </div>
    </div>
  );
}

/** A database's tables: each with its columns and links, opened by a click, and a new one added from here. */
export function DatabaseTables({ el }: { el: PlanElement }) {
  const project = useStore((s) => s.project);
  const tables = tablesOf(project, el.id);
  const links = tableLinks(tables);
  const add = () => {
    const s = useStore.getState();
    const erd = currentView(s).owner === el.id && s.innerLayout === "auto" && s.lens === "architecture";
    s.addTable(el.id);
    // On its ER diagram the new card takes the name; anywhere else this file view does.
    if (!erd) useStore.setState((st) => ({ tableFocus: null, nameFocus: st.nameFocus + 1 }));
  };
  return (
    <section className="block db-tables" aria-label="Tables">
      <div className="block-head">
        <h5>
          Tables <span className="tc-n">{tables.length}</span>
        </h5>
        <button type="button" className="link-btn edit-only" onClick={add}>
          <Icon name="plus" size={12} /> Add a table
        </button>
      </div>
      {tables.length ? (
        <ul className="db-list">
          {tables.map((t) => {
            const pk = t.columns.find((c) => c.pk)?.name;
            const n = links.filter((l) => l.from === t.key || l.to === t.key).length;
            return (
              <li key={t.key}>
                <button type="button" className="db-row" disabled={!t.el} onClick={() => t.el && useStore.getState().select(t.el.id)} title={t.el ? `Open ${t.name}` : "Listed in the database's notes only"}>
                  <Icon name="entity" size={13} />
                  <span className="mono db-name">{t.name}</span>
                  <span className="db-meta">
                    {t.columns.length} col{t.columns.length === 1 ? "" : "s"}
                    {pk ? ` · ${pk}` : ""}
                    {n ? ` · ${n} link${n === 1 ? "" : "s"}` : ""}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted-text">No tables yet.</p>
      )}
    </section>
  );
}
