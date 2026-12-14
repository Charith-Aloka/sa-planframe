// A feature as a sequence: who talks to whom, in order. Built from what the plan already holds:
// the lines between the symbols the feature goes through, and its numbered steps inside services.
// The result is plain data, drawn by the Sequence view and written as Mermaid in the AI context.

import { ASYNC_KINDS, KIND_TEXT } from "./catalog";
import { elementById } from "./paths";
import { noteBullets } from "./api";
import type { ElementType, Feature, FlowStep, PlanElement, Project, Relation } from "./types";

export type SeqParticipant = { id: string; name: string; type: ElementType; group?: string };

export type SeqRow =
  | {
      kind: "msg"; n: number; from: string; to: string; text: string; sub: string; async: boolean;
      relation?: string;
      /** The service whose inside this step runs in, and its step number there. */
      frame?: string; step?: number;
      /** An answer going back along a line drawn the other way, drawn dashed. */
      reply?: boolean;
    }
  | {
      kind: "note"; text: string; frame: string; step: number;
      /** Lifelines the note spans; by default the frame's group. */
      over?: string[];
      /** What happens when the step before goes wrong. */
      fail?: boolean;
    };

/** A stretch of rows that runs inside one service. */
export type SeqFrame = { owner: string; name: string; first: number; last: number };

export type Sequence = {
  participants: SeqParticipant[];
  /** Participants that sit inside one service, shown under its name. */
  groups: { owner: string; name: string; ids: string[] }[];
  rows: SeqRow[];
  frames: SeqFrame[];
};

const isAsync = (r: Relation) => !!r.async || ASYNC_KINDS.has(r.kind);
const kindText = (r: Relation) => KIND_TEXT[r.kind] ?? r.kind;

/**
 * Walk the feature's path from its first symbol, following lines to the next symbols it touches, in the order
 * `touches` lists them. Where the path enters a service that has steps, the steps take the place of the single line.
 */
export function featureSequence(p: Project, f: Feature): Sequence {
  const touches = f.touches.filter((id) => elementById(p, id));
  const order = new Map(touches.map((id, i) => [id, i]));
  const rows: SeqRow[] = [];
  const frames: SeqFrame[] = [];
  const doneLines = new Set<string>();
  const visited = new Set<string>();
  const expanded = new Set<string>();
  const reachedInside = new Map<string, Set<string>>();
  let n = 0;

  const expand = (owner: string) => {
    if (expanded.has(owner)) return;
    expanded.add(owner);
    const first = rows.length;
    const reached = new Set<string>();
    (f.steps[owner] ?? []).forEach((s, k) => {
      if (s.from && s.to && elementById(p, s.from) && elementById(p, s.to)) {
        const r = p.relations.find((x) => x.from === s.from && x.to === s.to);
        rows.push({
          kind: "msg", n: ++n, from: s.from, to: s.to, text: s.text || (r ? kindText(r) : ""), sub: r ? r.kind : "",
          async: !!r && isAsync(r), ...(r ? { relation: r.id } : {}), frame: owner, step: k + 1,
        });
        reached.add(s.from).add(s.to);
      } else if (s.text.trim()) rows.push({ kind: "note", text: s.text, frame: owner, step: k + 1 });
    });
    reachedInside.set(owner, reached);
    if (rows.length > first) frames.push({ owner, name: elementById(p, owner)?.name ?? owner, first, last: rows.length - 1 });
  };

  const visit = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    const outs = p.relations.filter((r) => r.from === id && order.has(r.to)).sort((a, b) => (order.get(a.to) as number) - (order.get(b.to) as number));
    for (const r of outs) {
      if (doneLines.has(r.id)) continue;
      doneLines.add(r.id);
      // Already shown by the steps inside this service (its adapter wrote to the database, say).
      if (!reachedInside.get(id)?.has(r.to)) {
        if (f.steps[r.to]?.length) expand(r.to);
        else rows.push({ kind: "msg", n: ++n, from: r.from, to: r.to, text: kindText(r), sub: r.note ?? "", async: isAsync(r), relation: r.id });
      }
      visit(r.to);
    }
  };

  for (const t of touches) visit(t);
  for (const owner of Object.keys(f.steps)) if (elementById(p, owner)) expand(owner);

  // Lifelines in order of first appearance; the parts of one service stay together under its name.
  const seen: string[] = [];
  const note = (id: string) => !seen.includes(id) && seen.push(id);
  for (const r of rows) {
    if (r.kind === "msg") {
      note(r.from);
      note(r.to);
    } else if (!rows.some((x) => x.kind === "msg" && x.frame === r.frame)) note(r.frame);
  }
  const slotOf = (id: string) => {
    const el = elementById(p, id);
    return el?.parent && expanded.has(el.parent) ? el.parent : id;
  };
  const slots: string[] = [];
  for (const id of seen) if (!slots.includes(slotOf(id))) slots.push(slotOf(id));
  const participants: SeqParticipant[] = [];
  const groups: Sequence["groups"] = [];
  for (const slot of slots) {
    const members = seen.filter((id) => slotOf(id) === slot);
    // The owner's own lifeline, if it appears, comes first in its group.
    members.sort((a, b) => Number(b === slot) - Number(a === slot));
    const inside = members.filter((id) => id !== slot);
    for (const id of members) {
      const el = elementById(p, id);
      if (el) participants.push({ id, name: el.name, type: el.type, ...(inside.length ? { group: slot } : {}) });
    }
    if (inside.length) groups.push({ owner: slot, name: elementById(p, slot)?.name ?? slot, ids: members });
  }
  return { participants, groups, rows, frames };
}

/**
 * A use case's flow when none is written: who calls it, its "## Steps" notes, then the lines it follows out
 * to its adapters and on to the databases, queues and outside systems they use, and the answer back.
 */
export function derivedFlow(p: Project, uc: PlanElement): FlowStep[] {
  const steps: FlowStep[] = [];
  const from = (id: string) => p.relations.filter((r) => r.to === id && elementById(p, r.from));
  const entry = from(uc.id).find((r) => elementById(p, r.from)?.type === "endpoint");
  const endpoint = entry ? elementById(p, entry.from) : undefined;
  const caller = endpoint ? from(endpoint.id)[0] : undefined;
  const field = (el: PlanElement, k: string) => el.props.find(([key]) => key.toLowerCase() === k)?.[1].trim() ?? "";
  if (endpoint && caller) steps.push({ from: caller.from, to: endpoint.id, text: [endpoint.name, field(endpoint, "request")].filter(Boolean).join(": ") });
  if (endpoint) steps.push({ from: endpoint.id, to: uc.id, text: `${uc.name}()` });
  else for (const r of from(uc.id)) steps.push({ from: r.from, to: uc.id, text: r.note || (KIND_TEXT[r.kind] ?? r.kind) });
  for (const line of noteBullets(uc.body, "Steps")) steps.push({ text: line });
  const done = new Set<string>();
  const follow = (id: string, depth: number) => {
    for (const r of p.relations.filter((x) => x.from === id)) {
      if (done.has(r.id) || !elementById(p, r.to)) continue;
      done.add(r.id);
      steps.push({ from: r.from, to: r.to, text: r.note || (KIND_TEXT[r.kind] ?? r.kind) });
      const next = elementById(p, r.to);
      if (depth < 1 && next?.parent === uc.parent) follow(r.to, depth + 1);
    }
  };
  follow(uc.id, 0);
  const answer = endpoint ? field(endpoint, "response") : "";
  if (endpoint && caller && answer) steps.push({ from: endpoint.id, to: caller.from, text: answer });
  return steps;
}

/** A use case's flow as a sequence: its written flow, or one built from the lines around it. */
export function useCaseSequence(p: Project, uc: PlanElement): Sequence & { derived: boolean } {
  const derived = !uc.flow?.length;
  const flow = derived ? derivedFlow(p, uc) : (uc.flow as FlowStep[]);
  const rows: SeqRow[] = [];
  let n = 0;
  flow.forEach((s, k) => {
    const a = s.from ? elementById(p, s.from) : undefined;
    const b = s.to ? elementById(p, s.to) : undefined;
    if (a && b) {
      const r = p.relations.find((x) => x.from === a.id && x.to === b.id);
      const back = !r && p.relations.some((x) => x.from === b.id && x.to === a.id);
      rows.push({
        kind: "msg", n: ++n, from: a.id, to: b.id, text: s.text || (r ? kindText(r) : ""), sub: r ? r.kind : back ? "reply" : "",
        async: !!r && isAsync(r), ...(r ? { relation: r.id } : {}), step: k + 1, ...(back ? { reply: true } : {}),
      });
      if (s.fail?.trim()) rows.push({ kind: "note", text: s.fail, frame: uc.id, step: k + 1, over: [a.id, b.id], fail: true });
    } else {
      if (s.text.trim()) rows.push({ kind: "note", text: s.text, frame: uc.id, step: k + 1, over: [uc.id] });
      if (s.fail?.trim()) rows.push({ kind: "note", text: s.fail, frame: uc.id, step: k + 1, over: [uc.id], fail: true });
    }
  });
  // Lifelines by first appearance, the use case always among them; parts of its service under the service's name.
  const seen: string[] = [];
  const add = (id: string) => !seen.includes(id) && elementById(p, id) && seen.push(id);
  for (const r of rows) r.kind === "msg" ? (add(r.from), add(r.to)) : r.over?.forEach(add);
  add(uc.id);
  const service = uc.parent;
  const inside = seen.filter((id) => service && elementById(p, id)?.parent === service);
  const firstInside = seen.findIndex((id) => inside.includes(id));
  const order = inside.length ? [...seen.slice(0, firstInside).filter((id) => !inside.includes(id)), ...inside, ...seen.slice(firstInside).filter((id) => !inside.includes(id))] : seen;
  const participants: SeqParticipant[] = order.map((id) => {
    const el = elementById(p, id) as PlanElement;
    return { id, name: el.name, type: el.type, ...(inside.includes(id) && service ? { group: service } : {}) };
  });
  const groups = inside.length && service ? [{ owner: service, name: elementById(p, service)?.name ?? service, ids: inside }] : [];
  return { participants, groups, rows, frames: [], derived };
}

/** Symbols a use case's flow can go between: its service's parts, what they connect to, and what calls in. */
export function flowCandidates(p: Project, uc: PlanElement): PlanElement[] {
  const service = uc.parent;
  const parts = p.elements.filter((e) => service && e.parent === service);
  const ids = new Set([uc.id, ...parts.map((e) => e.id)]);
  for (const r of p.relations) {
    if (ids.has(r.from) || r.from === service) ids.add(r.to);
    if (ids.has(r.to) || r.to === service) ids.add(r.from);
  }
  if (service) ids.delete(service);
  return p.elements.filter((e) => ids.has(e.id));
}

const mm = (id: string) => id.replace(/[^A-Za-z0-9]/g, "");
const mmText = (s: string) => s.replace(/[;#\n]/g, ",").trim();

/** The sequence as a Mermaid sequenceDiagram, for the AI context. */
export function sequenceMermaid(seq: Sequence): string {
  const L = ["sequenceDiagram", "  autonumber"];
  const grouped = new Set(seq.groups.flatMap((g) => g.ids));
  for (const pp of seq.participants) {
    const g = seq.groups.find((x) => x.ids[0] === pp.id);
    if (g) {
      // "transparent" first, so a name that starts with a color word is not read as a color.
      L.push(`  box transparent ${mmText(g.name)}`);
      for (const id of g.ids) {
        const q = seq.participants.find((x) => x.id === id);
        if (q) L.push(`    participant ${mm(q.id)} as ${mmText(q.name)}`);
      }
      L.push("  end");
    } else if (!grouped.has(pp.id)) L.push(`  participant ${mm(pp.id)} as ${mmText(pp.name)}`);
  }
  for (const r of seq.rows) {
    if (r.kind === "msg") {
      // A step says what happens; a plain line reads as its kind, plus its note.
      const label = r.step !== undefined ? mmText(r.text) || r.sub : [mmText(r.text), mmText(r.sub)].filter(Boolean).join(" - ");
      L.push(`  ${mm(r.from)}${r.reply ? "-->>" : r.async ? "-)" : "->>"}${mm(r.to)}: ${label}`);
    } else if (r.over?.length) {
      const ends = [...new Set([mm(r.over[0]), mm(r.over[r.over.length - 1])])];
      L.push(`  Note over ${ends.join(",")}: ${r.fail ? "If it fails: " : ""}${mmText(r.text)}`);
    }
    else {
      const g = seq.groups.find((x) => x.owner === r.frame);
      const ends = g ? [...new Set([mm(g.ids[0]), mm(g.ids[g.ids.length - 1])])] : [mm(r.frame)];
      const over = ends.join(",");
      L.push(`  Note over ${over}: ${mmText(r.text)}`);
    }
  }
  return L.join("\n");
}
