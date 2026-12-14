// What can go wrong: STRIDE per element and per interaction, as Microsoft's Threat Modeling Tool and OWASP Threat
// Dragon generate it. An external interactor can be spoofed and can deny what it did; a process faces all six; a data
// store can be tampered with, read, denied and filled; a data flow across a trust boundary can be read, changed,
// spoofed, flooded, and abused to climb into a more trusted zone.
//
// Documented facts affect the suggested severity. Every generated threat starts open for human review.
// The usual threats of each kind of part
// (securityLists.ts) come first; the general ones fill in the kinds of threat they leave out.

import { securityOf } from "./security";
import { threatTemplates } from "./securityLists";
import type { ThreatModel, TmFlowRef, TmNode } from "./threatModel";
import type { Project, Severity, Stride, Threat } from "./types";

type Rule = {
  stride: Stride;
  severity: Severity;
  threat: string;
  mitigation: string;
  /** Only when this is true. */
  when?: boolean;
};

const up = (s: Severity): Severity => (s === "low" ? "medium" : "high");

/** The usual threats of a process, a data store or an external interactor. {name} is its name. */
function nodeRules(m: ThreatModel, n: TmNode): Rule[] {
  const exposed = m.flows.some((f) => f.to === n.id && m.crossing(f).fromPublic) || n.zone === "public" || n.zone === "edge";
  const sensitive = m.fact(n.id, "sensitive").value;
  const lift = (s: Severity) => (exposed ? up(s) : s);
  if (n.kind === "interactor") {
    return [
      { stride: "spoofing", severity: m.flows.some((f) => f.from === n.id) ? "high" : "medium", threat: "Someone pretends to be {name}", mitigation: "{name} proves who it is: a sign-in with MFA for people, a key or a signature for systems" },
      { stride: "repudiation", severity: "low", threat: "{name} denies having done something, and nothing shows otherwise", mitigation: "Log what {name} does: what, when and as whom" },
    ];
  }
  if (n.kind === "store") {
    return [
      { stride: "tampering", severity: sensitive ? "high" : "medium", threat: "Data in {name} is changed by someone who should not change it", mitigation: "Only the owning service writes it, through its own least-privilege account; no shared admin login" },
      { stride: "repudiation", severity: "medium", threat: "Nothing shows who read or changed the data in {name}", mitigation: "Log reads and changes of sensitive data, and keep the log where its users cannot change it", when: sensitive },
      { stride: "disclosure", severity: sensitive ? "high" : "medium", threat: "A stolen disk, backup or snapshot of {name} exposes its data", mitigation: "Encrypt {name} at rest, backups too" },
      { stride: "disclosure", severity: "high", threat: "Too many people or services can read {name}", mitigation: "Only the services that need it can connect; people get read access only with a reason, and it is logged", when: sensitive },
      { stride: "denial", severity: "medium", threat: "{name} fills up or fails, and what depends on it stops", mitigation: "Backups with a tested restore, alerts on space and errors, a standby for what must not stop" },
    ];
  }
  return [
    { stride: "spoofing", severity: lift("medium"), threat: "Something calls {name} pretending to be a user or another service", mitigation: "{name} checks a token, a key or a client certificate on every call" },
    { stride: "tampering", severity: lift("medium"), threat: "Input sent to {name} changes what it does (injection, crafted files)", mitigation: "Check every input on the server against what is allowed; parameterised queries; limits on size and type" },
    { stride: "repudiation", severity: "medium", threat: "Someone denies an action done through {name}, and nothing shows who did it", mitigation: "An audit log of who did what and when, kept where it cannot be changed" },
    { stride: "disclosure", severity: "medium", threat: "Errors or logs of {name} show internal details, keys or personal data", mitigation: "A generic error to callers, the details only in logs; no secrets or personal data logged" },
    { stride: "denial", severity: lift("medium"), threat: "{name} is flooded with too many or too large requests and stops answering", mitigation: "Rate limits per caller, size limits, timeouts and autoscaling" },
    { stride: "elevation", severity: lift("medium"), threat: "A caller gets {name} to do more than their role allows", mitigation: "Check the role and who owns the record in every operation; run {name} with only the rights it needs" },
  ];
}

/** The usual threats of a data flow across a trust boundary. {from} and {to} are its ends. */
function flowRules(m: ThreatModel, f: TmFlowRef): Rule[] {
  const c = m.crossing(f);
  const sensitive = m.fact(f.id, "sensitive").value;
  const exposed = c.fromPublic || sensitive;
  return [
    { stride: "disclosure", severity: exposed ? "high" : "medium", threat: "What travels from {from} to {to} is read on the way", mitigation: "TLS on the flow: HTTPS, or mTLS between services" },
    { stride: "tampering", severity: exposed ? "high" : "medium", threat: "What travels from {from} to {to} is changed on the way", mitigation: "TLS on the flow, and signed messages where they wait in a queue" },
    { stride: "spoofing", severity: c.inward ? "high" : "medium", threat: "Something other than {from} sends to {to}", mitigation: "{to} checks who sends: a token, a key or a client certificate" },
    { stride: "elevation", severity: c.fromPublic ? "high" : "medium", threat: "What comes from {from} is trusted too much once it reaches {to}", mitigation: "{to} treats everything that crosses the boundary as untrusted: it checks the input and the caller's rights itself", when: c.inward },
    { stride: "denial", severity: c.fromPublic ? "medium" : "low", threat: "The flow from {from} to {to} is flooded or cut, and {to} stops", mitigation: "Rate limits and timeouts, retries with backoff, and a queue between them for slow work" },
  ];
}

/**
 * The threats of a node or a flow not listed yet: its type's usual threats, then the general ones of its kind for the
 * kinds of threat those leave out. Documented controls do not close threats automatically.
 */
export function threatsFor(m: ThreatModel, id: string): Omit<Threat, "id">[] {
  if (m.outOfScope(id) !== null) return [];
  const node = m.node(id);
  const flow = node ? undefined : m.flow(id);
  if (!node && !flow) return [];
  const on = id;
  const fill = (s: string) =>
    s
      .replace(/\{name\}/g, node?.name ?? "")
      .replace(/\{from\}/g, flow ? (m.node(flow.from)?.name ?? "") : "")
      .replace(/\{to\}/g, flow ? (m.node(flow.to)?.name ?? "") : "");
  let rules: Rule[];
  if (node) {
    const typed: Rule[] = node.el ? threatTemplates(node.el.type) : [];
    const covered = new Set(typed.map((t) => t.stride));
    rules = [...typed, ...nodeRules(m, node).filter((r) => r.when !== false && !covered.has(r.stride))];
  } else rules = flowRules(m, flow as TmFlowRef).filter((r) => r.when !== false);
  const listed = new Set(m.threats(id).map((t) => t.threat.trim().toLowerCase()));
  return rules
    .map((r) => {
      return { on, stride: r.stride, severity: r.severity, status: "open" as const, threat: fill(r.threat), mitigation: fill(r.mitigation) };
    })
    .filter((t) => !listed.has(t.threat.trim().toLowerCase()));
}

/** What a full analysis looks at: every node in scope, and every flow across a trust boundary. */
export const analysedIds = (m: ThreatModel) => [
  ...m.nodes.filter((n) => m.outOfScope(n.id) === null).map((n) => n.id),
  ...m.flows.filter((f) => m.outOfScope(f.id) === null && m.crossing(f).crosses).map((f) => f.id),
];

/** The threats a full analysis would add: for each node in scope and each flow across a boundary, those not listed. */
export function threatsToGenerate(m: ThreatModel): { on: string; threats: Omit<Threat, "id">[] }[] {
  return analysedIds(m)
    .map((on) => ({ on, threats: threatsFor(m, on) }))
    .filter((x) => x.threats.length);
}

/** Did we do a good job? What a review of the threat model looks at, each with whether it is met. */
export type Review = { id: string; text: string; ok: boolean; detail: string; targets: string[] };

export function reviewOf(p: Project, m: ThreatModel): Review[] {
  const threats = securityOf(p).threats;
  const ids = analysedIds(m);
  const hidden = [...m.hiddenNodes.map((n) => n.id), ...m.hiddenFlows.map((f) => f.id)].filter((id) => m.outOfScope(id) === null);
  const assessed = ids.length > 0;
  const bare = ids.filter((id) => !m.threats(id).length);
  const unguarded = m.flows.filter((f) => m.outOfScope(f.id) === null && m.crossing(f).crosses && !m.fact(f.id, "encrypted").value);
  const openHigh = threats.filter((t) => t.status === "open" && t.severity === "high");
  const noFix = threats.filter((t) => t.status !== "accepted" && !t.mitigation.trim());
  const acceptedBare = threats.filter((t) => t.status === "accepted" && !(t.acceptanceReason ?? t.mitigation).trim());
  const noReason = Object.entries(m.doc.outOfScope).filter(([, why]) => !why.trim()).map(([id]) => id);
  const loose = m.nodes.filter((n) => !m.flows.some((f) => f.from === n.id || f.to === n.id)).map((n) => n.id);
  return [
    { id: "assessed", text: "Review coverage is available", ok: assessed && !hidden.length, detail: `${ids.length} visible targets in scope; ${hidden.length} hidden targets still need review${assessed ? "" : "; not assessed"}`, targets: hidden },
    { id: "covered", text: "Every part in scope and every flow across a boundary has its threats", ok: assessed && !bare.length && !hidden.length, detail: !assessed ? "Not assessed" : `${bare.length} visible targets without threats; ${hidden.length} hidden targets need review`, targets: [...bare, ...hidden] },
    { id: "encrypted", text: "Transport encryption is documented across trust boundaries", ok: assessed && !hidden.length && !unguarded.length, detail: !assessed ? "Not assessed" : unguarded.length ? `${unguarded.length} absent, unknown or mixed` : hidden.length ? "Hidden connections need review" : "documented controls; implementation not verified", targets: unguarded.map((f) => f.id) },
    { id: "high", text: "No high threat is open", ok: !openHigh.length, detail: openHigh.length ? `${openHigh.length} open` : "none", targets: [...new Set(openHigh.map((t) => t.on).filter(Boolean))] },
    { id: "fix", text: "Every threat says what stops it", ok: !noFix.length, detail: noFix.length ? `${noFix.length} say nothing` : "all of them", targets: [...new Set(noFix.map((t) => t.on).filter(Boolean))] },
    { id: "accepted", text: "Every accepted threat says why", ok: !acceptedBare.length, detail: acceptedBare.length ? `${acceptedBare.length} without a reason` : "all of them", targets: [...new Set(acceptedBare.map((t) => t.on).filter(Boolean))] },
    { id: "scope", text: "Everything out of scope says why", ok: !noReason.length, detail: noReason.length ? `${noReason.length} without a reason` : "all of it", targets: noReason },
    { id: "flows", text: "Every element on the diagram has its data flows", ok: assessed && !hidden.length && !loose.length, detail: !assessed ? "Not assessed" : loose.length ? `${loose.length} with none` : hidden.length ? "Hidden targets need review" : "all of them", targets: loose },
  ];
}
