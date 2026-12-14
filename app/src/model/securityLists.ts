// Fixed lists the Security section works from: trust zones, the STRIDE kinds of threat, classes of sensitive data,
// the threats a part of each kind usually faces, and the checklists (OWASP ASVS, GDPR) a team can add.

import type { ElementType, Severity, Stride, Zone } from "./types";
import { NEW_FLOWCHART_TYPES } from "./flowchart";

export const ZONES: { id: Zone; label: string; says: string }[] = [
  { id: "public", label: "Public", says: "Outside your control: people, their devices and apps, the internet and outside systems" },
  { id: "edge", label: "Edge", says: "The way in: CDN, firewall, load balancer and API gateway" },
  { id: "internal", label: "Internal", says: "Your own services, workers, queues and caches, on a private network" },
  { id: "private", label: "Private", says: "Where the data and keys live: databases, file storage and the secrets vault" },
];
export const ZONE_RANK: Record<Zone, number> = { public: 0, edge: 1, internal: 2, private: 3 };

/** The zone a part of each type is in unless its `zone` field says otherwise. Notes are in none. */
export const DEFAULT_ZONE: Partial<Record<ElementType, Zone>> = {
  actor: "public", team: "public", organization: "public",
  frontend: "public", mobile: "public", desktop: "public", cli: "public", kiosk: "public", extension: "public", screen: "public",
  uicomponent: "public", statestore: "public", analytics: "public",
  external: "public", device: "public", edge: "public", firmware: "public",
  cdn: "edge", waf: "edge", gateway: "edge", loadbalancer: "edge", dns: "edge", api: "edge", webhook: "edge", realtime: "edge",
  database: "private", nosql: "private", searchindex: "private", storage: "private", warehouse: "private", graphdb: "private",
  spreadsheet: "private", timeseries: "private", vector: "private", knowledge: "private", file: "private", entity: "private",
  audit: "private", secrets: "private",
};
export const NO_ZONE = new Set<ElementType>(["note", "adr", "question", "risk", "quality", ...NEW_FLOWCHART_TYPES]);

export const STRIDE: { id: Stride; letter: string; label: string; says: string }[] = [
  { id: "spoofing", letter: "S", label: "Spoofing", says: "Pretending to be someone or something else" },
  { id: "tampering", letter: "T", label: "Tampering", says: "Changing data or code without the right to" },
  { id: "repudiation", letter: "R", label: "Repudiation", says: "Doing something and denying it, with no proof either way" },
  { id: "disclosure", letter: "I", label: "Information disclosure", says: "Data seen by someone who should not see it" },
  { id: "denial", letter: "D", label: "Denial of service", says: "Making it slow or unavailable" },
  { id: "elevation", letter: "E", label: "Elevation of privilege", says: "Doing more than your role allows" },
];

export const SEVERITIES: { id: Severity; label: string }[] = [
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low" },
];

export type DataClass = "personal" | "secret" | "payment";
/** What a column's rules can say about it on the Sensitive data page. "encrypted" is not a class but a protection. */
export type DataMark = DataClass | "encrypted";
export const DATA_CLASSES: { id: DataClass; label: string; says: string }[] = [
  { id: "personal", label: "Personal", says: "Says who someone is or about them: name, email, phone, address, birth date, free text they wrote" },
  { id: "secret", label: "Secret", says: "Lets someone in: passwords, tokens, API keys, recovery codes. Store hashed or encrypted" },
  { id: "payment", label: "Payment", says: "Card or bank details. Best kept only at the payment provider, as a token" },
];
export const DATA_MARKS: DataMark[] = ["personal", "secret", "payment", "encrypted"];

/** Where a key can be kept, from best to worst. The first two are fine. */
export const KEY_PLACES = ["Secrets vault", "Environment variable", "Config file", "Code"] as const;
export const KEY_KINDS = ["API key", "Password", "Connection string", "Signing key", "Certificate", "Client secret", "Token"] as const;

type Template = { stride: Stride; severity: Severity; threat: string; mitigation: string };
type Group = { types: ElementType[]; threats: Template[] };

const APP_THREATS: Template[] = [
  { stride: "spoofing", severity: "high", threat: "Someone signs in to {name} as another user (phishing, a stolen session)", mitigation: "MFA for admins, short sessions, and secure HttpOnly cookies" },
  { stride: "disclosure", severity: "high", threat: "A script injected into {name} reads the user's data (XSS)", mitigation: "Escape everything shown, and set a strict Content Security Policy" },
  { stride: "disclosure", severity: "medium", threat: "Tokens kept by {name} are stolen from the device", mitigation: "Keep tokens in HttpOnly cookies or the platform's secure storage, never in localStorage" },
];

/** Threats a part of each kind usually faces. {name} is the part's name. */
const THREATS: Group[] = [
  {
    types: ["gateway", "loadbalancer", "api", "cdn", "waf", "realtime"],
    threats: [
      { stride: "denial", severity: "high", threat: "A flood of requests takes {name} down", mitigation: "Rate limits per user and per IP, a WAF in front, and autoscaling" },
      { stride: "spoofing", severity: "high", threat: "Requests with a stolen or forged token get through {name}", mitigation: "Check the token's signature, issuer, audience and expiry on every request; keep tokens short-lived" },
      { stride: "tampering", severity: "medium", threat: "Requests to {name} are read or changed on the way", mitigation: "HTTPS only, with HSTS; plain HTTP is refused" },
    ],
  },
  { types: ["frontend", "mobile", "desktop", "cli"], threats: APP_THREATS },
  {
    types: ["kiosk"],
    threats: [
      ...APP_THREATS,
      { stride: "spoofing", severity: "high", threat: "The next person at {name} carries on as the last one, who did not sign out", mitigation: "Sign out on its own after a short idle time, and never keep passwords on it" },
      { stride: "tampering", severity: "medium", threat: "Someone leaves {name}'s app and uses the device for something else", mitigation: "Lock it to the one app (kiosk mode), and cover the ports" },
    ],
  },
  {
    types: ["extension"],
    threats: [
      ...APP_THREATS,
      { stride: "disclosure", severity: "high", threat: "{name} can read every page the user opens", mitigation: "Ask only for the sites and permissions it uses, and check each update's permissions before it is published" },
    ],
  },
  {
    types: ["service", "server", "function", "worker", "job", "workflow", "mcp"],
    threats: [
      { stride: "elevation", severity: "high", threat: "A user makes {name} do something their role does not allow", mitigation: "Check the role and who owns the record in every use case, not only at the gateway" },
      { stride: "tampering", severity: "high", threat: "Input changes the queries {name} runs (injection)", mitigation: "Parameterised queries or an ORM, and validate every input" },
      { stride: "repudiation", severity: "medium", threat: "Someone denies a change made through {name}", mitigation: "Write who did what, and when, to an audit log" },
      { stride: "disclosure", severity: "medium", threat: "Errors or logs from {name} leak personal data or secrets", mitigation: "Log IDs, not personal data; send callers a generic error message" },
    ],
  },
  {
    types: ["database", "nosql", "warehouse", "searchindex", "vector", "timeseries", "graphdb", "spreadsheet", "storage", "file"],
    threats: [
      { stride: "disclosure", severity: "high", threat: "A leaked backup or disk of {name} exposes the data", mitigation: "Encrypt at rest and encrypt the backups" },
      { stride: "disclosure", severity: "high", threat: "Too many people or services can read {name}", mitigation: "Only the owning service's account can connect; network rules keep everything else out" },
      { stride: "tampering", severity: "medium", threat: "Someone with access to {name} changes rows by hand", mitigation: "A least-privilege account per service, no shared admin login, and an audit of admin access" },
    ],
  },
  {
    types: ["cache"],
    threats: [{ stride: "disclosure", severity: "medium", threat: "{name} is reachable without a password", mitigation: "Require a password and TLS, and keep it on the private network" }],
  },
  {
    types: ["queue", "topic", "event"],
    threats: [
      { stride: "spoofing", severity: "medium", threat: "A fake publisher sends messages to {name}", mitigation: "Separate credentials for each publisher and consumer; allow only known ones" },
      { stride: "tampering", severity: "medium", threat: "Messages on {name} are changed or sent twice", mitigation: "TLS, message IDs, and consumers that handle the same message twice" },
    ],
  },
  {
    types: ["identity"],
    threats: [
      { stride: "spoofing", severity: "high", threat: "Passwords are guessed or reused from other leaks (credential stuffing)", mitigation: "Rate limit sign-in, lock out after failures, and require MFA" },
      { stride: "elevation", severity: "high", threat: "A role is mapped wrongly and someone becomes an admin", mitigation: "Map roles from identity provider groups with a reviewed list; alert on every new admin" },
    ],
  },
  {
    types: ["external", "enterprise", "webhook"],
    threats: [
      { stride: "spoofing", severity: "high", threat: "A fake callback pretends to come from {name}", mitigation: "Check each callback's signature and timestamp" },
      { stride: "disclosure", severity: "medium", threat: "Data sent to {name} is kept or leaked there", mitigation: "Send only what it needs, and sign a data processing agreement" },
      { stride: "denial", severity: "medium", threat: "{name} is down or slow and holds everything up", mitigation: "Timeouts, retries with backoff, and a queue in between" },
    ],
  },
  {
    types: ["secrets"],
    threats: [{ stride: "disclosure", severity: "high", threat: "A stolen key from {name} works for months", mitigation: "Rotate keys, prefer short-lived credentials, and audit who reads them" }],
  },
  {
    types: ["actor"],
    threats: [{ stride: "spoofing", severity: "medium", threat: "Someone signs in as a {name}", mitigation: "A strong sign-in method, and MFA where the role can change or see a lot" }],
  },
  {
    types: ["agent"],
    threats: [
      { stride: "elevation", severity: "high", threat: "Text from a user or a document makes {name} ignore its instructions (prompt injection)", mitigation: "Treat what users and documents say as data, not instructions; check its answers; give it no more rights than the user it works for" },
      { stride: "tampering", severity: "high", threat: "{name} takes an action that cannot be undone, by mistake or because it was tricked", mitigation: "A person approves payments, deletions and messages sent out; limits on what each tool may do" },
      { stride: "repudiation", severity: "medium", threat: "No one can tell what {name} did, or why", mitigation: "Log each step, tool call and answer, with the user it acted for" },
    ],
  },
  {
    types: ["mlmodel", "prompt"],
    threats: [
      { stride: "elevation", severity: "high", threat: "Text from a user makes {name} ignore its instructions (prompt injection)", mitigation: "Keep instructions apart from what users write, and check the answer before it is used" },
      { stride: "disclosure", severity: "medium", threat: "Personal data sent to {name} is kept or used for training by the provider", mitigation: "Use a plan that keeps no data and does not train on it; send only what the task needs" },
      { stride: "denial", severity: "medium", threat: "Long or many requests to {name} run up a large bill", mitigation: "Limits per user, a cap on tokens per request, and an alert on spending" },
    ],
  },
  {
    types: ["aitool"],
    threats: [
      { stride: "elevation", severity: "high", threat: "The AI calls {name} with harmful input it was tricked into", mitigation: "Check the input, let it do only what the user may do, and ask a person before anything that cannot be undone" },
    ],
  },
  {
    types: ["knowledge"],
    threats: [
      { stride: "disclosure", severity: "high", threat: "A question pulls in documents from {name} the user may not see", mitigation: "Keep who may read each document, and filter the search by the user's rights" },
      { stride: "tampering", severity: "medium", threat: "A document in {name} carries hidden instructions for the AI", mitigation: "Take documents only from trusted sources, and treat what they say as data, not instructions" },
    ],
  },
  {
    types: ["notification"],
    threats: [
      { stride: "disclosure", severity: "medium", threat: "{name} puts personal data or a secret link where others can read it (a shared inbox, a lock screen)", mitigation: "Keep the message short, with no personal details; links expire and need sign-in" },
      { stride: "denial", severity: "medium", threat: "Someone makes {name} send floods of messages (sign-up or reset spam)", mitigation: "Rate limits per person and per address, and a captcha on public forms" },
      { stride: "spoofing", severity: "medium", threat: "Fake messages look like they come from {name}", mitigation: "SPF, DKIM and DMARC on the sending domain; never ask for passwords in a message" },
    ],
  },
  {
    types: ["certificate"],
    threats: [
      { stride: "denial", severity: "high", threat: "{name} runs out and the site stops working", mitigation: "Renew it on its own, and alert 30 days before it runs out" },
      { stride: "disclosure", severity: "high", threat: "The private key of {name} is copied", mitigation: "Keep the key in a vault or the platform's store, never in the code" },
    ],
  },
  {
    types: ["audit"],
    threats: [{ stride: "tampering", severity: "high", threat: "Someone changes or deletes {name} to hide what they did", mitigation: "Write-only access, no deleting, and a copy kept in a separate account" }],
  },
  {
    types: ["dns"],
    threats: [{ stride: "spoofing", severity: "high", threat: "Someone changes {name}'s records and takes over the domain", mitigation: "MFA and a transfer lock on the domain account; DNSSEC where it is offered" }],
  },
  {
    types: ["hosting"],
    threats: [{ stride: "tampering", severity: "high", threat: "A leaked deploy token lets someone change what runs on {name}", mitigation: "MFA on the account, and short-lived deploy credentials from the CI/CD pipeline (OIDC)" }],
  },
  {
    types: ["integration"],
    threats: [{ stride: "elevation", severity: "high", threat: "A stolen login to {name} reaches every system it connects", mitigation: "SSO with MFA, its own account for each connection, and only the rights each flow needs" }],
  },
  {
    types: ["analytics"],
    threats: [{ stride: "disclosure", severity: "medium", threat: "{name} collects personal data without consent", mitigation: "Ask first where the law says so, mask personal data, and keep events no longer than needed" }],
  },
  {
    types: ["cicd"],
    threats: [{ stride: "elevation", severity: "high", threat: "A pull request from outside runs {name} with the deploy keys", mitigation: "Deploy secrets only for protected branches, and short-lived cloud credentials (OIDC)" }],
  },
  {
    types: ["repo"],
    threats: [{ stride: "disclosure", severity: "high", threat: "A password or key is committed to {name}", mitigation: "Secret scanning on every push; change any secret that got in" }],
  },
  {
    types: ["registry"],
    threats: [{ stride: "tampering", severity: "high", threat: "A changed or poisoned image in {name} is deployed", mitigation: "Sign images, scan them, and deploy only signed images from the private registry" }],
  },
  {
    types: ["iac"],
    threats: [{ stride: "disclosure", severity: "high", threat: "The state of {name} holds passwords and keys", mitigation: "Keep the state in locked, encrypted storage, and take secrets from the vault" }],
  },
  {
    types: ["device", "edge", "firmware"],
    threats: [
      { stride: "tampering", severity: "high", threat: "Someone loads their own firmware onto {name}", mitigation: "Signed firmware updates and secure boot" },
      { stride: "spoofing", severity: "high", threat: "Every {name} ships with the same default password", mitigation: "A unique key or certificate per device, set when it is made" },
      { stride: "disclosure", severity: "medium", threat: "What {name} sends is read on the way", mitigation: "TLS on every connection, also on the local network" },
    ],
  },
];

/** A line between two zones: what travels on it can be read or changed. */
const LINE_THREATS: Template[] = [
  { stride: "tampering", severity: "medium", threat: "Traffic from {from} to {to} is read or changed on the way", mitigation: "TLS on the line, or mutual TLS between services" },
  { stride: "spoofing", severity: "medium", threat: "Something other than {from} calls {to}", mitigation: "{to} checks who is calling: a token, an API key or a client certificate" },
];

export function threatTemplates(type: ElementType | "line"): Template[] {
  if (type === "line") return LINE_THREATS;
  return THREATS.find((g) => g.types.includes(type))?.threats ?? [];
}

export type StandardItem = { text: string; checks?: string[] };
export type Standard = { id: string; label: string; says: string; items: StandardItem[] };

/** Checklists a project can add. `checks` names the kinds of security finding an item is about. */
export const STANDARDS: Standard[] = [
  {
    id: "asvs", label: "OWASP ASVS", says: "Starter security summaries inspired by ASVS; not a complete or versioned standard mapping",
    items: [
      { text: "Every endpoint checks who is calling and what their role allows", checks: ["auth-missing", "auth-public", "role-denied", "bypass-gateway"] },
      { text: "Passwords are hashed with a slow hash (Argon2id or bcrypt), never stored or logged as they are", checks: ["secret-column"] },
      { text: "Admins and other powerful accounts sign in with MFA", checks: ["admin-no-mfa"] },
      { text: "Sessions and tokens expire, and signing out ends them", checks: ["signin-missing"] },
      { text: "Every input is checked on the server, and queries are parameterised" },
      { text: "Pages encode what they show, and set a Content Security Policy" },
      { text: "HTTPS everywhere, with HSTS; no plain HTTP", checks: ["crossing"] },
      { text: "Keys and passwords live in a vault or the platform's secret store, never in code", checks: ["secret-place", "secret-rotation", "keys-missing"] },
      { text: "Personal and sensitive data is encrypted at rest and kept no longer than needed", checks: ["data-unencrypted", "data-unmarked", "payment-column"] },
      { text: "Sign-ins, failures and admin changes are logged, without personal data or secrets" },
      { text: "Rate limits protect sign-in and other expensive endpoints", checks: ["no-rate-limit", "no-waf"] },
      { text: "Dependencies are scanned for known weaknesses on every build" },
      { text: "Uploaded files are checked for type and size, and stored away from the code" },
      { text: "Errors show a generic message; the details go only to the logs" },
    ],
  },
  {
    id: "gdpr", label: "GDPR", says: "Starter privacy summaries; completion does not establish compliance",
    items: [
      { text: "Each kind of personal data has a purpose and a legal basis written down", checks: ["data-unmarked"] },
      { text: "Features collect only the personal data they need" },
      { text: "People can see, export and correct their data" },
      { text: "People can have their data deleted, and backups age out" },
      { text: "Each kind of personal data has a retention period" },
      { text: "Every processor (email, SMS, hosting) has a data processing agreement" },
      { text: "Personal data leaving the EU has a legal basis for the transfer" },
      { text: "A data breach can be found and reported within 72 hours" },
      { text: "Consent is asked for and recorded where it is the legal basis (cookies, marketing)" },
    ],
  },
];
