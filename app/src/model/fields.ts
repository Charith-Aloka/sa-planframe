// The fields a symbol has: from where it sits, and from what the plan needs of it. Where it sits gives its type's
// fields (or the ones its type has inside the symbol it is in) and, inside a symbol split into modules, a module
// field. What the plan needs adds the fields the app reads once they apply: the tables an adapter maps, why an extra
// part is there, how a store of sensitive data is encrypted. The right panel shows them all, locked, empty until
// written, so a plan drawn by hand gets the same structure as one an AI writes from the skill.

import { fieldsFor, insideType } from "./catalog";
import { isDataStore, tablesOf } from "./data";
import { practicalNotes } from "./practical";
import { encryptionKey, encryptionOf, marksOf } from "./security";
import type { ElementType, PlanElement, Project } from "./types";

const filled = (e: PlanElement, key: string) => e.props.some(([k, v]) => k.trim().toLowerCase() === key && v.trim());

/** Symbols whose parts always say which module they are in: an app server's parts, a database's tables (their area). */
const MODULE_OWNERS = new Set<ElementType>(["server", "database", "nosql"]);

/**
 * Whether the parts inside a symbol each say which module they are in: always inside an app server or a database;
 * inside another symbol once it is split into modules, when it lists its modules, has module symbols inside, or a
 * part inside names its module (as the Layers view groups them).
 */
export function modulesOf(p: Pick<Project, "elements">, ownerId: string): "always" | "split" | null {
  const owner = p.elements.find((e) => e.id === ownerId);
  if (!owner) return null;
  if (MODULE_OWNERS.has(owner.type)) return "always";
  const split = filled(owner, "modules") || p.elements.some((e) => e.parent === ownerId && (e.type === "module" || filled(e, "module")));
  return split ? "split" : null;
}

/** The fields a symbol has from where it sits; new symbols, templates and copies start with these. */
export function fieldsHere(p: Pick<Project, "elements">, el: Pick<PlanElement, "type" | "parent">): string[] {
  const own = fieldsFor(el.type, insideType(p, el));
  return el.parent && el.type !== "module" && !own.includes("module") && modulesOf(p, el.parent) ? ["module", ...own] : own;
}

/** A field the plan needs of a symbol beyond the ones from where it sits, and what needs it. */
export type Need = { field: string; why: string };

const TABLE_STORES = new Set<ElementType>(["database", "nosql", "warehouse"]);
/** A response that is a list (as the plan checks read it), and a path that takes money. */
const LIST = /\[|\bitems\b|\blist\b|\barray\b/i;
const PAYMENT = /pay|charge|checkout|refund|invoice|billing|subscri|purchase/i;

// The parts that look like more than the project's size needs, worked out once per version of the project.
const extras = new WeakMap<Project, Set<string>>();
const extraIds = (p: Project) => {
  let ids = extras.get(p);
  if (!ids) extras.set(p, (ids = new Set(practicalNotes(p).map((n) => n.id))));
  return ids;
};

/** The fields the plan needs of a symbol once they apply: each stays while it applies or has a value. */
export function needsOf(p: Project, el: PlanElement): Need[] {
  const out: Need[] = [];
  const target = (id: string) => p.elements.find((e) => e.id === id);
  // An adapter that reaches a database names the tables it reads and writes.
  const reachesTables = p.relations.some((r) => {
    const to = r.from === el.id ? target(r.to) : undefined;
    return !!to && (TABLE_STORES.has(to.type) || to.type === "entity");
  });
  if (el.type === "adapter" && (reachesTables || filled(el, "maps"))) {
    out.push({ field: "maps", why: "It reaches a database, so it names the tables it reads and writes (orders, order_items): a use case's Data view and the check that each table has one owner read them." });
  }
  // A part beyond what the size needs says what needs it.
  if (!el.parent && (filled(el, "why") || extraIds(p).has(el.id))) {
    out.push({ field: "why", why: "It looks like more than this project's size needs (see What to fix in the AI section). Say what needs it, or merge it into another; once it says why, the app stops asking." });
  }
  // An endpoint that answers with a list says how it is paged; one that takes a payment, how a retry is not paid twice.
  if (el.type === "endpoint") {
    const v = (k: string) => el.props.find(([key]) => key.trim().toLowerCase() === k)?.[1].trim() ?? "";
    const method = (v("method") || el.name.split(" ")[0]).toUpperCase();
    if ((method === "GET" && LIST.test(v("response"))) || v("paging")) {
      out.push({ field: "paging", why: "It answers with a list, so it says how the list is paged: without it one call can return every row." });
    }
    if ((["POST", "PUT", "PATCH"].includes(method) && PAYMENT.test(`${el.name} ${v("path")}`)) || v("idempotency")) {
      out.push({ field: "idempotency", why: "It takes money, so a call sent twice (a retry, a double click) must not charge twice: say how a repeat is known." });
    }
  }
  // A store of personal, secret or payment data says how it is encrypted at rest.
  if (!el.parent && isDataStore(el.type) && (encryptionOf(el) || tablesOf(p, el.id).some((t) => t.columns.some((c) => marksOf(c).length)))) {
    out.push({ field: encryptionKey(el), why: "It holds personal, secret or payment data, so it says how that is encrypted at rest." });
  }
  const here = fieldsHere(p, el).map((f) => f.toLowerCase());
  return out.filter((n) => !here.includes(n.field.toLowerCase()));
}

/** Every field a symbol has, in order: the ones from where it sits, then the ones the plan needs of it. */
export const fieldsOf = (p: Project, el: PlanElement) => [...fieldsHere(p, el), ...needsOf(p, el).map((n) => n.field)];
