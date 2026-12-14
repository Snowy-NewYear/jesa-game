// 모바일 진동. 진동 API가 없거나 막힌 기기(iPhone 사파리 등)에서는 아무 일도 일어나지 않는다.

let enabled = true;

export function setVibrationEnabled(on: boolean) {
  enabled = on;
  if (!on) vibrate([0]);
}

export function vibrate(pattern: readonly number[]) {
  if (!enabled && pattern[0] !== 0) return;
  try {
    navigator.vibrate?.([...pattern]);
  } catch {
    /* 진동을 막은 환경에서는 조용히 넘어간다 */
  }
}
