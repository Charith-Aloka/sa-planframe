import { useEffect, useRef } from "react";
import { useStore } from "../../store/useStore";

/** Keep project dialogs on screen while an operation runs, and contain keyboard focus during editing. */
export function useProjectDialog(close: () => void, blocked: boolean) {
  const panel = useRef<HTMLDivElement>(null);
  const latest = useRef({ close, blocked });
  latest.current = { close, blocked };
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    const keys = (event: KeyboardEvent) => {
      if (useStore.getState().pendingDelete) return;
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation();
        if (!latest.current.blocked) latest.current.close();
      } else if (event.key === "Tab") {
        const controls = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]') ?? [])].filter((el) => el.getClientRects().length);
        const first = controls[0], last = controls.at(-1);
        if (!first) { event.preventDefault(); panel.current?.focus(); return; }
        if ((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
          event.preventDefault(); (event.shiftKey ? last : first)?.focus();
        }
      }
    };
    document.addEventListener("keydown", keys, true);
    return () => {
      document.removeEventListener("keydown", keys, true);
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return panel;
}
