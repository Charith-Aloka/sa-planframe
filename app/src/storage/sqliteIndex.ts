// The project's SQLite database, .planner/index.sqlite: the project's details and an index of every symbol,
// field, line, feature, diagram, file, and the security plan's keys, threats, checklist and accepted findings. The Markdown files stay the source of truth; the planner rebuilds this
// file from them on every save, so it is always current and safe to delete. The Rust core reads the same tables.

import initSqlJs, { type SqlJsStatic } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { FORMAT, FORMAT_VERSION, type PlanFiles } from "../model/files";
import { projectPaths } from "../model/paths";
import { scenariosOf } from "../model/scenarios";
import type { Project } from "../model/types";

export const INDEX_FILE = ".planner/index.sqlite";

let engine: Promise<SqlJsStatic> | null = null;
const sqlite = () => (engine ??= initSqlJs({ locateFile: () => wasmUrl }).catch((error) => { engine = null; throw error; }));

const SCHEMA = `
CREATE TABLE project (
  name TEXT NOT NULL, description TEXT, kind TEXT, size TEXT, stack TEXT, created TEXT,
  saved TEXT, folder TEXT, format TEXT, version INTEGER, code TEXT
);
CREATE TABLE elements (id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT NOT NULL, sub TEXT, parent TEXT, file TEXT, notes TEXT, build TEXT, code TEXT, unplanned INTEGER NOT NULL);
CREATE TABLE fields (element TEXT NOT NULL, position INTEGER NOT NULL, key TEXT, value TEXT, PRIMARY KEY (element, position));
CREATE TABLE relations (id TEXT PRIMARY KEY, source TEXT NOT NULL, target TEXT NOT NULL, kind TEXT, async INTEGER NOT NULL, note TEXT, auth TEXT);
CREATE TABLE features (id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT, priority TEXT, file TEXT, story TEXT, unplanned INTEGER NOT NULL);
CREATE TABLE feature_parts (feature TEXT NOT NULL, element TEXT NOT NULL, PRIMARY KEY (feature, element));
CREATE TABLE scenarios (id TEXT PRIMARY KEY, name TEXT NOT NULL, file TEXT, goal TEXT);
CREATE TABLE scenario_features (scenario TEXT NOT NULL, position INTEGER NOT NULL, feature TEXT NOT NULL, PRIMARY KEY (scenario, position));
CREATE TABLE views (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT, file TEXT);
CREATE TABLE files (path TEXT PRIMARY KEY, bytes INTEGER NOT NULL);
CREATE TABLE secrets (id TEXT PRIMARY KEY, name TEXT, kind TEXT, opens TEXT, used_by TEXT, stored_in TEXT, rotation TEXT);
CREATE TABLE threats (id TEXT PRIMARY KEY, target TEXT, stride TEXT, severity TEXT, status TEXT, threat TEXT, mitigation TEXT);
CREATE TABLE checklist (id TEXT PRIMARY KEY, standard TEXT, item TEXT, done INTEGER NOT NULL, note TEXT, links TEXT);
CREATE TABLE accepted (finding TEXT PRIMARY KEY, why TEXT);
CREATE INDEX elements_parent ON elements (parent);
CREATE INDEX relations_source ON relations (source);
CREATE INDEX relations_target ON relations (target);
`;

/** The database file for a project, as bytes to write to .planner/index.sqlite. */
export async function buildIndex(p: Project, files: PlanFiles, folder: string, saved: string): Promise<Uint8Array> {
  const paths = projectPaths(p);
  const SQL = await sqlite();
  const db = new SQL.Database();
  try {
    db.run(SCHEMA);
    db.run("BEGIN");
    const info = p.info;
    db.run("INSERT INTO project VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
      p.name, info?.description ?? null, info?.kind ?? null, info?.size || null, info?.stack ?? null, info?.created ?? null, saved, folder, FORMAT, FORMAT_VERSION, info?.code || null,
    ]);
    const el = db.prepare("INSERT INTO elements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    const field = db.prepare("INSERT INTO fields VALUES (?, ?, ?, ?)");
    for (const e of p.elements) {
      el.run([e.id, e.type, e.name, e.sub ?? null, e.parent ?? null, paths.get(e.id)!, e.body, e.build ?? "planned", e.code || null, e.unplanned ? 1 : 0]);
      e.props.forEach(([k, v], i) => field.run([e.id, i, k, v]));
    }
    el.free();
    field.free();
    const rel = db.prepare("INSERT OR IGNORE INTO relations VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const r of p.relations) rel.run([r.id, r.from, r.to, r.kind, r.async ? 1 : 0, r.note ?? null, r.auth ?? null]);
    rel.free();
    const sec = p.security;
    if (sec) {
      const add = (sql: string, rows: (string | number | null)[][]) => {
        const st = db.prepare(sql);
        for (const row of rows) st.run(row);
        st.free();
      };
      add("INSERT OR IGNORE INTO secrets VALUES (?, ?, ?, ?, ?, ?, ?)", sec.secrets.map((s) => [s.id, s.name, s.kind, s.for, s.usedBy.join(", "), s.storedIn, s.rotation]));
      add("INSERT OR IGNORE INTO threats VALUES (?, ?, ?, ?, ?, ?, ?)", sec.threats.map((t) => [t.id, t.on, t.stride, t.severity, t.status, t.threat, t.mitigation]));
      add("INSERT OR IGNORE INTO checklist VALUES (?, ?, ?, ?, ?, ?)", sec.checklist.map((c) => [c.id, c.standard, c.text, c.done ? 1 : 0, c.note, c.links.join(", ")]));
      add("INSERT OR IGNORE INTO accepted VALUES (?, ?)", sec.accepted.map((a) => [a.key, a.why]));
    }
    const feat = db.prepare("INSERT INTO features VALUES (?, ?, ?, ?, ?, ?, ?)");
    const part = db.prepare("INSERT OR IGNORE INTO feature_parts VALUES (?, ?)");
    for (const f of p.features) {
      feat.run([f.id, f.name, f.status, f.priority, paths.get(f.id)!, f.story, f.unplanned ? 1 : 0]);
      for (const t of f.touches) part.run([f.id, t]);
    }
    feat.free();
    part.free();
    // Business scenarios, and their features in order.
    const scn = db.prepare("INSERT INTO scenarios VALUES (?, ?, ?, ?)");
    const step = db.prepare("INSERT INTO scenario_features VALUES (?, ?, ?)");
    for (const sc of scenariosOf(p)) {
      scn.run([sc.id, sc.name, paths.get(sc.id)!, sc.goal]);
      sc.features.forEach((f, i) => step.run([sc.id, i + 1, f]));
    }
    scn.free();
    step.free();
    const view = db.prepare("INSERT INTO views VALUES (?, ?, ?, ?)");
    for (const v of p.views) view.run([v.id, v.name, v.owner ?? null, paths.get(v.id)!]);
    view.free();
    const file = db.prepare("INSERT INTO files VALUES (?, ?)");
    const bytes = new TextEncoder();
    for (const [path, text] of Object.entries(files)) file.run([path, bytes.encode(text).length]);
    file.free();
    db.run("COMMIT");
    return db.export();
  } finally {
    db.close();
  }
}

/** Rows of one query against a database file, for reading an index back (tests and the details view). */
export async function queryIndex(bytes: Uint8Array, sql: string): Promise<Record<string, unknown>[]> {
  const SQL = await sqlite();
  const db = new SQL.Database(bytes);
  try {
    const [res] = db.exec(sql);
    return res ? res.values.map((row) => Object.fromEntries(res.columns.map((c, i) => [c, row[i]]))) : [];
  } finally {
    db.close();
  }
}
