// Invented IT service desk used on first start and in Sample projects. Code paths and progress demonstrate the
// planner's Build workflow; they do not point to an implementation shipped with the planner.
// Stable IDs keep walkthroughs useful as the example grows. Opening it always creates an editable copy.

import { arrangeInner, arrangeSystem, placeMissing } from "./layout";
import { STANDARDS } from "./securityLists";
import type { Feature, Phase, PlanElement, Project, Relation, Scenario, Security, View } from "./types";

const el = (e: PlanElement) => e;
const tableBody = (description: string, rows: string[], rules: string[]) =>
  `${description}\n## Fields\n| field | type | rules |\n|---|---|---|\n${rows.map((row) => `| ${row} |`).join("\n")}\n## Rules\n${rules.map((rule) => `- ${rule}`).join("\n")}`;

const elements: PlanElement[] = [
  el({ id: "ACT-01", type: "actor", name: "Requester", slug: "requester", sub: "web · magic link",
    props: [["role", "Employee who reports an issue or asks for something"], ["enters via", "[[Requester Portal]] · email magic link"], ["can", "Create tickets, see own tickets, comment"], ["devices", "Desktop, mobile web"]],
    body: "An employee who needs help. Most sign in a few times a year.\n## Goals\n- Report a problem in under a minute\n- See progress without chasing the desk\n## Rules\n- Sign-in uses a single-use work-email link that expires after 15 minutes.\n- Requesters can read only their own tickets and public comments." }),
  el({ id: "ACT-02", type: "actor", name: "Agent", slug: "agent", sub: "web · SSO",
    props: [["role", "Service desk agent, L1 and L2"], ["enters via", "[[Agent Workspace]] · company SSO"], ["can", "Work assigned queues, reassign, resolve"], ["devices", "Desktop"]],
    body: "Works in the Agent Workspace all day.\n## Goals\n- Clear the queue before any SLA breaches\n- See the full ticket history in one view\n## Rules\n- Agents only see queues they belong to." }),
  el({ id: "ACT-03", type: "actor", name: "Admin", slug: "admin", sub: "web · SSO + MFA",
    props: [["role", "Configures the service desk"], ["enters via", "[[Admin Console]] · SSO + MFA"], ["can", "Users, roles, SLA policies, queues"], ["devices", "Desktop"]],
    body: "Configures the service desk: users, roles, SLA policies and queues.\n## Goals\n- Onboard a team without engineering help\n- Change SLA targets without a deploy\n## Rules\n- Every admin change is written to the audit log.\n- Session expires after 30 minutes idle." }),
  el({ id: "FE-01", build: "building", code: "apps/portal/", type: "frontend", name: "Requester Portal", slug: "requester-portal", sub: "Next.js",
    props: [["platform", "Web, responsive"], ["framework", "Next.js"], ["auth", "Magic link via [[Identity]]"], ["served from", "[[CDN]]"]],
    body: "## Screens\n- Home: my open tickets\n- New ticket form with attachments\n- Ticket detail with comments\n## Rules\n- Works on a 360px wide phone screen." }),
  el({ id: "FE-02", type: "frontend", name: "Agent Workspace", slug: "agent-workspace", sub: "React SPA",
    props: [["platform", "Web, desktop only"], ["framework", "React SPA"], ["auth", "SSO via [[Identity]]"], ["updates", "Refresh the queue every 30 seconds; manual refresh available"]],
    body: "## Screens\n- [[Agent Queue]] with SLA timers\n- Ticket detail with public and internal comments\n## Rules\n- Keep the current selection while refreshing.\n- Show stale data and Retry when a refresh fails.\n- Bulk actions and real-time push are outside this example's scope." }),
  el({ id: "FE-03", type: "frontend", name: "Admin Console", slug: "admin-console", sub: "React SPA",
    props: [["platform", "Web, desktop only"], ["framework", "React SPA"], ["auth", "SSO + MFA via [[Identity]]"]],
    body: "## Screens\n- Users and roles\n- SLA policies\n- Queues and routing rules\n- Audit log" }),
  el({ id: "CDN-01", build: "done", code: "infra/cdn/", type: "cdn", name: "CDN", slug: "cdn", sub: "static assets",
    props: [["provider", "Any edge CDN"], ["serves", "JS, CSS and images for all frontends"], ["cache", "Hashed assets 1 year, HTML not cached"]],
    body: "## Rules\n- Purge HTML on every release." }),
  el({ id: "GW-01", build: "done", code: "infra/gateway/nginx.conf", type: "gateway", name: "API Gateway", slug: "api-gateway", sub: "NGINX",
    props: [["tech", "NGINX"], ["auth check", "JWT signature, issuer, audience and expiry verified with [[Identity]]"], ["rate limit", "100 requests/min per user; sign-in also limited by IP"], ["protection", "Managed WAF and DDoS protection before the gateway"], ["routes", "/tickets, /admin/role-mappings, /auth"]],
    body: "Single entry point for all three frontends.\n## Rules\n- Reject requests without a valid token, except the explicitly public sign-in routes.\n- Use secure HttpOnly SameSite cookies; check Origin and a CSRF token on state-changing browser requests.\n- Strip caller-supplied identity headers and forward the verified identity over mTLS.\n- Add an X-Request-Id for tracing.\n- Public responses never cache ticket data." }),
  el({ id: "SVC-01", build: "building", code: "services/tickets/", type: "service", name: "Ticket Service", slug: "ticket-service", sub: "NestJS",
    props: [["language", "TypeScript, NestJS"], ["owns data", "Ticket tables in [[Tickets DB]]; private files in [[Ticket Attachments]]"], ["publishes", "ticket.created, ticket.assigned, ticket.resolved, ticket.commented"], ["scaling", "2 to 6 pods"]],
    body: "Owns the ticket lifecycle from submit to resolve.\n## API\n- [[POST /tickets]]\n- [[GET /tickets]]\n- [[GET /tickets/:id]]\n- [[PATCH /tickets/:id/assign]]\n- [[PATCH /tickets/:id/resolve]]\n- [[POST /tickets/:id/comments]]\n## Rules\n- Only Ticket Service writes to the ticket tables.\n- Every mutation commits an outbox record in the same transaction.\n- Ticket attachments remain private; the service streams them after checking current visibility." }),
  el({ id: "SVC-02", type: "service", name: "SLA Service", slug: "sla-service", sub: "Go",
    props: [["language", "TypeScript, NestJS scheduled worker"], ["reads", "[[Tickets DB]] read replica, SELECT only"], ["publishes", "sla.warning, sla.breached"], ["runs", "[[SLA Sweep]] every minute"]],
    body: "Checks open tickets against their assigned SLA policy; it exposes no public API. Policies are seeded for this example.\n## Rules\n- Warning at 80% of the target time, breach at 100%, using UTC elapsed time. Business-hours calendars are outside this example.\n- Repeated sweeps use the same event id: ticket id, alert type and SLA due time.\n- [[Notifications]] deduplicates delivery durably.\n- Replica lag over 30 seconds and a missed sweep raise an operational alert." }),
  el({ id: "SVC-03", type: "service", name: "Notifications", slug: "notifications", sub: "NestJS",
    props: [["language", "TypeScript, NestJS"], ["consumes", "ticket.*, sla.*"], ["sends via", "[[Email / SMS]]"], ["retries", "3 attempts with backoff, then events.dlq"], ["owns data", "notification_deliveries in [[Tickets DB]]"]],
    body: "## Rules\n- [[SendNotification]] uses one template per event type.\n- Deduplicate on event id and recipient in a durable delivery ledger.\n- Pass the delivery id as the provider's idempotency key, including after a timeout or crash.\n- Do not put ticket descriptions, attachments or internal comments in email. Send an authenticated portal link.\n- Acknowledge the event only after delivery state is saved; alert on the dead-letter queue." }),
  el({ id: "SVC-04", build: "building", code: "services/identity/", type: "service", name: "Identity", slug: "identity", sub: "NestJS",
    props: [["language", "TypeScript, NestJS"], ["sign-in", "Magic link, SSO (OIDC), MFA (TOTP)"], ["issues", "JWT, 15 min, plus refresh token"], ["federates", "[[Corporate IdP]]"]],
    body: "## Rules\n- Admin roles always require MFA, including a fresh MFA claim when changing access.\n- Roles are mapped from IdP groups on each sign-in.\n- Magic links expire after 15 minutes and can be used once; only a hash of a link token is stored.\n- Refresh tokens rotate on use and are revoked when an account is disabled.\n- [[UpdateRoleMapping]] records the actor, group and change in [[Audit Trail]]." }),
  el({ id: "DB-01", build: "done", code: "db/migrations/", type: "database", name: "Tickets DB", slug: "tickets-db", sub: "PostgreSQL 16",
    props: [["engine", "PostgreSQL"], ["owner", "[[Ticket Service]] owns ticket tables; [[Notifications]] owns notification_deliveries"], ["readers", "[[SLA Service]] via a restricted read replica"], ["encryption", "AES-256 at rest; encrypted backups with separate KMS keys"], ["backups", "Daily, plus 7 days point-in-time; quarterly restore exercise"], ["retention", "Ticket content and attachments: 12 months after resolution, then approved purge"]],
    body: "## Entities\n- [[tickets]], [[comments]], [[sla_policies]]\n- [[queues]], [[queue_members]], [[attachments]], [[outbox]]\n- [[notification_deliveries]]\n## Rules\n- Separate least-privilege database logins for each service.\n- Ticket Service alone writes ticket, queue, comment, attachment and outbox records.\n- Notifications can write only its delivery ledger. SLA Service can only read its restricted view.\n- User-visible deletion hides a ticket first. A reviewed retention job removes expired personal content and files; the audit trail keeps identifiers and actions, not ticket text.\n- Recovery objectives: RPO 15 minutes, RTO 4 hours. Verify them with a restore exercise." }),
  el({ id: "CA-01", type: "cache", name: "Cache", slug: "cache", sub: "Redis 7",
    props: [["engine", "Redis"], ["used by", "[[Ticket Service]]"], ["keys", "ticket:{id}:v{version}"], ["TTL", "60 seconds; explicit invalidation on mutations"], ["encryption", "TLS in transit; encrypted persistence"]],
    body: "## Rules\n- The cache is never the source of truth." }),
  el({ id: "MQ-01", type: "queue", name: "Event Bus", slug: "event-bus", sub: "RabbitMQ",
    props: [["engine", "RabbitMQ"], ["topics", "ticket.*, sla.*"], ["delivery", "At least once"], ["dead letters", "events.dlq"]],
    body: "## Rules\n- Consumers must handle the same event twice." }),
  el({ id: "EXT-01", type: "external", name: "Email / SMS", slug: "email-sms", sub: "provider API",
    props: [["type", "Third-party provider"], ["contract", "HTTPS API; idempotency keys retained for 7 days"], ["limits", "100 messages per second"], ["if down", "Retry with the same delivery id; dead-letter after 3 failures"]],
    body: "Outside our control. Only Notifications talks to it." }),
  el({ id: "EXT-02", type: "external", name: "Corporate IdP", slug: "corporate-idp", sub: "OIDC · SAML",
    props: [["type", "Customer identity provider"], ["protocol", "OIDC or SAML"], ["claims used", "email, groups"], ["owner", "Customer IT"]],
    body: "Groups map to roles: it-agents to Agent, it-admins to Admin." }),

  // Inside Ticket Service
  el({ id: "EP-01", build: "done", code: "services/tickets/src/tickets.controller.ts", type: "endpoint", name: "POST /tickets", slug: "api/post-tickets", parent: "SVC-01",
    props: [["method", "POST"], ["path", "/tickets"], ["auth", "Requester or Agent JWT"], ["request", "multipart form: title, description, priority?, attachments[]; Idempotency-Key header"], ["response", "201 { id, status }"], ["handled by", "[[CreateTicket]]"]],
    body: "## Errors\n- `400` title shorter than 5 or longer than 120 characters\n- `413` attachment over 10 MB\n## Rules\n- An Idempotency-Key header prevents double submits." }),
  el({ id: "EP-02", build: "done", code: "services/tickets/src/tickets.controller.ts", type: "endpoint", name: "GET /tickets/:id", slug: "api/get-ticket", parent: "SVC-01",
    props: [["method", "GET"], ["path", "/tickets/:id"], ["auth", "Requester JWT for own ticket; Agent JWT for own queues; Admin JWT with MFA"], ["response", "200 ticket with role-filtered comments and attachment metadata"], ["handled by", "[[GetTicket]]"]],
    body: "## Errors\n- `404` not found, or not visible to the caller" }),
  el({ id: "EP-03", type: "endpoint", name: "PATCH /tickets/:id/assign", slug: "api/assign-ticket", parent: "SVC-01",
    props: [["method", "PATCH"], ["path", "/tickets/:id/assign"], ["auth", "Agent JWT for own queues"], ["request", "{ assignee_id, expected_version }"], ["response", "200 ticket with version"], ["handled by", "[[AssignTicket]]"]],
    body: "## Errors\n- `403` agent is not in the ticket's queue\n- `409` ticket is already resolved" }),
  el({ id: "EP-04", type: "endpoint", name: "PATCH /tickets/:id/resolve", slug: "api/resolve-ticket", parent: "SVC-01",
    props: [["method", "PATCH"], ["path", "/tickets/:id/resolve"], ["auth", "Agent JWT for own queues"], ["request", "{ resolution_note, expected_version }"], ["response", "200 ticket with version"], ["handled by", "[[ResolveTicket]]"]],
    body: "## Errors\n- `400` note shorter than 10 characters\n- `409` ticket is already resolved" }),
  el({ id: "EP-05", type: "endpoint", name: "POST /tickets/:id/comments", slug: "api/add-comment", parent: "SVC-01",
    props: [["method", "POST"], ["path", "/tickets/:id/comments"], ["auth", "Requester JWT for own ticket; Agent JWT for own queues"], ["request", "{ body, internal?, expected_version }"], ["response", "201 comment"], ["handled by", "[[AddComment]]"]],
    body: "## Errors\n- `400` empty comment or over 5,000 characters\n- `403` requester attempts to set internal=true\n- `404` ticket not visible to the caller\n- `409` ticket changed since it was loaded\n## Rules\n- Render comments as escaped text, including in notification templates." }),
  el({ id: "UC-01", build: "done", code: "services/tickets/src/create-ticket.ts", type: "usecase", name: "CreateTicket", slug: "use-cases/create-ticket", parent: "SVC-01",
    props: [["input", "title, description, priority, attachment files, Idempotency-Key"], ["writes", "[[AttachmentStore]] and [[TicketRepository]]"], ["emits", "ticket.created"], ["returns", "ticket id and status"]],
    body: "## Steps\n- Validate the requester and input\n- Store attachments privately through [[AttachmentStore]]\n- Default priority to P3, select the queue and snapshot its SLA target\n- Commit the ticket, attachment metadata and outbox row atomically\n- Return the original result for a repeated Idempotency-Key\n## Rules\n- Attachment downloads always pass Ticket Service's current visibility check.\n- A cleanup job removes staged files left by a failed transaction.\n- EventPublisher reads committed outbox rows asynchronously; broker downtime does not lose a committed ticket.",
    flow: [
      { from: "GW-01", to: "EP-01", text: "POST /tickets with title, description and attachments" },
      { from: "EP-01", to: "UC-01", text: "CreateTicket(input)" },
      { text: "Check the title is 5 to 120 characters and each attachment is under 10 MB", fail: "400 for the title, 413 for an attachment; nothing is saved" },
      { text: "Default the priority to P3 when it is missing" },
      { from: "UC-01", to: "AD-04", text: "Stage validated attachments in private storage", fail: "503 if upload fails; do not create the ticket; clean staged objects" },
      { from: "UC-01", to: "AD-02", text: "Save the ticket with status new" },
      { from: "AD-02", to: "DB-01", text: "INSERT the ticket and an outbox row in one transaction", fail: "Rolled back; 500, and no event is sent" },
      { from: "EP-01", to: "GW-01", text: "201 { id, status }" },
      { from: "AD-03", to: "DB-01", text: "Background relay reads the committed outbox record" },
      { from: "AD-03", to: "MQ-01", text: "Publish ticket.created with a stable event id", fail: "Keep the outbox row pending and retry after broker recovery" },
    ] }),
  el({ id: "UC-02", build: "building", code: "services/tickets/src/get-ticket.ts", type: "usecase", name: "GetTicket", slug: "use-cases/get-ticket", parent: "SVC-01",
    props: [["reads", "[[TicketCache]], then [[TicketRepository]] on a miss"], ["checks", "Caller can see the ticket"]],
    body: "## Rules\n- Requesters may see their own tickets. Agents may see tickets in their queues. Admin access requires MFA.\n- Recheck visibility on every request before returning cached content.\n- Filter internal comments and agent-only fields for requesters.\n- A Redis failure falls through to PostgreSQL.",
    flow: [
      { from: "EP-02", to: "UC-02", text: "Load the ticket id and verified caller" },
      { from: "UC-02", to: "AD-02", text: "Check ownership or queue membership", fail: "Return 404 for a missing or invisible ticket" },
      { from: "UC-02", to: "AD-01", text: "Read cached ticket content; fall back to the repository on miss or cache error" },
      { text: "Remove internal comments and private agent fields for a requester" },
      { from: "UC-02", to: "EP-02", text: "Return the permitted ticket view" },
    ] }),
  el({ id: "UC-03", type: "usecase", name: "AssignTicket", slug: "use-cases/assign-ticket", parent: "SVC-01",
    props: [["input", "ticket id, agent id"], ["checks", "Agent is in the ticket's queue"], ["writes", "[[TicketRepository]]"], ["emits", "ticket.assigned"]],
    body: "## Rules\n- Only new or open tickets can be assigned.\n- Both caller and assignee must belong to the ticket's queue.\n- Update with expected_version; stale changes return 409.\n- Save status, assignee and outbox row in one transaction; an outbox consumer appends the correlated audit entry. Invalidate cached content.",
    flow: [
      { from: "EP-03", to: "UC-03", text: "Receive the assignee and expected ticket version" },
      { from: "UC-03", to: "AD-02", text: "Check both agents belong to the queue", fail: "403 for a queue outside the caller's membership" },
      { from: "AD-02", to: "DB-01", text: "Atomically update assignee, open status, version and outbox", fail: "409 on a stale version or a resolved ticket; roll back all writes" },
      { from: "UC-03", to: "AD-01", text: "Invalidate cached content after commit" },
      { from: "EP-03", to: "GW-01", text: "Return 200 with the updated ticket and version" },
    ] }),
  el({ id: "UC-04", type: "usecase", name: "ResolveTicket", slug: "use-cases/resolve-ticket", parent: "SVC-01",
    props: [["input", "ticket id, resolution note"], ["checks", "Note is at least 10 characters"], ["writes", "[[TicketRepository]]"], ["emits", "ticket.resolved"]],
    body: "## Rules\n- The agent belongs to the ticket's queue; the note has at least 10 characters.\n- Resolving a resolved ticket or a stale expected_version returns 409.\n- Save the resolution, status and outbox row atomically and invalidate cached content.",
    flow: [
      { from: "EP-04", to: "UC-04", text: "Receive the resolution note and expected version" },
      { text: "Check queue membership and note length", fail: "403 for denied access; 400 for a note shorter than 10 characters" },
      { from: "UC-04", to: "AD-02", text: "Commit resolved status, note, timestamp and outbox record", fail: "409 if already resolved or stale; leave the ticket unchanged" },
      { from: "UC-04", to: "AD-01", text: "Invalidate cached content after commit" },
      { from: "EP-04", to: "GW-01", text: "Return 200; the outbox relay later notifies the requester" },
    ] }),
  el({ id: "UC-05", type: "usecase", name: "AddComment", slug: "use-cases/add-comment", parent: "SVC-01",
    props: [["input", "ticket id, body, internal flag"], ["writes", "[[TicketRepository]]"], ["emits", "ticket.commented"]],
    body: "## Rules\n- Check current ticket visibility before writing.\n- A requester cannot set internal=true. Internal comments are hidden from requesters and notifications.\n- Save the comment and a ticket.commented outbox record atomically.\n- Invalidate cached content after commit.",
    flow: [
      { from: "EP-05", to: "UC-05", text: "Receive comment text, internal flag and expected version" },
      { text: "Check visibility, length and whether this role can add internal notes", fail: "404 for invisible tickets; 400 for invalid text; 403 for a requester setting internal=true" },
      { from: "UC-05", to: "AD-02", text: "Commit the comment, incremented ticket version and safe outbox record", fail: "409 for a stale version; the UI retains the draft" },
      { from: "UC-05", to: "AD-01", text: "Invalidate cached content" },
      { from: "EP-05", to: "GW-01", text: "Return 201; notification processing excludes internal notes" },
    ] }),
  el({ id: "AD-01", build: "done", code: "services/tickets/src/ticket.cache.ts", unplanned: true, type: "adapter", name: "TicketCache", slug: "adapters/ticket-cache", sub: "Redis client", parent: "SVC-01",
    props: [["talks to", "[[Cache]]"], ["keys", "ticket:{id}:v{version}"], ["TTL", "60 seconds"]],
    body: "## Rules\n- On a Redis error, fall through to the repository.\n- Cache content, never authorization decisions.\n- Invalidate after assign, resolve and comment mutations.\n- This invented implementation addition waits in Build for the architect to keep or remove it." }),
  el({ id: "AD-02", build: "done", code: "services/tickets/src/ticket.repository.ts", type: "adapter", name: "TicketRepository", slug: "adapters/ticket-repository", sub: "Prisma", parent: "SVC-01",
    props: [["talks to", "[[Tickets DB]]"], ["maps", "tickets, comments, queues, queue_members, attachments, outbox"], ["ORM", "Prisma"]],
    body: "## Entities\n- `tickets`: id, title, status, priority, requester_id, assignee_id, sla_due_at\n- `comments`: id, ticket_id, author_id, body, internal, created_at\n## Rules\n- The only code that writes the tickets tables." }),
  el({ id: "AD-03", type: "adapter", name: "EventPublisher", slug: "adapters/event-publisher", sub: "outbox", parent: "SVC-01",
    props: [["talks to", "[[Event Bus]]"], ["pattern", "Transactional outbox"], ["topics", "ticket.*"]],
    body: "## Rules\n- Poll committed [[outbox]] rows and publish with a stable event id.\n- Mark a row delivered after the broker acknowledges it.\n- A crash between publish and marking can send a duplicate; consumers deduplicate.\n- Back off during broker failures and alert when the oldest pending event is over 60 seconds old." }),

  // Tables inside Tickets DB
  el({ id: "ENT-01", build: "done", code: "db/migrations/001_tickets.sql", type: "entity", name: "tickets", slug: "entities/tickets", parent: "DB-01",
    props: [["stored in", "[[Tickets DB]]"], ["key", "id"]],
    body: tableBody("One row per ticket; Ticket Service owns all writes.", [
      "id | uuid | primary key", "title | text | personal; 5 to 120 characters", "description | text | personal",
      "status | text | new, open, resolved", "priority | text | P1 to P3, default P3",
      "requester_id | uuid | personal; directory subject id", "assignee_id | uuid | personal; nullable; directory subject id",
      "queue_id | uuid | fk → queues.id", "sla_policy_id | uuid | fk → sla_policies.id",
      "sla_due_at | timestamptz | deadline snapshot calculated on creation", "version | integer | optimistic lock, default 1",
      "idempotency_key | text | unique with requester_id", "resolution_note | text | personal; nullable until resolved",
      "created_at | timestamptz | default now()", "resolved_at | timestamptz | nullable", "deleted_at | timestamptz | nullable",
    ], ["Hide deleted tickets immediately. Purge personal content 12 months after resolution under the retention policy.", "Index requester_id, queue_id and sla_due_at; paginated lists never scan the entire table."]) }),
  el({ id: "ENT-02", build: "done", code: "db/migrations/002_comments.sql", type: "entity", name: "comments", slug: "entities/comments", parent: "DB-01",
    props: [["stored in", "[[Tickets DB]]"], ["key", "id"]],
    body: "## Fields\n| field | type | rules |\n|---|---|---|\n| id | uuid | primary key |\n| ticket_id | uuid | fk → tickets.id |\n| author_id | uuid | |\n| body | text | personal |\n| internal | boolean | hidden from the requester |\n| created_at | timestamptz | default now() |" }),
  el({ id: "ENT-03", type: "entity", name: "sla_policies", slug: "entities/sla-policies", parent: "DB-01",
    props: [["stored in", "[[Tickets DB]]"], ["key", "id"]],
    body: tableBody("Seeded elapsed-time targets; a ticket snapshots its deadline when opened.", [
      "id | uuid | primary key", "priority | text | unique; P1, P2 or P3", "resolve_mins | integer | positive; UTC elapsed minutes",
    ], ["Changing a policy affects new tickets only; existing deadlines need an explicit reviewed migration."]) }),

  // The portal demonstrates UI, state and API layers instead of stopping at one frontend box.
  el({ id: "SCR-01", type: "screen", name: "My Tickets", slug: "screens/my-tickets", parent: "FE-01",
    props: [["route", "/tickets"], ["shows", "Own tickets, status, last update"], ["actions", "New ticket, open ticket, next page"], ["states", "Loading, empty, error with Retry, ready"]],
    body: "## Rules\n- Load through [[TicketApiClient]]; the server enforces ownership.\n- Keep the filters in the URL. Paginate with a cursor, 25 tickets per page.\n- The empty state explains how to create the first ticket." }),
  el({ id: "SCR-02", build: "building", code: "apps/portal/app/tickets/new/page.tsx", type: "screen", name: "New Ticket", slug: "screens/new-ticket", parent: "FE-01",
    props: [["route", "/tickets/new"], ["shows", "Title, description, priority and [[AttachmentPicker]]"], ["actions", "Submit, cancel"], ["states", "Editing, invalid, submitting, failed, created"]],
    body: "## Rules\n- Keep input in [[TicketDraft]] after a failed submit.\n- Disable duplicate submission; retry with the same Idempotency-Key.\n- Show validation beside the field and focus the first invalid field.\n- Warn before leaving a non-empty draft; clear it only after a successful creation." }),
  el({ id: "SCR-03", type: "screen", name: "Ticket Detail", slug: "screens/ticket-detail", parent: "FE-01",
    props: [["route", "/tickets/:id"], ["shows", "Status, public timeline, safe attachment links"], ["actions", "Add a public comment, refresh"], ["states", "Loading, not found, ready, stale, save conflict"]],
    body: "## Rules\n- Render all user text escaped.\n- Never request or display internal comments for a requester.\n- On 409 preserve the draft comment and offer Reload; never silently overwrite newer work." }),
  el({ id: "UIC-01", type: "uicomponent", name: "AttachmentPicker", slug: "components/attachment-picker", parent: "FE-01",
    props: [["props", "Selected files, disabled, per-file errors"], ["events", "Add files, remove file"], ["limits", "Up to 5 files; 10 MB each; PDF, PNG or JPEG"]],
    body: "## States\n- Empty: choose files or drag them in\n- Selected: name, size, Remove button\n- Invalid: explain type, count or size limit\n## Rules\n- Keyboard users can choose and remove every file.\n- Client checks improve feedback; Ticket Service repeats validation using file contents." }),
  el({ id: "STATE-01", type: "statestore", name: "TicketDraft", slug: "state/ticket-draft", parent: "FE-01",
    props: [["tool", "React state"], ["holds", "Form fields, selected files, submit state, Idempotency-Key"], ["saved to", "Memory only"], ["changed by", "[[New Ticket]] and [[AttachmentPicker]]"]],
    body: "## Rules\n- Keep personal ticket text and file contents out of localStorage and analytics.\n- Reuse the submission key while retrying the same payload; a changed payload gets a new key.\n- Clear the draft on success or explicit discard." }),
  el({ id: "AD-05", type: "adapter", name: "TicketApiClient", slug: "adapters/ticket-api-client", parent: "FE-01",
    props: [["talks to", "[[API Gateway]]"], ["transport", "HTTPS, HttpOnly session cookie and CSRF header"], ["handles", "401, 404, 409, 413, 429 and offline errors"]],
    body: "## Rules\n- Abort obsolete reads when changing pages.\n- Retry reads with backoff; a write retry keeps its Idempotency-Key.\n- On session expiry keep the in-memory draft and request sign-in; never put a token in browser storage." }),
  el({ id: "SCR-04", type: "screen", name: "Agent Queue", slug: "screens/agent-queue", parent: "FE-02",
    props: [["route", "/queues/:id"], ["shows", "Allowed queue, assigned agent, SLA due time"], ["actions", "Filter, refresh, assign, resolve"], ["states", "Loading, empty queue, stale, conflict, ready"]],
    body: "## Rules\n- Query [[GET /tickets]] with a queue filter; the server checks membership.\n- Sort by earliest SLA due time and refresh every 30 seconds.\n- A 409 keeps the user's resolution draft and prompts a reload.\n- Internal comment controls are available only to agents." }),
  el({ id: "SCR-05", type: "screen", name: "Access Settings", slug: "screens/access-settings", parent: "FE-03",
    props: [["route", "/settings/access"], ["shows", "Directory group to application role mappings"], ["actions", "Change a mapping with fresh MFA"], ["states", "Loading, ready, saving, forbidden, provider unavailable"]],
    body: "## Rules\n- Confirm privilege increases before saving.\n- Explain when existing sessions will pick up a changed role.\n- Account activation and group membership remain in Corporate IdP; this screen manages role mappings only." }),

  // Background work, access management and attachment storage have real inner paths too.
  el({ id: "JOB-01", type: "job", name: "SLA Sweep", slug: "jobs/sla-sweep", parent: "SVC-02",
    props: [["schedule", "Every minute, UTC"], ["runs", "[[EvaluateSla]]"], ["concurrency", "One active sweep; recover from expired lease"]],
    body: "## Rules\n- Read open tickets in bounded batches.\n- Retry a failed batch on the next sweep.\n- Alert if there has been no successful sweep for 3 minutes." }),
  el({ id: "UC-06", type: "usecase", name: "EvaluateSla", slug: "use-cases/evaluate-sla", parent: "SVC-02",
    props: [["reads", "[[SlaReadModel]]"], ["emits", "sla.warning at 80%; sla.breached at 100%"], ["writes", "[[SlaEventPublisher]]"]],
    body: "## Rules\n- Skip resolved and deleted tickets.\n- Derive the event id from ticket id, alert type and the snapshotted deadline.\n- Repeated events are allowed; Notifications deduplicates delivery.\n- An event contains identifiers and timing, never the ticket description.",
    flow: [
      { from: "JOB-01", to: "UC-06", text: "Start a bounded sweep" },
      { from: "UC-06", to: "AD-06", text: "Read open tickets and snapshotted deadlines", fail: "Record the failed sweep and retry; do not manufacture deadlines" },
      { text: "Choose warning or breach using UTC elapsed time; skip resolved tickets" },
      { from: "UC-06", to: "AD-07", text: "Build a deterministic event id for this ticket, threshold and deadline" },
      { from: "AD-07", to: "MQ-01", text: "Publish sla.warning or sla.breached", fail: "Retry on the next sweep with the same event id" },
    ] }),
  el({ id: "AD-06", type: "adapter", name: "SlaReadModel", slug: "adapters/sla-read-model", parent: "SVC-02",
    props: [["talks to", "[[Tickets DB]] read replica"], ["access", "SELECT on a restricted ticket/deadline view"], ["batch", "500 tickets, cursor pagination"]],
    body: "## Rules\n- The SLA login cannot read comment text or write any table.\n- Report replica lag; reject a stale replica over 30 seconds behind." }),
  el({ id: "AD-07", type: "adapter", name: "SlaEventPublisher", slug: "adapters/sla-event-publisher", parent: "SVC-02",
    props: [["talks to", "[[Event Bus]]"], ["topics", "sla.warning, sla.breached"], ["delivery", "At least once; publisher confirms"]],
    body: "## Rules\n- Keep the same event id when retrying.\n- Use a dedicated publish-only broker identity." }),
  el({ id: "UC-07", type: "usecase", name: "SendNotification", slug: "use-cases/send-notification", parent: "SVC-03",
    props: [["input", "ticket.* or sla.* event"], ["checks", "[[DeliveryRepository]]"], ["sends", "[[MessageProvider]]"]],
    body: "## Rules\n- Delivery id is unique per event id, recipient and channel.\n- Do not deliver internal-comment text to requesters.\n- After an ambiguous timeout, retry the same provider idempotency key.\n- Retain delivery records for 30 days; replay events only inside that deduplication window.",
    flow: [
      { from: "MQ-01", to: "UC-07", text: "Consume a ticket or SLA event" },
      { from: "UC-07", to: "AD-09", text: "Claim or resume the delivery id", fail: "If already sent, acknowledge without sending again" },
      { from: "UC-07", to: "AD-08", text: "Send a safe template and authenticated portal link" },
      { from: "AD-08", to: "EXT-01", text: "HTTPS request with delivery id as Idempotency-Key", fail: "Retry up to 3 attempts, then dead-letter and alert" },
      { from: "UC-07", to: "AD-09", text: "Record the provider receipt and sent state before acknowledging" },
    ] }),
  el({ id: "AD-08", type: "adapter", name: "MessageProvider", slug: "adapters/message-provider", parent: "SVC-03",
    props: [["talks to", "[[Email / SMS]]"], ["auth", "Scoped provider API key over HTTPS"], ["timeout", "10 seconds"]],
    body: "## Rules\n- Redact the provider key and personal recipient fields from logs.\n- Respect 429 Retry-After; retry using the same delivery id." }),
  el({ id: "AD-09", type: "adapter", name: "DeliveryRepository", slug: "adapters/delivery-repository", parent: "SVC-03",
    props: [["talks to", "[[Tickets DB]]"], ["maps", "notification_deliveries"], ["access", "Dedicated notification ledger login"]],
    body: "## Rules\n- A unique constraint prevents two workers claiming the same delivery.\n- Persist attempt count, a recoverable processing lease and provider receipt.\n- This login cannot read ticket descriptions or modify ticket tables." }),
  el({ id: "EP-06", type: "endpoint", name: "PUT /admin/role-mappings/:groupId", slug: "api/update-role-mapping", parent: "SVC-04",
    props: [["method", "PUT"], ["path", "/admin/role-mappings/:groupId"], ["auth", "Admin JWT with fresh MFA"], ["request", "{ role, expected_version }"], ["response", "200 { groupId, role, version }"], ["handled by", "[[UpdateRoleMapping]]"]],
    body: "## Errors\n- `403` MFA missing or caller would remove their own last admin access\n- `409` mapping changed since it was loaded\n- `503` directory provider unavailable\n## Rules\n- Only Requester, Agent and Admin are valid application roles." }),
  el({ id: "UC-08", type: "usecase", name: "UpdateRoleMapping", slug: "use-cases/update-role-mapping", parent: "SVC-04",
    props: [["checks", "Admin role, fresh MFA, version and last-admin safeguard"], ["writes", "[[CorporateDirectory]] and [[Audit Trail]]"]],
    body: "## Rules\n- Read the old mapping and validate the requested change before calling the directory.\n- Audit the attempted change and the confirmed result with one correlation id.\n- On an ambiguous provider timeout, reconcile before reporting success.\n- Directory changes invalidate affected sessions; otherwise refreshed claims expire within 15 minutes.",
    flow: [
      { from: "EP-06", to: "UC-08", text: "Require Admin JWT with fresh MFA", fail: "403 with no directory change" },
      { from: "UC-08", to: "AD-10", text: "Read current mapping and version; protect the last admin" },
      { from: "UC-08", to: "AUD-01", text: "Record the requested access change and correlation id", fail: "Stop the change when the audit store is unavailable" },
      { from: "AD-10", to: "EXT-02", text: "Conditionally update the group mapping", fail: "409 for a stale version; reconcile an ambiguous timeout" },
      { from: "UC-08", to: "AUD-01", text: "Record the provider-confirmed outcome; retry auditing until durable" },
    ] }),
  el({ id: "AD-10", type: "adapter", name: "CorporateDirectory", slug: "adapters/corporate-directory", parent: "SVC-04",
    props: [["talks to", "[[Corporate IdP]]"], ["auth", "Scoped OAuth service token over HTTPS"], ["contract", "Versioned application-role mappings and session revocation"]],
    body: "## Rules\n- Keep role mappings in the directory, not in frontend state.\n- Use a least-privilege identity restricted to this application's groups." }),
  el({ id: "EP-08", type: "endpoint", name: "GET /tickets", slug: "api/list-tickets", parent: "SVC-01",
    props: [["method", "GET"], ["path", "/tickets"], ["auth", "Requester JWT for own tickets; Agent JWT for own queues; Admin JWT with MFA"], ["request", "cursor?, status?, queue_id?; limit up to 100"], ["response", "200 { items, next_cursor }"], ["handled by", "[[ListTickets]]"]],
    body: "## Rules\n- Resolve the ownership or queue filter on the server, before pagination.\n- Return summary fields only; never internal comments or attachment contents.\n## Errors\n- `400` invalid cursor or filter\n- `403` queue outside the caller's membership" }),
  el({ id: "UC-09", type: "usecase", name: "ListTickets", slug: "use-cases/list-tickets", parent: "SVC-01",
    props: [["reads", "[[TicketRepository]]"], ["checks", "Requester ownership or agent queue membership"], ["returns", "A bounded page of ticket summaries"]],
    body: "## Rules\n- Requester lists always filter by the verified subject, never a supplied requester_id.\n- Agent queue lists check queue_members on every request.\n- Sort stably by SLA due time and id; return a cursor for the next page.",
    flow: [
      { from: "EP-08", to: "UC-09", text: "Validate the cursor, limit and requested queue filter", fail: "400 for an invalid cursor or filter" },
      { from: "UC-09", to: "AD-02", text: "Apply verified ownership or current queue membership", fail: "403 for a queue outside the agent's membership" },
      { from: "AD-02", to: "DB-01", text: "Read one bounded page of summary fields ordered by deadline and id" },
      { from: "UC-09", to: "EP-08", text: "Return items and a next cursor, with no internal comments" },
    ] }),
  el({ id: "UIC-02", type: "uicomponent", name: "TicketList", slug: "components/ticket-list", parent: "FE-01",
    props: [["props", "Ticket summaries, next cursor, loading and error state"], ["events", "Open ticket, next page, retry"]],
    body: "## States\n- Loading skeleton\n- Empty list with New ticket action\n- Readable error with Retry\n- Summary rows with status, last update and keyboard navigation" }),
  el({ id: "UIC-03", type: "uicomponent", name: "PublicTimeline", slug: "components/public-timeline", parent: "FE-01",
    props: [["props", "Public comments and status changes; draft comment"], ["events", "Post comment, retry, reload after conflict"]],
    body: "## Rules\n- Display escaped plain text.\n- Preserve the comment draft through a failed request or 409.\n- The API filters internal notes before this component receives data." }),
  el({ id: "UIC-04", type: "uicomponent", name: "QueueTable", slug: "components/queue-table", parent: "FE-02",
    props: [["props", "Allowed queue summaries, SLA due time and selection"], ["events", "Open, assign, resolve, refresh"]],
    body: "## Rules\n- Use text and icons as well as color for SLA urgency.\n- Preserve selection while polling; show the last successful refresh time.\n- Keep keyboard focus on the affected row after an action." }),
  el({ id: "UIC-05", type: "uicomponent", name: "RoleMappingForm", slug: "components/role-mapping-form", parent: "FE-03",
    props: [["props", "Directory group, current role, version and MFA state"], ["events", "Confirm role change, reauthenticate, cancel"]],
    body: "## Rules\n- Explain the access being granted before confirmation.\n- Disable repeated saves; a stale version reloads the latest mapping.\n- Show an unconfirmed result when the directory times out." }),
  el({ id: "AD-04", type: "adapter", name: "AttachmentStore", slug: "adapters/attachment-store", parent: "SVC-01",
    props: [["talks to", "[[Ticket Attachments]]"], ["checks", "PDF, PNG or JPEG by content; at most 5 files, 10 MB each"], ["access", "Backend managed identity only"]],
    body: "## Rules\n- Generate object keys; never use an uploaded file name as a path.\n- Stage files privately and remove orphaned staging objects after 24 hours.\n- Stream downloads only after a fresh ticket visibility check, with attachment disposition and nosniff.\n- Malware scanning is an explicit open review item; do not treat validation as a malware check." }),
  el({ id: "STO-01", type: "storage", name: "Ticket Attachments", slug: "ticket-attachments", sub: "private object storage",
    props: [["provider", "S3-compatible object storage"], ["access", "Private bucket; Ticket Service managed identity"], ["encryption", "AES-256 at rest with KMS keys"], ["retention", "12 months after resolution; staging objects 24 hours"], ["zone", "private"]],
    body: "## Rules\n- Block public access and browser-direct uploads.\n- Store opaque object keys in [[attachments]], not public URLs.\n- Ticket Service authorizes every download.\n- Purge file versions and metadata together under the retention policy.\n- Back up object metadata with the database recovery exercise." }),
  el({ id: "AUD-01", type: "audit", name: "Audit Trail", slug: "audit-trail", sub: "append-only access log",
    props: [["records", "Access changes, ticket status changes, actor, time and correlation id"], ["stored in", "Managed append-only log, separate from the application database"], ["kept for", "12 months"], ["read by", "Admin with MFA; append-only service identities"], ["encryption", "AES-256 at rest and TLS in transit"], ["zone", "private"]],
    body: "## Rules\n- Services can append, not edit or erase past records.\n- Keep actor ids and actions; exclude ticket text, attachments, tokens and provider keys.\n- Alert if audit delivery fails; privileged access changes stop when their initial audit record cannot be saved." }),

  el({ id: "ENT-04", type: "entity", name: "queues", slug: "entities/queues", parent: "DB-01",
    props: [["stored in", "[[Tickets DB]]"], ["key", "id"]], body: tableBody("Routing and ownership for a support queue.", [
      "id | uuid | primary key", "name | text | unique", "lead_id | uuid | personal; directory subject id", "active | boolean | default true",
    ], ["Tickets retain their queue history when a queue is deactivated."]) }),
  el({ id: "ENT-05", type: "entity", name: "queue_members", slug: "entities/queue-members", parent: "DB-01",
    props: [["stored in", "[[Tickets DB]]"], ["key", "id"]], body: tableBody("The membership used by ticket authorization.", [
      "id | uuid | primary key", "queue_id | uuid | fk → queues.id", "agent_id | uuid | personal; unique with queue_id", "joined_at | timestamptz | default now()",
    ], ["Use the verified directory subject for agent_id. Recheck membership before every ticket read or mutation."]) }),
  el({ id: "ENT-06", type: "entity", name: "attachments", slug: "entities/attachments", parent: "DB-01",
    props: [["stored in", "[[Tickets DB]]"], ["key", "id"]], body: tableBody("Metadata only; bytes live in private Ticket Attachments storage.", [
      "id | uuid | primary key", "ticket_id | uuid | fk → tickets.id", "object_key | text | unique; opaque key",
      "file_name | text | personal; display only", "content_type | text | validated PDF, PNG or JPEG", "size_bytes | bigint | greater than 0, at most 10485760",
      "uploaded_by | uuid | personal; directory subject id", "created_at | timestamptz | default now()",
    ], ["An object key is not an authorization token. Every download checks the ticket's current visibility."]) }),
  el({ id: "ENT-07", type: "entity", name: "outbox", slug: "entities/outbox", parent: "DB-01",
    props: [["stored in", "[[Tickets DB]]"], ["key", "id"]], body: tableBody("Committed events awaiting broker confirmation.", [
      "id | uuid | primary key; stable event id", "ticket_id | uuid | fk → tickets.id", "event_type | text | ticket.created, ticket.assigned, ticket.resolved, ticket.commented",
      "payload | jsonb | identifiers and routing only; excludes ticket text", "created_at | timestamptz | default now()", "published_at | timestamptz | nullable until confirmed",
    ], ["Insert with the ticket mutation in the same transaction. Acknowledged events are retained 7 days for operational replay."]) }),
  el({ id: "ENT-08", type: "entity", name: "notification_deliveries", slug: "entities/notification-deliveries", parent: "DB-01",
    props: [["stored in", "[[Tickets DB]]"], ["owner", "[[Notifications]]"], ["key", "id"]], body: tableBody("Durable delivery ledger owned only by Notifications.", [
      "id | uuid | primary key; provider idempotency key", "event_id | text | unique with recipient_id and channel",
      "recipient_id | uuid | personal; directory subject id", "channel | text | email or SMS", "status | text | pending, processing, sent, failed",
      "attempts | integer | default 0", "lease_until | timestamptz | nullable; expired leases are recoverable", "provider_receipt | text | nullable", "created_at | timestamptz | default now()",
    ], ["Retain for 30 days; never replay older events without a reviewed recovery plan."]) }),
];

const rel: [string, string, string, string?, boolean?][] = [
  ["ACT-01", "FE-01", "uses"], ["ACT-02", "FE-02", "uses"], ["ACT-03", "FE-03", "uses"],
  ["CDN-01", "FE-01", "serves", "public static assets"], ["CDN-01", "FE-02", "serves", "public static assets"], ["CDN-01", "FE-03", "serves", "public static assets"],
  ["FE-01", "GW-01", "calls", "HTTPS, REST"], ["FE-02", "GW-01", "calls", "HTTPS, REST; queue polling"], ["FE-03", "GW-01", "calls", "HTTPS, REST"],
  ["GW-01", "SVC-01", "routes", "/tickets/*"], ["GW-01", "SVC-04", "verifies", "JWT on every request; /auth/* and /admin/role-mappings/*"],
  ["SVC-01", "DB-01", "reads/writes"], ["SVC-01", "CA-01", "caches", "ticket and queue reads"],
  ["SVC-01", "MQ-01", "publishes", "ticket.created, ticket.assigned, ticket.resolved, ticket.commented", true],
  ["SVC-02", "DB-01", "reads", "read replica"], ["SVC-02", "MQ-01", "publishes", "sla.warning, sla.breached", true],
  ["MQ-01", "SVC-03", "delivers", "ticket.*, sla.*", true], ["SVC-03", "EXT-01", "sends", "email and SMS"], ["SVC-04", "EXT-02", "federates", "OIDC or SAML"],
  ["GW-01", "EP-01", "routes"], ["GW-01", "EP-02", "routes"], ["GW-01", "EP-03", "routes"], ["GW-01", "EP-04", "routes"], ["GW-01", "EP-05", "routes"],
  ["EP-01", "UC-01", "calls"], ["EP-02", "UC-02", "calls"], ["EP-03", "UC-03", "calls"], ["EP-04", "UC-04", "calls"], ["EP-05", "UC-05", "calls"],
  ["UC-01", "AD-02", "writes"], ["UC-01", "AD-03", "emits", "ticket.created"],
  ["UC-02", "AD-01", "reads"], ["UC-02", "AD-02", "reads", "on a cache miss"],
  ["UC-03", "AD-02", "writes"], ["UC-03", "AD-03", "emits", "ticket.assigned"],
  ["UC-04", "AD-02", "writes"], ["UC-04", "AD-03", "emits", "ticket.resolved"],
  ["UC-05", "AD-02", "writes"], ["UC-05", "AD-03", "emits", "ticket.commented"],
  ["AD-01", "CA-01", "caches"], ["AD-02", "DB-01", "reads/writes"], ["AD-03", "MQ-01", "publishes", undefined, true],
  ["SVC-01", "STO-01", "reads/writes", "private attachments"], ["SVC-01", "AUD-01", "appends", "ticket status changes"],
  ["SVC-03", "DB-01", "reads/writes", "notification_deliveries only"], ["SVC-03", "SVC-04", "calls", "resolve recipient contact details through a service-only directory lookup"],
  ["SVC-04", "AUD-01", "appends", "access-change attempt and outcome"],
  ["FE-01", "EP-01", "uses"], ["FE-01", "EP-02", "uses"], ["FE-01", "EP-05", "uses"], ["FE-01", "EP-08", "uses"],
  ["FE-02", "EP-02", "uses"], ["FE-02", "EP-03", "uses"], ["FE-02", "EP-04", "uses"], ["FE-02", "EP-05", "uses"], ["FE-02", "EP-08", "uses"],
  ["FE-03", "EP-06", "uses"],
  ["SCR-01", "SCR-02", "navigates to"], ["SCR-01", "SCR-03", "navigates to"], ["SCR-02", "UIC-01", "contains"],
  ["SCR-01", "UIC-02", "uses"], ["SCR-03", "UIC-03", "uses"], ["SCR-04", "UIC-04", "uses"], ["SCR-05", "UIC-05", "uses"],
  ["SCR-04", "GW-01", "calls"], ["SCR-05", "GW-01", "calls"],
  ["SCR-01", "AD-05", "calls"], ["SCR-02", "STATE-01", "uses"], ["UIC-01", "STATE-01", "updates"], ["STATE-01", "AD-05", "calls"], ["SCR-03", "AD-05", "calls"], ["AD-05", "GW-01", "calls", "HTTPS session and CSRF header"],
  ["GW-01", "EP-06", "routes"], ["GW-01", "EP-08", "routes"], ["EP-08", "UC-09", "calls"], ["UC-09", "AD-02", "reads"],
  ["UC-01", "AD-04", "writes"], ["AD-04", "STO-01", "reads/writes"], ["AD-03", "DB-01", "reads/writes", "outbox only"],
  ["UC-03", "AD-01", "invalidates"], ["UC-04", "AD-01", "invalidates"], ["UC-05", "AD-01", "invalidates"],
  ["JOB-01", "UC-06", "runs"], ["UC-06", "AD-06", "reads"], ["AD-06", "DB-01", "reads", "restricted SLA view on the replica"],
  ["UC-06", "AD-07", "emits"], ["AD-07", "MQ-01", "publishes", "sla.warning, sla.breached", true],
  ["MQ-01", "UC-07", "delivers", "ticket.*, sla.*", true], ["UC-07", "AD-09", "reads/writes"], ["AD-09", "DB-01", "reads/writes", "notification_deliveries only"],
  ["UC-07", "AD-08", "calls"], ["AD-08", "EXT-01", "sends"],
  ["EP-06", "UC-08", "calls"], ["UC-08", "AD-10", "reads/writes"], ["AD-10", "EXT-02", "calls"], ["UC-08", "AUD-01", "appends"],
];
const relations: Relation[] = rel.map(([from, to, kind, note, async], i) => ({
  id: `R-${String(i + 1).padStart(3, "0")}`, from, to, kind, ...(note ? { note } : {}), ...(async ? { async } : {}),
}));
// Design controls are explicit on real runtime paths. "uses" links from apps to endpoints describe API ownership;
// runtime calls still go through the gateway, as the frontend adapter and feature steps show.
for (const r of relations) {
  if (r.kind === "uses" && r.from.startsWith("FE-") && r.to.startsWith("EP-")) r.kind = "depends on";
  if (r.from === "CDN-01") r.auth = "HTTPS; intentionally public static assets";
  else if (r.to === "DB-01") r.auth = "TLS; per-service database password and least-privilege grants";
  else if (r.to === "CA-01") r.auth = "TLS; dedicated Redis ACL password";
  else if (r.to === "STO-01") r.auth = "HTTPS; backend managed identity";
  else if (r.to === "AUD-01") r.auth = "TLS; append-only service identity token";
  else if (r.to === "EXT-01") r.auth = "HTTPS; scoped provider API key";
  else if (r.to === "EXT-02") r.auth = "HTTPS; OIDC or scoped OAuth service token";
  else if (r.to === "GW-01") r.auth = "HTTPS; secure HttpOnly session cookie and CSRF token";
  else if (r.from === "GW-01" || r.to === "SVC-04") r.auth = "mTLS; verified JWT or service token";
}

// Keys, threats, the OWASP checklist (a few items done) and one finding the team accepted.
const asvs = STANDARDS[0];
const security: Security = {
  secrets: [
    { id: "KEY-01", name: "Ticket database login", kind: "Password", for: "DB-01", usedBy: ["SVC-01", "AD-02", "AD-03"], storedIn: "Secrets vault", rotation: "Every 90 days with overlapping credentials", note: "Writes ticket-owned tables only." },
    { id: "KEY-02", name: "Email / SMS API key", kind: "API key", for: "EXT-01", usedBy: ["SVC-03", "AD-08"], storedIn: "Environment variable", rotation: "", note: "Example review task: define the rotation and revocation procedure before the operations release." },
    { id: "KEY-03", name: "JWT signing key", kind: "Signing key", for: "SVC-04", usedBy: ["SVC-04"], storedIn: "Secrets vault (HSM)", rotation: "Every 30 days; retain the previous verification key for one day", note: "Private signing material never reaches a frontend." },
    { id: "KEY-04", name: "SLA read-only database login", kind: "Password", for: "DB-01", usedBy: ["SVC-02", "AD-06"], storedIn: "Secrets vault", rotation: "Every 90 days", note: "SELECT on the SLA deadline view; no comment text and no writes." },
    { id: "KEY-05", name: "Notification ledger login", kind: "Password", for: "DB-01", usedBy: ["SVC-03", "AD-09"], storedIn: "Secrets vault", rotation: "Every 90 days", note: "Read/write only notification_deliveries." },
    { id: "KEY-06", name: "Broker service credentials", kind: "Password", for: "MQ-01", usedBy: ["SVC-01", "SVC-02", "SVC-03", "AD-03", "AD-07"], storedIn: "Secrets vault", rotation: "Every 90 days; one broker identity per service", note: "Publish and consume grants restricted to each service's routing keys." },
    { id: "KEY-07", name: "Directory service credential", kind: "Client secret", for: "EXT-02", usedBy: ["SVC-04", "AD-10"], storedIn: "Secrets vault", rotation: "Every 90 days with overlap", note: "Scoped to this application's role mappings and service-only contact lookup." },
    { id: "KEY-08", name: "Ticket cache login", kind: "Password", for: "CA-01", usedBy: ["SVC-01", "AD-01"], storedIn: "Secrets vault", rotation: "Every 90 days", note: "Redis ACL limits this identity to the ticket cache namespace." },
  ],
  threats: [
    { id: "THR-01", on: "GW-01", stride: "denial", severity: "high", status: "handled", threat: "A flood of requests takes API Gateway down", mitigation: "Per-user and per-IP limits, bounded upload sizes and static assets through the CDN; see the invented review evidence in security notes" },
    { id: "THR-02", on: "SVC-04", stride: "spoofing", severity: "high", status: "open", threat: "Sign-in links are guessed, leaked or reused", mitigation: "Single-use token hashes, 15-minute expiry and IP/account throttling; add replay and enumeration tests before the pilot" },
    { id: "THR-03", on: "DB-01", stride: "disclosure", severity: "high", status: "open", threat: "A backup or failed retention process exposes old ticket content", mitigation: "Separate KMS keys, restricted restore access and tested 12-month purging; the restore-and-purge exercise still needs evidence" },
    { id: "THR-04", on: "EP-05", stride: "elevation", severity: "medium", status: "open", threat: "A requester creates or reads an internal comment", mitigation: "Reject internal=true from requesters, filter reads and email templates, and test cached responses across roles" },
    { id: "THR-05", on: "STO-01", stride: "tampering", severity: "medium", status: "open", threat: "An uploaded attachment carries malware", mitigation: "Add quarantine, malware scanning and release only clean files before enabling uploads in the pilot; type validation alone is insufficient" },
    { id: "THR-06", on: "EXT-02", stride: "elevation", severity: "high", status: "open", threat: "A compromised directory group grants application administrator access", mitigation: "Fresh MFA for privilege changes, last-admin protection, least-privilege directory credentials and audit alerts; verify group-change and session-revocation tests before the access release" },
  ],
  checklist: asvs.items.map((item, i) => ({
    id: `CHK-${String(i + 1).padStart(2, "0")}`, standard: asvs.label, text: item.text, done: [0, 2, 6].includes(i),
    note: i === 0 ? "The gateway checks the JWT; each use case checks the role and the queue" : i === 2 ? "Admin Console signs in with SSO and MFA" : i === 6 ? "HTTPS only at the CDN and the gateway" : "",
    links: i === 0 ? ["GW-01", "SVC-01"] : i === 2 ? ["ACT-03", "FE-03"] : [],
  })),
  accepted: [
    { key: "secret-place:KEY-02", why: "Demo team decision: the platform encrypts this scoped key and redacts environment values; move to vault injection in the operations phase. Rotation remains an open task." },
    ...relations.filter((r) => r.from === "CDN-01").map((r) => ({ key: `crossing:${r.id}`, why: "Hashed frontend assets are intentionally public over HTTPS. They contain no credentials or ticket data; authenticated API traffic uses the gateway." })),
  ],
  notes: "## About this example\nAll data, code paths, progress and review evidence are invented. This is a design and learning sample, not a deployed service or a security certification.\n## Example review evidence\nTHR-01: demo reviewer, 22 October 2026. A synthetic load exercise returns 429 above the configured per-user and per-IP limits; ordinary traffic stays responsive. The handled status illustrates recording a review, not a claim about a shipped implementation.\n## Review exercises\n- Define KEY-02 rotation and revocation.\n- Validate single-use sign-in links and cross-role cached responses.\n- Record a backup restore and retention-purge exercise.\n- Add quarantine and malware scanning before pilot uploads are enabled.\nControls written in fields describe the intended design; open threats still require implementation, tests and explicit review.",
};

const at = (id: string, x: number, y: number, ref = false) => ({ id, x, y, ...(ref ? { ref } : {}) });

const views: View[] = [
  {
    id: "overview", name: "System overview", level: "Level 1 · system",
    items: [
      at("ACT-01", 0, 40), at("ACT-02", 0, 190), at("ACT-03", 0, 340),
      at("FE-01", 250, 40), at("FE-02", 250, 190), at("FE-03", 250, 340), at("CDN-01", 250, 500),
      at("GW-01", 500, 190),
      at("SVC-01", 740, 10), at("SVC-02", 740, 130), at("SVC-03", 740, 250), at("SVC-04", 740, 370),
      at("DB-01", 990, 10), at("CA-01", 990, 130), at("MQ-01", 990, 250), at("EXT-01", 990, 370), at("EXT-02", 990, 490),
    ],
    frames: [{ id: "GRP-FE", label: "Frontends", tone: "group", x: 228, y: 0, w: 234, h: 440, members: ["FE-01", "FE-02", "FE-03"] }],
  },
  {
    id: "inner-svc-01", name: "Ticket Service", owner: "SVC-01", level: "Level 2 · inside one service",
    items: [
      at("GW-01", 0, 190, true),
      at("EP-01", 250, 0), at("EP-02", 250, 95), at("EP-03", 250, 190), at("EP-04", 250, 285), at("EP-05", 250, 380),
      at("UC-01", 500, 0), at("UC-02", 500, 95), at("UC-03", 500, 190), at("UC-04", 500, 285), at("UC-05", 500, 380),
      at("AD-01", 742, 20), at("AD-02", 742, 190), at("AD-03", 742, 360),
      at("CA-01", 1010, 20, true), at("DB-01", 1010, 180, true), at("MQ-01", 1010, 360, true),
    ],
    frames: [{ id: "BND-SVC-01", tone: "boundary", x: 225, y: -50, w: 725, h: 540 }],
  },
  {
    id: "inner-db-01", name: "Tickets DB", owner: "DB-01", level: "Level 2 · inside one database",
    items: [at("ENT-03", 0, 0), at("ENT-01", 260, 0), at("ENT-02", 520, 0)],
    frames: [{ id: "BND-DB-01", tone: "boundary", x: -24, y: -40, w: 756, h: 150 }],
  },
];

const features: Feature[] = [
  {
    id: "FEAT-001", slug: "feat-001-submit-a-ticket", name: "Submit a ticket", status: "In progress", priority: "P1", actors: ["ACT-01"], phase: "PH-1",
    touches: ["ACT-01", "FE-01", "GW-01", "SVC-01", "DB-01", "STO-01", "MQ-01", "SVC-03", "EXT-01"],
    story: "As a requester, I want to report an issue with a title, description and attachments, so the service desk can fix it.",
    criteria: [
      { done: true, text: "Form checks the title is 5 to 120 characters" },
      { done: true, text: "Ticket is saved with status `new` and a priority" },
      { done: false, text: "Requester gets a confirmation email within 1 minute" },
      { done: false, text: "Up to five private PDF or image attachments are validated and stored" },
      { done: false, text: "Ticket appears in the agent queue within its next 30-second refresh" },
    ],
    steps: {
      "FE-01": [
        { from: "SCR-02", to: "STATE-01", text: "Keep the draft and a submission key in memory." },
        { from: "UIC-01", to: "STATE-01", text: "Validate file count, type and size for immediate feedback." },
        { from: "STATE-01", to: "AD-05", text: "Submit once; a retry keeps the same Idempotency-Key." },
        { from: "AD-05", to: "GW-01", text: "Send the authenticated multipart request with its CSRF token." },
      ],
      "SVC-01": [
        { from: "GW-01", to: "EP-01", text: "Requester submits the form. The gateway has already checked the JWT." },
        { from: "EP-01", to: "UC-01", text: "Validate title length (5 to 120) and attachment size." },
        { from: "UC-01", to: "AD-04", text: "Validate and privately stage the attachment files." },
        { from: "UC-01", to: "AD-02", text: "Save the ticket with status new and a snapshotted SLA deadline." },
        { from: "AD-02", to: "DB-01", text: "Commit the ticket, attachment metadata and outbox row atomically." },
        { text: "POST /tickets returns 201 with the new ticket id." },
        { from: "AD-03", to: "MQ-01", text: "The background outbox relay publishes ticket.created after commit." },
      ],
      "SVC-03": [
        { from: "MQ-01", to: "UC-07", text: "Receive ticket.created." },
        { from: "UC-07", to: "AD-09", text: "Claim a durable, unique delivery id." },
        { from: "UC-07", to: "AD-08", text: "Send a confirmation link with that idempotency key." },
      ],
    },
  },
  {
    id: "FEAT-002", slug: "feat-002-assign-and-resolve", name: "Assign and resolve", status: "Planned", priority: "P1", actors: ["ACT-02"], phase: "PH-1",
    touches: ["ACT-02", "FE-02", "GW-01", "SVC-01", "DB-01", "CA-01", "AUD-01", "MQ-01", "SVC-03", "EXT-01"],
    story: "As an agent, I want to pick up tickets from my queue, work them and resolve them, so requesters get help in order of urgency.",
    criteria: [
      { done: false, text: "Queue sorts by SLA due time" },
      { done: false, text: "Assigning a ticket notifies the requester" },
      { done: false, text: "Resolving asks for a resolution note" },
      { done: false, text: "Stale assignments return 409 and preserve the agent's draft" },
      { done: false, text: "An agent cannot work a ticket outside their queues" },
    ],
    steps: {
      "FE-02": [
        { from: "SCR-04", to: "UIC-04", text: "Show the allowed queue ordered by SLA deadline." },
        { from: "SCR-04", to: "GW-01", text: "Send the selected assignment or resolution with its expected version." },
      ],
      "SVC-01": [
        { from: "GW-01", to: "EP-03", text: "Agent assigns the ticket to themself." },
        { from: "EP-03", to: "UC-03", text: "Check the agent is in the ticket's queue." },
        { from: "UC-03", to: "AD-02", text: "Set the assignee and status open." },
        { from: "AD-02", to: "DB-01", text: "Commit the version-checked update and ticket.assigned outbox row." },
        { from: "UC-03", to: "AD-01", text: "Invalidate cached content; the relay delivers the event after commit." },
        { from: "GW-01", to: "EP-04", text: "Later, the agent resolves with a note." },
        { from: "EP-04", to: "UC-04", text: "Require a note of at least 10 characters." },
        { from: "UC-04", to: "AD-02", text: "Commit resolved status, note, timestamp and ticket.resolved outbox row." },
        { from: "UC-04", to: "AD-01", text: "Invalidate cached content after commit." },
      ],
      "SVC-03": [
        { from: "MQ-01", to: "UC-07", text: "Receive committed assignment or resolution events." },
        { from: "UC-07", to: "AD-09", text: "Deduplicate delivery to the requester." },
        { from: "UC-07", to: "AD-08", text: "Send the safe status-change template and ticket link." },
      ],
    },
  },
  {
    id: "FEAT-003", slug: "feat-003-sla-breach-alert", name: "SLA breach alert", status: "Planned", priority: "P2", actors: ["ACT-02"], phase: "PH-2",
    touches: ["ACT-02", "FE-02", "SVC-02", "DB-01", "MQ-01", "SVC-03", "EXT-01"],
    story: "As an agent, I want a warning before a ticket breaches its SLA, so I can act in time.",
    criteria: [
      { done: false, text: "Warning sent at 80% of the target time" },
      { done: false, text: "Breach alert goes to the agent and the queue lead" },
      { done: false, text: "Repeated sweeps and event replay send one notification per threshold, deadline and recipient" },
      { done: false, text: "A failed sweep or delivery is visible and can be retried" },
    ],
    steps: {
      "FE-02": [
        { from: "SCR-04", to: "UIC-04", text: "Show the current deadline and its urgency without relying on color alone." },
      ],
      "SVC-02": [
        { from: "JOB-01", to: "UC-06", text: "Run once a minute and skip resolved tickets." },
        { from: "UC-06", to: "AD-06", text: "Read deadlines using the read-only replica view." },
        { from: "UC-06", to: "AD-07", text: "Create a stable warning or breach event id." },
        { from: "AD-07", to: "MQ-01", text: "Publish; retry the same id after a broker failure." },
      ],
      "SVC-03": [
        { from: "MQ-01", to: "UC-07", text: "Deliver the SLA event." },
        { from: "UC-07", to: "AD-09", text: "Deduplicate the delivery to the agent and queue lead." },
        { from: "UC-07", to: "AD-08", text: "Send a safe alert with a workspace link." },
      ],
    },
  },
  {
    id: "FEAT-004", slug: "feat-004-manage-users-and-roles", name: "Manage access", status: "Backlog", priority: "P2", actors: ["ACT-03"], phase: "PH-3",
    touches: ["ACT-03", "FE-03", "GW-01", "SVC-04", "EXT-02", "AUD-01"],
    story: "As an admin, I want to map directory groups to application roles, so access stays correct while account lifecycle remains in the corporate directory.",
    criteria: [
      { done: false, text: "Map an IdP group to a role" },
      { done: false, text: "Fresh MFA and the last-admin safeguard protect privilege changes" },
      { done: false, text: "Every change appears in the audit log" },
      { done: false, text: "A directory timeout is reconciled before the UI claims success" },
    ],
    steps: {
      "FE-03": [
        { from: "SCR-05", to: "UIC-05", text: "Review the proposed group-to-role change and confirm it." },
        { from: "SCR-05", to: "GW-01", text: "Submit only with fresh MFA and the loaded version." },
      ],
      "SVC-04": [
        { from: "GW-01", to: "EP-06", text: "Accept a versioned group mapping change from an admin with fresh MFA." },
        { from: "EP-06", to: "UC-08", text: "Validate the role, version and last-admin safeguard." },
        { from: "UC-08", to: "AUD-01", text: "Durably record the attempted change before applying it." },
        { from: "UC-08", to: "AD-10", text: "Update the mapping with the directory's version check." },
        { from: "UC-08", to: "AUD-01", text: "Record the confirmed outcome with the same correlation id." },
      ],
    },
  },
  {
    id: "FEAT-005", slug: "feat-005-track-my-ticket", name: "Track my ticket", status: "In progress", priority: "P1", actors: ["ACT-01"], phase: "PH-1",
    touches: ["ACT-01", "FE-01", "GW-01", "SVC-01", "DB-01", "CA-01"],
    story: "As a requester, I want to see my ticket's progress and public timeline, so I know what is happening without chasing the desk.",
    criteria: [
      { done: false, text: "My Tickets lists only the signed-in requester's tickets with cursor pagination" },
      { done: true, text: "A missing or invisible ticket returns 404" },
      { done: false, text: "Cached and uncached responses both hide internal comments" },
      { done: false, text: "Loading, empty, stale and failed states explain what to do next" },
    ],
    steps: {
      "FE-01": [
        { from: "SCR-01", to: "AD-05", text: "Load the caller's ticket summaries." },
        { from: "SCR-01", to: "SCR-03", text: "Open a ticket from the list." },
        { from: "SCR-03", to: "AD-05", text: "Fetch the current permitted detail through the gateway." },
      ],
      "SVC-01": [
        { from: "GW-01", to: "EP-08", text: "List only tickets owned by the verified requester." },
        { from: "EP-08", to: "UC-09", text: "Apply the ownership filter before cursor pagination." },
        { from: "GW-01", to: "EP-02", text: "Read the selected ticket." },
        { from: "EP-02", to: "UC-02", text: "Recheck visibility, then filter the returned content for this role." },
      ],
    },
  },
  {
    id: "FEAT-006", slug: "feat-006-discuss-a-ticket", name: "Discuss a ticket", status: "Planned", priority: "P1", actors: ["ACT-01", "ACT-02"], phase: "PH-1",
    touches: ["ACT-01", "ACT-02", "FE-01", "FE-02", "GW-01", "SVC-01", "DB-01", "CA-01", "MQ-01", "SVC-03", "EXT-01"],
    story: "As a requester or agent, I want to add context to a ticket, while agents keep internal notes private.",
    criteria: [
      { done: false, text: "A requester can add a public comment to their own ticket" },
      { done: false, text: "Only a queue agent can create an internal note" },
      { done: false, text: "Blank or oversized comments fail without losing the typed draft" },
      { done: false, text: "Internal note contents never appear in requester responses or notifications" },
    ],
    steps: {
      "FE-01": [
        { from: "SCR-03", to: "UIC-03", text: "Keep the public comment draft and show validation." },
        { from: "SCR-03", to: "AD-05", text: "Submit through the gateway; retain the draft on a conflict." },
      ],
      "FE-02": [
        { text: "The agent ticket view distinguishes a public reply from an internal note before submission." },
      ],
      "SVC-01": [
        { from: "GW-01", to: "EP-05", text: "Send comment text, internal flag and expected ticket version." },
        { from: "EP-05", to: "UC-05", text: "Check visibility, length and whether the caller may add an internal note." },
        { from: "UC-05", to: "AD-02", text: "Commit the comment and notification-safe outbox record atomically." },
        { from: "UC-05", to: "AD-01", text: "Invalidate cached content after commit." },
      ],
      "SVC-03": [
        { from: "MQ-01", to: "UC-07", text: "Consume the comment event and skip requester delivery for an internal note." },
        { from: "UC-07", to: "AD-08", text: "Send only a safe public update link, not comment contents." },
      ],
    },
  },
];

const phases: Phase[] = [
  { id: "PH-1", name: "Ticket pilot", goal: "Let one support queue receive, discuss and resolve tickets safely. Review sign-in, cached authorization and attachment scanning before enabling pilot uploads.", release: true },
  { id: "PH-2", name: "Reliable operations", goal: "Add SLA alerts, deduplicated delivery and verified restore/retention procedures. Define and rehearse provider-key rotation.", release: true },
  { id: "PH-3", name: "Access administration", goal: "Let admins manage application role mappings with fresh MFA, audit evidence and safe recovery from directory failures.", release: true },
];

// Scenarios show ordered business journeys; a feature can participate in more than one.
const scenarios: Scenario[] = [
  {
    id: "SCN-001", slug: "scn-001-get-help-with-a-problem", name: "Get help with a problem",
    goal: "An employee reports a problem, follows its progress and adds context. An agent assigns and resolves it, and the employee is kept informed.",
    outcomes: [
      { done: false, text: "An employee can submit a valid ticket without engineering help" },
      { done: false, text: "The requester can see where their ticket is at any time" },
      { done: false, text: "A requester cannot see another employee's ticket or any internal note" },
    ],
    features: ["FEAT-001", "FEAT-005", "FEAT-006", "FEAT-002"],
  },
  {
    id: "SCN-002", slug: "scn-002-prevent-an-sla-breach", name: "Operate an SLA-backed service desk",
    goal: "The team can receive, assign and resolve tickets. Add deadline monitoring so the agent and queue lead receive useful alerts while a ticket is still open.",
    outcomes: [
      { done: false, text: "A warning is delivered within two minutes of crossing 80% of the target" },
      { done: false, text: "Replayed events and repeated sweeps do not duplicate a notification" },
      { done: false, text: "A missed sweep or exhausted delivery retry is visible to the operator" },
    ],
    features: ["FEAT-001", "FEAT-002", "FEAT-003"],
  },
  {
    id: "SCN-003", slug: "scn-003-change-access-safely", name: "Change access safely",
    goal: "An admin changes a directory group's application role without locking out all administrators, and can explain who changed what from the audit trail.",
    outcomes: [
      { done: false, text: "Every successful privilege change has a correlated audit record" },
      { done: false, text: "A stale mapping, missing MFA or last-admin removal is rejected" },
      { done: false, text: "The UI never reports success for an unconfirmed provider change" },
    ],
    features: ["FEAT-004"],
  },
];

export const sampleProject: Project = {
  name: "ITSM Platform",
  info: {
    description: "An invented IT service desk: employees report and track issues, agents discuss and resolve them, background workers watch deadlines, and admins manage access. Explore the app and service internals, data model, six features, three business journeys and three release phases. Code paths, progress and security review evidence are demonstration data.",
    kind: "Internal tool",
    size: "Medium: a few teams, up to a million users",
    stack: "Next.js, React, TypeScript, NestJS, PostgreSQL, Redis, RabbitMQ, private object storage",
    created: "2026-09-27",
  },
  elements, relations, views, features, scenarios, phases, security,
};
// Use the editor's own placement rules so every part has a home and every inner diagram has useful references.
placeMissing(sampleProject);
arrangeSystem(sampleProject, sampleProject.views[0]);
for (const v of sampleProject.views) if (v.owner) arrangeInner(sampleProject, v);
