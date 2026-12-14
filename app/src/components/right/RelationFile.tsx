import { RELATION_KINDS } from "../../model/catalog";
import { crossings, guardOf } from "../../model/security";
import type { Relation } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { DeleteButton, ElLink, FileHead } from "./common";

export function RelationFile({ r }: { r: Relation }) {
  const a = useStore.getState();
  const editing = useEditing();
  const project = useStore((s) => s.project);
  const guard = guardOf(project, r);
  const crossing = crossings(project).some((c) => c.rel.id === r.id);
  const kinds = RELATION_KINDS.includes(r.kind) ? RELATION_KINDS : [r.kind, ...RELATION_KINDS];
  return (
    <div className="fileview">
      <FileHead tone="gate" icon="relation" label="Relation" id={r.id} />
      <p className="rel-line">
        <ElLink id={r.from} /> <b>{r.kind}</b> <ElLink id={r.to} />
      </p>
      <section className="props" aria-label="Relation">
        <div className="prop">
          <span className="pk static">kind</span>
          <select className="pv" value={r.kind} disabled={!editing} onChange={(e) => a.updateRelation(r.id, { kind: e.target.value })} aria-label="Kind">
            {kinds.map((k) => <option key={k}>{k}</option>)}
          </select>
        </div>
        <div className="prop">
          <span className="pk static">note</span>
          <input className="pv" value={r.note ?? ""} readOnly={!editing} placeholder={editing ? r.kind === "then" ? "Branch label, e.g. Yes, No, Approved" : "e.g. topic names, protocol, route" : ""} onChange={(e) => a.updateRelation(r.id, { note: e.target.value })} aria-label="Note" />
        </div>
        {/* What protects the line is security: written in the Security section, shown here. */}
        <div className="prop sec-prop">
          <span className="pk static">protection plan</span>
          <span className="sec-val" aria-label="Protection plan" title={guard.from && guard.from !== "line" ? "Read from the target's authentication check or the line's note; implementation not verified" : "Design description; implementation not verified"}>
            {guard.text || <i>{crossing ? "nothing written, and it crosses into another zone" : "nothing written"}</i>}
          </span>
          <button type="button" className="icon-btn" title={`${editing ? "Edit" : "See"} in Security`} aria-label="Edit protected by in Security" onClick={() => a.openSecurity("zones", r.id)}>
            <Icon name="shield" size={13} />
          </button>
        </div>
        <label className="prop">
          <span className="pk static">async</span>
          <span className="pv static">
            <input type="checkbox" checked={!!r.async} disabled={!editing} onChange={(e) => a.updateRelation(r.id, { async: e.target.checked })} /> Event or message (drawn dashed)
          </span>
        </label>
      </section>
      <p className="muted-text">Stored in the frontmatter of the element the line starts from. The export turns it into a sentence for the AI.</p>
      <section className="block actions">
        <DeleteButton label="Delete line" onClick={() => a.askDeleteRelation(r.id)} />
      </section>
    </div>
  );
}
