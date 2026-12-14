import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TYPES } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { nameOf } from "../../model/queries";
import { accessTable, crossings, rolesOf, securityFindings, securityOf, sensitiveStores, type SecPage } from "../../model/security";
import type { Project, Severity } from "../../model/types";
import { useStore } from "../../store/useStore";
import { Icon, type IconName } from "../Icon";
import { Toast } from "../Toast";
import { ChecksPage } from "./ChecksPage";
import { AccessPage, SignInPage } from "./AccessPage";
import { DataPage, KeysPage } from "./DataPage";
import { ChecklistPage, ThreatReportPage, ThreatsPage } from "./ThreatsPage";
import { ThreatDiagram } from "./ThreatDiagram";
import { ZonesPage } from "./ZonesPage";

// The Security section: a page for each part of the security plan, and the checks over all of them. What it shows is
// read from the parts (auth fields, zones, column rules, lines) and from security.md; every change goes back there.

export const PAGES: { id: SecPage; label: string; icon: IconName; says: string }[] = [
  { id: "checks", label: "Checks", icon: "warn", says: "Everything to fix, most serious first" },
  { id: "zones", label: "Trust zones", icon: "canvas", says: "Where each part sits, and what protects the lines between zones" },
  { id: "access", label: "Who can do what", icon: "actor", says: "Each role against each endpoint, from the endpoints' auth" },
  { id: "signin", label: "Sign-in", icon: "identity", says: "How each role gets in, and where callers are checked" },
  { id: "data", label: "Sensitive data", icon: "entity", says: "Personal, secret and payment columns, and how they are kept" },
  { id: "keys", label: "Keys and secrets", icon: "secrets", says: "The keys and passwords the system needs, and where they are kept" },
  { id: "threats", label: "Threats", icon: "policy", says: "What could go wrong (STRIDE), and what stops it" },
  { id: "checklist", label: "Checklist", icon: "task", says: "OWASP ASVS, GDPR or your own items, ticked off" },
];

/** Counts for the side panel, all read from the project at once. */
export function useSecurityStats(p: Project) {
  return useMemo(() => {
    const findings = securityFindings(p);
    const sec = securityOf(p);
    const table = accessTable(p);
    const rows = table.groups.flatMap((g) => g.rows);
    const marked = sensitiveStores(p).reduce((n, s) => n + s.counts.personal + s.counts.secret + s.counts.payment, 0);
    const by = (s: Severity) => findings.open.filter((f) => f.severity === s).length;
    return {
      findings,
      high: by("high"), medium: by("medium"), low: by("low"),
      open: crossings(p).filter((c) => (!c.guard.encrypted || !c.guard.authenticates)).length,
      endpoints: rows.length,
      roles: rolesOf(p).length,
      marked,
      keys: sec.secrets.length,
      threatsOpen: sec.threats.filter((t) => t.status === "open").length,
      done: sec.checklist.filter((c) => c.done).length,
      items: sec.checklist.length,
    };
  }, [p]);
}

/** Side panel: the pages, each with what it counts. */
export function SecuritySidebar() {
  const project = useStore((s) => s.project);
  const aiTools = useStore((s) => s.aiTools);
  const page = useStore((s) => s.secPage);
  const st = useSecurityStats(project);
  const badge: Record<SecPage, { text: string; tone?: string; title: string } | null> = {
    checks: st.findings.open.length ? { text: String(st.findings.open.length), tone: st.high ? "high" : st.medium ? "medium" : "low", title: `${st.high} high, ${st.medium} medium, ${st.low} low` } : { text: "✓", tone: "ok", title: "No open findings from current checks" },
    zones: st.open ? { text: String(st.open), tone: "medium", title: `${st.open} lines between zones say nothing about what protects them` } : null,
    access: st.endpoints ? { text: String(st.endpoints), title: `${st.endpoints} endpoints` } : null,
    signin: st.roles ? { text: String(st.roles), title: `${st.roles} roles` } : null,
    data: st.marked ? { text: String(st.marked), title: `${st.marked} columns marked` } : null,
    keys: st.keys ? { text: String(st.keys), title: `${st.keys} keys listed` } : null,
    threats: st.threatsOpen ? { text: String(st.threatsOpen), tone: "medium", title: `${st.threatsOpen} open` } : null,
    checklist: st.items ? { text: `${st.done}/${st.items}`, title: `${st.done} of ${st.items} done` } : null,
  };
  return (
    <aside className="pane-left side-panel sec-side" aria-label="Security">
      <div className="side-head">
        <span>Security</span>
      </div>
      <p className="side-intro">
        {st.findings.open.length
          ? `${st.findings.open.length} to fix: ${st.high} high, ${st.medium} medium, ${st.low} low.`
          : "No open findings from current checks."}{" "}
        Read from the parts themselves and security.md.
      </p>
      <nav className="sec-nav" aria-label="Security pages">
        {PAGES.map((pg) => {
          const b = badge[pg.id];
          return (
            <button key={pg.id} type="button" className={`sec-nav-row${page === pg.id ? " on" : ""}`} aria-current={page === pg.id ? "page" : undefined} title={pg.says} onClick={() => useStore.getState().setSecPage(pg.id)}>
              <Icon name={pg.icon} size={14} />
              <span className="sec-nav-label">{pg.label}</span>
              {b && (
                <span className={`sec-count${b.tone ? ` sev-${b.tone}` : ""}`} title={b.title}>
                  {b.text}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      <p className="side-foot">
        {aiTools ? "An AI plans the same things: the AI section's prompt and guide cover security too." : "Every change here is written to the parts' own files and security.md."}
      </p>
    </aside>
  );
}

/** The middle of the window in the Security section. */
export function SecurityMain() {
  const page = useStore((s) => s.secPage);
  const threatView = useStore((s) => s.threatView);
  if (page === "zones") return <ZonesPage />;
  if (page === "threats" && threatView === "diagram") return <ThreatDiagram />;
  const Page = { checks: ChecksPage, access: AccessPage, signin: SignInPage, data: DataPage, keys: KeysPage, threats: threatView === "report" ? ThreatReportPage : ThreatsPage, checklist: ChecklistPage }[page];
  return (
    <div className="features-main sec-main">
      <div className="fe-scroll">
        <div className="fe-page sec-page">
          <Page />
        </div>
      </div>
      <Toast />
    </div>
  );
}

/** A page's title and what it is for. */
export function SecHead({ page, children, actions }: { page: SecPage; children?: ReactNode; actions?: ReactNode }) {
  const info = PAGES.find((p) => p.id === page);
  return (
    <header className="sec-head">
      <h1>
        {info && <Icon name={info.icon} size={20} />} {info?.label}
        {actions && <span className="sec-head-actions">{actions}</span>}
      </h1>
      {children && <p>{children}</p>}
    </header>
  );
}

/** The item a check pointed at: brought into view and lit for a moment when its page opens. */
export function useSecFocus(ready = true) {
  const focus = useStore((s) => s.secFocus);
  useEffect(() => {
    if (!focus || !ready) return;
    const el = document.querySelector<HTMLElement>(`[data-sec="${CSS.escape(focus)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("sec-flash");
    const t = setTimeout(() => el.classList.remove("sec-flash"), 1800);
    useStore.setState({ secFocus: null });
    return () => clearTimeout(t);
  }, [focus, ready]);
}

/** A part's or a line's name, which opens it in Explorer. */
export function PartLink({ id, strong = false }: { id: string; strong?: boolean }) {
  const project = useStore((s) => s.project);
  const el = elementById(project, id);
  const rel = el ? undefined : project.relations.find((r) => r.id === id);
  if (!el && !rel) {
    // A shape or a flow drawn on the threat model only has a name there.
    const tm = project.threatModel;
    const shape = tm?.shapes.find((s) => s.id === id);
    const flow = tm?.flows.find((f) => f.id === id);
    const drawn = shape?.name ?? (flow ? `${tm?.shapes.find((s) => s.id === flow.from)?.name ?? nameOf(project, flow.from)} → ${tm?.shapes.find((s) => s.id === flow.to)?.name ?? nameOf(project, flow.to)}` : "");
    if (drawn) return <span className={`sec-part${strong ? " strong" : ""}`} title="Drawn on the threat model only">{drawn}</span>;
    return <span className="sec-gone">{id || "the whole system"}</span>;
  }
  const label = el ? el.name : `${nameOf(project, rel?.from ?? "")} → ${nameOf(project, rel?.to ?? "")}`;
  return (
    <button type="button" className={`sec-part${strong ? " strong" : ""}`} title={`Open ${label} in Explorer`} onClick={() => useStore.getState().showInExplorer(id)}>
      {el && <span className={`sw tone-${TYPES[el.type].tone}`} />}
      {label}
    </button>
  );
}

export const SEVERITY_LABEL: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };

export function SeverityTag({ s }: { s: Severity }) {
  return <span className={`sev-tag sev-${s}`}>{SEVERITY_LABEL[s]}</span>;
}

/** An empty page's message. */
export function SecEmpty({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <div className="sec-empty">
      <Icon name={icon} size={22} />
      <b>{title}</b>
      <p>{children}</p>
    </div>
  );
}

/** The panel beside the trust zones and the threat model: no narrower than this, and the diagram keeps this much. */
const SIDE = { min: 260, max: 760, diagram: 360 };

/** The width of the panel beside a Security diagram, kept within what the window allows. */
export function useSecSideWidth() {
  return useStore((s) => s.secSideWidth);
}

/**
 * The handle on the left edge of the panel beside a Security diagram: drag it to make the panel wider or narrower,
 * double-click it to put it back, or focus it and use the arrow keys.
 */
export function SecSideResizer() {
  const width = useStore((s) => s.secSideWidth);
  const set = useStore((s) => s.setSecSideWidth);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const clamp = (w: number) => {
    const room = (ref.current?.parentElement?.getBoundingClientRect().width ?? window.innerWidth) - SIDE.diagram;
    return Math.round(Math.max(SIDE.min, Math.min(SIDE.max, room, w)));
  };
  // A smaller window keeps room for the diagram.
  useEffect(() => {
    const fit = () => {
      const w = clamp(width);
      if (w !== width) set(w);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  });
  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the panel"
      aria-valuenow={width}
      aria-valuemin={SIDE.min}
      aria-valuemax={SIDE.max}
      tabIndex={0}
      className={`sec-side-resizer${dragging ? " dragging" : ""}`}
      style={{ right: width - 4 }}
      title="Drag to resize. Double-click to reset."
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: width };
        setDragging(true);
        document.body.classList.add("resizing-panels");
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) set(clamp(d.w - (e.clientX - d.x)));
      }}
      onPointerUp={(e) => {
        drag.current = null;
        setDragging(false);
        document.body.classList.remove("resizing-panels");
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onDoubleClick={() => set(clamp(320))}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") set(clamp(width + 20));
        if (e.key === "ArrowRight") set(clamp(width - 20));
      }}
    />
  );
}
