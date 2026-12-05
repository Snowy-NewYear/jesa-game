// 제사상 훔쳐 먹기 — 밸런스 설정값.
// 점수·섭취 시간·음식 수량·의심도 변화량·감시 확률·난이도는 모두 여기서만 고친다.
// (화면 배치 좌표는 map.ts, 캐릭터 그림은 characters.ts)

/** 게임 전체 */
export const GAME = {
  /** 총 플레이 시간(초) */
  DURATION: 120,
  /** 시작 전 3·2·1 카운트다운(초) */
  COUNTDOWN: 2.4,
  /** 이 시간(초)부터 누적 점수와 획득 점수 표시를 숨긴다 */
  HIDE_SCORE_AT: 60,
  /** 끝난 뒤 결과 카드까지 기다리는 시간(초) */
  END_DELAY: 1.6,
} as const;

/** 플레이어 이동·먹기 */
export const PLAYER = {
  /** 이동 속도(월드 픽셀/초) */
  SPEED: 62,
  /** 조이스틱이 이만큼 이상 기울어야 움직인다 (0~1) */
  DEADZONE: 0.18,
  /** 발 위치에서 접시 가운데까지 이 거리 안이면 먹을 수 있다 */
  REACH: 24,
  /** 한 입을 다 먹은 뒤 씹는 시간(초) — 버튼을 떼도 이 시간 동안 씹는 중 */
  CHEW_TIME: 1.2,
} as const;

export type FoodType = 'jeon' | 'soup' | 'sanjeok' | 'tteok' | 'fruit' | 'hangwa';

export interface FoodSpec {
  type: FoodType;
  name: string;
  /** 한 개를 먹는 데 걸리는 시간(초) */
  eatTime: number;
  /** 김이 나는 뜨거운 음식 (후후 부는 모션) */
  hot: boolean;
  /** 먹는 소리 종류 (audio.ts) */
  sound: 'crunch' | 'slurp' | 'chew' | 'mochi' | 'crisp' | 'crumble';
}

/** 음식 종류별 섭취 시간 (표 순서 = 결과 화면 순서). 점수는 놓인 방향에 따라 ZONE_SCORE */
export const FOODS: Record<FoodType, FoodSpec> = {
  jeon: { type: 'jeon', name: '갓 부친 모둠전', eatTime: 2.5, hot: true, sound: 'crunch' },
  soup: { type: 'soup', name: '맑은 국·떡국', eatTime: 3.5, hot: true, sound: 'slurp' },
  sanjeok: { type: 'sanjeok', name: '산적', eatTime: 1.8, hot: false, sound: 'chew' },
  tteok: { type: 'tteok', name: '시루떡', eatTime: 1.5, hot: false, sound: 'mochi' },
  fruit: { type: 'fruit', name: '배·사과', eatTime: 0.9, hot: false, sound: 'crisp' },
  hangwa: { type: 'hangwa', name: '약과·유과', eatTime: 0.5, hot: false, sound: 'crumble' },
};
export const FOOD_ORDER: readonly FoodType[] = ['jeon', 'soup', 'sanjeok', 'tteok', 'fruit', 'hangwa'];

/**
 * 제사상 방향 (화면 위 = 북쪽 신위). 이 게임에서는 화면 왼쪽이 동쪽, 오른쪽이 서쪽.
 * 먹는 자리 기준: 북 = 상 위쪽(엄마 정면) · 동 = 상 왼쪽 옆 · 남 = 상 아래쪽 · 서 = 상 오른쪽 옆(반닫이에 가려짐)
 */
export type Zone = 'N' | 'E' | 'S' | 'W';
export const ZONE_NAME: Record<Zone, string> = { N: '북', E: '동', S: '남', W: '서' };

/** 방향별 점수: 서 < 남 < 동 < 북 (먹기 쉬운 곳일수록 낮게) */
export const ZONE_SCORE: Record<Zone, Partial<Record<FoodType, number>>> = {
  /** 1열 국·떡국: 엄마 정면 */
  N: { soup: 12 },
  /** 왼쪽 옆: 뜨거운 전 · 떡 */
  E: { jeon: 8, tteok: 6 },
  /** 5열 과일·한과 */
  S: { fruit: 4, hangwa: 3 },
  /** 오른쪽 옆: 반닫이 그늘이라 가장 쉬움 */
  W: { jeon: 2, sanjeok: 2 },
};

/** 접시별 처음 수량. 과일·한과만 먹어서는 높은 점수가 나오지 않게 적게 둔다. */
export const STOCK = {
  /** 모둠전 접시 하나 (전은 엄마가 리필) */
  jeon: 3,
  /** 국 한 그릇을 몇 숟갈에 나눠 먹는지 */
  soup: 3,
  sanjeok: 4,
  tteok: 5,
  /** 사과 접시·배 접시 각각 */
  fruit: 3,
  /** 약과 접시·유과 접시 각각 */
  hangwa: 5,
} as const;

/** 정기 전 리필 */
export const REFILL = {
  /** 리필 시각(초). 난이도와 관계없이 20초 간격 */
  TIMES: [20, 40, 60, 80, 100],
  /** 한 번에 접시마다 더 얹는 전 개수 */
  AMOUNT: 3,
  /** 접시 하나에 담길 수 있는 최대 개수 */
  MAX: 6,
  /** 엄마 걷는 속도(월드 픽셀/초) */
  WALK_SPEED: 58,
  /** 엄마가 접시에 전을 놓을 수 있는 거리 (어른 팔 길이) */
  PLACE_REACH: 34,
  /** 단계별 시간(초) */
  FINISH: 0.8,
  STAND: 0.45,
  PLACE: 0.6,
  /** 상 주변 둘러보기: 지금 선 쪽 옆면을 내려다보는 시간 → 반대편까지 훑는 시간 */
  INSPECT_HOLD: 0.6,
  INSPECT_SWEEP: 1.6,
  SIT: 0.45,
} as const;

/** 도(°) → 반각(라디안). 시야 각도는 도 단위 전체 각도로 적고, 코드에서는 반각을 쓴다. */
export const halfRad = (deg: number) => (deg * Math.PI) / 360;

/**
 * 엄마의 비정기 순찰: 리필과 별개로 앉아 있다가 불규칙하게 일어나 상 주변 몇 군데를 돌며 살핀다.
 * 순찰 경로는 PATROL_ROUTES 중에서 고르고, 직전 경로는 다시 고르지 않는다.
 */
export const PATROL = {
  /** 상 모서리 바깥 몇 px 지점에 서서 살피는지 */
  LOOKOUT_OFFSET: 14,
  /** 한 지점에서 살피는 시간 (둘러보기 세 구간 합) */
  LOOK: 1.6,
  /** 다음 리필까지 이 시간(초)도 안 남았으면 순찰을 나가지 않고 리필 뒤로 미룬다 */
  MIN_GAP_TO_REFILL: 4,
  /** 리필에서 돌아와 앉은 뒤 순찰을 나가기 전 최소 휴식 (먹을 틈) */
  REST_AFTER_REFILL: 2,
  /** 복귀 도중 갑자기 멈춰 뒤돌아보는 확률 [초반, 후반] */
  RETURN_STOP: [0.4, 0.6] as readonly [number, number],
  /** 복귀 길의 몇 % 지점에서 멈추는지 */
  RETURN_STOP_AT: 0.45,
  /** 뒤돌아보는 시간 */
  RETURN_STOP_LOOK: 1.0,
} as const;

/** 순찰 지점: 상 왼쪽 위 LT · 오른쪽 위 RT · 왼쪽 아래 LB · 오른쪽 아래 RB · 아래 가운데 B */
export type Lookout = 'LT' | 'RT' | 'LB' | 'RB' | 'B';
/** 순찰 경로 후보 (순서대로 들름). late=false면 아빠가 오기 전(초반)에만 쓰는 경로 (아래쪽은 후반에 아빠 담당) */
export const PATROL_ROUTES: readonly { pts: readonly Lookout[]; late: boolean }[] = [
  { pts: ['LT', 'RT'], late: true },
  { pts: ['RT', 'LT'], late: true },
  { pts: ['LT', 'LB'], late: true },
  { pts: ['RT', 'RB'], late: true },
  { pts: ['LB', 'B', 'RB'], late: false },
  { pts: ['RB', 'B', 'LT'], late: false },
  { pts: ['B', 'LT'], late: false },
  { pts: ['B', 'RT'], late: false },
];

/** 엄마가 리필하러 와서 상을 살필 때 — 음식이 너무 줄었으면 의심 */
export const DEPLETION = {
  /** 남은 양이 처음의 이 비율 이하이면 '많이 줄었다' */
  LOW_RATIO: 0.4,
  /** 많이 줄어든 접시 하나당 의심도 */
  LOW_PENALTY: 10,
  /** 다 비어 버린 접시 하나당 추가 의심도 */
  EMPTY_PENALTY: 6,
  /** 전 접시가 리필 전에 이미 비어 있으면 */
  JEON_EMPTY_PENALTY: 8,
} as const;

/**
 * 의심도 (0~100). 초당 변화량을 감시자 상태별로 다르게 준다.
 * - cook: 엄마가 앉아서 전 부치는 중 (시야가 불판 근처뿐)
 * - watch: 엄마가 앉은 채 고개 들고 감시
 * - roam: 엄마·아빠가 서 있거나 걷는 중 — 상 근처(위험 구역)에 있는 것 자체가 수상
 * 'near' = 위험 구역(상 가장자리에서 DANGER_ZONE 안)에서 발견, 먹기·씹기가 아니면 가만히 있어도 적용.
 * 엄마·아빠에게 동시에 보이면: 큰 쪽 + 작은 쪽(최대 큰 쪽의 절반) → 단일 감시자의 최대 1.5배.
 */
export const SUSPICION = {
  MAX: 100,
  RATE: {
    cook: { eating: 45, chewing: 25, near: 3, move: 3, still: 0 },
    watch: { eating: 40, chewing: 25, near: 10, move: 3, still: 0 },
    roam: { eating: 60, chewing: 45, near: 35, move: 3, still: 0 },
  },
  /** 두 감시자에게 동시에 보일 때 큰 쪽 대비 최대 배수 */
  BOTH_MAX: 1.5,
  /** 돌아다니는 감시자에게 위험 구역에서 처음 발견되면 한 번에 오르는 양 (연속 발견 한 번에 1회, 두 감시자 공통) */
  ROAM_SPOT: 25,
  /** 이 시간(초) 넘게 위험 구역에서 안 보여야 '새로운 발견'으로 다시 친다 */
  SPOT_RESET: 0.6,
  /** 모두의 시야 밖에서 이 시간(초)이 지나야 감소가 시작된다 */
  SAFE_DELAY: 3,
  /** 제사상 위험 구역: 상 가장자리에서 이 거리(px) 안 */
  DANGER_ZONE: 26,
  /** 엄마 표정·대사가 바뀌는 단계 */
  CURIOUS_AT: 40,
  ANGRY_AT: 70,
  /** 이 값을 넘을 때 경고음 */
  WARN_LEVELS: [50, 80],
} as const;

/** 한쪽 접시만 계속 먹으면 엄마가 그쪽을 더 자주 본다 (bite마다 그쪽 +1, 초당 DECAY씩 식음) */
export const HEAT = {
  DECAY: 0.06,
  /** 양쪽 차이가 이만큼 이상이어야 '자주 먹는 쪽'으로 본다 */
  MIN_DIFF: 1,
  /** 자주 먹는 쪽이 있으면 옆 보기 가중치에 더하는 양 (열기 1당, 최대 MAX_BONUS) */
  WEIGHT: 0.6,
  MAX_BONUS: 3,
  /** 옆 보기·응시·순찰이 자주 먹는 쪽을 고를 확률 */
  BIAS: 0.75,
} as const;

/** 의심도 100 → 집중 감시 */
export const FOCUS = {
  DURATION: 10,
  /** 시선이 플레이어를 따라 도는 속도(라디안/초) */
  TURN_SPEED: 5,
  /** 집중 감시 시야 (플레이어 추적, 방 전체) */
  ANGLE_DEG: 50,
  RANGE: 420,
  /** 시작 순간 먹기 버튼을 누르고 있었다면: 이 시간(초) 안에 떼면 무사, 계속 누르고 있으면 발각 */
  INPUT_GRACE: 0.6,
} as const;

/**
 * 시야 (각도 = 부채꼴 전체 각도 °, 거리 = 월드 px). 그림과 판정이 같은 값을 쓴다.
 * 방 크기 256×320, 엄마 자리(128,60)에서 상 아래 모서리까지 약 180px.
 */
export const VISION = {
  /** 전 부칠 때: 불판만 내려다보는 좁은 시야 (이전 버전 반각 0.3) */
  COOK: { DEG: 34.4, RANGE: 44 },
  /**
   * 앉은 채 감시: 고개를 돌려 훑는 좁은 시야. 30초마다 조금씩 넓어진다
   * (이전 버전 반각 0.38 · 0.42 · 0.46 · 0.5)
   */
  WATCH: {
    DEG_STEPS: [
      { from: 0, deg: 43.5 },
      { from: 30, deg: 48.1 },
      { from: 60, deg: 52.7 },
      { from: 90, deg: 57.3 },
    ] as readonly { from: number; deg: number }[],
    RANGE: 215,
  },
  /**
   * 일어나 돌아다닐 때 (리필·순찰 공통): 걷기 · 놓기 · 둘러보기
   * (이전 버전 반각 WALK 0.55 · PLACE 0.6 · INSPECT 0.5)
   */
  ROAM: { WALK_DEG: 63, PLACE_DEG: 68.8, LOOK_DEG: 57.3, RANGE: 230 },
  /** 걸을 때 고개 돌리는 속도(라디안/초) — 걷는 방향 = 보는 방향 */
  WALK_TURN: 12,
  /** 고개를 드는 데 걸리는 시간 (시야가 넓어지는 시간) */
  LIFT: 0.28,
  /** 앉은 감시에서 훑는 끝 각도 (화면 기준 왼쪽·오른쪽, 아래쪽 반원 안) */
  LEFT_ANGLE: Math.PI * 0.86,
  RIGHT_ANGLE: Math.PI * 0.14,
} as const;

/** 서 있거나 걷는 감시자 주변 360° 인기척 감지 (부채꼴과 관계없이, 벽·높은 가구 너머는 안 됨) */
export const PROXIMITY = {
  /** 반경 px (캐릭터 몸통 폭 약 13px의 1.8배) */
  RADIUS: 24,
} as const;

/** 아빠 돼지: 후반에 출입구로 들어와 과일 준비 소반 ↔ 제사상 아래 과일 접시를 오간다 */
export const DAD = {
  /** 등장 시각(초) */
  ENTER_AT: 60,
  /** 걷는 속도 */
  WALK_SPEED: 52,
  /** 들어와서 과일을 다 깎는 데 걸리는 시간 [최소, 최대] — 다 깎으면 딱 한 번 채우러 온다 */
  PEEL_TIME: [18, 24] as readonly [number, number],
  /** 과일 접시에 닿는 거리 */
  PLACE_REACH: 30,
  PICKUP: 0.7,
  PLACE: 0.6,
  LOOK: 1.8,
  /** 시야 (도, px) */
  VISION: {
    /** 준비 소반에서 과일 깎기 (소반 쪽만 봄, 고개를 들지 않음) */
    WORK: { DEG: 34.4, RANGE: 70 },
    /** 과일 들고 이동 */
    CARRY: { DEG: 63, RANGE: 170 },
    /** 과일 리필 */
    PLACE: { DEG: 68.8, RANGE: 150 },
    /** 주변 감시 */
    LOOK: { DEG: 57.3, RANGE: 190 },
  },
} as const;

/** 엄마·아빠가 서로 길을 막을 때 */
export const YIELD = {
  /** 이 거리(px) 안에서 앞을 막으면 멈춘다 */
  DIST: 16,
  /** 아빠는 기다렸다가 이 시간(초) 뒤 엄마를 피해 경로를 다시 찾는다 */
  DAD_REPLAN: 0.8,
  /** 엄마는 서 있는 아빠가 막으면 이 시간 뒤 돌아간다 */
  MOM_REPLAN: 0.3,
} as const;

export type WatchPattern = 'glance' | 'sweepLR' | 'sweepRL' | 'stare' | 'side' | 'fake' | 'double';

export interface DifficultyTier {
  name: string;
  /** 이 시각(초)부터 */
  from: number;
  /** 앉은 감시와 감시 사이 전 부치는 시간 [최소, 최대] */
  interval: readonly [number, number];
  /** 비정기 순찰 간격 [최소, 최대] (자리에 앉은 뒤부터) */
  patrolInterval: readonly [number, number];
  /** 시야 밖에서 안전할 때 의심도 감소(초당) */
  decay: number;
  /** 감시 직전 뒤집개를 멈추는 예고 시간 (피할 수 없는 감시를 막는 최소 반응 시간) */
  telegraph: number;
  /** 훑어보는 속도(라디안/초) */
  sweepSpeed: number;
  /** 고개를 돌려 목표 방향을 보는 속도(라디안/초) */
  turnSpeed: number;
  /** 정면 확인 시간 */
  glance: number;
  /** 한 방향 응시 시간 */
  stare: number;
  /** 훑어보다 방향을 바꿀 확률 (불규칙한 시야 전환) */
  jitter: number;
  /** 복귀 도중 멈춰 뒤돌아볼 확률 */
  returnStop: number;
  /** 감시 패턴 가중치 */
  weights: Record<WatchPattern, number>;
}

/** 초반 60초(엄마만) / 후반 60초(아빠 등장). 반응 시간(telegraph + VISION.LIFT)은 0.75초 이상 유지. */
export const DIFFICULTY: readonly DifficultyTier[] = [
  {
    name: '초반',
    from: 0,
    interval: [4, 7],
    patrolInterval: [15, 20],
    decay: 5,
    telegraph: 0.8,
    sweepSpeed: 1.1,
    turnSpeed: 3.6,
    glance: 1.0,
    stare: 1.6,
    jitter: 0.15,
    returnStop: PATROL.RETURN_STOP[0],
    weights: { glance: 3, sweepLR: 3, sweepRL: 3, stare: 1.5, side: 2, fake: 1.2, double: 0.5 },
  },
  {
    name: '후반',
    from: 60,
    interval: [2, 4],
    patrolInterval: [8, 12],
    decay: 2,
    telegraph: 0.6,
    sweepSpeed: 1.6,
    turnSpeed: 4.8,
    glance: 1.2,
    stare: 2.2,
    jitter: 0.4,
    returnStop: PATROL.RETURN_STOP[1],
    weights: { glance: 2, sweepLR: 2.5, sweepRL: 2.5, stare: 3, side: 3, fake: 2.5, double: 2.5 },
  },
];

/** 감시 지속 시간(정면 확인·응시)을 매번 이 범위 배수로 흔든다 */
export const DURATION_JITTER: readonly [number, number] = [0.75, 1.3];

/** 연속 감시(double)에서 두 감시 사이에 잠깐 전 부치는 시간 */
export const DOUBLE_GAP = 0.8;
/** 페이크 감시 뒤 다음 감시까지 최소 시간 */
export const FAKE_COOLDOWN = 1.2;

export function tierAt(elapsed: number): DifficultyTier {
  let t = DIFFICULTY[0];
  for (const d of DIFFICULTY) if (elapsed >= d.from) t = d;
  return t;
}

/**
 * 히든 해피엔딩 (게임 안 어디에도 조건을 알려 주지 않는다).
 * 점수가 HAPPY_ENDING_SCORE에 닿는 순간 시작. 연출 시간 합계 약 10~12초.
 */
export const HAPPY_ENDING_SCORE = 200;
export const ENDING = {
  /** 놀라서 멈추는 시간 */
  FREEZE: 0.5,
  /** 다가오는 걸음 속도 */
  WALK_SPEED: 85,
  /** 플레이어 옆에 서는 거리 */
  SIDE_DIST: 20,
  /** 다가오는 데 이만큼 넘게 걸리면 대사를 먼저 시작 */
  MAX_GATHER: 2.0,
  /** 대사 (말한 사람, 문장, 표시 시간) */
  TENSE: [
    { who: 'mom', text: '음식이 다 어디 갔어!!!', t: 1.1 },
    { who: 'dad', text: '네가 다 먹은 거야?!?!', t: 1.1 },
    { who: 'player', text: '......', t: 0.9 },
  ],
  SILENCE: 0.9,
  HAPPY: [
    { who: 'mom', text: '아유, 그렇게 맛있었어?', t: 1.2 },
    { who: 'mom', text: '음식 많으니까 더 먹어~', t: 1.2 },
    { who: 'dad', text: '다음부터는 몰래 먹지 말고 달라고 해!', t: 1.7 },
  ],
  /** 마지막 문구 페이드 */
  FADE: 1.5,
  FINAL_TEXT: '몰래 먹을 필요 없었잖아!',
} as const;

/** 엄마 대사 */
export const LINES = {
  curious: ['뭔가 이상한데?', '흠…?', '방금 뭐가 지나갔나?'],
  angry: ['거기서 뭐 하니?', '제사상에 손대면 안 된다!', '누구야?!'],
  focus: '딱 기다려! 지켜본다!',
  focusEnd: '…내가 잘못 봤나?',
  busted: '제사상 음식을 먹다니!!',
  depleted: '어? 왜 이렇게 줄었지?',
  jeonGone: '전이 벌써 없어졌네?',
  refill: '전 더 놓고 와야지~',
  patrol: '어디 한번 볼까…',
  spotted: '거기 누구니?',
  dadEnter: '과일 가져왔어~',
  dadSpotted: '응? 거기 누구야?',
} as const;

/** 결과 칭호 (점수 기준) */
export const TITLES = [
  { min: 0, name: '얌전한 손님' },
  { min: 40, name: '꼬마 서리꾼' },
  { min: 90, name: '날쌘 젓가락' },
  { min: 130, name: '눈치 백단' },
  { min: 180, name: '제사상 털이범' },
  { min: 200, name: '전설의 차례상 도둑' },
] as const;

export const STATS_KEY = 'hanok.jesa.stats.v1';
export const SETTINGS_KEY = 'hanok.jesa.settings.v1';

/** 진동 패턴(ms) */
export const VIBRATION = {
  EAT: [20],
  WARN: [40, 40, 40],
  FOCUS: [120, 60, 120],
  BUSTED: [300],
} as const;

/** 효과음 볼륨 */
export const AUDIO = {
  MASTER: 0.8,
  SIZZLE: 0.014,
  BUBBLE: 0.022,
} as const;

/** 앉은 감시 시야 각도(°) — 경과 시간에 따라 */
export function watchDegAt(elapsed: number): number {
  let d = VISION.WATCH.DEG_STEPS[0].deg;
  for (const s of VISION.WATCH.DEG_STEPS) if (elapsed >= s.from) d = s.deg;
  return d;
}
