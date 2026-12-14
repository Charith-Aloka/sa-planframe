import { useState } from "react";
import { securityAsk } from "../../model/aiPrompt";
import { elementById } from "../../model/paths";
import { acceptFinding, checkOf, SEC_AREAS, type Finding } from "../../model/security";
import type { Severity } from "../../model/types";
import { threatModelOf } from "../../model/threatModel";
import { reviewOf } from "../../model/threatRules";
import { useEditing, useStore } from "../../store/useStore";
import { askAi } from "../ai/AiMain";
import { Icon } from "../Icon";
import { PAGES, SecEmpty, SecHead, SeverityTag, useSecurityStats } from "./Security";

const RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

/** Every security finding, most serious first, grouped by what it is about, with the way to fix or accept each. */
export function ChecksPage() {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const st = useSecurityStats(project);
  const [only, setOnly] = useState<Severity | "all">("all");
  const shown = st.findings.open.filter((f) => only === "all" || f.severity === only);
  const { accepted } = st.findings;
  const coverage = reviewOf(project, threatModelOf(project)).find((r) => r.id === "assessed")!;
  const aiTools = useStore((s) => s.aiTools);
  // With a coding agent, a security review is its planning job.
  const askAiNow = () => askAi(securityAsk());
  return (
    <>
      <SecHead
        page="checks"
        actions={
          aiTools && st.findings.open.length > 0 && (
            <button type="button" className="btn small ghost" onClick={askAiNow} title="Write the prompt for a security review, with these findings in it">
              <Icon name="sparkle" size={12} /> Ask AI to fix these
            </button>
          )
        }
      >
        Read from the plan: each endpoint's auth, how each role signs in, the trust zones and what protects the lines between them, the
        columns marked as sensitive, the keys and the threats. These are design checks; implementation is not verified.
      </SecHead>
      <p className="fe-help">Review coverage: {coverage.detail}. {coverage.ok ? "Review threat coverage on the Threats page." : "Restore hidden targets or explicitly exclude them with a reason on the Threats page."}</p>
      <div className="sec-bar">
        <div className="seg" role="radiogroup" aria-label="Show">
          {(["all", "high", "medium", "low"] as const).map((s) => {
            const n = s === "all" ? st.findings.open.length : st[s];
            return (
              <button key={s} type="button" role="radio" aria-checked={only === s} className={only === s ? "on" : ""} onClick={() => setOnly(s)}>
                {s === "all" ? "All" : s[0].toUpperCase() + s.slice(1)} <span className="cnt">{n}</span>
              </button>
            );
          })}
        </div>
      </div>
      {!st.findings.open.length ? (
        <SecEmpty icon="check" title="No open findings from current checks">
          Results depend on the detail in this plan. Review missing coverage and verify controls in the implementation before relying on them.
        </SecEmpty>
      ) : !shown.length ? (
        <p className="muted-text">No {only} findings.</p>
      ) : (
        // Areas with the most serious findings first; within an area, most serious first.
        SEC_AREAS.map((a) => ({ a, list: shown.filter((f) => f.area === a.id) }))
          .filter((g) => g.list.length)
          .sort((x, y) => RANK[x.list[0].severity] - RANK[y.list[0].severity])
          .map(({ a, list }) => {
          return (
            <section key={a.id} className="sec-group" aria-label={a.label}>
              <h3>
                {a.label} <span className="fe-count">{list.length}</span>
              </h3>
              {/* Findings of one kind come together: a few one by one, many as one group to open. */}
              {byKind(list).map((k) => (k.list.length >= 3 ? <KindGroup key={k.kind} kind={k.kind} list={k.list} /> : k.list.map((f) => <FindingCard key={f.key} f={f} />)))}
            </section>
          );
        })
      )}
      {accepted.length > 0 && (
        <details className="sec-accepted">
          <summary>
            Accepted, with a reason <span className="cnt">{accepted.length}</span>
          </summary>
          {accepted.map((f) => (
            <div key={f.key} className="sec-find is-accepted" data-sec={f.key}>
              <SeverityTag s={f.severity} />
              <div className="sec-find-body">
                <p className="sec-find-text">{f.text}</p>
                <label className="sec-why">
                  <Icon name="check" size={12} />
                  <input
                    className="crit-text"
                    value={f.why}
                    readOnly={!editing}
                    placeholder={editing ? "Why it is fine as it is" : "No reason written."}
                    aria-label="Why it is accepted"
                    onChange={(e) => useStore.getState().editSecurity((sec) => { const a = sec.accepted.find((x) => x.key === f.key); if (a) a.why = e.target.value; }, `why:${f.key}`)}
                  />
                </label>
              </div>
              <button
                type="button"
                className="btn small ghost edit-only"
                onClick={() => useStore.getState().editSecurity((sec) => { sec.accepted = sec.accepted.filter((x) => x.key !== f.key); }, "", "The finding is back on the list.")}
              >
                <Icon name="undo" size={12} /> Undo accept
              </button>
            </div>
          ))}
        </details>
      )}
      <section className="fe-section sec-notes">
        <h3>Notes</h3>
        <p className="fe-help">Anything else about security the team and the AI should know: who reviews what, decisions, what is left for later. Kept in security.md.</p>
        <textarea
          className="story"
          rows={4}
          value={project.security?.notes ?? ""}
          readOnly={!editing}
          placeholder={editing ? "e.g. A penetration test before launch. Staff accounts are reviewed every quarter." : "No notes."}
          aria-label="Security notes"
          onChange={(e) => useStore.getState().editSecurity((sec) => { sec.notes = e.target.value; }, "notes")}
        />
      </section>
    </>
  );
}

/** What a check finds, said for a group of its findings. */
const KIND_LABEL: Record<string, string> = {
  crossing: "Connections missing documented encryption or sender authentication",
  "auth-missing": "Endpoints with no auth written",
  "auth-public": "Changes anyone may make",
  "role-denied": "Features whose roles may not call an endpoint they need",
  "admin-no-mfa": "Admins who sign in without MFA",
  "signin-missing": "Roles that do not say how they sign in",
  "bypass-gateway": "Apps that call a service past the gateway",
  "no-auth-check": "Ways in that do not check the caller",
  "no-rate-limit": "Ways in with no rate limit",
  "no-waf": "Ways in with no firewall in front",
  "db-exposed": "Databases reached from outside the backend",
  "zone-exposed": "Data kept outside the private zone",
  "store-direct": "Stores reached straight from outside",
  "data-unencrypted": "Databases with sensitive data and no encryption",
  "data-unmarked": "Columns that look sensitive but are not marked",
  "secret-column": "Secrets kept as they are",
  "payment-column": "Card numbers or CVVs kept",
  "keys-missing": "Lines that need a key with none listed",
  "secret-place": "Keys kept in code, config files or nowhere said",
  "secret-rotation": "Keys that are never changed",
  "secret-unused": "Keys no part uses",
  "threat-open": "Open threats",
  "threat-target": "Threats whose targets were removed",
  "threat-acceptance": "Accepted threats without a reason",
};

/** Findings grouped by their check, in the order they come (most serious first). */
function byKind(list: Finding[]): { kind: string; list: Finding[] }[] {
  const out: { kind: string; list: Finding[] }[] = [];
  for (const f of list) {
    const kind = checkOf(f.key);
    const at = out.find((g) => g.kind === kind);
    if (at) at.list.push(f);
    else out.push({ kind, list: [f] });
  }
  return out;
}

/** Many findings of one check as one row that opens: what they are, how many, and where to fix them. */
function KindGroup({ kind, list }: { kind: string; list: Finding[] }) {
  const [open, setOpen] = useState(false);
  const worst = list.reduce((w, f) => (RANK[f.severity] < RANK[w] ? f.severity : w), list[0].severity);
  const page = PAGES.find((p) => p.id === list[0].page);
  return (
    <div className={`sec-kind sev-line-${worst}${open ? " open" : ""}`}>
      <div className="sec-kind-head">
        <button type="button" className="sec-kind-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="caret" size={12} />
          <SeverityTag s={worst} />
          <span className="sec-kind-label">{KIND_LABEL[kind] ?? list[0].text}</span>
          <span className="sec-kind-n">{list.length}</span>
        </button>
        {page && (
          <button type="button" className="btn small soft" onClick={() => useStore.getState().setSecPage(list[0].page, list[0].focus)} title={page.says}>
            Fix on {page.label}
          </button>
        )}
      </div>
      {!open && <p className="sec-kind-fix">{list[0].fix}</p>}
      {open && (
        <div className="sec-kind-list">
          {list.map((f) => (
            <FindingCard key={f.key} f={f} inGroup />
          ))}
        </div>
      )}
    </div>
  );
}

function FindingCard({ f, inGroup = false }: { f: Finding; inGroup?: boolean }) {
  const project = useStore((s) => s.project);
  const editing = useEditing();
  const [why, setWhy] = useState<string | null>(null);
  const page = PAGES.find((p) => p.id === f.page);
  const where = !!elementById(project, f.target) || project.relations.some((r) => r.id === f.target);
  const accept = () => {
    useStore.getState().editSecurity((sec) => acceptFinding(sec, f.key, (why ?? "").trim()), "", "Accepted. It is kept in security.md with the reason.");
    setWhy(null);
  };
  return (
    <div className={`sec-find sev-line-${f.severity}${inGroup ? " in-group" : ""}`} data-sec={f.key}>
      <SeverityTag s={f.severity} />
      <div className="sec-find-body">
        <p className="sec-find-text">{f.text}</p>
        {!inGroup && <p className="sec-find-fix">{f.fix}</p>}
        {why !== null && (
          <div className="sec-accept">
            <input
              className="crit-text"
              autoFocus
              value={why}
              placeholder="Why it is fine as it is, e.g. internal tool behind the company VPN"
              aria-label="Why it is fine"
              onChange={(e) => setWhy(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && why.trim()) accept();
                if (e.key === "Escape") setWhy(null);
              }}
            />
            <button type="button" className="btn small primary" disabled={!why.trim()} onClick={accept}>
              Accept
            </button>
            <button type="button" className="btn small ghost" onClick={() => setWhy(null)}>
              Cancel
            </button>
          </div>
        )}
      <div className="sec-find-actions">
        {page && (
          <button type="button" className="btn small soft" onClick={() => useStore.getState().setSecPage(f.page, f.focus)} title={page.says}>
            Fix on {page.label}
          </button>
        )}
        {where && (
          <button type="button" className="btn small ghost" onClick={() => useStore.getState().showInExplorer(f.target)} title="Open it in Explorer">
            <Icon name="files" size={12} /> Explorer
          </button>
        )}
        {editing && why === null && (
          <button type="button" className="link-btn sec-accept-btn" onClick={() => setWhy("")} title="Keep it as it is, with a reason">
            Accept…
          </button>
        )}
      </div>
      </div>
    </div>
  );
}
