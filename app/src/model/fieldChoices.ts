// What a field's value can be, for the right panel's lists: common choices for a field (an endpoint's method, a
// database's engine, a job's schedule), or the parts of this plan it names (what an adapter talks to, the tables a
// use case writes, the module a part is in). A value can always be typed instead; a list only saves the typing and
// keeps the names the same across the plan.

import { modulesOf } from "./fields";
import type { ElementType, PlanElement, Project } from "./types";

export type Choice = { value: string; label: string };
/** The choices for a field; `many` when it takes several, written separated by commas. */
export type FieldChoices = { options: Choice[]; many: boolean };

type Ref = {
  /** The types of the parts it names. */
  types: ElementType[];
  /** Where they are: beside it inside the same symbol, inside it, on the system diagram, or anywhere. Anywhere by default. */
  scope?: "same" | "inside" | "top";
  many?: boolean;
  /** Written as a link, [[Name]], as fields people read name a part; else as the name (tables, events, screens). */
  link?: boolean;
};
/** Choices worked out from the plan, such as each app with each way to sign in. */
type Made = (p: Project, el: PlanElement) => string[];
type Spec = string[] | Ref | Made;

const STORES: ElementType[] = ["database", "nosql", "cache", "searchindex", "storage", "warehouse", "timeseries", "vector", "graphdb", "spreadsheet", "file"];
const BROKERS: ElementType[] = ["queue", "topic"];
const CODE: ElementType[] = ["service", "server", "function", "worker", "job", "workflow"];
const APPS: ElementType[] = ["frontend", "mobile", "desktop", "cli", "kiosk", "extension"];
const PEOPLE: ElementType[] = ["actor", "team"];
const OUTSIDE: ElementType[] = ["external", "enterprise", "identity", "mlmodel"];

const LANGUAGES = ["TypeScript", "JavaScript", "Python", "Java", "Kotlin", "C#", "Go", "Rust", "PHP", "Ruby", "Swift", "Dart", "C++", "C", "Elixir", "Scala"];
const SCALING = ["Fixed: 1 instance", "Fixed: 2 instances", "Autoscale on CPU", "Autoscale on requests", "Autoscale on queue length", "Serverless: scales to zero"];
const RETRIES = ["3 times, waiting longer each time", "5 times, then the dead-letter queue", "None"];
const ON_FAILURE = ["Retry 3 times, then alert", "Alert the on-call team", "Send to the dead-letter queue", "Log it and go on"];
const TIMEOUT = ["10 seconds", "30 seconds", "5 minutes", "15 minutes", "1 hour"];
const SCHEDULE = ["Every 5 minutes", "Every hour", "Every night at 02:00", "Every Monday at 06:00", "First day of the month"];
const REFRESH = ["Real time", "Every 15 minutes", "Every hour", "Every night"];
const RETENTION = ["7 days", "30 days", "90 days", "1 year", "7 years", "Forever"];
const BACKUPS = ["Daily, kept 30 days, point-in-time restore", "Daily, kept 7 days", "Managed by the provider, point-in-time restore", "None: it can be rebuilt"];
const SCHEMA = ["JSON", "JSON Schema", "Avro", "Protobuf"];
const DB_ENGINES = [
  "PostgreSQL", "MySQL", "MariaDB", "SQL Server", "Oracle", "SQLite", "Azure SQL Database", "Amazon Aurora", "Supabase (PostgreSQL)",
  "Neon (PostgreSQL)", "CockroachDB", "PlanetScale (MySQL)", "Turso (SQLite)",
];
const BACKEND_FRAMEWORKS = [
  "NestJS", "Express", "Fastify", "Hono", "ASP.NET Core", "Spring Boot", "Quarkus", "Micronaut", "Ktor", "Django", "FastAPI", "Flask",
  "Ruby on Rails", "Laravel", "Symfony", "Gin (Go)", "Echo (Go)", "Axum (Rust)", "Phoenix (Elixir)",
];
const TEAMS: Ref = { types: ["team", "actor"], many: true, link: true };
const STATE = ["Local state", "A global store (Redux, Zustand)", "Server state (React Query)", "None"];
const AI_MODELS = ["Claude (Anthropic)", "GPT (OpenAI)", "Gemini (Google)", "Llama (Meta, open)", "Mistral", "DeepSeek", "Qwen", "Grok (xAI)"];
const RUNS_WHEN = ["On every pull request", "On every push to main", "Every night", "Before each release", "By hand"];

// Security fields, changed in the Security section: the ways to sign in, with the apps and identity providers of this
// plan. Their words are the ones the security checks read (MFA, SSO, JWT).
const tops = (p: Project, types: ElementType[]) => p.elements.filter((e) => !e.parent && types.includes(e.type));
const APP_TYPES: ElementType[] = APPS;
const SIGN_IN = ["email and password", "email and password with MFA", "SSO", "SSO + MFA", "a passkey", "a link sent by email"];
const enteredVia: Made = (p) => tops(p, APP_TYPES).flatMap((app) => SIGN_IN.map((how) => `[[${app.name}]] · ${how}`));
const appAuth: Made = (p) => [
  ...tops(p, ["identity"]).flatMap((idp) => [`SSO + MFA via [[${idp.name}]]`, `Email and password with MFA via [[${idp.name}]]`, `Email and password via [[${idp.name}]]`]),
  "Email and password with MFA, the framework's own",
  "Email and password, the framework's own",
  "None: no sign-in",
];
const authCheck: Made = (p) => [
  ...tops(p, ["identity"]).map((idp) => `JWT verified with [[${idp.name}]]`),
  "JWT verified with the backend's own keys",
  "An API key",
  "A client certificate (mTLS)",
];
const RATE_LIMIT = ["100 requests a minute per user", "1000 requests a minute per IP", "10 a minute on sign-in, 100 a minute otherwise"];
/** The parts of these types on the system diagram, as links, then the usual choices. */
const theseThen = (types: ElementType[], usual: string[]): Made => (p) => [...tops(p, types).map((e) => `[[${e.name}]]`), ...usual];

/** How often a key or password is changed. */
export const ROTATION = ["Every 30 days", "Every 90 days", "Every year", "When someone with access leaves", "On its own, by the platform"];

/** Choices by type, then field. */
const BY_TYPE: Partial<Record<ElementType, Record<string, Spec>>> = {
  actor: { "enters via": enteredVia, auth: ["SSO with MFA, sessions end after 30 minutes idle", "Email and password with MFA", "Email and password", "None: no sign-in"] },
  team: { owns: { types: [...CODE, "frontend", "mobile", "desktop", ...STORES], many: true, link: true }, "on call": ["Business hours", "24/7 rotation", "None"] },
  organization: {
    type: ["Customer", "Partner", "Supplier", "Reseller", "Regulator", "Tenant"],
    relationship: ["We sell to them", "We buy from them", "We work together", "They regulate us"],
  },

  frontend: {
    platform: ["Browser: single-page app", "Browser: server-rendered", "Browser: installable (PWA)"],
    framework: ["React", "Next.js", "React Router (Remix)", "Angular", "Vue", "Nuxt", "Svelte", "SvelteKit", "Astro", "SolidJS", "Qwik", "Blazor", "HTMX", "Plain HTML"],
    "served from": { types: ["cdn", "storage", "server", "service", "function"], link: true },
    auth: appAuth,
  },
  mobile: {
    platforms: ["iOS", "Android", "iPadOS"],
    framework: ["React Native", "Expo (React Native)", "Flutter", "Swift (SwiftUI)", "Kotlin (Jetpack Compose)", "Kotlin Multiplatform", ".NET MAUI", "Ionic", "Capacitor"],
    offline: ["No: needs a connection", "Read only, from a local copy", "Full: works offline, syncs later"],
    auth: appAuth,
  },
  desktop: {
    platforms: ["Windows", "macOS", "Linux"],
    framework: ["Electron", "Tauri", "WPF", "WinUI", "Windows Forms", ".NET MAUI", "Avalonia", "Flutter", "Qt", "JavaFX", "SwiftUI", "Wails"],
    install: ["Installer (MSI or EXE)", "An app store", "A zip to unpack", "Installed by IT (Intune, SCCM)"],
    "auto update": ["Yes, on its own", "Yes, asks first", "No"],
    auth: appAuth,
  },
  cli: {
    language: [...LANGUAGES, "Bash"],
    config: ["A config file in the user's folder", "Environment variables", "Flags only"],
    output: ["Text", "JSON", "A table", "Text, or JSON with --json"],
    auth: ["An API key in an environment variable", "Signs in through the browser (device login)", "A token in the config file", "None"],
  },
  kiosk: {
    hardware: ["A tablet on a stand", "An all-in-one touch screen", "A POS terminal", "A self-service kiosk with a printer", "A Windows PC with a touch screen"],
    framework: ["React (in a kiosk browser)", "Flutter", "Android (Kotlin)", "WPF", ".NET MAUI", "Electron"],
    auth: ["A staff PIN or card, signs out when idle", "Staff sign in with SSO", "None: anyone can use it"],
    offline: ["No: needs a connection", "Read only, from a local copy", "Full: works offline, syncs later"],
    peripherals: ["Receipt printer", "Card reader", "Barcode scanner", "Cash drawer", "NFC reader", "Camera", "Scale"],
  },
  extension: {
    browsers: ["Chrome", "Edge", "Firefox", "Safari", "Brave", "Opera"],
    permissions: ["Active tab only", "Storage", "Read and change one site", "Read and change all sites", "Tabs", "Cookies", "Notifications", "Clipboard"],
    "runs on": ["Only when clicked", "Only our site", "A list of sites", "Every site"],
    auth: appAuth,
  },
  statestore: {
    tool: ["Redux Toolkit", "Zustand", "Jotai", "MobX", "Pinia", "NgRx", "Angular signals", "React context", "TanStack Query", "Riverpod (Flutter)", "Bloc (Flutter)"],
    "saved to": ["Nowhere: gone on reload", "Local storage", "Session storage", "IndexedDB", "Secure device storage", "The server"],
    "changed by": { types: ["screen", "uicomponent", "module", "usecase", "adapter"], scope: "same", many: true },
  },

  gateway: {
    "auth check": authCheck,
    "rate limit": RATE_LIMIT,
    tech: ["Kong", "NGINX", "Traefik", "Envoy", "YARP", "Tyk", "Apigee", "AWS API Gateway", "Azure API Management", "Google API Gateway", "Spring Cloud Gateway", "Zuplo"],
  },
  service: {
    language: LANGUAGES,
    framework: BACKEND_FRAMEWORKS,
    "owns data": { types: ["database", "nosql", "entity"], many: true },
    publishes: { types: ["event", ...BROKERS], many: true },
    scaling: SCALING,
    replicas: ["1", "2", "3", "Autoscale, 2 to 10"],
    resources: ["0.5 vCPU, 512 MB", "1 vCPU, 1 GB", "2 vCPU, 4 GB"],
  },
  server: { language: LANGUAGES, framework: BACKEND_FRAMEWORKS, modules: { types: ["module"], scope: "inside", many: true }, scaling: SCALING },
  function: {
    runtime: ["Node.js", "Python", ".NET", "Java", "Go", "Ruby", "Rust", "Deno", "Bun", "A container"],
    trigger: ["An HTTP request", "A queue message", "A schedule", "A file uploaded", "An event", "A database change"],
    timeout: TIMEOUT,
    memory: ["128 MB", "256 MB", "512 MB", "1 GB", "2 GB"],
  },
  worker: { language: LANGUAGES, consumes: { types: [...BROKERS, "event"], many: true, link: true }, concurrency: ["1", "5", "10", "50"], retries: RETRIES },
  job: { schedule: SCHEDULE, timeout: TIMEOUT, "on failure": ON_FAILURE },
  workflow: {
    engine: ["Temporal", "AWS Step Functions", "Azure Durable Functions", "Azure Logic Apps", "Camunda", "Netflix Conductor", "Inngest", "Restate", "Our own, in the database"],
    "started by": { types: [...CODE, "endpoint", "usecase", "event", ...BROKERS, "job"], many: true, link: true },
    "on failure": ["Undo the steps done so far (compensate)", "Retry 3 times, then alert", "Stop and wait for a person", "Send to the dead-letter queue"],
    "runs for": ["Seconds", "Minutes", "Hours", "Days", "Weeks"],
  },
  api: {
    style: ["REST", "GraphQL", "gRPC", "tRPC", "JSON-RPC", "SOAP", "WebSocket"],
    auth: ["JWT bearer token", "OAuth 2.0", "API key", "mTLS", "None: public"],
    versioning: ["In the path (/v1)", "In a header", "None yet"],
  },
  endpoint: {
    method: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    "routes to": { types: ["service", "server", "function", "endpoint"], link: true },
    "rate limit": ["100 requests a minute per user", "1000 requests a minute per IP", "None"],
    paging: ["limit and cursor", "page and page size", "None: the list is always short"],
    idempotency: ["An Idempotency-Key header, kept 24 hours", "The client's order or payment ID", "Not needed: repeating it changes nothing"],
  },
  usecase: {
    writes: { types: ["entity"], many: true },
    emits: { types: ["event", ...BROKERS], many: true },
  },
  adapter: {
    "talks to": { types: [...STORES, ...BROKERS, ...OUTSIDE, "service", "server", "function", "endpoint", "entity", "notification", "realtime", "mcp", "knowledge"], many: true, link: true },
    pattern: ["Repository", "HTTP client", "Message publisher", "Message consumer", "Cache client", "File store client", "SDK wrapper", "AI model client"],
    maps: { types: ["entity"], many: true },
  },
  middleware: {
    "runs on": ["Every request", "Requests to /api", "Signed-in routes only", "Admin routes only"],
    order: ["1: first", "2", "3", "4", "Last"],
    does: ["Checks the sign-in token", "Checks the role", "Checks the input", "Limits the rate", "Logs each request", "Adds CORS headers", "Catches errors", "Adds a request ID"],
    "on fail": ["401 Unauthorized", "403 Forbidden", "400 Bad Request", "429 Too Many Requests", "500 with a generic message"],
  },

  database: { engine: DB_ENGINES, owner: { types: [...CODE, "module", "team"], many: true, link: true }, backups: BACKUPS, migrations: ["Prisma Migrate", "EF Core migrations", "Flyway", "Liquibase", "Alembic", "Django migrations", "Rails migrations", "TypeORM", "Knex", "golang-migrate"], "runs as": ["Managed by the cloud", "A container", "On a VM"], size: ["Small: 2 vCPU, 4 GB", "Medium: 4 vCPU, 16 GB", "Large: 8 vCPU, 32 GB"] },
  nosql: { engine: ["MongoDB", "DynamoDB", "Cosmos DB", "Firestore", "Cassandra", "ScyllaDB", "Couchbase", "Redis (as a database)", "RavenDB"], owner: { types: [...CODE, "team"], many: true, link: true }, consistency: ["Strong", "Eventual", "Session", "Bounded staleness"], backups: BACKUPS },
  cache: { engine: ["Redis", "Valkey", "Dragonfly", "Memcached", "Amazon ElastiCache", "Azure Cache for Redis", "Upstash Redis", "In memory, in the service"], TTL: ["1 minute", "5 minutes", "1 hour", "1 day", "None: until changed"], "cleared when": ["The data changes", "Its TTL runs out", "The data changes, or its TTL runs out"] },
  searchindex: { engine: ["Elasticsearch", "OpenSearch", "Azure AI Search", "Algolia", "Meilisearch", "Typesense", "Apache Solr", "Vespa"], source: { types: STORES, link: true }, refresh: REFRESH },
  storage: { provider: ["Amazon S3", "Azure Blob Storage", "Google Cloud Storage", "Cloudflare R2", "Backblaze B2", "Supabase Storage", "Firebase Storage", "MinIO", "A network share"], access: ["Private, through signed URLs", "Private, through the backend", "Public read"], retention: RETENTION, format: ["Parquet", "CSV", "JSON", "Avro", "Delta"] },
  warehouse: { engine: ["Snowflake", "BigQuery", "Redshift", "Databricks", "Microsoft Fabric", "Azure Synapse", "ClickHouse", "DuckDB / MotherDuck"], sources: { types: [...STORES, "enterprise", "external"], many: true, link: true }, refresh: REFRESH, consumers: { types: ["report", ...PEOPLE], many: true, link: true } },
  timeseries: { engine: ["InfluxDB", "TimescaleDB", "Prometheus", "VictoriaMetrics", "QuestDB", "ClickHouse", "Azure Data Explorer"], retention: RETENTION, resolution: ["1 second", "10 seconds", "1 minute", "5 minutes"] },
  vector: { engine: ["pgvector", "Pinecone", "Qdrant", "Weaviate", "Milvus", "Chroma", "LanceDB", "MongoDB Atlas Vector Search", "Azure AI Search"], dimensions: ["384", "768", "1024", "1536", "3072"], source: { types: STORES, link: true } },
  graphdb: {
    engine: ["Neo4j", "Amazon Neptune", "ArangoDB", "Memgraph", "TigerGraph", "Azure Cosmos DB (Gremlin)"],
    owner: { types: [...CODE, "team"], many: true, link: true },
    backups: BACKUPS,
  },
  spreadsheet: {
    tool: ["Microsoft Excel (OneDrive or SharePoint)", "Google Sheets", "Airtable", "Smartsheet", "An Excel file on a share"],
    "edited by": { types: [...PEOPLE, ...CODE], many: true, link: true },
    "read by": { types: [...CODE, ...APPS, "module", "adapter", "report", "integration"], many: true, link: true },
  },
  file: { format: ["JSON", "YAML", "CSV", "XML", "INI", "TOML", "Excel", "PDF"], "written by": { types: [...CODE, ...APPS, "module", "adapter"], many: true, link: true }, "read by": { types: [...CODE, ...APPS, "module", "adapter"], many: true, link: true } },
  enum: { "used by": { types: ["entity", "class", "endpoint", "screen", "statemachine"], many: true } },
  entity: { "stored in": { types: ["database", "nosql", "warehouse"], link: true }, source: { types: [...STORES, "enterprise", "external"], link: true }, refresh: REFRESH, TTL: ["None", "1 hour", "1 day", "30 days"], "used by": { types: ["endpoint"], scope: "same", many: true } },

  queue: { engine: ["RabbitMQ", "Amazon SQS", "Azure Service Bus", "Azure Storage Queues", "Google Pub/Sub", "NATS", "ActiveMQ", "Redis (BullMQ)", "Cloudflare Queues", "A database table (outbox)"], delivery: ["At least once", "At most once", "Exactly once"], "dead letters": ["A dead-letter queue, checked every day", "A dead-letter queue, with an alert", "Kept retrying", "Dropped and logged"] },
  topic: { engine: ["Apache Kafka", "Confluent Cloud", "Amazon Kinesis", "Amazon EventBridge", "Azure Event Hubs", "Azure Event Grid", "Google Pub/Sub", "Redpanda", "Apache Pulsar", "NATS JetStream"], partitions: ["1", "3", "6", "12", "24"], retention: RETENTION, schema: SCHEMA },
  event: {
    "published by": { types: [...CODE, "usecase"], many: true, link: true },
    "consumed by": { types: [...CODE, "usecase"], many: true, link: true },
    through: { types: BROKERS, link: true },
    schema: SCHEMA,
    ordering: ["None", "Per key (such as per order)", "Global: one at a time"],
    "on failure": ON_FAILURE,
  },
  notification: {
    channel: ["Email", "SMS", "Push", "In the app", "WhatsApp", "Slack or Teams"],
    "sent when": { types: ["event", "usecase", "job", "process", "workflow"], many: true, link: true },
    to: { types: ["actor", "team"], many: true, link: true },
    provider: theseThen(["external"], ["SendGrid", "Amazon SES", "Postmark", "Resend", "Mailgun", "Twilio", "Firebase Cloud Messaging", "Apple Push (APNs)", "OneSignal"]),
    template: ["In the code", "At the provider", "In the database, edited by admins"],
  },
  realtime: {
    tech: ["WebSocket", "Socket.IO", "SignalR", "Server-sent events", "GraphQL subscriptions", "Pusher", "Ably", "Supabase Realtime", "Firebase Realtime Database"],
    auth: ["The sign-in token, checked on connect", "A short-lived ticket from the API", "None: public updates"],
    "if cut off": ["Reconnects, then fetches what it missed", "Reconnects, and misses what was sent meanwhile", "Falls back to asking every few seconds"],
  },
  webhook: { direction: ["Incoming: they call us", "Outgoing: we call them"], auth: ["A signature (HMAC) on each call", "A secret in a header", "mTLS", "None"], retries: RETRIES },

  cdn: { provider: ["Cloudflare", "Amazon CloudFront", "Azure Front Door", "Google Cloud CDN", "Akamai", "Fastly", "Bunny CDN"], serves: { types: ["frontend", "storage"], many: true, link: true }, cache: ["Files a year, pages not cached", "Everything an hour", "As the server says"] },
  loadbalancer: { product: ["AWS Application Load Balancer", "AWS Network Load Balancer", "Azure Application Gateway", "Azure Load Balancer", "Google Cloud Load Balancing", "NGINX", "HAProxy", "Traefik", "Envoy"], type: ["Application (HTTP, layer 7)", "Network (TCP, layer 4)"], "routes to": { types: [...CODE, "gateway", "container", "vm"], many: true, link: true }, "health check": ["GET /health every 10 seconds", "TCP connect every 10 seconds"], TLS: ["Ends here: HTTPS to here, HTTP behind", "End to end: HTTPS behind too", "Passes through"] },
  dns: { provider: ["Cloudflare", "Amazon Route 53", "Azure DNS", "Google Cloud DNS", "The domain registrar"] },
  vm: { size: ["2 vCPU, 4 GB", "4 vCPU, 16 GB", "8 vCPU, 32 GB"], os: ["Ubuntu Linux", "Debian", "Red Hat Enterprise Linux", "Rocky Linux", "Amazon Linux", "Windows Server"], runs: { types: [...CODE, "container", "database"], many: true, link: true } },
  container: { runs: { types: [...CODE], link: true }, replicas: ["1", "2", "3", "Autoscale, 2 to 10"], resources: ["0.5 vCPU, 512 MB", "1 vCPU, 1 GB", "2 vCPU, 4 GB"] },
  cluster: { platform: ["AKS (Azure)", "EKS (AWS)", "GKE (Google)", "DigitalOcean Kubernetes", "OpenShift", "Rancher (RKE2)", "k3s", "Docker Swarm", "Nomad"], nodes: ["3 nodes", "Autoscale, 3 to 10 nodes", "Serverless nodes"] },
  hosting: {
    provider: [
      "Vercel", "Netlify", "Cloudflare Pages", "Azure App Service", "Azure Container Apps", "Azure Static Web Apps", "Google Cloud Run", "Firebase Hosting",
      "AWS App Runner", "AWS Amplify", "AWS Elastic Beanstalk", "Heroku", "Render", "Fly.io", "Railway", "DigitalOcean App Platform",
    ],
    plan: ["Free", "Hobby", "Pro", "Team or business", "Pay as you go"],
    runs: { types: [...CODE, "frontend", "database", "cache"], many: true, link: true },
    region: theseThen(["region"], ["Nearest to the users", "EU (Frankfurt)", "EU (Ireland)", "US East", "US West", "Asia (Singapore)"]),
  },
  mesh: {
    product: ["Istio", "Linkerd", "Consul Connect", "Cilium Service Mesh", "Kuma", "Dapr"],
    mTLS: ["Required between all services", "Allowed, not yet required", "Off"],
    retries: ["2 retries on errors, 1 second timeout", "None"],
    covers: { types: [...CODE, "container", "cluster"], many: true, link: true },
  },
  region: { provider: ["AWS", "Azure", "Google Cloud", "Oracle Cloud", "Hetzner", "DigitalOcean", "On premises", "Another cloud"], failover: ["None", "Backups copied to a second region", "A second region on warm standby", "Active in two regions"] },
  environment: { name: ["Local", "Development", "Test", "Preview (per pull request)", "Staging", "UAT", "Production"], data: ["Made-up data", "A copy of production, masked", "Production data"], access: ["Developers", "The team and testers", "Operations only, with approval"] },

  identity: {
    product: ["Microsoft Entra ID", "Entra External ID", "Auth0", "Okta", "Keycloak", "Amazon Cognito", "Firebase Authentication", "Supabase Auth", "Clerk", "Google Identity Platform", "Our own (ASP.NET Identity, Devise)"],
    protocol: ["OIDC", "OAuth 2.0", "SAML 2.0", "OIDC and SAML"],
    users: ["Its own user store", "From the company directory (Entra ID, Active Directory)", "Social sign-in (Google, Apple, Microsoft)", "Its own store and social sign-in"],
    MFA: ["MFA for everyone", "MFA for admins", "MFA optional", "None"],
    tokens: ["JWT, 15 minutes, plus a refresh token", "JWT, 1 hour", "A session cookie", "Opaque tokens, checked with the provider"],
  },
  waf: { product: ["Cloudflare WAF", "AWS WAF", "Azure Web Application Firewall", "Google Cloud Armor", "Akamai", "ModSecurity (OWASP rules)"], protects: { types: ["gateway", "loadbalancer", "cdn", "frontend", "server", "service", "function", "realtime", "hosting"], many: true, link: true }, rules: ["The OWASP core rule set", "Managed rules and rate limits", "Bot protection"], "rate limit": ["100 requests a minute per IP", "1000 requests a minute per IP", "None"] },
  secrets: { product: ["Azure Key Vault", "AWS Secrets Manager", "HashiCorp Vault", "Google Secret Manager", "1Password", "Doppler", "Infisical", "The platform's secret settings"] },
  policy: {
    "applies to": { types: ["actor", "endpoint", "team"], many: true, link: true },
    reviewed: ["Every quarter", "Every year", "When roles change"],
    checks: ["The JWT's signature and expiry", "An API key", "An IP allow list", "A client certificate (mTLS)"],
    "on fail": ["401 Unauthorized", "403 Forbidden", "429 Too Many Requests"],
  },
  certificate: {
    covers: { types: ["dns", "frontend", "gateway", "loadbalancer", "cdn", "api", "hosting", "service", "server"], many: true, link: true },
    issuer: ["Let's Encrypt", "The cloud provider (ACM, Azure, Google)", "DigiCert", "Sectigo", "Our own certificate authority", "Self-signed"],
    "valid for": ["90 days", "1 year", "2 years"],
    renewal: ["On its own (ACME, cert-manager)", "On its own, by the cloud", "By hand, with a reminder", "By hand"],
    "kept in": theseThen(["secrets"], ["The load balancer", "The CDN", "The hosting platform", "A file on the server"]),
  },
  audit: {
    records: ["Sign-ins and failed sign-ins", "Changes to records", "Admin actions", "Role changes", "Data exports", "Deletions", "Payments"],
    "stored in": { types: [...STORES, "logging"], link: true },
    "kept for": RETENTION,
    "read by": { types: PEOPLE, many: true, link: true },
  },

  external: {
    type: ["Payments", "Email", "SMS", "Maps", "Sign-in", "AI", "Storage", "Analytics", "Shipping", "Accounting", "Tax", "Identity checks (KYC)", "Video", "Calendar", "Another API"],
    contract: ["A REST API", "An SDK", "Webhooks", "Files over SFTP", "Email"],
    "if down": ["Retry later, from a queue", "Show an error and let people try again", "Use a fallback provider", "Keep the work, finish it when it is back"],
  },
  enterprise: {
    product: ["SAP", "Salesforce", "Microsoft Dynamics 365", "Oracle", "Workday", "ServiceNow", "NetSuite", "HubSpot", "Odoo", "Sage", "QuickBooks", "Our own older system"],
    owner: TEAMS,
    interface: ["A REST API", "SOAP", "Files exported and imported", "A database link", "A message queue"],
    sync: ["Real time", "Every 15 minutes", "Every night", "By hand"],
  },
  integration: {
    product: ["Zapier", "Make", "n8n", "Power Automate", "Azure Logic Apps", "MuleSoft", "Boomi", "Workato", "Apache Camel", "BizTalk"],
    connects: { types: [...OUTSIDE, ...CODE, ...STORES], many: true, link: true },
    runs: ["When something happens (a trigger)", "On a schedule", "By hand"],
  },

  mlmodel: {
    model: [...AI_MODELS, "Our own trained model"],
    task: ["Writing text", "Answering questions", "Classifying", "Pulling out data", "Summarising", "Translating", "Embeddings", "Predicting", "Recognising images", "Making images", "Speech to text", "Text to speech"],
  },
  agent: {
    model: AI_MODELS,
    tools: { types: ["aitool", "mcp"], many: true, link: true },
    guardrails: ["A person approves anything that cannot be undone", "Only the tools listed, with the user's rights", "A spending limit per day", "Stops after 10 steps"],
  },
  prompt: {
    model: theseThen(["mlmodel"], AI_MODELS),
    output: ["Free text", "Markdown", "JSON with a schema", "One label from a list", "Yes or no"],
    version: ["v1", "v2", "v3"],
  },
  aitool: {
    calls: { types: ["endpoint", "usecase", "adapter", "service", "external", "database", "mcp"], link: true },
    "needs approval": ["No", "Yes: a person approves each use", "Only above a limit"],
  },
  mcp: {
    transport: ["Streamable HTTP", "stdio (runs on the user's computer)", "Server-sent events (older)"],
    tools: { types: ["aitool"], scope: "inside", many: true },
    auth: ["OAuth 2.1", "An API key", "None: runs on the user's computer"],
  },
  knowledge: {
    sources: { types: [...STORES, "enterprise", "external", "integration"], many: true, link: true },
    "split into": ["Pages", "Paragraphs", "Chunks of about 500 tokens", "Chunks of about 1000 tokens, overlapping"],
    "embedded with": ["OpenAI text-embedding-3", "Voyage AI", "Cohere Embed", "Gemini embeddings", "A local model (sentence-transformers)"],
    "stored in": { types: ["vector", "searchindex", "database"], link: true },
  },
  evaluation: {
    checks: { types: ["mlmodel", "agent", "prompt"], many: true, link: true },
    "test set": ["50 real questions with good answers", "Made-up cases for each rule", "Past conversations, made anonymous"],
    measures: ["Correct answers", "Follows the format", "No made-up facts", "Safe answers", "Tone", "Cost", "Speed"],
    "pass mark": ["90% correct", "95% correct", "No worse than the last version"],
    runs: ["On every change to a prompt or model", ...RUNS_WHEN.slice(2)],
  },
  pipeline: { tool: ["Apache Airflow", "dbt", "Azure Data Factory", "Microsoft Fabric", "AWS Glue", "Dagster", "Prefect", "Fivetran", "Airbyte", "Databricks (Spark)"], source: { types: [...STORES, "enterprise", "external"], link: true }, target: { types: STORES, link: true }, schedule: SCHEDULE },
  stream: { engine: ["Apache Flink", "Spark Structured Streaming", "Kafka Streams", "Azure Stream Analytics", "Materialize", "RisingWave"], input: { types: [...BROKERS, "device", "edge"], link: true }, output: { types: [...STORES, ...BROKERS], link: true }, window: ["Every minute (tumbling)", "The last 5 minutes (sliding)", "Per session"] },
  report: { tool: ["Power BI", "Tableau", "Looker", "Looker Studio", "Metabase", "Grafana", "Apache Superset", "Redash"], audience: { types: PEOPLE, many: true, link: true }, refresh: REFRESH },
  analytics: {
    tool: ["Google Analytics 4", "PostHog", "Mixpanel", "Amplitude", "Segment", "Matomo", "Plausible", "Microsoft Clarity", "Our own events table"],
    tracks: { types: APPS, many: true, link: true },
    consent: ["Asks first (cookie banner)", "No personal data, so none is needed", "Not asked yet"],
    "used by": { types: PEOPLE, many: true, link: true },
  },

  device: { "connects via": ["Wi-Fi", "Ethernet", "Bluetooth", "USB", "Serial (RS-232 or RS-485)", "Cellular (4G or 5G)", "NB-IoT or LTE-M", "LoRaWAN", "Zigbee", "Thread (Matter)", "NFC"], power: ["Mains", "Battery", "Battery and solar", "Power over Ethernet"] },
  edge: { protocols: ["MQTT", "Modbus", "OPC UA", "BACnet", "CoAP", "LwM2M", "Matter", "HTTP"], buffering: ["Hours, on local disk", "Minutes, in memory", "None"], "connects to": { types: [...BROKERS, ...CODE, "gateway"], link: true } },
  firmware: { language: ["C", "C++", "Rust", "MicroPython", "Arduino"], "target chip": ["ESP32", "STM32", "RP2040 (Raspberry Pi Pico)", "nRF52", "nRF54", "AVR (Arduino)", "Raspberry Pi (Linux)"], update: ["Over the air", "By cable", "It cannot be updated"] },

  repo: { host: ["GitHub", "GitLab", "Azure DevOps", "Bitbucket", "Gitea or Forgejo"], branches: ["main, with short-lived branches", "main and develop (GitFlow)", "main only"], owners: TEAMS },
  cicd: {
    tool: ["GitHub Actions", "GitLab CI", "Azure Pipelines", "Jenkins", "CircleCI", "Bitbucket Pipelines", "Argo CD (GitOps)", "Flux (GitOps)"],
    triggers: ["A push to main", "A pull request", "A tag or release", "By hand"],
    "deploys to": { types: ["environment", "cluster", "vm", "container", "region", "hosting", "registry"], many: true, link: true },
  },
  registry: {
    product: ["GitHub Packages (GHCR)", "Docker Hub", "Azure Container Registry", "Amazon ECR", "Google Artifact Registry", "GitLab registry", "JFrog Artifactory", "Sonatype Nexus"],
    stores: ["Container images", "npm packages", "NuGet packages", "Maven packages", "Python packages", "Helm charts", "Installers"],
    access: ["Private: the pipeline pushes, the servers pull", "Private, inside the company", "Public"],
    retention: ["The last 10 versions", ...RETENTION],
  },
  iac: {
    tool: ["Terraform", "OpenTofu", "Pulumi", "Bicep", "AWS CloudFormation", "AWS CDK", "Ansible", "Helm charts"],
    creates: { types: ["region", "network", "cluster", "vm", "container", "hosting", "database", "nosql", "storage", "cdn", "dns", "loadbalancer", "environment", "secrets"], many: true, link: true },
    state: ["In cloud storage, locked", "In Terraform Cloud or HCP", "Kept by the cloud (Bicep, CloudFormation)", "A local file"],
    "applied by": { types: ["cicd", "team", "actor"], link: true },
  },
  test: {
    kind: ["Unit tests", "Integration tests", "End-to-end tests", "API tests", "Contract tests", "Load tests", "Security tests", "Accessibility tests"],
    tool: ["Vitest", "Jest", "Playwright", "Cypress", "pytest", "JUnit", "xUnit", "NUnit", "Go test", "k6", "JMeter", "Postman"],
    checks: { types: [...CODE, ...APPS, "endpoint", "usecase", "screen", "module", "api"], many: true, link: true },
    runs: RUNS_WHEN,
  },
  config: { tool: ["Environment variables", "LaunchDarkly", "Unleash", "ConfigCat", "Flagsmith", "GrowthBook", "PostHog feature flags", "Firebase Remote Config", "Azure App Configuration", "AWS AppConfig"], "per environment": ["Yes", "No"], owner: TEAMS },
  monitoring: { tool: ["Grafana and Prometheus", "Grafana Cloud", "Datadog", "Azure Monitor (App Insights)", "Amazon CloudWatch", "Google Cloud Monitoring", "New Relic", "Dynatrace", "Sentry", "Better Stack"], "on call": { types: ["team", "actor"], many: true, link: true } },
  logging: {
    tool: ["OpenTelemetry and Grafana Loki", "Elasticsearch and Kibana (ELK)", "Seq", "Splunk", "Datadog", "Azure Monitor", "Amazon CloudWatch", "Google Cloud Logging", "Axiom", "Better Stack"],
    sources: { types: [...CODE, ...APPS, "gateway", "mcp", "agent"], many: true, link: true },
    retention: RETENTION,
  },
  runbook: {
    when: ["An alert fires", "A service is down", "Restoring from a backup", "A key or password leaked", "A release went wrong", "Every month, by hand"],
    "last tried": ["Never", "This month", "This quarter", "This year"],
  },

  process: { owner: TEAMS, SLA: ["1 hour", "1 working day", "3 working days", "1 week"] },
  startend: { kind: ["Start", "End", "End: failed", "End: cancelled"] },
  inputoutput: { direction: ["Input", "Output", "Input and output"] },
  manualinput: { "entered by": { types: PEOPLE, link: true } },
  manualoperation: { "done by": { types: PEOPLE, link: true } },
  subprocess: { "performed by": { types: [...PEOPLE, ...CODE], link: true } },
  connector: { "continues at": { types: ["connector"], scope: "same", link: true } },
  offpage: { "continues in": { types: ["flowchart", "subprocess", "process", "workflow"], link: true } },
  task: { "done by": { types: [...PEOPLE, ...CODE], link: true }, runs: { types: [...CODE, "usecase", "adapter", "aitool", "external"], link: true } },
  decision: { "decided by": { types: [...PEOPLE, ...CODE], link: true } },
  timer: {
    "waits for": ["A set time", "A date", "A reply, or a deadline", "Another step to finish"],
    "how long": ["1 hour", "1 day", "3 days", "1 week", "30 days"],
    then: ["Goes on", "Sends a reminder", "Escalates to a manager", "Cancels"],
  },
  statemachine: { "applies to": { types: ["entity", "document", "class"] } },
  document: { format: ["PDF", "A web form", "Paper", "Word", "Excel", "Email"], owner: TEAMS, retention: RETENTION },
  rule: { "applies to": { types: ["actor", "entity", "usecase", "process", "workflow", "statemachine"], many: true, link: true }, source: ["A law or regulation", "Company policy", "A contract", "What customers asked for"] },
  capability: { owner: TEAMS, maturity: ["Not yet", "Starting", "Defined", "Managed", "Optimised"], "supported by": { types: [...CODE, ...APPS, "enterprise", "external", "integration"], many: true, link: true } },
  goal: { "by when": ["This quarter", "This year", "At launch", "3 months after launch"], owner: TEAMS },
  pricing: { price: ["Free", "$9 a month", "$29 a month", "$99 a month", "Ask us"], billed: ["Monthly", "Yearly", "Monthly or yearly", "Once", "By use"] },

  module: {
    language: LANGUAGES,
    "depends on": { types: ["module", "library"], many: true },
    "owns data": { types: ["entity"], many: true },
    screens: { types: ["screen"], scope: "same", many: true },
    state: STATE,
  },
  library: { language: LANGUAGES, license: ["MIT", "Apache-2.0", "BSD-3-Clause", "ISC", "MPL-2.0", "GPL-3.0", "LGPL", "AGPL-3.0", "Proprietary"], "used by": { types: [...CODE, "frontend", "mobile", "desktop", "module"], many: true, link: true } },
  class: { kind: ["Class", "Abstract class", "Struct", "Record", "Enum", "Static class"] },
  interface: { "implemented by": { types: ["class"], scope: "same", many: true } },
  plugin: { host: { types: ["frontend", "desktop", "server", "service"], link: true } },
  script: {
    language: [...LANGUAGES, "Bash", "PowerShell", "SQL"],
    "run by": { types: ["cicd", "job", "team", "actor"], link: true },
    when: ["Once, at setup", "On every deploy", "By hand when needed", "Every night"],
  },
  adr: { status: ["Proposed", "Accepted", "Deprecated", "Superseded"], deciders: TEAMS },
  question: { "asked by": { types: PEOPLE, link: true }, "answer by": ["This week", "Before building starts", "Before the release"] },
  risk: { likelihood: ["Low", "Medium", "High"], impact: ["Low", "Medium", "High"], plan: ["Avoid it", "Make it less likely", "Be ready if it happens", "Accept it"], owner: TEAMS },
  quality: {
    kind: ["Speed", "Up time", "Scale", "Security", "Privacy", "Accessibility", "Recovery", "Cost"],
    target: [
      "99.9% up each month", "Pages load in under 2 seconds", "API answers in under 300 ms for 95% of calls", "10,000 people at once",
      "Back within 4 hours, losing at most 15 minutes of data", "WCAG 2.2 AA",
    ],
    "applies to": { types: [...CODE, ...APPS, "api", "endpoint", "database"], many: true, link: true },
    "checked by": { types: ["test", "monitoring", "evaluation"], link: true },
  },
};

/** Fields with the same choices whatever the type. */
const ANY_TYPE: Record<string, Spec> = {
  language: LANGUAGES,
  scaling: SCALING,
  retries: RETRIES,
  "on failure": ON_FAILURE,
  timeout: TIMEOUT,
  schedule: SCHEDULE,
  retention: RETENTION,
  refresh: REFRESH,
  owner: TEAMS,
  "depends on": { types: ["module", "library", ...CODE], many: true },
};

/** Fields that take several values from a fixed list (an app's platforms). */
const MANY = new Set(["platforms", "protocols", "connects via", "triggers", "browsers", "permissions", "peripherals", "channel", "records", "measures", "stores"]);

const split = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
const bare = (v: string) => v.replace(/^\[\[|\]\]$/g, "").trim().toLowerCase();

/** The module names a part can be in: its owner's modules, the module symbols in it, and what the parts beside it say; then the others in the plan. */
function moduleChoices(p: Project, el: PlanElement): string[] {
  const value = (e: PlanElement, k: string) => e.props.find(([key]) => key.trim().toLowerCase() === k)?.[1] ?? "";
  const owner = el.parent ? p.elements.find((e) => e.id === el.parent) : undefined;
  const near = [
    ...(owner ? split(value(owner, "modules")) : []),
    ...p.elements.filter((e) => e.parent === el.parent && e.type === "module").map((e) => e.name),
    ...p.elements.filter((e) => e.parent === el.parent && e.id !== el.id).map((e) => value(e, "module").trim()),
  ];
  const far = p.elements.filter((e) => e.parent !== el.parent).flatMap((e) => [value(e, "module").trim(), ...(e.type === "module" ? [e.name] : [])]);
  const seen = new Set<string>();
  return [...near, ...far.sort((a, b) => a.localeCompare(b))].filter((m) => m && !seen.has(m.toLowerCase()) && !!seen.add(m.toLowerCase()));
}

/** The choices for one of a symbol's fields, or null when it is written freely. */
export function choicesFor(p: Project, el: PlanElement, field: string): FieldChoices | null {
  const key = field.trim().toLowerCase();
  if (key === "module" && el.parent && modulesOf(p, el.parent)) {
    const names = moduleChoices(p, el);
    return names.length ? { options: names.map((n) => ({ value: n, label: n })), many: false } : null;
  }
  const byType = BY_TYPE[el.type] ?? {};
  const spec = Object.entries(byType).find(([k]) => k.toLowerCase() === key)?.[1] ?? Object.entries(ANY_TYPE).find(([k]) => k.toLowerCase() === key)?.[1];
  if (!spec) return null;
  if (typeof spec === "function") {
    const made = spec(p, el);
    return made.length ? { options: made.map((v) => ({ value: v, label: v.replace(/\[\[([^\]]+)\]\]/g, "$1") })), many: false } : null;
  }
  if (Array.isArray(spec)) return { options: spec.map((v) => ({ value: v, label: v })), many: MANY.has(key) };
  const parts = p.elements.filter(
    (e) =>
      e.id !== el.id && spec.types.includes(e.type) &&
      (spec.scope === "same" ? e.parent === el.parent : spec.scope === "inside" ? e.parent === el.id : spec.scope === "top" ? !e.parent : true),
  );
  if (!parts.length) return null;
  // The parts beside it first, then the rest; each name once.
  const near = (e: PlanElement) => (e.parent === el.parent ? 0 : 1);
  const seen = new Set<string>();
  const options = [...parts]
    .sort((a, b) => near(a) - near(b) || a.name.localeCompare(b.name))
    .filter((e) => !seen.has(e.name.toLowerCase()) && !!seen.add(e.name.toLowerCase()))
    .map((e) => ({ value: spec.link ? `[[${e.name}]]` : e.name, label: e.name }));
  return { options, many: !!spec.many };
}

/** A field's values, one by one: "[[Shop DB]], [[Stripe]]" is two. */
export const valuesOf = split;
/** Whether a value is one of the choices, whatever its case and with or without [[ ]]. */
export const isChoice = (c: FieldChoices, v: string) => c.options.some((o) => bare(o.value) === bare(v));
/** The choice a value is, or the value as written. */
export const choiceFor = (c: FieldChoices, v: string) => c.options.find((o) => bare(o.value) === bare(v));

/** Every type and field with its own choices, for the checks. */
export const choiceFields = () => Object.entries(BY_TYPE).flatMap(([t, by]) => Object.keys(by ?? {}).map((field) => ({ type: t as ElementType, field })));
