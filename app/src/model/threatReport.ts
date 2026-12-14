// The threat model as a report, as Microsoft's Threat Modeling Tool writes one: what is being built, its trust
// boundaries, elements and data flows with their facts, every threat with what stops it, what is still open, and what
// was left out of scope. Markdown, to read in the app, copy or save.

import { securityOf } from "./security";
import { SEVERITIES, STRIDE } from "./securityLists";
import { factLabel, factsFor, KIND_LABEL, type ThreatModel } from "./threatModel";
import { reviewOf } from "./threatRules";
import type { Project, Threat } from "./types";

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();
const STATUS: Record<Threat["status"], string> = { open: "Open", handled: "Handled", accepted: "Accepted" };
const strideLabel = (s: Threat["stride"]) => STRIDE.find((x) => x.id === s)?.label ?? s;
const sevLabel = (s: Threat["severity"]) => SEVERITIES.find((x) => x.id === s)?.label ?? s;

export function threatReport(p: Project, m: ThreatModel, today: string): string {
  const threats = securityOf(p).threats;
  const L: string[] = [`# Threat model: ${p.name}`, "", `${today}. Drawn from the plan in SA Planframe.`, "", "Design statements and manual review status; implementation has not been verified by this report.", ""];
  if (p.info?.description.trim()) L.push(p.info.description.trim(), "");

  // Summary.
  const open = threats.filter((t) => t.status === "open");
  L.push("## Summary", "", "| | High | Medium | Low | All |", "|---|---|---|---|---|");
  for (const status of ["open", "handled", "accepted"] as const) {
    const list = threats.filter((t) => t.status === status);
    L.push(`| ${STATUS[status]} | ${list.filter((t) => t.severity === "high").length} | ${list.filter((t) => t.severity === "medium").length} | ${list.filter((t) => t.severity === "low").length} | ${list.length} |`);
  }
  L.push(`| **All** | ${threats.filter((t) => t.severity === "high").length} | ${threats.filter((t) => t.severity === "medium").length} | ${threats.filter((t) => t.severity === "low").length} | ${threats.length} |`, "");
  L.push(
    `${m.nodes.length} elements (${m.nodes.filter((n) => n.kind === "interactor").length} external interactors, ${m.nodes.filter((n) => n.kind === "process").length} processes, ${m.nodes.filter((n) => n.kind === "store").length} data stores), ${m.flows.length} data flows, ${m.flows.filter((f) => m.crossing(f).crosses).length} of them across a trust boundary.`,
    "",
  );
  L.push("### Review", "", ...reviewOf(p, m).map((r) => `- [${r.ok ? "x" : " "}] ${r.text}: ${r.detail}`), "");

  // Trust boundaries and what is in each.
  L.push("## Trust boundaries", "");
  for (const b of m.boundaries) {
    const inside = m.nodes.filter((n) => m.inside(n.id).some((x) => x.id === b.id)).map((n) => n.name);
    L.push(`- **${b.name}**${b.zone ? ` (the ${b.zone} trust zone)` : ""}: ${inside.length ? inside.join(", ") : "nothing inside"}`);
  }
  L.push("");

  // Elements with their facts and threats.
  const factText = (id: string) =>
    factsFor(m, id)
      .map((f) => {
        const v = m.fact(id, f);
        return `${v.value ? "documented" : v.set ? "explicitly absent" : "absent or unknown"}: ${factLabel(f, !!m.flow(id)).toLowerCase()}`;
      })
      .join("; ");
  const counts = (id: string) => {
    const c = m.count(id);
    return c.total ? `${c.open} open of ${c.total}` : "none";
  };
  L.push("## Elements", "", "| Element | Drawn as | In | Facts | Threats |", "|---|---|---|---|---|");
  for (const n of m.nodes) {
    if (m.outOfScope(n.id) !== null) continue;
    L.push(`| ${cell(n.name)} | ${KIND_LABEL[n.kind]}${n.el ? "" : " (drawn here only)"} | ${cell(m.inside(n.id).map((b) => b.name).join(" › ") || "no boundary")} | ${cell(factText(n.id))} | ${counts(n.id)} |`);
  }
  L.push("", "## Data flows", "", "| Flow | What | Crosses | Facts | Threats |", "|---|---|---|---|---|");
  for (const f of m.flows) {
    if (m.outOfScope(f.id) !== null) continue;
    const c = m.crossing(f);
    const crosses = c.crosses ? [...c.leaves.map((b) => `out of ${b.name}`), ...c.enters.map((b) => `into ${b.name}`)].join(", ") || "between zones" : "no";
    L.push(`| ${cell(m.nameOf(f.id))} | ${cell(f.label || "-")} | ${cell(crosses)} | ${cell(factText(f.id))} | ${counts(f.id)} |`);
  }
  L.push("");

  // Every threat, by what it is about.
  L.push("## Threats", "");
  const about = [...m.nodes.map((n) => n.id), ...m.flows.map((f) => f.id)];
  const seen = new Set<string>();
  const table = (list: Threat[]) => [
    "| ID | Kind | Severity | Status | Threat | Mitigation | Acceptance reason | Removed target |",
    "|---|---|---|---|---|---|---|---|",
    ...list.map((t) => `| ${t.id} | ${strideLabel(t.stride)} | ${sevLabel(t.severity)} | ${STATUS[t.status]} | ${cell(t.threat || "-")} | ${cell(t.mitigation || "-")} | ${cell(t.acceptanceReason ?? (t.status === "accepted" ? t.mitigation : "-"))} | ${cell(t.removedTarget || "-")} |`),
  ];
  for (const id of about) {
    const list = m.threats(id);
    if (!list.length) continue;
    list.forEach((t) => seen.add(t.id));
    L.push(`### ${m.nameOf(id)}`, "", ...table(list), "");
  }
  const rest = threats.filter((t) => !seen.has(t.id));
  if (rest.length) L.push("### The whole system and parts not drawn", "", ...table(rest), "");
  if (!threats.length) L.push("None listed yet.", "");

  // What is still to do.
  const highOpen = open.filter((t) => t.severity === "high");
  L.push("## Still open, most serious first", "");
  if (open.length) {
    for (const s of ["high", "medium", "low"] as const) {
      for (const t of open.filter((x) => x.severity === s)) L.push(`- **${sevLabel(s)}** ${t.id} ${t.threat}${t.on ? ` (${m.nameOf(t.on)})` : ""}${t.mitigation ? `: ${t.mitigation}` : ""}`);
    }
  } else L.push("Nothing is open.");
  L.push("");
  if (highOpen.length) L.push(`${highOpen.length} high threat${highOpen.length === 1 ? " is" : "s are"} open: build what stops ${highOpen.length === 1 ? "it" : "them"} before the release.`, "");

  const out = Object.entries(m.doc.outOfScope);
  if (out.length) {
    L.push("## Out of scope", "", ...out.map(([id, why]) => `- ${m.nameOf(id)}: ${why.trim() || "no reason given"}`), "");
  }
  return L.join("\n");
}
