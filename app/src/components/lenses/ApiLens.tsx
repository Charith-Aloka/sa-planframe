import { useMemo } from "react";
import { endpointsByOwner, type Endpoint } from "../../model/api";
import { elementById } from "../../model/paths";
import { nameOf } from "../../model/queries";
import { currentView, useStore } from "../../store/useStore";
import { ScrollArea } from "../HandScroll";
import { Icon } from "../Icon";
import { ToolSwitch } from "../ToolSwitch";
import { LensEmpty } from "./LensTabs";

const plain = (v: string) => v.replace(/\[\[([^\]]+)\]\]/g, "$1");

/** Endpoints of this view: inside a service its own, on the system view all of them. */
function useEndpoints() {
  const project = useStore((s) => s.project);
  const view = useStore(currentView);
  const query = useStore((s) => s.apiQuery);
  const groups = useMemo(() => endpointsByOwner(project, view.owner), [project, view.owner]);
  const q = query.trim().toLowerCase();
  const shown = q
    ? groups
        .map((g) => ({
          ...g,
          endpoints: g.endpoints.filter((e) => [e.method, e.path, e.el.name, e.el.id, e.auth, e.request, e.response, ...e.errors.map((x) => `${x.code} ${x.text}`)].join(" ").toLowerCase().includes(q)),
        }))
        .filter((g) => g.endpoints.length)
    : groups;
  const total = groups.reduce((n, g) => n + g.endpoints.length, 0);
  return { project, view, groups, shown, total, query };
}

export function ApiBar() {
  const { project, view, groups, total, query } = useEndpoints();
  const setApiQuery = useStore((s) => s.setApiQuery);
  const owner = view.owner ? elementById(project, view.owner) : undefined;
  const where = owner ? `in ${owner.name}` : groups.length > 1 ? `in ${groups.length} places` : "";
  return (
    <div className="toolbar-wrap">
      <div className="toolbar lens-bar" role="toolbar" aria-label="API">
        <ToolSwitch />
        <label className="search lens-search">
          <Icon name="search" size={13} />
          <input id="api-search" type="search" value={query} onChange={(e) => setApiQuery(e.target.value)} placeholder="Find an endpoint: path, method, error…" aria-label="Find an endpoint" />
        </label>
        <span className="lens-count">
          {total} endpoint{total === 1 ? "" : "s"} {where}
        </span>
        <span className="tb-hint">Click an endpoint to edit its fields on the right · errors come from the "## Errors" section of its notes</span>
      </div>
    </div>
  );
}

export function ApiView() {
  const { project, view, shown, total } = useEndpoints();
  const sel = useStore((s) => s.sel);
  const { select, setLens } = useStore.getState();
  const owner = view.owner ? elementById(project, view.owner) : undefined;

  if (!total) {
    return (
      <LensEmpty icon="endpoint" title="No endpoints yet" action={["Go to Architecture", () => setLens("architecture")]}>
        {owner
          ? `Add endpoints inside ${owner.name}: in the Architecture view, pick Endpoint on the toolbar. Their method, path, auth, request and response fields show up here.`
          : "Endpoints live inside services. Open a service in the Architecture view and add them there; each one's contract shows up here."}
      </LensEmpty>
    );
  }
  if (!shown.length) {
    return (
      <LensEmpty icon="search" title="Nothing matches">
        No endpoint has that text in its path, method, fields or errors.
      </LensEmpty>
    );
  }
  return (
    <ScrollArea>
      <div className="api-page">
        {shown.map((g) => (
          <section key={g.owner?.id ?? "top"} className="api-group">
            {!owner && (
              <header>
                {g.owner ? (
                  <button type="button" className="api-owner" onClick={() => select(g.owner?.id ?? null, true)}>
                    <Icon name={g.owner.type} size={14} /> {g.owner.name}
                  </button>
                ) : (
                  <span className="api-owner">Not inside a service</span>
                )}
                {g.owner && <span className="fid">{g.owner.id}</span>}
                <span className="cnt">{g.endpoints.length}</span>
              </header>
            )}
            <div className="api-cards">
              {g.endpoints.map((e) => (
                <ApiCard
                  key={e.el.id}
                  e={e}
                  on={sel === e.el.id}
                  onPick={(id) => select(id, true)}
                  onOpen={() => {
                    select(e.el.id, true);
                    setLens("architecture");
                  }}
                  nameOf={(id) => nameOf(project, id)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </ScrollArea>
  );
}

function ApiCard({ e, on, onPick, onOpen, nameOf }: { e: Endpoint; on: boolean; onPick: (id: string) => void; onOpen: () => void; nameOf: (id: string) => string }) {
  const method = e.method || "?";
  const title = `${e.method} ${e.path}`.trim();
  const row = (k: string, v: string, missing?: string) => (
    <div key={k}>
      <dt>{k}</dt>
      <dd className={v ? "" : "missing"}>{v ? plain(v) : missing}</dd>
    </div>
  );
  const stop = (fn: () => void) => (ev: { stopPropagation: () => void }) => {
    ev.stopPropagation();
    fn();
  };
  return (
    <article
      className={`api-card${on ? " on" : ""}`}
      tabIndex={0}
      aria-label={`${title} (${e.el.id})`}
      onClick={() => onPick(e.el.id)}
      onKeyDown={(ev) => ev.key === "Enter" && onPick(e.el.id)}
    >
      <header>
        <span className={`api-method m-${method.toLowerCase()}`}>{method}</span>
        <span className="api-path">{e.path}</span>
        <span className="fid">{e.el.id}</span>
        <button type="button" className="icon-btn" title="Show on the diagram" aria-label={`Show ${title} on the diagram`} onClick={stop(onOpen)}>
          <Icon name="canvas" size={13} />
        </button>
      </header>
      {e.el.name !== title && <p className="api-name">{e.el.name}</p>}
      <dl className="api-fields">
        {row("Auth", e.auth, "Not set: who may call this?")}
        {(e.request || ["POST", "PUT", "PATCH"].includes(e.method)) && row("Request", e.request, "Not set")}
        {row("Response", e.response, "Not set")}
        {e.extra.map(([k, v]) => row(k, v))}
      </dl>
      {e.errors.length > 0 && (
        <div className="api-block">
          <h6>Errors</h6>
          <ul className="api-errors">
            {e.errors.map((x, i) => (
              <li key={i}>
                {x.code && <code className={`api-code c${x.code[0]}`}>{x.code}</code>}
                <span>{plain(x.text)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {e.rules.length > 0 && (
        <div className="api-block">
          <h6>Rules</h6>
          <ul className="api-rules">
            {e.rules.map((r, i) => (
              <li key={i}>{plain(r)}</li>
            ))}
          </ul>
        </div>
      )}
      {(e.callers.length > 0 || e.features.length > 0) && (
        <footer>
          {e.callers.map((c) => (
            <button key={`c-${c.id}`} type="button" className="api-chip" onClick={stop(() => onPick(c.id))} title={`${nameOf(c.id)} ${c.kind} this endpoint`}>
              <Icon name="link" size={11} /> {nameOf(c.id)} <span>{c.kind}</span>
            </button>
          ))}
          {e.features.map((f) => (
            <button key={`f-${f.id}`} type="button" className="api-chip feat" onClick={stop(() => onPick(f.id))} title={`Used by ${f.id} ${f.name}`}>
              <Icon name="feature" size={11} /> {f.name}
            </button>
          ))}
        </footer>
      )}
    </article>
  );
}
