// 16×16 line icons. Every symbol type in model/catalog.ts has one under the same name.

const FILE = '<path d="M4 1.8h5.5L12.5 5v9.2H4z"/><path d="M9.5 1.8V5h3M6.3 9.5h4M6.3 12h2.6"/>';
const DB = '<ellipse cx="8" cy="3.8" rx="5" ry="1.9"/><path d="M3 3.8v8.4c0 1 2.2 1.9 5 1.9s5-.9 5-1.9V3.8"/>';

const PATHS = {
  // People
  actor: '<circle cx="8" cy="5.2" r="2.6"/><path d="M3 14c.6-2.8 2.6-4.4 5-4.4s4.4 1.6 5 4.4"/>',
  team: '<circle cx="5.5" cy="5.5" r="2"/><circle cx="11" cy="6" r="1.7"/><path d="M1.8 13c.4-2.2 1.8-3.4 3.7-3.4s3.3 1.2 3.7 3.4M9.6 9.6c.4-.2.9-.3 1.4-.3 1.6 0 2.8 1 3.2 2.9"/>',
  organization: '<rect x="3" y="2" width="7" height="12" rx="1"/><path d="M10 6h3v8h-3M5.2 4.8h2.6M5.2 7.4h2.6M5.2 10h2.6M6.5 14v-2"/>',
  // Apps and clients
  frontend: '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.6"/><path d="M1.8 6h12.4"/>',
  mobile: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.6"/><path d="M7 12.2h2"/>',
  desktop: '<rect x="1.8" y="2.5" width="12.4" height="8.4" rx="1.2"/><path d="M6 14h4M8 10.9V14"/>',
  cli: '<rect x="1.8" y="2.5" width="12.4" height="11" rx="1.4"/><path d="M4.5 6.5l2 1.8-2 1.8M8.5 10.5h3"/>',
  kiosk: '<rect x="3" y="1.8" width="10" height="7.8" rx="1.2"/><path d="M6.5 4.6h3M8 9.6v3.6M4.8 14.2h6.4"/>',
  extension: '<path d="M14.2 7.4V3.9c0-.8-.6-1.4-1.4-1.4H3.2c-.8 0-1.4.6-1.4 1.4v8.2c0 .8.6 1.4 1.4 1.4H7M1.8 5.5h12.4"/><path d="M9.2 9.2h1.5a1.1 1.1 0 112.2 0h1.3v1.5a1.1 1.1 0 110 2.2v1.3H9.2z"/>',
  screen: '<rect x="2.2" y="1.8" width="11.6" height="12.4" rx="1.4"/><path d="M2.2 5h11.6M5 5v9.2"/>',
  uicomponent: '<rect x="1.8" y="4.8" width="12.4" height="6.4" rx="3.2"/><path d="M5.5 8h5"/>',
  statestore: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.8v3.4M8 10.8v3.4M1.8 8h3.4M10.8 8h3.4"/>',
  // Backend and APIs
  gateway: '<rect x="6" y="1.8" width="4" height="12.4" rx="1"/><path d="M1.6 5H6M1.6 11H6M10 8h4.4"/>',
  service: '<path d="M8 1.8l5.4 3.1v6.2L8 14.2l-5.4-3.1V4.9z"/>',
  server: '<rect x="2" y="2" width="12" height="5" rx="1"/><rect x="2" y="9" width="12" height="5" rx="1"/><path d="M4.5 4.5h.1M4.5 11.5h.1M8 4.5h3.5M8 11.5h3.5"/>',
  function: '<path d="M4 2.5h2.2l5.8 11M8.3 7.6L4.2 13.5"/>',
  worker: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6L5 5M11 11l1.4 1.4M3.6 12.4L5 11M11 5l1.4-1.4"/>',
  job: '<circle cx="8" cy="8" r="6.2"/><path d="M8 4.5V8l2.5 1.6"/>',
  workflow: '<rect x="1.8" y="2" width="4.2" height="3.4" rx=".8"/><rect x="10" y="2" width="4.2" height="3.4" rx=".8"/><rect x="10" y="10.6" width="4.2" height="3.4" rx=".8"/><rect x="1.8" y="10.6" width="4.2" height="3.4" rx=".8"/><path d="M6 3.7h4M12.1 5.4v5.2"/><path d="M10 12.3H6M3.9 10.6V5.4" stroke-dasharray="1.3 1.3"/>',
  api: '<path d="M6 2.5c-1.6 0-1.9.8-1.9 2v1.6c0 .9-.5 1.6-1.6 1.9 1.1.3 1.6 1 1.6 1.9v1.6c0 1.2.3 2 1.9 2M10 2.5c1.6 0 1.9.8 1.9 2v1.6c0 .9.5 1.6 1.6 1.9-1.1.3-1.6 1-1.6 1.9v1.6c0 1.2-.3 2-1.9 2"/>',
  endpoint: '<path d="M1.8 8h7.4M6.6 5.2L9.4 8l-2.8 2.8"/><rect x="10.6" y="3" width="3.6" height="10" rx="1"/>',
  usecase: '<rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.4"/><path d="M5.2 6.2h5.6M5.2 9.8h3.6"/>',
  adapter: '<path d="M6 1.8v3M10 1.8v3M4.4 4.8h7.2v2.6a3.6 3.6 0 01-7.2 0zM8 11v3.2"/>',
  middleware: '<path d="M1.8 8h12.4M11.8 5.6L14.2 8l-2.4 2.4"/><path d="M5 2.6v10.8M8.6 2.6v10.8"/>',
  // Data and storage
  database: '<ellipse cx="8" cy="3.8" rx="5" ry="1.9"/><path d="M3 3.8v8.4c0 1 2.2 1.9 5 1.9s5-.9 5-1.9V3.8M3 8c0 1 2.2 1.9 5 1.9s5-.9 5-1.9"/>',
  nosql: DB + '<path d="M7 7.2c-.8 0-.9.4-.9.9v.5c0 .4-.2.6-.6.7.4.1.6.3.6.7v.5c0 .5.1.9.9.9M9 7.2c.8 0 .9.4.9.9v.5c0 .4.2.6.6.7-.4.1-.6.3-.6.7v.5c0 .5-.1.9-.9.9"/>',
  cache: '<path d="M9.2 1.6L3.6 9h4.2l-1 5.4L12.4 7H8.2z"/>',
  searchindex: '<circle cx="7" cy="7" r="4.3"/><path d="M10.2 10.2L14 14M5 6h4M5 8h3"/>',
  storage: '<path d="M2.5 4.2h11l-1.3 9.6c-.1.5-.5.8-1 .8H4.8c-.5 0-.9-.3-1-.8z"/><ellipse cx="8" cy="4.2" rx="5.5" ry="1.6"/>',
  warehouse: '<path d="M2 5.5L8 2.5l6 3v7.5H2z"/><path d="M5 13V9h6v4M5 11h6"/>',
  timeseries: '<path d="M2 13.5h12"/><path d="M2.5 11l3-3.5 2.5 2 3-5 2.5 3"/>',
  vector: '<circle cx="4" cy="11" r="1.3"/><circle cx="8" cy="5" r="1.3"/><circle cx="12" cy="9" r="1.3"/><path d="M4.8 10l2.4-3.9M9.1 5.8l1.9 2.3M5.3 10.7l5.4-1.4"/>',
  graphdb: '<circle cx="3.8" cy="4" r="1.8"/><circle cx="12.2" cy="4.6" r="1.8"/><circle cx="8" cy="12.2" r="1.8"/><path d="M5.6 4.2h4.8M4.7 5.6l2.4 4.9M11.3 6.2l-2.4 4.4"/>',
  spreadsheet: '<rect x="2" y="2" width="12" height="12" rx="1.4"/><path d="M2 5.6h12M2 9.2h12M2 12.6h12M6 2v12M10 5.6V14" stroke-width="1.1"/>',
  file: FILE,
  entity: '<rect x="2" y="2.5" width="12" height="11" rx="1.2"/><path d="M2 6h12M2 9.5h12M6.5 6v7.5"/>',
  enum: '<rect x="2" y="1.8" width="12" height="4.2" rx="1"/><path d="M10 3.4l1.1 1.1 1.1-1.1M2.5 8.8h11M2.5 11.6h8M2.5 14.2h5.5"/>',
  // Messaging and events
  queue: '<rect x="1.6" y="4.4" width="12.8" height="7.2" rx="1.2"/><path d="M5.2 4.4v7.2M8 4.4v7.2M10.8 4.4v7.2"/>',
  topic: '<path d="M2 5h9M2 8h12M2 11h9"/><path d="M9.5 3.2L11.5 5l-2 1.8M9.5 9.2l2 1.8-2 1.8"/>',
  event: '<circle cx="8" cy="8" r="1.8"/><path d="M5 5a4.2 4.2 0 000 6M11 5a4.2 4.2 0 010 6M2.9 2.9a7.2 7.2 0 000 10.2M13.1 2.9a7.2 7.2 0 010 10.2"/>',
  webhook: '<path d="M6 4.8a2.4 2.4 0 114 1.8L7.3 11"/><path d="M4.5 9.2a2.4 2.4 0 103.6 3.1h4.1"/><circle cx="12.6" cy="12.3" r="1.2"/>',
  notification: '<rect x="1.8" y="3.2" width="12.4" height="9.6" rx="1.4"/><path d="M2.2 4l5.8 4.6L13.8 4"/>',
  realtime: '<path d="M2 5.4h10M9.6 3l2.4 2.4-2.4 2.4M14 10.6H4M6.4 8.2L4 10.6 6.4 13"/>',
  // Infrastructure and cloud
  cdn: '<circle cx="8" cy="8" r="6.2"/><ellipse cx="8" cy="8" rx="2.6" ry="6.2"/><path d="M1.8 8h12.4"/>',
  loadbalancer: '<circle cx="3.5" cy="8" r="1.6"/><path d="M5.1 8h2.4M7.5 8l4-4.5M7.5 8h4M7.5 8l4 4.5M11.5 3.5h2.5M11.5 8h2.5M11.5 12.5h2.5"/>',
  dns: '<path d="M8 1.8v12.4M3 3.8h8l2 1.7-2 1.7H3zM13 8.8H5.5l-2 1.7 2 1.7H13z"/>',
  vm: '<rect x="2.5" y="2" width="11" height="12" rx="1.4"/><path d="M5 5h6M5 8h6M5 11h2.5"/>',
  container: '<path d="M8 1.8l5.5 3v6.4L8 14.2l-5.5-3V4.8z"/><path d="M2.5 4.8L8 7.8l5.5-3M8 7.8v6.4"/>',
  cluster: '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="1.8"/><path d="M8 2v4.2M8 9.8V14M2 8h4.2M9.8 8H14"/>',
  hosting: '<rect x="3.6" y="1.8" width="8.8" height="7.4" rx="1"/><path d="M5.8 4.4h4.4M5.8 6.6h2.6M8 9.2v2.6M1.8 11.8h12.4M1.8 14.2h12.4"/>',
  mesh: '<circle cx="3.5" cy="3.5" r="1.5"/><circle cx="12.5" cy="3.5" r="1.5"/><circle cx="3.5" cy="12.5" r="1.5"/><circle cx="12.5" cy="12.5" r="1.5"/><path d="M5 3.5h6M5 12.5h6M3.5 5v6M12.5 5v6M4.6 4.6l6.8 6.8M11.4 4.6l-6.8 6.8"/>',
  network: '<rect x="6" y="1.8" width="4" height="3.4" rx=".6"/><rect x="1.8" y="10.8" width="4" height="3.4" rx=".6"/><rect x="10.2" y="10.8" width="4" height="3.4" rx=".6"/><path d="M8 5.2V8M3.8 10.8V8h8.4v2.8"/>',
  region: '<path d="M8 14.2s-4.6-4.4-4.6-7.9a4.6 4.6 0 019.2 0c0 3.5-4.6 7.9-4.6 7.9z"/><circle cx="8" cy="6.2" r="1.6"/>',
  // Security and identity
  identity: '<circle cx="5" cy="8" r="2.8"/><path d="M7.8 8H14M12 8v2.4M10 8v1.6"/>',
  waf: '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1"/><path d="M1.8 6.3h12.4M1.8 9.7h12.4M6 2.8v3.5M10 6.3v3.4M6 9.7v3.5"/>',
  secrets: '<rect x="3" y="7" width="10" height="7" rx="1.4"/><path d="M5.2 7V5a2.8 2.8 0 015.6 0v2M8 9.8v1.6"/>',
  policy: '<path d="M8 1.8l5 1.9v4c0 3.1-2.1 5.6-5 6.5-2.9-.9-5-3.4-5-6.5v-4z"/><path d="M5.8 8l1.6 1.6 3-3.2"/>',
  certificate: '<rect x="1.8" y="2.2" width="12.4" height="9" rx="1"/><path d="M4.2 5h7.6M4.2 7.4h3.8"/><circle cx="11" cy="10.4" r="1.8"/><path d="M10.1 12l-.6 2.4 1.5-.8 1.5.8-.6-2.4"/>',
  audit: '<path d="M10.5 4.6V1.8h-7v12.4h4.2"/><path d="M5.6 5h3M5.6 7.6h2.2"/><circle cx="11.4" cy="11.2" r="2.9"/><path d="M11.4 9.8v1.5l1 .7"/>',
  // Integration
  external: '<rect x="1.8" y="3.8" width="10.4" height="10.4" rx="1.4" stroke-dasharray="2 1.6"/><path d="M7.5 8.5L14 2M9.8 2H14v4.2"/>',
  enterprise: '<path d="M1.8 5.5L8 2l6.2 3.5M2.5 14h11M3.5 7v5.5M6.5 7v5.5M9.5 7v5.5M12.5 7v5.5"/>',
  integration: '<circle cx="8" cy="8" r="2"/><rect x="1.5" y="1.5" width="3.2" height="3.2" rx=".7"/><rect x="11.3" y="1.5" width="3.2" height="3.2" rx=".7"/><rect x="1.5" y="11.3" width="3.2" height="3.2" rx=".7"/><rect x="11.3" y="11.3" width="3.2" height="3.2" rx=".7"/><path d="M4.7 4.7l1.9 1.9M11.3 4.7L9.4 6.6M4.7 11.3l1.9-1.9M11.3 11.3L9.4 9.4"/>',
  // AI and analytics
  mlmodel: '<path d="M8 1.8l1.4 4.1 4.1 1.4-4.1 1.4L8 12.8l-1.4-4.1-4.1-1.4 4.1-1.4z"/><path d="M12.6 11.2v2.6M11.3 12.5h2.6"/>',
  agent: '<rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 2.6V5M6 8.6h.1M10 8.6h.1M6.4 11h3.2"/><circle cx="8" cy="2.2" r=".6"/>',
  prompt: '<path d="M3.5 1.8h6L12.5 5v9.2h-9z"/><path d="M9.5 1.8V5h3"/><path d="M7.6 7l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6z"/>',
  aitool: '<path d="M10.4 2a3.1 3.1 0 00-3.1 4.1l-5 5a1.4 1.4 0 002 2l5-5A3.1 3.1 0 0013.4 4.6l-1.9 1.9-1.7-.4-.4-1.7z"/>',
  mcp: '<rect x="1.8" y="2.5" width="8.4" height="4.2" rx=".9"/><rect x="1.8" y="9.3" width="8.4" height="4.2" rx=".9"/><path d="M4.2 4.6h.1M4.2 11.4h.1M6.2 4.6h2M6.2 11.4h2"/><path d="M12.8 5.6l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5z"/>',
  knowledge: '<path d="M8 4.2C6.6 3 4.6 2.6 2 2.8v9.6c2.6-.2 4.6.2 6 1.4 1.4-1.2 3.4-1.6 6-1.4V2.8c-2.6-.2-4.6.2-6 1.4zM8 4.2v9.6"/>',
  evaluation: '<path d="M2.4 11.4a5.6 5.6 0 0111.2 0"/><path d="M8 11.4l2.8-3.4M2 14h12M4.3 7.6l.8.6M8 5.8v1M11.7 7.6l-.8.6"/>',
  pipeline: '<path d="M1.8 3h12.4L9.6 8.4v4.8l-3.2 1.6V8.4z"/>',
  stream: '<path d="M1.8 5c1.5-1.4 3-1.4 4.2 0s2.8 1.4 4.2 0 2.8-1.4 4 0M1.8 8.5c1.5-1.4 3-1.4 4.2 0s2.8 1.4 4.2 0 2.8-1.4 4 0M1.8 12c1.5-1.4 3-1.4 4.2 0s2.8 1.4 4.2 0 2.8-1.4 4 0"/>',
  report: '<rect x="1.8" y="1.8" width="12.4" height="12.4" rx="1.4"/><path d="M5 11V8M8 11V5M11 11V9"/>',
  analytics: '<path d="M7 2.4a5.8 5.8 0 106.6 6.6H7z"/><path d="M9.4 1.8a5 5 0 014.8 4.8H9.4z"/>',
  // Devices and IoT
  device: '<rect x="4" y="4" width="8" height="8" rx="1.2"/><path d="M6 1.8V4M10 1.8V4M6 12v2.2M10 12v2.2M1.8 6H4M1.8 10H4M12 6h2.2M12 10h2.2"/>',
  edge: '<rect x="1.8" y="8.5" width="12.4" height="5" rx="1.2"/><path d="M4.5 11h.1M7 11h.1M5 8.5l-1.5-4M11 8.5l1.5-4"/>',
  firmware: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.6"/><path d="M6 6.2L4.5 8 6 9.8M10 6.2L11.5 8 10 9.8M8.8 5.5l-1.6 5"/>',
  // DevOps and operations
  repo: '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="5.5" r="1.5"/><path d="M4.5 5v6M11.5 7c0 2.8-7 1.6-7 4"/>',
  cicd: '<path d="M13 6.5A5.2 5.2 0 003.4 5M3 9.5a5.2 5.2 0 009.6 1.5"/><path d="M3 2.6v2.8h2.8M13 13.4v-2.8h-2.8"/>',
  registry: '<rect x="1.8" y="8.6" width="5.6" height="5.6" rx=".8"/><rect x="8.6" y="8.6" width="5.6" height="5.6" rx=".8"/><rect x="5.2" y="1.8" width="5.6" height="5.6" rx=".8"/><path d="M4.6 8.6v1.6M11.4 8.6v1.6M8 1.8v1.6"/>',
  iac: '<path d="M3.5 1.8h6L12.5 5v9.2h-9z"/><path d="M9.5 1.8V5h3"/><path d="M6.6 8.4L5.2 10l1.4 1.6M9.4 8.4l1.4 1.6-1.4 1.6"/>',
  test: '<path d="M6 1.8h4M6.8 1.8v4.4L2.6 13a1 1 0 00.9 1.4h9a1 1 0 00.9-1.4L9.2 6.2V1.8"/><path d="M4.4 10.2h7.2"/>',
  environment: '<rect x="2" y="9" width="12" height="4.5" rx="1"/><path d="M3.5 9V6.5h9V9M5 6.5V4h6v2.5"/>',
  config: '<path d="M2 5h1.7M7.3 5H14M2 11h6.7M12.3 11H14"/><circle cx="5.5" cy="5" r="1.8"/><circle cx="10.5" cy="11" r="1.8"/>',
  monitoring: '<path d="M1.8 8.5h2.8l1.6-4 3 7.5 1.6-3.5h3.4"/>',
  logging: '<path d="M4.5 3.5h9.5M4.5 8h9.5M4.5 12.5h9.5M2 3.5h.1M2 8h.1M2 12.5h.1"/>',
  runbook: '<path d="M3.5 1.8h8.2c.5 0 .8.3.8.8v11.6H4.6a1.1 1.1 0 01-1.1-1.1z"/><path d="M3.5 13.1c0-.6.5-1.1 1.1-1.1h7.9"/><path d="M6.6 4.6l2.8 1.8-2.8 1.8z"/>',
  // Business and process
  process: '<rect x="1.5" y="5.5" width="4" height="5" rx="1"/><rect x="10.5" y="5.5" width="4" height="5" rx="1"/><path d="M5.5 8h5M8.6 6.4L10.3 8 8.6 9.6"/>',
  startend: '<rect x="1.8" y="4.5" width="12.4" height="7" rx="3.5"/><path d="M6.8 6.6l2.6 1.4-2.6 1.4z"/>',
  task: '<rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2"/><path d="M5 8.2l2 2 4-4.4"/>',
  decision: '<path d="M8 1.8L14.2 8 8 14.2 1.8 8z"/>',
  timer: '<path d="M4 1.8h8M4 14.2h8M5 1.8c0 3.2 3 3.6 3 6.2s-3 3-3 6.2M11 1.8c0 3.2-3 3.6-3 6.2s3 3 3 6.2"/>',
  statemachine: '<circle cx="4" cy="8" r="2.4"/><circle cx="12" cy="8" r="2.4"/><path d="M5.8 6.2c1.4-1.3 3-1.3 4.4 0M10.2 9.8c-1.4 1.3-3 1.3-4.4 0"/><path d="M9.2 4.9l1 1.3-1.5.4M6.8 11.1l-1-1.3 1.5-.4"/>',
  document: '<path d="M3.5 1.8h6L12.5 5v9.2h-9z"/><path d="M9.5 1.8V5h3M5.8 8h4.4M5.8 10.5h4.4M5.8 13h2"/>',
  rule: '<path d="M8 2v12M4.5 14h7M3 4.5h10M3 4.5L1.6 8.5a1.6 1.6 0 002.8 0zM13 4.5l-1.4 4a1.6 1.6 0 002.8 0z"/>',
  capability: '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="3.2"/><circle cx="8" cy="8" r=".8"/>',
  goal: '<circle cx="7" cy="9" r="5.2"/><circle cx="7" cy="9" r="2.2"/><path d="M7 9l6.4-6.4M11 2.6h2.4V5"/>',
  pricing: '<path d="M8.6 1.8h5.6v5.6l-6.8 6.8-5.6-5.6z"/><circle cx="11.2" cy="4.8" r="1"/>',
  // Code structure
  module: '<path d="M1.8 4.5c0-.6.4-1 1-1h3.4l1.4 1.6h5.6c.6 0 1 .4 1 1v6.9c0 .6-.4 1-1 1H2.8c-.6 0-1-.4-1-1z"/>',
  component: '<rect x="4" y="2.5" width="10" height="11" rx="1.2"/><rect x="2" y="5" width="4" height="2" rx=".5"/><rect x="2" y="9" width="4" height="2" rx=".5"/>',
  library: '<path d="M3 2.5v11M6 2.5v11M9.2 3l3.6 10.3M2 13.5h12"/>',
  class: '<rect x="2.5" y="2" width="11" height="12" rx="1"/><path d="M2.5 5.5h11M2.5 9.5h11"/>',
  interface: '<circle cx="11" cy="8" r="3"/><path d="M1.8 8H8"/>',
  plugin: '<path d="M3 5h3a1.6 1.6 0 113.2 0H12v3a1.6 1.6 0 110 3.2V14H3z"/>',
  script: '<path d="M3.5 1.8h6L12.5 5v9.2h-9z"/><path d="M9.5 1.8V5h3"/><path d="M5.6 8.2l1.6 1.4-1.6 1.4M8.4 11h2"/>',
  // Flowcharts
  flowchart: '<rect x="5.5" y="1.5" width="5" height="3" rx="1.5"/><path d="M8 4.5v2M4 8H2.5v4h3M12 8h1.5v4h-3"/><path d="M8 6l3 2-3 2-3-2z"/><rect x="5.5" y="11" width="5" height="3" rx="1.5"/>',
  inputoutput: '<path d="M5 3h9l-3 10H2z"/><path d="M6 6h4M5 10h4"/>',
  subprocess: '<rect x="1.5" y="3" width="13" height="10"/><path d="M4 3v10M12 3v10M6 8h4"/>',
  multidocument: '<path d="M5 2h9v8M3 4h9v8M1.5 6h9v7c-2-2-4 2-9 0z"/>',
  preparation: '<path d="M4 3h8l3 5-3 5H4L1 8z"/><path d="M6 8h4M8 6v4"/>',
  manualinput: '<path d="M2 5l12-3v12H2z"/><path d="M5 8h6M5 11h4"/>',
  manualoperation: '<path d="M1.5 3h13l-3 10h-7z"/><path d="M5 6h6M6 9h4"/>',
  connector: '<circle cx="8" cy="8" r="5.8"/><path d="M5.7 10.7L8 5l2.3 5.7M6.5 9h3"/>',
  offpage: '<path d="M3 2h10v8l-5 4-5-4z"/><path d="M8 4.5v5M6 7.5l2 2 2-2"/>',
  display: '<path d="M4 3h7c4 0 4 10 0 10H4L1 8z"/><path d="M6 6h4M6 9h4"/>',
  // Notes
  note: '<path d="M2.5 2.5h11v7l-4 4h-7z"/><path d="M9.5 13.5v-4h4"/>',
  adr: '<path d="M3.5 1.8h9v12.4h-9z"/><path d="M5.8 5h4.4M5.8 7.5h4.4M5.8 11l1.3 1.2 2.4-2.6"/>',
  question: '<circle cx="8" cy="8" r="6.2"/><path d="M6.1 6.2a1.9 1.9 0 113 1.5c-.8.5-1.1.9-1.1 1.7M8 11.4v.1"/>',
  risk: '<path d="M8 2l6.4 11.4H1.6z"/><path d="M8 6.4v3.2M8 11.4v.1"/>',
  quality: '<path d="M8 1.8l1.8 3.7 4 .6-2.9 2.8.7 4L8 11l-3.6 1.9.7-4L2.2 6.1l4-.6z"/>',

  // Interface icons
  sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M3.5 12.5l1.1-1.1M11.4 4.6l1.1-1.1"/>',
  moon: '<path d="M13.4 9.6A5.6 5.6 0 0 1 6.4 2.6a5.6 5.6 0 1 0 7 7z"/>',
  monitor: '<rect x="1.8" y="2.6" width="12.4" height="8.6" rx="1.3"/><path d="M5.6 14h4.8M8 11.2V14"/>',
  // Building
  hammer: '<path d="M5.4 2.8h5.2l2.9 2.6-1.5 1.5-1.9-1.4H5.4z"/><path d="M8.6 5.5L2.7 11.4a1.4 1.4 0 0 0 2 2l5.9-6"/>',
  code: '<path d="M5.4 4.6L2 8l3.4 3.4M10.6 4.6L14 8l-3.4 3.4M9.1 2.8L6.9 13.2"/>',
  back: '<path d="M13.5 8h-11M6.5 4L2.5 8l4 4"/>',
  forward: '<path d="M2.5 8h11M9.5 4l4 4-4 4"/>',
  lock: '<rect x="3.5" y="7.2" width="9" height="6.8" rx="1.3"/><path d="M5.6 7.2V5.4a2.4 2.4 0 014.8 0v1.8"/>',
  flag: '<path d="M3.6 14.2V2.2M3.6 2.8h8.4l-1.9 3 1.9 3H3.6"/>',
  gear: '<path d="M6.9 1.8h2.2l.4 1.7 1.3.6 1.5-.9 1.5 1.5-.9 1.5.6 1.3 1.7.4v2.2l-1.7.4-.6 1.3.9 1.5-1.5 1.5-1.5-.9-1.3.6-.4 1.7H6.9l-.4-1.7-1.3-.6-1.5.9-1.5-1.5.9-1.5-.6-1.3-1.7-.4V6.9l1.7-.4.6-1.3-.9-1.5 1.5-1.5 1.5.9 1.3-.6z"/><circle cx="8" cy="8" r="2.1"/>',
  shield: '<path d="M8 1.8l5 1.9v4c0 3.1-2.1 5.6-5 6.5-2.9-.9-5-3.4-5-6.5v-4z"/><circle cx="8" cy="7.2" r="1.4"/><path d="M8 8.6v2.2"/>',
  feature: '<path d="M3.5 14.2V2.2M3.5 2.8h8.6l-1.9 2.9 1.9 2.9H3.5"/>',
  // A route from a start to a flag: a business scenario, made of features one after another.
  scenario: '<circle cx="3.2" cy="12.6" r="1.5"/><path d="M4.7 12.6h6a2.3 2.3 0 000-4.6H5.3a2.3 2.3 0 010-4.6h6.2"/><path d="M11.5 1.2v4.4l2.6-2.2z"/>',
  group: '<rect x="1.8" y="2.2" width="12.4" height="11.6" rx="2" stroke-dasharray="2.2 1.7"/><path d="M1.8 5.4h12.4"/>',
  relation: '<path d="M2 12C6 12 6 4 10 4h4"/><path d="M11.5 1.5L14 4l-2.5 2.5"/>',
  grid: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>',
  select: '<path d="M3.5 2.2l8.8 5.1-4 1.1-1.9 3.9z" fill="currentColor"/>',
  hand: '<path d="M5.4 8.6V4.2a1.1 1.1 0 0 1 2.2 0v3.3M7.6 7.2V3.1a1.1 1.1 0 0 1 2.2 0v4.1M9.8 7.4V4.1a1.1 1.1 0 0 1 2.2 0v5.2c0 2.8-1.9 4.9-4.6 4.9-1.9 0-3.1-.9-4-2.4L2.1 9.2a1.1 1.1 0 0 1 1.8-1.3l1.5 2"/>',
  link: '<path d="M6.5 9.5l3-3M7 4.5l1-1a2.8 2.8 0 014 4l-1 1M9 11.5l-1 1a2.8 2.8 0 01-4-4l1-1"/>',
  layers: '<path d="M8 2L14 5.2 8 8.4 2 5.2z"/><path d="M2 8.2l6 3.2 6-3.2M2 11l6 3.2L14 11"/>',
  up: '<path d="M8 13V3.5M4 7.2L8 3.2l4 4"/>',
  down: '<path d="M8 3v9.5M4 8.8l4 4 4-4"/>',
  caret: '<path d="M4.5 6.2L8 9.8l3.5-3.6"/>',
  search: '<circle cx="7" cy="7" r="4.3"/><path d="M10.2 10.2L14 14"/>',
  canvas: '<rect x="1.8" y="1.8" width="12.4" height="12.4" rx="1.6"/><rect x="4.2" y="4.4" width="3.6" height="2.8" rx=".5"/><rect x="8.6" y="8.8" width="3.6" height="2.8" rx=".5"/><path d="M7.8 5.8h1.6v3"/>',
  db: DB,
  plus: '<path d="M8 3v10M3 8h10"/>',
  files: '<path d="M5.6 1.8h5L13.2 4.4v8H5.6z"/><path d="M10.6 1.8v2.6h2.6M3 4.6v9.6h7.6"/>',
  board: '<rect x="1.8" y="2.2" width="3.6" height="11.6" rx="1"/><rect x="6.2" y="2.2" width="3.6" height="7.6" rx="1"/><rect x="10.6" y="2.2" width="3.6" height="9.6" rx="1"/>',
  pin: '<path d="M6.2 2h3.6v3.8L12 8.8H4l2.2-3z"/><path d="M8 8.8V14.2"/>',
  undo: '<path d="M4.5 6.5H10a3.5 3.5 0 010 7H7"/><path d="M6.8 4L4.2 6.5l2.6 2.5"/>',
  redo: '<path d="M11.5 6.5H6a3.5 3.5 0 000 7h3"/><path d="M9.2 4l2.6 2.5-2.6 2.5"/>',
  keyboard: '<rect x="1.5" y="4" width="13" height="8.5" rx="1.5"/><path d="M4 6.8h.1M6.5 6.8h.1M9 6.8h.1M11.5 6.8h.1M4.5 9.8h7"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8"/>',
  trash: '<path d="M2.8 4.2h10.4M6.2 4.2V2.6h3.6v1.6M4.2 4.2l.7 9.2h6.2l.7-9.2"/>',
  info: '<circle cx="8" cy="8" r="6.2"/><path d="M8 7.3v3.9M8 4.8v.2"/>',
  chat: '<path d="M2.4 3.2h11.2v7.4H7.4l-3 2.6v-2.6h-2z"/><path d="M5.2 6.2h5.6M5.2 8.2h3.6"/>',
  paste: '<rect x="3.4" y="2.8" width="9.2" height="11.2" rx="1.3"/><path d="M6 2.8V1.9h4v.9M5.8 6.6h4.4M5.8 9h4.4M5.8 11.4h2.6"/>',
  copy: '<rect x="5" y="5" width="8.6" height="8.6" rx="1.4"/><path d="M11 5V3.4c0-.6-.4-1-1-1H3.4c-.6 0-1 .4-1 1V10c0 .6.4 1 1 1H5"/>',
  sparkle: '<path d="M7 1.8l1.2 3.4a2 2 0 001.2 1.2L12.8 7.6 9.4 8.8a2 2 0 00-1.2 1.2L7 13.4 5.8 10a2 2 0 00-1.2-1.2L1.2 7.6l3.4-1.2a2 2 0 001.2-1.2zM12.6 10.6l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z"/>',
  download: '<path d="M8 2v8M4.8 7L8 10.2 11.2 7M2.5 11.5v1.4c0 .6.5 1.1 1.1 1.1h8.8c.6 0 1.1-.5 1.1-1.1v-1.4"/>',
  upload: '<path d="M8 10.2V2.2M4.8 5.4L8 2.2l3.2 3.2M2.5 11.5v1.4c0 .6.5 1.1 1.1 1.1h8.8c.6 0 1.1-.5 1.1-1.1v-1.4"/>',
  check: '<path d="M3 8.4l3.2 3.1L13 4.6"/>',
  sequence: '<path d="M3.5 1.8v12.4M12.5 1.8v12.4" stroke-dasharray="1.6 1.8"/><path d="M3.5 5.2h8.2M9.8 3.4l1.9 1.8-1.9 1.8M12.5 10.6H4.3M6.2 8.8l-1.9 1.8 1.9 1.8"/>',
  warn: '<path d="M8 2.2l6.2 11H1.8zM8 6.4v3.2M8 11.6h.1"/>',
  edit: '<path d="M10.6 2.6l2.8 2.8-7.9 7.9-3.4.6.6-3.4z"/><path d="M9.2 4l2.8 2.8"/>',
  eye: '<path d="M1.6 8s2.3-4.6 6.4-4.6S14.4 8 14.4 8s-2.3 4.6-6.4 4.6S1.6 8 1.6 8z"/><circle cx="8" cy="8" r="2"/>',
  folder: '<path d="M1.8 4.2c0-.7.5-1.2 1.2-1.2h3.2l1.5 1.6h5.3c.7 0 1.2.5 1.2 1.2v6.8c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z"/>',
  folderPlus: '<path d="M1.8 4.2c0-.7.5-1.2 1.2-1.2h3.2l1.5 1.6h5.3c.7 0 1.2.5 1.2 1.2v6.8c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z"/><path d="M8 7.2v4M6 9.2h4"/>',
  logo: '<rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="currentColor" stroke="none"/><path d="M5 6.2c1.6 0 1.6 1.8 3.2 1.8M5 9.8c1.6 0 1.6-1.8 3.2-1.8" stroke="var(--logo-ink)" stroke-width="1.3"/><rect x="3.5" y="5.2" width="2.2" height="2" rx=".5" fill="var(--logo-ink)" stroke="none"/><rect x="3.5" y="8.8" width="2.2" height="2" rx=".5" fill="var(--logo-ink)" stroke="none"/><rect x="8.4" y="6.6" width="4" height="2.8" rx=".7" fill="var(--logo-ink)" stroke="none"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `ic ${className}` : "ic"}
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
    />
  );
}
