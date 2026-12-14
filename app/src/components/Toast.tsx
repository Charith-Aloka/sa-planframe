import { useEffect, useState } from "react";
import { useStore } from "../store/useStore";

export function Toast() {
  const toast = useStore((s) => s.toast);
  const undo = useStore((s) => s.undo);
  const [shownId, setShownId] = useState<number | null>(null);

  useEffect(() => {
    if (!toast) return;
    setShownId(toast.id);
    const timer = setTimeout(() => setShownId(null), toast.undo ? 6000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast || shownId !== toast.id) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.undo && (
        <button
          type="button"
          onClick={() => {
            setShownId(null);
            undo();
          }}
        >
          Undo
        </button>
      )}
    </div>
  );
}
