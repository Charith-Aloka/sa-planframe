import { useStore } from '../store/useStore';
import { Icon } from './Icon';
import { MOD } from './right/common';

export function SettingsButton() {
  const active = useStore(s => s.activity === 'settings');
  return <button type="button" className={`ab-item${active ? ' on' : ''}`} title={`Settings (${MOD}+,)`} aria-label="Settings" aria-pressed={active} onClick={() => { if (!active) useStore.getState().setActivity('settings'); }}><Icon name="gear" size={21} /></button>;
}
