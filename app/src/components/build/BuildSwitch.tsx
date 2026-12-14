import { BUILD_STATES, buildOf, type BuildCount } from "../../model/build";
import type { PlanElement } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";

/** Planned, Building or Done for a part, as three small buttons. Clicking the one that is on does nothing. */
export function BuildSwitch({ el, small = false }: { el: PlanElement; small?: boolean }) {
  const editing = useEditing();
  const now = buildOf(el);
  return (
    <span className={`bs${small ? " small" : ""}`} role="radiogroup" aria-label={`How far ${el.name} is built`}>
      {BUILD_STATES.map((b) => (
        <button
          key={b.id}
          type="button"
          role="radio"
          aria-checked={now === b.id}
          className={`bs-${b.id}${now === b.id ? " on" : ""}`}
          title={b.says}
          disabled={!editing && now !== b.id}
          onClick={() => now !== b.id && useStore.getState().setBuild([el.id], b.id)}
        >
          {b.id === "done" && now === "done" && <Icon name="check" size={11} />}
          {b.label}
        </button>
      ))}
    </span>
  );
}

/** How much of something is built: a thin bar in three colors, and the count. */
export function BuildBar({ c, label = true }: { c: BuildCount; label?: boolean }) {
  const pct = (n: number) => (c.total ? (n / c.total) * 100 : 0);
  return (
    <span className="bbar-wrap" title={`${c.done} built, ${c.building} being built, ${c.planned} not built yet`}>
      <span className="bbar" aria-hidden="true">
        <i className="b-done" style={{ width: `${pct(c.done)}%` }} />
        <i className="b-building" style={{ width: `${pct(c.building)}%` }} />
      </span>
      {label && (
        <span className="bbar-n">
          {c.done}/{c.total}
        </span>
      )}
    </span>
  );
}
