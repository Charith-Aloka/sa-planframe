import { Fragment, useMemo, useState, type ReactNode } from "react";
import { TYPES } from "../../model/catalog";
import { apiSplit } from "../../model/clients";
import { elementById } from "../../model/paths";
import {
  accessTable, authFor, identityParts, plain, rawField, securityFindings, signIns, withRole,
  type Access, type AccessChoice, type AccessRow, type Finding,
} from "../../model/security";
import type { ElementType, PlanElement, Project } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { choicesFor } from "../../model/fieldChoices";
import { Icon } from "../Icon";
import { FieldValue } from "../right/FieldValue";
import { PartLink, SecEmpty, SecHead, useSecFocus } from "./Security";

/** What a role's cell says, and its color: ✓ may call it, – may not, ? not written. */
const CELL: Record<Access, { mark: string; tone: "yes" | "rule" | "no" | "unknown"; says: (role: string) => string }> = {
  yes: { mark: "✓", tone: "yes", says: (r) => `${r} may call it: its auth names ${r}` },
  anyone: { mark: "✓", tone: "yes", says: (r) => `${r} may call it: anyone may, without signing in` },
  "signed-in": { mark: "✓", tone: "yes", says: (r) => `${r} may call it: anyone signed in may` },
  rule: { mark: "✓ if", tone: "rule", says: (r) => `${r} may call it only when its rule allows, such as being the record's owner` },
  no: { mark: "–", tone: "no", says: (r) => `${r} may not call it: its auth does not name ${r}` },
  service: { mark: "–", tone: "no", says: (r) => `${r} may not call it: only other services or systems do` },
  unknown: { mark: "?", tone: "unknown", says: () => "Who may call it is not written yet" },
};

/** The choices in each endpoint's list. "Only some roles" names the roles once it is chosen. */
const CHOICES: { id: AccessChoice; label: string }[] = [
  { id: "roles", label: "Only some roles" },
  { id: "signed-in", label: "Signed in, any role" },
  { id: "anyone", label: "Anyone, no sign-in" },
  { id: "service", label: "Only other services" },
];

type Row = AccessRow;
type Group = { key: string; label: string; app?: ElementType; rows: Row[] };

/** A problem on the row, in a few words, from the Security checks; the whole finding in its tooltip. */
function issueOf(p: Project, f: Finding): string {
  const check = f.key.split(":")[0];
  if (check === "auth-missing") return "Not written: choose who may call it";
  if (check === "auth-public") return "Anyone may change data here without signing in";
  if (check === "role-denied") {
    const feat = p.features.find((x) => x.id === f.key.split(":")[2]);
    const names = (feat?.actors ?? []).flatMap((a) => elementById(p, a)?.name ?? []);
    return `Blocks ${feat ? `${feat.id} ${feat.name}` : "a feature"}: ${names.length ? names.join(" or ") : "its role"} may not call it`;
  }
  return f.text;
}

/** Each role against each endpoint, read from the endpoints' auth fields, and changed here. */
export function AccessPage() {
  const project = useStore((s) => s.project);
  const aiTools = useStore((s) => s.aiTools);
  const editing = useEditing();
  const { roles, groups, features } = useMemo(() => accessTable(project), [project]);
  const findings = useMemo(() => securityFindings(project).open.filter((f) => f.page === "access"), [project]);
  const [query, setQuery] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [folded, setFolded] = useState<string[]>([]);
  const rows = groups.flatMap((g) => g.rows);
  useSecFocus(rows.length > 0);
  if (!rows.length) {
    return (
      <>
        <SecHead page="access" />
        <SecEmpty icon="endpoint" title="No endpoints yet">
          This page reads each endpoint's auth field. Plan the inside of a service (its endpoints) in Explorer
          {aiTools ? ", or ask an AI to in the AI section," : ""} and each endpoint shows here against every role.
        </SecEmpty>
      </>
    );
  }

  const issues = (id: string) => findings.filter((f) => f.focus === id);
  const flagged = rows.filter((r) => issues(r.ep.el.id).length).length;
  const q = query.trim().toLowerCase();
  const shown = (r: Row) =>
    (!onlyIssues || issues(r.ep.el.id).length > 0) &&
    (!q || [r.ep.method, r.ep.path, r.ep.el.id, r.ep.el.name, r.ep.auth].join(" ").toLowerCase().includes(q));
  const nameOfRole = (id: string) => roles.find((r) => r.id === id)?.name ?? id;
  const save = (changes: { id: string; value: string }[]) => {
    const real = changes.filter((c) => c.value !== rawField(elementById(project, c.id) as PlanElement, "auth"));
    if (real.length) useStore.getState().setFields(real.map((c) => ({ id: c.id, key: "auth", value: c.value })));
    return real.length;
  };

  // The roles a "roles" choice starts with: those whose features go through it, else every role.
  const startRoles = (r: Row) => (r.uses.length ? r.uses : roles.map((x) => x.id)).map(nameOfRole);
  const choose = (r: Row, choice: AccessChoice) => save([{ id: r.ep.el.id, value: authFor(choice, rawField(r.ep.el, "auth"), r.kind, startRoles(r)) }]);

  // What clicking a role's cell writes: the role let in or taken out. Null when it cannot be (the only role named).
  const flip = (r: Row, role: { id: string; name: string }): string | null => {
    const now = rawField(r.ep.el, "auth");
    const cell = r.cells[role.id];
    if (r.kind === "roles" || r.kind === "rule") {
      if (cell === "yes") return r.roles.length > 1 ? withRole(now, role.name, false) : null;
      return withRole(now, role.name, true);
    }
    if (r.kind === "anyone" || r.kind === "signed-in") {
      // Everyone may now: taking one role out leaves the others, by name.
      const others = roles.filter((x) => x.id !== role.id).map((x) => x.name);
      return others.length ? `${others.join(" or ")} JWT` : null;
    }
    return `${role.name} JWT`;
  };

  // Set every endpoint of a group at once.
  const setAll = (label: string, list: Row[], value: string) => {
    if (!value) return;
    const [kind, id] = value.split(":");
    const names = kind === "only" ? [nameOfRole(id)] : roles.map((x) => x.name);
    const n = save(list.map((r) => ({
      id: r.ep.el.id,
      value: kind === "only" || kind === "every" ? `${names.join(" or ")} JWT` : authFor(kind as AccessChoice, rawField(r.ep.el, "auth"), r.kind, []),
    })));
    const what = kind === "only" ? `${names[0]} only` : kind === "every" ? names.join(" or ") : CHOICES.find((c) => c.id === kind)?.label.toLowerCase();
    useStore.getState().showToast(n ? `${label}: ${n} endpoint${n === 1 ? "" : "s"} set to ${what}. Undo puts them back.` : `${label}: every endpoint already says ${what}.`);
  };
  const setAllMenu = (label: string, list: Row[]) =>
    editing && (
      <select className="acc-setall" value="" onChange={(e) => setAll(label, list, e.target.value)} aria-label={`Set who may call every endpoint of ${label}`} title={`Set who may call every endpoint of ${label} at once. Undo puts them back.`}>
        <option value="">Set all…</option>
        {roles.map((r) => (
          <option key={r.id} value={`only:${r.id}`}>Only {r.name}</option>
        ))}
        {roles.length > 1 && <option value="every">{roles.map((r) => r.name).join(" or ")}</option>}
        {CHOICES.filter((c) => c.id !== "roles").map((c) => (
          <option key={c.id} value={c.id}>{c.label}</option>
        ))}
      </select>
    );

  const row = (r: Row) => {
    const mine = issues(r.ep.el.id);
    const value = rawField(r.ep.el, "auth");
    const named = r.roles.map(nameOfRole);
    return (
      <tr key={r.ep.el.id} data-sec={r.ep.el.id} className={mine.length ? "acc-bad" : ""}>
        <td className="acc-ep">
          <button type="button" className="sec-part" title={`Open ${r.ep.method} ${r.ep.path} in Explorer`} onClick={() => useStore.getState().showInExplorer(r.ep.el.id)}>
            <span className={`api-method m-${r.ep.method.toLowerCase()}`}>{r.ep.method || "?"}</span>
            {/* Long paths break after a slash, never inside a word (and copy as they are). */}
            <span className="mono acc-path">
              {r.ep.path.split("/").map((bit, i) => (
                <Fragment key={i}>
                  {i > 0 && "/"}
                  {i > 0 && <wbr />}
                  {bit}
                </Fragment>
              ))}
            </span>
          </button>
          <label className="acc-auth" title="The auth field in the endpoint's file, as written. The list and the role cells write it for you; type here for anything more, such as a rule.">
            <span className="acc-auth-key">auth</span>
            <input
              className="crit-text"
              value={value}
              readOnly={!editing}
              placeholder={editing ? "Not written" : "Not written"}
              aria-label={`Auth of ${r.ep.method} ${r.ep.path}`}
              onChange={(e) => useStore.getState().setField(r.ep.el.id, "auth", e.target.value)}
            />
          </label>
          {mine.map((f) => (
            <p key={f.key} className={`acc-issue sev-${f.severity}`} title={`${f.text} ${f.fix}`}>
              <Icon name="warn" size={11} /> {issueOf(project, f)}
            </p>
          ))}
        </td>
        <td className="acc-who">
          <select
            className={`acc-choice acc-k-${r.kind}`}
            value={r.kind}
            disabled={!editing}
            aria-label={`Who may call ${r.ep.method} ${r.ep.path}`}
            title="Who may call it. Changing it writes the endpoint's auth."
            onChange={(e) => choose(r, e.target.value as AccessChoice)}
          >
            {r.kind === "missing" && <option value="missing" disabled>Not written yet</option>}
            {r.kind === "rule" && <option value="rule" disabled>When its rule allows</option>}
            {CHOICES.map((c) => (
              <option key={c.id} value={c.id}>{c.id === "roles" && r.kind === "roles" ? named.join(" or ") : c.label}</option>
            ))}
          </select>
        </td>
        {roles.map((role) => {
          const cell = r.cells[role.id];
          const uses = r.uses.includes(role.id);
          const conflict = r.conflicts.includes(role.id);
          const next = editing ? flip(r, role) : null;
          const hint = !editing ? "" : next === null ? ` It is the only role named: choose who else may call it first.` : cell === "yes" || cell === "anyone" || cell === "signed-in" ? ` Click to take ${role.name} out.` : ` Click to let ${role.name} call it.`;
          const says = `${CELL[cell].says(role.name)}${uses ? `. A ${role.name} feature goes through it` : ""}${conflict ? ", so that feature is blocked" : ""}.${hint}`;
          return (
            <td key={role.id} className={`acc-cell acc-${CELL[cell].tone}${conflict ? " acc-conflict" : ""}`}>
              <button
                type="button"
                className="acc-toggle"
                disabled={next === null}
                title={says}
                aria-label={`${role.name} on ${r.ep.method} ${r.ep.path}: ${CELL[cell].says(role.name)}`}
                onClick={() => next !== null && save([{ id: r.ep.el.id, value: next }])}
              >
                {CELL[cell].mark}
                {uses && <i className="acc-uses" aria-label={`a ${role.name} feature uses it`} />}
              </button>
            </td>
          );
        })}
      </tr>
    );
  };

  return (
    <>
      <SecHead page="access">
        Who may call each endpoint. Pick it in the list beside the endpoint, or click a role's cell to let that role in or out. Both write the
        endpoint's <b>auth</b>, shown under its path, where you can also type anything more.
      </SecHead>
      <div className="acc-tools">
        <label className="search acc-search">
          <Icon name="search" size={13} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find an endpoint" aria-label="Find an endpoint" />
        </label>
        <div className="seg" role="radiogroup" aria-label="Which endpoints">
          <button type="button" role="radio" aria-checked={!onlyIssues} className={onlyIssues ? "" : "on"} onClick={() => setOnlyIssues(false)}>
            All <span className="cnt">{rows.length}</span>
          </button>
          <button type="button" role="radio" aria-checked={onlyIssues} className={onlyIssues ? "on" : ""} onClick={() => setOnlyIssues(true)} disabled={!flagged && !onlyIssues}>
            Needs a look <span className="cnt">{flagged}</span>
          </button>
        </div>
        <div className="acc-legend">
          <span className="acc-key"><span className="acc-cell acc-yes">✓</span> may call it</span>
          <span className="acc-key"><span className="acc-cell acc-rule">✓ if</span> when its rule allows</span>
          <span className="acc-key"><span className="acc-cell acc-no">–</span> may not</span>
          <span className="acc-key"><span className="acc-cell acc-unknown">?</span> not written</span>
          <span className="acc-key"><i className="acc-uses" /> their feature uses it</span>
          <span className="acc-key"><span className="acc-cell acc-conflict">–</span> their feature is blocked</span>
        </div>
      </div>
      <div className="acc-wrap">
        {/* The endpoint takes what is left; the list and each role a column of their own width. Many roles scroll sideways. */}
        <table className="acc-table" style={{ minWidth: 300 + 200 + roles.length * 96 }}>
          <colgroup>
            <col />
            <col className="acc-col-who" />
            {roles.map((r) => (
              <col key={r.id} className="acc-col-role" />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th>Endpoint</th>
              <th>Who may call it</th>
              {roles.map((r) => (
                <th key={r.id} className="acc-role">
                  <PartLink id={r.id} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const key = g.owner?.id ?? "top";
              const name = g.owner?.name ?? "Not inside a service";
              const visible = g.rows.filter(shown);
              if (!visible.length && (q || onlyIssues)) return null;
              const closed = folded.includes(key) && !q && !onlyIssues;
              const bad = g.rows.filter((r) => issues(r.ep.el.id).length).length;
              // A service several apps call: its endpoints under each app, as inside it.
              const split = g.owner ? apiSplit(project, g.owner.id) : null;
              const parts: Group[] = split
                ? split.groups.map((s) => ({ key: s.key, label: s.label, app: s.app?.type, rows: visible.filter((r) => s.ids.includes(r.ep.el.id)) })).filter((s) => s.rows.length)
                : [{ key: "all", label: "", rows: visible }];
              return (
                <Fragment key={key}>
                  <tr className="acc-group">
                    <td>
                      <span className="acc-group-name">
                        <button type="button" className={`icon-btn acc-fold${closed ? " closed" : ""}`} aria-expanded={!closed} aria-label={`${closed ? "Show" : "Fold"} ${name}`} title={closed ? "Show its endpoints" : "Fold its endpoints away"} onClick={() => setFolded(closed ? folded.filter((x) => x !== key) : [...folded, key])}>
                          <Icon name="caret" size={11} />
                        </button>
                        {g.owner ? <PartLink id={g.owner.id} strong /> : name}
                        <span className="acc-group-n">{g.rows.length}</span>
                        {bad > 0 && <span className="acc-group-bad">{bad} to look at</span>}
                      </span>
                    </td>
                    <td className="acc-who">{setAllMenu(name, g.rows)}</td>
                    <td colSpan={roles.length} />
                  </tr>
                  {!closed &&
                    parts.map((s) => (
                      <Fragment key={s.key}>
                        {s.label && (
                          <tr className={`acc-sub${s.app ? ` tone-${TYPES[s.app].tone}` : ""}`}>
                            <td>
                              <span className="acc-sub-name">
                                {s.app && <Icon name={s.app} size={12} />} {s.label} <span className="acc-group-n">{s.rows.length}</span>
                              </span>
                            </td>
                            <td className="acc-who">{setAllMenu(s.label, s.rows)}</td>
                            <td colSpan={roles.length} />
                          </tr>
                        )}
                        {s.rows.map(row)}
                      </Fragment>
                    ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {(q || onlyIssues) && !rows.some(shown) && <p className="acc-none">{onlyIssues ? "Nothing needs a look." : "No endpoint matches."}</p>}
      </div>

      <section className="fe-section">
        <h3>Features and their roles</h3>
        <p className="fe-help">Each feature is for some roles. Every endpoint it goes through has to let those roles in.</p>
        {features.length ? (
          <ul className="acc-feats">
            {features.map(({ f, endpoints, blocked }) => (
              <li key={f.id} className={blocked.length ? "bad" : ""}>
                <button type="button" className="sec-part strong" onClick={() => useStore.getState().openFeature(f.id)} title="Open the feature">
                  {f.id} {f.name}
                </button>
                <span className="acc-for">for {f.actors.length ? f.actors.map((a) => project.elements.find((e) => e.id === a)?.name ?? a).join(", ") : "no role yet"}</span>
                <span className="acc-eps">{endpoints.length ? `${endpoints.length} endpoint${endpoints.length === 1 ? "" : "s"}` : "no endpoints in its steps"}</span>
                {blocked.map((ep) => (
                  <span key={ep.el.id} className="acc-block">
                    <Icon name="warn" size={12} /> {f.actors.length > 1 ? "none of its roles" : (project.elements.find((e) => e.id === f.actors[0])?.name ?? "its role")} may call {ep.method} {ep.path}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted-text">No features yet.</p>
        )}
      </section>
    </>
  );
}

/** How each role gets in: the apps, how it signs in, the identity provider, the token and where it is checked. */
export function SignInPage() {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const list = useMemo(() => signIns(project), [project]);
  const ids = useMemo(() => identityParts(project), [project]);
  const problems = useMemo(() => securityFindings(project).open.filter((f) => f.area === "signin" || f.page === "signin"), [project]);
  const entries = project.elements.filter((e) => !e.parent && (e.type === "gateway" || e.type === "loadbalancer"));
  useSecFocus(true);
  const issues = (id: string) => problems.filter((f) => f.focus === id);
  return (
    <>
      <SecHead page="signin">
        Read from each actor's <b>enters via</b> field, the <b>auth</b> field of the apps they use, the identity provider, and the gateway's{" "}
        <b>auth check</b>. Admins need MFA; apps should reach the backend through the gateway.
      </SecHead>
      {!list.length && (
        <SecEmpty icon="actor" title="No roles yet">
          Add the actors who use the system in Explorer: each one is a role here.
        </SecEmpty>
      )}
      {list.map((s) => (
        <section key={s.actor.id} className="si-card" data-sec={s.actor.id}>
          <header className="si-head">
            <PartLink id={s.actor.id} strong />
            {s.admin && <span className="si-tag">admin</span>}
            {s.open ? <span className="si-tag">no sign-in</span> : <span className={`si-tag ${s.mfa ? "ok" : s.admin ? "bad" : ""}`}>{s.mfa ? "MFA" : "no MFA"}</span>}
          </header>
          <div className="si-flow">
            <Step label="Uses">{s.apps.length ? s.apps.map((a) => <PartLink key={a.id} id={a.id} />) : <span className="muted-text">no app</span>}</Step>
            <Step label="Signs in with">
              {s.how.length ? s.how.map((h, i) => <span key={i} className="si-how" title={`From ${h.from.name}`}>{plain(h.text)}</span>) : <span className="si-missing">not written</span>}
            </Step>
            <Step label="Identity">{s.identity.length ? s.identity.map((e) => <PartLink key={e.id} id={e.id} />) : <span className="muted-text">{ids.length ? "not linked" : "none in the plan"}</span>}</Step>
            <Step label="Token">{s.token ? <span className="si-how">{s.token}</span> : <span className="muted-text">not said</span>}</Step>
            <Step label="Checked at">
              {s.gateways.length ? s.gateways.map((g) => <span key={g.el.id} className="si-how"><PartLink id={g.el.id} />{g.check ? `: ${g.check}` : ": no auth check"}</span>) : <span className="muted-text">no gateway</span>}
            </Step>
            <Step label="Reaches">{s.reaches.length || s.direct.length ? [...s.reaches.map((e) => <PartLink key={e.id} id={e.id} />), ...s.direct.map((d) => <span key={d.rel.id} className="si-direct" title="Called straight from the app">{d.to.name} directly</span>)] : <span className="muted-text">nothing yet</span>}</Step>
          </div>
          <label className="si-edit">
            <span>Enters via</span>
            <FieldValue
              className="crit-text"
              value={rawField(s.actor, "enters via")}
              choices={choicesFor(project, s.actor, "enters via")}
              editing={editing}
              placeholder={editing ? "Choose the app and how they sign in" : ""}
              label={`How ${s.actor.name} signs in`}
              onChange={(v) => useStore.getState().setField(s.actor.id, "enters via", v)}
            />
          </label>
          {(editing || rawField(s.actor, "auth")) && (
            <label className="si-edit">
              <span>Auth</span>
              <FieldValue
                className="crit-text"
                value={rawField(s.actor, "auth")}
                choices={choicesFor(project, s.actor, "auth")}
                editing={editing}
                placeholder={editing ? "Choose how they sign in" : ""}
                label={`Auth of ${s.actor.name}`}
                onChange={(v) => useStore.getState().setField(s.actor.id, "auth", v)}
              />
            </label>
          )}
          {s.apps.map((app) => (
            <label key={app.id} className="si-edit" data-sec={app.id}>
              <span>{app.name} auth</span>
              <FieldValue
                className="crit-text"
                value={rawField(app, "auth")}
                choices={choicesFor(project, app, "auth")}
                editing={editing}
                placeholder={editing ? "Choose how the app signs people in" : ""}
                label={`Auth of ${app.name}`}
                onChange={(v) => useStore.getState().setField(app.id, "auth", v)}
              />
            </label>
          ))}
          {issues(s.actor.id).map((f) => (
            <p key={f.key} className={`si-issue sev-${f.severity}`}>
              <Icon name="warn" size={12} /> {f.text} {f.fix}
            </p>
          ))}
        </section>
      ))}
      {entries.length > 0 && (
        <section className="fe-section">
          <h3>The way in</h3>
          <p className="fe-help">What checks callers before a request reaches a service, and how often one caller may call.</p>
          {entries.map((g) => (
            <div key={g.id} className="si-gate" data-sec={g.id}>
              <PartLink id={g.id} strong />
              <label>
                <span>Auth check</span>
                <FieldValue className="crit-text" value={rawField(g, "auth check")} choices={choicesFor(project, g, "auth check")} editing={editing} placeholder={editing ? "Choose how it checks callers" : ""} label={`Auth check of ${g.name}`} onChange={(v) => useStore.getState().setField(g.id, "auth check", v)} />
              </label>
              <label>
                <span>Rate limit</span>
                <FieldValue className="crit-text" value={rawField(g, "rate limit")} choices={choicesFor(project, g, "rate limit")} editing={editing} placeholder={editing ? "Choose how often one caller may call" : ""} label={`Rate limit of ${g.name}`} onChange={(v) => useStore.getState().setField(g.id, "rate limit", v)} />
              </label>
              {issues(g.id).map((f) => (
                <p key={f.key} className={`si-issue sev-${f.severity}`}>
                  <Icon name="warn" size={12} /> {f.text}
                </p>
              ))}
            </div>
          ))}
        </section>
      )}
      <section className="fe-section">
        <h3>
          Identity providers
          {editing && !project.elements.some((e) => e.type === "identity") && (
            <button type="button" className="btn small soft sec-h3-btn" onClick={() => useStore.getState().addSecurityPart("identity")} title="Add an identity provider symbol to the system diagram">
              <Icon name="plus" size={12} /> Add an identity provider
            </button>
          )}
        </h3>
        <p className="fe-help">What signs people in and issues their tokens: the protocol, whether it asks for MFA, and the tokens it gives out.</p>
        {!ids.length && <p className="muted-text">None in the plan yet. The framework's own sign-in is fine for a small system; say so in the apps' auth.</p>}
        {ids.map((e) =>
          e.type === "identity" ? (
            <div key={e.id} className="si-gate" data-sec={e.id}>
              <PartLink id={e.id} strong />
              {(["protocol", "MFA", "tokens"] as const).map((k) => (
                <label key={k}>
                  <span>{k === "MFA" ? "MFA" : k[0].toUpperCase() + k.slice(1)}</span>
                  <FieldValue
                    className="crit-text"
                    value={rawField(e, k.toLowerCase())}
                    choices={choicesFor(project, e, k)}
                    editing={editing}
                    placeholder={editing ? { protocol: "Choose the protocol", MFA: "Choose who needs MFA", tokens: "Choose the tokens it gives out" }[k] : ""}
                    label={`${k} of ${e.name}`}
                    onChange={(v) => useStore.getState().setField(e.id, k, v)}
                  />
                </label>
              ))}
            </div>
          ) : (
            <div key={e.id} className="si-gate" data-sec={e.id}>
              <PartLink id={e.id} strong />
              <p className="muted-text">
                {(e.props.filter(([k, v]) => v.trim() && /sign|mfa|token|issue|protocol|claims/i.test(k)).map(([k, v]) => `${k}: ${plain(v)}`).join(" · ") || "Signs people in or checks their tokens").replace(/\.?$/, ".")}{" "}
                It is a {e.type === "external" ? "outside system" : "service"} of its own, so its fields are changed in Explorer.
              </p>
            </div>
          ),
        )}
      </section>
    </>
  );
}

function Step({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="si-step">
      <span className="si-label">{label}</span>
      <span className="si-val">{children}</span>
    </div>
  );
}
