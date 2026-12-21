import type { KiteSettings } from '../storage';

// 다른 마을 게임(떡국 만들기 등)과 같은 톱니바퀴: 11×11 도트
const GEAR = '....ooo.... .oo.ooo.oo. .ooooooooo. ..ooooooo.. oooo...oooo oooo...oooo oooo...oooo ..ooooooo.. .ooooooooo. .oo.ooo.oo. ....ooo....'.split(' ');

/** 왼쪽 위 톱니바퀴 버튼 (누르면 설정 창, 게임 중이면 멈춘다)
 *  세로형 공통 UI(2026-12-21): 설정은 왼쪽 위, 나가기는 오른쪽 위. 버튼·아이콘 크기는 줄였다 */
export function GearButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="v-btn v-btn--icon gear-btn" aria-label="설정" title="설정" onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 11 11" width="16" height="16" aria-hidden shapeRendering="crispEdges">
        {GEAR.flatMap((row, y) => [...row].map((ch, x) => (ch === 'o' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null)))}
      </svg>
    </button>
  );
}

// 문 밖으로 나가는 화살표 (얼음 썰매·윷놀이 [나가기]와 같은 그림, o = 칠하는 칸)
const EXIT = 'oooo..... o.....o.. o.....oo. o.ooooooo o.....oo. o.....o.. oooo.....'.split(' ');

/** 오른쪽 위 [나가기]: 마을로 돌아간다 (게임 중이면 한 번 묻는다 — 부르는 쪽에서 처리) */
export function ExitButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="exit-btn" aria-label="나가기" onClick={onClick}>
      <svg viewBox="0 0 9 7" width="13" height="10" aria-hidden shapeRendering="crispEdges">
        {EXIT.flatMap((row, y) => [...row].map((ch, x) => (ch === 'o' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null)))}
      </svg>
      <span className="exit-btn__text">나가기</span>
    </button>
  );
}

/** 게임 중 [나가기]를 눌렀을 때 한 번 묻는 창 (설정 창과 같은 크림색 카드) */
export function LeaveConfirm({ onLeave, onStay }: { onLeave: () => void; onStay: () => void }) {
  return (
    <div className="overlay settings-overlay" role="dialog" aria-modal="true" aria-label="게임에서 나가기">
      <div className="v-card settings-card">
        <h2 className="card-title">나가기</h2>
        <p className="card-text">지금 나가면 이번 판은 기록되지 않아요.</p>
        <div className="card-actions card-actions--row card-actions--two">
          <button type="button" className="v-btn" onClick={onLeave}>
            나가기
          </button>
          <button type="button" className="v-btn v-btn--main" onClick={onStay}>
            계속하기
          </button>
        </div>
      </div>
    </div>
  );
}

/** 결과 화면 칭호 옆 메달 (도트) */
const MEDAL: [number, number, number, number, string][] = [
  [2, 0, 3, 4, '#5d7bb0'],
  [7, 0, 3, 4, '#d8463c'],
  [3, 3, 6, 1, '#8a5a2b'],
  [2, 4, 8, 7, '#c98a24'],
  [3, 5, 6, 5, '#f6cf5a'],
  [4, 6, 2, 2, '#fff3c0'],
  [3, 10, 6, 1, '#c98a24'],
];
export function Medal() {
  return (
    <svg className="rs-medal" viewBox="0 0 12 12" width="18" height="18" aria-hidden shapeRendering="crispEdges">
      {MEDAL.map(([x, y, w, h, c], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={c} />
      ))}
    </svg>
  );
}

interface Props {
  settings: KiteSettings;
  onChange: (next: KiteSettings) => void;
  /** 계속하기: 창을 닫는다 (게임 중이면 이어서 한다) */
  onResume: () => void;
  /** (예전) 설정 창 안의 마을로 돌아가기 — 지금은 오른쪽 위 [나가기]로 옮겨서 넘기지 않는다 */
  onVillage?: () => void;
  /** 게임 중에만: 처음 화면(게임 방법·연 고르기)으로 */
  onHome?: () => void;
}

/** 설정 창: 소리 · 진동 켜기/끄기 → 계속하기 · (처음으로) · (마을로 돌아가기: onVillage를 넘긴 경우만) */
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
          {onVillage && (
            <button type="button" className="v-btn" onClick={onVillage}>
              마을로 돌아가기
            </button>
          )}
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
