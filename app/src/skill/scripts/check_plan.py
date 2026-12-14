#!/usr/bin/env python3
"""Check a SA Planframe project folder before handing it back.

Usage: python check_plan.py <project folder>

Prints every error and warning, then OK when there are no errors. Exit code 1 means errors.
A warning that starts with [security <key>] is one of the app's security findings; <key> is what
security.md's accepted list names to keep it on purpose.
Needs PyYAML (pip install pyyaml).
"""
import json
import os
import re
import sys

try:
    import yaml
except ImportError:
    print("PyYAML is missing. Install it with: pip install pyyaml")
    sys.exit(2)

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "plan_spec.json"), encoding="utf-8") as fh:
    SPEC = json.load(fh)
TYPES = SPEC["types"]
KINDS = set(SPEC["relationKinds"])
STATUSES = SPEC["statuses"]
PRIORITIES = SPEC["priorities"]

FRONT = re.compile(r"^﻿?---[ \t]*\r?\n(?:(.*?)\r?\n)?---[ \t]*(?:\r?\n|$)(.*)$", re.S)
SKIP_DIRS = {".git", ".planner", "__MACOSX", "node_modules"}
ELEMENT_KEYS = {"id", "type", "name", "sub", "parent", "fields", "relations", "flow", "build", "code", "unplanned"}
BUILD_STATES = ("planned", "building", "done")
# People, outside systems, notes and business process steps are not built; the build summary leaves them out.
NOT_BUILT = {"actor", "team", "organization", "external", "enterprise", "note", "adr", "question", "risk", "quality", "process", "startend", "task", "decision", "timer", "document", "capability", "goal", "pricing", "runbook"}
# New specifications carry the app's classification; keep the defaults above for older exported guides.
NOT_BUILT = {name for name, spec in TYPES.items() if not spec.get("buildable", name not in NOT_BUILT)}
NO_HEADER_OK = {"readme.md", "agents.md", "claude.md"}
FLOW_KEYS = {"from", "to", "text", "fail"}
DATA_STORES = {"database", "nosql", "warehouse", "timeseries", "vector", "searchindex", "storage", "graphdb", "spreadsheet"}
FK_RULE = re.compile(r"(?:\bfk\b|references|→|->)\s*:?\s*`?([A-Za-z_][\w-]*)", re.I)
LINE_KEYS = {"id", "to", "kind", "note", "async", "auth"}
STEP_KEYS = {"from", "to", "text"}

# The plan's own folders: a Markdown file there without a header is a plan file gone wrong. Anywhere else (docs/,
# the top of the folder) it is one of the team's notes (a PRD, meeting notes), which the plan does not read.
PLAN_DIRS = {str(t.get("folder") or "").split("/")[0] for t in TYPES.values()} | {"actors", "apps", "features", "scenarios", "views"}

errors = []
warnings = []
notes = []
# The IDs drawn on the app's threat model only (threat-model.json): shapes and flows threats may be about.
TM_IDS = set()


def err(path, msg):
    errors.append("ERROR   %s: %s" % (path, msg))


def warn(path, msg):
    warnings.append("warning %s: %s" % (path, msg))


def stray_keys(path, obj, allowed, what):
    """Keys with no value that are not expected are usually a value cut short by a comma in { } style."""
    for k, v in obj.items():
        if k in allowed:
            continue
        if v is None:
            err(path, "%s has a stray key %r with no value. Was a value cut short by a comma in { } style? Use block style." % (what, k))
        else:
            warn(path, "%s has an unknown key %r; it is ignored." % (what, k))


def read_files(root):
    elements, features, groups, canvases = {}, {}, set(), []
    global scenarios
    security = None
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.startswith("."))
        for fn in sorted(filenames):
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            if fn.endswith(".canvas"):
                try:
                    with open(full, encoding="utf-8-sig") as fh:
                        data = json.load(fh)
                except Exception as e:
                    err(rel, "not valid JSON (%s). Keep .canvas files exactly as they came." % e)
                    continue
                canvases.append(rel)
                for node in data.get("nodes", []):
                    if node.get("type") == "group" and not node.get("boundary"):
                        groups.add(str(node.get("id")))
                continue
            if not fn.lower().endswith(".md"):
                continue
            with open(full, encoding="utf-8-sig") as fh:
                text = fh.read()
            m = FRONT.match(text)
            if not m:
                if "/" in rel and rel.split("/")[0] in PLAN_DIRS and fn.lower() not in NO_HEADER_OK:
                    warn(rel, "no --- header at the top, so the app skips this file.")
                elif rel.lower() not in NO_HEADER_OK:
                    notes.append(rel)
                continue
            try:
                front = yaml.safe_load(m.group(1) or "") or {}
            except yaml.YAMLError as e:
                err(rel, "the header is not valid YAML: %s" % str(e).replace("\n", " "))
                continue
            if not isinstance(front, dict):
                err(rel, "the header must be a set of key: value lines.")
                continue
            plain_note = not front.get("id") and not front.get("type") and (
                front.get("planner-note") is True or (rel != "security.md" and rel.split("/")[0] not in PLAN_DIRS)
            )
            if plain_note:
                notes.append(rel)
                continue
            if str(front.get("type") or "").strip().lower() == "security":
                if security is not None:
                    err(rel, "the security plan is already in %s; keep it in one file, security.md." % security["_path"])
                else:
                    front["_path"] = rel
                    front["_body"] = m.group(2)
                    security = front
                continue
            fid = str(front.get("id") or "").strip()
            if not fid:
                err(rel, "no id in the header.")
                continue
            other = elements.get(fid) or features.get(fid) or scenarios.get(fid)
            if other:
                err(rel, "id %s is also used by %s." % (fid, other["_path"]))
                continue
            front["_path"] = rel
            front["_body"] = m.group(2)
            if str(front.get("type", "")).strip() == "feature":
                features[fid] = front
            elif str(front.get("type", "")).strip().lower() in ("scenario", "business scenario"):
                scenarios[fid] = front
            else:
                elements[fid] = front
    return elements, features, groups, canvases, security


def check_elements(elements, groups):
    lines = set()
    for fid, e in elements.items():
        path = e["_path"]
        t = str(e.get("type") or "").strip()
        if t not in TYPES:
            err(path, "unknown type %r. See reference/types.md." % t)
            continue
        spec = TYPES[t]
        stray_keys(path, e, ELEMENT_KEYS | {"_path", "_body"}, "The header")
        if not str(e.get("name") or "").strip():
            err(path, "no name.")
        if not re.match(r"^%s-\d+$" % re.escape(spec["prefix"]), fid):
            warn(path, "id %s does not follow the %s-NN pattern for type %s." % (fid, spec["prefix"], t))
        if "fields" in e and not isinstance(e["fields"], dict):
            err(path, "fields must be name: value pairs.")
        build = e.get("build")
        if build is not None and str(build).strip().lower() not in BUILD_STATES:
            err(path, "build must be planned, building or done (or left out while it is planned).")
        if "unplanned" in e and not isinstance(e["unplanned"], bool):
            err(path, "unplanned is true, or left out.")
        stray = [k for k in ("build", "unplanned") if isinstance(e.get("fields"), dict) and k in e["fields"]]
        if stray:
            one = len(stray) == 1
            warn(path, "%s %s written among the fields; write %s in the header, next to id and name." % (" and ".join(stray), "is" if one else "are", "it" if one else "them"))
        if t == "endpoint":
            fields = e.get("fields") if isinstance(e.get("fields"), dict) else {}
            owner = elements.get(str(e.get("parent") or "").strip()) or {}
            if str(owner.get("type") or "").strip() == "gateway":
                # A route inside a gateway says where it goes; the endpoint it routes to says what it answers.
                missing = [k for k in ("method", "path", "auth", "routes to") if not str(fields.get(k) or "").strip()]
                if missing:
                    warn(path, "the gateway route has no %s field." % ", ".join(missing))
            else:
                wanted = ["method", "path", "auth", "response"]
                # Only methods that send a body need a request.
                if str(fields.get("method") or "").strip().upper() in ("POST", "PUT", "PATCH"):
                    wanted.insert(3, "request")
                missing = [k for k in wanted if not str(fields.get(k) or "").strip()]
                if missing:
                    warn(path, "the endpoint has no %s field; the API view shows its contract from them." % ", ".join(missing))
        body = e["_body"].lstrip()
        if not body.startswith("# "):
            warn(path, "the notes should start with '# %s'." % e.get("name"))
        parent = e.get("parent")
        if parent is not None:
            parent = str(parent).strip()
            owner = elements.get(parent)
            if not owner:
                err(path, "parent %s does not exist." % parent)
            else:
                owner_type = TYPES.get(str(owner.get("type")), {})
                if t not in owner_type.get("canContain", []):
                    warn(path, "a %s does not usually sit inside a %s (see Can contain in types.md)." % (t, owner.get("type")))
                folder = owner["_path"][:-3] + "/"
                if not path.startswith(folder):
                    warn(path, "parts inside %s belong under %s" % (parent, folder))
        elif not path.startswith(spec["folder"] + "/"):
            warn(path, "a %s belongs in the %s/ folder." % (t, spec["folder"]))
        rels = e.get("relations")
        if rels is None:
            continue
        if not isinstance(rels, list):
            err(path, "relations must be a list.")
            continue
        for r in rels:
            if not isinstance(r, dict):
                err(path, "each line under relations needs to, kind and so on as keys.")
                continue
            stray_keys(path, r, LINE_KEYS, "A line")
            to = str(r.get("to") or "").strip()
            if not to:
                err(path, "a line has no 'to'.")
                continue
            if to not in elements and to not in groups:
                err(path, "a line goes to %s, which does not exist. Use an existing ID." % to)
                continue
            if to == fid:
                err(path, "a line goes from %s to itself." % fid)
            kind = str(r.get("kind") or "").strip()
            if not kind:
                warn(path, "the line to %s has no kind; the app guesses one." % to)
            elif kind not in KINDS:
                warn(path, "line kind %r is not one of the usual kinds in types.md." % kind)
            lines.add((fid, to))
    return lines


def fields_table(body):
    """Rows of the Markdown table under ## Fields (or ## Columns): (name, type, rules).
    The header is the row above the |---| line, so a column may be called "name"."""
    lines, inside = [], False
    for line in body.splitlines():
        heading = re.match(r"^#{2,}\s+(.+?)\s*$", line)
        if heading:
            inside = heading.group(1).strip().lower() in ("fields", "columns")
            continue
        if inside and line.strip().startswith("|"):
            lines.append([c.strip().strip("`") for c in line.strip().strip("|").split("|")])
    separator = lambda cells: all(re.match(r"^:?-{2,}:?$", c) for c in cells)
    rows = []
    for i, cells in enumerate(lines):
        if separator(cells) or (i + 1 < len(lines) and separator(lines[i + 1])):
            continue
        if not cells[0] or (i == 0 and cells[0].lower() in ("field", "column")):
            continue
        rows.append((cells + ["", ""])[:3])
    return rows


FK_TARGET = re.compile(r"(?:\bfk\b|references|→|->)\s*:?\s*`?([A-Za-z_][\w-]*)(?:\.(\w+))?", re.I)


def check_tables(elements):
    columns = {}
    for e in elements.values():
        if e.get("type") == "entity":
            columns[str(e.get("name", "")).strip().lower()] = {r[0].lower() for r in fields_table(e["_body"])}
    for fid, e in elements.items():
        if e.get("type") != "entity":
            continue
        path = e["_path"]
        owner = elements.get(str(e.get("parent") or ""))
        in_store = bool(owner) and owner.get("type") in DATA_STORES
        rows = fields_table(e["_body"])
        if in_store and not rows:
            warn(path, "the table has no '## Fields' table of columns (field | type | rules), so the ER diagram shows it empty.")
        if in_store and rows and not any(re.search(r"primary key|\bpk\b", r[2], re.I) for r in rows):
            warn(path, "the table has no primary key: put 'primary key' in the rules of its key column(s).")
        untyped = [r[0] for r in rows if not r[1].strip()]
        if in_store and untyped:
            warn(path, "column(s) %s have no type." % ", ".join(untyped))
        for name, _type, rules in rows:
            m = FK_TARGET.search(rules)
            if not m:
                continue
            table, col = m.group(1).lower(), (m.group(2) or "").lower()
            if table not in columns:
                warn(path, "column %s points at table %s, which does not exist." % (name, m.group(1)))
            elif col and col not in columns[table]:
                warn(path, "column %s points at %s.%s, but %s has no column %s." % (name, m.group(1), m.group(2), m.group(1), m.group(2)))


def check_flows(elements, lines):
    for fid, e in elements.items():
        flow = e.get("flow")
        if flow is None:
            continue
        path = e["_path"]
        if not isinstance(flow, list):
            err(path, "flow must be a list of steps.")
            continue
        for n, s in enumerate(flow, 1):
            if not isinstance(s, dict):
                err(path, "flow step %d needs from, to and text keys, or just text." % n)
                continue
            stray_keys(path, s, FLOW_KEYS, "Flow step %d" % n)
            a, b = s.get("from"), s.get("to")
            if not str(s.get("text") or "").strip():
                warn(path, "flow step %d has no text." % n)
            if (a is None) != (b is None):
                err(path, "flow step %d needs both from and to, or neither." % n)
                continue
            if a is None:
                continue
            a, b = str(a), str(b)
            missing = [x for x in (a, b) if x not in elements]
            if missing:
                err(path, "flow step %d uses %s, which does not exist." % (n, ", ".join(missing)))
            elif (a, b) not in lines and (b, a) not in lines:
                err(path, "flow step %d goes from %s to %s, but there is no line between them. Add it to %s's relations." % (n, a, b, a))


PLANNED_INSIDE = {"service", "server", "frontend", "mobile", "desktop", "kiosk", "extension"}
CLIENTS = {"frontend", "mobile", "desktop", "kiosk", "extension"}
# Notes and plans that may stand on their own, with no line to anything.
ALONE_OK = {"note", "question", "risk", "quality", "goal", "pricing", "flowchart"}
TABLE_STORES = {"database", "nosql", "warehouse"}
# A GET whose response is a list, and words that say how it pages.
LIST_RESPONSE = re.compile(r"\[|\bitems\b|\blist\b|\barray\b", re.I)
PAGING = re.compile(r"\bpage|\blimit\b|cursor|offset|per_page|page_size|\btop\b|\bskip\b", re.I)


def fields_of(e):
    fields = e.get("fields")
    return {str(k).strip().lower(): str(v or "").strip() for k, v in fields.items()} if isinstance(fields, dict) else {}


# ---------------------------------------------------------------- keep it practical (SKILL.md)

# How much of each a system of this size usually needs before a part must say why (the app uses the same numbers).
INF = float("inf")
LIMITS = {
    "small": {"backends": 2, "same_db": 1, "db_kinds": 1, "languages": 1, "brokers": 1},
    "medium": {"backends": 6, "same_db": 3, "db_kinds": 2, "languages": 2, "brokers": 1},
    "large": {"backends": INF, "same_db": INF, "db_kinds": INF, "languages": INF, "brokers": 2},
}
WHO = {"small": "one team", "medium": "a few teams", "large": "many teams"}
ENGINES = [
    (r"postgres|\bpg\b|supabase|\bneon\b", "PostgreSQL"), (r"mysql|mariadb|planetscale", "MySQL"),
    (r"sql server|mssql|azure sql", "SQL Server"), (r"oracle", "Oracle"), (r"sqlite", "SQLite"),
    (r"mongo", "MongoDB"), (r"dynamo", "DynamoDB"), (r"cosmos", "Cosmos DB"), (r"cassandra|scylla", "Cassandra"),
    (r"firestore|firebase", "Firestore"), (r"rabbit", "RabbitMQ"), (r"kafka|redpanda", "Kafka"),
    (r"\bsqs\b|\bsns\b", "Amazon SQS"), (r"service bus", "Azure Service Bus"), (r"event ?hubs?", "Azure Event Hubs"),
    (r"pub/?sub", "Pub/Sub"), (r"\bnats\b", "NATS"), (r"kinesis", "Kinesis"), (r"redis|valkey", "Redis"),
]
LANGUAGES = [
    (r"typescript|javascript|node|nest|express|fastify|deno|\bbun\b|next\.js|\bkoa\b|\bhono\b", "Node.js"),
    (r"\bgo\b|golang", "Go"), (r"python|django|fastapi|flask", "Python"), (r"\bjava\b|kotlin|spring|quarkus|micronaut", "Java"),
    (r"c#|\.net|dotnet", ".NET"), (r"ruby|rails", "Ruby"), (r"php|laravel|symfony", "PHP"), (r"rust|actix|axum", "Rust"),
    (r"elixir|phoenix", "Elixir"), (r"scala", "Scala"),
]
BACKENDS = {"service", "server"}
CODE = {"service", "server", "worker", "function", "job"}
DATABASES = {"database", "nosql"}
BROKERS = {"queue", "topic"}
TAKES = re.compile(r"subscribe|consume|listen|poll|reads", re.I)


def size_level(meta):
    m = re.match(r"\s*(small|medium|large)\b", str(meta.get("size") or ""), re.I)
    return m.group(1).lower() if m else None


def family(text, table):
    for pattern, name in table:
        if re.search(pattern, text or "", re.I):
            return name
    return None


def engine_of(e):
    f = fields_of(e)
    return family(f.get("engine", ""), ENGINES) or family(str(e.get("sub") or ""), ENGINES) or family(str(e.get("name") or ""), ENGINES)


def language_of(e):
    f = fields_of(e)
    for text in (f.get("language", ""), f.get("runtime", ""), f.get("framework", ""), str(e.get("sub") or "")):
        found = family(text, LANGUAGES)
        if found:
            return found
    return None


def grouped(items, key):
    out = {}
    for fid in items:
        k = key(fid)
        if k:
            out.setdefault(k, []).append(fid)
    return out


def check_practical(elements, size):
    """What looks like more than the project's size needs. Parts with a why field are there on purpose."""
    level = size or "small"
    limit = LIMITS[level]
    tops = [fid for fid, e in elements.items() if e.get("parent") is None and not fields_of(e).get("why")]
    of = lambda types: [fid for fid in tops if str(elements[fid].get("type")) in types]
    named = lambda fids: ", ".join("%s %s" % (f, elements[f].get("name")) for f in fids)
    path = lambda fid: elements[fid]["_path"]
    table_count = lambda db: sum(1 for e in elements.values() if e.get("type") == "entity" and str(e.get("parent") or "") == db)

    dbs = of(DATABASES)
    by_engine = grouped(dbs, lambda d: engine_of(elements[d]) or ("NoSQL" if elements[d].get("type") == "nosql" else "SQL"))
    for engine, same in by_engine.items():
        if len(same) <= limit["same_db"]:
            continue
        keep = sorted(same, key=table_count, reverse=True)[0]
        if level == "small":
            advice = "For one team, one %s database with a schema per area is enough: move their tables into %s and drop the others, or give each one that must stay apart a why field." % (engine, elements[keep].get("name"))
        else:
            advice = "At this size, services share %s servers with a schema each; keep a database apart only for a reason (another engine, heavy load, strict isolation such as card data) written in its why field." % engine
        warn(path(same[int(limit["same_db"])]), "%d %s databases: %s. %s" % (len(same), engine, named(same), advice))
    kinds = grouped(dbs, lambda d: engine_of(elements[d]))
    if len(kinds) > limit["db_kinds"]:
        first_extra = list(kinds.values())[int(limit["db_kinds"])][0]
        warn(path(first_extra), "%d kinds of database (%s) for %s. Each is another thing to run, back up and learn; keep %s, unless a part really needs another, and say why in its why field." % (len(kinds), ", ".join(kinds), WHO[level], "one" if limit["db_kinds"] == 1 else "one or two"))

    backends = of(BACKENDS)
    if len(backends) > limit["backends"]:
        extra = path(backends[int(limit["backends"])])
        if level == "small":
            warn(extra, "%d services for one team: %s. One app server split into modules (a server with module parts) is far easier to build, test and run. Merge them into one or two, and give any that must stay apart a why field (its own load, runtime or risk, such as payments)." % (len(backends), named(backends)))
        else:
            warn(extra, "%d services for %s: %s. Split a service out only for a team, load or risk of its own; merge the rest, or give each one a why field." % (len(backends), WHO[level], named(backends)))

    languages = grouped(of(CODE), lambda f: language_of(elements[f]))
    if len(languages) > limit["languages"]:
        first_extra = list(languages.values())[int(limit["languages"])][0]
        warn(path(first_extra), "the backend is written in %d languages (%s). %s keeps hiring, shared code and running it simple; keep another only where it earns its place, with a why field." % (len(languages), ", ".join(languages), "One language" if limit["languages"] == 1 else "One or two"))

    brokers = grouped(of(BROKERS), lambda q: engine_of(elements[q]))
    if len(brokers) > limit["brokers"]:
        first_extra = list(brokers.values())[int(limit["brokers"])][0]
        warn(path(first_extra), "%d message brokers (%s): one broker with several queues or topics is enough." % (len(brokers), ", ".join(brokers)))
    rels = [(a, str(r.get("to") or "").strip(), str(r.get("kind") or "")) for a, e in elements.items() for r in (e.get("relations") or []) if isinstance(r, dict)]
    for q in of(BROKERS):
        into = [k for a, b, k in rels if b == q]
        out = [k for a, b, k in rels if a == q]
        if not into and not out:
            continue
        if not any(not TAKES.search(k) for k in into):
            warn(path(q), "nothing publishes to this queue. Add the line from what sends its messages, or drop it.")
        elif not out and not any(TAKES.search(k) for k in into):
            warn(path(q), "nothing takes this queue's messages. Add the line to what handles them, or drop it.")

    for c in [f for f in tops if elements[f].get("type") == "cache" and not fields_of(elements[f]).get("keys")]:
        warn(path(c), "the cache does not say what it keeps: add its keys and TTL fields, or leave it out until a slow read needs it.")
    if level == "small":
        for k in [f for f in tops if elements[f].get("type") == "cluster"]:
            warn(path(k), "Kubernetes is a lot to run for one team. A platform that runs the containers for you (Azure Container Apps, Cloud Run, ECS, Render) does the same with far less work; keep it only with a why field.")
        for w in [f for f in tops if elements[f].get("type") == "warehouse"]:
            warn(path(w), "a data warehouse is rarely needed at this size. Report from views or a read replica of the main database until reports slow it down, or say why in its why field.")
        for m in [f for f in tops if elements[f].get("type") == "mesh"]:
            warn(path(m), "a service mesh is for many services run by several teams. At this size, TLS between the parts and retries in the code do the same; keep it only with a why field.")

    # One owner per table: two services writing the same table cannot change it without each other.
    tables = {fid: str(e.get("name") or "").strip().lower() for fid, e in elements.items() if e.get("type") == "entity"}
    users = {}
    for b, e in elements.items():
        if e.get("parent") is not None or str(e.get("type")) not in CODE:
            continue
        for a, part in elements.items():
            if str(part.get("parent") or "") != b or part.get("type") != "adapter":
                continue
            f = fields_of(part)
            names = {n.replace("`", "").replace("[[", "").replace("]]", "").strip().lower() for key in ("maps", "tables", "entities") for n in f.get(key, "").split(",")}
            hit = {t for t, n in tables.items() if n in names} | {to for x, to, _ in rels if x == a and to in tables}
            for t in hit:
                users.setdefault(t, set()).add(b)
    for t, who in users.items():
        if len(who) > 1:
            warn(elements[t]["_path"], "table %s is used by %s. Let one of them own it and write it; the others ask that one through its API or events." % (elements[t].get("name"), named(sorted(who))))


def check_gaps(elements, features, lines):
    """What a finished plan has (SKILL.md): the same gaps the app lists in its AI section."""
    kids = {}
    for fid, e in elements.items():
        if e.get("parent") is not None:
            kids.setdefault(str(e.get("parent")).strip(), []).append(fid)
    typ = lambda fid: str(elements.get(fid, {}).get("type") or "")
    connected = {a for a, _ in lines} | {b for _, b in lines}
    for fid, e in elements.items():
        path, t = e["_path"], typ(fid)
        if t in {"flowchart", "subprocess"} and not kids.get(fid):
            warn(path, "no steps inside it yet: add the start, steps, decisions and end.")
        if e.get("parent") is None:
            if t in PLANNED_INSIDE and not kids.get(fid):
                what = "its screens, components, logic and data access" if t in CLIENTS else "its endpoints, use cases and adapters"
                warn(path, "nothing inside it yet: %s." % what)
            if t in TABLE_STORES and not any(typ(k) == "entity" for k in kids.get(fid, [])) and not re.search(r"^#{2,}\s+(entities|tables|collections)", e["_body"], re.I | re.M):
                warn(path, "the database has no tables yet.")
            if fid not in connected and t not in ALONE_OK:
                warn(path, "not connected to anything: add the lines to and from it.")
        route = typ(str(e.get("parent") or "").strip()) == "gateway"
        if t == "endpoint" and not route and not any(a == fid and typ(b) == "usecase" for a, b in lines):
            warn(path, "the endpoint calls no use case. Add a line to the use case that handles it.")
        if t == "endpoint":
            f = fields_of(e)
            if f.get("method", "").upper() == "GET" and LIST_RESPONSE.search(f.get("response", "")) and not f.get("paging") and not PAGING.search(" ".join(f.values()) + " " + e["_body"]):
                warn(path, "the endpoint returns a list but says nothing about paging: add limit and cursor (or page) to its request, and the next cursor to its response.")
        if t == "usecase" and e.get("parent") is not None and not e.get("flow"):
            warn(path, "the use case has no flow: its steps along its lines, with what happens when one fails.")
        if t == "screen":
            if not fields_of(e).get("route"):
                warn(path, "the screen has no route field.")
            if not any(a == fid and typ(b) == "uicomponent" for a, b in lines):
                warn(path, "the screen uses no UI components. Add a uses line to each component on it.")
        if t == "uicomponent" and not any(b == fid and typ(a) in ("screen", "uicomponent") for a, b in lines):
            warn(path, "the component is on no screen. Add a uses line from each screen that shows it.")
        if t == "question" and not fields_of(e).get("answer"):
            warn(path, "the open question is not answered yet: write the answer in its answer field once it is decided.")
    for fid, f in features.items():
        steps = f.get("steps") if isinstance(f.get("steps"), dict) else {}
        for ref in f.get("touches") or []:
            ref = str(ref)
            if kids.get(ref) and typ(ref) in PLANNED_INSIDE | {"server", "worker", "function", "gateway"} and not steps.get(ref):
                warn(f["_path"], "goes through %s, which has parts inside, but has no steps inside it." % ref)


# ---------------------------------------------------------------- security (SKILL.md "Plan security")

SEC = SPEC.get("security", {})
TYPE_ZONE = SEC.get("zones", {})
ZONE_RANK = {"public": 0, "edge": 1, "internal": 2, "private": 3}
ZONE_WORDS = [
    (r"^(public|internet|outside|external|untrusted|client)", "public"),
    (r"^(edge|dmz|perimeter|entry|way in)", "edge"),
    (r"^(internal|backend|app|private network|trusted|service)", "internal"),
    (r"^(private|data|restricted|isolated|secure|vault)", "private"),
]
STRUCTURAL = {"contains", "then", "navigates to", "implements", "extends", "depends on", "hosts", "provisions", "tests", "about"}
TRANSPORT = re.compile(r"\btls\b|\bhttps\b|\bmtls\b|\bssl\b|\bwss\b|\bencrypt(?:ed|ion)?\b", re.I)
AT_REST = re.compile(r"\baes(?:[- ]?256)?\b|\btde\b|\bencrypt(?:ed|ion)?\b|\bkms\b", re.I)
AUTHENTICATION = re.compile(r"\bjwt\b|\btokens?\b|oauth|oidc|saml|api[ -]?key|\bsigned\b|signature|hmac|\bmtls\b|password|certificate|session|managed identity|\bsas\b|client secret|\bsso\b|\bauthenticated\b|sign[- ]?in", re.I)
MFA = re.compile(r"\bmfa\b|\b2fa\b|two[- ]factor|multi[- ]factor|\btotp\b|passkey|webauthn|authenticator|\botp\b|security key", re.I)
ADMIN = re.compile(r"\badmin|administrator|superuser|super user|\broot\b", re.I)
OPEN = re.compile(r"\b(public|anonymous|guest|no sign[- ]?in|without signing in)\b", re.I)
PUBLIC_AUTH = re.compile(r"\b(public|anonymous|anyone|unauthenticated|no auth|none|open to all|guest)\b", re.I)
RULE = re.compile(r"\b(owner|own|self|creator|author|members?|assignee|assigned|same (team|company|tenant)|participant)\b", re.I)
OPEN_BY_NATURE = re.compile(r"\b(auth|login|logout|log-in|register|registration|sign-?up|sign-?in|password|verify|verification|reset|forgot|invites?|invitations?|oauth|token|refresh|callbacks?|webhooks?|health)\b", re.I)
OWN_GUARD = re.compile(r"token|signature|signed|hmac|secret|api[ -]?key|captcha|otp", re.I)
IDENTITY_WORDS = re.compile(r"identity|\bidp\b|\bauth\b|\bsso\b|sign[- ]?in|login|keycloak|okta|auth0|entra|azure ad|cognito|oidc|saml|oauth", re.I)
PERSONAL = re.compile(r"(^|_)(e?mail|email_address|phone|mobile|tel|address|street|city|zip|postcode|postal_code|first_?name|last_?name|full_?name|surname|given_name|family_name|birth|birthday|birth_?date|dob|date_of_birth|gender|ssn|national_id|passport|id_number|tax_id|ip|ip_address|location|lat|lng|latitude|longitude|photo|avatar|salary|health|diagnosis|licen[cs]e_?(no|number))($|_)", re.I)
PERSONAL_TABLES = re.compile(r"user|customer|person|people|contact|member|employee|patient|driver|guest|client|account|profile|owner|renter|student|staff", re.I)
SECRET = re.compile(r"pass(word|wd)(_?hash)?$|^pwd$|secret|token|api_?key|private_?key|salt|recovery|mfa_|totp|otp_|^pin$|pin_code", re.I)
PAYMENT = re.compile(r"card_?(number|no|num)|^pan$|cvv|cvc|iban|bank_?account|account_?number|sort_?code|routing_?number|card_?expiry|exp_?(month|year)|swift|^bic$", re.I)
GUARDED = re.compile(r"hash|bcrypt|argon|scrypt|encrypt|tokeni[sz]ed|vault", re.I)
MARKS = {"personal": {"personal", "pii", "personal data"}, "secret": {"secret"}, "payment": {"payment", "pci", "card data"}, "encrypted": {"encrypted"}}
STRIDE_WORDS = set(SEC.get("stride", {}).keys()) | set(SEC.get("stride", {}).values())
APPS = {"frontend", "mobile", "desktop", "cli", "kiosk", "extension"}
ENTRIES = {"gateway", "loadbalancer", "api"}
CODE_PARTS = {"service", "server", "function", "worker", "job", "workflow", "mcp"}
DB_LIKE = {"database", "nosql", "warehouse", "timeseries", "vector", "searchindex", "graphdb", "spreadsheet", "cache"}
NEEDS_KEY = {"database", "nosql", "cache", "searchindex", "storage", "warehouse", "timeseries", "vector", "graphdb", "spreadsheet", "queue", "topic", "external", "enterprise", "mlmodel", "mcp"}
ID_LIKE = re.compile(r"^[A-Z][A-Z0-9]*-\d+$")
LINKS = re.compile(r"\[\[([^\]]+)\]\]")


def as_list(v):
    if isinstance(v, list):
        return [str(x).strip() for x in v if str(x).strip()]
    return [x.strip() for x in str(v or "").split(",") if x.strip()]


def rule_words(rules):
    return {r.strip().lower() for r in rules.split(";") if r.strip()}


def documented(text, pattern, allow_yes=False):
    """A conservative design statement, not implementation verification (controls.ts)."""
    positive, negative = False, False
    for clause in re.split(r"[;\n,]|\.(?:\s|$)|\b(?:but|however)\b", str(text), flags=re.I):
        clause = clause.strip()
        if not pattern.search(clause) and not (allow_yes and re.fullmatch(r"yes|true|on|enabled", clause, re.I)):
            continue
        if re.search(r"\b(no|not|none|without|disabled?|off|false|unsupported|unavailable|missing|unimplemented|unencrypted|plaintext|pending|planned|optional|todo)\b|\b(?:to be|will be|should be|must be|not yet|doesn.t|isn.t|won.t)\b", clause, re.I):
            negative = True
        else:
            positive = True
    return positive and not negative


def check_security(elements, features, security, groups):
    """What the app's Security section checks: who may call what, sign-in, trust zones, sensitive data, keys, threats."""
    path_of = lambda fid: elements[fid]["_path"] if fid in elements else "security.md"
    typ = lambda fid: str(elements.get(fid, {}).get("type") or "")
    top = lambda fid: fid in elements and elements[fid].get("parent") is None
    named = lambda fid: "%s %s" % (fid, elements[fid].get("name")) if fid in elements else fid
    rels = [(a, r) for a, e in elements.items() for r in (e.get("relations") or []) if isinstance(r, dict) and str(r.get("to") or "").strip()]
    line = lambda a, r: (a, str(r.get("to")).strip())
    line_ids = {str(r.get("id")).strip() for _, r in rels if r.get("id")}
    by_name = {}
    for fid, e in elements.items():
        by_name.setdefault(str(e.get("name") or "").strip().lower(), fid)
    linked = lambda text: [by_name[m.strip().lower()] for m in LINKS.findall(text or "") if m.strip().lower() in by_name]

    # security.md: its lists, IDs and references.
    secrets, threats, accepted = [], [], set()
    if security:
        path = security["_path"]
        stray_keys(path, security, {"id", "type", "name", "secrets", "keys", "threats", "checklist", "checks", "accepted", "_path", "_body"}, "The security plan")
        seen = set()

        def items(*keys):
            v = next((security.get(k) for k in keys if security.get(k) is not None), None)
            if v is None:
                return []
            if not isinstance(v, list):
                err(path, "%s must be a list." % keys[0])
                return []
            if any(not isinstance(x, dict) for x in v):
                err(path, "each item under %s needs keys such as id; one is plain text." % keys[0])
            return [x for x in v if isinstance(x, dict)]

        def ident(item, prefix):
            i = str(item.get("id") or "").strip()
            if not i:
                warn(path, "an item under %s has no id; the app gives it the next %s number." % ({"KEY": "secrets", "THR": "threats", "CHK": "checklist"}[prefix], prefix))
                return "a new item"
            if not re.match(r"^%s-\d+$" % prefix, i):
                warn(path, "id %s does not follow the %s-NN pattern." % (i, prefix))
            if i in seen:
                err(path, "id %s is used twice in the security plan." % i)
            seen.add(i)
            return i

        for s in items("secrets", "keys"):
            i = ident(s, "KEY")
            for ref in as_list(s.get("used by")):
                if ref not in elements:
                    err(path, "key %s is used by %s, which does not exist." % (i, ref))
            for key in ("for", "stored in"):
                ref = str(s.get(key) or "").strip()
                if ID_LIKE.match(ref) and ref not in elements:
                    err(path, "key %s: %s %s does not exist." % (i, key, ref))
            if not str(s.get("name") or "").strip():
                warn(path, "key %s has no name." % i)
            secrets.append(s)
        for t in items("threats"):
            i = ident(t, "THR")
            # PyYAML reads a key called "on" as True, so an older "on:" is found under True.
            t["target"] = str(t.get("target") or t.get(True) or t.get("on") or "").strip()
            t.pop(True, None)
            on = t["target"]
            if on and on not in elements and on not in line_ids and on not in TM_IDS:
                err(path, "threat %s is on %s, which is not a symbol or line ID." % (i, on))
            stride = str(t.get("stride") or "").strip().lower()
            # The app also reads the usual short forms: DoS, info leak, privilege, a STRIDE letter.
            known = stride in STRIDE_WORDS or re.search(r"\bd?dos\b|\binfo|leak|privilege", stride) or stride in ("s", "t", "r", "i", "d", "e") or any(k[:5] in stride for k in SEC.get("stride", {}))
            if not known:
                warn(path, "threat %s: stride %r is not one of %s." % (i, stride, ", ".join(SEC.get("stride", {}).values())))
            if str(t.get("severity") or "medium").strip().lower() not in SEC.get("severities", []):
                warn(path, "threat %s: severity is high, medium or low." % i)
            if str(t.get("status") or "open").strip().lower() not in SEC.get("threatStatuses", []):
                warn(path, "threat %s: status is open, handled or accepted." % i)
            if not str(t.get("threat") or "").strip():
                warn(path, "threat %s says nothing under threat." % i)
            threats.append(t)
        for c in items("checklist", "checks"):
            i = ident(c, "CHK")
            for ref in as_list(c.get("links")):
                if ref not in elements:
                    err(path, "checklist item %s links %s, which does not exist." % (i, ref))
            if not str(c.get("item") or "").strip():
                warn(path, "checklist item %s has no item text." % i)
        for a in items("accepted"):
            k = str(a.get("check") or "").strip()
            if not k:
                err(path, "an accepted finding has no check: use the key the app's finding names, such as no-waf:GW-01.")
                continue
            if not str(a.get("why") or "").strip():
                warn(path, "the accepted finding %s has no why." % k)
            else:
                accepted.add(k)

    def finding(fid, key, text):
        if key not in accepted:
            warn(path_of(fid), "[security %s] %s" % (key, text))

    # Trust zones: by type, a zone field, or the owner's zone for a part inside something.
    def zone_of(fid, depth=0):
        e = elements.get(fid)
        if e is None:
            return None
        t = typ(fid)
        if t in ("note", "adr", "question", "risk", "quality") or (t in TYPE_ZONE and TYPE_ZONE[t] is None):
            return None
        z = str(fields_of(e).get("zone") or "").strip()
        for pattern, name in ZONE_WORDS:
            if z and re.match(pattern, z, re.I):
                return name
        parent = str(e.get("parent") or "").strip()
        if parent and parent in elements and depth < 8:
            owner = zone_of(parent, depth + 1)
            if owner:
                return owner
        return TYPE_ZONE.get(t) or "internal"

    def key_for(a, b):
        return any(str(s.get("for") or "").strip() == b and a in as_list(s.get("used by")) for s in secrets)

    def connection_controls(r):
        b = str(r.get("to")).strip()
        auth = str(r.get("auth") or "").strip()
        if auth:
            return documented(auth, TRANSPORT), documented(auth, AUTHENTICATION)
        f = fields_of(elements.get(b, {}))
        check = f.get("auth check") or (f.get("auth") if typ(b) in ("endpoint", "api") else "")
        note = str(r.get("note") or "")
        return documented(note, TRANSPORT), documented(note if AUTHENTICATION.search(note) else (check or note), AUTHENTICATION)

    def guarded(a, r):
        return all(connection_controls(r))

    # Who may call what: an endpoint's auth names the roles its features need.
    actors = {fid: str(e.get("name") or "").strip() for fid, e in elements.items() if typ(fid) == "actor" and top(fid)}

    def names_role(auth, name):
        names = [name]
        extra = "|administrators?" if any(n.lower() == "admin" for n in names) else ""
        return documented(auth, re.compile(r"\b(?:(?:%s)(?:s|es)?%s)\b" % ("|".join(re.escape(n) for n in names), extra), re.I))

    for fid, e in elements.items():
        if typ(fid) != "endpoint":
            continue
        f = fields_of(e)
        auth = LINKS.sub(lambda m: m.group(1), f.get("auth", ""))
        public_auth = bool(re.search(r"\bno auth\b", auth, re.I) or re.fullmatch(r"none|unauthenticated", auth.strip(), re.I)) or documented(auth, PUBLIC_AUTH)
        method = (f.get("method") or str(e.get("name") or "").split(" ")[0]).upper()
        allowed = []
        for a, n in actors.items():
            remaining = auth
            for other in actors.values():
                if len(other) > len(n):
                    remaining = re.sub(r"\b%s(?:s|es)?\b" % re.escape(other), "", remaining, flags=re.I)
            if n and (names_role(remaining, n) or names_role(auth, a)):
                allowed.append(a)
        path_text = f.get("path") or " ".join(str(e.get("name") or "").split(" ")[1:])
        if auth and not public_auth and not allowed and not RULE.search(auth) and not documented(auth, AUTHENTICATION):
            finding(fid, "auth-missing:%s" % fid, "authorization is absent or not established by its auth description.")
        if auth and not allowed and public_auth and method in ("POST", "PUT", "PATCH", "DELETE") and not OPEN_BY_NATURE.search(path_text) and not OWN_GUARD.search(auth):
            finding(fid, "auth-public:%s" % fid, "%s changes data, and anyone may call it without signing in. Require sign-in, or keep it public with a rate limit and a captcha." % named(fid))
        if not allowed or RULE.search(auth):
            continue
        for ffid, feat in features.items():
            steps = feat.get("steps") if isinstance(feat.get("steps"), dict) else {}
            ends = {str(s.get(k)) for l in steps.values() if isinstance(l, list) for s in l if isinstance(s, dict) for k in ("from", "to")}
            if fid not in as_list(feat.get("touches")) and fid not in ends:
                continue
            # A feature for several roles may have each step taken by a different one: flagged only when none may call.
            mine = [a for a in as_list(feat.get("actors")) if a in actors]
            if mine and not any(a in allowed for a in mine):
                finding(fid, "role-denied:%s:%s" % (fid, ffid), "%s is for %s and goes through %s, but its auth (%s) lets none of them call it. Add the role that takes this step to its auth." % (ffid, ", ".join(actors[a] for a in mine), named(fid), auth))

    # Sign-in: every role says how it gets in; admins use MFA; apps go through the gateway.
    identity_ids = {fid for fid, e in elements.items() if top(fid) and (typ(fid) == "identity" or IDENTITY_WORDS.search("%s %s" % (e.get("name"), e.get("sub") or "")))}
    for a, name in actors.items():
        e = elements[a]
        f = fields_of(e)
        apps = [str(r.get("to")).strip() for x, r in rels if x == a and typ(str(r.get("to")).strip()) in APPS] + [x for x in linked(f.get("enters via", "")) if typ(x) in APPS]
        said = "; ".join([f.get(k, "") for k in ("enters via", "auth", "sign-in", "sign in", "login")] + [fields_of(elements[x]).get("auth", "") for x in apps])
        if OPEN.search(said):
            continue
        if not said.strip():
            finding(a, "signin-missing:%s" % a, "%s does not say how they sign in. Write it in the actor's enters via field or the app's auth field." % named(a))
        admin = ADMIN.search("%s %s" % (name, f.get("role", "")))
        identity_for_actor = set(linked(said)) | {str(r.get("to")).strip() for x, r in rels if x in apps}
        identity_text = "; ".join("; ".join(str(v) for v in fields_of(elements[fid]).values()) + "; " + elements[fid]["_body"] for fid in identity_for_actor & identity_ids)
        mfa_text = "%s; %s" % (said, e.get("sub") or "")
        mfa = documented(mfa_text, MFA) if MFA.search(mfa_text) else (admin and re.search(r"admin", identity_text, re.I) and documented(identity_text, MFA))
        if admin and not mfa:
            finding(a, "admin-no-mfa:%s" % a, "%s can change a lot, and their sign-in has no MFA. Require MFA and say so in enters via." % named(a))
        for x, r in rels:
            b = str(r.get("to")).strip()
            if x in apps and top(b) and typ(b) in CODE_PARTS and not connection_controls(r)[1]:
                finding(x, "bypass-gateway:%s" % (r.get("id") or "%s>%s" % (x, b)), "%s calls %s directly, so nothing in front of it checks the caller. Go through the gateway, or write the line's auth." % (named(x), named(b)))

    # The way in: an auth check, a rate limit, and a WAF when the internet reaches it.
    wafs = [fid for fid in elements if typ(fid) == "waf" and top(fid)]
    for g, e in elements.items():
        if typ(g) not in ENTRIES or not top(g):
            continue
        f = fields_of(e)
        routes = any(x == g for x, _ in rels)
        if typ(g) == "gateway" and routes and not documented(f.get("auth check") or f.get("auth") or "", AUTHENTICATION):
            finding(g, "no-auth-check:%s" % g, "the gateway does not say how it checks callers: write its auth check field.")
        if typ(g) == "gateway" and routes and not (f.get("rate limit") or f.get("rate limits") or f.get("throttling")) and not re.search(r"rate[- ]?limit|throttl", e["_body"], re.I):
            finding(g, "no-rate-limit:%s" % g, "the gateway has no rate limit field, so one caller can flood what is behind it.")
        if zone_of(g) != "edge" or not any(str(r.get("to")).strip() == g and zone_of(x) == "public" for x, r in rels):
            continue
        text = "%s %s %s" % (e.get("sub") or "", " ".join(f.values()), e["_body"])
        covered = documented(text, re.compile(r"\bwaf\b|firewall|ddos|front ?door|cloudflare|cloud armor|shield", re.I)) or any(
            any(x == w and str(r.get("to")).strip() == g for x, r in rels) or re.search(r"\b(all|every)\b|\b%s\b" % re.escape(str(e.get("name") or "")), fields_of(elements[w]).get("protects", ""), re.I)
            for w in wafs
        )
        if not covered:
            finding(g, "no-waf:%s" % g, "%s takes traffic from the internet with no firewall (WAF) in front. Add a waf symbol with a line to it, or name the protection in its fields." % named(g))

    # Trust zones: a line between zones says what protects it; data stays private.
    for a, r in rels:
        b = str(r.get("to")).strip()
        kind = str(r.get("kind") or "")
        za = zone_of(a)
        zb = zone_of(b) if b in elements else None
        if kind not in STRUCTURAL and za and zb and za != zb and not guarded(a, r):
            finding(a, "crossing:%s" % (r.get("id") or "%s>%s" % line(a, r)), "the line to %s goes from the %s zone to the %s zone, and nothing says what protects it. Write its auth (TLS, a token, mTLS, an API key)." % (named(b), za, zb))
        if za in ("public", "edge") and typ(b) in DB_LIKE:
            finding(a, "db-exposed:%s" % (r.get("id") or "%s>%s" % line(a, r)), "the line to %s reaches a database from the %s zone. Only the backend should talk to a database." % (named(b), za))
        if za in ("public", "edge") and typ(b) == "storage" and not str(r.get("auth") or "").strip():
            finding(a, "store-direct:%s" % (r.get("id") or "%s>%s" % line(a, r)), "the line to %s reaches file storage directly. Hand out short-lived signed URLs, and write that in its auth." % named(b))
    for fid in elements:
        if top(fid) and (typ(fid) in DATA_STORES or typ(fid) == "secrets") and zone_of(fid) in ("public", "edge"):
            finding(fid, "zone-exposed:%s" % fid, "%s is in the %s zone. Keep data and keys in the private zone." % (named(fid), zone_of(fid)))

    # Sensitive data: marked columns, hashed secrets, no card numbers, encrypted stores.
    holds = {}
    for fid, e in elements.items():
        if typ(fid) != "entity":
            continue
        db = str(e.get("parent") or "").strip()
        if typ(db) not in DATA_STORES:
            continue
        table = str(e.get("name") or "")
        unmarked = []
        for name, ctype, rules in fields_table(e["_body"]):
            words = rule_words(rules)
            marks = {m for m, spell in MARKS.items() if words & spell}
            holds.setdefault(db, set()).update(marks - {"encrypted"})
            where = "%s.%s" % (table, name)
            safe = documented("%s; %s; %s" % (name, ctype, rules), GUARDED)
            if "secret" in marks and not safe:
                finding(fid, "secret-column:%s.%s" % (fid, name), "%s is secret and stored as it is. Store a slow hash (Argon2id, bcrypt) or encrypt it, and say so in its rules." % where)
            if re.search(r"cvv|cvc", name, re.I) or ((("payment" in marks) or PAYMENT.search(name)) and re.search(r"card|^pan$", name, re.I) and not re.search(r"token", "%s %s" % (name, rules), re.I)):
                finding(fid, "payment-column:%s.%s" % (fid, name), "%s keeps card details. Keep cards only at the payment provider and store its token; never the CVV." % where)
            is_key = re.search(r"primary key|\bpk\b", rules, re.I) or FK_RULE.search(rules) or re.search(r"_id$", name, re.I)
            if not marks - {"encrypted"} and not is_key and (PAYMENT.search(name) or SECRET.search(name) or PERSONAL.search(name) or (re.match(r"^(name|display_name)$", name, re.I) and PERSONAL_TABLES.search(table))):
                unmarked.append(where)
        if unmarked:
            finding(fid, "data-unmarked:%s" % db, "%s look sensitive but are not marked personal, secret or payment in their rules." % ", ".join(unmarked))
    for db, kinds in holds.items():
        f = fields_of(elements[db])
        if kinds and not documented(next((f.get(k) for k in ("encryption", "encrypted", "encryption at rest", "at rest") if f.get(k)), ""), AT_REST, True):
            finding(db, "data-unencrypted:%s" % db, "%s holds %s data and does not say it is encrypted at rest. Add an encryption field." % (named(db), ", ".join(sorted(kinds))))

    # Keys: kept in a vault, rotated, and listed for every line that needs one.
    for s in secrets:
        i = str(s.get("id") or "a key")
        where = str(s.get("stored in") or "").strip()
        vault = where in elements and typ(where) == "secrets"
        managed = documented(where, re.compile(r"vault|\bkms\b|secrets? ?manager|secret store|parameter store|kubernetes secret|k8s secret|sealed|doppler|1password|\bhsm\b|platform secret|secret settings", re.I))
        if not where:
            finding("security.md", "secret-place:%s" % i, "key %s does not say where it is kept: a vault, or the platform's secret settings." % i)
        elif not vault and re.search(r"\bcode\b|source|\brepo|\bgit\b|hard[- ]?coded|in the app", where, re.I):
            finding("security.md", "secret-place:%s" % i, "key %s is kept in the code. Move it to a vault or the platform's secret settings." % i)
        elif not vault and not managed and re.search(r"config|appsettings|\.env\b|dotenv|yaml|json|properties|settings file|\bfile\b|\benv\b|environment", where, re.I):
            finding("security.md", "secret-place:%s" % i, "key %s is kept in %s. Keep it in a vault or the platform's secret settings." % (i, where))
        elif not vault and not managed:
            finding("security.md", "secret-place:%s" % i, "key %s has an unknown storage location (%s); review it." % (i, where))
        if not str(s.get("rotation") or "").strip():
            finding("security.md", "secret-rotation:%s" % i, "key %s does not say how often it is changed (rotation)." % i)
        if not as_list(s.get("used by")):
            finding("security.md", "secret-unused:%s" % i, "key %s is not used by any part (used by)." % i)
    needs = {}
    for a, r in rels:
        b = str(r.get("to")).strip()
        if top(a) and top(b) and typ(a) in CODE_PARTS and typ(b) in NEEDS_KEY and not connection_controls(r)[1] and not key_for(a, b):
            needs.setdefault(a, [])
            if b not in needs[a]:
                needs[a].append(b)
    for a, bs in needs.items():
        finding(a, "keys-missing:%s" % a, "it talks to %s, and no key or password for them is listed in security.md (for, used by, stored in)." % ", ".join(named(b) for b in bs))

    # Threats: all open severities, and the parts that matter have been looked at.
    for t in threats:
        if t.get("removed target"):
            finding("security.md", "threat-target:%s" % t.get("id"), "threat target %s was removed; preserve and reassign the record." % t.get("removed target"))
        if str(t.get("status") or "").strip().lower() == "accepted" and not str(t.get("acceptance reason", t.get("mitigation", "")) or "").strip():
            finding("security.md", "threat-acceptance:%s" % t.get("id"), "accepted threat needs a separate acceptance reason.")
        if str(t.get("status") or "open").strip().lower() == "open" :
            finding("security.md", "threat-open:%s" % t.get("id"), "threat %s is open: %s. Build what stops it, then mark it handled." % (t.get("id"), t.get("threat")))
    key_parts = [fid for fid in elements if top(fid) and (typ(fid) in ENTRIES or typ(fid) == "identity" or typ(fid) == "secrets" or (typ(fid) in DATA_STORES and holds.get(fid)) or ((typ(fid) in CODE_PARTS or typ(fid) in ("external", "enterprise")) and IDENTITY_WORDS.search("%s %s" % (elements[fid].get("name"), elements[fid].get("sub") or ""))))]
    bare = [fid for fid in key_parts if not any(t.get("target") == fid for t in threats)]
    if bare:
        finding("security.md", "threats-missing", "no threats are listed yet for %s. Add two to four real ones for each in security.md." % ", ".join(named(f) for f in bare))


def check_meta(meta):
    for key, what in (
        ("description", "who uses it and what for"),
        ("kind", "the kind of system, e.g. Web app or E-commerce"),
        ("size", "how big it is: Small (one team), Medium (a few teams) or Large (many teams), with its users. Until it says, it is planned and checked as small"),
        ("stack", "the main technologies"),
    ):
        if not str(meta.get(key) or "").strip():
            warn("planner.json", "no %s: %s." % (key, what))


def check_features(features, elements, lines):
    for fid, f in features.items():
        path = f["_path"]
        if not re.match(r"^FEAT-\d{3,}$", fid):
            warn(path, "feature ids look like FEAT-001.")
        if not path.startswith("features/"):
            warn(path, "features belong in the features/ folder.")
        if not str(f.get("name") or "").strip():
            err(path, "no name.")
        if f.get("status") not in STATUSES:
            err(path, "status must be one of: %s." % ", ".join(STATUSES))
        if f.get("priority") not in PRIORITIES:
            err(path, "priority must be one of: %s." % ", ".join(PRIORITIES))
        for key in ("touches", "actors"):
            refs = f.get(key) or []
            if not isinstance(refs, list):
                err(path, "%s must be a list of IDs." % key)
                continue
            for ref in refs:
                if str(ref) not in elements:
                    err(path, "%s lists %s, which does not exist." % (key, ref))
        if not f.get("touches"):
            warn(path, "touches is empty, so nothing lights up on the diagram.")
        steps = f.get("steps") or {}
        if not isinstance(steps, dict):
            err(path, "steps must be grouped under the ID of the service they are inside.")
            steps = {}
        for owner, items in steps.items():
            owner = str(owner)
            if owner not in elements:
                err(path, "steps are listed under %s, which does not exist." % owner)
                continue
            if not isinstance(items, list):
                err(path, "the steps under %s must be a list." % owner)
                continue
            for n, s in enumerate(items, 1):
                if not isinstance(s, dict):
                    err(path, "step %d under %s needs from, to and text keys." % (n, owner))
                    continue
                stray_keys(path, s, STEP_KEYS, "Step %d under %s" % (n, owner))
                a, b = s.get("from"), s.get("to")
                if not str(s.get("text") or "").strip():
                    warn(path, "step %d under %s has no text." % (n, owner))
                if (a is None) != (b is None):
                    err(path, "step %d under %s needs both from and to, or neither." % (n, owner))
                    continue
                if a is None:
                    continue
                a, b = str(a), str(b)
                missing = [x for x in (a, b) if x not in elements]
                if missing:
                    err(path, "step %d under %s uses %s, which does not exist." % (n, owner, ", ".join(missing)))
                elif (a, b) not in lines:
                    err(path, "step %d under %s follows a line from %s to %s that does not exist. Add it to %s's relations." % (n, owner, a, b, a))
        body = f["_body"]
        if "## Story" not in body:
            warn(path, "no '## Story' section.")
        if "## Acceptance criteria" not in body:
            warn(path, "no '## Acceptance criteria' section.")
        elif not re.search(r"^- \[[ xX]\] \S", body, re.M):
            warn(path, "no criteria as '- [ ] ...' lines.")


scenarios = {}


def check_phases(meta, features):
    """The phases in planner.json, in order, and each feature in one of them."""
    raw = meta.get("phases") if isinstance(meta, dict) else None
    if raw is None:
        for fid, f in features.items():
            if str(f.get("phase") or "").strip():
                warn(f["_path"], "phase is set, but planner.json lists no phases: add them there, in order.")
        return
    if not isinstance(raw, list):
        err("planner.json", "phases must be a list of phases, in order, each with id, name, goal and release.")
        return
    ids = []
    for n, ph in enumerate(raw, 1):
        if not isinstance(ph, dict):
            err("planner.json", "phase %d must be an object with id, name, goal and release." % n)
            continue
        pid = str(ph.get("id") or "").strip()
        if not re.match(r"^PH-\d+$", pid):
            warn("planner.json", "phase %d: ids look like PH-1." % n)
        if pid in ids:
            err("planner.json", "phase id %s is used twice." % pid)
        ids.append(pid)
        if not str(ph.get("name") or "").strip():
            warn("planner.json", "phase %s has no name, such as MVP." % (pid or n))
        if not str(ph.get("goal") or "").strip():
            warn("planner.json", "phase %s has no goal: what it delivers, and why it comes then." % (pid or n))
        if not isinstance(ph.get("release"), bool):
            warn("planner.json", "phase %s: release should be true (people get it at its end) or false." % (pid or n))
    index = {pid: i for i, pid in enumerate(ids)}
    count = {pid: 0 for pid in ids}
    loose = []
    for fid, f in features.items():
        ref = str(f.get("phase") or "").strip()
        if not ref:
            loose.append(fid)
        elif ref not in index:
            err(f["_path"], "phase %s is not one of the phases in planner.json (%s)." % (ref, ", ".join(ids)))
        else:
            count[ref] += 1
    if loose:
        warn("planner.json", "%d feature(s) are in no phase (%s): give each a phase." % (len(loose), ", ".join(sorted(loose)[:5])))
    for pid in ids:
        if pid and not count[pid]:
            warn("planner.json", "phase %s has no features." % pid)
    # In a scenario, a feature cannot ship before one it follows.
    def at(fid):
        return index.get(str((features.get(str(fid)) or {}).get("phase") or "").strip(), -1)
    for sid, s in scenarios.items():
        refs = [str(r) for r in (s.get("features") or []) if str(r) in features]
        for j, fid in enumerate(refs):
            kj = at(fid)
            if kj < 0:
                continue
            for before in refs[:j]:
                if at(before) > kj:
                    warn(s["_path"], "%s is in an earlier phase than %s, which comes before it in this scenario." % (fid, before))
                    break
    # A release gives people at least one whole business scenario.
    if scenarios:
        done_by = []
        for sid, s in scenarios.items():
            ks = [at(r) for r in (s.get("features") or []) if str(r) in features]
            if ks and min(ks) >= 0:
                done_by.append(max(ks))
        for i, ph in enumerate(raw):
            if isinstance(ph, dict) and ph.get("release") is True and count.get(str(ph.get("id") or "").strip()) and not any(k <= i for k in done_by):
                warn("planner.json", "phase %s is a release, but no business scenario is complete by its end." % ph.get("id"))


def check_scenarios(features):
    for sid, s in scenarios.items():
        path = s["_path"]
        if not re.match(r"^SCN-\d{3,}$", sid):
            warn(path, "scenario ids look like SCN-001.")
        if not path.startswith("scenarios/"):
            warn(path, "business scenarios belong in the scenarios/ folder.")
        if not str(s.get("name") or "").strip():
            err(path, "no name.")
        refs = s.get("features") or []
        if not isinstance(refs, list):
            err(path, "features must be a list of feature IDs, in the order they happen.")
            refs = []
        if not refs:
            warn(path, "features is empty: list the features that make this scenario happen, in order.")
        for ref in refs:
            if str(ref) not in features:
                err(path, "features lists %s, which is not a feature." % ref)
        if len(set(map(str, refs))) != len(refs):
            warn(path, "a feature is listed twice.")
        body = s["_body"]
        if "## Goal" not in body:
            warn(path, "no '## Goal' section saying what the business needs to happen.")
        if "## Outcomes" not in body:
            warn(path, "no '## Outcomes' section with results to measure or check.")


def main():
    if len(sys.argv) != 2 or not os.path.isdir(sys.argv[1]):
        print(__doc__.strip())
        sys.exit(2)
    root = sys.argv[1]
    meta = {}
    pj = os.path.join(root, "planner.json")
    if not os.path.isfile(pj):
        err("planner.json", "missing. Point this script at the folder that holds planner.json.")
    else:
        try:
            with open(pj, encoding="utf-8-sig") as fh:
                meta = json.load(fh)
            if meta.get("format") != "nex6one-planner":
                err("planner.json", 'format must be "nex6one-planner".')
            if meta.get("version") != SPEC["formatVersion"]:
                warn("planner.json", "version is %r; this skill writes version %d." % (meta.get("version"), SPEC["formatVersion"]))
            check_meta(meta)
        except Exception as e:
            err("planner.json", "not valid JSON (%s)." % e)
    elements, features, groups, canvases, security = read_files(root)
    tm = os.path.join(root, "threat-model.json")
    model = {}
    if os.path.isfile(tm):
        try:
            with open(tm, encoding="utf-8") as fh:
                model = json.load(fh)
            TM_IDS.update(str(x.get("id")) for key in ("shapes", "flows") for x in (model.get(key) or []) if isinstance(x, dict) and x.get("id"))
        except (ValueError, OSError, AttributeError) as e:
            err("threat-model.json", "not valid JSON (%s). It is the app's threat model diagram: keep it exactly as it came." % e)
    lines = check_elements(elements, groups)
    check_flows(elements, lines)
    check_tables(elements)
    check_features(features, elements, lines)
    check_scenarios(features)
    check_phases(meta, features)
    check_gaps(elements, features, lines)
    check_practical(elements, size_level(meta) if isinstance(meta, dict) else None)
    check_security(elements, features, security, groups)
    # Diagram visibility does not remove an architecture target from review scope.
    if not isinstance(model, dict):
        model = {}
    exclusions = model.get("outOfScope", {})
    hidden = model.get("hidden", [])
    if not isinstance(exclusions, dict):
        err("threat-model.json", "outOfScope must be an object mapping targets to reasons.")
        exclusions = {}
    if not isinstance(hidden, list):
        err("threat-model.json", "hidden must be a list of target IDs.")
        hidden = []
    for fid in hidden:
        if fid not in exclusions:
            warn("threat-model.json", "[security model-coverage:%s] hidden target still needs review; restore it or explicitly exclude it with a reason." % fid)
    for fid, why in exclusions.items():
        if not str(why or "").strip():
            warn("threat-model.json", "[security model-scope:%s] scope exclusion needs a reason." % fid)
    targets = [fid for fid, e in elements.items() if not e.get("parent") and TYPES.get(str(e.get("type")), {}).get("threatKind") and fid not in hidden and fid not in exclusions]
    if not targets and not model.get("shapes"):
        warn("threat-model.json", "[security model-unassessed] no visible architecture targets in scope; the threat review is not assessed.")
    for line in errors + warnings:
        print(line)
    summary = "%d symbols, %d lines, %d features, %d business scenario%s, %d diagrams" % (len(elements), len(lines), len(features), len(scenarios), "" if len(scenarios) == 1 else "s", len(canvases))
    if notes:
        summary += ", %d note%s of the team's (not plan files)" % (len(notes), "" if len(notes) == 1 else "s")
    built = [str(e.get("build") or "planned").strip().lower() for e in elements.values() if str(e.get("type")) not in NOT_BUILT]
    added = [fid for fid, x in list(elements.items()) + list(features.items()) if x.get("unplanned") is True]
    if any(b != "planned" for b in built) or added:
        summary += "; built: %d of %d parts done, %d being built, %d added while building" % (built.count("done"), len(built), built.count("building"), len(added))
    if errors:
        print("\n%d error(s), %d warning(s). %s. Fix the errors and run this again." % (len(errors), len(warnings), summary))
        sys.exit(1)
    print("\nOK: %s%s." % (summary, ", %d warning(s)" % len(warnings) if warnings else ""))


if __name__ == "__main__":
    main()
