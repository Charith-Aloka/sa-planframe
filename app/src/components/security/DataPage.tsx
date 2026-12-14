import { useMemo, useState } from "react";
import { TYPES } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { addSecret, encryptionKey, keyNeeds, keyPlace, rawField, sensitiveStores, type KeyPlace, type SensitiveStore } from "../../model/security";
import { DATA_CLASSES, KEY_KINDS, KEY_PLACES, type DataMark } from "../../model/securityLists";
import type { ElementType, PlanElement, Secret } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { ROTATION } from "../../model/fieldChoices";
import { Icon } from "../Icon";
import { FieldValue } from "../right/FieldValue";
import { PartLink, SecEmpty, SecHead, useSecFocus } from "./Security";
import { short } from "../ConfirmDelete";

const MARK_LABEL: Record<DataMark, string> = { personal: "Personal", secret: "Secret", payment: "Payment", encrypted: "Encrypted" };

/** Every data store's tables, with the columns marked (or looking) personal, secret or payment, and how the store is encrypted. */
export function DataPage() {
  const project = useStore((s) => s.project);
  const stores = useMemo(() => sensitiveStores(project), [project]);
  const [all, setAll] = useState(false);
  useSecFocus(stores.length > 0);
  return (
    <>
      <SecHead
        page="data"
        actions={
          <span className="seg" role="radiogroup" aria-label="Columns to show">
            <button type="button" role="radio" aria-checked={!all} className={!all ? "on" : ""} onClick={() => setAll(false)}>
              Sensitive and suggested
            </button>
            <button type="button" role="radio" aria-checked={all} className={all ? "on" : ""} onClick={() => setAll(true)}>
              All columns
            </button>
          </span>
        }
      >
        Mark what each column holds. The marks are kept in the column's rules in its table's file, so the AI and the ER diagram see them too.
        A dashed mark is a guess from the column's name: click it to keep it.
      </SecHead>
      <dl className="dc-legend">
        {DATA_CLASSES.map((c) => (
          <div key={c.id}>
            <dt className={`dc-mark dc-${c.id} on`}>{c.label}</dt>
            <dd>{c.says}</dd>
          </div>
        ))}
        <div>
          <dt className="dc-mark dc-encrypted on">Encrypted</dt>
          <dd>Stored encrypted or hashed, so reading the column does not give the value away</dd>
        </div>
      </dl>
      {!stores.length && (
        <SecEmpty icon="database" title="No data stores yet">
          Add a database in Explorer, with its tables inside it. Each table's columns show here to mark.
        </SecEmpty>
      )}
      {stores.map((s) => (
        <Store key={s.db.id} s={s} all={all} />
      ))}
    </>
  );
}

function Store({ s, all }: { s: SensitiveStore; all: boolean }) {
  const editing = useEditing();
  const marked = s.counts.personal + s.counts.secret + s.counts.payment;
  const tables = s.tables
    .map((t) => ({ ...t, columns: all ? t.columns : t.columns.filter((c) => c.marks.length || c.suggest || c.guarded) }))
    .filter((t) => all || t.columns.length);
  return (
    <section className="dc-store" data-sec={s.db.id}>
      <header className="dc-head">
        <PartLink id={s.db.id} strong />
        {s.db.sub && <span className="fid">{s.db.sub}</span>}
        <span className="dc-counts">
          {DATA_CLASSES.filter((c) => s.counts[c.id]).map((c) => (
            <span key={c.id} className={`dc-mark dc-${c.id} on small`}>
              {s.counts[c.id]} {c.label.toLowerCase()}
            </span>
          ))}
          {s.suggested > 0 && <span className="dc-mark small guess">{s.suggested} to look at</span>}
        </span>
      </header>
      <label className="dc-enc">
        <span>Encryption at rest</span>
        <input
          className="crit-text"
          value={rawField(s.db, encryptionKey(s.db))}
          readOnly={!editing}
          placeholder={editing ? (marked ? "Needed: e.g. AES-256 at rest, encrypted backups" : "e.g. AES-256 at rest, encrypted backups") : "Not said"}
          aria-label={`Encryption of ${s.db.name}`}
          onChange={(e) => useStore.getState().setField(s.db.id, encryptionKey(s.db), e.target.value)}
        />
      </label>
      {s.touchedBy.length > 0 && (
        <p className="dc-by">
          Reached by{" "}
          {s.touchedBy.map((t) => (
            <span key={t.el.id} className="dc-by-one">
              <PartLink id={t.el.id} /> <span className="zn-kind">{t.kinds.join(", ")}</span>
            </span>
          ))}
        </p>
      )}
      {!s.tables.length ? (
        <p className="muted-text">No tables in it yet.</p>
      ) : !tables.length ? (
        <p className="muted-text">Nothing marked or looking sensitive in its {s.tables.length} tables. Show all columns to mark one.</p>
      ) : (
        tables.map(({ table, columns }) => (
          <div key={table.key} className="dc-table">
            <h4>
              {table.el ? <PartLink id={table.el.id} /> : table.name}
              {!table.el && <span className="muted-text"> listed in the database's notes only, so its columns cannot be marked yet</span>}
              {!table.el && editing && (
                <button type="button" className="btn small soft" onClick={() => useStore.getState().makeTable(s.db.id, table.name, table.columns.map((c) => c.name))}>
                  <Icon name="plus" size={12} /> Make it a table
                </button>
              )}
            </h4>
            {columns.map((c) => (
              <div key={c.col.name} className="dc-col" data-sec={`${table.key}.${c.col.name}`}>
                <span className="dc-name mono">{c.col.name}</span>
                <span className="dc-type mono">{c.col.type}</span>
                <span className="dc-marks">
                  {(["personal", "secret", "payment", "encrypted"] as DataMark[]).map((m) => {
                    const on = m === "encrypted" ? c.guarded : c.marks.includes(m);
                    const guess = !on && c.suggest === m;
                    const can = editing && !!table.el && !(m === "encrypted" && on && !/encrypted/i.test(c.col.rules));
                    return (
                      <button
                        key={m}
                        type="button"
                        className={`dc-mark dc-${m}${on ? " on" : ""}${guess ? " guess" : ""}`}
                        aria-pressed={on}
                        disabled={!can}
                        title={guess ? `Looks ${m} from its name. Click to mark it.` : on ? `Marked ${m}. Click to take it off.` : `Mark it ${m}`}
                        onClick={() => table.el && useStore.getState().setColumnMark(table.el.id, c.col.name, m, !on)}
                      >
                        {MARK_LABEL[m]}
                      </button>
                    );
                  })}
                </span>
              </div>
            ))}
          </div>
        ))
      )}
    </section>
  );
}

const PLACE_LABEL: Record<KeyPlace, string> = { vault: "In the vault", store: "In a secret store", env: "Environment variable", config: "In a config file", code: "In the code", none: "Not said", unknown: "Needs review" };
const KEY_FOR: Partial<Record<ElementType, string>> = {
  database: "password", nosql: "password", graphdb: "password", cache: "password", queue: "password", topic: "password", external: "API key",
  enterprise: "API key", mlmodel: "API key", storage: "access key", searchindex: "API key", spreadsheet: "API key", mcp: "API key",
};

/** The keys and passwords the system needs: what each opens, who uses it, where it is kept and how often it changes. */
export function KeysPage() {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const secrets = project.security?.secrets ?? [];
  const needs = useMemo(() => keyNeeds(project), [project]);
  const vaults = project.elements.filter((e) => e.type === "secrets");
  useSecFocus(true);
  const add = (s: Partial<Omit<Secret, "id">>, note: string) => useStore.getState().editSecurity((sec) => { addSecret(sec, s); }, "", note);
  return (
    <>
      <SecHead
        page="keys"
        actions={
          editing && (
            <button type="button" className="btn small primary" onClick={() => add({ storedIn: vaults[0]?.id ?? "" }, "Added a key. Name it and say what it opens.")}>
              <Icon name="plus" size={12} /> Add a key
            </button>
          )
        }
      >
        Every API key, password and certificate the system needs, kept in security.md. A key listed for a line counts as what protects it. Keys
        belong in a secrets vault or the platform's secret settings, never in code or config files.
      </SecHead>
      {!vaults.length ? (
        <div className="ai-notice kp-novault">
          <span>There is no secrets vault in the plan. Add one, or write the platform's secret store where each key is kept.</span>
          {editing && (
            <button type="button" className="btn small soft" onClick={() => useStore.getState().addSecurityPart("secrets")}>
              <Icon name="plus" size={12} /> Add a secrets vault
            </button>
          )}
        </div>
      ) : (
        <section className="kp-vaults" aria-label="Vaults">
          {vaults.map((v) => (
            <div key={v.id} className="si-gate" data-sec={v.id}>
              <PartLink id={v.id} strong />
              {(["product", "rotation", "access"] as const).map((k) => (
                <label key={k}>
                  <span>{k[0].toUpperCase() + k.slice(1)}</span>
                  <input
                    className="crit-text"
                    value={rawField(v, k)}
                    readOnly={!editing}
                    placeholder={editing ? { product: "e.g. Azure Key Vault", rotation: "e.g. keys every 90 days, automatic", access: "e.g. each service reads only its own keys" }[k] : ""}
                    aria-label={`${k} of ${v.name}`}
                    onChange={(e) => useStore.getState().setField(v.id, k, e.target.value)}
                  />
                </label>
              ))}
            </div>
          ))}
        </section>
      )}
      {needs.length > 0 && (
        <section className="kp-needs">
          <h3>Lines that need a key <span className="fe-count">{needs.length}</span></h3>
          {needs.map((n) => {
            const kind = KEY_FOR[n.to.type] ?? "API key";
            return (
              <div key={`${n.from.id}-${n.to.id}`} className="kp-need" data-sec={n.from.id}>
                <span>
                  <PartLink id={n.from.id} /> <span className="zn-kind">{n.rel.kind}</span> <PartLink id={n.to.id} />
                </span>
                {editing && (
                  <button
                    type="button"
                    className="btn small soft"
                    onClick={() =>
                      add(
                        { name: `${n.to.name} ${kind}`, kind: kind === "password" ? "Password" : "API key", for: n.to.id, usedBy: [n.from.id], storedIn: vaults[0]?.id ?? "" },
                        `Added the key for ${n.to.name}. Say where it is kept and how often it changes.`,
                      )
                    }
                  >
                    <Icon name="plus" size={12} /> Add its {kind}
                  </button>
                )}
              </div>
            );
          })}
        </section>
      )}
      {!secrets.length ? (
        <SecEmpty icon="secrets" title="No keys listed yet">
          List the keys the system needs: a password for each database, an API key for each outside system, the key that signs tokens.
        </SecEmpty>
      ) : (
        secrets.map((s) => <KeyCard key={s.id} s={s} vaults={vaults} />)
      )}
    </>
  );
}

function KeyCard({ s, vaults }: { s: Secret; vaults: PlanElement[] }) {
  const project = useStore((st) => st.project);
  const editing = useEditing();
  const place = keyPlace(project, s);
  const set = (patch: Partial<Secret>) =>
    useStore.getState().editSecurity((sec) => {
      const k = sec.secrets.find((x) => x.id === s.id);
      if (k) Object.assign(k, patch);
    }, `key:${s.id}:${Object.keys(patch).join()}`);
  const reach = project.elements.filter((e) => !e.parent && ["database", "nosql", "graphdb", "cache", "queue", "topic", "external", "enterprise", "storage", "searchindex", "spreadsheet", "mlmodel", "mcp", "identity", "warehouse"].includes(e.type));
  const users = project.elements.filter((e) => !e.parent && ["service", "server", "function", "worker", "job", "gateway", "agent", "pipeline"].includes(e.type));
  const custom = s.storedIn && !elementById(project, s.storedIn) && !KEY_PLACES.includes(s.storedIn as never);
  const forCustom = s.for && !elementById(project, s.for);
  return (
    <section className={`kp-card place-${place.place}`} data-sec={s.id}>
      <header className="kp-head">
        <span className="fid">{s.id}</span>
        <input className="crit-text kp-name" value={s.name} readOnly={!editing} placeholder="Name, e.g. Orders DB password" aria-label="Key name" onChange={(e) => set({ name: e.target.value })} />
        <span className={`kp-place p-${place.place}`}>{PLACE_LABEL[place.place]}</span>
        {editing && (
          <button
            type="button"
            className="icon-btn"
            title="Remove this key"
            aria-label="Remove this key"
            onClick={() =>
              useStore.getState().askFirst({
                title: `Remove the key ${s.name.trim() || s.id}?`,
                intro: "What is written about it goes with it:",
                details: [
                  s.kind.trim() && `kind: ${s.kind.trim()}`,
                  s.for.trim() && `for: ${elementById(project, s.for)?.name ?? short(s.for)}`,
                  s.usedBy.length > 0 && `used by: ${s.usedBy.map((id) => elementById(project, id)?.name ?? id).join(", ")}`,
                  s.storedIn.trim() && `kept in: ${elementById(project, s.storedIn)?.name ?? short(s.storedIn)}`,
                  s.rotation.trim() && `rotation: ${s.rotation.trim()}`,
                  s.note.trim() && `note: ${short(s.note)}`,
                ].filter((x): x is string => !!x),
                confirm: "Remove",
                run: () => useStore.getState().editSecurity((sec) => { sec.secrets = sec.secrets.filter((x) => x.id !== s.id); }, "", `Removed ${s.name || s.id}.`),
              })
            }
          >
            <Icon name="trash" size={13} />
          </button>
        )}
      </header>
      <div className="kp-grid">
        <label>
          <span>Kind</span>
          <select value={s.kind} disabled={!editing} onChange={(e) => set({ kind: e.target.value })} aria-label="Kind">
            <option value="">Pick one</option>
            {[...new Set([...KEY_KINDS, ...(s.kind ? [s.kind] : [])])].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Opens</span>
          <select value={s.for} disabled={!editing} onChange={(e) => set({ for: e.target.value })} aria-label="What it opens">
            <option value="">Something else</option>
            {forCustom && <option value={s.for}>{s.for}</option>}
            {reach.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {TYPES[e.type].label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Kept in</span>
          <select value={s.storedIn} disabled={!editing} onChange={(e) => set({ storedIn: e.target.value })} aria-label="Where it is kept">
            <option value="">Not said</option>
            {vaults.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} (vault)
              </option>
            ))}
            {custom && <option value={s.storedIn}>{s.storedIn}</option>}
            {KEY_PLACES.filter((k) => k !== "Secrets vault" || !vaults.length).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Changed</span>
          <FieldValue className="crit-text" value={s.rotation} choices={{ options: ROTATION.map((r) => ({ value: r, label: r })), many: false }} editing={editing} placeholder="Choose how often" label="Rotation" onChange={(rotation) => set({ rotation })} />
        </label>
      </div>
      <label className="kp-note">
        <span>Note</span>
        <input className="crit-text" value={s.note} readOnly={!editing} placeholder={editing ? "Anything else, e.g. read-only login for reports" : ""} aria-label="Note" onChange={(e) => set({ note: e.target.value })} />
      </label>
      <div className="kp-users">
        <span className="kp-label">Used by</span>
        {s.usedBy.map((id) => (
          <span key={id} className="touch">
            <PartLink id={id} />
            {editing && (
              <button type="button" className="icon-btn" aria-label={`Take ${elementById(project, id)?.name ?? id} off`} onClick={() => set({ usedBy: s.usedBy.filter((x) => x !== id) })}>
                <Icon name="x" size={11} />
              </button>
            )}
          </span>
        ))}
        {editing && (
          <select className="kp-add" value="" aria-label="Add a part that uses it" onChange={(e) => e.target.value && set({ usedBy: [...s.usedBy, e.target.value] })}>
            <option value="">+ Add</option>
            {users.filter((u) => !s.usedBy.includes(u.id)).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        )}
        {!s.usedBy.length && !editing && <span className="muted-text">nothing yet</span>}
      </div>
    </section>
  );
}
