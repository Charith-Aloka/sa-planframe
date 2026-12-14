// Tables and how they link, for ER diagrams: the whole of one database, or just what one use case touches.
// A table is a "Table / entity" symbol inside a database, with its columns in a "## Fields" table in its notes:
//   | field | type | rules |
//   | id | uuid | primary key |
//   | ticket_id | uuid | fk → tickets.id |
// A database whose notes list "## Entities" as "- `tickets`: id, title, status" counts too, with untyped columns.

import { elementById } from "./paths";
import type { ElementType, PlanElement, Project } from "./types";

export type Column = { name: string; type: string; rules: string; pk: boolean; fk?: string };
export type Table = {
  /** The entity's ID, or "<database id>:<name>" for a table listed only in a database's notes. */
  key: string;
  name: string;
  el?: PlanElement;
  db?: PlanElement;
  columns: Column[];
};
/**
 * A foreign key: `column` of table `from` points at table `to`. `one` is a one-to-one link (the column is unique),
 * `optional` means a row may point at nothing (the column is nullable), `byName` that no rule says so and the
 * column's name (ticket_id) links it.
 */
export type TableLink = { from: string; column: string; to: string; one: boolean; optional: boolean; byName: boolean };
export type Access = "reads" | "writes" | "reads/writes";

const STORES = new Set<ElementType>(["database", "nosql", "warehouse", "timeseries", "vector", "searchindex", "storage", "graphdb", "spreadsheet"]);
export const isDataStore = (type: ElementType) => STORES.has(type);

const clean = (s: string) => s.replace(/`|\*\*|\[\[|\]\]/g, "").trim();

/** Lines of the "## <heading>" section of some notes, for the first heading that matches. */
function section(body: string, headings: string[]): string[] {
  const out: string[] = [];
  let inside = false;
  for (const line of body.split("\n")) {
    const h = /^#{2,}\s+(.+?)\s*$/.exec(line);
    if (h) {
      if (inside) break;
      inside = headings.includes(h[1].toLowerCase());
    } else if (inside) out.push(line);
  }
  return out;
}

const FK = /(?:\bfk\b|references|→|->)\s*:?\s*`?([A-Za-z_][\w-]*)(?:\.(\w+))?`?/i;

const cellsOf = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|");
const isSeparator = (row: string) => cellsOf(row).every((c) => /^\s*:?-{2,}:?\s*$/.test(c));

/**
 * Columns from a Markdown table: the first cell is the name, then type and rules. The header is the row above
 * the |---| line, so a column may well be called "name".
 */
function parseColumns(body: string): Column[] {
  const rows = section(body, ["fields", "columns"]).filter((l) => l.trim().startsWith("|"));
  const cols: Column[] = [];
  for (const [i, row] of rows.entries()) {
    if (isSeparator(row) || (i + 1 < rows.length && isSeparator(rows[i + 1]))) continue;
    const cells = cellsOf(row).map((c) => clean(c));
    if (!cells[0] || (i === 0 && ["field", "column"].includes(cells[0].toLowerCase()))) continue;
    const [name, type = "", rules = ""] = cells;
    const both = `${type} ${rules}`;
    const fk = FK.exec(rules)?.[1] ?? FK.exec(type)?.[1];
    cols.push({ name, type, rules, pk: /primary key|\bpk\b/i.test(both), ...(fk ? { fk } : {}) });
  }
  return cols;
}

/** Tables listed in a database's notes: "- `tickets`: id, title, status". */
function parseListed(body: string): { name: string; cols: string[] }[] {
  return section(body, ["entities", "tables", "collections"]).flatMap((line) => {
    const m = /^\s*[-*]\s+`?([A-Za-z_][\w-]*)`?\s*[:(]\s*(.+?)\)?\s*$/.exec(line);
    // The old database template's example line ("- `table`: fields") is not a table.
    if (m && m[1] === "table" && m[2].trim() === "fields") return [];
    return m ? [{ name: m[1], cols: m[2].split(",").map((c) => clean(c)).filter(Boolean) }] : [];
  });
}

/** Every table in the project, or in one database. */
export function tablesOf(p: Project, dbId?: string): Table[] {
  const tables: Table[] = [];
  for (const el of p.elements) {
    if (el.type !== "entity") continue;
    const db = el.parent ? elementById(p, el.parent) : undefined;
    const store = db && isDataStore(db.type) ? db : undefined;
    if (dbId && store?.id !== dbId) continue;
    let columns = parseColumns(el.body);
    if (!columns.length && !splitFields(el.body).fields) {
      // No table in the notes: the "fields" field, as a list of names.
      const listed = el.props.find(([k]) => k.toLowerCase() === "fields")?.[1] ?? "";
      columns = listed.split(",").map((c) => clean(c)).filter(Boolean).map((name) => ({ name, type: "", rules: "", pk: name === "id" }));
    }
    tables.push({ key: el.id, name: el.name, el, ...(store ? { db: store } : {}), columns });
  }
  for (const db of p.elements) {
    if (!isDataStore(db.type) || (dbId && db.id !== dbId)) continue;
    for (const t of parseListed(db.body)) {
      if (tables.some((x) => x.name.toLowerCase() === t.name.toLowerCase() && (!x.db || x.db.id === db.id))) continue;
      tables.push({ key: `${db.id}:${t.name}`, name: t.name, db, columns: t.cols.map((name) => ({ name, type: "", rules: "", pk: name === "id" })) });
    }
  }
  // Foreign keys by name when the rules do not say: ticket_id points at "tickets" (or "ticket").
  const byName = (name: string, db?: PlanElement) => {
    const n = name.toLowerCase();
    const plural = n.endsWith("y") ? `${n.slice(0, -1)}ies` : n.endsWith("s") ? `${n}es` : `${n}s`;
    const same = (t: Table) => !db || !t.db || t.db.id === db.id;
    return tables.find((t) => same(t) && t.name.toLowerCase() === n) ?? tables.find((t) => same(t) && [plural, `${n}s`].includes(t.name.toLowerCase()));
  };
  for (const t of tables) {
    for (const c of t.columns) {
      if (c.fk) {
        const target = byName(c.fk, t.db);
        c.fk = target?.key;
        if (!c.fk) delete c.fk;
      } else if (/_id$/i.test(c.name) && !c.pk && !/\bno fk\b/i.test(c.rules)) {
        const target = byName(c.name.replace(/_id$/i, ""), t.db);
        if (target && target.key !== t.key) c.fk = target.key;
      }
    }
  }
  return tables;
}

// ---------------------------------------------------------------- editing a table's columns

/** A column as written in the "## Fields" table: name, type, and rules such as "primary key; fk → tickets.id". */
export type ColumnRow = { name: string; type: string; rules: string };

/** Keep foreign-key destinations stable when a table/column is renamed, and unlink removed target columns. */
export function maintainTableLinks(p: Project, before: Table[], changedId: string, columns?: ColumnRow[]) {
  const old = before.find((t) => t.key === changedId);
  const changed = elementById(p, changedId);
  if (!old || !changed) return;
  const renamed = new Map<string, string>();
  if (columns && columns.length === old.columns.length) {
    const differences = old.columns.flatMap((c, i) => c.name !== columns[i].name ? [{ from: c.name, to: columns[i].name }] : []);
    if (differences.length === 1) renamed.set(differences[0].from, differences[0].to);
  }
  const afterNames = new Set((columns ?? old.columns).map((c) => c.name));
  for (const table of before) {
    const el = elementById(p, table.key);
    if (!el) continue;
    const links = tableLinks(before).filter((l) => l.from === table.key && l.to === changedId);
    if (!links.length) continue;
    const rows = table.key === changedId && columns ? columns.map((c) => ({ ...c })) : columnRows(table);
    let edited = false;
    for (const link of links) {
      const row = rows.find((r) => r.name === (table.key === changedId ? renamed.get(link.column) ?? link.column : link.column));
      if (!row) continue;
      const rules = ruleSet(row.rules);
      const column = rules.fk?.split(".")[1] ?? old.columns.find((c) => c.pk)?.name ?? "id";
      const target = renamed.get(column) ?? column;
      if (columns && !afterNames.has(target)) {
        row.rules = toggleRule(makeRules({ ...rules, fk: undefined }), "no fk", true);
        edited = true;
      } else if (old.name !== changed.name || renamed.has(column)) {
        row.rules = toggleRule(makeRules({ ...rules, fk: `${changed.name}.${target}` }), "no fk", false);
        edited = true;
      }
    }
    if (edited) el.body = withColumns(el.body, rows);
  }
}

const ruleParts = (rules: string) => rules.split(";").map((r) => r.trim()).filter(Boolean);
const isPkRule = (r: string) => /primary key|\bpk\b/i.test(r);
const isFkRule = (r: string) => FK.test(r);

/** The rules of a column split into its keys and the rest ("unique", "not null", "default now()"). */
export function ruleSet(rules: string): { pk: boolean; fk?: string; other: string } {
  const parts = ruleParts(rules);
  const fkPart = parts.find(isFkRule);
  const m = fkPart ? FK.exec(fkPart) : null;
  return {
    pk: parts.some(isPkRule),
    ...(m ? { fk: `${m[1]}${m[2] ? `.${m[2]}` : ""}` } : {}),
    other: parts.filter((r) => !isPkRule(r) && !isFkRule(r)).join("; "),
  };
}

/** Rules written back from keys and the rest, keys first, the way the files have them. */
export function makeRules(r: { pk: boolean; fk?: string; other: string }): string {
  return [r.pk ? "primary key" : "", r.fk ? `fk → ${r.fk}` : "", r.other.trim()].filter(Boolean).join("; ");
}

const cell = (s: string) => s.replace(/\|/g, "/").replace(/\s*\n\s*/g, " ").trim();

/**
 * Notes with their "## Fields" table replaced by these columns. Other text in the section and the rest of the
 * notes stay as they are; notes with no such section get one at the top.
 */
export function withColumns(body: string, cols: ColumnRow[]): string {
  const table = ["| field | type | rules |", "|---|---|---|", ...cols.map((c) => `| ${cell(c.name)} | ${cell(c.type)} | ${cell(c.rules)} |`)];
  const lines = body.split("\n");
  const start = lines.findIndex((l) => /^#{2,}\s+(fields|columns)\s*$/i.test(l));
  if (start < 0) return body.trim() ? `## Fields\n${table.join("\n")}\n\n${body.replace(/^\s+/, "")}` : `## Fields\n${table.join("\n")}\n`;
  let end = lines.findIndex((l, i) => i > start && /^#{1,6}\s/.test(l));
  if (end < 0) end = lines.length;
  const rows = [];
  for (let i = start + 1; i < end; i++) if (lines[i].trim().startsWith("|")) rows.push(i);
  if (!rows.length) lines.splice(start + 1, 0, ...table);
  else lines.splice(rows[0], rows[rows.length - 1] - rows[0] + 1, ...table);
  return lines.join("\n");
}

/**
 * A table's notes in two: its "## Fields" section (the heading, the table and anything under them) and the rest,
 * so the file view can edit the columns in rows and the rest as notes.
 */
export function splitFields(body: string): { fields: string; notes: string } {
  const lines = body.split("\n");
  const start = lines.findIndex((l) => /^#{2,}\s+(fields|columns)\s*$/i.test(l));
  if (start < 0) return { fields: "", notes: body };
  let end = lines.findIndex((l, i) => i > start && /^#{1,6}\s/.test(l));
  if (end < 0) end = lines.length;
  const fields = lines.slice(start, end).join("\n");
  const notes = [...lines.slice(0, start), ...lines.slice(end)].join("\n");
  return { fields, notes };
}

/**
 * Notes with the "## Fields" section put back, before their first other section, where tables keep it. The exact
 * reverse of splitFields, so notes typed in the file view stay exactly as typed.
 */
export function joinFields(fields: string, notes: string): string {
  if (!fields) return notes;
  if (!notes) return fields;
  const lines = notes.split("\n");
  let at = lines.findIndex((l) => /^#{2,}\s/.test(l));
  if (at < 0) at = lines.length;
  return [...lines.slice(0, at), ...fields.split("\n"), ...lines.slice(at)].join("\n");
}

// ---------------------------------------------------------------- laying tables out

/** How far right each table stands: 0 for tables that point at none, one more than the furthest table it points at. */
export function tableDepths(tables: Table[]): Map<string, number> {
  const links = tableLinks(tables);
  const depth = new Map<string, number>();
  const measure = (key: string, seen: Set<string>): number => {
    if (depth.has(key)) return depth.get(key) as number;
    if (seen.has(key)) return 0;
    seen.add(key);
    const up = links.filter((l) => l.from === key && l.to !== key).map((l) => measure(l.to, seen) + 1);
    const d = up.length ? Math.max(...up) : 0;
    depth.set(key, d);
    return d;
  };
  tables.forEach((t) => measure(t.key, new Set()));
  return depth;
}

/** About how big a table's card is on the ER diagram, for placing tables before they are drawn. */
export function cardSize(t: Table, editable: boolean): { w: number; h: number } {
  return { w: editable ? 290 : 236, h: 44 + 23 * Math.max(1, t.columns.length) + (editable ? 34 : 10) };
}

const ERD_GAP = { x: 110, y: 40 };

/** Tables in columns by how they link, parents left of the tables that point at them: where each card goes. */
export function erdLayout(tables: Table[], editable: boolean): Map<string, { x: number; y: number }> {
  const depth = tableDepths(tables);
  const out = new Map<string, { x: number; y: number }>();
  const most = Math.max(0, ...depth.values());
  for (let d = 0; d <= most; d++) {
    let y = 0;
    for (const t of tables.filter((x) => depth.get(x.key) === d)) {
      const z = cardSize(t, editable);
      out.set(t.key, { x: d * (z.w + ERD_GAP.x), y });
      y += z.h + ERD_GAP.y;
    }
  }
  return out;
}

/** A free place for one more card: right of the cards already placed, level with the highest. */
export function nextCardSpot(placed: { x: number; y: number; w: number }[]): { x: number; y: number } {
  if (!placed.length) return { x: 0, y: 0 };
  return { x: Math.max(...placed.map((b) => b.x + b.w)) + ERD_GAP.x, y: Math.min(...placed.map((b) => b.y)) };
}

export function tableLinks(tables: Table[]): TableLink[] {
  const keys = new Set(tables.map((t) => t.key));
  return tables.flatMap((t) =>
    t.columns
      .filter((c) => c.fk && keys.has(c.fk))
      .map((c) => ({
        from: t.key, column: c.name, to: c.fk as string,
        one: hasRule(c.rules, "unique"), optional: hasRule(c.rules, "nullable"), byName: !ruleSet(c.rules).fk,
      })),
  );
}

/** Whether a column's rules include this one, e.g. "unique". */
export const hasRule = (rules: string, rule: string) => ruleParts(rules).some((r) => r.toLowerCase() === rule.toLowerCase());

/** A column's rules with one rule added or taken out, the others kept in their order. */
export function toggleRule(rules: string, rule: string, on: boolean): string {
  const rest = ruleParts(rules).filter((r) => r.toLowerCase() !== rule.toLowerCase());
  return [...rest, ...(on ? [rule] : [])].join("; ");
}

/** "tickets" → "ticket", "policies" → "policy": a table's name for one of its rows, to name columns after. */
export function singular(name: string): string {
  if (/ies$/i.test(name)) return name.slice(0, -3) + "y";
  if (/(ss|us|is)$/i.test(name)) return name;
  if (/(x|ch|sh|ses)$/i.test(name) && /es$/i.test(name)) return name.slice(0, -2);
  return name.replace(/s$/i, "");
}

/** A table's columns as written, with the primary key spelt out for a column that only had it by being called "id". */
export const columnRows = (t: Table): ColumnRow[] => t.columns.map((c) => ({ name: c.name, type: c.type, rules: c.rules || (c.pk ? "primary key" : "") }));

const ACCESS: Record<string, Access> = { reads: "reads", writes: "writes", "reads/writes": "reads/writes", caches: "reads" };
const merge = (a: Access | undefined, b: Access): Access => (!a || a === b ? b : "reads/writes");

/**
 * Tables a use case touches: through lines from it (or its adapters) to tables, or the tables an adapter
 * names in a "maps" or "tables" field. How it touches them comes from the kind of line from the use case.
 */
export function tablesForUseCase(p: Project, ucId: string): { table: Table; access: Access }[] {
  const tables = tablesOf(p);
  const found = new Map<string, Access>();
  const note = (t: Table | undefined, access: Access) => t && found.set(t.key, merge(found.get(t.key), access));
  const named = (list: string) =>
    list.split(",").map((n) => clean(n).toLowerCase()).flatMap((n) => tables.filter((t) => t.name.toLowerCase() === n));

  const visit = (id: string, access: Access, depth: number) => {
    const el = elementById(p, id);
    if (!el) return;
    if (el.type === "entity") return note(tables.find((t) => t.key === id), access);
    for (const [k, v] of el.props) if (["maps", "tables", "entities"].includes(k.toLowerCase())) named(v).forEach((t) => note(t, access));
    if (depth > 1) return;
    for (const r of p.relations.filter((x) => x.from === id)) {
      const target = elementById(p, r.to);
      if (!target || isDataStore(target.type)) continue;
      visit(r.to, depth === 0 ? (ACCESS[r.kind] ?? access) : access, depth + 1);
    }
  };
  visit(ucId, "reads/writes", 0);
  return [...found].flatMap(([key, access]) => {
    const table = tables.find((t) => t.key === key);
    return table ? [{ table, access }] : [];
  });
}
