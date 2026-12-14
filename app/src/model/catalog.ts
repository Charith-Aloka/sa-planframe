import type { ElementType, FeatureStatus, PlanElement, Priority, Project } from "./types";
import { FLOWCHART_CONTENTS, FLOWCHART_STEPS, isFlowStep } from "./flowchart";

/** Color family on the canvas; maps to the --c-* / --f-* CSS tokens. */
export type Tone = "actor" | "front" | "gate" | "svc" | "data" | "queue" | "infra" | "ext" | "feat" | "sec" | "ai" | "biz" | "dev";

export type TypeInfo = {
  label: string;
  /** One line shown in the symbol library and as a tooltip. */
  desc: string;
  /** Extra words the library search should match. */
  keywords?: string;
  /** Top-level folder, or the subfolder inside the owner's folder when it lives in an inner view. */
  folder: string;
  tone: Tone;
  /** ID prefix, e.g. SVC for SVC-01. */
  prefix: string;
  /** Frontmatter fields and headings a new file starts with. */
  template: { props: string[]; body: string };
  /** Symbols suggested inside this one. Types with a list can be opened into an inner view. */
  inner?: ElementType[];
};

const rules = "## Rules\n- ";
const T = (
  label: string, desc: string, folder: string, tone: Tone, prefix: string,
  props: string[], body: string, extra: Partial<Pick<TypeInfo, "keywords" | "inner">> = {},
): TypeInfo => ({ label, desc, folder, tone, prefix, template: { props, body }, ...extra });

const SERVICE_INSIDE: ElementType[] = ["endpoint", "usecase", "adapter", "entity", "event", "middleware", "statemachine", "enum"];
const APP_INSIDE: ElementType[] = ["screen", "uicomponent", "statestore", "module", "adapter", "file"];
const DATA_INSIDE: ElementType[] = ["entity"];
const INFRA_INSIDE: ElementType[] = ["container", "vm", "loadbalancer", "service", "database"];
const CODE_INSIDE: ElementType[] = ["class", "interface", "module"];
const PROCESS_INSIDE: ElementType[] = [...FLOWCHART_CONTENTS, "actor"];
/** Steps a machine runs one after another: a workflow engine's or an integration platform's. */
const FLOW_INSIDE: ElementType[] = [...FLOWCHART_STEPS, "adapter"];
const DEVICE_INSIDE: ElementType[] = ["module", "adapter", "file"];

export const TYPES: Record<ElementType, TypeInfo> = {
  // People
  actor: T("Actor", "A person or role that uses the system", "actors", "actor", "ACT", ["role", "enters via", "auth", "can"], "## Goals\n- \n" + rules, { keywords: "user role persona customer admin" }),
  team: T("Team", "A team or department that owns or runs something", "actors", "actor", "TEAM", ["owns", "members", "contact", "on call"], "## Responsibilities\n- ", { keywords: "department squad owner" }),
  organization: T("Organization", "A company or outside party the system deals with", "actors", "actor", "ORG", ["type", "relationship", "contract", "contact"], "## Notes\n- ", { keywords: "company partner vendor client tenant" }),

  // Apps and clients
  frontend: T("Web app", "A website or single-page app in the browser", "apps", "front", "FE", ["platform", "framework", "auth", "served from"], "## Screens\n- \n" + rules, { keywords: "frontend spa react angular vue svelte next nuxt astro remix portal site pwa", inner: APP_INSIDE }),
  mobile: T("Mobile app", "An iOS or Android app", "apps", "front", "MOB", ["platforms", "framework", "auth", "offline"], "## Screens\n- \n" + rules, { keywords: "ios android flutter react native expo swiftui kotlin compose maui phone tablet", inner: APP_INSIDE }),
  desktop: T("Desktop app", "Installed software for Windows, macOS or Linux", "apps", "front", "DSK", ["platforms", "framework", "auth", "install", "auto update"], "## Windows\n- \n" + rules, { keywords: "windows mac linux electron tauri wpf winui avalonia maui qt installed software", inner: APP_INSIDE }),
  cli: T("Command-line tool", "A program people run in a terminal", "apps", "front", "CLI", ["language", "commands", "auth", "config", "output"], "## Commands\n- \n" + rules, { keywords: "terminal console shell script tool", inner: ["module", "usecase", "adapter", "file"] }),
  kiosk: T("Kiosk / POS", "A shared touch screen or till in a shop, lobby or office", "apps", "front", "KSK", ["hardware", "framework", "auth", "offline", "peripherals"], "## Screens\n- \n" + rules, { keywords: "point of sale pos till self-service check-in touch screen totem", inner: APP_INSIDE }),
  extension: T("Browser extension", "An add-on for Chrome, Edge, Firefox or Safari", "apps", "front", "BEX", ["browsers", "permissions", "runs on", "auth"], "## Screens\n- \n" + rules, { keywords: "chrome extension add-on addon edge firefox safari manifest content script", inner: APP_INSIDE }),
  screen: T("Screen", "One page, window or view in an app", "screens", "front", "SCR", ["route", "shows", "actions", "states"], "## Layout\n- \n" + rules, { keywords: "page view window dialog form" }),
  uicomponent: T("UI component", "A reusable piece of an interface", "components", "front", "UIC", ["props", "events"], "## States\n- ", { keywords: "widget button table modal" }),
  statestore: T("State store", "Data an app keeps in memory and shares between its screens, such as Redux or Zustand", "state", "front", "STATE", ["tool", "holds", "saved to", "changed by"], rules, { keywords: "state management redux zustand pinia mobx ngrx vuex signals context store" }),

  // Backend and APIs
  gateway: T("API gateway", "Single entry point that routes and checks requests", "services", "gate", "GW", ["tech", "auth check", "rate limit", "routes"], rules, { keywords: "bff proxy ingress kong nginx envoy traefik apigee apim", inner: ["endpoint", "middleware", "adapter", "policy"] }),
  service: T("Service", "A backend service or microservice", "services", "svc", "SVC", ["language", "framework", "owns data", "publishes", "scaling"], "## API\n- \n" + rules, { keywords: "microservice backend api server grpc", inner: SERVICE_INSIDE }),
  server: T("App server", "A monolith or application server", "services", "svc", "SRV", ["language", "framework", "modules", "scaling"], "## Modules\n- \n" + rules, { keywords: "monolith backend django rails spring laravel dotnet", inner: ["module", ...SERVICE_INSIDE] }),
  function: T("Serverless function", "Code that runs on demand, such as AWS Lambda", "services", "svc", "FN", ["runtime", "trigger", "timeout", "memory"], "## Steps\n- \n" + rules, { keywords: "lambda azure function cloud function faas cloudflare workers edge function", inner: ["usecase", "adapter", "event"] }),
  worker: T("Background worker", "Processes jobs or messages in the background", "services", "svc", "WRK", ["language", "consumes", "concurrency", "retries"], "## Jobs\n- \n" + rules, { keywords: "consumer daemon job processor sidekiq celery bullmq hangfire", inner: ["usecase", "adapter", "event"] }),
  job: T("Scheduled job", "Runs on a schedule, such as a nightly cron", "services", "svc", "JOB", ["schedule", "runs", "timeout", "on failure"], "## Steps\n- \n" + rules, { keywords: "cron batch nightly timer", inner: ["task", "adapter"] }),
  workflow: T("Workflow / saga", "Long-running steps that wait, retry and undo, such as Temporal or Step Functions", "services", "svc", "WF", ["engine", "started by", "steps", "on failure", "runs for"], "## Steps\n- \n## If a step fails\n- \n" + rules, { keywords: "orchestration orchestrator saga temporal step functions durable functions camunda zeebe conductor inngest long-running", inner: FLOW_INSIDE }),
  api: T("API", "A REST, GraphQL or gRPC contract that others call", "apis", "gate", "API", ["style", "base path", "auth", "versioning"], "## Operations\n- \n" + rules, { keywords: "rest graphql grpc openapi soap contract", inner: ["endpoint", "entity"] }),
  endpoint: T("Endpoint", "One API operation, such as POST /tickets", "api", "gate", "EP", ["method", "path", "auth", "request", "response"], "## Errors\n- \n" + rules, { keywords: "route operation http" }),
  usecase: T("Use case", "One piece of business logic a service performs", "use-cases", "svc", "UC", ["input", "checks", "writes", "emits"], "## Steps\n- \n" + rules, { keywords: "handler command query interactor logic" }),
  adapter: T("Adapter", "Code that talks to a database, queue or outside system", "adapters", "svc", "AD", ["talks to", "pattern"], rules, { keywords: "repository client connector driver gateway" }),
  middleware: T("Middleware", "Code every request passes through, such as a sign-in check or logging", "middleware", "svc", "MW", ["runs on", "order", "does", "on fail"], rules, { keywords: "filter interceptor guard pipe request pipeline cors auth check logging" }),

  // Data and storage
  database: T("Database", "A relational database such as PostgreSQL or SQL Server", "data", "data", "DB", ["engine", "owner", "backups", "migrations"], "## Backups and retention\n- \n" + rules, { keywords: "sql postgres mysql mariadb sql server oracle rdbms aurora supabase neon cockroachdb", inner: DATA_INSIDE }),
  nosql: T("NoSQL database", "A document, key-value or wide-column store", "data", "data", "NDB", ["engine", "collections", "owner", "consistency", "backups"], "## Collections\n- `name`: fields\n" + rules, { keywords: "mongodb dynamodb cosmos cassandra scylla couchbase firestore document key-value", inner: DATA_INSIDE }),
  cache: T("Cache", "Fast temporary storage such as Redis", "data", "data", "CA", ["engine", "keys", "TTL", "cleared when"], rules, { keywords: "redis valkey memcached dragonfly in-memory" }),
  searchindex: T("Search index", "Full-text search such as Elasticsearch", "data", "data", "IDX", ["engine", "indexes", "source", "refresh"], "## Indexes\n- \n" + rules, { keywords: "elasticsearch opensearch solr algolia meilisearch" }),
  storage: T("File storage", "Object or file storage such as S3 or a network share", "data", "data", "STO", ["provider", "buckets", "access", "retention"], rules, { keywords: "s3 blob bucket object storage r2 minio nas share uploads" }),
  warehouse: T("Data warehouse", "A warehouse or data lake for reporting", "data", "data", "DWH", ["engine", "sources", "refresh", "consumers"], "## Tables\n- \n" + rules, { keywords: "snowflake bigquery redshift lake lakehouse olap", inner: DATA_INSIDE }),
  timeseries: T("Time-series database", "Stores measurements over time", "data", "data", "TSDB", ["engine", "metrics", "retention", "resolution"], rules, { keywords: "influxdb timescale prometheus metrics sensor data" }),
  vector: T("Vector database", "Stores embeddings for AI search", "data", "data", "VDB", ["engine", "embeddings", "dimensions", "source"], "## Collections\n- \n" + rules, { keywords: "pinecone qdrant weaviate milvus chroma pgvector embeddings rag" }),
  graphdb: T("Graph database", "Stores things and the links between them, such as Neo4j", "data", "data", "GDB", ["engine", "nodes", "relationships", "owner", "backups"], "## Nodes and relationships\n- \n" + rules, { keywords: "neo4j neptune arangodb memgraph tigergraph knowledge graph cypher gremlin" }),
  spreadsheet: T("Spreadsheet", "A shared sheet used as data, such as Excel or Google Sheets", "data", "data", "SHEET", ["tool", "sheets", "edited by", "read by"], "## Sheets\n- \n" + rules, { keywords: "excel google sheets airtable smartsheet workbook" }),
  file: T("Local file", "A file the software reads or writes, such as a config or export", "files", "data", "FILE", ["format", "location", "written by", "read by"], "## Structure\n- ", { keywords: "config json csv xml settings export import" }),
  entity: T("Table / entity", "One table, collection or data type and its fields", "entities", "data", "ENT", ["stored in", "key", "fields", "relations"], "## Fields\n| field | type | rules |\n|---|---|---|\n| id | uuid | primary key |\n" + rules, { keywords: "table model schema record er" }),
  enum: T("Value list", "A fixed list of values, such as order statuses or countries", "values", "data", "ENUM", ["values", "default", "used by"], "## Values\n| value | means |\n|---|---|\n", { keywords: "enum enumeration lookup list options choices status codes picklist reference data" }),

  // Messaging and events
  queue: T("Message queue", "Holds messages until a consumer takes them", "messaging", "queue", "MQ", ["engine", "topics", "delivery", "dead letters"], rules, { keywords: "rabbitmq sqs service bus event bus amqp nats activemq" }),
  topic: T("Event stream", "A topic many consumers can read, such as Kafka", "messaging", "queue", "TOP", ["engine", "partitions", "retention", "schema"], "## Events\n- \n" + rules, { keywords: "kafka kinesis event hub event grid eventbridge pubsub pub/sub redpanda pulsar" }),
  event: T("Event", "One message or event type and its payload", "events", "queue", "EVT", ["published by", "consumed by", "schema", "ordering"], "## Payload\n- \n" + rules, { keywords: "message domain event notification payload" }),
  webhook: T("Webhook", "An HTTP callback to or from another system", "messaging", "queue", "WH", ["direction", "url", "auth", "retries"], "## Payload\n- \n" + rules, { keywords: "callback http notification" }),
  notification: T("Notification", "An email, text message or push message the system sends", "messaging", "queue", "NTF", ["channel", "sent when", "to", "provider", "template"], "## Message\n- Subject: \n- Text: \n" + rules, { keywords: "email sms text message push notification alert reminder newsletter in-app" }),
  realtime: T("Realtime channel", "Live updates pushed to apps over WebSocket, SignalR or server-sent events", "messaging", "queue", "RT", ["tech", "channels", "auth", "if cut off"], rules, { keywords: "websocket socket.io signalr sse server-sent events pusher ably live updates chat presence" }),

  // Infrastructure and cloud
  cdn: T("CDN", "Serves static files close to users", "infra", "infra", "CDN", ["provider", "serves", "cache"], rules, { keywords: "cloudflare cloudfront akamai fastly front door edge static assets" }),
  loadbalancer: T("Load balancer", "Spreads traffic across servers", "infra", "infra", "LB", ["product", "type", "routes to", "health check", "TLS"], rules, { keywords: "alb elb nginx haproxy traffic manager" }),
  dns: T("DNS", "Domain names and records", "infra", "infra", "DNS", ["domains", "provider", "records"], "## Records\n- ", { keywords: "domain route53 records" }),
  vm: T("Server / VM", "A physical server or virtual machine", "infra", "infra", "VM", ["size", "os", "region", "runs"], rules, { keywords: "virtual machine ec2 host on-premises bare metal" }),
  container: T("Container", "A container image and how it runs", "infra", "infra", "CTR", ["image", "runs", "replicas", "resources"], rules, { keywords: "docker pod image" }),
  cluster: T("Cluster", "A Kubernetes or other compute cluster", "infra", "infra", "K8S", ["platform", "nodes", "namespaces", "region"], rules, { keywords: "kubernetes k8s aks eks gke openshift k3s nomad swarm", inner: INFRA_INSIDE }),
  hosting: T("App hosting", "A platform that runs your app for you, such as Vercel, Azure App Service or Heroku", "infra", "infra", "HOST", ["provider", "plan", "runs", "region", "scaling"], rules, { keywords: "paas platform vercel netlify heroku render fly.io railway app service app engine cloud run elastic beanstalk firebase", inner: ["service", "server", "function", "worker", "frontend", "database", "cache"] }),
  mesh: T("Service mesh", "Handles traffic, mTLS and retries between services, such as Istio or Linkerd", "infra", "infra", "MESH", ["product", "mTLS", "retries", "covers"], rules, { keywords: "istio linkerd consul connect envoy sidecar cilium dapr" }),
  network: T("Network", "A VPC, subnet or on-premises network", "infra", "infra", "NET", ["cidr", "subnets", "ingress", "egress"], rules, { keywords: "vpc vnet subnet lan vpn", inner: INFRA_INSIDE }),
  region: T("Region / data center", "Where things run: a cloud region or data center", "infra", "infra", "REG", ["provider", "location", "failover"], rules, { keywords: "cloud aws azure gcp datacenter site zone", inner: INFRA_INSIDE }),

  // Security and identity
  identity: T("Identity provider", "Sign-in, users and tokens, such as Entra ID or Keycloak", "security", "sec", "IDP", ["product", "protocol", "users", "MFA", "tokens"], rules, { keywords: "auth sso oauth oidc saml login keycloak auth0 okta entra cognito clerk firebase auth supabase auth passkeys" }),
  waf: T("Firewall / WAF", "Blocks unwanted traffic", "security", "sec", "WAF", ["product", "protects", "rules", "rate limit"], rules, { keywords: "firewall ddos protection bot" }),
  secrets: T("Secrets vault", "Stores keys, passwords and certificates", "security", "sec", "VLT", ["product", "stores", "rotation", "access"], rules, { keywords: "vault kms key vault passwords 1password doppler infisical" }),
  policy: T("Access policy", "A role or permission rule", "security", "sec", "POL", ["applies to", "allows", "denies", "reviewed"], rules, { keywords: "role permission rbac acl gdpr compliance" }),
  certificate: T("Certificate", "A TLS or signing certificate: what it covers, who issues it and when it runs out", "security", "sec", "CERT", ["covers", "issuer", "valid for", "renewal", "kept in"], rules, { keywords: "tls ssl https x509 lets encrypt pki code signing domain" }),
  audit: T("Audit trail", "A record of who did what and when, that no one can change", "security", "sec", "AUD", ["records", "stored in", "kept for", "read by"], rules, { keywords: "audit log history compliance who did what activity log tamper-proof" }),

  // Integration
  external: T("External system", "A third-party service or API you depend on", "external", "ext", "EXT", ["type", "contract", "limits", "if down"], rules, { keywords: "third party saas api provider payment email sms stripe twilio openai google maps" }),
  enterprise: T("Enterprise system", "An ERP, CRM or legacy system inside the company", "external", "ext", "ERP", ["product", "owner", "interface", "sync"], "## Data exchanged\n- \n" + rules, { keywords: "erp crm sap salesforce dynamics servicenow netsuite hubspot odoo legacy mainframe hr" }),
  integration: T("Integration platform", "Connects systems with flows, such as Zapier, Power Automate or MuleSoft", "external", "ext", "INT", ["product", "connects", "flows", "runs"], "## Flows\n- \n" + rules, { keywords: "ipaas esb zapier make n8n power automate logic apps mulesoft boomi workato connector", inner: FLOW_INSIDE }),

  // AI and analytics
  mlmodel: T("AI / ML model", "A language model or trained model the system calls", "ai", "ai", "AI", ["model", "task", "inputs", "outputs"], "## Prompts or features\n- \n" + rules, { keywords: "llm gpt claude gemini llama mistral machine learning prediction classifier" }),
  agent: T("AI agent", "An AI that plans and uses tools to reach a goal", "ai", "ai", "AGT", ["model", "goal", "tools", "guardrails"], "## Steps\n- \n" + rules, { keywords: "assistant copilot bot llm chatbot agentic", inner: ["prompt", "aitool", "knowledge", "mlmodel", "adapter", "task"] }),
  prompt: T("Prompt", "Instructions and examples given to an AI model for one task", "prompts", "ai", "PRM", ["model", "inputs", "output", "version"], "## Instructions\n- \n## Examples\n- \n" + rules, { keywords: "prompt template system prompt instructions few-shot llm" }),
  aitool: T("Agent tool", "One action an AI agent may take, such as looking up an order or sending an email", "tools", "ai", "TOOL", ["does", "calls", "input", "output", "needs approval"], rules, { keywords: "tool function calling action mcp tool" }),
  mcp: T("MCP server", "Gives AI apps tools and data through the Model Context Protocol", "ai", "ai", "MCP", ["transport", "tools", "resources", "auth"], "## Tools\n- \n" + rules, { keywords: "model context protocol connector claude ai tools server", inner: ["aitool", "adapter"] }),
  knowledge: T("Knowledge base", "Documents an AI searches to answer from (RAG)", "ai", "ai", "KB", ["sources", "split into", "embedded with", "stored in", "refresh"], "## Sources\n- \n" + rules, { keywords: "rag retrieval augmented generation documents corpus chunks embeddings grounding" }),
  evaluation: T("AI evaluation", "Tests that score an AI's answers before and after a change", "ai", "ai", "EVAL", ["checks", "test set", "measures", "pass mark", "runs"], rules, { keywords: "evals evaluation llm testing benchmark golden set grader judge regression" }),
  pipeline: T("Data pipeline", "Moves and transforms data (ETL)", "ai", "ai", "ETL", ["tool", "source", "target", "schedule"], "## Steps\n- \n" + rules, { keywords: "etl elt airflow dbt data factory dagster fivetran airbyte batch", inner: ["task", "storage", "stream"] }),
  stream: T("Stream processor", "Processes events as they arrive", "ai", "ai", "STR", ["engine", "input", "output", "window"], rules, { keywords: "flink spark streaming realtime" }),
  report: T("Report / dashboard", "Charts and numbers people look at", "ai", "ai", "RPT", ["tool", "audience", "metrics", "refresh"], "## Charts\n- ", { keywords: "bi power bi tableau looker metabase superset kpi" }),
  analytics: T("Product analytics", "Tracks what people do in the app, such as Google Analytics or PostHog", "ai", "ai", "ANL", ["tool", "tracks", "consent", "used by"], "## Events tracked\n- \n" + rules, { keywords: "analytics tracking events google analytics ga4 posthog mixpanel amplitude segment matomo plausible funnel heatmap" }),

  // Devices and IoT
  device: T("Device / sensor", "Hardware the software talks to", "devices", "dev", "DEV", ["hardware", "connects via", "power", "sends"], rules, { keywords: "iot sensor printer scanner pos terminal machine plc", inner: DEVICE_INSIDE }),
  edge: T("Edge gateway", "Collects device data and forwards it", "devices", "dev", "EDG", ["hardware", "protocols", "buffering", "connects to"], rules, { keywords: "iot gateway mqtt modbus opc", inner: DEVICE_INSIDE }),
  firmware: T("Firmware", "Embedded software running on a chip", "devices", "dev", "FW", ["language", "target chip", "update", "memory"], "## Modules\n- \n" + rules, { keywords: "embedded microcontroller arduino esp32 rtos c", inner: DEVICE_INSIDE }),

  // DevOps and operations
  repo: T("Code repository", "Where the code lives", "ops", "infra", "REPO", ["host", "branches", "owners", "contains"], rules, { keywords: "git github gitlab azure devops bitbucket gitea monorepo" }),
  cicd: T("CI/CD pipeline", "Builds, tests and deploys the code", "ops", "infra", "CI", ["tool", "triggers", "stages", "deploys to"], "## Stages\n- \n" + rules, { keywords: "github actions gitlab ci jenkins azure pipelines circleci argo cd build deploy release" }),
  registry: T("Artifact registry", "Stores built images and packages, such as Docker Hub or GitHub Packages", "ops", "infra", "ART", ["product", "stores", "access", "retention"], rules, { keywords: "container registry docker hub acr ecr gcr ghcr artifactory nexus npm nuget package feed images" }),
  iac: T("Infrastructure as code", "Files that set up the cloud, such as Terraform or Bicep", "ops", "infra", "IAC", ["tool", "creates", "state", "applied by"], rules, { keywords: "terraform opentofu pulumi bicep arm cloudformation cdk ansible helm" }),
  test: T("Test suite", "Automated tests and what they check", "tests", "infra", "TEST", ["kind", "tool", "checks", "runs"], rules, { keywords: "tests unit integration end-to-end e2e playwright cypress jest vitest pytest junit xunit load test qa" }),
  environment: T("Environment", "Dev, test, staging or production", "ops", "infra", "ENV", ["name", "url", "data", "access"], rules, { keywords: "dev test staging production prod uat", inner: INFRA_INSIDE }),
  config: T("Config / feature flags", "Settings that change behavior without a deploy", "ops", "infra", "CFG", ["tool", "flags", "per environment", "owner"], "## Flags\n- \n" + rules, { keywords: "settings feature flag launchdarkly unleash flagsmith growthbook app config" }),
  monitoring: T("Monitoring", "Metrics, health checks and alerts", "ops", "infra", "MON", ["tool", "metrics", "alerts", "on call"], "## Alerts\n- \n" + rules, { keywords: "prometheus grafana datadog app insights sentry new relic alerting uptime" }),
  logging: T("Logs and tracing", "Where logs and traces go", "ops", "infra", "LOG", ["tool", "sources", "retention", "search"], rules, { keywords: "logging tracing opentelemetry elk loki seq splunk" }),
  runbook: T("Runbook", "Steps to follow when something goes wrong, or must be done by hand", "ops", "infra", "RUN", ["when", "owner", "last tried"], "## Steps\n1. \n## Check it worked\n- ", { keywords: "playbook incident response procedure on-call disaster recovery sop" }),

  // Business and process
  flowchart: T("Flowchart", "A diagram of steps, decisions and branches; open it to draw the flow", "flowcharts", "biz", "FLOW", ["purpose", "starts when", "outcome", "owner"], "## Description\n- \n" + rules, { keywords: "flow chart flowchart diagram algorithm process shapes", inner: FLOWCHART_CONTENTS }),
  inputoutput: T("Input / output", "Information entering or leaving a process", "steps", "biz", "IO", ["direction", "data", "source", "destination"], rules, { keywords: "flowchart flow chart data input output io parallelogram" }),
  subprocess: T("Subprocess", "A named set of steps; open it to draw its detail", "steps", "biz", "SUB", ["input", "output", "performed by"], "## Steps\n- \n" + rules, { keywords: "flowchart predefined process subroutine double rectangle", inner: FLOWCHART_CONTENTS }),
  multidocument: T("Multiple documents", "Several documents produced or used in a flow", "steps", "biz", "DOCS", ["documents", "format", "owner"], rules, { keywords: "flowchart multi document paperwork forms files" }),
  preparation: T("Preparation", "Set up values or conditions before the next step", "steps", "biz", "PREP", ["sets up", "initial values", "ready when"], rules, { keywords: "flowchart initialize initialise initialization setup hexagon" }),
  manualinput: T("Manual input", "Information a person enters, such as a form or keyboard input", "steps", "biz", "MIN", ["entered by", "fields", "validation"], rules, { keywords: "flowchart keyboard form typing sloped top" }),
  manualoperation: T("Manual operation", "A step a person performs without automatic processing", "steps", "biz", "MAN", ["done by", "input", "output"], rules, { keywords: "flowchart manual human operation trapezoid" }),
  connector: T("On-page connector", "A matching label that continues the flow elsewhere on this diagram", "steps", "biz", "CON", ["reference", "continues at"], "", { keywords: "flowchart on page connector circle junction continuation" }),
  offpage: T("Off-page connector", "A reference describing where the flow continues on another diagram", "steps", "biz", "OFF", ["reference", "continues in"], "", { keywords: "flowchart off page connector pentagon continuation reference" }),
  display: T("Display / output", "Information shown to a person on a screen", "steps", "biz", "DISP", ["shows", "shown to", "format"], rules, { keywords: "flowchart display screen visual output result" }),
  process: T("Business process", "A workflow people and systems follow", "business", "biz", "PRC", ["owner", "trigger", "outcome", "SLA"], "## Steps\n- \n" + rules, { keywords: "workflow bpmn procedure flow approval", inner: PROCESS_INSIDE }),
  startend: T("Start / end", "Where a process starts or ends", "steps", "biz", "SE", ["kind", "when"], "", { keywords: "start end begin finish terminator trigger outcome flowchart" }),
  task: T("Task / step", "One processing step in a flow, process or job", "steps", "biz", "TSK", ["done by", "input", "output", "time"], rules, { keywords: "flowchart flow chart process rectangle activity step action" }),
  decision: T("Decision point", "A question that sends the flow one way or another", "steps", "biz", "DEC", ["question", "options", "decided by"], rules, { keywords: "flowchart diamond gateway branch if condition approval yes no" }),
  timer: T("Wait / timer", "A wait in a process: a delay, a deadline or a reminder", "steps", "biz", "TMR", ["waits for", "how long", "then"], "", { keywords: "wait delay timer deadline timeout reminder escalation clock" }),
  statemachine: T("State machine", "The statuses a record moves through, and what moves it on", "states", "biz", "SM", ["applies to", "states", "starts in", "ends in"], "## Changes\n| from | to | when | who |\n|---|---|---|---|\n", { keywords: "status lifecycle states transitions order status flow" }),
  document: T("Document / form", "A form, file or record people fill in or read", "business", "biz", "DOC", ["format", "fields", "owner", "retention"], "## Fields\n- ", { keywords: "form invoice contract pdf record" }),
  rule: T("Business rule", "A rule the system must follow", "business", "biz", "RULE", ["applies to", "condition", "result", "source"], "## Examples\n- ", { keywords: "policy validation calculation regulation" }),
  capability: T("Business capability", "Something the business must be able to do", "business", "biz", "CAP", ["owner", "maturity", "supported by"], rules, { keywords: "enterprise architecture domain function", inner: PROCESS_INSIDE }),
  goal: T("Goal / KPI", "Something the business wants to reach, and how it is measured", "business", "biz", "GOAL", ["measure", "target", "by when", "owner"], "## Why it matters\n- ", { keywords: "objective kpi okr key result metric target outcome success" }),
  pricing: T("Price plan", "What customers pay and what they get, such as Free, Pro and Business", "business", "biz", "PRICE", ["price", "billed", "limits", "includes"], "## Includes\n- \n" + rules, { keywords: "pricing tier subscription billing free trial freemium package license seat" }),

  // Code structure
  module: T("Module / package", "A folder, package or namespace of code", "code", "svc", "MOD", ["language", "exports", "depends on"], "## Responsibilities\n- \n" + rules, { keywords: "package namespace folder project assembly crate", inner: CODE_INSIDE }),
  component: T("Component", "A part of the software with a clear job", "code", "svc", "CMP", ["responsibility", "interfaces", "technology"], rules, { keywords: "c4 component subsystem layer", inner: CODE_INSIDE }),
  library: T("Library / SDK", "Third-party or shared code you depend on", "code", "svc", "LIB", ["language", "version", "license", "used by"], rules, { keywords: "sdk dependency nuget npm package framework", inner: CODE_INSIDE }),
  class: T("Class / type", "A class, struct or record", "classes", "svc", "CLS", ["kind", "fields", "methods"], rules, { keywords: "struct record object model dto" }),
  interface: T("Interface", "A contract that classes implement", "interfaces", "svc", "IFC", ["methods", "implemented by"], rules, { keywords: "trait protocol abstract contract" }),
  plugin: T("Plugin / extension", "Adds features to a host application", "code", "svc", "PLG", ["host", "hooks", "permissions"], rules, { keywords: "extension add-in addon module", inner: CODE_INSIDE }),
  script: T("Script", "A small program run by hand or by a pipeline, such as a data import or a seed", "scripts", "svc", "SCPT", ["language", "does", "run by", "when"], "## Steps\n- \n" + rules, { keywords: "seed migration import export one-off bash powershell python makefile" }),

  // Notes
  note: T("Note", "Free text on the canvas", "notes", "ext", "NOTE", [], "", { keywords: "comment text annotation" }),
  adr: T("Decision record", "Why the team chose one option over another", "decisions", "ext", "ADR", ["status", "date", "deciders"], "## Context\n- \n## Decision\n- \n## Consequences\n- ", { keywords: "adr architecture decision" }),
  question: T("Open question", "Something still to decide or find out", "questions", "ext", "Q", ["asked by", "answer by", "answer"], "## Options\n- ", { keywords: "open issue unknown todo tbd to decide clarify" }),
  risk: T("Risk", "Something that could go wrong, and what to do about it", "risks", "ext", "RISK", ["likelihood", "impact", "plan", "owner"], "## If it happens\n- ", { keywords: "threat issue concern mitigation contingency" }),
  quality: T("Quality goal", "How fast, available or secure a part must be, such as 99.9% up", "quality", "ext", "NFR", ["kind", "target", "applies to", "checked by"], rules, { keywords: "non-functional requirement nfr performance availability uptime sla slo latency scalability reliability accessibility" }),
};

const each = (parents: ElementType[], fields: string[]) => Object.fromEntries(parents.map((t) => [t, fields])) as Partial<Record<ElementType, string[]>>;
const PLACES: ElementType[] = ["cluster", "network", "region", "environment", "hosting"];

/**
 * The fields a symbol has inside some symbols, in place of its type's: there, part of what it is comes from where it
 * sits (a table inside a database is stored in it; an endpoint inside a gateway is a route that goes somewhere). By
 * its type, then the type of the symbol it is inside. Anywhere else a symbol has its type's fields.
 */
export const INSIDE_FIELDS: Partial<Record<ElementType, Partial<Record<ElementType, string[]>>>> = {
  endpoint: { gateway: ["method", "path", "auth", "routes to", "rate limit"] },
  usecase: { cli: ["command", "input", "output", "writes"] },
  entity: {
    database: ["key", "fields", "relations", "indexes"],
    nosql: ["key", "fields", "indexes", "TTL"],
    warehouse: ["source", "fields", "refresh", "partitioned by"],
    api: ["fields", "required", "used by"],
  },
  event: {
    ...each(["service", "server"], ["consumed by", "through", "schema", "ordering"]),
    ...each(["worker", "function"], ["published by", "through", "schema", "on failure"]),
  },
  module: {
    server: ["responsibility", "owns data", "exposes", "depends on"],
    ...each(["frontend", "mobile", "desktop"], ["responsibility", "screens", "state", "depends on"]),
    cli: ["responsibility", "commands", "depends on"],
    ...each(["device", "edge", "firmware"], ["responsibility", "hardware", "depends on"]),
    ...each(["module", "component", "library", "plugin"], ["exports", "depends on"]),
  },
  service: each(PLACES, ["image", "replicas", "ports", "resources"]),
  database: each(PLACES, ["engine", "runs as", "size", "backups"]),
  vm: { cluster: ["size", "os", "node pool", "runs"], network: ["size", "os", "ip", "runs"], ...each(["region", "environment"], ["size", "os", "zone", "runs"]) },
  container: { cluster: ["image", "replicas", "resources", "namespace"] },
  task: {
    ...each(["job", "integration"], ["runs", "input", "output", "on failure"]),
    workflow: ["runs", "input", "output", "undo"],
    agent: ["tool", "input", "output", "stops when"],
    pipeline: ["tool", "input", "output", "on failure"],
  },
  actor: each(["process", "capability"], ["role", "does", "needs"]),
  storage: { pipeline: ["provider", "format", "path", "retention"] },
  mlmodel: { agent: ["model", "used for", "inputs", "outputs"] },
  policy: { gateway: ["applies to", "checks", "on fail"] },
};

/** The fields every symbol of a type has where it sits: on a system diagram, or inside a symbol of type `inside`. */
export const fieldsFor = (type: ElementType, inside?: ElementType): string[] => (inside && INSIDE_FIELDS[type]?.[inside]) || TYPES[type].template.props;

/** The type of the symbol a symbol is inside, when it is inside one. */
export const insideType = (p: Pick<Project, "elements">, el: Pick<PlanElement, "parent">): ElementType | undefined =>
  el.parent ? p.elements.find((e) => e.id === el.parent)?.type : undefined;

/**
 * A symbol's fields once it moves where symbols of its type have other fields: the new place's fields first, in
 * their order, with the values it has for them; then the rest with a value, and the ones added by hand. The old
 * place's fields left empty go.
 */
export function fitFields(props: [string, string][], before: string[], after: string[]): [string, string][] {
  const low = (s: string) => s.trim().toLowerCase();
  const was = new Set(before.map(low));
  const used = new Set<number>();
  const out: [string, string][] = after.map((f) => {
    const i = props.findIndex(([k], n) => !used.has(n) && low(k) === low(f));
    if (i < 0) return [f, ""];
    used.add(i);
    return [f, props[i][1]];
  });
  props.forEach(([k, v], i) => {
    if (!used.has(i) && (v.trim() || !was.has(low(k)))) out.push([k, v]);
  });
  return out;
}

export type Category = { id: string; label: string; types: ElementType[] };

/** The symbol library, in the order it is shown. */
export const CATEGORIES: Category[] = [
  { id: "people", label: "People", types: ["actor", "team", "organization"] },
  { id: "apps", label: "Apps and clients", types: ["frontend", "mobile", "desktop", "cli", "kiosk", "extension", "screen", "uicomponent", "statestore"] },
  { id: "backend", label: "Backend and APIs", types: ["service", "server", "gateway", "api", "function", "worker", "job", "workflow", "endpoint", "usecase", "adapter", "middleware"] },
  { id: "data", label: "Data and storage", types: ["database", "nosql", "cache", "searchindex", "storage", "warehouse", "timeseries", "vector", "graphdb", "spreadsheet", "file", "entity", "enum"] },
  { id: "messaging", label: "Messaging and events", types: ["queue", "topic", "event", "webhook", "notification", "realtime"] },
  { id: "infra", label: "Infrastructure and cloud", types: ["cdn", "loadbalancer", "dns", "vm", "container", "cluster", "hosting", "mesh", "network", "region"] },
  { id: "security", label: "Security and identity", types: ["identity", "waf", "secrets", "policy", "certificate", "audit"] },
  { id: "integration", label: "Integration", types: ["external", "enterprise", "integration"] },
  { id: "ai", label: "AI and analytics", types: ["mlmodel", "agent", "prompt", "aitool", "mcp", "knowledge", "evaluation", "pipeline", "stream", "report", "analytics"] },
  { id: "devices", label: "Devices and IoT", types: ["device", "edge", "firmware"] },
  { id: "ops", label: "DevOps and operations", types: ["repo", "cicd", "registry", "iac", "test", "environment", "config", "monitoring", "logging", "runbook"] },
  { id: "flowcharts", label: "Flowcharts", types: ["flowchart", ...FLOWCHART_STEPS] },
  { id: "business", label: "Business and process", types: ["process", "statemachine", "rule", "capability", "goal", "pricing"] },
  { id: "code", label: "Code structure", types: ["module", "component", "library", "class", "interface", "plugin", "script"] },
  { id: "notes", label: "Notes and planning", types: ["note", "adr", "question", "risk", "quality"] },
];

export const SYMBOL_COUNT = CATEGORIES.reduce((n, c) => n + c.types.length, 0);

/** File tree order: people first, then features, then each category's folders. */
export const TOP_FOLDERS = [...new Set(["actors", "apps", "features", ...CATEGORIES.flatMap((c) => c.types.map((t) => TYPES[t].folder))])];

/** Pinned on the toolbar until the user changes them. */
export const DEFAULT_QUICK: ElementType[] = ["actor", "frontend", "service", "database", "queue", "external"];

export const canHaveInner = (type: ElementType) => !!TYPES[type].inner?.length;

/** "entity" becomes "entities", "class" becomes "classes". */
export function plural(label: string, n: number): string {
  const word = label.toLowerCase();
  if (n === 1) return `${n} ${word}`;
  if (/[^aeiou]y$/.test(word)) return `${n} ${word.slice(0, -1)}ies`;
  if (/(s|x|sh|ch)$/.test(word)) return `${n} ${word}es`;
  return `${n} ${word}s`;
}

export const STATUSES: FeatureStatus[] = ["Backlog", "Planned", "In progress", "Done"];
export const PRIORITIES: Priority[] = ["P1", "P2", "P3"];

export const RELATION_KINDS = [
  "uses", "calls", "routes", "verifies", "reads", "writes", "reads/writes", "caches",
  "emits", "publishes", "subscribes", "delivers", "sends", "serves", "federates", "triggers",
  "deploys", "hosts", "provisions", "tests", "reports to", "navigates to", "then", "contains", "implements", "extends", "controls",
  "depends on", "about",
];
export const ASYNC_KINDS = new Set(["publishes", "subscribes", "delivers"]);

/** How each relation kind reads in a sentence in the context export. */
export const KIND_TEXT: Record<string, string> = {
  uses: "uses", calls: "calls", routes: "routes to", verifies: "verifies tokens with",
  reads: "reads", writes: "writes through", "reads/writes": "reads and writes", caches: "caches in",
  emits: "emits through", publishes: "publishes to", subscribes: "subscribes to", delivers: "delivers to",
  sends: "sends through", serves: "serves", federates: "federates with", triggers: "triggers",
  deploys: "deploys to", hosts: "hosts", provisions: "sets up", tests: "tests", "reports to": "reports to", "navigates to": "navigates to", then: "is followed by",
  contains: "contains", implements: "implements", extends: "extends", controls: "controls", "depends on": "depends on", about: "is about",
};

const DATA_STORES = new Set<ElementType>(["database", "nosql", "searchindex", "storage", "warehouse", "timeseries", "vector", "graphdb", "spreadsheet", "file", "entity", "statestore"]);
/** Notes and plans that say something about a part rather than act on it. */
const ABOUT = new Set<ElementType>(["note", "adr", "question", "risk", "quality", "goal", "runbook", "statemachine", "flowchart"]);
/** What runs other parts on it. */
const HOSTS = new Set<ElementType>(["hosting", "vm", "cluster", "container"]);

/** A sensible first guess for a new line; the user can change it in the relation's file. */
export function defaultKind(from: ElementType, to: ElementType): string {
  if (ABOUT.has(from)) return "about";
  if (from === "actor" || from === "team" || from === "organization") return "uses";
  if (from === "gateway" || from === "loadbalancer" || from === "dns") return "routes";
  if (from === "queue" || from === "topic" || from === "realtime") return "delivers";
  if (from === "cicd") return "deploys";
  if (from === "iac") return "provisions";
  if (from === "test" || from === "evaluation") return "tests";
  if (from === "screen" && to === "screen") return "navigates to";
  // A screen, or a component, is built from UI components.
  if ((from === "screen" || from === "uicomponent") && to === "uicomponent") return "uses";
  if ((from === "process" || isFlowStep(from)) && (to === "process" || isFlowStep(to))) return "then";
  if (from === "class" && to === "interface") return "implements";
  if (to === "monitoring" || to === "logging" || to === "analytics") return "reports to";
  if (HOSTS.has(from)) return "hosts";
  if (to === "knowledge") return "reads";
  if (to === "audit") return "writes";
  if (DATA_STORES.has(to)) return "reads/writes";
  if (to === "cache") return "caches";
  if (to === "queue" || to === "topic" || to === "event" || to === "realtime") return "publishes";
  if (to === "notification" || from === "notification") return "sends";
  if (to === "identity") return "verifies";
  if (to === "device") return "controls";
  if (from === "device" || from === "edge") return "sends";
  if (from === "usecase" && to === "adapter") return "writes";
  if (to === "job" || to === "function" || to === "worker" || to === "workflow") return "triggers";
  if (["aitool", "mcp", "prompt", "enum", "statemachine", "certificate", "middleware"].includes(to)) return "uses";
  return "calls";
}
