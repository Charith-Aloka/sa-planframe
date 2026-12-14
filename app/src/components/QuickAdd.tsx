import { useEffect, useMemo, useRef, useState } from "react";
import { TYPES } from "../model/catalog";
import { isFlowStep } from "../model/flowchart";
import { elementById } from "../model/paths";
import type { ElementType } from "../model/types";
import { useStore, type Side } from "../store/useStore";
import { Icon } from "./Icon";

// Adding the next box of a diagram in one move: the "+" beside a box, or a line dropped on empty space, opens this
// menu with the boxes that usually come next, and a box to find any other. The new box is placed and joined.

/** What usually comes after a part (going out of it) or before it (coming into it). */
const NEXT: Partial<Record<ElementType, { out: ElementType[]; in: ElementType[] }>> = {
  actor: { out: ["frontend", "mobile", "desktop", "cli", "kiosk", "extension"], in: [] },
  frontend: { out: ["gateway", "service", "identity", "cdn", "realtime", "analytics"], in: ["actor", "cdn", "realtime"] },
  mobile: { out: ["gateway", "service", "identity", "realtime", "analytics"], in: ["actor", "notification", "realtime"] },
  desktop: { out: ["gateway", "service", "identity"], in: ["actor"] },
  kiosk: { out: ["gateway", "service", "device", "identity"], in: ["actor"] },
  extension: { out: ["gateway", "service", "identity"], in: ["actor"] },
  gateway: { out: ["service", "server", "function", "identity"], in: ["frontend", "mobile", "waf", "cdn"] },
  loadbalancer: { out: ["service", "server", "container"], in: ["frontend", "waf", "cdn"] },
  cdn: { out: ["frontend", "gateway", "storage"], in: ["actor", "frontend"] },
  waf: { out: ["gateway", "loadbalancer"], in: ["frontend", "mobile"] },
  service: { out: ["database", "cache", "queue", "external", "notification", "service", "storage", "searchindex"], in: ["gateway", "frontend", "worker", "queue"] },
  server: { out: ["database", "cache", "queue", "external", "notification", "storage"], in: ["gateway", "frontend", "loadbalancer"] },
  function: { out: ["database", "queue", "external", "storage", "notification"], in: ["gateway", "queue", "topic"] },
  worker: { out: ["database", "queue", "external", "storage", "notification"], in: ["queue", "topic", "job"] },
  job: { out: ["worker", "database", "queue", "external"], in: [] },
  workflow: { out: ["service", "function", "database", "queue", "notification", "external"], in: ["service", "endpoint", "queue", "job"] },
  queue: { out: ["worker", "service", "function"], in: ["service", "server"] },
  topic: { out: ["worker", "service", "function"], in: ["service", "server"] },
  notification: { out: ["external", "actor", "mobile"], in: ["service", "server", "worker", "workflow"] },
  realtime: { out: ["frontend", "mobile", "desktop"], in: ["service", "server"] },
  database: { out: ["warehouse", "report"], in: ["service", "server", "worker"] },
  cache: { out: [], in: ["service", "server"] },
  external: { out: ["service", "webhook"], in: ["service", "server", "worker"] },
  identity: { out: ["external", "database"], in: ["frontend", "gateway", "service"] },
  agent: { out: ["mlmodel", "aitool", "knowledge", "mcp"], in: ["frontend", "service", "actor"] },
  mcp: { out: ["service", "database", "external", "endpoint"], in: ["agent", "mlmodel"] },
  knowledge: { out: ["vector", "searchindex"], in: ["agent", "pipeline"] },
  mlmodel: { out: [], in: ["service", "agent", "evaluation"] },
  repo: { out: ["cicd", "test"], in: ["team"] },
  cicd: { out: ["environment", "hosting", "cluster", "registry"], in: ["repo"] },
  iac: { out: ["cluster", "hosting", "network", "database"], in: ["cicd", "repo"] },
  test: { out: ["service", "frontend", "endpoint"], in: ["cicd"] },
  hosting: { out: [], in: ["cicd", "iac"] },
  task: { out: ["task", "decision", "inputoutput", "subprocess", "document", "startend"], in: ["task", "decision", "startend", "timer", "inputoutput"] },
  decision: { out: ["task", "subprocess", "inputoutput", "startend", "connector", "decision"], in: ["task", "inputoutput", "manualinput"] },
  startend: { out: ["task", "inputoutput", "manualinput", "decision", "preparation", "timer"], in: ["task", "decision", "document", "display"] },
  timer: { out: ["task", "decision", "startend"], in: ["task"] },
};
const FALLBACK: { out: ElementType[]; in: ElementType[] } = { out: ["service", "database", "queue", "external"], in: ["actor", "frontend", "service"] };
const FLOW_NEXT: { out: ElementType[]; in: ElementType[] } = { out: ["task", "decision", "inputoutput", "subprocess", "connector", "startend"], in: ["startend", "task", "decision", "inputoutput", "connector"] };

export function quickTypes(from: ElementType, side: Side): ElementType[] {
  const next = NEXT[from] ?? (isFlowStep(from) ? FLOW_NEXT : FALLBACK);
  const list = side === "right" || side === "below" ? next.out : next.in;
  return (list.length ? list : FALLBACK[side === "right" || side === "below" ? "out" : "in"]).slice(0, 6);
}

export type QuickTarget = { from: string; side: Side; x: number; y: number; at?: { x: number; y: number } };

/** The menu: suggested boxes first; typing finds any of them. Enter adds the first, Esc closes. */
export function QuickAddMenu({ target, onClose }: { target: QuickTarget; onClose: () => void }) {
  const from = useStore((s) => elementById(s.project, target.from));
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const suggested = from ? quickTypes(from.type, target.side) : [];
  const list = useMemo(() => {
    const f = q.trim().toLowerCase();
    if (!f) return suggested;
    const all = Object.keys(TYPES) as ElementType[];
    const score = (t: ElementType) => {
      const info = TYPES[t];
      const label = info.label.toLowerCase();
      if (label.startsWith(f)) return 0;
      if (label.includes(f)) return 1;
      if (`${t} ${info.keywords ?? ""} ${info.desc}`.toLowerCase().includes(f)) return 2;
      return 9;
    };
    return all.filter((t) => score(t) < 9).sort((a, b) => score(a) - score(b)).slice(0, 8);
  }, [q, suggested]);
  useEffect(() => {
    input.current?.focus();
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const t = setTimeout(() => document.addEventListener("mousedown", away), 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", away);
    };
  }, [onClose]);
  useEffect(() => setAt(0), [q]);
  if (!from) return null;
  const pick = (type: ElementType) => {
    onClose();
    useStore.getState().quickAdd(target.from, type, target.side, target.at);
  };
  const out = target.side === "right" || target.side === "below";
  const area = document.querySelector(".flow-area")?.getBoundingClientRect();
  const left = Math.max(8, Math.min(target.x, (area?.width ?? 9999) - 250));
  const top = Math.max(8, Math.min(target.y, (area?.height ?? 9999) - 330));
  return (
    <div ref={box} className="qa-menu" role="dialog" aria-label={`Add a box ${out ? "after" : "before"} ${from.name}`} style={{ left, top }}>
      <div className="qa-head">
        {out ? "From" : "Into"} <b>{from.name}</b>
      </div>
      <label className="qa-search">
        <Icon name="search" size={12} />
        <input
          ref={input}
          value={q}
          placeholder="Find a symbol"
          aria-label="Find a symbol"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              onClose();
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setAt((n) => (n + (e.key === "ArrowDown" ? 1 : -1) + list.length) % Math.max(1, list.length));
            } else if (e.key === "Enter" && list[at]) {
              e.preventDefault();
              pick(list[at]);
            }
          }}
        />
      </label>
      <div className="qa-list" role="listbox" aria-label="Symbols">
        {!q && <div className="qa-label">Usually {out ? "next" : "before it"}</div>}
        {list.map((t, i) => (
          <button key={t} type="button" role="option" aria-selected={i === at} className={`qa-item tone-${TYPES[t].tone}${i === at ? " on" : ""}`} onMouseEnter={() => setAt(i)} onClick={() => pick(t)}>
            <Icon name={t} size={15} />
            <span>{TYPES[t].label}</span>
          </button>
        ))}
        {!list.length && <p className="qa-none">No symbol is called that.</p>}
      </div>
    </div>
  );
}
