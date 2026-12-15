import type { KiteSettings } from '../storage';

// 다른 마을 게임(떡국 만들기 등)과 같은 톱니바퀴: 11×11 도트
const GEAR = '....ooo.... .oo.ooo.oo. .ooooooooo. ..ooooooo.. oooo...oooo oooo...oooo oooo...oooo ..ooooooo.. .ooooooooo. .oo.ooo.oo. ....ooo....'.split(' ');

/** 오른쪽 위 톱니바퀴 버튼 (누르면 설정 창, 게임 중이면 멈춘다) */
export function GearButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="v-btn v-btn--icon gear-btn" aria-label="설정" title="설정" onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 11 11" width="22" height="22" aria-hidden shapeRendering="crispEdges">
        {GEAR.flatMap((row, y) => [...row].map((ch, x) => (ch === 'o' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null)))}
      </svg>
    </button>
  );
}

interface Props {
  settings: KiteSettings;
  onChange: (next: KiteSettings) => void;
  /** 계속하기: 창을 닫는다 (게임 중이면 이어서 한다) */
  onResume: () => void;
  onVillage: () => void;
  /** 게임 중에만: 처음 화면(게임 방법·연 고르기)으로 */
  onHome?: () => void;
}

/** 설정 창: 소리 · 진동 켜기/끄기 → 계속하기 · (처음으로) · 마을로 돌아가기 */
export default function SettingsPanel({ settings, onChange, onResume, onVillage, onHome }: Props) {
  return (
    <div className="overlay settings-overlay" role="dialog" aria-modal="true" aria-label="설정">
      <div className="v-card settings-card">
        <h2 className="card-title">설정</h2>
        <div className="set-rows">
          <SwitchRow label="소리" on={settings.sound} onToggle={() => onChange({ ...settings, sound: !settings.sound })} />
          <SwitchRow label="진동" on={settings.vibration} onToggle={() => onChange({ ...settings, vibration: !settings.vibration })} />
        </div>
        <div className="card-actions">
          <button type="button" className="v-btn v-btn--main" onClick={onResume}>
            계속하기
          </button>
          {onHome && (
            <button type="button" className="v-btn" onClick={onHome}>
              처음으로
            </button>
          )}
          <button type="button" className="v-btn" onClick={onVillage}>
            마을로 돌아가기
          </button>
        </div>
      </div>
    </div>
  );
}

function SwitchRow({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="set-row">
      <span className="set-row__label">{label}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={`${label} ${on ? '켜짐' : '꺼짐'}`} className={`set-switch${on ? ' is-on' : ''}`} onClick={onToggle}>
        <span className="set-switch__text">{on ? 'ON' : 'OFF'}</span>
        <i className="set-switch__knob" />
      </button>
    </div>
  );
}
