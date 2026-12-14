import { TYPES } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { DeleteButton, ElLink, FileHead, MOD } from "./common";

/** Shown when several symbols are selected on the canvas. */
export function MultiFile({ ids }: { ids: string[] }) {
  const project = useStore((s) => s.project);
  const a = useStore.getState();
  return (
    <div className="fileview">
      <FileHead tone="gate" icon="grid" label="Selection" id={`${ids.length} symbols`} />
      <h3 className="ftitle static">{ids.length} symbols selected</h3>
      <ul className="sel-list">
        {ids.map((id) => {
          const el = elementById(project, id);
          if (!el) return null;
          return (
            <li key={id} className={`tone-${TYPES[el.type].tone}`}>
              <Icon name={el.type} size={14} />
              <ElLink id={id} />
              <span className="k">{TYPES[el.type].label}</span>
            </li>
          );
        })}
      </ul>
      <section className="block actions">
        <button type="button" className="btn soft edit-only" onClick={a.groupSelection}>
          <Icon name="group" size={13} /> Put in a box <kbd>{MOD} G</kbd>
        </button>
        <button type="button" className="btn ghost edit-only" onClick={a.duplicateSelection}>
          Duplicate <kbd>{MOD} D</kbd>
        </button>
        <button type="button" className="btn ghost" onClick={a.copySelection}>
          Copy <kbd>{MOD} C</kbd>
        </button>
        <DeleteButton label="Delete all" onClick={a.askDelete} />
      </section>
      <p className="muted-text edit-only">Drag one of them to move them all. Arrow keys move them 10 px, or 1 px with Shift.</p>
    </div>
  );
}
