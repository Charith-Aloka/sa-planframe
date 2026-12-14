// Plan model. Mirrors crates/core/src/lib.rs so the same JSON moves between
// the UI and the Rust core unchanged.

/** Every symbol in the library. Grouped by category in model/catalog.ts. */
export type ElementType =
  // People
  | "actor" | "team" | "organization"
  // Apps and clients
  | "frontend" | "mobile" | "desktop" | "cli" | "kiosk" | "extension" | "screen" | "uicomponent" | "statestore"
  // Backend and APIs
  | "gateway" | "service" | "server" | "function" | "worker" | "job" | "workflow" | "api" | "endpoint" | "usecase" | "adapter" | "middleware"
  // Data and storage
  | "database" | "nosql" | "cache" | "searchindex" | "storage" | "warehouse" | "timeseries" | "vector" | "graphdb" | "spreadsheet" | "file" | "entity" | "enum"
  // Messaging and events
  | "queue" | "topic" | "event" | "webhook" | "notification" | "realtime"
  // Infrastructure and cloud
  | "cdn" | "loadbalancer" | "dns" | "vm" | "container" | "cluster" | "hosting" | "mesh" | "network" | "region"
  // Security and identity
  | "identity" | "waf" | "secrets" | "policy" | "certificate" | "audit"
  // Integration
  | "external" | "enterprise" | "integration"
  // AI and analytics
  | "mlmodel" | "agent" | "prompt" | "aitool" | "mcp" | "knowledge" | "evaluation" | "pipeline" | "stream" | "report" | "analytics"
  // Devices and IoT
  | "device" | "edge" | "firmware"
  // DevOps and operations
  | "repo" | "cicd" | "registry" | "iac" | "test" | "environment" | "config" | "monitoring" | "logging" | "runbook"
  // Business and process
  | "process" | "startend" | "task" | "decision" | "timer" | "statemachine" | "document" | "rule" | "capability" | "goal" | "pricing"
  // Flowcharts (also reuse startend, task, decision, timer and document)
  | "flowchart" | "inputoutput" | "subprocess" | "multidocument" | "preparation" | "manualinput" | "manualoperation" | "connector" | "offpage" | "display"
  // Code structure
  | "module" | "component" | "library" | "class" | "interface" | "plugin" | "script"
  // Notes
  | "note" | "adr" | "question" | "risk" | "quality";

/** One frontmatter field, kept in file order. */
export type Prop = [key: string, value: string];

/** One symbol on a diagram, stored as one Markdown file. */
export type PlanElement = {
  id: string;
  type: ElementType;
  name: string;
  /** File name without .md. Inner elements include their subfolder, e.g. "api/post-tickets". */
  slug: string;
  /** Short line shown under the name on the canvas. */
  sub?: string;
  /** Owning element when this element lives in an inner view. */
  parent?: string;
  props: Prop[];
  body: string;
  /** A use case's own flow, in order. Without one, its sequence is built from the lines around it. */
  flow?: FlowStep[];
  /** How far building it has got. Left out while it is only planned. */
  build?: BuildStatus;
  /** Where it is in the code: a path from the code's top folder, such as "src/tickets/". */
  code?: string;
  /** Added while building (by a developer or a coding agent), not planned first; waits for the architect to keep it. */
  unplanned?: boolean;
};

/** How far a part is built: only planned, being built, or built. */
export type BuildStatus = "planned" | "building" | "done";

/** One step of a use case's flow: a call along a line, or a note. `fail` says what happens when it goes wrong. */
export type FlowStep = { from?: string; to?: string; text: string; fail?: string };

/** A typed line between two elements, stored in the source element's frontmatter. */
export type Relation = {
  id: string;
  from: string;
  to: string;
  kind: string;
  note?: string;
  async?: boolean;
  /** What protects the line, such as "mTLS" or "JWT, private network". Asked for where it crosses a trust zone. */
  auth?: string;
};

/** Where an element sits on one view. Layout only, never meaning. */
export type ViewItem = {
  id: string;
  x: number;
  y: number;
  /** Dashed reference to an element whose home is another view. */
  ref?: boolean;
};

export type Frame = {
  id: string;
  label?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** "group" names a set of elements; "boundary" outlines the owner of an inner view. */
  tone: "group" | "boundary";
  /** Explicit group membership; overlapping the box does not add a symbol. */
  members?: string[];
  /** False only for an untouched new group; changed or older saved groups ask before deletion. */
  edited?: boolean;
};

/** One diagram, stored as one .canvas file. */
export type View = {
  id: string;
  name: string;
  /** Set for an inner view: the element it opens from. */
  owner?: string;
  level: string;
  items: ViewItem[];
  frames: Frame[];
  /** Inside a database: the positions are where the tables stand on its ER diagram, set by moving them there. */
  erd?: boolean;};

export type FeatureStatus = "Backlog" | "Planned" | "In progress" | "Done";
export type Priority = "P1" | "P2" | "P3";

export type Criterion = { done: boolean; text: string };

/** One numbered step of a feature inside an inner view. */
export type Step = { from?: string; to?: string; text: string };

export type Feature = {
  id: string;
  slug: string;
  name: string;
  status: FeatureStatus;
  priority: Priority;
  actors: string[];
  /** System-level elements this feature passes through. */
  touches: string[];
  story: string;
  criteria: Criterion[];
  /** Numbered steps per inner view, keyed by the view owner's element id. */
  steps: Record<string, Step[]>;
  /** Added while building, not planned first; waits for the architect to keep it. */
  unplanned?: boolean;
  /** The phase it ships in (a Phase's id). Left out while it is not in a phase. */
  phase?: string;
};

/**
 * A phase of building: what ships together. Real products are built in steps (an MVP, then more), and each phase can
 * be a release that people get. Phases are in order; a feature is in one of them, and the parts it goes through are
 * needed from the first phase whose features use them.
 */
export type Phase = {
  id: string;
  /** Such as "MVP" or "Payments and reports". */
  name: string;
  /** What this phase delivers, and why it comes then. */
  goal: string;
  /** Published to the people who use it at the end of this phase. */
  release: boolean;
  /** When it should be ready, as written: "2026-12", "end of Q1". */
  target?: string;
};

/**
 * A business scenario: something the business needs to happen from start to end (a customer rents a car), done by
 * the features it lists, in the order they happen. A feature can be in several scenarios, or in none.
 */
export type Scenario = {
  id: string;
  slug: string;
  name: string;
  /** What the business wants and why: who starts it, what happens, what they get at the end. */
  goal: string;
  /** How the business knows it works: results to measure or check. */
  outcomes: Criterion[];
  /** IDs of its features, in the order they happen. */
  features: string[];
};

/** What a project is, asked when it is created. Kept in planner.json and in the project's SQLite index. */
export type ProjectInfo = {
  description: string;
  /** Kind of system, e.g. "E-commerce" or "ERP / business system". */
  kind: string;
  /** Main technologies, as written, e.g. "React, NestJS, PostgreSQL". */
  stack: string;
  /** How big it is, e.g. "Small: one team, up to tens of thousands of users". Claude plans a design that fits it. */
  size?: string;
  /** Day it was created, YYYY-MM-DD. */
  created: string;
  /**
   * Where the code is, seen from the project's folder: ".." when the plan sits in a folder inside the code (made with
   * "In its code"), or a path. When set, the folder gets AGENTS.md, so a coding agent there can map and build the plan.
   */
  code?: string;
};

/** How far a part sits from the internet: outside your control, the way in, your own services, where the data lives. */
export type Zone = "public" | "edge" | "internal" | "private";
/** The six kinds of threat in STRIDE. */
export type Stride = "spoofing" | "tampering" | "repudiation" | "disclosure" | "denial" | "elevation";
export type Severity = "high" | "medium" | "low";
export type ThreatStatus = "open" | "handled" | "accepted";

/** A key, password or certificate the system needs, and where it is kept. */
export type Secret = {
  id: string;
  name: string;
  /** API key, password, certificate, signing key, connection string. */
  kind: string;
  /** What it opens: the ID of a database, queue or outside system, or a few words. */
  for: string;
  /** IDs of the parts that use it. */
  usedBy: string[];
  /** The ID of a secrets vault, or where else it is kept ("environment variable", "config file"). */
  storedIn: string;
  rotation: string;
  note: string;
};

/** One thing that could go wrong, on a part or a line, and what stops it. */
export type Threat = {
  id: string;
  /** ID of the part or line it is about; empty for the whole system. */
  on: string;
  /** Previous target removed from the plan. The record stays available for reassignment. */
  removedTarget?: string;
  /** Separate from the proposed mitigation; legacy accepted records are migrated on import. */
  acceptanceReason?: string;
  stride: Stride;
  severity: Severity;
  status: ThreatStatus;
  threat: string;
  mitigation: string;
};

/** One item of a checklist such as OWASP ASVS or GDPR. */
export type CheckItem = { id: string; standard: string; text: string; done: boolean; note: string; links: string[] };

/** A security finding the team looked at and keeps as it is, with why. */
export type Accepted = { key: string; why: string };

/** The part of the security plan that lives in security.md; the rest is in the parts' own fields. */
export type Security = { secrets: Secret[]; threats: Threat[]; checklist: CheckItem[]; accepted: Accepted[]; notes: string };

export type Project = {
  name: string;
  info?: ProjectInfo;
  elements: PlanElement[];
  relations: Relation[];
  views: View[];
  features: Feature[];
  /** Business scenarios, each made of features. Projects made before them have none. */
  scenarios?: Scenario[];
  /** The phases it is built in, first to last. Projects made before them have none. */
  phases?: Phase[];
  security?: Security;
  /** The threat model diagram as drawn, once anything on it was changed; until then it is drawn from the plan. */
  threatModel?: ThreatModelDoc;
};

/** How a threat model draws something: an external interactor, a process or a data store. */
export type DfdKind = "interactor" | "process" | "store";

/**
 * What is true of a part or a data flow, which decides the threats it faces (the properties in Microsoft's Threat
 * Modeling Tool). Each is worked out from the plan until it is set here.
 */
export type TmFact =
  /** A process: it checks who calls it. A data flow: the receiver checks who sent it. */
  | "authenticates"
  /** A process checks every input. */
  | "validatesInput"
  /** A process or data store keeps a record of who did what. */
  | "logs"
  /** A process runs with only the rights it needs. */
  | "leastPrivilege"
  /** A data store is encrypted at rest. */
  | "encryptedAtRest"
  /** A data store or a data flow holds personal, secret or payment data. */
  | "sensitive"
  /** A data flow is encrypted on the way (TLS). */
  | "encrypted"
  /** An external interactor proves who it is (signs in, a key, a signature). */
  | "authenticated";

/** A trust boundary: one of the trust zones, or one drawn on the diagram (a cloud account, a browser, a network). */
export type TmBoundary = { id: string; name: string; zone?: Zone; x: number; y: number; w: number; h: number };
/** Something drawn on the threat model only, not a part of the plan: a browser, an admin's laptop, a partner. */
export type TmShape = { id: string; kind: DfdKind; name: string; note: string; x: number; y: number };
/** A data flow drawn on the threat model only, from or to such a shape. */
export type TmFlow = { id: string; from: string; to: string; label: string; protects: string };

export type ThreatModelDoc = {
  /** Where each part of the plan is drawn, by its ID. */
  at: Record<string, { x: number; y: number }>;
  boundaries: TmBoundary[];
  shapes: TmShape[];
  flows: TmFlow[];
  /** Parts and lines of the plan left off the diagram. */
  hidden: string[];
  /** How a part of the plan is drawn, when not as its type says (an identity provider as an external interactor). */
  kinds: Record<string, DfdKind>;
  /** The facts set by hand, by part, flow or shape. */
  facts: Record<string, Partial<Record<TmFact, boolean>>>;
  /** What is out of scope of the threat model, with why. */
  outOfScope: Record<string, string>;
};
