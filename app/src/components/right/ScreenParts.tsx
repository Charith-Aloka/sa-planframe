import { componentsOf, screenParts, usedIn } from "../../model/screens";
import type { PlanElement } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { ElLink } from "./common";

/** For a screen: the components it is built from. For a component: where it is used, and the components inside it. */
export function ScreenParts({ el }: { el: PlanElement }) {
  const project = useStore((s) => s.project);
  const { addToScreen, takeOffScreen } = useStore.getState();
  const editing = useEditing();
  const isScreen = el.type === "screen";
  const parts = componentsOf(project, el.id);
  const users = isScreen ? [] : usedIn(project, el.id);
  // Components of the same app that are not on it yet, and would not put it inside itself.
  const choices = project.elements.filter(
    (c) =>
      c.type === "uicomponent" && c.parent === el.parent && c.id !== el.id && !parts.some((x) => x.id === c.id) && !screenParts(project, c.id).some((x) => x.el.id === el.id),
  );

  return (
    <section className="block links screen-parts">
      {!isScreen && (
        <>
          <h5>Used on ({users.length})</h5>
          {users.length ? (
            <ul>
              {users.map((u) => (
                <li key={u.id}>
                  <Icon name={u.type} size={12} /> <ElLink id={u.id} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-text">No screen uses it yet.</p>
          )}
        </>
      )}
      <h5>
        {isScreen ? "On this screen" : "Components inside it"} ({parts.length})
      </h5>
      {parts.length ? (
        <ul>
          {parts.map((c) => {
            const others = usedIn(project, c.id).filter((u) => u.id !== el.id);
            return (
              <li key={c.id} className="member">
                <Icon name="uicomponent" size={12} /> <ElLink id={c.id} />
                {others.length > 0 && <span className="k">also on {others.map((o) => o.name).join(", ")}</span>}
                <button type="button" className="icon-btn edit-only" title={`Take it off ${el.name}. The component stays.`} aria-label={`Take ${c.name} off ${el.name}`} onClick={() => takeOffScreen(el.id, c.id)}>
                  <Icon name="x" size={12} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted-text">{isScreen ? (editing ? "No components yet. Put the main parts of the page on it: forms, tables, lists." : "No components yet.") : "None."}</p>
      )}
      <select
        className="add-to edit-only"
        value=""
        aria-label={isScreen ? "Put a component on this screen" : "Put a component in it"}
        onChange={(e) => {
          const v = e.target.value;
          if (v) addToScreen(el.id, v === "new" ? undefined : v);
        }}
      >
        <option value="">{isScreen ? "Put a component on it…" : "Put a component in it…"}</option>
        <option value="new">New component</option>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({c.id})
          </option>
        ))}
      </select>
    </section>
  );
}
