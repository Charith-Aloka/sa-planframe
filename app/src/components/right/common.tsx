import { useEffect, type RefObject } from "react";
import type { Tone } from "../../model/catalog";
import { elementById } from "../../model/paths";
import { findFrame, nameOf } from "../../model/queries";
import { useStore } from "../../store/useStore";
import { Icon, type IconName } from "../Icon";

/** Clickable name of an element, feature or relation target. */
export function ElLink({ id }: { id: string }) {
  const project = useStore((s) => s.project);
  const select = useStore((s) => s.inspect);
  if (!elementById(project, id) && findFrame(project, id)) return <span>{nameOf(project, id)}</span>;
  return (
    <button type="button" className="wl" onClick={() => select(id)}>
      {nameOf(project, id)}
    </button>
  );
}

export function FileHead({ tone, icon, label, id }: { tone: Tone; icon: IconName; label: string; id: string }) {
  return (
    <div className="fh">
      <span className={`chip tone-${tone}`}>
        <Icon name={icon} size={12} />
        {label}
      </span>
      <span className="fid">{id}</span>
    </div>
  );
}

/** Uses the shared content-aware confirmation; confirmed changes can be undone. */
export function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="btn danger-outline edit-only" onClick={onClick}>
      <Icon name="trash" size={13} />
      {label}
      <kbd>Del</kbd>
    </button>
  );
}

/** Shortcut hint: "Ctrl" on Windows and Linux, "⌘" on macOS. */
export const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";

let handledNameFocus = 0;

/** Focus and select the name field once, right after a new element or feature is created. */
export function useNameFocus(ref: RefObject<HTMLInputElement | null>) {
  const request = useStore((s) => s.nameFocus);
  useEffect(() => {
    if (request <= handledNameFocus) return;
    if (!ref.current) return;
    handledNameFocus = request;
    ref.current.focus();
    ref.current.select();
  }, [request, ref]);
}
