import { useEffect, useRef, useState, type KeyboardEvent } from "react";

/** Shared keyboard and dismissal behavior for the header's project, save, view and export menus. */
export function useDropdown() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const startAtEnd = useRef(false);

  useEffect(() => {
    if (!open) return;
    const items = () => [...(root.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? [])].filter((el) => el.getClientRects().length);
    const options = items();
    (startAtEnd.current ? options.at(-1) : options[0])?.focus();
    if (!options.length) root.current?.querySelector<HTMLElement>('[role="dialog"]')?.focus();
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const keys = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        setOpen(false); trigger.current?.focus();
      } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
        const typing = (e.target as HTMLElement)?.closest("input, textarea, [contenteditable=true]");
        if (typing && (e.key === "Home" || e.key === "End")) return;
        const list = items().filter((item) => !typing || !!(typing.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING));
        if (!list.length) { e.stopPropagation(); return; }
        e.preventDefault(); e.stopPropagation();
        const at = list.indexOf(document.activeElement as HTMLButtonElement);
        const index = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : at < 0 ? e.key === "ArrowUp" ? list.length - 1 : 0 : (at + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length;
        list[index].focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", keys, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", keys, true);
    };
  }, [open]);

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault(); e.stopPropagation();
    startAtEnd.current = e.key === "ArrowUp";
    setOpen(true);
  };
  const toggle = () => { startAtEnd.current = false; setOpen((was) => !was); };
  return { open, setOpen, root, trigger, toggle, onTriggerKeyDown };
}
