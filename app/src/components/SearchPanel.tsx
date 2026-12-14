import { useEffect, useRef, type ReactNode } from "react";
import { TYPES, type Tone } from "../model/catalog";
import { featurePath, filePath, scenarioPath } from "../model/paths";
import { scenariosOf } from "../model/scenarios";
import { useStore } from "../store/useStore";
import { Icon } from "./Icon";

type Hit = { id: string; label: string; tone: Tone; where?: string; snippet?: string };

/** Show the matched text with the match highlighted, trimmed around it. */
function highlight(text: string, q: string): ReactNode {
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return text;
  const start = Math.max(0, i - 24);
  const pre = (start > 0 ? "…" : "") + text.slice(start, i);
  const post = text.slice(i + q.length, i + q.length + 40) + (i + q.length + 40 < text.length ? "…" : "");
  return (
    <>
      {pre}
      <mark>{text.slice(i, i + q.length)}</mark>
      {post}
    </>
  );
}

/** Searches names, fields and notes across the whole plan. */
export function SearchPanel() {
  const project = useStore((s) => s.project);
  const query = useStore((s) => s.query);
  const sel = useStore((s) => s.sel);
  const { setQuery, select } = useStore.getState();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const q = query.trim().toLowerCase();
  const names: Hit[] = [];
  const contents: Hit[] = [];
  if (q) {
    for (const e of project.elements) {
      const label = filePath(project, e).replace(/\.md$/, "");
      const tone = TYPES[e.type].tone;
      if (e.name.toLowerCase().includes(q) || label.includes(q)) {
        names.push({ id: e.id, label: e.name, tone, where: label });
        continue;
      }
      const prop = e.props.find(([k, v]) => `${k} ${v}`.toLowerCase().includes(q));
      const line = e.body.split("\n").find((l) => l.toLowerCase().includes(q));
      if (prop) contents.push({ id: e.id, label: e.name, tone, snippet: `${prop[0]}: ${prop[1]}` });
      else if (line) contents.push({ id: e.id, label: e.name, tone, snippet: line.replace(/^[-#\s]+/, "") });
    }
    for (const sc of scenariosOf(project)) {
      const label = scenarioPath(sc).replace(/\.md$/, "");
      if (sc.name.toLowerCase().includes(q) || label.includes(q)) {
        names.push({ id: sc.id, label: sc.name, tone: "biz", where: label });
        continue;
      }
      const text = [sc.goal, ...sc.outcomes.map((c) => c.text)].find((t) => t.toLowerCase().includes(q));
      if (text) contents.push({ id: sc.id, label: sc.name, tone: "biz", snippet: text });
    }
    for (const f of project.features) {
      const label = featurePath(f).replace(/\.md$/, "");
      if (f.name.toLowerCase().includes(q) || label.includes(q)) {
        names.push({ id: f.id, label: f.name, tone: "feat", where: label });
        continue;
      }
      const text = [f.story, ...f.criteria.map((c) => c.text), ...Object.values(f.steps).flat().map((s) => s.text)].find((t) => t.toLowerCase().includes(q));
      if (text) contents.push({ id: f.id, label: f.name, tone: "feat", snippet: text });
    }
  }

  const row = (h: Hit) => (
    <button key={h.id} type="button" className={`sr-row${sel === h.id ? " on" : ""}`} onClick={() => select(h.id)}>
      <span className={`sw tone-${h.tone}`} />
      <span className="sr-text">
        <span className="sr-name">{highlight(h.label, q)}</span>
        {h.where && <span className="sr-where">{highlight(h.where, q)}</span>}
        {h.snippet && <span className="sr-snippet">{highlight(h.snippet, q)}</span>}
      </span>
    </button>
  );

  return (
    <aside className="pane-left side-panel" aria-label="Search">
      <div className="side-head">
        <span>Search</span>
      </div>
      <div className="left-top">
        <label className="search">
          <Icon name="search" size={13} />
          <input ref={input} id="file-search" type="search" placeholder="Names, fields and notes" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the plan" />
        </label>
      </div>
      <div className="search-results">
        {!q && <p className="side-empty">Search every symbol and feature: names, fields such as “PostgreSQL”, and notes such as “MFA”.</p>}
        {q && !names.length && !contents.length && <p className="side-empty">Nothing matches “{query}”.</p>}
        {names.length > 0 && (
          <>
            <h6>Names ({names.length})</h6>
            {names.map(row)}
          </>
        )}
        {contents.length > 0 && (
          <>
            <h6>In fields and notes ({contents.length})</h6>
            {contents.map(row)}
          </>
        )}
      </div>
    </aside>
  );
}
