// Is the design practical for the project's size? A real team runs one backend and one database server for a small
// system, not a service and a database for every noun. These checks find what looks like more than the size needs;
// the AI section lists them with the plan's gaps, and the skill's checker warns about the same things. Anything
// with a "why" field is there on purpose and is left alone.

import { tablesOf } from "./data";
import { sizeLevel, type SizeLevel } from "./project";
import type { ElementType, PlanElement, Project } from "./types";

export type PracticalNote = { id: string; text: string };

/** How much of each a system of this size usually needs before it has to say why. */
const LIMITS: Record<SizeLevel, { backends: number; sameDb: number; dbKinds: number; languages: number; brokers: number }> = {
  small: { backends: 2, sameDb: 1, dbKinds: 1, languages: 1, brokers: 1 },
  medium: { backends: 6, sameDb: 3, dbKinds: 2, languages: 2, brokers: 1 },
  large: { backends: Infinity, sameDb: Infinity, dbKinds: Infinity, languages: Infinity, brokers: 2 },
};
const WHO: Record<SizeLevel, string> = { small: "one team", medium: "a few teams", large: "many teams" };

/** Engines by family, so "PostgreSQL 16" and "Aurora PostgreSQL" count as one. */
const ENGINES: [RegExp, string][] = [
  [/postgres|\bpg\b|supabase|\bneon\b/i, "PostgreSQL"],
  [/mysql|mariadb|planetscale/i, "MySQL"],
  [/sql server|mssql|azure sql/i, "SQL Server"],
  [/oracle/i, "Oracle"],
  [/sqlite/i, "SQLite"],
  [/mongo/i, "MongoDB"],
  [/dynamo/i, "DynamoDB"],
  [/cosmos/i, "Cosmos DB"],
  [/cassandra|scylla/i, "Cassandra"],
  [/firestore|firebase/i, "Firestore"],
  [/rabbit/i, "RabbitMQ"],
  [/kafka|redpanda/i, "Kafka"],
  [/\bsqs\b|\bsns\b/i, "Amazon SQS"],
  [/service bus/i, "Azure Service Bus"],
  [/event ?hubs?/i, "Azure Event Hubs"],
  [/pub\/?sub/i, "Pub/Sub"],
  [/\bnats\b/i, "NATS"],
  [/kinesis/i, "Kinesis"],
  [/redis|valkey/i, "Redis"],
];

/** Backend languages by family: a NestJS service and an Express one are both Node.js. */
const LANGUAGES: [RegExp, string][] = [
  [/typescript|javascript|node|nest|express|fastify|deno|\bbun\b|next\.js|\bkoa\b|\bhono\b/i, "Node.js"],
  [/\bgo\b|golang/i, "Go"],
  [/python|django|fastapi|flask/i, "Python"],
  [/\bjava\b|kotlin|spring|quarkus|micronaut/i, "Java"],
  [/c#|\.net|dotnet/i, ".NET"],
  [/ruby|rails/i, "Ruby"],
  [/php|laravel|symfony/i, "PHP"],
  [/rust|actix|axum/i, "Rust"],
  [/elixir|phoenix/i, "Elixir"],
  [/scala/i, "Scala"],
];

const BACKENDS = new Set<ElementType>(["service", "server"]);
const CODE = new Set<ElementType>(["service", "server", "worker", "function", "job"]);
const DATABASES = new Set<ElementType>(["database", "nosql"]);
const BROKERS = new Set<ElementType>(["queue", "topic"]);
const TAKES = /subscribe|consume|listen|poll|reads/i;

const field = (e: PlanElement, key: string) => e.props.find(([k]) => k.trim().toLowerCase() === key)?.[1].trim() ?? "";
const named = (e: PlanElement) => `${e.id} ${e.name}`;
const family = (text: string, list: [RegExp, string][]) => list.find(([re]) => re.test(text))?.[1] ?? null;
const listed = (els: PlanElement[]) => els.map(named).join(", ");

/** The engine a data store or broker runs on, from its engine field, the line under its name or its name. */
export const engineOf = (e: PlanElement) => family(field(e, "engine"), ENGINES) ?? family(e.sub ?? "", ENGINES) ?? family(e.name, ENGINES);
/** The language a backend is written in. */
export const languageOf = (e: PlanElement) =>
  family(field(e, "language"), LANGUAGES) ?? family(field(e, "runtime"), LANGUAGES) ?? family(field(e, "framework"), LANGUAGES) ?? family(e.sub ?? "", LANGUAGES);

/** Group elements by a key, in the order they come. */
function groupBy<T>(items: T[], key: (t: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const t of items) {
    const k = key(t);
    if (k) out.set(k, [...(out.get(k) ?? []), t]);
  }
  return out;
}

export function practicalNotes(p: Project): PracticalNote[] {
  const size = sizeLevel(p.info?.size) ?? "small";
  const limit = LIMITS[size];
  const out: PracticalNote[] = [];
  const add = (id: string, text: string) => out.push({ id, text });
  // Parts with a why field are there on purpose.
  const tops = p.elements.filter((e) => !e.parent && !field(e, "why"));
  const of = (types: Set<ElementType>) => tops.filter((e) => types.has(e.type));
  const tableCount = (db: PlanElement) => tablesOf(p, db.id).length;

  // A database for every service: most systems run one database server, with a schema per area.
  const dbs = of(DATABASES);
  for (const [engine, same] of groupBy(dbs, (d) => engineOf(d) ?? (d.type === "nosql" ? "NoSQL" : "SQL"))) {
    if (same.length <= limit.sameDb) continue;
    const keep = [...same].sort((a, b) => tableCount(b) - tableCount(a))[0];
    add(
      same[limit.sameDb].id,
      size === "small"
        ? `${same.length} ${engine} databases: ${listed(same)}. For one team, one ${engine} database with a schema per area is enough: move their tables into ${keep.name} and drop the others, or give each one that must stay apart a why field.`
        : `${same.length} ${engine} databases: ${listed(same)}. At this size, services share ${engine} servers with a schema each; keep a database apart only for a reason (another engine, heavy load, strict isolation such as card data) written in its why field.`,
    );
  }
  const kinds = groupBy(dbs, (d) => engineOf(d));
  if (kinds.size > limit.dbKinds) {
    add(
      [...kinds.values()][limit.dbKinds][0].id,
      `${kinds.size} kinds of database (${[...kinds.keys()].join(", ")}) for ${WHO[size]}. Each is another thing to run, back up and learn; keep ${limit.dbKinds === 1 ? "one" : "one or two"}, unless a part really needs another, and say why in its why field.`,
    );
  }

  // A service for every noun: one team builds and runs one app server split into modules far more easily.
  const backends = of(BACKENDS);
  if (backends.length > limit.backends) {
    add(
      backends[limit.backends].id,
      size === "small"
        ? `${backends.length} services for one team: ${listed(backends)}. One app server split into modules (a server with module parts) is far easier to build, test and run. Merge them into one or two, and give any that must stay apart a why field (its own load, runtime or risk, such as payments).`
        : `${backends.length} services for ${WHO[size]}: ${listed(backends)}. Split a service out only for a team, load or risk of its own; merge the rest, or give each one a why field.`,
    );
  }

  const languages = groupBy(of(CODE), languageOf);
  if (languages.size > limit.languages) {
    add(
      [...languages.values()][limit.languages][0].id,
      `The backend is written in ${languages.size} languages (${[...languages.keys()].join(", ")}). ${limit.languages === 1 ? "One language" : "One or two"} keeps hiring, shared code and running it simple; keep another only where it earns its place, with a why field.`,
    );
  }

  const brokers = groupBy(of(BROKERS), (q) => engineOf(q) ?? "");
  if (brokers.size > limit.brokers) {
    add([...brokers.values()][limit.brokers][0].id, `${brokers.size} message brokers (${[...brokers.keys()].join(", ")}): one broker with several queues or topics is enough.`);
  }
  for (const q of of(BROKERS)) {
    const into = p.relations.filter((r) => r.to === q.id);
    const from = p.relations.filter((r) => r.from === q.id);
    if (!into.length && !from.length) continue;
    if (!into.some((r) => !TAKES.test(r.kind))) add(q.id, `${named(q)}: nothing publishes to it. Add the line from what sends its messages, or drop it.`);
    else if (!from.length && !into.some((r) => TAKES.test(r.kind))) add(q.id, `${named(q)}: nothing takes its messages. Add the line to what handles them, or drop it.`);
  }

  for (const c of tops.filter((e) => e.type === "cache" && !field(e, "keys"))) {
    add(c.id, `${named(c)} does not say what it keeps: add its keys and TTL fields, or leave it out until a slow read needs it.`);
  }
  if (size === "small") {
    for (const k of tops.filter((e) => e.type === "cluster")) {
      add(k.id, `${named(k)}: Kubernetes is a lot to run for one team. A platform that runs the containers for you (Azure Container Apps, Cloud Run, ECS, Render) does the same with far less work; keep it only with a why field.`);
    }
    for (const w of tops.filter((e) => e.type === "warehouse")) {
      add(w.id, `${named(w)}: a data warehouse is rarely needed at this size. Report from views or a read replica of the main database until reports slow it down, or say why in its why field.`);
    }
    for (const m of tops.filter((e) => e.type === "mesh")) {
      add(m.id, `${named(m)}: a service mesh is for many services run by several teams. At this size, TLS between the parts and retries in the code do the same; keep it only with a why field.`);
    }
  }

  // One owner per table: two services writing the same table cannot change it without each other.
  const tables = tablesOf(p);
  const users = new Map<string, Set<string>>();
  for (const b of p.elements.filter((e) => !e.parent && CODE.has(e.type))) {
    for (const a of p.elements.filter((e) => e.parent === b.id && e.type === "adapter")) {
      const names = a.props.filter(([k]) => ["maps", "tables", "entities"].includes(k.trim().toLowerCase())).flatMap(([, v]) => v.split(","));
      const keys = [
        ...names.flatMap((n) => tables.filter((t) => t.name.toLowerCase() === n.replace(/`|\[\[|\]\]/g, "").trim().toLowerCase()).map((t) => t.key)),
        ...p.relations.filter((r) => r.from === a.id && tables.some((t) => t.key === r.to)).map((r) => r.to),
      ];
      for (const k of keys) users.set(k, (users.get(k) ?? new Set()).add(b.id));
    }
  }
  for (const [key, who] of users) {
    if (who.size < 2) continue;
    const t = tables.find((x) => x.key === key);
    if (!t) continue;
    const names = [...who].map((id) => p.elements.find((e) => e.id === id)).filter((e): e is PlanElement => !!e);
    add(t.el?.id ?? t.db?.id ?? key, `Table ${t.name} is used by ${listed(names)}. Let one of them own it and write it; the others ask that one through its API or events.`);
  }
  return out;
}
