import { useEffect, useRef } from "react";
import { useStore } from "../store/useStore";
import { Icon, type IconName } from "./Icon";
import { MOD } from "./right/common";

/** A piece of what would be deleted, short enough for one line of the question. */
export const short = (text: string, max = 90) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** The lines written in some notes: not empty bullets, empty numbered steps or table rules. */
export const writtenLines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^([-*+]|\d+\.)$/.test(l) && !/^\|?[\s|:-]*\|?$/.test(l))
    .map((l) => short(l.replace(/^([-*+]|\d+\.)\s+/, "")));

/** Asks before deleting something that has content, or before Arrange moves everything. Enter does it, Esc cancels. */
export function ConfirmDelete() {
  const pending = useStore((s) => s.pendingDelete);
  const { confirmDelete, cancelDelete } = useStore.getState();
  const deleteButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pending) return;
    const previous = document.activeElement as HTMLElement | null;
    deleteButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancelDelete();
      } else if (e.key === "Tab") {
        const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])");
        const first = buttons?.[0], last = buttons?.[buttons.length - 1];
        if (first && last && ((!e.shiftKey && document.activeElement === last) || (e.shiftKey && document.activeElement === first))) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (previous?.isConnected) previous.focus();
    };
  }, [pending, confirmDelete, cancelDelete]);

  if (!pending) return null;
  const shown = pending.details.slice(0, 8);
  const icon = (pending.icon ?? "trash") as IconName;
  const more = pending.details.length - shown.length;

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && cancelDelete()}>
      <div ref={dialog} className={pending.safe ? "dialog confirm safe" : "dialog confirm"} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body">
        <header>
          <h2 id="confirm-title">
            <Icon name={icon} size={18} /> {pending.title}
          </h2>
        </header>
        <div id="confirm-body" className="confirm-body">
          <p>{pending.intro}</p>
          <ul>
            {shown.map((d, index) => (
              <li key={index}>{d}</li>
            ))}
            {more > 0 && <li className="muted-text">and {more} more</li>}
          </ul>
          <p className="muted-text">{pending.note ?? `You can undo this afterwards with ${MOD}+Z.`}</p>
        </div>
        <footer>
          <button type="button" className="btn ghost" onClick={cancelDelete}>
            Cancel <kbd>Esc</kbd>
          </button>
          <button ref={deleteButton} type="button" className={pending.safe ? "btn primary" : "btn danger-solid"} onClick={confirmDelete}>
            <Icon name={icon} size={13} /> {pending.confirm ?? "Delete"} <kbd>Enter</kbd>
          </button>
        </footer>
      </div>
    </div>
  );
}
