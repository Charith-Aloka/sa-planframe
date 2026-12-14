import { useMemo, useState } from "react";
import { threatAsk } from "../../model/aiPrompt";
import { TYPES } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { nameOf } from "../../model/queries";
import { addCheckItem, addStandard, addThreat, itemFindings, securityFindings } from "../../model/security";
import { SEVERITIES, STANDARDS, STRIDE } from "../../model/securityLists";
import { threatModelOf, type ThreatModel } from "../../model/threatModel";
import { threatReport } from "../../model/threatReport";
import { analysedIds, reviewOf, threatsFor, threatsToGenerate } from "../../model/threatRules";
import type { CheckItem, Severity, Stride, Threat, ThreatStatus } from "../../model/types";
import { useEditing, useStore, type ThreatView } from "../../store/useStore";
import { askAi } from "../ai/AiMain";
import { Icon, type IconName } from "../Icon";
import { MarkdownView } from "../right/MarkdownView";
import { PartLink, SecEmpty, SecHead, useSecFocus } from "./Security";
import { short } from "../ConfirmDelete";

/** What a threat can be about: the elements and data flows of the threat model, then the other parts of the plan. */
export function useThreatTargets() {
  const project = useStore((s) => s.project);
  return useMemo(() => {
    const m = threatModelOf(project);
    const drawn = new Set(m.nodes.map((n) => n.id));
    return [
      ...m.nodes.map((n) => ({ id: n.id, label: `${n.name} · ${n.el ? TYPES[n.el.type].label : "drawn on the threat model"}` })),
      ...m.flows.map((f) => ({ id: f.id, label: m.nameOf(f.id) })),
      ...project.elements.filter((e) => !e.parent && !drawn.has(e.id) && e.type !== "note").map((e) => ({ id: e.id, label: `${e.name} · ${TYPES[e.type].label}` })),
    ];
  }, [project]);
}

const STATUS: { id: ThreatStatus; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "handled", label: "Handled" },
  { id: "accepted", label: "Accepted" },
];

const VIEWS: { id: ThreatView; label: string; icon: IconName; says: string }[] = [
  { id: "diagram", label: "Diagram", icon: "canvas", says: "The threat model drawn: elements, data flows and trust boundaries" },
  { id: "list", label: "Threats", icon: "policy", says: "Every threat, with what stops it, and the review" },
  { id: "report", label: "Report", icon: "document", says: "The whole threat model as a document, to copy or save" },
];

/** Diagram, Threats or Report: the three views of the threat model. */
export function ThreatTabs() {
  const view = useStore((s) => s.threatView);
  return (
    <span className="seg tm-tabs" role="tablist" aria-label="Threat model">
      {VIEWS.map((v) => (
        <button key={v.id} type="button" role="tab" aria-selected={view === v.id} className={view === v.id ? "on" : ""} title={v.says} onClick={() => useStore.getState().setThreatView(v.id)}>
          <Icon name={v.icon} size={12} /> {v.label}
        </button>
      ))}
    </span>
  );
}

/** Generate threats for the whole model: asks first, with how many for what. */
export function generateThreats(m: ThreatModel) {
  const list = threatsToGenerate(m);
  const n = list.reduce((s, x) => s + x.threats.length, 0);
  if (!n) return useStore.getState().showToast("Every element and every flow across a trust boundary has its usual threats already.");
  useStore.getState().askFirst({
    title: `Add ${n} threat${n === 1 ? "" : "s"}?`,
    intro: `STRIDE for each element and each flow across a trust boundary that does not list them yet. All start open for review:`,
    details: list.map((x) => `${m.nameOf(x.on)}: ${x.threats.length}`),
    note: "Keep the ones that apply, and mark the others Accepted with why. One Undo takes them all back.",
    confirm: "Add them",
    icon: "sparkle",
    safe: true,
    run: () => useStore.getState().editSecurity((sec) => list.forEach((x) => x.threats.forEach((t) => addThreat(sec, t))), "", `Added ${n} threats. Keep the ones that apply.`),
  });
}

/**
 * The analysis: what could go wrong with each element and data flow (STRIDE), how bad it is, what stops it and
 * whether that is built; with the four questions of threat modeling answered at the top.
 */
export function ThreatsPage() {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const aiTools = useStore((s) => s.aiTools);
  const threats = project.security?.threats ?? [];
  const m = useMemo(() => threatModelOf(project), [project]);
  const targets = useThreatTargets();
  const [status, setStatus] = useState<ThreatStatus | "all">("all");
  const [severity, setSeverity] = useState<Severity | "all">("all");
  const [stride, setStride] = useState<Stride | "all">("all");
  const [find, setFind] = useState("");
  const [by, setBy] = useState<"about" | "stride">("about");
  useSecFocus(threats.length > 0);
  const q = find.trim().toLowerCase();
  const shown = threats.filter(
    (t) =>
      (status === "all" || t.status === status) &&
      (severity === "all" || t.severity === severity) &&
      (stride === "all" || t.stride === stride) &&
      (!q || `${t.id} ${t.threat} ${t.mitigation} ${t.on ? m.nameOf(t.on) : ""}`.toLowerCase().includes(q)),
  );
  // Grouped by what they are about (in the diagram's order, the whole system last), or by kind of threat.
  const order = [...m.nodes.map((n) => n.id), ...m.flows.map((f) => f.id)];
  const groupOf = (t: Threat) => (by === "stride" ? t.stride : (m.flows.find((f) => f.rels.some((r) => r.id === t.on))?.id ?? t.on));
  const rank = (g: string) => (g ? order.indexOf(g) + 1 || 9999 : 99999);
  const groups = [...new Set(shown.map(groupOf))].sort((a, b) =>
    by === "stride" ? STRIDE.findIndex((s) => s.id === a) - STRIDE.findIndex((s) => s.id === b) : rank(a) - rank(b),
  );
  const suggest = (id: string) => {
    const list = threatsFor(m, id);
    if (!list.length) return useStore.getState().showToast(`No more usual threats for ${m.nameOf(id)}: they are all listed.`);
    useStore.getState().editSecurity((sec) => list.forEach((t) => addThreat(sec, t)), "", `Added ${list.length} threat${list.length === 1 ? "" : "s"} for ${m.nameOf(id)}. Keep the ones that apply.`);
  };
  return (
    <>
      <SecHead page="threats" actions={<ThreatTabs />}>
        What could go wrong with each element and data flow of the threat model (STRIDE), how bad it would be, and what stops it. Generate threats
        lists the usual ones from the diagram and its facts; keep those that apply. Kept in security.md.
      </SecHead>
      <Questions m={m} />
      <div className="sec-bar th-filters">
        <div className="seg" role="radiogroup" aria-label="Status">
          {[{ id: "all" as const, label: "All" }, ...STATUS].map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={status === s.id} className={status === s.id ? "on" : ""} onClick={() => setStatus(s.id)}>
              {s.label} <span className="cnt">{s.id === "all" ? threats.length : threats.filter((t) => t.status === s.id).length}</span>
            </button>
          ))}
        </div>
        <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity | "all")} aria-label="Show the severity">
          <option value="all">Any severity</option>
          {SEVERITIES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label} ({threats.filter((t) => t.severity === s.id).length})
            </option>
          ))}
        </select>
        <select value={stride} onChange={(e) => setStride(e.target.value as Stride | "all")} aria-label="Show the kind">
          <option value="all">Any kind</option>
          {STRIDE.map((s) => (
            <option key={s.id} value={s.id}>
              {s.letter} · {s.label} ({threats.filter((t) => t.stride === s.id).length})
            </option>
          ))}
        </select>
        <input className="crit-text th-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a threat…" aria-label="Find a threat" />
        <select value={by} onChange={(e) => setBy(e.target.value as "about" | "stride")} aria-label="Group by">
          <option value="about">By element and flow</option>
          <option value="stride">By kind (STRIDE)</option>
        </select>
        {(editing || aiTools) && (
          <span className="th-suggest">
            {editing && (
              <button type="button" className="btn small soft" onClick={() => generateThreats(m)} title="STRIDE for every element and every flow across a trust boundary">
                <Icon name="sparkle" size={12} /> Generate threats
              </button>
            )}
            {aiTools && (
              <button type="button" className="btn small ghost" onClick={() => askAi(threatAsk())} title="Write the prompt for an AI to write the threats that are real for this system, with what stops each">
                <Icon name="sparkle" size={12} /> Ask AI
              </button>
            )}
            {editing && (
              <button type="button" className="btn small ghost" onClick={() => useStore.getState().editSecurity((sec) => { addThreat(sec, {}); }, "", "Added a threat. Say what it is about, what could go wrong and what stops it.")}>
                <Icon name="plus" size={12} /> Add one
              </button>
            )}
          </span>
        )}
      </div>
      {!threats.length ? (
        <SecEmpty icon="policy" title="No threats listed yet">
          Generate threats lists STRIDE threats for every element and every flow across a trust boundary of the diagram. They start open; documented controls still need review and verification. Or open the Diagram, click an element and suggest threats for it.
        </SecEmpty>
      ) : !shown.length ? (
        <p className="muted-text">None match.</p>
      ) : (
        groups.map((g) => {
          const kind = by === "stride" ? STRIDE.find((s) => s.id === g) : undefined;
          const drawn = !!m.node(g) || !!m.flow(g);
          const planned = !!elementById(project, g) || project.relations.some((r) => r.id === g);
          return (
            <section key={g || "system"} className="th-group">
              <h3>
                {kind ? (
                  <>
                    <span className={`stride-l st-${kind.id}`}>{kind.letter}</span> {kind.label}
                  </>
                ) : g ? (
                  planned ? <PartLink id={g} strong /> : <span className="sec-part strong">{m.nameOf(g)}</span>
                ) : (
                  "The whole system"
                )}
                {editing && !kind && g && drawn && (
                  <button type="button" className="link-btn" onClick={() => suggest(g)}>
                    <Icon name="sparkle" size={12} /> Suggest more
                  </button>
                )}
              </h3>
              {shown
                .filter((t) => groupOf(t) === g)
                .map((t) => (
                  <ThreatCard key={t.id} t={t} targets={targets} />
                ))}
            </section>
          );
        })
      )}
    </>
  );
}

/** The four questions of threat modeling, each answered from the model, with what to do next. */
function Questions({ m }: { m: ThreatModel }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const threats = project.security?.threats ?? [];
  const review = reviewOf(project, m);
  const ids = analysedIds(m);
  const bare = ids.filter((id) => !m.threats(id).length);
  const open = threats.filter((t) => t.status === "open");
  const high = open.filter((t) => t.severity === "high").length;
  const good = review.filter((r) => r.ok).length;
  const crossing = m.flows.filter((f) => m.crossing(f).crosses).length;
  const go = (v: ThreatView) => useStore.getState().setThreatView(v);
  return (
    <ol className="tm-questions">
      <li>
        <b>What are we working on?</b>
        <span>
          {m.nodes.length} elements, {m.flows.length} data flows ({crossing} across a boundary), {m.boundaries.length} trust boundaries.
        </span>
        <button type="button" className="link-btn" onClick={() => go("diagram")}>
          Open the diagram
        </button>
      </li>
      <li>
        <b>What can go wrong?</b>
        <span>
          {threats.length} threats listed
          {bare.length ? `; ${bare.length} of the ${ids.length} elements and crossing flows have none yet` : ", and every element and crossing flow has some"}.
        </span>
        {bare.length > 0 && editing && (
          <button type="button" className="link-btn" onClick={() => generateThreats(m)}>
            Generate threats
          </button>
        )}
      </li>
      <li>
        <b>What are we going to do about it?</b>
        <span>
          {open.length} open{high ? ` (${high} high)` : ""}, {threats.filter((t) => t.status === "handled").length} handled,{" "}
          {threats.filter((t) => t.status === "accepted").length} accepted.
        </span>
      </li>
      <li className={good === review.length ? "ok" : ""}>
        <b>Did we do a good job?</b>
        <span>
          {good} of {review.length} review checks met.
        </span>
        <details>
          <summary>The checks</summary>
          <ul className="tm-review">
            {review.map((r) => (
              <li key={r.id} className={r.ok ? "ok" : "no"}>
                <Icon name={r.ok ? "check" : "warn"} size={12} />
                <span>
                  {r.text} <em>{r.detail}</em>
                </span>
              </li>
            ))}
          </ul>
        </details>
      </li>
    </ol>
  );
}

/** The threat model as a document, to read, copy or save as Markdown. */
export function ThreatReportPage() {
  const project = useStore((s) => s.project);
  const m = useMemo(() => threatModelOf(project), [project]);
  const today = new Date().toISOString().slice(0, 10);
  const text = useMemo(() => threatReport(project, m, today), [project, m, today]);
  const copy = () =>
    navigator.clipboard
      .writeText(text)
      .then(() => useStore.getState().showToast("Copied the report as Markdown."))
      .catch(() => useStore.getState().showToast("The browser did not allow copying. Use Save instead."));
  const saveFile = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    a.download = `${project.name.replace(/[^\w-]+/g, "-").toLowerCase() || "project"}-threat-model.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <>
      <SecHead page="threats" actions={<ThreatTabs />}>
        The whole threat model as a document: what is built, its trust boundaries, elements and flows with their facts, every threat with what stops it,
        and what is still open. For a review, or to keep with a release.
      </SecHead>
      <div className="sec-bar">
        <button type="button" className="btn small soft" onClick={copy}>
          <Icon name="copy" size={12} /> Copy as Markdown
        </button>
        <button type="button" className="btn small ghost" onClick={saveFile}>
          <Icon name="download" size={12} /> Save as .md
        </button>
        <span className="muted-text">Save the diagram as a picture from the Diagram tab (Image) to put beside it.</span>
      </div>
      <div className="tm-report">
        <MarkdownView text={text} className="doc-md" maxLines={5000} />
      </div>
    </>
  );
}

export function ThreatCard({ t, targets }: { t: Threat; targets: { id: string; label: string }[] }) {
  const editing = useEditing();
  const project = useStore((s) => s.project);
  const other = t.on && !targets.some((x) => x.id === t.on);
  const set = (patch: Partial<Threat>) =>
    useStore.getState().editSecurity((sec) => {
      const x = sec.threats.find((y) => y.id === t.id);
      if (x) Object.assign(x, patch);
    }, `thr:${t.id}:${Object.keys(patch).join()}`);
  const stride = STRIDE.find((s) => s.id === t.stride);
  return (
    <div className={`th-card status-${t.status} sev-line-${t.severity}`} data-sec={t.id}>
      <div className="th-top">
        <span className={`stride-l st-${t.stride}`} title={stride?.says}>
          {stride?.letter}
        </span>
        <select value={t.stride} disabled={!editing} onChange={(e) => set({ stride: e.target.value as Threat["stride"] })} aria-label="Kind of threat">
          {STRIDE.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <select className={`sev-sel sev-${t.severity}`} value={t.severity} disabled={!editing} onChange={(e) => set({ severity: e.target.value as Threat["severity"] })} aria-label="How bad">
          {SEVERITIES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <span className="seg th-status" role="radiogroup" aria-label="Status">
          {STATUS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={t.status === s.id} className={t.status === s.id ? "on" : ""} disabled={!editing} onClick={() => set({ status: s.id })}>
              {s.label}
            </button>
          ))}
        </span>
        <span className="fid">{t.id}</span>
        {editing && (
          <button
            type="button"
            className="icon-btn"
            title="Delete this threat"
            aria-label="Delete this threat"
            onClick={() =>
              useStore.getState().askFirst({
                title: `Delete the threat ${t.id}?`,
                intro: "What is written about it goes with it:",
                details: [t.threat.trim() && `the threat: ${short(t.threat)}`, t.mitigation.trim() && `what stops it: ${short(t.mitigation)}`, t.acceptanceReason?.trim() && "its acceptance reason", t.removedTarget && `its removed target: ${t.removedTarget}`, t.status !== "open" && `its ${t.status} review status`].filter((x): x is string => !!x),
                run: () => useStore.getState().editSecurity((sec) => { sec.threats = sec.threats.filter((x) => x.id !== t.id); }, "", `Deleted ${t.id}.`),
              })
            }
          >
            <Icon name="trash" size={13} />
          </button>
        )}
      </div>
      <label className="th-field">
        <span>About</span>
        <select value={t.on} disabled={!editing} onChange={(e) => set({ on: e.target.value, removedTarget: undefined })} aria-label="What it is about">
          <option value="">The whole system</option>
          {other && <option value={t.on}>{nameOf(project, t.on)}</option>}
          {targets.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      {t.removedTarget && <p className="muted-text">Previous target {t.removedTarget} was removed. Reassign this threat.{editing && <> Or <button type="button" className="link-btn" onClick={() => set({ removedTarget: undefined })}>keep it for the whole system</button>.</>}</p>}
      <label className="th-field">
        <span>Threat</span>
        <input className="crit-text" value={t.threat} readOnly={!editing} placeholder="What could go wrong" aria-label="Threat" onChange={(e) => set({ threat: e.target.value })} />
      </label>
      <label className="th-field">
        <span>Mitigation</span>
        <input
          className="crit-text"
          value={t.mitigation}
          readOnly={!editing}
          placeholder="What stops it"
          aria-label="Mitigation"
          onChange={(e) => set({ mitigation: e.target.value })}
        />
      </label>
      {t.status === "accepted" && <label className="th-field">
        <span>Why accepted</span>
        <input className="crit-text" value={t.acceptanceReason ?? t.mitigation} readOnly={!editing} placeholder="Explain why this risk is accepted" aria-label="Acceptance reason" onChange={(e) => set({ acceptanceReason: e.target.value })} />
      </label>}
      {t.status === "accepted" && !(t.acceptanceReason ?? t.mitigation).trim() && <p className="muted-text">Acceptance needs a reason and remains flagged in Checks.</p>}
    </div>
  );
}

/** OWASP ASVS, GDPR or the team's own items, ticked off, each with a note and the parts it is about. */
export function ChecklistPage() {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const items = project.security?.checklist ?? [];
  const findings = useMemo(() => securityFindings(project).open, [project]);
  useSecFocus(items.length > 0);
  const done = items.filter((c) => c.done).length;
  const standards = [...new Set(items.map((c) => c.standard))];
  const addStd = (id: string, label: string) =>
    useStore.getState().editSecurity((sec) => { addStandard(sec, id); }, "", `Added the ${label} checklist.`);
  return (
    <>
      <SecHead
        page="checklist"
        actions={
          items.length > 0 && (
            <span className="cl-progress" title={`${done} of ${items.length} done`}>
              <i style={{ width: `${Math.round((done / items.length) * 100)}%` }} />
              <b>
                {done}/{items.length}
              </b>
            </span>
          )
        }
      >
        Record manual completion with a note on how. The supplied ASVS and GDPR lists are starter summaries, not full standards or compliance verification.
        Related open findings still need review even when an item is ticked. Kept in security.md.
      </SecHead>
      {editing && (
        <div className="sec-bar">
          {STANDARDS.map((s) => {
            const missing = s.items.filter((i) => !items.some((c) => c.standard === s.label && c.text.toLowerCase() === i.text.toLowerCase())).length;
            return (
              <button key={s.id} type="button" className="btn small ghost" disabled={!missing} title={s.says} onClick={() => addStd(s.id, s.label)}>
                <Icon name="plus" size={12} /> {missing ? `Add ${s.label} (${missing})` : `${s.label} added`}
              </button>
            );
          })}
          <button type="button" className="btn small ghost" onClick={() => useStore.getState().editSecurity((sec) => { addCheckItem(sec, { standard: "Our own" }); }, "", "Added an item. Write what to check.")}>
            <Icon name="plus" size={12} /> Add your own
          </button>
        </div>
      )}
      {!items.length ? (
        <SecEmpty icon="task" title="No checklist yet">
          Add OWASP ASVS for the web and API basics, GDPR if the system keeps personal data of people in the EU, or write your own items.
        </SecEmpty>
      ) : (
        standards.map((std) => {
          const list = items.filter((c) => c.standard === std);
          return (
            <section key={std || "none"} className="cl-group">
              <h3>
                {std || "Other"} <span className="fe-count">{list.filter((c) => c.done).length}/{list.length}</span>
              </h3>
              <ul className="cl-list">
                {list.map((c) => (
                  <Item key={c.id} c={c} related={itemFindings(c, findings).length} />
                ))}
              </ul>
            </section>
          );
        })
      )}
    </>
  );
}

function Item({ c, related }: { c: CheckItem; related: number }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const set = (patch: Partial<CheckItem>) =>
    useStore.getState().editSecurity((sec) => {
      const x = sec.checklist.find((y) => y.id === c.id);
      if (x) Object.assign(x, patch);
    }, `chk:${c.id}:${Object.keys(patch).join()}`);
  const parts = project.elements.filter((e) => !e.parent && e.type !== "note" && !c.links.includes(e.id));
  return (
    <li className={`cl-item${c.done ? " done" : ""}`} data-sec={c.id}>
      <input type="checkbox" checked={c.done} disabled={!editing} onChange={(e) => set({ done: e.target.checked })} aria-label={`Done: ${c.text}`} />
      <div className="cl-body">
        <input className="crit-text cl-text" value={c.text} readOnly={!editing} placeholder="What to check" aria-label="Item" onChange={(e) => set({ text: e.target.value })} />
        <div className="cl-row">
        <input className="crit-text cl-note" value={c.note} readOnly={!editing} placeholder={editing ? "How it is done, or why not yet" : ""} aria-label="Note" onChange={(e) => set({ note: e.target.value })} />
        <div className="cl-links">
          {c.links.map((id) => (
            <span key={id} className="touch">
              <PartLink id={id} />
              {editing && (
                <button type="button" className="icon-btn" aria-label={`Take ${elementById(project, id)?.name ?? id} off`} onClick={() => set({ links: c.links.filter((x) => x !== id) })}>
                  <Icon name="x" size={11} />
                </button>
              )}
            </span>
          ))}
          {editing && (
            <select className="kp-add" value="" aria-label="Link a part" onChange={(e) => e.target.value && set({ links: [...c.links, e.target.value] })}>
              <option value="">+ Part</option>
              {parts.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          )}
          {related > 0 && (
            <button type="button" className="cl-related" onClick={() => useStore.getState().setSecPage("checks")} title="Open the checks">
              <Icon name="warn" size={11} /> {c.done ? "Marked done but " : ""}{related} open finding{related === 1 ? "" : "s"}
            </button>
          )}
        </div>
        </div>
      </div>
      {editing && (
        <button
          type="button"
          className="icon-btn"
          title="Remove this item"
          aria-label="Remove this item"
          onClick={() =>
            useStore.getState().askFirst({
              title: "Remove this checklist item?",
              intro: "What is written about it goes with it:",
              details: [
                c.text.trim() && `the item: ${short(c.text)}`,
                c.done && "it is ticked as done",
                c.note.trim() && `note: ${short(c.note)}`,
                c.links.length > 0 && `${c.links.length} part${c.links.length === 1 ? "" : "s"} it is about`,
              ].filter((x): x is string => !!x),
              confirm: "Remove",
              run: () => useStore.getState().editSecurity((sec) => { sec.checklist = sec.checklist.filter((x) => x.id !== c.id); }, "", "Removed the item."),
            })
          }
        >
          <Icon name="trash" size={13} />
        </button>
      )}
    </li>
  );
}
