// Security: who may do what, how people sign in, which data is sensitive, where the keys are kept, what protects the
// lines between trust zones, and what could go wrong. Most of it is read from the parts themselves: an endpoint's
// auth, an actor's sign-in, a table's column rules, a line's auth, a part's zone field. The keys, threats, checklist
// and accepted findings live in security.md. The Security section shows all of it, the AI section hands the findings
// to Claude, and the skill's checker warns about the same things.

import { endpointsByOwner, type Endpoint } from "./api";
import { AT_REST, AUTHENTICATION, TRANSPORT, documented } from "./controls";
import { isDataStore, tablesOf, type Column, type Table } from "./data";
import { elementById, nextId } from "./paths";
import { featuresUsing, findFrame, nameOf } from "./queries";
import {
  DEFAULT_ZONE, NO_ZONE, STANDARDS, STRIDE, ZONE_RANK, threatTemplates, type DataClass, type DataMark,
} from "./securityLists";
import type { CheckItem, ElementType, PlanElement, Project, Relation, Secret, Security, Severity, Stride, Threat, ThreatStatus, Zone } from "./types";

export const emptySecurity = (): Security => ({ secrets: [], threats: [], checklist: [], accepted: [], notes: "" });
const NONE = emptySecurity();
/** The project's security plan, or an empty one to read from. */
export const securityOf = (p: Project): Security => p.security ?? NONE;
/** The security plan to change, made when the project has none yet. */
export const ensureSecurity = (p: Project): Security => (p.security ??= emptySecurity());
export const hasSecurity = (s: Security | undefined): s is Security =>
  !!s && (s.secrets.length + s.threats.length + s.checklist.length + s.accepted.length > 0 || !!s.notes.trim());

/** The first filled-in field of these names. */
export function fieldOf(e: PlanElement, ...keys: string[]): string {
  for (const k of keys) {
    const hit = e.props.find(([key, v]) => key.trim().toLowerCase() === k && v.trim());
    if (hit) return hit[1].trim();
  }
  return "";
}
/** A field's value exactly as typed, for editing; empty when the symbol has no such field. */
export const rawField = (e: PlanElement, key: string) => e.props.find(([k]) => k.trim().toLowerCase() === key)?.[1] ?? "";
const named = (e: PlanElement) => `${e.id} ${e.name}`;
export const plain = (s: string) => s.replace(/\[\[([^\]]+)\]\]/g, "$1");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const unique = <T,>(list: T[]) => [...new Set(list)];
const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

const APPS = new Set<ElementType>(["frontend", "mobile", "desktop", "cli", "kiosk", "extension"]);
const BACKENDS = new Set<ElementType>(["service", "server", "function", "worker", "job", "workflow", "mcp"]);
const ENTRIES = new Set<ElementType>(["gateway", "loadbalancer", "api"]);

/** The system-level part an element belongs to: itself, or what it sits inside. */
export function topOf(p: Project, id: string): PlanElement | undefined {
  let el = elementById(p, id);
  while (el?.parent) el = elementById(p, el.parent);
  return el;
}

// ---------------------------------------------------------------- trust zones

const ZONE_WORDS: [RegExp, Zone][] = [
  [/^(public|internet|outside|external|untrusted|client)/i, "public"],
  [/^(edge|dmz|perimeter|entry|way in)/i, "edge"],
  [/^(internal|backend|app|private network|trusted|service)/i, "internal"],
  [/^(private|data|restricted|isolated|secure|vault)/i, "private"],
];
/** A zone as written in a zone field ("DMZ" is the edge), or null. */
export const readZone = (text: string): Zone | null => ZONE_WORDS.find(([re]) => re.test(text.trim()))?.[1] ?? null;
/** The zone a part of this type is in unless its zone field says otherwise. */
export const typeZone = (t: ElementType): Zone | null => (NO_ZONE.has(t) ? null : (DEFAULT_ZONE[t] ?? "internal"));
export const zoneIsSet = (el: PlanElement) => !!readZone(fieldOf(el, "zone"));

/** A part's trust zone: its zone field, else its owner's zone for a part inside something, else its type's. */
export function zoneOf(p: Project, id: string): Zone | null {
  const el = elementById(p, id);
  if (!el) return findFrame(p, id)?.members?.map((m) => zoneOf(p, m)).find((z) => z) ?? null;
  if (NO_ZONE.has(el.type)) return null;
  const set = readZone(fieldOf(el, "zone"));
  if (set) return set;
  if (el.parent) {
    const owner = zoneOf(p, el.parent);
    if (owner) return owner;
  }
  return typeZone(el.type);
}

/**
 * Line kinds that say how code or steps fit together, what runs or sets up what, or what a note is about: not
 * something travelling between two running parts.
 */
export const STRUCTURAL = new Set(["contains", "then", "navigates to", "implements", "extends", "depends on", "hosts", "provisions", "tests", "about"]);

/** What protects a line, and where that was read: the line's own auth, the auth check of what it goes to, a listed key, or its note. */
export type Guard = { text: string; from: "line" | "target" | "key" | "note" | ""; encrypted: boolean; authenticates: boolean };

export function guardOf(p: Project, r: Relation): Guard {
  const make = (text: string, from: Guard["from"]): Guard => ({ text, from, encrypted: documented(text, TRANSPORT), authenticates: documented(text, AUTHENTICATION) });
  // An explicit line statement takes precedence over inherited descriptions.
  if (r.auth?.trim()) return make(r.auth.trim(), "line");
  const target = elementById(p, r.to);
  const check = target ? fieldOf(target, "auth check", ...(target.type === "endpoint" || target.type === "api" ? ["auth"] : [])) : "";
  // A key inventory is not evidence that this connection uses that key.
  const note = make(r.note?.trim() ?? "", r.note?.trim() ? "note" : "");
  if (check) return { ...note, text: [note.text, plain(check)].filter(Boolean).join("; "), from: "target", authenticates: AUTHENTICATION.test(note.text) ? note.authenticates : documented(check, AUTHENTICATION) };
  return note;
}

export type Crossing = { rel: Relation; from: Zone; to: Zone; inbound: boolean; guard: Guard; severity: Severity };

/**
 * Lines between system-level parts in different zones. Into a more trusted zone the caller must prove who it is;
 * out of one the line still carries data and a key. An unguarded line from the internet, or from the edge straight
 * to the data, is the most serious.
 */
export function crossings(p: Project): Crossing[] {
  const out: Crossing[] = [];
  for (const r of p.relations) {
    if (STRUCTURAL.has(r.kind)) continue;
    const a = zoneOf(p, r.from);
    const b = zoneOf(p, r.to);
    if (!a || !b || a === b) continue;
    const inbound = ZONE_RANK[b] > ZONE_RANK[a];
    const severity: Severity = !inbound ? "low" : a === "public" || (a === "edge" && b === "private") ? "high" : "medium";
    out.push({ rel: r, from: a, to: b, inbound, guard: guardOf(p, r), severity });
  }
  return out;
}

// ---------------------------------------------------------------- who can do what

/** What one role may do with one endpoint, read from the endpoint's auth. "service": only other systems call it. */
export type Access = "yes" | "anyone" | "signed-in" | "rule" | "no" | "service" | "unknown";
const PUBLIC = /\b(public|anonymous|anyone|unauthenticated|no auth|none|open to all|guest)\b/i;
const isPublicAuth = (auth: string) => /\bno auth\b/i.test(auth) || /^(none|unauthenticated)$/i.test(auth.trim()) || documented(auth, PUBLIC);
/** Called by other services or outside systems, not by people: a service token, mTLS, a webhook's signature. */
const SERVICE = /\b(internal|service[- ]?(?:to[- ]?service|tokens?|accounts?|keys?|credentials?)|mtls|mutual tls|machine[- ]to[- ]machine|m2m|signatures?|hmac|webhook secret)\b/i;
const SIGNED = /\b(jwt|token|signed[- ]in|logged[- ]in|authenticated|any user|session|bearer|oauth|api[ -]?key|sso)\b/i;
const RULE = /\b(owner|own|self|creator|author|members?|assignee|assigned|same (team|company|tenant)|participant)\b/i;
const WRITES = /^(POST|PUT|PATCH|DELETE)$/;
/** Endpoints that are public by nature (signing in, signing up, resetting a password, callbacks), or guarded by a token of their own. */
const OPEN_BY_NATURE = /\b(auth|login|logout|log-in|register|registration|sign-?up|sign-?in|password|verify|verification|reset|forgot|invites?|invitations?|oauth|token|refresh|callbacks?|webhooks?|health)\b/i;
const OWN_GUARD = /token|signature|signed|hmac|secret|api[ -]?key|captcha|otp/i;

/** The roles: system-level actors. */
export const rolesOf = (p: Project) => p.elements.filter((e) => e.type === "actor" && !e.parent);

/**
 * Matches a role's name in an auth text: "Agent" in "Agent JWT", "agents" too; "Admin" also as "administrator".
 * Multiword names must match in full; shared last words must not grant another role access.
 */
export function roleTest(name: string): RegExp {
  if (!name.trim()) return /(?!)/;
  const names = [name.trim()];
  const admin = names.some((n) => /^admin$/i.test(n)) ? "|administrators?" : "";
  return new RegExp(`\\b(?:(?:${names.map(esc).join("|")})(?:s|es)?${admin})\\b`, "i");
}

export type AccessKind = "roles" | "anyone" | "signed-in" | "service" | "rule" | "missing";

export type AccessRow = {
  ep: Endpoint;
  /**
   * How the auth reads: named roles, anyone, any signed-in user, only other services or systems, a rule (owner,
   * member), or nothing written.
   */
  kind: AccessKind;
  cells: Record<string, Access>;
  /** The roles its auth names. */
  roles: string[];
  /** Roles whose features go through the endpoint. */
  uses: string[];
  /** Roles that need it for a feature but its auth leaves out. */
  conflicts: string[];
  /** Features that go through it although none of their roles may call it. */
  blocked: string[];
};

export function accessRow(p: Project, ep: Endpoint, roles: PlanElement[]): AccessRow {
  const auth = plain(ep.auth);
  const namedIds = roles.filter((a) => {
    // Match longer names first so "Super Admin" cannot also grant the separate "Admin" role.
    const remaining = roles.filter((other) => other.name.length > a.name.length).reduce((text, other) => text.replace(new RegExp(roleTest(other.name).source, "gi"), ""), auth);
    return documented(remaining, roleTest(a.name)) || documented(auth, roleTest(a.id));
  }).map((a) => a.id);
  const kind: AccessRow["kind"] = !auth.trim()
    ? "missing"
    : namedIds.length
      ? "roles"
      : isPublicAuth(auth)
        ? "anyone"
        : documented(auth, SERVICE)
          ? "service"
          : !documented(auth, AUTHENTICATION) && !RULE.test(auth) ? "missing"
          : RULE.test(auth) || !SIGNED.test(auth)
          ? "rule"
          : "signed-in";
  const cells: Record<string, Access> = {};
  for (const a of roles) {
    cells[a.id] =
      kind === "missing" ? "unknown"
      : kind === "anyone" ? "anyone"
      : kind === "signed-in" ? "signed-in"
      : kind === "service" ? "service"
      : kind === "rule" ? "rule"
      : namedIds.includes(a.id) ? "yes"
      : RULE.test(auth) ? "rule" : "no";
  }
  const isRole = (id: string) => roles.some((a) => a.id === id);
  const feats = featuresUsing(p, ep.el.id);
  const uses = unique(feats.flatMap((f) => f.actors)).filter(isRole);
  // A feature for several roles often has each step taken by a different one, so it is blocked only when none may call.
  const blocked = feats.filter((f) => {
    const mine = f.actors.filter(isRole);
    return mine.length > 0 && mine.every((a) => cells[a] === "no");
  });
  return { ep, kind, cells, roles: namedIds, uses, conflicts: unique(blocked.flatMap((f) => f.actors)).filter(isRole), blocked: blocked.map((f) => f.id) };
}

/** Every endpoint, grouped by the service it is in, against every role; and each feature's roles against the endpoints it uses. */
export function accessTable(p: Project) {
  const roles = rolesOf(p);
  const groups = endpointsByOwner(p).map((g) => ({ owner: g.owner, rows: g.endpoints.map((ep) => accessRow(p, ep, roles)) }));
  const rows = groups.flatMap((g) => g.rows);
  const features = p.features.map((f) => {
    const ids = new Set([...f.touches, ...Object.values(f.steps).flat().flatMap((s) => [s.from ?? "", s.to ?? ""])]);
    const used = rows.filter((r) => ids.has(r.ep.el.id));
    return { f, endpoints: used, blocked: used.filter((r) => r.blocked.includes(f.id)).map((r) => r.ep) };
  });
  return { roles, groups, features };
}

// ---------------------------------------------------------------- sign-in

const IDENTITY_WORDS = /identity|\bidp\b|\bauth\b|\bsso\b|sign[- ]?in|login|keycloak|okta|auth0|entra|azure ad|cognito|oidc|saml|oauth/i;
const MFA = /\bmfa\b|\b2fa\b|two[- ]factor|multi[- ]factor|\btotp\b|passkey|webauthn|authenticator|\botp\b|security key/i;
const ADMIN = /\badmin|administrator|superuser|super user|\broot\b/i;
const OPEN = /\b(public|anonymous|guest|no sign[- ]?in|without signing in)\b/i;

/** Parts that sign people in or check their tokens: identity providers, and what lines verify or federate with. */
export function identityParts(p: Project): PlanElement[] {
  const checked = new Set(p.relations.filter((r) => r.kind === "verifies" || r.kind === "federates").map((r) => r.to));
  return p.elements.filter(
    (e) => !e.parent && (e.type === "identity" || checked.has(e.id) || ((BACKENDS.has(e.type) || e.type === "external" || e.type === "enterprise") && IDENTITY_WORDS.test(`${e.name} ${e.sub ?? ""}`))),
  );
}

/** Symbols named by [[links]] in a text. */
const linked = (p: Project, text: string) =>
  [...text.matchAll(/\[\[([^\]]+)\]\]/g)].flatMap((m) => p.elements.filter((e) => e.name.trim().toLowerCase() === m[1].trim().toLowerCase()));
const targets = (p: Project, id: string) => p.relations.filter((r) => r.from === id).flatMap((r) => elementById(p, r.to) ?? []);

export const isAdmin = (actor: PlanElement) => ADMIN.test(`${actor.name} ${fieldOf(actor, "role")}`);

export type SignIn = {
  actor: PlanElement;
  apps: PlanElement[];
  /** What the actor and their apps say about signing in. */
  how: { from: PlanElement; text: string }[];
  identity: PlanElement[];
  mfa: boolean;
  admin: boolean;
  /** Anyone may use it without signing in. */
  open: boolean;
  token: string;
  /** The way in behind the apps, and how it checks callers. */
  gateways: { el: PlanElement; check: string }[];
  reaches: PlanElement[];
  /** Apps calling a backend straight, past the gateway. */
  direct: { app: PlanElement; to: PlanElement; rel: Relation }[];
};

/** How each role gets in: through which apps, signed in how, checked where, reaching what. */
export function signIns(p: Project): SignIn[] {
  const ids = identityParts(p);
  return rolesOf(p).map((actor) => {
    const apps = unique([...targets(p, actor.id), ...linked(p, fieldOf(actor, "enters via"))].filter((e) => APPS.has(e.type)));
    const how = [
      ...["enters via", "auth", "sign-in", "sign in", "login"].flatMap((k) => (fieldOf(actor, k) ? [{ from: actor, text: fieldOf(actor, k) }] : [])),
      ...apps.flatMap((a) => (fieldOf(a, "auth", "sign-in", "login") ? [{ from: a, text: fieldOf(a, "auth", "sign-in", "login") }] : [])),
    ];
    const said = how.map((h) => h.text).join(" · ");
    const identity = unique([...linked(p, said), ...apps.flatMap((a) => targets(p, a.id))].filter((e) => ids.includes(e)));
    const admin = isAdmin(actor);
    // An identity provider's own rule, such as "Admin roles always require MFA", counts for admins.
    const idRules = identity.map((i) => `${i.props.map(([, v]) => v).join("; ")}; ${i.body}`).join("; ");
    const mfaText = `${said}; ${actor.sub ?? ""}`;
    const mfa = MFA.test(mfaText) ? documented(mfaText, MFA) : (admin && /admin/i.test(idRules) && documented(idRules, MFA));
    const entries = unique(apps.flatMap((a) => targets(p, a.id)).filter((e) => ENTRIES.has(e.type)));
    const gateways = entries.map((el) => ({ el, check: plain(fieldOf(el, "auth check", "auth")) }));
    const reaches = unique(entries.flatMap((g) => p.relations.filter((r) => r.from === g.id && r.kind !== "verifies").flatMap((r) => elementById(p, r.to) ?? [])).filter((e) => !e.parent && BACKENDS.has(e.type)));
    const direct = apps.flatMap((app) =>
      p.relations.filter((r) => r.from === app.id).flatMap((rel) => {
        const to = elementById(p, rel.to);
        return to && !to.parent && BACKENDS.has(to.type) ? [{ app, to, rel }] : [];
      }),
    );
    const token = plain(identity.map((i) => fieldOf(i, "issues", "tokens", "token")).find(Boolean) ?? gateways.map((g) => g.check).find((c) => /jwt|token/i.test(c)) ?? "");
    return { actor, apps, how, identity, mfa, admin, open: OPEN.test(said), token, gateways, reaches, direct };
  });
}

// ---------------------------------------------------------------- sensitive data

const MARK_WORDS: Record<DataMark, string[]> = {
  personal: ["personal", "pii", "personal data"],
  secret: ["secret"],
  payment: ["payment", "pci", "card data"],
  encrypted: ["encrypted"],
};
const ruleWords = (rules: string) => rules.split(";").map((r) => r.trim().toLowerCase()).filter(Boolean);
export const hasMark = (rules: string, mark: DataMark) => ruleWords(rules).some((r) => MARK_WORDS[mark].includes(r));
/** A column's rules with a mark added or taken out (all its spellings), the other rules kept in order. */
export function withMark(rules: string, mark: DataMark, on: boolean): string {
  const rest = rules.split(";").map((r) => r.trim()).filter((r) => r && !MARK_WORDS[mark].includes(r.toLowerCase()));
  return [...rest, ...(on ? [mark] : [])].join("; ");
}
export const marksOf = (c: Column): DataClass[] => (["personal", "secret", "payment"] as DataClass[]).filter((k) => hasMark(c.rules, k));
/** Stored so that reading the column does not give the value away: encrypted, hashed or a token. */
export const isGuarded = (c: Column) => documented(`${c.name}; ${c.type}; ${c.rules}`, /hash|bcrypt|argon|scrypt|encrypt|tokeni[sz]ed|vault/i);

const PERSONAL = /(^|_)(e?mail|email_address|phone|mobile|tel|address|street|city|zip|postcode|postal_code|first_?name|last_?name|full_?name|surname|given_name|family_name|birth|birthday|birth_?date|dob|date_of_birth|gender|ssn|national_id|passport|id_number|tax_id|ip|ip_address|location|lat|lng|latitude|longitude|photo|avatar|salary|health|diagnosis|licen[cs]e_?(no|number))($|_)/i;
const PERSONAL_TABLES = /user|customer|person|people|contact|member|employee|patient|driver|guest|client|account|profile|owner|renter|student|staff/i;
const SECRET = /pass(word|wd)(_?hash)?$|^pwd$|secret|token|api_?key|private_?key|salt|recovery|mfa_|totp|otp_|^pin$|pin_code/i;
const PAYMENT = /card_?(number|no|num)|^pan$|cvv|cvc|iban|bank_?account|account_?number|sort_?code|routing_?number|card_?expiry|exp_?(month|year)|swift|^bic$/i;

/** What a column that is not marked yet looks like, from its name: personal, secret or payment data, or nothing. */
export function suggestedClass(t: Table, c: Column): DataClass | null {
  if (c.pk || c.fk || /_id$/i.test(c.name) || marksOf(c).length) return null;
  if (PAYMENT.test(c.name)) return "payment";
  if (SECRET.test(c.name)) return "secret";
  if (PERSONAL.test(c.name) || (/^(name|display_name)$/i.test(c.name) && PERSONAL_TABLES.test(t.name))) return "personal";
  return null;
}

export type SensitiveColumn = { col: Column; marks: DataClass[]; guarded: boolean; suggest: DataClass | null };
export type SensitiveStore = {
  db: PlanElement;
  encryption: string;
  tables: { table: Table; columns: SensitiveColumn[] }[];
  /** System-level parts with a line to the store or to one of its tables. */
  touchedBy: { el: PlanElement; kinds: string[] }[];
  counts: Record<DataClass, number>;
  suggested: number;
};
export const encryptionOf = (db: PlanElement) => fieldOf(db, "encryption", "encrypted", "encryption at rest", "at rest");

/** Every data store: its tables with what each column holds, how it is encrypted, and who reaches it. */
export function sensitiveStores(p: Project): SensitiveStore[] {
  const all = tablesOf(p);
  return p.elements
    .filter((e) => !e.parent && isDataStore(e.type))
    .map((db) => {
      const tables = all.filter((t) => t.db?.id === db.id).map((table) => ({
        table,
        columns: table.columns.map((col) => ({ col, marks: marksOf(col), guarded: isGuarded(col), suggest: suggestedClass(table, col) })),
      }));
      const keys = new Set([db.id, ...tables.flatMap((t) => (t.table.el ? [t.table.el.id] : []))]);
      const by = new Map<string, { el: PlanElement; kinds: string[] }>();
      for (const r of p.relations) {
        if (!keys.has(r.to)) continue;
        const from = topOf(p, r.from);
        if (!from || from.id === db.id) continue;
        const hit = by.get(from.id) ?? { el: from, kinds: [] };
        if (!hit.kinds.includes(r.kind)) hit.kinds.push(r.kind);
        by.set(from.id, hit);
      }
      const cols = tables.flatMap((t) => t.columns);
      const counts = { personal: 0, secret: 0, payment: 0 };
      for (const c of cols) for (const m of c.marks) counts[m]++;
      return { db, encryption: encryptionOf(db), tables, touchedBy: [...by.values()], counts, suggested: cols.filter((c) => c.suggest).length };
    });
}

// ---------------------------------------------------------------- keys and secrets

/** What a backend reaches with a key or password: data stores, brokers, outside systems. */
const NEEDS_KEY = new Set<ElementType>([
  "database", "nosql", "cache", "searchindex", "storage", "warehouse", "timeseries", "vector", "graphdb", "spreadsheet", "queue", "topic",
  "external", "enterprise", "mlmodel", "mcp",
]);

export type KeyNeed = { from: PlanElement; to: PlanElement; rel: Relation };

/** Lines from a backend to something it needs a key for, with no key listed for it and nothing written on the line. */
export function keyNeeds(p: Project): KeyNeed[] {
  const sec = securityOf(p);
  const out: KeyNeed[] = [];
  for (const r of p.relations) {
    const a = elementById(p, r.from);
    const b = elementById(p, r.to);
    if (!a || !b || a.parent || b.parent || !BACKENDS.has(a.type) || !NEEDS_KEY.has(b.type) || guardOf(p, r).authenticates) continue;
    if (sec.secrets.some((s) => s.for === b.id && s.usedBy.includes(a.id))) continue;
    if (!out.some((n) => n.from.id === a.id && n.to.id === b.id)) out.push({ from: a, to: b, rel: r });
  }
  return out;
}

/** Where a key is kept, from best to worst: a vault symbol, a managed secret store, an environment variable, a config file, the code. */
export type KeyPlace = "vault" | "store" | "env" | "config" | "code" | "none" | "unknown";

export function keyPlace(p: Project, s: Secret): { place: KeyPlace; label: string } {
  const el = s.storedIn ? elementById(p, s.storedIn) : undefined;
  if (el) return { place: el.type === "secrets" ? "vault" : "config", label: el.name };
  const t = s.storedIn.trim();
  if (!t) return { place: "none", label: "" };
  if (/\bcode\b|source|\brepo|\bgit\b|hard[- ]?coded|in the app/i.test(t)) return { place: "code", label: t };
  if (documented(t, /vault|\bkms\b|secrets? ?manager|secret store|parameter store|kubernetes secret|k8s secret|sealed|doppler|1password|\bhsm\b|platform secret|secret settings/i)) return { place: "store", label: t };
  if (/config|appsettings|\.env\b|dotenv|yaml|json|properties|settings file|\bfile\b/i.test(t)) return { place: "config", label: t };
  if (/\benv\b|environment/i.test(t)) return { place: "env", label: t };
  return { place: "unknown", label: t };
}

// ---------------------------------------------------------------- threats

export function readStride(text: string): Stride | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (/\bd?dos\b/.test(t)) return "denial";
  if (/\binfo|leak/.test(t)) return "disclosure";
  if (/privilege/.test(t)) return "elevation";
  return STRIDE.find((s) => s.id === t || s.label.toLowerCase() === t || s.letter.toLowerCase() === t || t.includes(s.id.slice(0, 5)))?.id ?? null;
}
export const strideText = (s: Stride) => STRIDE.find((x) => x.id === s)?.label.toLowerCase() ?? s;
export function readSeverity(text: string): Severity | null {
  const t = text.trim().toLowerCase();
  if (/^(high|critical|severe|h)$/.test(t)) return "high";
  if (/^(medium|med|moderate|m)$/.test(t)) return "medium";
  if (/^(low|minor|l)$/.test(t)) return "low";
  return null;
}
export function readThreatStatus(text: string): ThreatStatus | null {
  const t = text.trim().toLowerCase();
  if (/^(open|new|todo|to do|in progress)$/.test(t)) return "open";
  if (/^(handled|mitigated|done|fixed|closed|resolved)$/.test(t)) return "handled";
  if (/^(accepted|accept|risk accepted|wont fix|won't fix)$/.test(t)) return "accepted";
  return null;
}

/** Threats a part (or a line between zones) usually faces, less the ones already listed for it. */
export function suggestThreats(p: Project, on: string): Omit<Threat, "id">[] {
  const sec = securityOf(p);
  const el = elementById(p, on);
  const rel = el ? undefined : p.relations.find((r) => r.id === on);
  if (!el && !rel) return [];
  const fill = (s: string) =>
    s.replace(/\{name\}/g, el?.name ?? "").replace(/\{from\}/g, rel ? nameOf(p, rel.from) : "").replace(/\{to\}/g, rel ? nameOf(p, rel.to) : "");
  return threatTemplates(el ? el.type : "line")
    .map((t) => ({ on, stride: t.stride, severity: t.severity, status: "open" as const, threat: fill(t.threat), mitigation: fill(t.mitigation) }))
    .filter((t) => !sec.threats.some((x) => x.on === on && x.threat.trim().toLowerCase() === t.threat.toLowerCase()));
}

/** Parts that should have their threats looked at: the way in, sign-in, and stores that hold sensitive data. */
export function keyParts(p: Project): PlanElement[] {
  const ids = new Set(identityParts(p).map((e) => e.id));
  const sensitive = new Set(sensitiveStores(p).filter((s) => s.counts.personal + s.counts.secret + s.counts.payment > 0).map((s) => s.db.id));
  return p.elements.filter((e) => !e.parent && (ENTRIES.has(e.type) || ids.has(e.id) || sensitive.has(e.id) || e.type === "secrets"));
}

// ---------------------------------------------------------------- which fields belong to the Security section

const ENCRYPTION_KEYS = ["encryption", "encrypted", "encryption at rest", "at rest"];
/** The field a store's encryption is written in: the one it has, else "encryption". */
export const encryptionKey = (db: PlanElement) => ENCRYPTION_KEYS.find((k) => db.props.some(([key]) => key.trim().toLowerCase() === k)) ?? "encryption";

/**
 * The Security page that edits this field of this symbol, or null when the field is not a security one. These fields are
 * changed only in the Security section; elsewhere they show read-only, with the way there.
 */
export function securityPage(el: PlanElement, key: string): SecPage | null {
  const k = key.trim().toLowerCase();
  if (k === "zone" && !el.parent) return "zones";
  if (k === "auth" && el.type === "endpoint") return "access";
  if ((k === "auth" || k === "enters via") && (APPS.has(el.type) || el.type === "actor")) return "signin";
  if ((k === "auth check" || k === "rate limit") && (el.type === "gateway" || el.type === "loadbalancer")) return "signin";
  if (ENCRYPTION_KEYS.includes(k) && isDataStore(el.type) && !el.parent) return "data";
  if (el.type === "identity" && ["protocol", "mfa", "tokens"].includes(k)) return "signin";
  if (el.type === "waf" && k === "protects") return "zones";
  if (el.type === "secrets" && ["rotation", "access"].includes(k)) return "keys";
  return null;
}

/** The choices of who may call an endpoint, as the Who can do what page offers them. */
export type AccessChoice = "roles" | "signed-in" | "anyone" | "service";

/**
 * The auth text for a choice of who may call an endpoint: the roles by name (`Customer or Staff JWT`), any signed-in
 * person, anyone, or only other services. What is written stays when it already says that.
 */
export function authFor(choice: AccessChoice, now: string, kind: AccessKind, roles: string[]): string {
  if (choice === kind && now.trim()) return now;
  if (choice === "anyone") return "public";
  // Not "any signed-in user": a role named User would read it as that role only.
  if (choice === "signed-in") return "Signed in, any role";
  if (choice === "service") return "Service token (internal)";
  return roles.length ? `${roles.join(" or ")} JWT` : now;
}

/**
 * An auth text with a role let in or taken out: "Agent JWT" and Admin in gives "Agent or Admin JWT"; taking Admin out
 * again gives "Agent JWT". Nothing written, or public, becomes "<role> JWT".
 */
export function withRole(auth: string, role: string, on: boolean): string {
  const t = auth.trim();
  if (on) {
    if (!t || PUBLIC.test(t)) return `${role} JWT`;
    const m = /^(.*?)(\s+(?:jwt|token|session|sso|api key)\b.*)$/i.exec(t);
    return m && m[1].trim() ? `${m[1].trim()} or ${role}${m[2]}` : `${t} or ${role}`;
  }
  const name = roleTest(role).source.replace(/^\\b|\\b$/g, "");
  let out = t.replace(new RegExp(`\\s*(?:,|\\bor\\b)\\s*\\b${name}\\b`, "i"), "");
  if (out === t) out = t.replace(new RegExp(`\\b${name}\\b\\s*(?:,|\\bor\\b)?\\s*`, "i"), "");
  return out.replace(/\s{2,}/g, " ").replace(/^\s*(?:,|or)\s*/i, "").trim();
}

// ---------------------------------------------------------------- findings

export type SecArea = "access" | "signin" | "zones" | "data" | "keys" | "threats";
export type SecPage = "checks" | "zones" | "access" | "signin" | "data" | "keys" | "threats" | "checklist";
/**
 * One thing to fix. `key` names the check and what it is about (auth-missing:EP-01), so the team can accept it with
 * a reason; `page` and `focus` say where the Security section fixes it. `aiFix` says the fix for an AI, which writes the
 * files, where `fix` points people at a page of the app.
 */
export type Finding = { key: string; area: SecArea; severity: Severity; target: string; text: string; fix: string; page: SecPage; focus: string; aiFix?: string };

export const SEC_AREAS: { id: SecArea; label: string; page: SecPage }[] = [
  { id: "access", label: "Who can do what", page: "access" },
  { id: "signin", label: "Sign-in", page: "signin" },
  { id: "zones", label: "Trust zones", page: "zones" },
  { id: "data", label: "Sensitive data", page: "data" },
  { id: "keys", label: "Keys and secrets", page: "keys" },
  { id: "threats", label: "Threats", page: "threats" },
];
const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
export const checkOf = (key: string) => key.split(":")[0];

export function securityFindings(p: Project): { open: Finding[]; accepted: (Finding & { why: string })[] } {
  const all: Finding[] = [];
  const add = (f: Finding) => {
    if (!all.some((x) => x.key === f.key)) all.push(f);
  };
  const sec = securityOf(p);
  const tops = p.elements.filter((e) => !e.parent);

  // Who can do what: every endpoint says who may call it, and lets in the roles whose features need it.
  for (const g of accessTable(p).groups) {
    for (const row of g.rows) {
      const ep = row.ep;
      const label = `${ep.el.id} ${`${ep.method} ${ep.path}`.trim()}`;
      const at = { area: "access" as const, target: ep.el.id, page: "access" as const, focus: ep.el.id };
      if (row.kind === "missing") {
        add({ ...at, key: `auth-missing:${ep.el.id}`, severity: "high", text: `${label} does not say who may call it.`, fix: "Write its auth: the roles that may call it, by their actor names, or public if anyone may." });
      }
      if (row.kind === "anyone" && WRITES.test(ep.method) && !OPEN_BY_NATURE.test(ep.path) && !OWN_GUARD.test(ep.auth)) {
        add({ ...at, key: `auth-public:${ep.el.id}`, severity: "medium", text: `${label} changes data, and anyone may call it without signing in.`, fix: "Require sign-in, or keep it public on purpose with a rate limit and a captcha, and accept this with the reason." });
      }
      for (const fid of row.blocked) {
        const f = p.features.find((x) => x.id === fid);
        if (!f) continue;
        const names = f.actors.flatMap((a) => elementById(p, a)?.name ?? []);
        add({
          ...at, key: `role-denied:${ep.el.id}:${fid}`, severity: "medium",
          text: `${fid} ${f.name} is for ${listed(names)} and goes through ${label}, but its auth (${plain(ep.auth)}) lets ${names.length === 1 ? `no ${names[0]}` : "none of them"} call it.`,
          fix: `Add ${names.length === 1 ? names[0] : "the role that takes this step"} to its auth, or take the step out of the feature.`,
        });
      }
    }
  }

  // The way in: it checks callers, limits how often they call, and has a firewall in front when the internet reaches it.
  const fromPublic = (id: string) => p.relations.some((r) => r.to === id && zoneOf(p, r.from) === "public");
  const wafs = tops.filter((e) => e.type === "waf");
  for (const g of tops.filter((e) => ENTRIES.has(e.type))) {
    const routes = p.relations.some((r) => r.from === g.id);
    const at = { area: "access" as const, target: g.id, page: "signin" as const, focus: g.id };
    if (g.type === "gateway" && routes && !documented(fieldOf(g, "auth check", "auth"), AUTHENTICATION)) {
      add({ ...at, key: `no-auth-check:${g.id}`, severity: "medium", text: `${named(g)} does not say how it checks callers.`, fix: "Write its auth check field: how it verifies tokens, such as JWT verified with the identity provider." });
    }
    if (g.type === "gateway" && routes && !fieldOf(g, "rate limit", "rate limits", "throttling") && !/rate[- ]?limit|throttl/i.test(g.body)) {
      add({ ...at, key: `no-rate-limit:${g.id}`, severity: "medium", text: `${named(g)} has no rate limit, so one caller can flood what is behind it.`, fix: "Write its rate limit field, such as 100 requests a minute per user." });
    }
    if (zoneOf(p, g.id) !== "edge" || !fromPublic(g.id)) continue;
    const text = `${g.sub ?? ""} ${g.props.map(([, v]) => v).join(" ")} ${g.body}`;
    const covered =
      documented(text, /\bwaf\b|firewall|ddos|front ?door|cloudflare|cloud armor|shield/i) ||
      wafs.some((w) => p.relations.some((r) => r.from === w.id && r.to === g.id) || roleTest(g.name).test(fieldOf(w, "protects")) || /\b(all|every)\b/i.test(fieldOf(w, "protects")));
    if (!covered) {
      add({ key: `no-waf:${g.id}`, area: "zones", severity: "medium", target: g.id, page: "zones", focus: g.id, text: `${named(g)} takes traffic from the internet with no firewall (WAF) in front.`, fix: "Add a Firewall / WAF symbol with a line to it, or name the WAF or DDoS protection in its fields." });
    }
  }

  // Sign-in: every role says how it gets in, admins use MFA, and apps do not go around the gateway.
  for (const s of signIns(p)) {
    const at = { area: "signin" as const, target: s.actor.id, page: "signin" as const, focus: s.actor.id };
    if (!s.how.length && !s.open) {
      add({ ...at, key: `signin-missing:${s.actor.id}`, severity: "medium", text: `${named(s.actor)} does not say how they sign in.`, fix: "Write it in the actor's enters via field, or in the auth field of the app they use: SSO, a password with MFA, a magic link." });
    }
    if (s.admin && !s.mfa && !s.open) {
      add({ ...at, key: `admin-no-mfa:${s.actor.id}`, severity: "high", text: `${named(s.actor)} can change a lot, and their sign-in has no MFA.`, fix: "Require MFA for this role, and say so in the actor's enters via field or the app's auth field." });
    }
    for (const d of s.direct) {
      if (guardOf(p, d.rel).authenticates) continue;
      add({ ...at, key: `bypass-gateway:${d.rel.id}`, severity: "medium", target: d.rel.id, text: `${d.app.name} calls ${d.to.name} directly, so nothing in front of it checks the caller.`, fix: `Send the call through the gateway, or write on the line what protects it, such as a JWT checked by ${d.to.name}.` });
    }
  }

  // Trust zones: a line between zones says what protects it, and data stays in the private zone.
  for (const c of crossings(p)) {
    if (c.guard.encrypted && c.guard.authenticates) continue;
    add({
      key: `crossing:${c.rel.id}`, area: "zones", severity: c.severity, target: c.rel.id, page: "zones", focus: c.rel.id,
      text: `${nameOf(p, c.rel.from)} → ${nameOf(p, c.rel.to)} goes from the ${c.from} zone to the ${c.to} zone; ${[!c.guard.encrypted && "transport encryption", !c.guard.authenticates && "sender authentication"].filter(Boolean).join(" and ")} is not documented as enabled.`,
      fix: c.inbound ? "Write what protects the line: TLS, and how the caller proves who it is (a token, an API key, mTLS)." : "Write what protects the line: TLS, and the key it uses (list the key on the Keys page).",
      ...(c.inbound ? {} : { aiFix: "Write what protects the line in its auth: TLS, and the key it uses, listed in security.md." }),
    });
  }
  for (const r of p.relations) {
    const a = elementById(p, r.from);
    const b = elementById(p, r.to);
    if (!a || !b || (!isDataStore(b.type) && b.type !== "cache")) continue;
    const za = zoneOf(p, a.id);
    if (za !== "public" && za !== "edge") continue;
    if (b.type === "storage") {
      if (!r.auth?.trim()) add({ key: `store-direct:${r.id}`, area: "zones", severity: "low", target: r.id, page: "zones", focus: r.id, text: `${a.name} reaches ${b.name} directly.`, fix: "Hand out short-lived signed URLs from the backend, and write that on the line." });
    } else {
      add({ key: `db-exposed:${r.id}`, area: "zones", severity: "high", target: r.id, page: "zones", focus: r.id, text: `${a.name} reaches ${b.name} directly, from the ${za} zone.`, fix: "Only the backend should talk to a database: send the call through a service." });
    }
  }
  for (const e of tops) {
    if (!isDataStore(e.type) && e.type !== "secrets") continue;
    const z = zoneOf(p, e.id);
    if (z === "public" || z === "edge") add({ key: `zone-exposed:${e.id}`, area: "zones", severity: "high", target: e.id, page: "zones", focus: e.id, text: `${named(e)} is in the ${z} zone.`, fix: "Keep data and keys in the private zone: change its zone field." });
  }

  // Sensitive data: encrypted where it is stored, passwords hashed, no card numbers.
  for (const s of sensitiveStores(p)) {
    const holds = (["payment", "secret", "personal"] as DataClass[]).filter((k) => s.counts[k] > 0);
    const at = { area: "data" as const, target: s.db.id, page: "data" as const, focus: s.db.id };
    if (holds.length && !documented(s.encryption, AT_REST, true)) {
      add({ ...at, key: `data-unencrypted:${s.db.id}`, severity: holds.includes("personal") && holds.length === 1 ? "medium" : "high", text: `${named(s.db)} holds ${listed(holds)} data and does not say it is encrypted at rest.`, fix: "Write its encryption field, such as: AES-256 at rest, encrypted backups." });
    }
    for (const t of s.tables) {
      for (const c of t.columns) {
        const where = `${t.table.name}.${c.col.name}`;
        const focus = `${t.table.key}.${c.col.name}`;
        if (c.marks.includes("secret") && !c.guarded) {
          add({ ...at, focus, key: `secret-column:${focus}`, severity: "high", text: `${where} is secret and stored as it is.`, fix: "Store a slow hash (Argon2id or bcrypt) for a password, or encrypt it, and say so in its rules." });
        }
        if (/cvv|cvc/i.test(c.col.name) || ((c.marks.includes("payment") || c.suggest === "payment") && /card|^pan$/i.test(c.col.name) && !/token/i.test(`${c.col.name} ${c.col.rules}`))) {
          add({ ...at, focus, key: `payment-column:${focus}`, severity: "high", text: `${where} keeps card details.`, fix: "Keep cards only at the payment provider and store its token instead. Never store the CVV." });
        }
      }
    }
    const unmarked = s.tables.flatMap((t) => t.columns.filter((c) => c.suggest).map((c) => `${t.table.name}.${c.col.name}`));
    if (unmarked.length) {
      add({ ...at, key: `data-unmarked:${s.db.id}`, severity: "low", text: `${named(s.db)}: ${listed(unmarked.slice(0, 6))}${unmarked.length > 6 ? ` and ${unmarked.length - 6} more` : ""} look sensitive but are not marked.`, fix: "Mark them on the Sensitive data page, so the checks and an AI know what they hold.", aiFix: "Mark each in its column's rules: personal, secret or payment, or no mark when it is not." });
    }
  }

  // Keys: kept in a vault, rotated, and listed for every line that needs one.
  for (const s of sec.secrets) {
    const at = { area: "keys" as const, target: s.usedBy[0] ?? s.id, page: "keys" as const, focus: s.id };
    const name = `${s.id} ${s.name || "(no name)"}`;
    const { place, label } = keyPlace(p, s);
    if (place === "code") add({ ...at, key: `secret-place:${s.id}`, severity: "high", text: `${name} is kept in the code.`, fix: "Move it to a secrets vault or the platform's secret settings, and change it: everyone with the code has it." });
    if (place === "config") add({ ...at, key: `secret-place:${s.id}`, severity: "medium", text: `${name} is kept in ${label}.`, fix: "Keep it in a secrets vault or the platform's secret settings, and have the app read it from there." });
    if (place === "env") add({ ...at, key: `secret-place:${s.id}`, severity: "low", text: `${name} is kept in an environment variable.`, fix: "Fine when the platform keeps it secret; a vault also rotates it and logs who reads it." });
    if (place === "none") add({ ...at, key: `secret-place:${s.id}`, severity: "medium", text: `${name} does not say where it is kept.`, fix: "Say where it is kept: a secrets vault, or the platform's secret settings." });
    if (place === "unknown") add({ ...at, key: `secret-place:${s.id}`, severity: "medium", text: `${name}: the storage location (${label}) needs review.`, fix: "Specify a recognized secret store or storage method; a description alone does not establish protection." });
    if (!s.rotation.trim()) add({ ...at, key: `secret-rotation:${s.id}`, severity: "low", text: `${name} does not say how often it is changed.`, fix: "Write its rotation, such as every 90 days, and how the old one stops working." });
    if (!s.usedBy.length) add({ ...at, key: `secret-unused:${s.id}`, severity: "low", text: `${name} is not used by any part.`, fix: "Pick the parts that use it, or remove it." });
  }
  const needs = keyNeeds(p);
  for (const from of unique(needs.map((n) => n.from))) {
    const to = needs.filter((n) => n.from === from).map((n) => n.to.name);
    add({ key: `keys-missing:${from.id}`, area: "keys", severity: "low", target: from.id, page: "keys", focus: from.id, text: `${named(from)} talks to ${listed(to)}, and no key or password for ${to.length === 1 ? "it" : "them"} is listed.`, fix: "Add each on the Keys page: what it opens, who uses it and where it is kept.", aiFix: "List each in security.md under secrets: what it opens (for), who uses it (used by), where it is kept (stored in) and how often it changes (rotation)." });
  }

  // Threats: none left open at high, and the key parts have been looked at.
  for (const t of sec.threats) {
    if (t.removedTarget) add({ key: `threat-target:${t.id}`, area: "threats", severity: "medium", target: t.id, page: "threats", focus: t.id, text: `${t.id}: target ${t.removedTarget} was removed. The threat record has been preserved.`, fix: "Reassign it to an existing target or explicitly review it for the whole system." });
    if (t.status === "accepted" && !(t.acceptanceReason ?? t.mitigation).trim()) add({ key: `threat-acceptance:${t.id}`, area: "threats", severity: t.severity, target: t.on || t.id, page: "threats", focus: t.id, text: `${t.id} is accepted without a reason.`, fix: "Write a separate acceptance reason or reopen the threat." });
    if (t.status !== "open") continue;
    add({
      key: `threat-open:${t.id}`, area: "threats", severity: t.severity, target: t.on || t.id, page: "threats", focus: t.id,
      text: `${t.id} is open: ${t.threat || "(no text)"}${t.on ? ` (${nameOf(p, t.on)})` : ""}.`,
      fix: t.mitigation.trim() ? `Build and test the mitigation (${t.mitigation.trim().replace(/\.$/, "")}); mark handled only after explicit review and validation with evidence and reviewer recorded in security notes.` : "Write the mitigation, build and test it, then explicitly review and validate it before marking handled; record evidence and reviewer in security notes.",
    });
  }
  const bare = keyParts(p).filter((e) => !sec.threats.some((t) => t.on === e.id));
  if (bare.length) {
    add({ key: "threats-missing", area: "threats", severity: "low", target: bare[0].id, page: "threats", focus: bare[0].id, text: `No threats are listed yet for ${listed(bare.map((e) => e.name))}.`, fix: "On the Threats page, pick each and use Suggest threats, then keep the ones that apply.", aiFix: "Write two to four real threats for each in security.md, as the guide's Threat model section says." });
  }

  const why = new Map(sec.accepted.filter((a) => a.why.trim()).map((a) => [a.key, a.why]));
  all.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  return {
    open: all.filter((f) => !why.has(f.key)),
    accepted: all.filter((f) => why.has(f.key)).map((f) => ({ ...f, why: why.get(f.key) ?? "" })),
  };
}

/** Findings a checklist item is about, when it is one of the standard items. */
export function itemFindings(item: CheckItem, findings: Finding[]): Finding[] {
  const std = STANDARDS.find((s) => s.label.toLowerCase() === item.standard.trim().toLowerCase());
  const checks = std?.items.find((i) => i.text.toLowerCase() === item.text.trim().toLowerCase())?.checks;
  return checks ? findings.filter((f) => checks.includes(checkOf(f.key))) : [];
}

// ---------------------------------------------------------------- changing the plan

export function addSecret(sec: Security, s: Partial<Omit<Secret, "id">> = {}): string {
  const id = nextId("KEY", sec.secrets.map((x) => x.id));
  sec.secrets.push({ id, name: "", kind: "", for: "", usedBy: [], storedIn: "", rotation: "", note: "", ...s });
  return id;
}

export function addThreat(sec: Security, t: Partial<Omit<Threat, "id">> = {}): string {
  const id = nextId("THR", sec.threats.map((x) => x.id));
  sec.threats.push({ id, on: "", stride: "spoofing", severity: "medium", status: "open", threat: "", mitigation: "", acceptanceReason: "", ...t });
  return id;
}

export function addCheckItem(sec: Security, c: Partial<Omit<CheckItem, "id">> = {}): string {
  const id = nextId("CHK", sec.checklist.map((x) => x.id));
  sec.checklist.push({ id, standard: "", text: "", done: false, note: "", links: [], ...c });
  return id;
}

/** Add a standard's items the checklist does not have yet. Returns how many were added. */
export function addStandard(sec: Security, standardId: string): number {
  const std = STANDARDS.find((s) => s.id === standardId);
  if (!std) return 0;
  let n = 0;
  for (const item of std.items) {
    if (sec.checklist.some((c) => c.standard === std.label && c.text.toLowerCase() === item.text.toLowerCase())) continue;
    addCheckItem(sec, { standard: std.label, text: item.text });
    n++;
  }
  return n;
}

export function acceptFinding(sec: Security, key: string, why: string) {
  if (!why.trim()) return;
  const hit = sec.accepted.find((a) => a.key === key);
  if (hit) hit.why = why;
  else sec.accepted.push({ key, why });
}

/**
 * Preserve threats whose targets are gone, and remove dangling IDs in keys and checklist links;
 * on the threat model, flows drawn to or from them. Threats on shapes and flows drawn on the threat model only stay.
 */
export function pruneSecurity(p: Project) {
  const ids = new Set(p.elements.map((e) => e.id));
  const tm = p.threatModel;
  if (tm) {
    const shapes = new Set(tm.shapes.map((s) => s.id));
    tm.flows = tm.flows.filter((f) => (ids.has(f.from) || shapes.has(f.from)) && (ids.has(f.to) || shapes.has(f.to)));
  }
  const drawnOnly = new Set([...(tm?.shapes.map((s) => s.id) ?? []), ...(tm?.flows.map((f) => f.id) ?? [])]);
  const exists = (id: string) => ids.has(id) || drawnOnly.has(id) || p.relations.some((r) => r.id === id) || p.views.some((v) => v.frames.some((f) => f.id === id));
  if (tm) {
    for (const map of [tm.at, tm.facts, tm.kinds, tm.outOfScope]) for (const id of Object.keys(map)) if (!exists(id)) delete map[id];
    tm.hidden = tm.hidden.filter(exists);
  }
  const sec = p.security;
  if (!sec) return;
  const looksLikeId = (s: string) => /^[A-Z][A-Z0-9]*-\d+$/.test(s.trim());
  for (const t of sec.threats) {
    if (t.on && !exists(t.on)) {
      t.removedTarget = t.on;
      t.on = "";
    }
  }
  for (const s of sec.secrets) {
    s.usedBy = s.usedBy.filter((id) => ids.has(id));
    if (looksLikeId(s.for) && !ids.has(s.for)) s.for = "";
    if (looksLikeId(s.storedIn) && !ids.has(s.storedIn)) s.storedIn = "";
  }
  for (const c of sec.checklist) c.links = c.links.filter((id) => ids.has(id));
}
