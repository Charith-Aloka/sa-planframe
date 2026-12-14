// An endpoint's contract, read from its fields and notes. Used by the API view and the AI context,
// and later by security checks (which endpoints have no auth, no rate limit).

import { elementById } from "./paths";
import { featuresUsing } from "./queries";
import type { PlanElement, Project, Prop } from "./types";

export type ApiError = { code: string; text: string };

export type Endpoint = {
  el: PlanElement;
  method: string;
  path: string;
  auth: string;
  request: string;
  response: string;
  /** Other fields, in file order. */
  extra: Prop[];
  errors: ApiError[];
  rules: string[];
  /** What calls it, such as the gateway that routes to it. */
  callers: { id: string; kind: string }[];
  features: { id: string; name: string }[];
};

const MAIN = new Set(["method", "path", "auth", "request", "response"]);

/** Bullet lines under one "## Heading" of the notes. */
export function noteBullets(body: string, heading: string): string[] {
  const out: string[] = [];
  let inside = false;
  for (const line of body.split("\n")) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) inside = h[1].toLowerCase() === heading.toLowerCase();
    else if (inside) {
      const m = /^\s*[-*]\s+(.+)$/.exec(line);
      if (m && m[1].trim()) out.push(m[1].trim());
    }
  }
  return out;
}

export function endpointOf(p: Project, el: PlanElement): Endpoint {
  const field = (k: string) => el.props.find(([key]) => key.toLowerCase() === k)?.[1].trim() ?? "";
  const [nameMethod, ...nameRest] = el.name.trim().split(/\s+/);
  const looksLikeMethod = /^[A-Z]{3,7}$/.test(nameMethod ?? "");
  const errors = noteBullets(el.body, "Errors").map((line) => {
    const m = /^`?(\d{3})`?\s*[:\-–]?\s*(.*)$/.exec(line);
    return m ? { code: m[1], text: m[2] } : { code: "", text: line };
  });
  return {
    el,
    method: (field("method") || (looksLikeMethod ? nameMethod : "")).toUpperCase(),
    path: field("path") || (looksLikeMethod ? nameRest.join(" ") : el.name),
    auth: field("auth"),
    request: field("request"),
    response: field("response"),
    extra: el.props.filter(([k, v]) => !MAIN.has(k.toLowerCase()) && v.trim()),
    errors,
    rules: noteBullets(el.body, "Rules"),
    callers: p.relations.filter((r) => r.to === el.id && elementById(p, r.from)).map((r) => ({ id: r.from, kind: r.kind })),
    features: featuresUsing(p, el.id).map((f) => ({ id: f.id, name: f.name })),
  };
}

/** Endpoints grouped by the symbol they sit inside; ones at the top level come last. */
export function endpointsByOwner(p: Project, owner?: string): { owner: PlanElement | null; endpoints: Endpoint[] }[] {
  const all = p.elements.filter((e) => e.type === "endpoint" && (!owner || e.parent === owner));
  const owners = [...new Set(all.map((e) => e.parent ?? ""))];
  return owners
    .map((o) => ({ owner: o ? (elementById(p, o) ?? null) : null, endpoints: all.filter((e) => (e.parent ?? "") === o).map((e) => endpointOf(p, e)) }))
    .sort((a, b) => Number(!a.owner) - Number(!b.owner));
}
