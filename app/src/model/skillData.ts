// The parts of the guide (the skill) that come from the app's own catalog, so the guide always matches this version.

import { ASYNC_KINDS, CATEGORIES, INSIDE_FIELDS, KIND_TEXT, PRIORITIES, RELATION_KINDS, STATUSES, TYPES } from "./catalog";
import { FORMAT_VERSION } from "./files";
import { isBuildable } from "./build";
import { sectionsFor } from "./sections";
import { typeZone } from "./security";
import { STRIDE } from "./securityLists";
import { dfdKind } from "./threatModel";
import type { ElementType } from "./types";

const KIND_USE: Record<string, string> = {
  uses: "an actor uses an app or device",
  calls: "a request that waits for an answer: app to gateway, service to service, endpoint to use case",
  routes: "a gateway or load balancer passes requests to a service or endpoint",
  verifies: "checks sign-in tokens with an identity provider",
  reads: "reads from a data store or adapter",
  writes: "writes to a data store or adapter",
  "reads/writes": "reads and writes a data store, usually one it owns",
  caches: "keeps copies in a cache",
  emits: "a use case hands an event to the adapter that publishes it",
  publishes: "sends messages to a queue or topic (async)",
  subscribes: "listens to a topic (async)",
  delivers: "a queue or topic hands messages to a consumer (async)",
  sends: "sends email, SMS or push messages through an outside provider",
  serves: "a CDN serves files to apps",
  federates: "an identity provider trusts another one, as in company SSO",
  triggers: "starts a job, function or worker",
  deploys: "a CI/CD pipeline deploys to an environment",
  hosts: "a hosting platform, server, cluster or container runs an app, service or database",
  provisions: "infrastructure as code sets up a cloud part",
  tests: "a test suite or AI evaluation checks a part",
  "reports to": "sends metrics, logs or traces to monitoring",
  "navigates to": "one screen leads to another",
  then: "one process step follows another",
  contains: "one part holds another, when a parent folder is not enough",
  implements: "a class implements an interface",
  extends: "a class or plugin extends another",
  controls: "software controls a device",
  "depends on": "a code module or library depends on another",
  about: "a note, decision record, open question, risk, quality goal, business goal, runbook or state machine is about a part",
};

const cell = (s: string) => s.replace(/\|/g, "\\|");
/** Sections every type may have; the table leaves them out to keep each row to what is usual for the type. */
const GENERAL = new Set(["notes", "examples", "open questions"]);
/** The ## sections a type's notes usually have, most usual first: the app offers the same ones. */
const sectionsOf = (t: ElementType) =>
  sectionsFor(t)
    .map((x) => x.name)
    .filter((n) => !GENERAL.has(n.toLowerCase()))
    .slice(0, 8)
    .join(", ");

/** reference/types.md: every symbol type and line kind. */
export function typesMarkdown(): string {
  const out = [
    "# Symbol types and line kinds",
    "",
    `For file format version ${FORMAT_VERSION}. Use the \`type\` value exactly as written here.`,
    "",
    "- **Folder**: where a system-level symbol's file goes, such as `services/booking-service.md`. Inside another symbol it is the subfolder, such as `services/booking-service/api/post-appointments.md`.",
    "- **ID**: the prefix for its ID, followed by a number with at least two digits: `SVC-01`. Features use `FEAT-001`.",
    "- **Fields**: the fields every symbol of the type has on a system diagram; write them all, empty when not known yet, and add others when they help. Inside some symbols a type has other fields: see the end of this file.",
    "- **Sections**: the `##` sections its notes usually have, most usual first; the app offers the same ones. Write the ones that have something to say, and add your own when it helps. Every type may also have `## Notes`, `## Examples` and `## Open questions`. `format.md` (\"Notes and their sections\") says which ones the app reads.",
    "- **Zone**: its trust zone (public, edge, internal or private), unless a `zone` field moves it; a part inside another one is in its owner's zone. A dash means it is in no zone. See \"Trust zones\" in `format.md`.",
    "- **Can contain**: types suggested inside it, on its own diagram. Empty means it does not offer opening an inner view. Other valid types may still be placed inside; unusual combinations produce a checker warning.",
    "- **Flowcharts**: use a `flowchart` owner and the Flowcharts steps. `subprocess` can have its own inner diagram. Connect steps with `then`; put branch labels such as Yes or No in the relation's `note`. Connector labels and continuation fields document references; they do not create links or execute a process.",
    "",
  ];
  for (const cat of CATEGORIES) {
    out.push(`## ${cat.label}`, "", "| type | What it is | Folder | ID | Fields | Sections | Zone | Can contain |", "|---|---|---|---|---|---|---|---|");
    for (const t of cat.types) {
      const info = TYPES[t];
      out.push(`| \`${t}\` | **${cell(info.label)}**: ${cell(info.desc)} | ${info.folder} | ${info.prefix} | ${cell(info.template.props.join(", "))} | ${cell(sectionsOf(t))} | ${typeZone(t) ?? "-"} | ${(info.inner ?? []).join(", ")} |`);
    }
    out.push("");
  }
  out.push("## Fields inside other symbols", "", "Inside these symbols a type has these fields in place of its own, since part of what it is comes from where it sits (a table inside a database is stored in it). Anywhere else it has its own.", "",
    "| type | inside | Fields |", "|---|---|---|");
  for (const [t, by] of Object.entries(INSIDE_FIELDS)) {
    // The places with the same fields share a row.
    const groups = new Map<string, string[]>();
    for (const [inside, fields = []] of Object.entries(by ?? {})) {
      const key = fields.join(", ");
      groups.set(key, [...(groups.get(key) ?? []), inside]);
    }
    for (const [fields, insides] of groups) out.push(`| \`${t}\` | ${insides.map((x) => `\`${x}\``).join(", ")} | ${cell(fields)} |`);
  }
  out.push(
    "",
    "Some fields come with where a part sits, or with what the plan needs of it, whatever its type:",
    "",
    "- `module`, first, on every part inside a `server` (app server) and every table inside a `database` or `nosql` (its area), and on every part inside a symbol split into modules: one that lists `modules`, has `module` symbols inside, or has a part that names its module.",
    "- `maps` on an `adapter` with a line to a database or a table: the tables it reads and writes.",
    "- `why` on a part beyond what the project's size needs: what needs it.",
    "- `encryption` on a data store that holds personal, secret or payment columns: how they are encrypted at rest.",
    "- `paging` on a GET `endpoint` that answers with a list: how it is paged (`limit and cursor`).",
    "- `idempotency` on a POST, PUT or PATCH `endpoint` that takes money: how a repeat is known (`An Idempotency-Key header, kept 24 hours`).",
  );
  out.push("", "## Line kinds", "", "Use one of these as `kind`. The app reads each line as a sentence, such as \"Booking Service publishes to Event Bus\".", "",
    "| kind | Reads as | Use it when | Async by default |", "|---|---|---|---|");
  for (const k of RELATION_KINDS) out.push(`| \`${k}\` | ${KIND_TEXT[k] ?? k} | ${KIND_USE[k] ?? ""} | ${ASYNC_KINDS.has(k) ? "yes" : ""} |`);
  out.push("");
  return out.join("\n");
}

/** scripts/plan_spec.json: what check_plan.py checks against. */
export function planSpec() {
  return {
    formatVersion: FORMAT_VERSION,
    types: Object.fromEntries(
      (Object.keys(TYPES) as (keyof typeof TYPES)[]).map((t) => [
        t,
        { label: TYPES[t].label, prefix: TYPES[t].prefix, folder: TYPES[t].folder, fields: TYPES[t].template.props, fieldsInside: INSIDE_FIELDS[t] ?? {}, canContain: TYPES[t].inner ?? [], threatKind: dfdKind(t), buildable: isBuildable(t) },
      ]),
    ),
    relationKinds: RELATION_KINDS,
    asyncKinds: [...ASYNC_KINDS],
    statuses: STATUSES,
    priorities: PRIORITIES,
    // What the checker needs for the security checks: each type's trust zone, and the STRIDE kinds as written.
    security: {
      zones: Object.fromEntries((Object.keys(TYPES) as ElementType[]).map((t) => [t, typeZone(t)])),
      stride: Object.fromEntries(STRIDE.map((s) => [s.id, s.label.toLowerCase()])),
      severities: ["high", "medium", "low"],
      threatStatuses: ["open", "handled", "accepted"],
    },
  };
}
