import type { Project } from "./types";

export type FolderConflict = { path: string; local: unknown; disk: unknown };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const stable = (v: unknown): unknown => Array.isArray(v) ? v.map(stable) : object(v)
  ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, stable(v[k])])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

/** Three-way folder synchronization is independent of AI. Merge independent fields; ask only for overlapping edits. */
export function mergeFolderProjects(base: Project | null, local: Project, disk: Project, useDisk: string[] = []): { project: Project; conflicts: FolderConflict[] } {
  const conflicts: FolderConflict[] = [];
  const merge = (b: unknown, l: unknown, d: unknown, path: string): unknown => {
    const equal = (a: unknown, z: unknown) => typeof a === "string" && typeof z === "string" && /\.(body|story|goal)$/.test(path) ? a.trim() === z.trim() : same(a, z);
    if (equal(l, d) || equal(d, b)) return structuredClone(l);
    if (equal(l, b)) return structuredClone(d);
    if (object(l) && object(d) && (object(b) || b === undefined)) {
      const before = object(b) ? b : {};
      return Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(l), ...Object.keys(d)])].flatMap((k) => {
        const value = merge(before[k], l[k], d[k], path ? `${path}.${k}` : k);
        return value === undefined ? [] : [[k, value]];
      }));
    }
    if (Array.isArray(l) && Array.isArray(d) && (Array.isArray(b) || b === undefined) && !/(^|\.)(phases|flow|criteria|outcomes)$/.test(path)) {
      const before = Array.isArray(b) ? b : [];
      const key = (item: unknown): string | null => object(item) && typeof item.id === "string" ? item.id
        : path.endsWith(".props") && Array.isArray(item) && typeof item[0] === "string" ? item[0] : null;
      const lists = [before, l, d];
      if (lists.every((items) => items.every((item) => key(item) !== null) && new Set(items.map(key)).size === items.length)) {
        const maps = lists.map((items) => new Map(items.map((item) => [key(item)!, item])));
        return [...new Set([...maps[1].keys(), ...maps[2].keys(), ...maps[0].keys()])].flatMap((id) => {
          const value = merge(maps[0].get(id), maps[1].get(id), maps[2].get(id), `${path}[${id}]`);
          return value === undefined ? [] : [value];
        });
      }
    }
    conflicts.push({ path, local: l, disk: d });
    return structuredClone(useDisk.includes(path) ? d : l);
  };
  return { project: merge(base ?? undefined, local, disk, "") as Project, conflicts };
}
