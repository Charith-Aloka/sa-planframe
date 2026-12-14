import { useId, useState, type ReactNode } from 'react';
import { version } from '../../package.json';
import { PANEL_DEFAULTS, PANEL_LIMITS, useStore, type ThemeChoice } from '../store/useStore';
import { canUseFolders } from '../storage/folder';
import { reconnect, saveManually, useSave } from '../storage/projects';
import { useWindowSave } from '../storage/windowState';
import { Icon, type IconName } from './Icon';
import { RestoreBackup } from './projects/RestoreBackup';
import { downloadRecoveryBackup } from './projects/StorageWarning';
import { SHORTCUT_GROUPS } from './Shortcuts';

const SECTIONS = [
  { id: 'appearance', label: 'Appearance', icon: 'sun', description: 'Make yourself at home.', terms: 'theme light dark system color display' },
  { id: 'workspace', label: 'Canvas & workspace', icon: 'canvas', description: 'Set up your space for planning.', terms: 'snap grid minimap map explorer names notes markdown source panels sidebar width file view' },
  { id: 'ai', label: 'AI features', icon: 'sparkle', description: 'Choose how AI fits into your workflow.', terms: 'chat agent prompts enable disable' },
  { id: 'storage', label: 'Storage & recovery', icon: 'folder', description: 'Save, back up and restore your projects.', terms: 'save folder local device backup zip restore download permission' },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard', description: 'A quicker way around your workspace.', terms: SHORTCUT_GROUPS.flatMap(g => g.rows.flat()).join(' ') },
  { id: 'about', label: 'About', icon: 'info', description: 'Your workspace for planning software.', terms: 'sa planframe version desktop browser' },
] as const;
type Section = typeof SECTIONS[number]['id'];

function SettingRow({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <div className="setting-row"><div><h3>{title}</h3><p>{description}</p></div><div className="setting-control">{children}</div></div>;
}

function Toggle({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return <div className="setting-row"><div><label className="setting-title" htmlFor={id}>{label}</label><p id={`${id}-description`}>{description}</p></div>
    <input id={id} className="setting-toggle" type="checkbox" role="switch" aria-describedby={`${id}-description`} checked={checked} onChange={e => onChange(e.target.checked)} />
  </div>;
}

function Appearance() {
  const theme = useStore(s => s.theme);
  const choices: { id: ThemeChoice; name: string; icon: IconName; note: string }[] = [
    { id: 'light', name: 'Light', icon: 'sun', note: 'A bright, clear workspace' },
    { id: 'dark', name: 'Dark', icon: 'moon', note: 'Easy on the eyes after hours' },
    { id: 'system', name: 'System', icon: 'monitor', note: 'Follow your device appearance' },
  ];
  return <div className="settings-card"><div className="settings-card-intro"><h3>Color theme</h3><p>Choose the look of your workspace. System follows your device automatically.</p></div>
    <fieldset className="settings-themes"><legend className="visually-hidden">Color theme</legend>{choices.map(choice => <label key={choice.id} className={`settings-theme${theme === choice.id ? ' selected' : ''}`}>
      <input type="radio" name="settings-theme" value={choice.id} checked={theme === choice.id} onChange={() => useStore.getState().setTheme(choice.id)} />
      <span className={`theme-preview preview-${choice.id}`} aria-hidden="true"><span className="preview-bar" /><span className="preview-side" /><span className="preview-node first" /><span className="preview-connector" /><span className="preview-node second" /></span>
      <span className="settings-theme-name"><Icon name={choice.icon} size={15} />{choice.name}<Icon name="check" size={14} /></span><small>{choice.note}</small>
    </label>)}</fieldset>
  </div>;
}

function Workspace() {
  const snap = useStore(s => s.snap);
  const minimap = useStore(s => s.minimap);
  const treeNames = useStore(s => s.treeNames);
  const notesRaw = useStore(s => s.notesRaw);
  const rightOpen = useStore(s => s.rightOpen);
  const leftWidth = useStore(s => s.leftWidth);
  const rightWidth = useStore(s => s.rightWidth);
  const s = useStore.getState();
  return <>
    <div className="settings-card"><div className="settings-card-label">Diagram</div>
      <Toggle label="Snap to grid" description="Align boxes to the grid as you move them on the canvas." checked={snap} onChange={s.setSnap} />
      <Toggle label="Show minimap" description="Keep a small map of the diagram visible while you navigate." checked={minimap} onChange={s.setMinimap} />
    </div>
    <div className="settings-card"><div className="settings-card-label">Files & notes</div>
      <Toggle label="Friendly file names" description="Show readable names in Explorer instead of file paths." checked={treeNames} onChange={s.setTreeNames} />
      <Toggle label="Edit notes as Markdown source" description="Use plain Markdown for notes in the file view." checked={notesRaw} onChange={s.setNotesRaw} />
      <Toggle label="Show file view" description="Open the details panel beside the diagram." checked={rightOpen} onChange={s.setRightOpen} />
    </div>
    <div className="settings-card"><div className="settings-card-label">Panel sizes</div>
      {(['left', 'right'] as const).map(side => <SettingRow key={side} title={side === 'left' ? 'Sidebar width' : 'File view width'} description={side === 'left' ? 'The project navigation panel.' : 'The diagram’s details panel.'}>
        <label className="settings-range"><span className="visually-hidden">{side === 'left' ? 'Sidebar width' : 'File view width'}</span><input type="range" min={PANEL_LIMITS[side][0]} max={PANEL_LIMITS[side][1]} value={side === 'left' ? leftWidth : rightWidth} onChange={e => s.setPanelWidth(side, Number(e.target.value))} /><output>{side === 'left' ? leftWidth : rightWidth} px</output></label>
      </SettingRow>)}
      <div className="settings-card-footer"><button type="button" className="btn ghost small" onClick={() => { s.setPanelWidth('left', PANEL_DEFAULTS.left); s.setPanelWidth('right', PANEL_DEFAULTS.right); }}>Reset panel sizes</button></div>
    </div>
  </>;
}

function AiSettings() {
  const enabled = useStore(s => s.aiTools);
  return <>
    <div className="settings-card"><Toggle label="Enable AI features" description="Show the AI section and prompts for AI chats and coding agents." checked={enabled} onChange={useStore.getState().setAiTools} /></div>
    <div className="settings-explainer"><Icon name="sparkle" size={22} /><div><h3>Your tools, your workflow</h3><p>Prepare project context for your AI chat, or connect a coding agent through files in your project folder. You choose what to share with those tools.</p><p>Drawing, features, security and build tracking are available with AI features turned on or off.</p></div></div>
  </>;
}

function Storage() {
  const source = useStore(s => s.source);
  const dirty = useStore(s => s.dirty);
  const save = useSave();
  const windowError = useWindowSave(s => s.error);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const folders = canUseFolders();
  const saveText = !source ? 'This project is kept in this app’s local recovery storage.' : save.state === 'saved' ? (dirty ? 'Changes are waiting to be saved.' : 'Project files are up to date.') : save.state === 'error' ? save.text : save.state === 'reconnect' ? save.text ?? 'Folder permission is needed to continue saving.' : save.state === 'saving' ? 'Saving project files…' : save.state === 'connecting' ? 'Connecting to the folder…' : 'Waiting for a folder connection.';
  const run = async (action: () => void | Promise<void>) => {
    setBusy(true); setMessage('');
    try { await action(); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  };
  return <>
    <div className="settings-card"><div className="settings-card-intro"><h3>Project storage</h3><p>Changes save automatically while you work.</p></div>
      <div className="settings-storage-location"><Icon name={source ? 'folder' : 'monitor'} size={24} /><div><strong>{source?.folder ?? 'Stored on this device'}</strong><p>{saveText}</p></div></div>
      {windowError && <p className="settings-message error" role="alert">{windowError}</p>}
      {save.state === 'saved' && save.warning && <p className="settings-message" role="status">{save.warning}</p>}
      <div className="settings-card-footer">
        <button type="button" className="btn ghost" disabled={!folders || busy} onClick={() => useStore.getState().setProjectDialog('save')}><Icon name="folder" size={15} />{source ? 'Save a copy to a folder' : 'Save to a folder'}</button>
        {source && <button type="button" className="btn ghost" disabled={busy || save.state === 'saving' || save.state === 'connecting'} onClick={() => void run(() => save.state === 'reconnect' ? reconnect(true) : saveManually())}>{save.state === 'reconnect' ? 'Allow folder access' : 'Save now'}</button>}
      </div>
    </div>
    <div className="settings-card"><SettingRow title="Download a recovery backup" description="Keep a ZIP copy of the current plan, project notes and unsaved Markdown drafts."><button type="button" className="btn ghost" disabled={busy} onClick={() => void run(() => { downloadRecoveryBackup(); setMessage('Recovery backup prepared for download.'); })}><Icon name="download" size={15} />Download backup</button></SettingRow>
      <div className="settings-card-intro settings-restore"><h3>Restore & recover</h3><p>Restore a recovery ZIP into an empty folder, or review the previous versions from a folder’s last save.</p><RestoreBackup /></div>
    </div>
    {!folders && <p className="settings-message">Physical folder access is unavailable in this runtime. You can still download a recovery backup.</p>}
    {message && <p className="settings-message" role="status">{message}</p>}
    <p className="settings-footnote"><Icon name="info" size={14} />Keep a separate backup before clearing this app’s browser or device data.</p>
  </>;
}

function KeyboardSettings() {
  return <div className="settings-card settings-shortcuts">{SHORTCUT_GROUPS.map(group => <section key={group.title}><h3>{group.title}</h3><dl>{group.rows.map(([label, keys]) => <div key={label}><dt>{label}</dt><dd><kbd>{keys}</kbd></dd></div>)}</dl></section>)}</div>;
}

function About() {
  return <div className="settings-card"><div className="settings-about"><span className="settings-app-icon"><Icon name="logo" size={34} /></span><h3>SA Planframe</h3><p>Plan the system. Connect the details. Track what gets built.</p><span className="settings-version">Version {version}</span></div>
    <SettingRow title="Project files" description="Plans are stored as Markdown and canvas files, with a derived SQLite index."><Icon name="files" size={20} /></SettingRow>
    <SettingRow title="Keyboard help" description="See every shortcut without leaving your current workspace."><button type="button" className="btn ghost" onClick={() => useStore.getState().setShortcutsOpen(true)}>View shortcuts</button></SettingRow>
  </div>;
}

const CONTENT = { appearance: Appearance, workspace: Workspace, ai: AiSettings, storage: Storage, shortcuts: KeyboardSettings, about: About };

export function SettingsPage() {
  const [section, setSection] = useState<Section>('appearance');
  const [query, setQuery] = useState('');
  const error = useWindowSave(s => s.error);
  const normalized = query.trim().toLowerCase();
  const matches = SECTIONS.filter(item => !normalized || `${item.label} ${item.description} ${item.terms}`.toLowerCase().includes(normalized));
  const visible = normalized ? matches : SECTIONS.filter(item => item.id === section);
  return <div className="settings-page">
    <header className="settings-header"><h1>Settings</h1><span className={`settings-save-state${error ? ' error' : ''}`} role="status"><Icon name={error ? 'warn' : 'check'} size={14} />{error ? 'Preferences could not be saved' : 'Preferences save automatically'}</span></header>
    <div className="settings-layout"><aside className="settings-navigation"><label className="settings-search"><Icon name="search" size={15} /><input type="search" placeholder="Search settings…" aria-label="Search settings" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <nav aria-label="Settings categories">{SECTIONS.map(item => <button type="button" key={item.id} className={!normalized && section === item.id ? 'on' : ''} aria-current={!normalized && section === item.id ? 'page' : undefined} onClick={() => { setSection(item.id); setQuery(''); }}><Icon name={item.icon} size={17} />{item.label}</button>)}</nav>
      <div className="settings-nav-footer"><Icon name="logo" size={18} /><span>SA Planframe<small>Version {version}</small></span></div>
    </aside><div className="settings-content" data-history-scroll="settings">
      {normalized && <p className="settings-search-summary" role="status">{matches.length ? `${matches.length} ${matches.length === 1 ? 'section matches' : 'sections match'} “${query.trim()}”` : `No settings found for “${query.trim()}”.`}</p>}
      {visible.map(item => { const Content = CONTENT[item.id]; return <section className="settings-section" key={item.id} aria-labelledby={`settings-${item.id}`}><div className="settings-section-heading"><h2 id={`settings-${item.id}`}>{item.label}</h2><p>{item.description}</p></div><Content /></section>; })}
      {!visible.length && <div className="settings-empty"><Icon name="search" size={28} /><p>Try “theme”, “backup” or “grid”.</p><button type="button" className="btn ghost" onClick={() => setQuery('')}>Clear search</button></div>}
    </div></div>
  </div>;
}
