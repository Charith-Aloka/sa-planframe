// Starting architectures for an empty project: the usual shapes of a system, as parts and lines the architect then
// renames and changes. Each is practical for its size: one database for a small web app, a service per area only in
// the microservices one. Where two apps call one backend, its inside starts split: each app its own endpoints, under
// its own path and sign-in, with the use case and data code behind them shared.

import { arrangeInner, arrangeSystem, placeMissing } from "./layout";
import { defaultKind, fieldsFor, fitFields, TYPES, ASYNC_KINDS } from "./catalog";
import { fieldsHere } from "./fields";
import { nextId, slugify, uniqueSlug } from "./paths";
import type { ElementType, PlanElement, Project, Relation } from "./types";

/** A part; one inside another names its owner's key, and can fill in some of its fields. */
type Part = [key: string, type: ElementType, name: string, sub: string, inside?: string, fields?: Record<string, string>];
type Line = [from: string, to: string, kind?: string, note?: string];

/** An endpoint's fields: method and path from its name, then who may call it and what it answers. */
const ep = (name: string, auth: string, response: string, request = ""): Record<string, string> => {
  const [method, path] = name.split(" ");
  return { method, path, auth, ...(request ? { request } : {}), response };
};
export type Template = { id: string; name: string; says: string; parts: Part[]; lines: Line[] };

export const TEMPLATES: Template[] = [
  {
    id: "flowchart", name: "Flowchart",
    says: "A request approval flow with Yes/No branches, a correction loop and a subprocess you can open. Change the steps to fit your process.",
    parts: [
      ["chart", "flowchart", "Request approval", "Open to edit the flow", undefined, { purpose: "Submit, review and approve a request", "starts when": "A person needs approval", outcome: "Approved or rejected request" }],
      ["start", "startend", "Start", "", "chart", { kind: "Start" }],
      ["input", "manualinput", "Enter request", "", "chart", { fields: "Title, reason, supporting details", validation: "Required fields are filled" }],
      ["complete", "decision", "Details complete?", "", "chart", { question: "Are all required details present?", options: "Yes, No" }],
      ["review", "subprocess", "Review request", "Open for review steps", "chart", { input: "Complete request", output: "Approval decision" }],
      ["approved", "decision", "Approved?", "", "chart", { question: "Did the reviewer approve the request?", options: "Yes, No" }],
      ["record", "document", "Approval record", "", "chart", { format: "Approval decision", fields: "Request, reviewer, date, outcome" }],
      ["reject", "display", "Show rejection reason", "", "chart", { shows: "Reason and how to submit a new request", "shown to": "Requester" }],
      ["end", "startend", "End", "", "chart", { kind: "End" }],
      ["reviewStart", "startend", "Request received", "", "review", { kind: "Start" }],
      ["check", "manualoperation", "Check the request", "", "review", { input: "Request and supporting details", output: "Decision and reason" }],
      ["reviewEnd", "startend", "Return decision", "", "review", { kind: "End" }],
    ],
    lines: [
      ["start", "input"], ["input", "complete"], ["complete", "review", "then", "Yes"],
      ["complete", "input", "then", "No: correct details"], ["review", "approved"],
      ["approved", "record", "then", "Yes"], ["approved", "reject", "then", "No"],
      ["record", "end"], ["reject", "end"], ["reviewStart", "check"], ["check", "reviewEnd"],
    ],
  },
  {
    id: "webapp",
    name: "Web app",
    says: "Customers use a web app and staff an admin app, on one backend with modules that gives each app its own API, and one database. Right for one team.",
    parts: [
      ["customer", "actor", "Customer", "web"],
      ["staff", "actor", "Staff", "web · SSO"],
      ["web", "frontend", "Web app", "React"],
      ["admin", "frontend", "Admin app", "React"],
      ["api", "server", "App server", "Node.js, modules"],
      ["db", "database", "Main database", "PostgreSQL"],
      ["files", "storage", "File storage", "object storage"],
      ["email", "external", "Email provider", "API"],
      // Inside the app server: the web app's API and the admin app's, both on the same use cases and data code.
      ["webItems", "endpoint", "GET /api/items", "", "api", ep("GET /api/items", "Customer JWT", "200 items[], next cursor")],
      ["adminItems", "endpoint", "GET /admin/api/items", "", "api", ep("GET /admin/api/items", "Staff SSO", "200 items[], next cursor")],
      ["adminSave", "endpoint", "POST /admin/api/items", "", "api", ep("POST /admin/api/items", "Staff SSO", "201 item", "name, details")],
      ["find", "usecase", "Find items", "", "api"],
      ["save", "usecase", "Save an item", "", "api"],
      ["repo", "adapter", "Items repository", "SQL", "api"],
    ],
    lines: [
      ["customer", "web"], ["staff", "admin"], ["web", "api"], ["admin", "api"], ["api", "db"], ["api", "files"], ["api", "email"],
      ["web", "webItems"], ["admin", "adminItems"], ["admin", "adminSave"],
      ["webItems", "find"], ["adminItems", "find"], ["adminSave", "save"], ["find", "repo", "reads"], ["save", "repo", "writes"], ["repo", "db"],
    ],
  },
  {
    id: "mobile",
    name: "Mobile app + API",
    says: "A phone app and a web dashboard on one API, each with its own endpoints, with sign-in, a cache and push notifications.",
    parts: [
      ["user", "actor", "User", "iOS, Android"],
      ["admin", "actor", "Admin", "web · MFA"],
      ["app", "mobile", "Mobile app", "React Native"],
      ["dash", "frontend", "Dashboard", "React"],
      ["gw", "gateway", "API gateway", "rate limits, JWT"],
      ["api", "server", "API", "NestJS"],
      ["idp", "identity", "Sign-in", "OIDC"],
      ["db", "database", "Database", "PostgreSQL"],
      ["cache", "cache", "Cache", "Redis"],
      ["push", "external", "Push notifications", "FCM, APNs"],
      // Inside the API: the phone app's endpoints and the dashboard's, both on the same use cases and data code. The
      // gateway routes to them all; who may call each (its auth) says which app it is for.
      ["appItems", "endpoint", "GET /api/items", "", "api", ep("GET /api/items", "User JWT", "200 items[], next cursor")],
      ["dashItems", "endpoint", "GET /admin/items", "", "api", ep("GET /admin/items", "Admin JWT, MFA", "200 items[], next cursor")],
      ["dashSave", "endpoint", "POST /admin/items", "", "api", ep("POST /admin/items", "Admin JWT, MFA", "201 item", "name, details")],
      ["find", "usecase", "Find items", "", "api"],
      ["save", "usecase", "Save an item", "", "api"],
      ["repo", "adapter", "Items repository", "SQL", "api"],
    ],
    lines: [
      ["user", "app"], ["admin", "dash"], ["app", "gw"], ["dash", "gw"], ["gw", "api"], ["app", "idp"], ["api", "db"], ["api", "cache"], ["api", "push"],
      ["gw", "appItems"], ["gw", "dashItems"], ["gw", "dashSave"],
      ["appItems", "find"], ["dashItems", "find"], ["dashSave", "save"], ["find", "repo", "reads"], ["save", "repo", "writes"], ["repo", "db"],
    ],
  },
  {
    id: "micro",
    name: "Microservices",
    says: "A service per business area behind a gateway, each with its data, and events between them. For several teams.",
    parts: [
      ["customer", "actor", "Customer", "web, mobile"],
      ["web", "frontend", "Web app", "Next.js"],
      ["gw", "gateway", "API gateway", "routing, auth"],
      ["idp", "identity", "Identity provider", "OIDC"],
      ["orders", "service", "Orders service", "Java, Spring"],
      ["catalog", "service", "Catalog service", "Go"],
      ["payments", "service", "Payments service", "Java, Spring"],
      ["ordersdb", "database", "Orders DB", "PostgreSQL"],
      ["catalogdb", "database", "Catalog DB", "PostgreSQL"],
      ["bus", "topic", "Event bus", "Kafka"],
      ["psp", "external", "Payment provider", "Stripe"],
    ],
    lines: [
      ["customer", "web"], ["web", "gw"], ["gw", "idp"], ["gw", "orders"], ["gw", "catalog"], ["orders", "ordersdb"], ["catalog", "catalogdb"],
      ["orders", "payments"], ["payments", "psp"], ["orders", "bus", "publishes"], ["bus", "payments", "delivers"],
    ],
  },
  {
    id: "events",
    name: "Event-driven",
    says: "Work that happens in the background: an API takes requests, a queue carries the jobs, workers do them.",
    parts: [
      ["client", "actor", "Client system", "API key"],
      ["api", "service", "Intake API", "Python, FastAPI"],
      ["queue", "queue", "Job queue", "RabbitMQ"],
      ["worker", "worker", "Worker", "Python"],
      ["db", "database", "Database", "PostgreSQL"],
      ["files", "storage", "Results storage", "object storage"],
      ["hook", "webhook", "Callback", "HTTPS"],
    ],
    lines: [["client", "api"], ["api", "db"], ["api", "queue", "publishes"], ["queue", "worker", "delivers"], ["worker", "db"], ["worker", "files"], ["worker", "hook"]],
  },
  {
    id: "ai",
    name: "AI assistant",
    says: "Customers ask an assistant in the web app. It answers from your help articles (RAG) with a language model, uses tools that call your backend, and its answers are checked before each change.",
    parts: [
      ["user", "actor", "Customer", "web"],
      ["web", "frontend", "Help chat", "React"],
      ["api", "server", "App server", "Python, FastAPI"],
      ["bot", "agent", "Assistant", "plans, uses tools"],
      ["llm", "mlmodel", "Language model", "Claude"],
      ["kb", "knowledge", "Help articles", "RAG"],
      ["vec", "vector", "Vector store", "pgvector"],
      ["db", "database", "Database", "PostgreSQL"],
      ["evals", "evaluation", "Answer checks", "before each change"],
      // Inside the app server: the chat endpoint, its use case and where conversations are kept.
      ["chat", "endpoint", "POST /api/chat", "", "api", ep("POST /api/chat", "Customer JWT", "200 the answer, streamed", "question, conversation id")],
      ["answer", "usecase", "Answer a question", "", "api"],
      ["history", "adapter", "Conversations repository", "SQL", "api"],
      // Inside the assistant: its instructions and the tools it may use, one of them only with a person's approval.
      ["prompt", "prompt", "Assistant instructions", "", "bot"],
      ["lookup", "aitool", "Look up an order", "", "bot", { "needs approval": "No" }],
      ["refund", "aitool", "Start a refund", "", "bot", { "needs approval": "Yes: a person approves each use" }],
    ],
    lines: [
      ["user", "web"], ["web", "api"], ["api", "db"], ["bot", "llm"], ["bot", "kb"], ["kb", "vec"], ["evals", "bot"],
      ["web", "chat"], ["chat", "answer"], ["answer", "history", "writes"], ["history", "db"], ["answer", "bot"], ["lookup", "api"], ["refund", "api"],
    ],
  },
  {
    id: "approvals",
    name: "Approvals workflow",
    says: "Employees send requests that their manager approves. A workflow asks, reminds and closes each one, emails go out, and every decision is in an audit trail.",
    parts: [
      ["staff", "actor", "Employee", "web · SSO"],
      ["manager", "actor", "Manager", "web · SSO"],
      ["portal", "frontend", "Requests portal", "React"],
      ["idp", "identity", "Company sign-in", "Entra ID"],
      ["api", "server", "App server", ".NET"],
      ["db", "database", "Database", "PostgreSQL"],
      ["flow", "workflow", "Approval flow", "Temporal"],
      ["mail", "notification", "Request emails", "email"],
      ["email", "external", "Email provider", "API"],
      ["audit", "audit", "Request audit", "who did what"],
      // Inside the app server: an endpoint for each app action, their use cases, and the statuses a request moves through.
      ["submit", "endpoint", "POST /api/requests", "", "api", ep("POST /api/requests", "Employee JWT", "201 request", "type, details")],
      ["decide", "endpoint", "POST /api/requests/{id}/decision", "", "api", ep("POST /api/requests/{id}/decision", "Manager JWT, own team's requests", "200 request", "approve or reject, comment")],
      ["save", "usecase", "Submit a request", "", "api"],
      ["approve", "usecase", "Decide on a request", "", "api"],
      ["status", "statemachine", "Request status", "", "api", { states: "Submitted, Approved, Rejected, Cancelled", "starts in": "Submitted", "ends in": "Approved, Rejected, Cancelled" }],
      ["repo", "adapter", "Requests repository", "SQL", "api"],
      // Inside the workflow: ask the manager, remind after a wait, close it.
      ["start", "startend", "Request submitted", "", "flow", { kind: "Start" }],
      ["ask", "task", "Ask the manager", "", "flow"],
      ["wait", "timer", "Wait for an answer", "", "flow", { "waits for": "A reply, or a deadline", "how long": "3 days", then: "Sends a reminder" }],
      ["ok", "decision", "Approved?", "", "flow"],
      ["done", "startend", "Request closed", "", "flow", { kind: "End" }],
    ],
    lines: [
      ["staff", "portal"], ["manager", "portal"], ["portal", "idp"], ["portal", "api"], ["api", "db"], ["api", "flow"], ["flow", "mail"], ["mail", "email"], ["api", "audit"],
      ["portal", "submit"], ["portal", "decide"], ["submit", "save"], ["decide", "approve"], ["save", "repo", "writes"], ["approve", "repo", "writes"], ["repo", "db"],
      ["approve", "status"], ["save", "flow"],
      ["start", "ask"], ["ask", "wait"], ["wait", "ok"], ["ok", "done"],
    ],
  },
];

/** The parts on the system diagram, without those inside them. */
export const topParts = (t: Template) => t.parts.filter((x) => !x[4]);

/**
 * The template's parts and lines with IDs and file names free in this project, laid out on a system diagram, and
 * the parts inside a symbol on its inner view.
 */
export function templateProject(t: Template, p: Project): Project {
  const ids = p.elements.map((e) => e.id);
  const key = new Map<string, string>();
  const elements: PlanElement[] = [];
  for (const [k, type, name, sub, inside, fields = {}] of t.parts) {
    const info = TYPES[type];
    const id = nextId(info.prefix, [...ids, ...elements.map((e) => e.id)]);
    key.set(k, id);
    const parent = inside ? key.get(inside) : undefined;
    const dir = parent ? `${info.folder}/` : "";
    const taken = new Set([...p.elements, ...elements].filter((e) => e.parent === parent && TYPES[e.type].folder === info.folder).map((e) => e.slug));
    // The fields its type has where it sits, then the template's others.
    const here = fieldsFor(type, inside ? t.parts.find((x) => x[0] === inside)?.[1] : undefined);
    const props: [string, string][] = here.map((f) => [f, fields[f] ?? ""]);
    for (const [f, v] of Object.entries(fields)) if (!here.includes(f)) props.push([f, v]);
    elements.push({
      id, type, name, ...(sub ? { sub } : {}), slug: uniqueSlug(dir + slugify(name), taken), ...(parent ? { parent } : {}), props, body: info.template.body,
    });
  }
  // In a symbol split into modules every part has a module field, first; known once all the parts are made.
  for (const e of elements) {
    const here = fieldsFor(e.type, elements.find((x) => x.id === e.parent)?.type);
    const want = fieldsHere({ elements }, e);
    if (want.join() !== here.join()) e.props = fitFields(e.props, here, want);
  }
  const relations: Relation[] = [];
  for (const [a, b, kind, note] of t.lines) {
    const from = key.get(a) as string;
    const to = key.get(b) as string;
    const k = kind ?? defaultKind(elements.find((e) => e.id === from)?.type ?? "service", elements.find((e) => e.id === to)?.type ?? "service");
    relations.push({ id: nextId("R", [...p.relations.map((r) => r.id), ...relations.map((r) => r.id)], 3), from, to, kind: k, ...(note ? { note } : {}), ...(ASYNC_KINDS.has(k) ? { async: true } : {}) });
  }
  const view = { id: "template", name: "System overview", level: "Level 1 · system", items: elements.filter((e) => !e.parent).map((e) => ({ id: e.id, x: 0, y: 0 })), frames: [] };
  const out: Project = { name: t.name, elements, relations, features: [], views: [view] };
  arrangeSystem(out, view);
  // The parts inside a symbol on its own inner view, laid out by layer, with what they connect to outside it.
  placeMissing(out);
  if (t.id === "flowchart") for (const inner of out.views.filter((v) => v.owner)) arrangeInner(out, inner);
  return out;
}
