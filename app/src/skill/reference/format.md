# SA Planframe file format, version 2

## Flowcharts

Use `type: flowchart` for a diagram owner. Steps name that owner's ID in `parent`; a `subprocess` can own another set of steps. Use the Flowcharts types in `types.md`, reusing `startend`, `task`, `decision`, `document` and `timer`. A `task` is a processing step; `process` is the existing business-process container.

Connect steps using `kind: then`. Put conditions such as `Yes`, `No` or `Invalid: correct the form` in the relation's `note`; the canvas displays those labels. Keep branch targets and return-loop connections explicit. A connector's reference and continuation fields describe the matching location; they do not create a graph connection or navigate automatically. Write actual relations where the steps are connected.

Flowcharts are design documents. Their steps do not execute and the new flowchart types do not count as deployed code or appear as runtime threat-model components. Developer edits use exactly the same files as AI edits. Existing type keys, IDs and format version 2 remain supported.

## Project structure

A project is one folder. Every symbol on a diagram, every feature and every business scenario is one Markdown file with a YAML header between `---` lines, followed by Markdown notes. Diagrams are `.canvas` files that hold positions only.

```
pet-clinic/
├─ planner.json
├─ README.md                      list of every symbol, feature and scenario (written by the app)
├─ actors/pet-owner.md
├─ apps/booking-site.md
├─ services/api-gateway.md
├─ services/booking-service.md
├─ services/booking-service/      the parts inside Booking Service
│  ├─ inner.canvas
│  ├─ api/post-appointments.md
│  ├─ use-cases/book-appointment.md
│  └─ adapters/appointment-repository.md
├─ data/clinic-db.md
├─ data/clinic-db/entities/appointments.md   a table inside Clinic DB
├─ external/email-provider.md
├─ features/feat-001-book-an-appointment.md
├─ scenarios/scn-001-a-visit-from-booking-to-bill.md   features in the order they happen
├─ security.md                    keys, threats, checklist and accepted findings
├─ threat-model.json              the threat model diagram, drawn in the app (never edit it)
├─ docs/prd.md                    the team's own notes, without a header: read them, keep them as they are
└─ views/system-overview.canvas
```

## Team notes

The Markdown workspace also keeps ordinary documents alongside planner records. A note in `docs/` can be plain Markdown or have ordinary YAML metadata such as `title` and `tags`, without an `id` or `type`. Extensions are case-insensitive.

When the workspace creates a free-form note inside a reserved record folder (for example `notes/` or `services/`), it adds `planner-note: true` to the YAML header. Such a note has no `id` or `type`, is not a symbol, and must be preserved as a team document. Keep this marker when editing it. An existing planner record must retain its ID and type; a missing record header is still an error. Root `security.md` is reserved for the security plan.

The planner's root README and generated agent guides are managed by the planner. Their Markdown workspace view is read-only.

## planner.json

```json
{
  "format": "nex6one-planner",
  "version": 2,
  "name": "Pet Clinic",
  "description": "Pet owners book visits online; vets see their day and write notes.",
  "kind": "Web app",
  "size": "Small: one team, up to tens of thousands of users",
  "stack": "React, NestJS, PostgreSQL",
  "created": "2026-09-29",
  "phases": [
    { "id": "PH-1", "name": "MVP", "goal": "Owners book a visit and vets see their day.", "release": true, "target": "2026-12" },
    { "id": "PH-2", "name": "Payments", "goal": "Owners pay online; the clinic sends reminders.", "release": true }
  ]
}
```

`description`, `kind`, `size`, `stack` and `created` say what the project is. They are asked when the project is created, so read them first: they tell you the kind of system, how big it is and the technologies to plan for. `kind` is one of Web app, E-commerce, ERP / business system, Business website, Mobile app + API, Internal tool, Other. `size` starts with Small (one team, up to tens of thousands of users), Medium (a few teams, up to a million users) or Large (many teams, millions of users); it decides how many services, databases and brokers the plan should have (SKILL.md, "Keep it practical"). With no `size`, plan the system as small.

`phases`, when it is there, lists the phases the product is built and shipped in, first to last: real products ship in steps, an MVP first, then more. Each has an `id` (PH-1, PH-2 …), a `name`, a `goal` (what it delivers, and why it comes then), `release` (true when the people who use it get it at the end of that phase) and, if known, a `target` date. Each feature says the phase it ships in with a `phase` field (`phase: PH-1`); the parts a feature goes through are needed from its phase on, so they need no phase of their own. A release should complete at least one business scenario from start to end, and in a scenario a feature should not be in an earlier phase than one it follows. Keep the phases and their ids when changing a project; add or move phases only when asked.

`code`, when it is there, says where the system's code is, seen from the project's folder: `..` when the plan sits in a folder inside the code. A coding agent working in the code then reads the plan's `AGENTS.md`.

Keep `name` and these details as they are when changing a project, and set `version` to 2. For a new project, fill them in from what the user asked for. Leave out other keys you do not know; keep the ones already there.

## Symbol files

A system-level symbol lives in its type's folder: `<folder>/<slug>.md`. The slug is the name in lowercase with hyphens, such as `booking-service`. Folders and ID prefixes are in `types.md`.

```markdown
---
id: SVC-01
type: service
name: Booking Service
sub: Node.js 22, Fastify
fields:
  language: TypeScript, Fastify
  owns data: "[[Clinic DB]]"
  publishes: appointment.booked, appointment.cancelled
  scaling: 2 to 4 containers
relations:
  - id: R-004
    to: DB-01
    kind: reads/writes
  - id: R-005
    to: MQ-01
    kind: publishes
    note: appointment.booked, appointment.cancelled
---
# Booking Service

Owns appointments from booking to the visit.
## API
- [[POST /appointments]]
- [[DELETE /appointments/:id]]
## Rules
- A vet has at most one appointment per 15-minute slot.
- Cancelling less than 2 hours before the slot needs a reason.
```

| Header key | Required | What it holds |
|---|---|---|
| `id` | yes | Type prefix and number, such as `SVC-01`. Never changes. |
| `type` | yes | A type from `types.md`, such as `service`, `database`, `endpoint`. |
| `name` | yes | What people call it. Shown on the diagram. |
| `sub` | no | A short line under the name on the diagram, usually the technology. |
| `parent` | inside parts only | ID of the symbol this one sits inside. |
| `fields` | no | Facts as `name: value` pairs, in the order they should show. Write the type's fields from `types.md`, all of them, empty when not known yet: every file of a type has the same ones, and the app keeps them. Inside some symbols a type has other fields (a table inside a database has no `stored in`; a route inside a gateway has `routes to`), listed at the end of `types.md`. Add your own when useful. Values are text. In an app server or a big service, give each part a `module` field (such as `Sales` or `Inventory`): the app groups and filters by it. Tables get one too, naming their area. Once one part inside a service names its module, every part inside it has the field. The app also shows, and keeps, these fields where they apply: `maps` on an adapter that reaches a database (the tables it reads and writes), `why` on a part beyond what the project's size needs, `encryption` on a database that holds personal, secret or payment data, `paging` on an endpoint that answers with a list, and `idempotency` on one that takes money. A service, database, queue, cache or cluster beyond what the project's size needs gets a `why` field saying what needs it. |
| `relations` | no | Lines that start at this symbol. See below. |
| `flow` | use cases | The use case's steps in order. See "Use case flows". |
| `build` | no | How far it is built: `building` or `done`. Left out while it is only planned. See "Build status". |
| `code` | no | Where it is in the code, from the code's top folder, such as `src/tickets/`. Several paths with commas. |
| `unplanned` | no | `true` on a part added while building, not planned first, until the architect keeps it. |

The notes start with `# Name`, then a short description, then `##` sections. Use the type's usual sections from `types.md`. Bullet points under `## Rules` are special: they are collected into the build instructions an AI coding tool receives, so write each rule as one clear, testable sentence.

### Notes and their sections

The app shows each `##` section of a part's notes on its own, offers the sections its type usually has (the Sections column of `types.md`), and keeps the Markdown exactly as written. It reads these:

| Section | On | What the app does with it |
|---|---|---|
| `## Rules` | any part | One rule a bullet. Given to the coding tool with the part; an endpoint's show on the API page. The threat model reads protections from them: input checks ("Validates every request against its schema"), least privilege, audit logs. |
| `## Errors` | endpoints | One a bullet, the status code first: `` - `409` the slot was taken``. They become the endpoint's error answers on its contract card. |
| `## Steps` | use cases | In order. The flow is built from them and the lines when there is no `flow`. |
| `## Fields` | tables | The columns, as a table (see "Tables"). |
| `## Entities`, `## Tables`, `## Collections` | databases | One a bullet, `` `name`: its columns ``. They count as the database's tables until the tables are drawn inside it. |
| `## Build notes` | any part | What was built differently from the plan, and why (see "Build status"). |
| `## Story`, `## Acceptance criteria` | features | The user story, and the criteria as a checklist. |
| `## Goal`, `## Outcomes` | business scenarios | What the business needs, and the results that show it works. |

Any other section is shown as written, for people and the coding tool to read. Leave out a section with nothing to say rather than writing it empty.

Quote a YAML value in double quotes when it starts with `[`, `{`, `*`, `&`, `!`, `|`, `>`, `'`, `"`, `%`, `@` or a backtick, or contains `: ` or ` #`. `[[Name]]` links always need quotes in the header. Prefer block style (one key per line) for anything with sentences in it: in the short `{ key: value }` style a comma inside a value silently cuts it short.

## Lines between symbols

A line is written once, in the file of the symbol it starts from:

```yaml
relations:
  - id: R-007          # keep existing line IDs; leave id out on new lines, the app numbers them
    to: DB-01          # ID of the symbol (or group box) it goes to
    kind: reads/writes # what the line means, from the list in types.md
    note: bookings and slots   # optional: what travels on it, protocol, paths
    async: true        # optional: only to change the default (publishes, subscribes and delivers are async)
    auth: TLS, database login from the vault   # optional: what protects it; needed where it crosses a trust zone (see Security)
```

Draw lines from the one that acts to the one acted on: the actor `uses` the app, the app `calls` the gateway, the gateway `routes` to the service, the service `reads/writes` the database and `publishes` to the queue, the queue `delivers` to the consumer.

## Parts inside a symbol

Services and other types listed in `types.md` with "Can contain" open into their own diagram. Their parts live in a folder named like the owner's file, in subfolders by type, and name the owner in `parent`:

`services/booking-service/api/post-appointments.md`

```markdown
---
id: EP-01
type: endpoint
name: POST /appointments
parent: SVC-01
fields:
  method: POST
  path: /appointments
  auth: Pet owner JWT
  request: petId, vetId, slotStart
  response: 201 { id, status }
  handled by: "[[BookAppointment]]"
relations:
  - to: UC-01
    kind: calls
---
# POST /appointments

## Errors
- `409` the slot was taken a moment ago
## Rules
- An Idempotency-Key header prevents double bookings.
```

Inside a service the usual chain is endpoint `calls` use case, use case `writes` or `reads` an adapter, adapter `reads/writes` the database or `publishes` to the queue. Lines between a part and a symbol outside (the gateway `routes` to the endpoint; the adapter `reads/writes` the database) make those outside symbols appear on the inner diagram as dashed references, which is what a feature's steps start and end on. So add both:

- in `services/api-gateway.md`: `- { to: EP-01, kind: routes }` as well as the line to the service itself;
- in the adapter: `- { to: DB-01, kind: reads/writes }`.

The app shows the inside of a service in layers, chosen by type: endpoints in **API**, use cases in **Application**, entities, events and rules in **Domain**, adapters in **Infrastructure**. Use those types so each part lands in the right layer.

When several apps call one service or app server (a web app and an admin app), give each app its own endpoints, under its own path and with an `auth` naming its roles, and let them call the same use cases: `GET /api/items` (`auth: Customer JWT`) and `GET /admin/api/items` (`auth: Staff SSO`) both `calls` Find items. The app works out which app each endpoint is for: from a line from the app, or from its data access adapter (`- { to: EP-01, kind: calls }` in the adapter inside the app); reached only through a gateway, from the roles its `auth` names and the apps those actors use. It draws each app's endpoints in a box named after the app, then those several apps call, then the rest (such as `/internal/...` endpoints other services call).

### Inside an app: screens and components

A web, mobile or desktop app holds its **screens** (one page, window or view each, with its `route`) and its **UI components**. A screen `uses` the components it is built from, and a component can `uses` smaller ones. Write those lines in the screen's (or component's) file:

```yaml
relations:
  - to: UIC-01   # AddressForm
    kind: uses
  - to: UIC-02   # CartSummary
    kind: uses
  - to: UC-03    # PlaceOrder, the logic its button calls
    kind: calls
```

A component used on several screens is one file with a `uses` line from each screen, never a copy per screen: `ProductCard` on Home, Product list and Product detail is one component with three lines to it. Plan the components that matter (forms, tables, lists, uploaders, anything shared), not every button. Then carry on down the app's layers: the screen or component `calls` the logic, the logic `calls` a data access adapter, and the adapter `calls` the API endpoint. The app shows each screen with its components under it, and gives Claude that whole path when it builds the page.

The app's API view turns every endpoint into a contract card from its `method`, `path`, `auth`, `request` and `response` fields and the bullets under `## Errors`, written as `` - `409` the slot was taken``. Fill all of them in; an endpoint without `auth` is flagged.

## Use case flows

Double-clicking a use case in the app opens its flow as a sequence diagram: who calls it, what it does, which adapters, databases and queues it uses, and what happens when a step fails. Write the flow under `flow` in the use case's header, in order:

```yaml
flow:
  - from: GW-01
    to: EP-01
    text: POST /appointments with petId, vetId and slotStart
  - from: EP-01
    to: UC-01
    text: BookAppointment(input)
  - text: Check the slot is free and the pet belongs to the caller
    fail: 403 when the pet belongs to someone else
  - from: UC-01
    to: AD-01
    text: Save the appointment with status booked
  - from: AD-01
    to: DB-01
    text: INSERT with a unique index on vet and slot
    fail: The index rejects a double booking; 409, nothing saved
  - from: EP-01
    to: GW-01
    text: 201 { id, status }
```

- A step with `from` and `to` follows the line between them: that line must be in the `from` symbol's `relations`. A step back along a line (the endpoint answering the gateway) is the reply and needs no line of its own.
- A step with only `text` is something the use case does itself: a check, a calculation, a decision.
- `fail` says what happens when that step goes wrong: the status code, the message, what is rolled back.

Without a `flow` the app builds one from the lines around the use case and its `## Steps` notes. Write flows for every use case a feature depends on.

## Tables

Tables are `entity` symbols inside a database (`parent: DB-01`), in `data/<database>/entities/<table>.md`. Double-clicking the database shows them as an ER diagram, and a use case's Data view shows the ones it touches. The columns are a Markdown table under `## Fields`:

```markdown
---
id: ENT-01
type: entity
name: appointments
parent: DB-01
fields:
  key: id
  relations: many to one pets, many to one vets
  indexes: vet_id + slot_start
---
# appointments

One row per booked visit.
## Fields
| field | type | rules |
|---|---|---|
| id | uuid | primary key |
| pet_id | uuid | fk → pets.id |
| vet_id | uuid | fk → vets.id |
| slot_start | timestamptz | unique with vet_id while status is booked |
| status | text | booked, cancelled, done |
## Rules
- Cancelled appointments are kept for history.
```

- Name tables as they are in the database (`appointments`, `order_items`). One database usually holds the tables of every area; a `module` field on each table (`module: Billing`) says which area it belongs to and which module or service owns it. Only the owner writes it.
- Put `primary key` in the rules of the key column, and `fk → <table>.<column>` in the rules of each foreign key: the app draws the link from it. Separate several rules with `;`, keys first: `fk → pets.id; not null`.
- How many, on each side of a link, comes from the foreign key's rules. One to many is the default (the line says N at the column's table, 1 at the other). Add `unique` for one to one (1 and 1), and `nullable` when a row may point at nothing (0..1).
- Many to many needs a join table named after the two (`pets_owners`), with a column pointing at each and both marked `primary key; fk → …`. Do not give either table a column for it.
- A column whose name ends in `_id` links by its name (`owner_id` → `owners`) even without a rule. Write `no fk` in its rules when it is not a link.
- The app finds the tables a use case touches through its adapters: a line from the adapter to the table, or a `maps` field on the adapter naming them (`maps: appointments, pets`). Add one of the two.

## Features

`features/<id in lowercase>-<name slug>.md`, for example `features/feat-001-book-an-appointment.md`.

```markdown
---
id: FEAT-001
type: feature
name: Book an appointment
status: Planned
priority: P1
phase: PH-1
actors: [ACT-01]
touches: [ACT-01, FE-01, GW-01, SVC-01, DB-01, MQ-01, SVC-02, EXT-01]
steps:
  SVC-01:
    - from: GW-01
      to: EP-01
      text: The owner picks a slot. The gateway has already checked the JWT.
    - from: EP-01
      to: UC-01
      text: Check the slot is free and the pet belongs to the caller.
    - from: UC-01
      to: AD-01
      text: Save the appointment with status booked.
    - from: AD-01
      to: DB-01
      text: INSERT with a unique index on vet and slot, so a double booking fails.
    - text: POST /appointments returns 201 with the appointment id.
---
# Book an appointment

## Story
As a pet owner, I want to book a visit with a vet online, so I do not have to phone the clinic.

## Acceptance criteria
- [ ] Only free slots in the next 30 days can be picked
- [ ] Two owners cannot book the same slot
- [ ] The owner gets a confirmation email within a minute
```

| Header key | What it holds |
|---|---|
| `id` | `FEAT-` and three digits. |
| `status` | `Backlog`, `Planned`, `In progress` or `Done`. |
| `priority` | `P1` (must have), `P2` or `P3`. |
| `phase` | The id of the phase it ships in, from `phases` in planner.json (`PH-1`). Left out when the project has no phases. |
| `actors` | IDs of the actors it is for. |
| `touches` | IDs of every system-level symbol the feature goes through, in the order it passes them. These light up on the system diagram. |
| `steps` | Under the ID of each service (or other symbol with parts inside) it passes through: the steps in order. |
| `unplanned` | `true` on a feature added while building, not planned first, until the architect keeps it. |

Each step has `from` and `to`, the two ends of a line that already exists (written in the `from` symbol's `relations`), and `text` saying what happens. A step may have only `text`, for a result or a reply. Steps usually start at the dashed reference that calls in (the gateway) and end at the database, queue or outside system the parts use.

The app draws each feature as a sequence diagram: it follows the lines between the symbols in `touches`, in that order, and where the path enters a service it shows that service's steps instead. So list `touches` in the order the feature passes them, give every step both ends in the order things happen, and end with a text-only step for the reply.

In the notes, `## Story` holds the user story and `## Acceptance criteria` a checklist: `- [ ]` open, `- [x]` done. Other sections are ignored.

## Business scenarios

A business scenario is something the business needs to happen from start to end, made of features one after another: a pet owner books a visit, comes in, and pays. `scenarios/<id in lowercase>-<name slug>.md`, for example `scenarios/scn-001-a-visit-from-booking-to-bill.md`.

```markdown
---
id: SCN-001
type: scenario
name: A visit from booking to bill
features:
  - FEAT-001
  - FEAT-003
  - FEAT-004
---
# A visit from booking to bill

## Goal
A pet owner books a visit online, the vet sees the pet's history when they arrive, and the owner pays at the desk or online without waiting.

## Outcomes
- [ ] An owner books a visit in under two minutes
- [ ] No visit ends without a bill
```

| Header key | What it holds |
|---|---|
| `id` | `SCN-` and three digits. |
| `features` | IDs of its features, in the order they happen. A feature can be in more than one scenario; one in none is fine too. |

`## Goal` says who starts it, what happens and what they get at the end. `## Outcomes` is a checklist of results the business can measure or check. How far a scenario has got comes from its features' `status`, so it has no status of its own.

## Security

The app's Security section builds its pages from what the parts already say, plus `security.md` for the rest. Its checks warn about the same things as `scripts/check_plan.py`.

### Who may call what

An endpoint's `auth` field says who may call it. Name the roles by their actors' names (or the last word of a longer name: `Staff` for Branch Staff), so the app can match them: `Agent or Admin JWT`. Add the rule when access depends on the record: `Owner of the ticket, queue member or Admin`. Write `public` only when anyone may call it without signing in, as for sign-in, sign-up and password reset; a public write elsewhere is flagged unless it names its own guard (`public, reset token`, `captcha`). Every endpoint in a feature's steps must let at least one of the feature's roles (`actors`) in; the app flags one that shuts them all out. An endpoint that only other services or outside systems call (an internal API, a webhook) says how they prove who they are, such as `Service token (internal)`, `mTLS` or `Stripe signature`; the app shows it as called by other services only, not by people.

### Sign-in

An actor's `enters via` field names the app and how they sign in: `"[[Admin Console]] · SSO + MFA"`. An app's `auth` field says the same from the app's side: `SSO + MFA via [[Identity]]`. Roles that can change settings, users, money or other people's data (admins) sign in with MFA. The gateway has `auth check` (`JWT verified with [[Identity]]`) and `rate limit` (`100 requests/min per user`) fields. Apps call the backend through the gateway; a line from an app straight to a service needs an `auth` saying how the service checks the caller.

### Trust zones

Each part is in one of four zones, by its type:

| zone | holds |
|---|---|
| `public` | actors, apps (kiosks and browser extensions too), screens, devices, product analytics and outside systems: outside your control |
| `edge` | CDN, firewall / WAF, load balancer, API gateway, API contracts, DNS, webhooks, realtime channels: the way in |
| `internal` | services, app servers, functions, workers, workflows, queues, notifications, caches, identity, enterprise systems, AI models, agents and MCP servers, ops tools |
| `private` | databases, NoSQL and graph databases, search, file storage, warehouses, spreadsheets, knowledge bases, local files, audit trails and the secrets vault |

Notes, decision records, open questions, risks and quality goals are in no zone.

A `zone` field moves a part (`zone: public` for an identity provider bought as a service). Parts inside a symbol are in their owner's zone. Every connection between different zones, including connections to nested parts, documents transport encryption and sender authentication separately:

- the line's own `auth` (`TLS; JWT`, `mTLS`, `HTTPS; signed URL`);
- the `auth check` of the gateway it goes to (or the `auth` of the endpoint it goes to);
- protocol words in its `note` (`HTTPS`, `OIDC`, `mTLS`, `API key`).

A target auth check establishes only documented authentication, not transport encryption. A key inventory or private network alone is not sufficient. Explicitly disabled, contradictory and unrecognized descriptions do not establish a control. Every connection in an aggregated flow must document each control.

Only the backend talks to databases: a line from an app, actor, outside system or the gateway to a database is flagged. A gateway the internet reaches should have a WAF in front: a `waf` symbol with a line to it, or the provider's protection named in its fields (`Cloudflare WAF`, `Azure Front Door`).

### Sensitive data

Mark what a column holds in its rules, with the other rules, separated by `;`: `personal` (says who someone is or about them), `secret` (lets someone in: passwords, tokens, keys) or `payment` (card or bank details). Say how a secret is kept: `secret; argon2id hash` or `secret; encrypted`. Mark an encrypted column `encrypted`. Never store card numbers or the CVV: keep the payment provider's token instead.

```markdown
| email | text | unique; personal |
| password_hash | text | secret; argon2id hash |
| card_token | text | payment; the provider's token, never the number |
```

A database that holds marked columns gets an `encryption` field: `AES-256 at rest, encrypted backups`.

### security.md

One file at the top of the project for what does not belong to a single part. Keep its IDs; new items take the next number.

```markdown
---
id: SECURITY
type: security
secrets:
  - id: KEY-01
    name: Clinic DB password
    kind: Password
    for: DB-01            # what it opens: an ID, or a few words
    used by: [SVC-01]
    stored in: VLT-01     # a secrets vault's ID, or where else ("platform secret settings")
    rotation: every 90 days
threats:
  - id: THR-01
    target: GW-01         # a part's or a line's ID; leave it out for the whole system
    stride: denial of service
    severity: high        # high, medium or low
    status: open          # generated threats start open; handled needs explicit review
    threat: A flood of booking requests takes the gateway down
    mitigation: 60 requests/min per owner; the WAF blocks known bots
checklist:
  - id: CHK-01
    standard: OWASP ASVS
    item: Every endpoint checks who is calling and what their role allows
    done: true
    note: The gateway checks the JWT; each use case checks the role
    links: [GW-01, SVC-01]
accepted:
  - check: no-waf:GW-01   # the app's key for a finding, as its checks name it
    why: Internal tool, only reachable through the company VPN
---
# Security

Anything else worth knowing, as notes.
```

- `stride` is one of `spoofing`, `tampering`, `repudiation`, `information disclosure`, `denial of service`, `elevation of privilege`.
- A threat's `target` is a part's ID, a line's ID (`R-012`), or an ID drawn on the threat model only (`TM-01`, `DF-01`). For a line without an ID yet, use the part it goes to.
- List threats for the parts that matter most first: the gateway, sign-in, and each database with sensitive data; then the other parts and the lines across trust zones (see "Threat model"). Two to four real threats per part beat a long generic list.
- A key's `stored in` is a vault or the platform's secret settings. Code and config files are flagged. Name the key and where it is kept; never write its value.
- A threat may also have `acceptance reason` (separate from mitigation) and `removed target` (the previous target deleted from the plan). New saves retain empty acceptance reasons; a blank one remains flagged. Legacy accepted threats without this field keep their previous mitigation as their reason when imported.
- `accepted` keeps a risk the user explicitly accepted, with its reason. Its `check` is the finding's key, as the checker (`[security <key>]`) and prompt (`key: …`) name it. A blank reason does not suppress the finding. Propose acceptance for review; never accept on the user's behalf.

### Threat model

The Security section draws the plan as a threat model: people and outside systems are external interactors, what runs code is a process, what keeps data (databases, caches, queues, file storage, the vault) is a data store, the lines are data flows, and the trust zones are trust boundaries. It lists threats by STRIDE for each element and for each line that crosses a trust zone (SKILL.md, "Threat model"). All generated threats start open for review; documented facts do not mark them handled. What the plan says comes from these places:

| The app reads that | From |
|---|---|
| A line is encrypted on the way | its `auth` or `note` says TLS, HTTPS, mTLS, WSS or explicit encryption, without negation |
| The receiver of a line checks who sent it | the line's `auth` names a JWT, a token, OAuth or OIDC, an API key, a signature, HMAC, a certificate or a session |
| A process checks who calls it | its `auth check` or `auth` field, or every endpoint inside it documents authentication, or every line into it says how the caller is checked |
| A person or outside system proves who it is | the actor's `enters via` or `auth` field, or its lines say how it signs in |
| A process checks every input | a `## Rules` bullet on it, or on a part inside it, about validating, sanitising, a schema or an allow-list |
| A process or store keeps an audit log | a line to an `audit` part, or a rule about an audit log or who did what |
| A process runs with least privilege | a rule that says least privilege |
| A data store is encrypted at rest | its `encryption` field |
| A store or a line holds sensitive data | columns marked `personal`, `secret` or `payment` in the store, or at either end of the line |

`threat-model.json` holds the diagram as people drew it: where each part sits, trust boundaries of their own, shapes drawn only there (`TM-01`) with their flows (`DF-01`), facts set by hand (which win over what the plan says), and what is out of scope with why. Hidden targets remain in review coverage unless explicitly excluded with a reason. Empty reviews are not assessed. Deleting a target preserves its threats with a removed-target warning and supports undo. Only the app writes it.

## Build status

Once building starts, each part says how far it is built, and features say it in their `status` and ticked criteria. People mark it in the app's Build section; a coding agent that builds from the plan marks it in the files as it goes.

```yaml
id: EP-03
type: endpoint
name: POST /tickets
parent: SVC-01
build: done              # planned (or left out), building, or done
code: src/tickets/create-ticket.ts
fields:
  method: POST
```

- `build: building` when work on a part starts, `build: done` with `code` when it works and its tests pass.
- A part added while building gets its own file with its actual build status, `code` and `unplanned: true`, and a note on why it was needed. Columns stay in their table's `## Fields`; flag the owning table when its implementation goes beyond the plan. Only the user removes `unplanned`.
- Mapping existing code records observed `code` paths and tests actually run. Complete verified implementation can be `done`; partial implementation is `building`. Record uncertainty under `## Build notes`. Observing a file does not verify every acceptance criterion.
- When the code does something differently from the plan, change the plan to match and say what changed under `## Build notes` in the part's notes.
- When planning, keep `build`, `code` and `unplanned` as they are. A part marked done is code that exists: change it only where the request needs it. New parts have no `build`.

## The team's notes

Markdown files without a header, outside the plan's own folders (`docs/prd.md`, `docs/meetings/2026-10-01.md`, `notes.md`), are the team's own notes: requirements, decisions, meeting notes. The app lists them in the Explorer's Files view and opens them to read; it does not read them as parts of the plan. Read them for what the system must do, and keep them as they are. A file in one of the plan's folders (`services/`, `features/`, …) without a header is a plan file gone wrong: the app and the checker say so.

## Diagrams (.canvas)

The app writes these in JSON Canvas format: positions of symbols and group boxes on each diagram. Leave them as they are and never create new ones: the app places symbols that have no position, makes the inner diagram for a symbol when its first parts appear, and draws the dashed references. Symbols you delete disappear from the diagrams by themselves.

Group boxes (such as "Frontends") exist only in `.canvas` files. A line may point at a group box's ID when it already exists there.

## Deleting and renaming

- To rename, change `name` (and `# Name`) and keep the ID and file. Renaming the file is allowed; the ID is what matters.
- Omitted files stay local. To propose deletion, name its relative path, ID and reason; for a pasted answer use `Delete: <relative path>`. Include dependent reference changes for review together. In a folder, do not delete existing parts unless explicitly requested.
- To move a part into another symbol (a table into the database you keep, an endpoint into the service you keep), change its `parent` to the new owner's ID and move its file into the new owner's folder, such as `data/main-db/entities/bookings.md`. Keep its ID. The app takes it off the old owner's diagram and places it on the new one.
- To merge two symbols, move the parts of one into the other as above, point the lines, feature `touches` and feature `steps` at the one you keep, then delete the other.
- To delete a feature, also take its ID out of the `features` of every scenario that lists it.

## Checklist before zipping

- Every file has `id`, `type` and `name`; IDs are unique and follow the prefixes.
- Every `to`, `parent`, `touches` entry and step end is an existing ID.
- Every step's `from` → `to` line exists.
- Every use case a feature depends on has a `flow`, with `fail` on the steps that can go wrong.
- Every table inside a database has a `## Fields` table with its keys marked.
- No more services, databases, brokers or languages than the project's size needs, unless each extra one has a `why` field.
- Every endpoint's `auth` names its roles; every line between trust zones says what protects it; sensitive columns are marked; each part's protections are written where the threat model reads them; `security.md` keeps its IDs, and no key's value is written anywhere.
- Threats are specific to this system, each with a target, a STRIDE kind, a severity, a mitigation and a status.
- Parts inside a symbol have `parent` and sit in the owner's folder.
- `.canvas` files, `threat-model.json`, the team's notes and files you did not change are untouched; `build`, `code` and `unplanned` are kept as they were.
- Run the checker from its actual guide location, quote paths for the shell in use, and report error and warning counts separately. `OK` with warnings does not prove security or completion. If it could not run, say it was not run.

## Returning AI answers

Follow SKILL.md's Answer protocol: return `ai-request.json` unchanged when supplied, include it in every batch, preserve unsupplied context, and use complete `File: <relative path>` blocks between two lines of `~~~~` for text answers. Never truncate files; stop at a complete file boundary. One combined import supports unique relative paths under one project root, files below 4 MB, and less than 32 MB / 1500 files total. Omission is not deletion.
