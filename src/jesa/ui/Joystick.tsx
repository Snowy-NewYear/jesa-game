import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

export interface StickValue {
  x: number;
  y: number;
}

interface Props {
  /** 매 순간 값을 써 넣을 곳 (게임 루프가 읽는다) */
  valueRef: { current: StickValue };
  disabled?: boolean;
  /** 손가락을 처음 댔을 때 (오디오 잠금 해제 등) */
  onTouch?: () => void;
}

const RADIUS = 38;

/**
 * 가상 조이스틱. 자기 포인터 하나만 따라가므로 먹기 버튼과 동시에 누를 수 있다(멀티터치).
 * 손을 떼거나, 터치가 취소되거나, 포인터를 놓치면 항상 가운데로 돌아간다.
 */
export default function Joystick({ valueRef, disabled, onTouch }: Props) {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  // 일시정지·종료로 꺼지면 바로 가운데로
  useEffect(() => {
    if (!disabled) return;
    pointerRef.current = null;
    valueRef.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
  }, [disabled, valueRef]);

  const update = (e: ReactPointerEvent) => {
    const el = baseRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) {
      dx = (dx / d) * RADIUS;
      dy = (dy / d) * RADIUS;
    }
    valueRef.current = { x: dx / RADIUS, y: dy / RADIUS };
    setKnob({ x: dx, y: dy });
  };

  const release = (e?: ReactPointerEvent) => {
    if (e && pointerRef.current !== e.pointerId) return;
    pointerRef.current = null;
    valueRef.current = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
  };

  return (
    <div
      ref={baseRef}
      className={`jesa-stick${disabled ? ' is-idle' : ''}${pointerRef.current !== null ? ' is-active' : ''}`}
      role="application"
      aria-label="이동 조이스틱"
      onPointerDown={(e) => {
        e.preventDefault();
        onTouch?.();
        if (disabled || pointerRef.current !== null) return;
        pointerRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* up/cancel로 정리 */
        }
        update(e);
      }}
      onPointerMove={(e) => {
        if (pointerRef.current === e.pointerId) update(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <div className="jesa-stick__knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}
