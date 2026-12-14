// 연날리기 밸런스·물리 상수. 조정은 이 파일에서만 하면 된다.
// 게이지 좌표는 모두 0(바닥)~1(꼭대기) 정규화 값, 시간은 초 단위.

export const COUNTDOWN_DURATION = 2.4;

// STEP 1: 가로 막대 위를 좌우로 오가는 표시가 과녁 칸에 들어올 때 누르기 (타이밍 게임)
export const STEP1 = {
  /** 제한 시간 */
  DURATION: 10,
  /** 연을 띄우는 데 필요한 성공 횟수 */
  TARGET_HITS: 5,
  /** 표시가 막대를 가로지르는 속도 (막대 길이/초) */
  CURSOR_SPEED: 0.85,
  /** 한 번 맞힐 때마다 빨라지는 양 */
  CURSOR_SPEED_UP: 0.12,
  /** 과녁 칸 폭 (막대 길이 비율) */
  ZONE_WIDTH: 0.22,
  /** 한 번 맞힐 때마다 좁아지는 양 */
  ZONE_SHRINK: 0.02,
  /** 빗나가면 이만큼 성공 횟수가 줄어든다 (마구 누르기 방지) */
  MISS_PENALTY: 1,
  /** 누른 직후 이 시간 동안은 다시 눌러도 무시 (실수로 두 번 눌림 방지) */
  TAP_COOLDOWN: 0.18,
  /** 성공 시 연이 날아오르는 연출 시간 */
  LAUNCH_ANIM: 1.6,
  /** 실패 시 연이 떨어지는 연출 시간 */
  DROP_ANIM: 1.4,
  /** 화면상의 연 높이가 게이지를 따라가는 속도 (클수록 즉각적) */
  LIFT_SMOOTHING: 6,
} as const;

export const STEP2 = {
  /** 플레이어 조작 바 길이 */
  BAR_SIZE: 0.2,
  /** 누르고 있을 때 상승 가속도 */
  RISE_ACCEL: 2.6,
  /** 손을 뗐을 때 하강 가속도 */
  FALL_ACCEL: 1.8,
  /** 최대 상승 속도 */
  MAX_RISE_SPEED: 0.95,
  /** 최대 하강 속도 */
  MAX_FALL_SPEED: 1.0,
  /** 터치 한 번마다 더해지는 위쪽 속도 (연타용) */
  TAP_IMPULSE: 0.14,
  /** 바닥에 닿을 때 튕기는 비율 */
  BOTTOM_BOUNCE: 0.3,

  /** 시작 균형 */
  BALANCE_START: 0.7,
  /** 완전히 겹쳤을 때 초당 균형 회복량 */
  BALANCE_GAIN: 0.42,
  /** 일부만 겹쳤을 때 겹치지 않은 비율만큼의 초당 감소량 */
  BALANCE_PARTIAL_DRAIN: 0.1,
  /** 전혀 겹치지 않을 때 초당 감소량 (난이도 보너스가 더해짐) */
  BALANCE_DRAIN: 0.26,
  /** 시작 직후 균형이 줄지 않는 유예 시간 */
  GRACE_TIME: 1.5,

  /** 목표 구간이 목표 지점을 따라가는 비례 계수 */
  ZONE_STEER: 2.2,
  /** 새 목표 지점은 현재 위치에서 최소 이만큼 떨어지게 */
  ZONE_MIN_JUMP: 0.15,

  /** 연이 회전하며 떨어지는 연출 시간 */
  CRASH_ANIM: 1.8,
} as const;

export interface DifficultyPoint {
  /** STEP 2 경과 시간 */
  t: number;
  zoneSize: number;
  /** 목표 구간 최대 이동 속도 (게이지/초) */
  maxSpeed: number;
  /** 목표 구간 가속도 — 방향 전환의 급격함 */
  accel: number;
  /** 목표 지점을 다시 정하는 간격 범위 */
  retargetMin: number;
  retargetMax: number;
  /** 완전 이탈 시 추가 균형 감소량 */
  drainBonus: number;
}

// 구간 사이는 선형 보간 → 난이도가 갑자기 튀지 않는다.
// 0~15초: 넓고 느림 / 15~30초: 속도 증가 / 30~60초: 좁아지고 방향 전환 잦음 / 60초~: 빠름
// (돌풍 등 돌발 상황은 아래 WIND 이벤트가 담당한다)
// drainBonus: 구간을 놓쳤을 때 균형이 더 빨리 줄어드는 양. 구간이 빨라지는 만큼 함께 커진다.
//   완전히 벗어났을 때 꽉 찬 균형이 바닥나는 시간 ≈ 1 / (BALANCE_DRAIN + drainBonus)
//   0초 3.8초 → 30초 2.6초 → 60초 2.1초 → 90초 1.7초 → 150초 1.4초
export const DIFFICULTY_CURVE: readonly DifficultyPoint[] = [
  { t: 0, zoneSize: 0.34, maxSpeed: 0.12, accel: 0.35, retargetMin: 2.2, retargetMax: 3.0, drainBonus: 0 },
  { t: 15, zoneSize: 0.33, maxSpeed: 0.18, accel: 0.5, retargetMin: 1.8, retargetMax: 2.6, drainBonus: 0.05 },
  { t: 30, zoneSize: 0.3, maxSpeed: 0.27, accel: 0.75, retargetMin: 1.4, retargetMax: 2.2, drainBonus: 0.12 },
  { t: 60, zoneSize: 0.26, maxSpeed: 0.36, accel: 1.0, retargetMin: 1.0, retargetMax: 1.7, drainBonus: 0.22 },
  { t: 90, zoneSize: 0.23, maxSpeed: 0.44, accel: 1.25, retargetMin: 0.8, retargetMax: 1.4, drainBonus: 0.32 },
  { t: 150, zoneSize: 0.2, maxSpeed: 0.55, accel: 1.5, retargetMin: 0.7, retargetMax: 1.2, drainBonus: 0.44 },
];

/** 일부만 겹쳤을 때도 drainBonus의 이 비율만큼 더 줄어든다 (어설프게 걸쳐 있는 것도 점점 위험해짐) */
export const PARTIAL_DRAIN_BONUS_RATIO = 0.5;

// ───────── 돌발 바람 이벤트 ─────────

export type WindKind = 'normal' | 'tailwind' | 'strong' | 'headwind' | 'gust';

export interface WindKindConfig {
  label: string;
  /** 이 시간(STEP 2 경과) 이후부터 등장 */
  unlockAt: number;
  /** 뽑기 가중치 */
  weight: number;
  /** 지속 시간 범위 */
  duration: readonly [number, number];
  /** 시작 전 경고 표시 여부 */
  warn: boolean;
  /** 짧은 안내 (경고·진행 칩에 표시) */
  hint: string;
  // 바람은 노란 막대에 직접 힘을 준다 → 손에 바로 느껴진다
  /** 막대를 계속 미는 가속도 (+위 / -아래, 게이지/초²) */
  barPush: number;
  /** 막대를 떨게 하는 흔들림 가속도 세기 */
  barJitter: number;
  /** 막대 움직임을 잦아들게 하는 공기 저항 (초당) — 클수록 차분 */
  barDamping: number;
  /** 막대 가속도·최고 속도 배율 (1보다 작으면 부드럽고 느긋해짐) */
  barAccelMult: number;
  barSpeedMult: number;
  /** 초록 목표 구간이 아래위로 흔들리는 폭 (게이지 비율) */
  zoneShake: number;
  /** 목표 구간 폭 가산 */
  zoneSizeAdd: number;
  /** 균형 감소 배율 */
  drainMult: number;
  /** 연출용 바람 세기 0~1 (눈발·연줄·흔들림) */
  visualStrength: number;
}

export const WIND = {
  /** 첫 이벤트까지 잔잔한 시간 */
  FIRST_EVENT_AT: 6,
  /** 이벤트가 끝난 뒤 다음 이벤트까지의 간격 (겹치지 않음) */
  GAP_MIN: 3.5,
  GAP_MAX: 7,
  /** 강풍·역풍·돌풍 경고 시간 */
  WARNING_TIME: 2,
  /** '일반 바람'(이벤트 없음)이 뽑힐 가중치: 초반엔 높고 점점 낮아짐 */
  NORMAL_WEIGHT_START: 3,
  NORMAL_WEIGHT_END: 0.5,
  NORMAL_WEIGHT_FADE_TIME: 60,
  /** 시간이 지날수록 이벤트 효과가 세짐: 효과에 곱하는 값의 초당 증가량과 상한 */
  INTENSITY_PER_SEC: 0.004,
  INTENSITY_MAX: 1.35,
  KINDS: {
    // 순풍: 막대가 차분하고 느긋해지며 구간이 조금 넓어짐
    tailwind: {
      label: '순풍', unlockAt: 5, weight: 3, duration: [5, 7], warn: false, hint: '막대가 부드러워요',
      barPush: 0, barJitter: 0, barDamping: 2.2, barAccelMult: 0.75, barSpeedMult: 0.7, zoneShake: 0,
      zoneSizeAdd: 0.04, drainMult: 0.75, visualStrength: 0.3,
    },
    // 강풍: 내 노란 막대가 아래위로 마구 흔들림 → 흔들림을 버티며 구간에 붙어 있어야 함. 연도 크게 휘청인다.
    strong: {
      label: '강풍', unlockAt: 12, weight: 3, duration: [3.5, 5], warn: true, hint: '막대가 아래위로 마구 흔들려요',
      barPush: 0, barJitter: 3.4, barDamping: 0, barAccelMult: 1, barSpeedMult: 1, zoneShake: 0,
      zoneSizeAdd: 0, drainMult: 1, visualStrength: 1,
    },
    // 역풍: 막대가 무거워짐 (무게추) → 조금 더 오래 눌러야 함
    headwind: {
      label: '역풍', unlockAt: 22, weight: 2, duration: [3.5, 5], warn: true, hint: '막대가 무거워요',
      barPush: -0.7, barJitter: 0, barDamping: 0, barAccelMult: 1, barSpeedMult: 1, zoneShake: 0,
      zoneSizeAdd: 0, drainMult: 1, visualStrength: 0.6,
    },
    // 돌풍: 초록 기준 구간이 아래위로 흔들림 → 흔들리는 구간을 따라가야 함 (내 막대는 그대로)
    gust: {
      label: '돌풍', unlockAt: 30, weight: 2, duration: [3, 4.5], warn: true, hint: '기준 구간이 아래위로 흔들려요',
      barPush: 0, barJitter: 0, barDamping: 0, barAccelMult: 1, barSpeedMult: 1, zoneShake: 0.08,
      zoneSizeAdd: 0, drainMult: 1, visualStrength: 0.8,
    },
  } satisfies Record<Exclude<WindKind, 'normal'>, WindKindConfig>,
} as const;

/** 강풍 때 연이 하늘에서 크게 휘청이는 정도 (화면 비율·라디안) */
export const STORM_KITE = {
  /** 좌우로 크게 휩쓸리는 폭 */
  SWAY_X: 0.11,
  /** 위아래로 출렁이는 폭 */
  BOB_Y: 0.06,
  /** 기울어짐 (라디안) */
  TILT: 0.6,
} as const;

// ───────── PERFECT · 콤보 ─────────
// 콤보는 균형을 회복시키지 않는다. 대신 PERFECT COMBO가 오를 때마다 복주머니를 준다.

export const COMBO = {
  /** 이 겹침 비율 이상이면 '구간 안'으로 본다 */
  MIN_OVERLAP: 0.4,
  GOOD_AT: 3,
  PERFECT_AT: 5,
  /** 연속 10초 = PERFECT COMBO ×1, 이후 5초마다 +1 */
  COMBO_AT: 10,
  COMBO_EVERY: 5,
} as const;

// ───────── 보상 ─────────

export const REWARDS = {
  /** PERFECT COMBO 단계가 오를 때마다 복주머니 */
  POUCH_PER_COMBO: 1,
  /** 이 콤보 이상부터는 한 단계에 복주머니를 더 준다 */
  BIG_COMBO_AT: 5,
  POUCH_PER_BIG_COMBO: 2,
  /** 최고 기록 갱신 보너스 */
  POUCH_NEW_BEST: 2,
} as const;

// ───────── 연의 고도 (잘하면 오르고, 못하면 떨어짐) ─────────
// 고도 단위 = 화면 높이. 배경(camera.ts)이 이 값을 따라간다. 난이도·기록에는 영향 없음.

export const ALTITUDE = {
  /** 구간에 잘 맞출 때 초당 상승량 (완벽하면 60초에 약 1.3 = 산봉우리) */
  CLIMB_PER_SEC: 0.022,
  /** 구간을 완전히 놓쳤을 때 초당 하강량 — 오르는 것보다 빠르게 */
  FALL_PER_SEC: 0.07,
  /** 추락 연출 중 초당 하강량 */
  CRASH_FALL_PER_SEC: 1.2,
  /** PERFECT·PERFECT COMBO가 뜰 때마다 연을 위로 쑥 올려 주는 높이 (0.05 = 5m) */
  PERFECT_BOOST: 0.05,
  /** 그 높이를 몇 초에 걸쳐 올려 줄지 (짧을수록 '쑥') */
  PERFECT_BOOST_TIME: 0.35,
  MAX: 6,
} as const;

// ───────── 기록 = 이번 판에 도달한 최고 높이 ─────────

export const RECORD = {
  /** 고도 1(화면 높이 하나)을 몇 m로 보여 줄지 */
  METERS_PER_ALTITUDE: 100,
} as const;

// ───────── 함께 날리기 (다른 사람 연 보기) ─────────

export const MULTI = {
  /** 화면에 보여 줄 다른 사람 연 최대 수 */
  MAX_OTHERS: 4,
  /** 내 상태를 다른 사람에게 보내는 간격 (ms) */
  SEND_INTERVAL_MS: 100,
  /** 같은 방 이름 (다른 미니게임과 섞이지 않도록) */
  ROOM_NAME: 'kite-sky',
  /** 고도 차 1당 화면에서 위아래로 벌어지는 정도 (화면 비율) */
  ALT_TO_SCREEN: 0.3,
  /** 다른 사람 연이 날 자리 (가로 비율). 내 연(0.42)과 조작 게이지(오른쪽)를 피한다. */
  LANES: [0.17, 0.64, 0.27, 0.55],
} as const;

/** 마지막 구간 이후에도 끝없이 조금씩 빨라지고, 균형도 더 빨리 줄어든다 (초당 증가량과 상한) */
export const ENDLESS_RAMP = {
  SPEED_PER_SEC: 0.001,
  MAX_SPEED: 0.7,
  SIZE_PER_SEC: 0.0002,
  MIN_SIZE: 0.17,
  DRAIN_PER_SEC: 0.001,
  MAX_DRAIN_BONUS: 0.6,
} as const;

/** 한 프레임 최대 dt. 탭 전환·멈칫 후 물리가 튀지 않도록 자른다. */
export const MAX_FRAME_DT = 0.05;

/** 휴대폰 진동 패턴 (ms). 진동 API가 없는 기기(iPhone 등)에서는 무시된다. */
export const VIBRATION = {
  /** 연이 떠오를 때: 짧게-짧게-길게 */
  LAUNCH: [60, 50, 60, 50, 180],
  /** 강풍·돌풍이 불기 시작할 때 */
  STRONG_WIND: [40, 60, 40],
  PERFECT: [30],
  /** 연이 떨어질 때 */
  CRASH: [250],
  NEW_BEST: [80, 60, 80, 60, 200],
} as const;

/** 예전 버전에서 쓰던 최고 기록 키 (새 통계로 옮겨 온다) */
/** 기록 기준이 '비행 시간'이던 예전 통계 (최고 기록·칭호는 기준이 달라 가져오지 않고 복주머니 등만 옮긴다) */
export const OLD_STATS_KEY_V1 = 'hanok.kite.stats.v1';
/** 기록 기준 = 최고 높이(m) */
export const STATS_KEY = 'hanok.kite.stats.v2';
export const SETTINGS_KEY = 'hanok.kite.settings.v1';
