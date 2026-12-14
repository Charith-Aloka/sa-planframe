import { useRef } from "react";
import { nameOf } from "../../model/queries";
import type { Frame } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { DeleteButton, ElLink, FileHead, useNameFocus } from "./common";

export function GroupFile({ frame }: { frame: Frame }) {
  const project = useStore((s) => s.project);
  const a = useStore.getState();
  const editing = useEditing();
  const nameRef = useRef<HTMLInputElement>(null);
  useNameFocus(nameRef);
  const members = frame.members ?? [];
  const relations = project.relations.filter((r) => r.from === frame.id || r.to === frame.id);

  return (
    <div className="fileview">
      <FileHead tone="gate" icon="group" label="Group" id={frame.id} />
      <input ref={nameRef} className="ftitle" value={frame.label ?? ""} readOnly={!editing} placeholder="Group name" onChange={(e) => a.updateFrame(frame.id, { label: e.target.value })} aria-label="Group name" />
      <ul className="tips edit-only">
        <li>Position the box, then choose Group everything inside to add its symbols.</li>
        <li>Moving or resizing the box, or dragging symbols, does not change membership.</li>
        <li>Drag the title bar to move the box and its grouped symbols.</li>
        <li>Lines can end at the group, such as "CDN serves Frontends".</li>
      </ul>

      <section className="block links">
        <h5>In this group ({members.length})</h5>
        {editing && <button type="button" className="btn soft" onClick={() => a.groupContents(frame.id)}>Group everything inside</button>}
        {members.length ? (
          <ul>
            {members.map((id) => (
              <li key={id} className="member">
                <ElLink id={id} />
                <button type="button" className="icon-btn edit-only" title="Take out of the group" aria-label={`Take ${nameOf(project, id)} out of the group`} onClick={() => a.removeFromGroup(frame.id, id)}>
                  <Icon name="x" size={12} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted-text">No grouped symbols. Place symbols fully inside, then choose Group everything inside.</p>
        )}
        {editing && members.length > 0 && <button type="button" className="btn ghost" onClick={() => a.clearGroup(frame.id)}>Ungroup all symbols</button>}
        {relations.length > 0 && (
          <>
            <h5>Lines</h5>
            <ul>
              {relations.map((r) => (
                <li key={r.id}>
                  {r.to === frame.id ? <ElLink id={r.from} /> : <span>{frame.label}</span>}{" "}
                  <button type="button" className="k-btn" onClick={() => a.select(r.id)}>{r.kind} →</button>{" "}
                  {r.to === frame.id ? <span>{frame.label}</span> : <ElLink id={r.to} />}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <p className="muted-text">Groups belong to this view and are saved in its .canvas file. The symbols stay separate files.</p>
      <section className="block actions">
        <DeleteButton label="Delete box (symbols stay)" onClick={() => a.askDeleteGroup(frame.id)} />
      </section>
    </div>
  );
}
