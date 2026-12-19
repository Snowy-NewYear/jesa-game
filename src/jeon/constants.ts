// 전 훔쳐먹기 — 밸런스 설정. 플레이 테스트 조정은 이 파일에서만 하면 된다.
// 거리 단위는 화면 가로 112칸(도트) 기준, 시간은 초.
//
// 핵심: 엄마와 오빠의 행동을 보고 눈치껏 먹는 게임.
//  - 60초 동안 전을 5개 이상 먹고 들키지 않으면 성공.
//  - 엄마는 전을 부치다가 주변 살피기 · 갑자기 뒤돌아보기 · 집중 감시 · 다가가기 · 리필을 한다. 모두 짧은 전조가 있다.
//  - 엄마가 볼 때 먹다 걸리면 의심도가 크게 오른다. 의심도가 100이 되면 '엄마가 의심해!' 5초 집중 감시 → 그때 또 걸리면 탈락.
//  - 한 종류의 마지막 전을 먹으면 접시가 텅 비어 탈락.

export const COUNTDOWN_DURATION = 2.4;

export const WORLD = { WIDTH: 112, MID: 56 } as const;

export const GAME = {
  DURATION: 60,
  /** 끝(성공·게임오버) 연출 시간 */
  END_ANIM: 1.8,
  /** 고득점 해피엔딩은 조금 더 길게 */
  END_ANIM_HAPPY: 4.2,
} as const;

/** 성공 조건 */
export const GOAL = {
  /** 이만큼 먹고 살아남아야 성공 */
  MIN_EAT: 5,
  /** 이 점수 이상으로 성공하면 '몰래 먹기의 달인!' 특별 엔딩 */
  MASTER_SCORE: 1100,
} as const;

// ───────── 의심도 ─────────

export const SUSPICION = {
  MAX: 100,
  /** 먹지 않고 입이 비어 있을 때 초당 감소량 */
  DECAY_PER_SEC: 7,
  /** 입이 빈 뒤 이 시간이 지나야 감소가 시작된다 */
  DECAY_DELAY: 0.5,
  /** 전 하나를 입에 넣을 때 오르는 양 (전 종류·뜨거운 전 관계없이 같음) */
  PER_JEON: 8,
  /** 엄마가 볼 때(뒤돌아보기·집중 감시·다가가기) 먹다가 걸림 */
  FOCUS_CAUGHT: 45,
  /** 엄마가 주변을 살피다 먹는 걸 얼핏 봄 */
  GLANCE_SEEN: 12,
  /** 오빠의 고자질 (이것만으로 바로 탈락하지는 않는다: 100이 되면 의심 감시로 넘어감) */
  OPPA_TATTLE: 25,
  /** 의심 감시를 무사히 넘기면 이 값으로 */
  AFTER_SUSPECT: 50,
  /** 이 시점(초)부터 게이지와 수치를 숨긴다 (내부 값은 그대로) */
  HIDE_AT: 30,
  /** 숨긴 뒤 엄마 머리 위 표시: 이 값 이상 '?' / 이상 '!' */
  HINT_QUESTION: 60,
  HINT_EXCLAIM: 85,
  /** 게이지 색: 이 값 미만 초록 / 미만 노랑 / 이상 빨강 */
  GREEN_BELOW: 40,
  YELLOW_BELOW: 70,
} as const;

/** 의심도 100 → 엄마가 의심해! (돌아보는 전조 뒤 5초 집중 감시, 이때 먹다 걸리면 탈락) */
export const SUSPECT = {
  TURN: 1.0,
  WATCH: 5,
  LINE: '너 뭐 먹니?!',
  BUSTED_LINE: '딱 걸렸지!',
} as const;

/** 의심도에 따른 엄마의 혼잣말 (가끔) */
export const MOM_LINES = {
  MID: 35,
  HIGH: 70,
  MID_LINE: '무슨 소리지?',
  HIGH_LINE: '뭔가 수상한데…',
  GLANCE_LINE: '응?',
  FAKE_LINE: '…아닌가?',
  /** 달인 엔딩 */
  MASTER_LINE: '우리 막내 배고팠어? 이따 실컷 먹자~',
  /** 먹다가 들켰을 때 */
  CAUGHT_LINE: '손 떼!!',
  COOLDOWN: 10,
  SHOW_TIME: 2.0,
} as const;

// ───────── 전 종류 (바구니 왼쪽 → 오른쪽 순서) ─────────
// eat: 입에 넣은 뒤 씹는 시간 · score: 점수 · 의심도는 suspicionOf()로 점수와 씹는 시간에 비례

export type Noise = 'none' | 'small' | 'crunch';
export interface JeonType {
  id: string;
  name: string;
  /** 씹는 시간(초) — 모두 같다 */
  eat: number;
  /** 씹는 소리 (재미용, 점수·의심도와 무관) */
  noise: Noise;
}

/** 전 6종: 생김새만 다르고 점수·의심도·먹는 시간은 모두 같다 */
export const JEON_TYPES: readonly JeonType[] = [
  { id: 'hobak', name: '애호박전', eat: 0.8, noise: 'none' },
  { id: 'dongtae', name: '동태전', eat: 0.8, noise: 'none' },
  { id: 'donggeurang', name: '동그랑땡', eat: 0.8, noise: 'small' },
  { id: 'kkochi', name: '꼬치전', eat: 0.8, noise: 'small' },
  { id: 'pyogo', name: '표고전', eat: 0.8, noise: 'crunch' },
  { id: 'gamja', name: '감자전', eat: 0.8, noise: 'crunch' },
];

/** 점수: 전 종류가 아니라 갓 부친(뜨거운) 전인지로만 갈린다 */
export const SCORE = {
  NORMAL: 10,
  HOT: 20,
} as const;

/** 전 하나의 의심도 증가량 (모두 같음) */
export const suspicionOf = () => SUSPICION.PER_JEON;

// ───────── 아이 · 먹기 ─────────

export const KID = {
  START_X: 56,
  /** 화면 양끝 수풀에 가려지지 않는 범위 */
  MIN_X: 18,
  MAX_X: 94,
  SPEED: 56,
  /** 몸을 숙여 전을 입에 넣기까지 (버튼을 누르고 있어야 함) */
  REACH_TIME: 0.3,
  SWALLOW_TIME: 0.18,
  /** 먹기 판정 범위: 아이 중심에서 이 거리 안의 전만 먹을 수 있다 */
  REACH_RANGE: 7,
  /** 엄마에게 걸렸을 때 깜짝 놀라 굳는 시간 */
  /** 엄마에게 들키면 이만큼(초) 얼어붙어 움직일 수도 먹을 수도 없다 */
  STUN: 5,
  SMUG_TIME: 2.4,
} as const;

/** 연속 먹기 콤보: 다 먹은 뒤 WINDOW초 안에 다음 전을 집으면 이어진다 */
/** 연속 먹기 기록(결과 화면의 최대 연속) — 점수는 주지 않는다. 다 먹고 이 시간(초) 안에 다음 전을 집으면 이어짐 */
export const COMBO = {
  WINDOW: 1.5,
} as const;

/** 소쿠리 */
export const BASKET = {
  CX: 56,
  RX: 44,
  RY: 16,
  GROUP_X: [22, 36, 50, 63, 77, 91],
  GROUP_HALF: 3,
  /** 리필하면 처음보다 더 많이 쌓인다 (처음 8개 → 최대 12개) */
  MAX_PER_TYPE: 12,
  START_PER_TYPE: 8,
  /** 남은 개수가 이 이하면 은은하게 깜빡 '얼마 안 남았어!' */
  LOW_AT: 3,
} as const;

/** 엄마의 리필 행동: 한 종류를 MIN~MAX개 */
export const REFILL = {
  MIN: 2,
  MAX: 4,
  /** 소쿠리에 빈 자리가 이만큼 있을 때만 리필하러 온다 */
  NEED_EMPTY: 6,
  DURATION: 1.6,
} as const;

/**
 * 갓 나온 전 = 뜨거운 전: 김이 나고, 점수·의심도가 크다.
 * 뜨거워서 씹는 시간 ×CHEW_MULT (호호 불면 줄어듦). COOL_TIME초 뒤 식는다.
 */
export const FRESH = {
  /** 이 시각(초) 이후의 리필은 갓 부친 뜨거운 전 */
  FROM: 30,
  /** 리필 뒤 이만큼(초) 뜨겁다가 일반 전이 된다.
   *  요청값 8초 → 12초: 8초면 그 사이 엄마가 2~3번 돌아봐서 실제로 2~3개밖에 못 먹어 보상이 거의 안 느껴짐 (자동 플레이 기준) */
  COOL_TIME: 12,
} as const;


/** 리필 타임: 중반(AT초)에 엄마가 소쿠리를 뜨거운 전으로 가득 채운다. 그동안 감시 없음 */
export const REFILL_TIME = {
  AT: 30,
  /** 대사와 함께 바로 리필되고, 이 시간 동안 엄마가 발그레 뿌듯해한다 */
  DURATION: 2.4,
  LINE: '애들이 좋아하겠지 ㅎㅎ',
} as const;

// ───────── 엄마의 행동 ─────────

export const MOM = {
  BASE_X: 52,
} as const;

export const MOM_POSE = {
  FOCUS_RISE: -6,
  ANGRY_RISE: -5,
  REACT_RISE: -3,
  APPROACH_RISE: -4,
  LEAN_RATE: 10,
  GAZE_RATE: 9,
} as const;

/**
 * 엄마가 전을 부치다 하는 행동. 다음 행동까지 간격(GAP)은 시간이 갈수록 조금 짧아진다.
 * 무게(WEIGHT)가 클수록 자주 고른다. 모든 행동에는 판정 전에 전조가 있다.
 */
export const MOM_ACT = {
  FIRST: [2.5, 4.0],
  GAP_EARLY: [2.4, 4.2],
  GAP_LATE: [1.9, 3.4],
  WEIGHT: { glance: 3, quick: 2, focus: 3, approach: 3, refill: 1.5 },
  /** 다가가기는 의심도가 이 이상일 때만 */
  APPROACH_FROM: 60,
} as const;

/** 주변 살피기: 고개를 한쪽으로 천천히 돌렸다 돌아옴. 시선이 아이 쪽일 때 먹고 있으면 '음?' (+GLANCE_SEEN) */
export const GLANCE = {
  DURATION: 1.9,
  /** 두리번: 고개가 이만큼 넘게 돌아가면 시야가 나타나고 그때부터 본다 (그 전 약 0.3초 고개 돌리는 모습이 예고) */
  TURN_MIN: 0.4,
} as const;

/**
 * 엄마 시야 (모든 '보는' 동작에 공통, 화면의 시야 표시와 판정이 같다).
 * 시선 중심 = MOM.BASE_X + gaze×GAZE_PX, 아이 줄에서 그 좌우 HALF_PX 안이면 보인다.
 */
export const SIGHT = {
  GAZE_PX: 52,
  HALF_PX: 20,
  /** 시야(노란 빛)가 눈에서 다 뻗어 나오는 시간. 다 나온 뒤부터 걸린다 — 빛이 안 보이는데 걸리는 일 없음 */
  GRACE: 0.25,
  /** 걸렸을 때 그 시야를 잠깐 더 보여 준다 (어디서 걸렸는지 보이게) */
  HOLD: 1.0,
} as const;

/** 갑자기 뒤돌아보기: 뒤집개를 멈칫(STOP) → 아이 쪽을 휙(LOOK) */
export const QUICK = {
  STOP: 0.45,
  LOOK: 0.75,
} as const;

/** 다가가기: 상체를 아이 쪽으로 쭉 내밂(LEAN, 판정 없음) → 가까이서 봄(LOOK) */
export const APPROACH = {
  LEAN: 1.0,
  LOOK: 1.0,
} as const;

/**
 * 집중 감시: 뒤집개 멈춤 → 수상한 표정 (전조) → [진짜] 상체 들기 → 훑기 → 빤히 보기 (판정)
 *                                              [페이크] 다시 전 부치기 ('…아닌가?')
 */
export const FOCUS = {
  STOP: 0.45,
  SUSPECT: 0.65,
  RISE: 0.4,
  SWEEP: 0.6,
  STARE_MIN: 0.4,
  STARE_MAX: 1.4,
  CAUGHT_REACT: 1.3,
  /** 페이크 확률: 초반 → 후반 */
  FAKE_EARLY: 0.12,
  FAKE_LATE: 0.32,
  FAKE_BACK: 0.6,
} as const;

// ───────── 오빠 ─────────

export const OPPA = {
  /** 등장 시점: 전체 시간의 이 비율 사이 무작위 (피버 전) */
  AT_MIN: 0.22,
  AT_MAX: 0.7,
  /** 등장 예고 (발소리 + '오빠가 온다!') */
  WARN: 2.5,
  /** 화면을 가로지르는 시간 (무작위) */
  WALK_TIME: [3.0, 4.2],
  /** 가다가 잠깐 멈춰 두리번거릴 확률과 위치 범위 */
  PAUSE_CHANCE: 0.5,
  PAUSE_TIME: 0.8,
  /** 앞쪽 이 거리 안에서 먹고 있으면 발견 */
  SIGHT: 34,
  /** 발견 뒤 고자질까지 반응 시간 ('너 뭐 먹어?') — 이 사이에 먹기를 멈추거나 전을 나눠 줄 수 있다 */
  REACT: 1.6,
  POINT_TIME: 0.9,
  MOM_REACT: 1.0,
  /** 전 나눠 먹기 연출 */
  STEP_EVERY: 0.24,
  WARN_LINE: '오빠 등장!',
  SPOT_LINE: '너 뭐 먹어?',
  LINE: '엄마! 얘 또 먹어!',
  MISS_LINE: '뭐야, 아니네.',
} as const;

// ───────── 피버 타임 (마지막 10초) ─────────

export const FEVER = {
  /** 남은 시간이 이만큼일 때 초인종 */
  AT_LEFT: 10,
  /** 엄마 머리 위 '!' */
  ALERT: 1.0,
  /** 엄마가 현관 쪽으로 나가는 시간 (끝나면 피버 시작) */
  LEAVE: 1.6,
  /** 먹는 속도 배율 */
  EAT_SPEED: 1.5,
} as const;

// ───────── 미션 (차례대로 끝없이) ─────────
// 의심도 아래에 미션이 줄줄이 떠 있고, 맨 앞 미션(그 전을 N개 먹기)을 깨면 다음 미션이 앞으로 온다.
// 깰 때마다 보너스가 커진다: +30 → +40 → +50 … 최대 +80. 한 판 동안 끝없이 이어진다.

export interface MissionDef {
  /** 먹어야 할 전 종류 (JEON_TYPES 순서) */
  type: number;
  /** 개수 */
  target: number;
  /** 깼을 때 보너스 점수 */
  bonus: number;
  /** 몇 번째 미션인지 (1부터) */
  no: number;
}

export const MISSION = {
  /** 화면에 미리 보여 주는 미션 수 (맨 앞이 지금 미션) */
  SHOW: 3,
  /** 개수: 2~3개 */
  MIN_TARGET: 2,
  MAX_TARGET: 3,
  /** 보너스: 첫 미션 FIRST, 한 번 깰 때마다 STEP씩, 최대 MAX */
  FIRST: 30,
  STEP: 10,
  MAX: 80,
} as const;
export const missionBonus = (no: number) => Math.min(MISSION.MAX, MISSION.FIRST + MISSION.STEP * (no - 1));

// ───────── 점수 ─────────

/** 칭호 (최종 점수 기준) */
export const TITLES = [
  // 점수 체계(일반 10 · 갓 부친 20 · 미션 +30~+80, 끝없이)에 맞춘 기준 — 자동 플레이 점수 분포로 정함
  { min: 0, name: '아기 생쥐' },
  { min: 200, name: '꼬마 전 도둑' },
  { min: 400, name: '날쌘 손가락' },
  { min: 600, name: '눈치 백단' },
  { min: 800, name: '전 도둑 대장' },
  { min: 1000, name: '전설의 전 도둑' },
] as const;

// ───────── 소리 ─────────

export const AUDIO = {
  MASTER: 0.8,
  /** 초시계: 남은 시간에 따른 째깍 간격 */
  TICK: { NORMAL: 1.0, SPEEDUP_FROM: 20, LAST10: 0.5, LAST5: 0.25 },
  /** 집중 감시 중 심장 박동 간격 */
  HEARTBEAT_EVERY: 0.8,
  VOLUME: {
    tick: 0.05,
    heartbeat: 0.16,
    sizzle: 0.014,
    bubble: 0.025,
    crunch: 0.12,
    nibble: 0.05,
    swallow: 0.06,
    success: 0.05,
    whistle: 0.035,
    caught: 0.07,
    step: 0.09,
    tattle: 0.045,
  },
} as const;

/** 남은 시간에 따른 째깍 간격 */
export function tickInterval(remaining: number): number {
  const T = AUDIO.TICK;
  if (remaining <= 5) return T.LAST5;
  if (remaining <= 10) return T.LAST10;
  if (remaining <= T.SPEEDUP_FROM) return T.LAST10 + ((remaining - 10) / (T.SPEEDUP_FROM - 10)) * (T.NORMAL - T.LAST10);
  return T.NORMAL;
}

export const VIBRATION = {
  GRAB: [15],
  FOCUS: [30, 40, 30],
  CAUGHT: [220, 60, 120],
  GAME_OVER: [300],
  NEW_BEST: [80, 60, 80, 60, 200],
  SUCCESS: [20, 40, 20],
} as const;

export const MAX_FRAME_DT = 0.05;
export const STATS_KEY = 'hanok.jeon.stats.v2';
