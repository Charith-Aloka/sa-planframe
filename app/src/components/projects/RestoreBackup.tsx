import { useRef, useState } from 'react';
import { unzipRecovery } from '../ai/zip';
import { canUseFolders, folderNames, pickFolder, readSaveJournal, restoreSaveJournal, writeFiles, type SaveJournal } from '../../storage/folder';
import type { PlanFiles } from '../../model/files';

/** Restore to an empty chosen folder; the current project stays open throughout. */
export function RestoreBackup() {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<PlanFiles | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [journal, setJournal] = useState<{ dir: FileSystemDirectoryHandle; data: SaveJournal } | null>(null);
  const reviewSave = async () => {
    setBusy(true); setJournal(null);
    try { const dir = await pickFolder(); if (dir) { const data = await readSaveJournal(dir); setJournal({ dir, data }); setMessage(`${dir.name}: undo the last save affecting ${Object.keys(data.before).length} files. Newer external edits will be kept and block recovery.`); } }
    catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const restoreSave = async () => {
    if (!journal) return;
    setBusy(true);
    try { await restoreSaveJournal(journal.dir, journal.data); setJournal(null); setMessage('The previous file versions were restored. Reopen the project folder to review them.'); }
    catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const read = async (file?: File) => {
    if (!file) return;
    setBusy(true); setFiles(null); setMessage('Reading backup…');
    try {
      if (file.size > 256_000_000) throw new Error('Backup exceeds 256 MB. Extract it with a ZIP tool.');
      const result = unzipRecovery(new Uint8Array(await file.arrayBuffer()));
      setFiles(result); setMessage(`${Object.keys(result).length} files ready. Choose an empty folder to restore them.`);
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  const restore = async () => {
    if (!files || busy) return;
    setBusy(true);
    try {
      const dir = await pickFolder();
      if (!dir) return;
      if ((await folderNames(dir)).length) throw new Error('Choose an empty folder. Existing files will not be replaced.');
      await writeFiles(dir, files, {});
      setFiles(null); setMessage(`Restored to ${dir.name}. Use Open project folder to open it. Unsaved drafts are preserved under .recovery/drafts.`);
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  return <div className="settings-note">
    <input ref={input} type="file" accept=".zip" hidden onChange={e => void read(e.target.files?.[0])} />
    <button type="button" className="btn ghost" disabled={busy || !canUseFolders()} onClick={() => input.current?.click()}>Restore recovery backup…</button>
    {files && <button type="button" className="btn primary" disabled={busy} onClick={() => void restore()}>Choose empty restore folder…</button>}
    <button type="button" className="btn ghost" disabled={busy || !canUseFolders()} onClick={() => void reviewSave()}>Recover previous folder save…</button>
    {journal && <button type="button" className="btn primary" disabled={busy} onClick={() => void restoreSave()}>Restore reviewed previous versions</button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
