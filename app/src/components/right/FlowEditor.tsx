import { TYPES } from "../../model/catalog";
import { layerIndex, layersOf } from "../../model/layers";
import { elementById } from "../../model/paths";
import { derivedFlow, flowCandidates } from "../../model/sequence";
import type { FlowStep, PlanElement } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { short } from "../ConfirmDelete";

/** A step without an empty end or failure text. */
function tidy(s: FlowStep): FlowStep {
  return { ...(s.from ? { from: s.from } : {}), ...(s.to ? { to: s.to } : {}), text: s.text, ...(s.fail ? { fail: s.fail } : {}) };
}

/** The steps of a use case's flow, in order: from which part to which, what happens, and what if it fails. */
export function FlowEditor({ uc }: { uc: PlanElement }) {
  const project = useStore((s) => s.project);
  const open = useStore((s) => s.useCase === uc.id);
  const editing = useEditing();
  const { setFlow, openUseCase } = useStore.getState();
  const flow = uc.flow ?? [];
  const set = (next: FlowStep[]) => setFlow(uc.id, next.map(tidy));
  const update = (k: number, patch: Partial<FlowStep>) => set(flow.map((s, i) => (i === k ? { ...s, ...patch } : s)));
  const move = (k: number, by: number) => {
    const next = [...flow];
    const [s] = next.splice(k, 1);
    next.splice(k + by, 0, s);
    set(next);
  };

  // Callers first, then the service's parts layer by layer, then what it uses.
  const service = uc.parent ? elementById(project, uc.parent) : undefined;
  const layers = service ? layersOf(service.type) : null;
  const rank = (e: PlanElement) => (e.parent !== uc.parent ? (project.relations.some((r) => r.from === e.id && elementById(project, r.to)?.parent === uc.parent) ? -1 : 9) : layers ? layerIndex(layers, e.type) : 1);
  const present = new Set(flow.flatMap((st) => [st.from, st.to]).filter(Boolean));
  const candidates = [...new Map([...flowCandidates(project, uc), ...project.elements.filter((e) => present.has(e.id))].map((e) => [e.id, e])).values()].sort((a, b) => rank(a) - rank(b));
  const options = (
    <>
      <option value="">Note on the use case</option>
      {candidates.map((e) => (
        <option key={e.id} value={e.id}>
          {e.name} · {TYPES[e.type].label.toLowerCase()}
        </option>
      ))}
    </>
  );

  return (
    <section className="block flow-block">
      <div className="block-head">
        <h5>Flow</h5>
        {!open && (
          <button type="button" className="btn small ghost" onClick={() => openUseCase(uc.id)}>
            <Icon name="sequence" size={12} /> See it as a sequence
          </button>
        )}
      </div>
      {flow.length === 0 ? (
        <>
          <p className="muted-text">
            No written flow: its sequence is built from the lines around it.
            {editing && " Write one to set the order, add what happens at each step and what happens when a step fails."}
          </p>
          <div className="actions edit-only">
            <button type="button" className="btn small soft" onClick={() => set(derivedFlow(project, uc))}>
              Start from the lines
            </button>
            <button type="button" className="btn small ghost" onClick={() => set([{ text: "" }])}>
              <Icon name="plus" size={12} /> Empty step
            </button>
          </div>
        </>
      ) : (
        <>
          <ol className="flow-steps">
            {flow.map((s, k) => (
              <li key={k}>
                <span className="n">{k + 1}</span>
                <div className="flow-body">
                  <div className="flow-ends">
                    <select value={s.from ?? ""} disabled={!editing} onChange={(e) => update(k, { from: e.target.value || undefined })} aria-label={`Step ${k + 1} starts at`}>
                      {options}
                    </select>
                    <Icon name="caret" size={12} className="flow-to" />
                    <select value={s.to ?? ""} disabled={!editing} onChange={(e) => update(k, { to: e.target.value || undefined })} aria-label={`Step ${k + 1} goes to`}>
                      {options}
                    </select>
                  </div>
                  <input className="crit-text" value={s.text} readOnly={!editing} placeholder="What happens" onChange={(e) => update(k, { text: e.target.value })} aria-label={`Step ${k + 1}`} />
                  {(editing || s.fail) && (
                    <input className="crit-text flow-fail" value={s.fail ?? ""} readOnly={!editing} placeholder="If it fails… (optional)" onChange={(e) => update(k, { fail: e.target.value })} aria-label={`If step ${k + 1} fails`} />
                  )}
                </div>
                <span className="step-tools edit-only">
                  <button type="button" className="icon-btn" aria-label="Move up" disabled={k === 0} onClick={() => move(k, -1)}>
                    <Icon name="up" size={12} />
                  </button>
                  <button type="button" className="icon-btn" aria-label="Move down" disabled={k === flow.length - 1} onClick={() => move(k, 1)}>
                    <Icon name="down" size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Remove step"
                    onClick={() =>
                      useStore.getState().askFirst({
                        title: `Remove step ${k + 1}?`,
                        intro: "It says:",
                        details: [s.from && `From: ${elementById(project, s.from)?.name ?? s.from}`, s.to && `To: ${elementById(project, s.to)?.name ?? s.to}`, s.text.trim() && short(s.text), s.fail?.trim() && `If it fails: ${short(s.fail)}`].filter((x): x is string => !!x),
                        confirm: "Remove",
                        run: () => set(flow.filter((_, i) => i !== k)),
                      })
                    }
                  >
                    <Icon name="x" size={12} />
                  </button>
                </span>
              </li>
            ))}
          </ol>
          <button type="button" className="link-btn edit-only" onClick={() => set([...flow, { text: "" }])}>
            <Icon name="plus" size={12} /> Add step
          </button>
          <p className="muted-text edit-only">A step between two parts with no line between them adds that line. A step back along a line is drawn as the answer.</p>
        </>
      )}
    </section>
  );
}
