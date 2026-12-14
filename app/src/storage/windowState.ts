// The window's recovery copy. Kept separate from the project store so reporting a storage failure cannot cause
// another persistence write. A failed write keeps its latest snapshot in memory for Retry.
import { create } from "zustand";
import type { PersistStorage, StorageValue } from "zustand/middleware";

export const useWindowSave = create<{ error: string | null }>(() => ({ error: null }));
export const useRecoveryQuarantine = create<{ raw: string | null; key: string | null }>(() => ({ raw: null, key: null }));
export function discardQuarantinedRecovery() {
  const { key } = useRecoveryQuarantine.getState();
  try { if (key) { localStorage.removeItem(`${key}/quarantine`); localStorage.removeItem(key); } }
  catch { useWindowSave.setState({ error: 'Storage is unavailable. The preserved recovery is still kept; download it and retry.' }); return; }
  useRecoveryQuarantine.setState({ raw: null, key: null });
  useWindowSave.setState({ error: null });
  flushCurrent();
}
let flushCurrent = () => true;
let pendingCurrent = () => false;

/** Retry the latest pending snapshot now. True means the window's copy is saved. */
export const flushWindowState = () => flushCurrent();
/** A snapshot that could be lost if another project replaced this window's current project. */
export const hasPendingWindowState = () => pendingCurrent();

export function lazyStorage<S>(validate?: (value: unknown) => boolean): PersistStorage<S> {
  let pending: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wrote = false;
  const flush = () => {
    clearTimeout(timer);
    if (useRecoveryQuarantine.getState().raw !== null) return false;
    if (!pending) return !useWindowSave.getState().error;
    try {
      localStorage.setItem(pending.name, JSON.stringify(pending.value));
      pending = null;
      useWindowSave.setState({ error: null });
      return true;
    } catch {
      useWindowSave.setState({ error: "This window could not save its recovery copy. Keep it open and save to a folder or download a backup." });
      return false;
    }
  };
  flushCurrent = flush;
  pendingCurrent = () => pending !== null;
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  }
  return {
    getItem: (name) => {
      if (pending?.name === name) return pending.value;
      let text: string | null = null;
      try {
        const quarantined = localStorage.getItem(`${name}/quarantine`);
        if (quarantined !== null) {
          useRecoveryQuarantine.setState({ raw: quarantined, key: name });
          useWindowSave.setState({ error: 'A damaged recovery copy is preserved. Download it before discarding it. Saving this window is paused.' });
          return null;
        }
        text = localStorage.getItem(name);
        if (!text) return null;
        const value: unknown = JSON.parse(text);
        if (validate && !validate(value)) throw new Error('Invalid recovery structure');
        return value as StorageValue<S>;
      } catch {
        if (text !== null) {
          useRecoveryQuarantine.setState({ raw: text, key: name });
          try { localStorage.setItem(`${name}/quarantine`, text); } catch { /* Original key stays untouched while saving is blocked. */ }
        }
        useWindowSave.setState({ error: "The saved window copy could not be opened. Open your project folder or a backup before making changes." });
        return null;
      }
    },
    setItem: (name, value) => {
      pending = { name, value };
      clearTimeout(timer);
      if (!wrote) {
        wrote = true;
        flush();
        return;
      }
      timer = setTimeout(flush, 120);
    },
    removeItem: (name) => {
      if (useRecoveryQuarantine.getState().raw !== null) return;
      if (pending?.name === name) pending = null;
      localStorage.removeItem(name);
    },
  };
}
