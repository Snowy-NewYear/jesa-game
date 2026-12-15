import type { KiteSettings } from '../storage';

interface Props {
  settings: KiteSettings;
  onChange: (next: KiteSettings) => void;
}

/** 소리·진동 켜기/끄기 (대기·일시정지 화면 안에만 둔다) */
export default function SettingsToggles({ settings, onChange }: Props) {
  return (
    <div className="toggles">
      <button
        type="button"
        className={`px-toggle${settings.sound ? ' is-on' : ''}`}
        aria-pressed={settings.sound}
        onClick={() => onChange({ ...settings, sound: !settings.sound })}
      >
        소리 {settings.sound ? 'ON' : 'OFF'}
      </button>
      <button
        type="button"
        className={`px-toggle${settings.vibration ? ' is-on' : ''}`}
        aria-pressed={settings.vibration}
        onClick={() => onChange({ ...settings, vibration: !settings.vibration })}
      >
        진동 {settings.vibration ? 'ON' : 'OFF'}
      </button>
    </div>
  );
}
