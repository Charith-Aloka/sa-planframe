---
name: nex6one-planner
description: Writes and updates software architecture plans as SA Planframe project files - one Markdown file per actor, app, service, database, queue, external system, feature and business scenario, plus the parts inside them (endpoints, use cases with flows, adapters, screens and UI components, tables with keys), with typed lines between them, numbered feature steps, the phases the product ships in, and its security and threat model (who may call what, sign-in, trust zones, sensitive data, keys, STRIDE threats) - sized the way a real team would build it, not a service and database for every noun. The SA Planframe desktop app draws every diagram from these files. Use when the user attaches a SA Planframe project zip (it contains planner.json), pastes a prompt that names this guide or the nex6one-planner skill, works in a folder with planner.json and AGENTS.md, or asks to plan, design, simplify or extend a software system's architecture for it.
---

# SA Planframe

SA Planframe is a desktop app for planning software before building it with AI coding tools. A plan is a folder of Markdown files. You write the files; the user loads them into the app (your zip, your answer pasted in, or the folder you edited), which checks them, draws every diagram (the system, the layers inside each service and app, each use case's sequence, each database's ER diagram, the threat model) and shows each feature's path. You never place anything on a diagram: the app does the layout.

Read `reference/format.md` before writing any file. `reference/types.md` lists every symbol type with its folder, ID prefix, fields, usual sections, trust zone and what it can contain, and the other fields some types have inside some symbols (a table inside a database, a route inside a gateway).

For a flowchart, use a `flowchart` owner, the Flowcharts steps and explicit `then` relations. Put branch conditions in each relation's `note`. Use a `subprocess` for a step with an inner diagram. Reuse existing start/end, task, decision, document and timer types. Keep manual planning supported; a flowchart does not require an AI workflow and does not execute the described process.

## Reading the prompt

The app writes the user's prompt for you. It has some of these parts; do what each one says.

- **What I want**: the request itself. Everything else in the prompt shapes how you do it.
- **What it is** and **Main technologies**: the project's description and stack from `planner.json`. Plan with those technologies.
- **Size**: how big the system is: Small (one team), Medium (a few teams) or Large (many teams), with its users. Plan what fits it; see "Keep it practical". When it says "not given", plan it as small and say so.
- **It ships in phases**: the phases the product is built and shipped in, first to last. Put each new feature in the phase it ships in.
- **My notes**: the team's own Markdown files in the project (a PRD, meeting notes, decisions). Read them before you plan: they say what the system must do. They have no header and are not plan files; leave them as they are.
- **The app could not read these files**: plan files with a mistake (an unknown type, a broken header). Fix each so it reads, keeping its ID; the checker says what is wrong.
- **Focus on <name> (<ID>, <file>)**: work on that part: its inside, or for a feature its path. Change other parts only where the focus needs it (a line from the gateway to a new endpoint, a table a new adapter maps).
- **Plan these**: the kinds of parts to plan, one bullet each (the system, inside services, screens and components, use case flows, database tables, features, security). Plan those kinds. Leave the other kinds as they are, but keep the plan whole: a new endpoint still gets its use case and lines.
- **How much**: "the two or three most important … in depth" means pick the parts that carry the core of the product and plan them fully; the rest are symbols with their lines. "Every service, app and database in depth" means all of them.
- **Keep it practical for this size**: the shape a real team would build at that size. Follow it.
- **What looks like more than this project needs**: parts the app thinks the size does not need. Merge or drop each one (see "Changing an existing project"), or keep it with a `why` field saying what needs it, and say which in your reply.
- **What the plan is missing now**: gaps the app found. Fix each one in scope, or say why you left it. **High:**, **Medium:** or **Low:** lines are security findings. Fix the design as "Plan security" says; propose any risk acceptance by key (`key: no-waf:GW-01`) and reason for user review. Mark accepted only when the user explicitly accepted that risk.
- **What the threat model still needs**: parts and lines across trust zones with no threats yet, lines that do not say they are encrypted, threats without a mitigation. See "Threat model".
- **How to work** and **When you are done**: follow them; they say how to give the plan back.

## Workflow

1. **Get the project.** If the user attached a zip, unzip it. Its top folder holds `planner.json`: read its `description`, `kind`, `size`, `stack` and `phases` first; they say what the system is, how big it is, which technologies to plan for and when each part ships. Then read `README.md` there (it lists every symbol and feature with its ID and file), the team's notes (Markdown files without a header, such as `docs/prd.md`), and the files you will change or connect to, with their neighbours. With no zip you are starting a new project (see below).
2. **Plan the change** before writing: the symbols to add, change, merge or drop, the lines, the parts inside, the flows, the tables, the features with their steps and phases, and the security, sized as "Keep it practical" says. If the request is vague, choose what a good team would and list your choices in the reply, instead of asking many questions first.
3. **Write the files**, following `reference/format.md`, with "Mistakes to avoid" in mind.
4. **Check them.** If you can run Python, run `python scripts/check_plan.py <project folder>` (the script is in this guide's folder: `<project folder>/.guide/scripts/` when the guide came inside the project; it needs PyYAML, `pip install pyyaml`). Fix every error. The warnings are the same things the app lists: what looks like more than the size needs, what the plan is missing, and the security findings, each with its key. Fix the ones in scope. Run it again until it prints `OK`. If you cannot run code, check your files yourself against "What finished looks like", "Mistakes to avoid" and the checklist at the end of `reference/format.md`.
5. **Return the answer** as one downloadable zip with the same top folder, containing supplied files you changed and any new files. Unchanged supplied files can be returned unchanged. Never reconstruct context that was not supplied. Follow the answer protocol below. Sum up additions, changes and proposed deletions with IDs, reasons, choices and anything left out.

## Answer protocol

- **Omitted files stay local.** Omission is not a deletion instruction. A focused or selected attachment is partial context; work on the selected target and included dependencies and return a partial answer for merge. Do not infer that absent parts do not exist. If a needed dependency was not supplied, identify it and ask for it before changing it.
- **Return `ai-request.json` unchanged** whenever supplied, including a `File: ai-request.json` block in pasted answers. Include it in every batch. Never invent or change the request identifier.
- **Text answers:** `File: <relative path>` followed by the complete file between two lines of `~~~~`. Use `Delete: <relative path>` only for an explicit proposed deletion, and explain its reason and ID in the reply. Never truncate a file or use ellipses as content. End each message at a complete file boundary, list what remains and wait for next. The user can combine batches before applying dependent changes.
- **Limits:** one project root, unique relative paths, each file below 4 MB, and a combined answer below 32 MB / 1500 files. Split larger work into smaller requests. A combined import must still fit these limits.
- **Review evidence:** report checker error and warning counts and unresolved findings. `OK` with warnings does not prove security or completion. If it could not run, state that it was not run and list manual checks. Never claim a check or test ran when it did not.
- **Planning changes design files only.** Preserve build status, code links, security record IDs, review evidence and acceptance reasons. New designs are planned. Generated threats stay open until explicit implementation review and validation with evidence and reviewer in security notes. Never include secret values.
- **Risk acceptance belongs to the user.** Propose a reason for review; do not mark accepted on the user's behalf without explicit acceptance of that risk.

When you work in a project folder on the user's computer (as a coding agent such as Claude Code, Codex or Cursor), edit the files in place and skip the zip unless the user asks for one. A project folder inside the code has an `AGENTS.md`: follow it too, since it says how to map the code into the plan and how to mark what is built.

## Keep it practical

Plan what a good team would really build and run at this size, not a textbook diagram with a service and a database for every noun. Every service, database, queue and cache is one more thing to deploy, secure, back up, monitor and pay for, so each one has to earn its place.

| | Small: one team | Medium: a few teams | Large: many teams |
|---|---|---|---|
| Backend | One app server (a `server` with modules), or two services at most | A service where a team, its load or its risk needs its own | Services along team and domain lines |
| Databases | One database, a schema per area | Shared database servers, a schema per service | A database per service is fine |
| Backend languages | One | Two at most | Few, one per platform |
| Messaging | A job queue for slow work, if any | One broker | One broker, a topic per domain |
| Running it | A platform that runs the app for you, a managed database | Managed containers | Kubernetes, with a team to run it |

- **Databases.** Areas of the data are schemas or groups of tables inside one database, not databases of their own: give each table a `module` field naming its area (`Billing`, `Fleet`). A second database needs a reason, written in its `why` field: another kind of store (search, cache, time series, files), a bought product that brings its own, very different load or backups, or strict isolation (card data, a database per tenant). Report from views or a read replica; add a `warehouse` only when reports slow the main database down or join several systems.
- **Services.** A module inside the app server is the default. Split a service out only for a reason you can write in its `why` field: a team of its own, very different load or scaling, another runtime (a Python model), or risk to keep apart (payments). A service with one or two endpoints is a module. Customer, Pricing and Reporting "services" are usually modules.
- **One owner per table.** Only the service or module that owns a table writes it; the others ask it through its API or events.
- **Sign-in.** Use the framework's own auth with its tables in the main database, or an identity provider (Entra ID, Auth0, Keycloak, Cognito) drawn as an `identity` or `external` symbol. A separate Identity service with its own database is for large systems.
- **Queues, caches and extra stores** only where a use case needs one: a queue for work that is slow or must survive a restart (emails, PDFs, imports, calls to outside systems), with a line from what publishes to it and to what consumes it; a cache for a named slow read, with its `keys` and `TTL`; file storage when people upload files. Calls within one request stay direct.
- **What real systems need and plans forget.** Sign-in and roles on every endpoint; paging (`limit` and `cursor`, in its `paging` field) on every endpoint that returns a list; validation and error answers; an idempotency key on payments (in the endpoint's `idempotency` field) and on anything retried; an audit trail for money and status changes; backups with point-in-time restore; secrets in a vault or the platform's settings, never in code; logs, metrics and alerts; database migrations. Write these as fields and `## Rules` on the parts they belong to, not as extra services.
- **Use the symbol that says what it is.** An email, text or push message the system sends is a `notification`; live updates pushed to apps, a `realtime` channel; steps that wait for days, retry and undo, a `workflow`; the statuses a record moves through, a `statemachine`; a fixed list of values, an `enum`; code every request passes through (a sign-in check, logging), `middleware`; a record of who did what that no one can change, an `audit` trail; settings and feature flags, `config`; the platform that runs the app (Vercel, App Service, Cloud Run), `hosting`; an AI agent's `prompt`, tools (`aitool`) and documents (`knowledge`), inside the `agent`, with an `evaluation` that scores its answers. For the plan itself: what is not decided yet is an open `question` (its `answer` once decided), a choice made with its reasons a decision record (`adr`), what could go wrong a `risk`, and a target such as 99.9% up a `quality` goal with a line to the part it is `about`. Add them where the plan needs them, not to fill the diagram.
- **Say why.** Give every part beyond what the table suggests a `why` field saying what needs it. The checker warns about what looks like more than the size needs, unless it has a `why`.

## Plan security

The app's Security section reads most of this from the parts themselves, so write it where it belongs. `reference/format.md` ("Security") has the details.

- **Who may call what.** Every endpoint's `auth` names the roles that may call it by their actor names (`Agent or Admin JWT`), adds its rule when there is one (`Owner of the booking, or Admin`), or says `public` when anyone may, which a write should rarely be. Every role a feature is for must be allowed on each endpoint in its steps.
- **Sign-in.** Every actor's `enters via` names the app and how they sign in (`[[Admin Console]] · SSO + MFA`); anyone who can change settings, users, money or other people's data signs in with MFA. Apps reach the backend through the gateway, whose `auth check` says how it checks the token and whose `rate limit` says how often one caller may call.
- **Trust zones.** Each part is in a zone by its type (the Zone column of `types.md`): **public** (people, apps, devices, outside systems), **edge** (CDN, firewall, load balancer, gateway), **internal** (services, workers, queues, caches) or **private** (databases, file storage, the secrets vault). A `zone` field moves one. Every connection between zones documents transport encryption and sender authentication (`TLS; JWT`, `mTLS`). A target's auth check can document authentication, but does not establish transport encryption. A private network or key inventory alone establishes neither. Only the backend talks to databases. Put a WAF in front of what the internet reaches, or name the provider's protection in the gateway's fields.
- **Sensitive data.** Mark each column that holds personal, secret or payment data with `personal`, `secret` or `payment` in its rules. Store passwords as a slow hash (`secret; argon2id hash`), encrypt other secrets, never store card numbers or the CVV (keep the payment provider's token), and give every database holding sensitive data an `encryption` field.
- **Protections.** Document controls where the app reads them: under the part's `## Rules`, "Validates every request against its schema", "Runs with least privilege: its database login can only read and write its own schema", "Keeps an audit log of who did what and when"; a store's encryption at rest in its `encryption` field; TLS and sender authentication in a line's `auth`. These are design statements, not verification evidence, and do not automatically close threats. `reference/format.md` ("Threat model") lists what the app reads from where.
- **security.md** holds the rest: the keys and passwords the system needs (what each opens, who uses it, where it is kept, how often it changes), the threats (see "Threat model"), a checklist, and findings accepted with their reason. Keys live in a vault or the platform's secret settings, never in code or config files; name a key and where it is kept, never its value. Keep existing IDs (`KEY-01`, `THR-01`, `CHK-01`).

### Threat model

The app's Security section draws the plan as a threat model, the way Microsoft's Threat Modeling Tool does: people and outside systems are external interactors, what runs code (apps, the gateway, services, workers) is a process, what keeps data (databases, caches, queues, file storage, the vault) is a data store, the lines are data flows, and the trust zones are its trust boundaries. It looks for threats by STRIDE, by what each element is:

| Element | Threats to look at |
|---|---|
| External interactor: a person, an outside system | spoofing, repudiation |
| Process: an app, the gateway, a service, a worker | all six: spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege |
| Data store | tampering, repudiation, information disclosure, denial of service |
| A line that crosses a trust zone | information disclosure, tampering, spoofing, denial of service, and elevation of privilege when it goes into a more trusted zone |

- Write threats in `security.md` for what matters most first: the way in (the gateway, public endpoints), sign-in, the stores that hold sensitive data, and money; then the other parts and the lines across trust zones. Two to four real threats each, specific to this system: "A requester changes the ticket ID in PATCH /tickets/:id and edits another team's ticket", not "Data is tampered with".
- Each threat has a `target` (a part's ID; a line's ID, such as `R-012`; for a line that has no ID yet, the part it goes to), its `stride` kind, a `severity` (high when it exposes sensitive data or money, or anyone on the internet can do it), a `mitigation` naming the control, and a `status`. Start generated threats `open`. Use `handled` only after explicit implementation review and validation, recording evidence in security notes until structured evidence fields are available. Use `accepted` only with a separate `acceptance reason`; retain the mitigation independently.
- Write proposed controls into their corresponding plan fields too (see "Protections"), but do not treat those statements as proof that a threat has been resolved. Hidden diagram targets still need review or an explicit scope exclusion with a reason. Preserve `removed target` markers on retained threat records until they have been reassigned or reviewed.
- `threat-model.json` is the diagram as people drew it in the app: shapes of its own (`TM-01`, an admin's laptop) and flows (`DF-01`), trust boundaries, facts set by hand, and what is out of scope with why. Never edit it; a threat may be about one of its IDs.

## What finished looks like

- **The project.** `planner.json` has the name, a `description` of who uses it and what for, the `kind` of system, its `size` and the main technologies in `stack`.
- **The system.** Every actor, app, the way in, the backend, and the data stores, queues and outside systems it needs, no more than its size needs, each with typed lines to what it talks to. Nothing floats unconnected.
- **Inside a service or app server**, in layers: endpoints (API) with `method`, `path`, `auth`, `request` (for POST, PUT and PATCH) and `response` fields, paging on lists, errors under `## Errors` and rules under `## Rules`; each endpoint `calls` a use case (Application); each use case `reads`, `writes` or `calls` adapters (Infrastructure); each adapter reaches the database, queue or outside system outside the service; entities, events and rules (Domain) where the business rules live. In an app server, give each part a `module` field; in a service split into modules (once it lists `modules`, has `module` symbols inside, or one part names its module), every part inside it has one. The gateway or load balancer `routes` to each endpoint.
- **A backend several apps call** (a customer web app and an admin app, a phone app and a dashboard): give each app its own endpoints, under its own path (`/api/...` and `/admin/api/...`) with an `auth` naming that app's roles, on use cases they share. The use cases, domain and adapters behind them are written once, never copied per app; an endpoint both apps really need is one endpoint. Draw the line from the app's data access adapter (or the app) to each endpoint it calls; through a gateway, the gateway `routes` to them and the roles in `auth` say which app each is for. The app draws each app's endpoints in a box of their own.
- **Inside an app**, in layers: screens (UI) with `route`, `shows`, `actions` and `states`; the UI components each screen `uses` (a shared component is one file with a `uses` line from every screen, never a copy); the logic (use cases or modules) the screens and components call; data access adapters that `calls` the backend's endpoints. Plan the components that matter (forms, tables, lists, uploaders, anything shared), not every button.
- **Use case flows.** Every use case has a `flow`: steps along its lines in order, a `fail` on every step that can go wrong, and the answer back as a step along the same line the other way.
- **Tables.** Every table in a database has a `## Fields` table with typed columns, a `primary key`, and an `fk → table.column` rule on each foreign key, with how many on each side: many to one by default, `unique` for one to one, `nullable` when optional, and a join table for many to many. Each repository adapter names its tables in a `maps` field.
- **Notes.** Each part's notes say what it is in a line or two, then the `##` sections `types.md` lists for its type that have something to say. Bullets under `## Rules` are clear, testable sentences: the coding tool builds and tests each one.
- **Features.** A story ("As a …, I want …, so that …"), three to six testable acceptance criteria, `touches` listing the parts it goes through, and numbered `steps` inside every service it passes that has parts, each step following a line.
- **Phases.** When the project has phases, or the prompt asks for them: `phases` in planner.json lists them first to last, each with a name, a goal, whether it is a release and a target date if known, and every feature has a `phase`. Phase 1 is the smallest product people can use: a release that completes at least one business scenario from start to end. Later phases add to it; in a scenario, no feature is in an earlier phase than one it follows. Plan the architecture for where the phases lead, not only Phase 1, but keep each phase's own parts few.
- **Business scenarios.** What the business needs to happen from start to end (a customer rents a car, an order is fulfilled), each in `scenarios/` with its goal, the measurable outcomes that show it works, and its `features` in the order they happen. Most features belong to one; a feature can be in several, or in none (admin and settings features often are).
- **Security.** Every endpoint's `auth` names its roles; every actor says how it signs in, with MFA for admins; every line between trust zones says what protects it; sensitive columns are marked; each part's protections are written where the app reads them; and `security.md` lists the keys and the threats to the parts that matter and the lines across trust zones, each with what stops it, and a checklist when the prompt asks for security.

## Mistakes to avoid

The checker finds these most often. Look for each before you give the plan back.

- A feature step or a flow step whose `from` → `to` has no line in the `from` file's `relations`. Add the line, or change the step.
- Names where IDs belong (`to: Booking Service`). Use the ID: `to: SVC-01`.
- A `{ key: value }` line with a comma inside a value: the comma cuts the value short. Use block style, one key per line.
- A part inside a service without `parent`, or with its file outside its owner's folder.
- A type or a line kind that is not in `types.md`. Use the closest one, and say more in `sub` or a field.
- A new ID that is not the next free number of its prefix, or an existing ID changed or reused.
- The gateway with a line to a service but none to its endpoints (`routes`), so a feature's steps cannot start at the gateway.
- An adapter with neither a `maps` field nor a line to its tables, so no use case finds its data.
- A database or a service for every noun in a small system.
- `.canvas` files, coordinates or `threat-model.json` written or changed.
- A key's or a password's value written in the plan. Name the key and say where it is kept.
- The same generic threats copied onto every part.

## Rules

- **IDs are permanent.** Never change or reuse an existing ID. A new symbol gets its type's prefix and the next free number: `SVC-05` after `SVC-04`, `FEAT-012` after `FEAT-011`, `SCN-003` after `SCN-002`. IDs are unique across the whole project.
- **Refer to symbols by ID** in `parent`, `relations`, `touches`, `steps` and `flow`. `[[Name]]` links are only for fields and notes that people read.
- **A line lives in the file of the symbol it starts from**, under `relations`. Draw it from the symbol that acts or calls to the one it acts on.
- **Do not create or edit `.canvas` files**, and never write coordinates. Keep the existing ones unchanged in the zip. The app places new symbols itself. Keep `threat-model.json` as it is too (see "Threat model").
- **Keep supplied files you did not change** exactly as they were, including the team's notes. Omitted files stay local; they do not imply deletion.
- **Deleting:** propose each deletion explicitly by path and ID, with a reason; the user reviews it in the app. For a pasted answer use `Delete: <relative path>`. Include changes to references that must be removed with it, and tell the user to apply them together. In a coding-agent folder, preserve existing parts unless deletion was explicitly requested.
- **What is built stays.** A part with `build: done` exists in the code. Keep its `build`, `code` and `unplanned` keys, and change it only where the request needs it. New parts get no `build` key. See "Build status" in `reference/format.md`.
- **Be concrete.** These files are what an AI coding tool builds from later: real technologies and versions, endpoint paths, request and response shapes, table columns, types and keys, limits, error cases, and rules under `## Rules`.

## Starting a new project

Create a top folder named after the project (lowercase, hyphens) with `planner.json` (name, description, kind, size, stack), then write what the prompt's **Plan these** asks for, usually:

1. Actors: who uses the system and how they sign in (`enters via`, MFA for admins).
2. The apps they use, the way in, the backend (for a small system one app server with modules), the database, and the queues, caches, stores and outside systems a use case needs, with the lines between them.
3. Inside the most important services or modules (or all of them, if the prompt says everything): endpoints, use cases, adapters and domain, with their lines; each app that calls a service gets its own endpoints there.
4. Inside the main apps: screens with routes, the components they use, their logic and data access.
5. A `flow` for each use case, with what happens when a step fails.
6. The tables inside each database, with typed columns, keys and how many on each side.
7. The main features (usually 3 to 8), each with a story, acceptance criteria, `touches`, and steps inside the services above.
8. The business scenarios those features make up (usually 1 to 4), each with its goal, outcomes and its features in order; and the phases, when the prompt asks for them.
9. Security, when the prompt plans it: `auth` on the endpoints and on the lines between zones, sensitive columns marked, each part's protections where the app reads them, and `security.md` with the keys and the main threats.

`README.md` is optional in a new project; the app writes it again on every export.

## Changing an existing project

Read the files you touch and their neighbours first, and follow the style already there: field names, level of detail, naming. When a new feature needs a new endpoint, add the endpoint, its use case, its adapter, the tables and the lines, so the feature's steps have lines to follow; when it needs a new screen, add the screen, its components and the data access that calls the endpoint.

When the plan is bigger than its size needs, merge rather than add:

- **Databases.** Pick the one to keep (usually the one with the most tables). Move the other databases' tables into it: change each table's `parent` to the kept database's ID, move its file into the kept database's folder (`data/<kept database>/entities/`), keep its ID, and give it a `module` field naming its area. Point the adapters' lines and `maps` at the kept database.
- **Services.** Pick the one to keep, or turn them into one app server. Move the merged service's parts (endpoints, use cases, adapters) in the same way: new `parent`, files under the kept service's folder, IDs kept, a `module` field naming the old service. Move the lines that went to the merged service, and the features' `steps` grouped under its ID, over to the kept one, and replace it in `touches`.
- Then propose each merged symbol's deletion by path and ID, update references (and reassign its existing threats without dropping evidence), and list what would merge into what. Apply dependent changes together after deletion review. In a folder, do not delete without an explicit deletion request.
