// 게임 규칙. 화면·입력과 분리된 순수 상태 기계라 테스트로 검증할 수 있다.
//
// 핵심: 엄마와 오빠의 행동을 보고 판단하는 눈치싸움
//  - 바구니의 전은 고정 위치의 개별 객체. 손 닿는 범위의 전만 먹을 수 있고, 먹으면 그 자리만 빈다.
//  - 엄마는 전을 부치다가 주변 살피기 · 갑자기 뒤돌아보기 · 집중 감시(가끔 페이크) · 다가가기 · 리필을 한다.
//    모든 행동은 판정 전에 전조(젓가락 멈춤, 고개 돌림, 상체 들기)가 있다.
//  - 엄마가 볼 때 먹다가 걸리면 '전 그만 먹으랬지!!' 의심도 +45, 5초 동안 얼어붙어 움직일 수 없다.
//    전을 먹을 때도 의심도가 조금씩 오르고, 쉬면 초당 7씩 내려간다.
//  - 의심도 100 → '엄마가 의심해!' 1초 전조 뒤 5초 집중 감시. 그동안 새로 먹다 걸리면 탈락, 넘기면 의심도 50.
//  - 엄마가 리필하면 소쿠리의 전이 처음보다 더 많이 쌓인다 (종류마다 최대 12개).
//  - 오빠는 예고(발소리) 뒤 지나가며, 먹는 걸 실제로 보면 '너 뭐 먹어?' → 반응 시간 안에 멈추면 넘어가고, 계속 먹으면 고자질한다.
//  - 연속으로 먹으면 콤보 배율, 뜨거운 전은 호호 불어 빨리 식힐 수 있다.
//  - 마지막 10초: 손님이 와서 엄마가 자리를 비우는 피버 타임.
//  - 60초가 끝났을 때 5개 이상 먹었으면 성공.

import {
  APPROACH,
  AUDIO,
  BASKET,
  COMBO,
  COUNTDOWN_DURATION,
  FEVER,
  FOCUS,
  FRESH,
  GAME,
  GLANCE,
  GOAL,
  JEON_TYPES,
  KID,
  MAX_FRAME_DT,
  MOM,
  MOM_ACT,
  MOM_LINES,
  MOM_POSE,
  OPPA,
  QUICK,
  REFILL,
  REFILL_TIME,
  SUSPECT,
  SUSPICION,
  SCORE,
  SIGHT,
  WORLD,
  suspicionOf,
  tickInterval,
  MISSION,
  missionBonus,
  type MissionDef,
} from './constants';

export type Phase = 'idle' | 'countdown' | 'play' | 'end' | 'result';

export type MomState =
  | 'cook' // 전 부치기
  | 'glance' // 주변 살피기 (고개만 천천히)
  | 'quickStop' // 갑자기 뒤돌아보기 전조: 뒤집개 멈칫
  | 'quickLook' // 휙 돌아봄 (판정)
  | 'focusStop' // 집중 감시 전조 1: 뒤집개 멈춤
  | 'focusSuspect' // 전조 2: 수상한 표정
  | 'fakeBack' // 페이크: '…아닌가?' 하고 다시 부침
  | 'focusRise' // 진짜: 상체를 듦
  | 'focusSweep' // 판정: 훑어봄
  | 'focusStare' // 판정: 빤히 봄
  | 'approachLean' // 다가가기 전조: 아이 쪽으로 상체를 쭉
  | 'approachLook' // 가까이서 봄 (판정)
  | 'refill' // 소쿠리에 전 채우기 (판정 없음)
  | 'react' // 오빠의 고자질에 놀람
  | 'suspectTurn' // 의심도 100: '엄마가 의심해!' 돌아봄 (판정 없음)
  | 'suspectWatch' // 의심 집중 감시 (판정, 걸리면 탈락)
  | 'angry' // 걸림 / 탈락
  | 'leaveAlert' // 피버: 초인종 소리에 '!'
  | 'leave' // 피버: 현관으로 나감
  | 'away' // 피버: 자리 비움
  | 'happy'; // 고득점 엔딩: 돌아와서 웃음

export type EatState = 'idle' | 'reach' | 'chew' | 'swallow';

/** 엄마에게 걸리지 않은 뒤의 시치미 모션 */
export const SMUG_POSES = ['whistle', 'lookUp', 'scratch', 'handsBack', 'toeTap'] as const;
export type SmugPose = (typeof SMUG_POSES)[number];

export type OppaPhase = 'none' | 'wait' | 'warn' | 'walk' | 'pause' | 'spot' | 'point' | 'done';

/** 탈락·실패 원인 */
export type Cause = { kind: 'caught' } | { kind: 'tooFew' } | null;

export interface FrameInput {
  /** 전 먹기 버튼을 누르고 있는가 */
  eat: boolean;
  /** -1 왼쪽, 0 정지, +1 오른쪽 */
  dir: number;
  /** 이번 프레임에 호호 분 횟수 */
  /** 이번 프레임에 '전 나눠주기'를 눌렀는가 */
}

export type SimEvent =
  | 'countdownTick'
  | 'start'
  | 'clockTick'
  | 'heartbeat'
  | 'grab'
  | 'swallow'
  | 'combo'
  | 'focus' // 엄마의 감시성 행동 시작 (전조)
  | 'look' // 판정 시작 (짧은 경고음)
  | 'refill'
  | 'focusClear'
  | 'fake'
  | 'whistle'
  | 'caught'
  | 'glanceSeen'
  | 'suspect' // 의심도 100: 엄마가 의심해!
  | 'suspectClear'
  | 'momLine'
  | 'gaugeHidden'
  | 'refillTime'
  | 'hotBite'
  | 'oppaWarn'
  | 'oppaEnter'
  | 'step'
  | 'oppaSpot'
  | 'oppaMiss'
  | 'tattle'
  | 'missionDone'
  | 'doorbell'
  | 'feverStart'
  | 'busted'
  | 'cleared'
  | 'tooFew'
  | 'end'
  | 'result'
;

/** 바구니 속 전 하나 (고정 위치) */
export interface Slot {
  type: number;
  x: number;
  dy: number;
  variant: number;
  has: boolean;
  /** 갓 나온 뜨거운 전 */
  fresh: boolean;
  /** 식기까지 남은 시간 (0이면 식지 않는 상태로 둠) */
  heat: number;
}


export interface Sim {
  phase: Phase;
  paused: boolean;
  clock: number;
  phaseTime: number;
  elapsed: number;
  tickT: number;
  beatT: number;
  /** 입이 비고 먹지 않은 채 지난 시간 */
  calmT: number;
  lastRefill: { type: number; count: number; t: number } | null;
  refillTime: { phase: 'wait' | 'on' | 'done'; t: number };

  suspicion: number;
  gaugeHidden: boolean;
  lastCause: Cause;

  kid: {
    x: number;
    moving: boolean;
    headDown: boolean;
    eat: EatState;
    reach: number;
    slot: number;
    chew: number;
    mouthType: number;
    mouthFresh: boolean;
    /** 뜨거운 전: 보통보다 더 씹어야 하는 남은 시간 (호호 불면 줄어듦) */
    /** 이 전을 입에 넣은 시각 (경과 초) — 의심 감시 전에 문 전은 봐준다 */
    grabAt: number;
    stun: number;
    smug: SmugPose | null;
    smugT: number;
  };
  slots: Slot[];
  mom: {
    state: MomState;
    t: number;
    duration: number;
    /** 다음 행동까지 남은 시간 (전 부칠 때만 줄어듦) */
    nextActIn: number;
    /** 이번 행동에서 이미 걸렸는가 (1회당 한 번) */
    caughtThis: boolean;
    /** 시야가 보인 지 몇 초 (그리기와 판정이 같이 쓴다) */
    sightT: number;
    /** 걸린 뒤 시야를 더 보여 줄 남은 시간과 그때 시야 중심 */
    sightHold: number;
    sightHoldC: number;
    /** 이번 집중 감시가 페이크인가 (전조 단계에서 정해짐) */
    fake: boolean;
    /** 주변 살피기 방향 (-1 / 1) */
    glanceDir: number;
    /** 집중 감시가 먼저 훑는 쪽 (-1 왼쪽 · 1 오른쪽): '?'가 뜨는 쪽 */
    side: number;
    /** 리필할 종류 */
    refillType: number;
    /** 의심 감시가 시작된 시각 */
    watchFrom: number;
    lean: number;
    rise: number;
    gaze: number;
    /** 자리 비움(피버)용 옆으로 나간 거리 */
    away: number;
    line: string;
    lineT: number;
    lineLevel: number;
    lineCooldown: number;
  };
  oppa: {
    phase: OppaPhase;
    at: number;
    x: number;
    dir: number;
    t: number;
    stepT: number;
    /** 이번 판 걷는 속도 (칸/초) */
    speed: number;
    /** 멈춰 두리번거릴 x (없으면 NaN) */
    pauseX: number;
    /** 이미 한 번 발견했는가 (한 번만) */
    spotted: boolean;
    tattled: boolean;
    /** 전을 받아 먹음 */
    /** 나눠 준 전 종류 */
    line: string;
  };
  /** 콤보: 현재 연속 수, 마지막으로 다 먹은 뒤 경과, 최고 */
  combo: { n: number; since: number; best: number };
  /** 미션 줄: queue[0]이 지금 미션, progress는 그 미션 진행도 */
  missions: { queue: MissionDef[]; progress: number; cleared: number; bonus: number; next: number };
  /** 방금 깬 미션 (화면 팝업용) */
  lastMission: MissionDef | null;
  /** 뜨거운 전 먹은 수 · 걸리지 않고 연속으로 먹은 수 (미션용) */
  hotEaten: number;
  /** 방금 삼킨 전으로 받은 점수 (기본 + 콤보) — 화면 팝업용 */
  lastGain: { base: number; bonus: number; hot: boolean; combo: number };
  cleanRun: number;
  cleanBest: number;
  fever: { phase: 'wait' | 'alert' | 'leave' | 'on'; t: number };
  /** 종류별 '얼마 안 남았어' 경고를 한 단계씩 한 번만 알림 (0 없음 · 1 적음 · 2 마지막) */
  eaten: number;
  byType: number[];
  score: number;
  gameOver: boolean;
  cleared: boolean;
  /** 튜토리얼 진행 (null이면 본 게임) */
}

export type Rng = () => number;

const seeded = (n: number) => {
  const s = Math.sin(n * 91.7 + 13.3) * 43758.5453;
  return s - Math.floor(s);
};

function createSlots(): Slot[] {
  const slots: Slot[] = [];
  let seed = 1;
  BASKET.GROUP_X.forEach((gx, type) => {
    let placed = 0;
    let tries = 0;
    while (placed < BASKET.MAX_PER_TYPE && tries++ < 800) {
      const x = gx + (seeded(seed++) * 2 - 1) * BASKET.GROUP_HALF;
      const dy = (seeded(seed++) * 2 - 1) * (BASKET.RY - 5);
      const inside = ((x - BASKET.CX) / (BASKET.RX - 6)) ** 2 + (dy / (BASKET.RY - 4)) ** 2 <= 1;
      if (!inside) continue;
      slots.push({ type, x: Math.round(x), dy: Math.round(dy), variant: Math.floor(seeded(seed++) * 6), has: placed < BASKET.START_PER_TYPE, fresh: false, heat: 0 });
      placed++;
    }
  });
  return slots.sort((a, b) => a.dy - b.dy);
}

export function createSim(): Sim {
  return {
    phase: 'idle',
    paused: false,
    clock: 0,
    phaseTime: 0,
    elapsed: 0,
    tickT: 0,
    beatT: 0,
    calmT: 0,
    lastRefill: null,
    refillTime: { phase: 'wait', t: 0 },
    suspicion: 0,
    gaugeHidden: false,
    lastCause: null,
    kid: { x: KID.START_X, moving: false, headDown: false, eat: 'idle', reach: 0, slot: -1, chew: 0, mouthType: -1, mouthFresh: false, grabAt: 0, stun: 0, smug: null, smugT: 0 },
    slots: createSlots(),
    mom: {
      state: 'cook',
      t: 0,
      duration: 999,
      nextActIn: -1,
      caughtThis: false,
      sightT: 0,
      sightHold: 0,
      sightHoldC: 0,
      fake: false,
      glanceDir: 1,
      side: 1,
      refillType: -1,
      watchFrom: 0,
      lean: 0,
      rise: 0,
      gaze: 0,
      away: 0,
      line: '',
      lineT: 0,
      lineLevel: 0,
      lineCooldown: 0,
    },
    oppa: { phase: 'wait', at: -1, x: -20, dir: 1, t: 0, stepT: 0, speed: 36, pauseX: NaN, spotted: false, tattled: false, line: '' },
    combo: { n: 0, since: 99, best: 0 },
    missions: { queue: [], progress: 0, cleared: 0, bonus: 0, next: 1 },
    lastMission: null,
    hotEaten: 0,
    lastGain: { base: 0, bonus: 0, hot: false, combo: 0 },
    cleanRun: 0,
    cleanBest: 0,
    fever: { phase: 'wait', t: 0 },
    eaten: 0,
    byType: JEON_TYPES.map(() => 0),
    score: 0,
    gameOver: false,
    cleared: false,
  };
}

/** 새 판 시작: 모든 상태 초기화 + 이번 판 보너스 미션 */
export function startGame(sim: Sim, rng: Rng = Math.random) {
  const clock = sim.clock;
  Object.assign(sim, createSim(), { phase: 'countdown', clock });
  for (let i = 0; i < MISSION.SHOW; i++) pushMission(sim, rng);
}


export function resetToIdle(sim: Sim) {
  const clock = sim.clock;
  Object.assign(sim, createSim(), { clock });
}

export const isActivePhase = (p: Phase) => p === 'countdown' || p === 'play';
/** 엄마가 감시성 행동 중 (전조 포함) — 심장 박동·연출용 */
export const isFocus = (s: MomState) =>
  s === 'quickStop' || s === 'quickLook' || s === 'focusStop' || s === 'focusSuspect' || s === 'focusRise' || s === 'focusSweep' || s === 'focusStare' || s === 'approachLean' || s === 'approachLook' || s === 'suspectTurn' || s === 'suspectWatch';
/** 엄마가 지금 '보고 있어서' 먹으면 걸리는가 */
export const isLooking = (s: MomState) => s === 'quickLook' || s === 'focusSweep' || s === 'focusStare' || s === 'approachLook' || s === 'suspectWatch';
export const isWatching = (sim: Sim) => isLooking(sim.mom.state);
export const isMouthFull = (sim: Sim) => sim.kid.eat === 'chew' || sim.kid.eat === 'swallow';
export const isEating = (sim: Sim) => sim.kid.headDown || isMouthFull(sim);
export const isFever = (sim: Sim) => sim.fever.phase === 'on';
/** 엄마가 자리를 비움 (피버 준비~피버) */
export const isMomAway = (sim: Sim) => sim.fever.phase !== 'wait';
export const remainingCount = (sim: Sim) => sim.slots.filter((s) => s.has).length;
export const remainingOf = (sim: Sim, type: number) => sim.slots.filter((s) => s.type === type && s.has).length;
export const remainRatio = (sim: Sim, type: number) => remainingOf(sim, type) / BASKET.MAX_PER_TYPE;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const approach = (v: number, target: number, rate: number, dt: number) => v + (target - v) * Math.min(1, rate * dt);
const pick = <T>(arr: readonly T[], rng: Rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
/** 0~1: 게임 진행도 */
const progress = (sim: Sim) => clamp(sim.elapsed / GAME.DURATION, 0, 1);

/** 다음 엄마 행동까지의 간격 */
export function actGap(elapsed: number, rng: Rng): number {
  const k = clamp(elapsed / GAME.DURATION, 0, 1);
  const lo = lerp(MOM_ACT.GAP_EARLY[0], MOM_ACT.GAP_LATE[0], k);
  const hi = lerp(MOM_ACT.GAP_EARLY[1], MOM_ACT.GAP_LATE[1], k);
  return lerp(lo, hi, rng());
}

export const suspicionLevel = (v: number) => (v >= MOM_LINES.HIGH ? 2 : v >= MOM_LINES.MID ? 1 : 0);

/** 지금 미션 진행도 */
export function missionProgress(sim: Sim): number {
  return sim.missions.progress;
}

/** 미션 하나를 줄 끝에 붙인다: 바로 앞 미션과 다른 전, 2~3개 */
function pushMission(sim: Sim, rng: Rng) {
  const m = sim.missions;
  const prev = m.queue.length ? m.queue[m.queue.length - 1].type : -1;
  let type = Math.floor(rng() * JEON_TYPES.length) % JEON_TYPES.length;
  if (type === prev) type = (type + 1 + Math.floor(rng() * (JEON_TYPES.length - 1))) % JEON_TYPES.length;
  const target = MISSION.MIN_TARGET + Math.floor(rng() * (MISSION.MAX_TARGET - MISSION.MIN_TARGET + 1));
  const no = m.next++;
  m.queue.push({ type, target: Math.min(target, MISSION.MAX_TARGET), bonus: missionBonus(no), no });
}

/** 지금 미션의 전이 소쿠리에 모자라면 (리필 전이라도 막히지 않게) 남은 게 넉넉한 전으로 바꾼다 */
function keepMissionDoable(sim: Sim) {
  const cur = sim.missions.queue[0];
  if (!cur) return;
  const need = cur.target - sim.missions.progress;
  if (remainingOf(sim, cur.type) >= need) return;
  let best = cur.type;
  for (let t = 0; t < JEON_TYPES.length; t++) if (remainingOf(sim, t) > remainingOf(sim, best)) best = t;
  if (best !== cur.type) {
    cur.type = best;
    sim.missions.progress = 0;
  }
}

/** 전을 삼켰을 때: 지금 미션의 전이면 진행, 다 채우면 보너스 + 다음 미션 */
function onSwallowMission(sim: Sim, type: number, events: SimEvent[], rng: Rng = Math.random) {
  const m = sim.missions;
  const cur = m.queue[0];
  if (!cur || type !== cur.type) {
    keepMissionDoable(sim);
    return;
  }
  m.progress += 1;
  if (m.progress >= cur.target) {
    sim.score += cur.bonus;
    m.bonus += cur.bonus;
    m.cleared += 1;
    sim.lastMission = cur;
    m.queue.shift();
    m.progress = 0;
    pushMission(sim, rng);
    events.push('missionDone');
  }
  keepMissionDoable(sim);
}

function say(sim: Sim, line: string, time: number = MOM_LINES.SHOW_TIME) {
  sim.mom.line = line;
  sim.mom.lineT = time;
}

/** 탈락: 엄마가 화내며 원인에 맞는 대사 */
function bust(sim: Sim, cause: Cause, line: string, events: SimEvent[]) {
  if (sim.gameOver) return;
  sim.gameOver = true;
  sim.lastCause = cause;
  say(sim, line, 99);
  setMom(sim, 'angry', 99);
  events.push('busted');
}

/** 의심도를 올린다 (피버 중·의심 감시 중에는 그대로). 100이 돼도 바로 탈락하지 않는다 */
function addSuspicion(sim: Sim, amount: number) {
  if (isFever(sim) || sim.mom.state === 'suspectTurn' || sim.mom.state === 'suspectWatch') return;
  sim.suspicion = clamp(sim.suspicion + amount, 0, SUSPICION.MAX);
}

/** 들킴: 콤보·연속 기록 초기화 */
function breakRun(sim: Sim) {
  sim.combo.n = 0;
  sim.combo.since = 99;
  sim.cleanRun = 0;
}

/** 리필: 가득 차지 않은 종류 중 하나를 골라 2~4개 (뜨거운 전) */
export function refillOne(sim: Sim, rng: Rng, events: SimEvent[], type = -1) {
  const types = BASKET.GROUP_X.map((_, t) => t).filter((t) => remainingOf(sim, t) < BASKET.MAX_PER_TYPE);
  if (types.length === 0) return;
  // 가장 많이 빈 종류를 조금 더 자주 고른다
  const t = type >= 0 && types.includes(type) ? type : rng() < 0.6 ? types.reduce((a, b) => (remainingOf(sim, a) <= remainingOf(sim, b) ? a : b)) : pick(types, rng);
  const want = REFILL.MIN + Math.min(REFILL.MAX - REFILL.MIN, Math.floor(rng() * (REFILL.MAX - REFILL.MIN + 1)));
  const empty = sim.slots.filter((s) => s.type === t && !s.has);
  for (let i = empty.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [empty[i], empty[j]] = [empty[j], empty[i]];
  }
  const n = Math.min(want, empty.length);
  // 후반(FRESH.FROM초 이후) 리필만 갓 부친 뜨거운 전
  const hot = sim.elapsed >= FRESH.FROM;
  for (let i = 0; i < n; i++) {
    empty[i].has = true;
    empty[i].fresh = hot;
    empty[i].heat = hot ? FRESH.COOL_TIME : 0;
  }
  sim.lastRefill = { type: t, count: n, t: 0 };
  events.push('refill');
}

function setMom(sim: Sim, state: MomState, duration: number) {
  sim.mom.state = state;
  sim.mom.t = 0;
  sim.mom.duration = duration;
  if (isLooking(state) || state === 'glance') sim.mom.caughtThis = false;
}

function backToCook(sim: Sim, rng: Rng) {
  setMom(sim, 'cook', 999);
  sim.mom.nextActIn = actGap(sim.elapsed, rng);
}

/** 엄마가 볼 때 걸리지 않고 넘어감 → 시치미 */
function clearLook(sim: Sim, rng: Rng, events: SimEvent[]) {
  const k = sim.kid;
  if (!sim.mom.caughtThis && k.stun === 0 && !isEating(sim)) {
    k.smug = pick(SMUG_POSES, rng);
    k.smugT = 0;
    events.push('focusClear');
    if (k.smug === 'whistle') events.push('whistle');
  }
}

// ───────── 엄마 ─────────

type Act = 'glance' | 'quick' | 'focus' | 'approach' | 'refill';

function pickAct(sim: Sim, rng: Rng): Act {
  const w = MOM_ACT.WEIGHT;
  const empties = sim.slots.filter((s) => !s.has).length;
  const opts: [Act, number][] = [
    ['glance', w.glance],
    ['quick', w.quick * lerp(0.8, 1.3, progress(sim))],
    ['focus', w.focus],
    ['approach', sim.suspicion >= MOM_ACT.APPROACH_FROM ? w.approach : 0],
    ['refill', empties >= REFILL.NEED_EMPTY && sim.refillTime.phase !== 'on' ? w.refill : 0],
  ];
  const total = opts.reduce((a, [, v]) => a + v, 0);
  let r = rng() * total;
  for (const [a, v] of opts) {
    if ((r -= v) < 0) return a;
  }
  return 'glance';
}

function startAct(sim: Sim, act: Act, rng: Rng, events: SimEvent[]) {
  const m = sim.mom;
  switch (act) {
    case 'glance':
      m.glanceDir = rng() < 0.5 ? -1 : 1;
      setMom(sim, 'glance', GLANCE.DURATION);
      break;
    case 'quick':
      setMom(sim, 'quickStop', QUICK.STOP);
      events.push('focus');
      break;
    case 'focus':
      m.fake = rng() < lerp(FOCUS.FAKE_EARLY, FOCUS.FAKE_LATE, progress(sim));
      // 규칙: '?'가 뜬 쪽부터 훑고, 그쪽을 지켜본다 (반대쪽이 안전)
      m.side = rng() < 0.5 ? -1 : 1;
      setMom(sim, 'focusStop', FOCUS.STOP);
      sim.beatT = AUDIO.HEARTBEAT_EVERY;
      events.push('focus');
      break;
    case 'approach':
      setMom(sim, 'approachLean', APPROACH.LEAN);
      sim.beatT = AUDIO.HEARTBEAT_EVERY;
      events.push('focus');
      break;
    case 'refill':
      setMom(sim, 'refill', REFILL.DURATION);
      break;
  }
}

/** 게임 방법 그림용: 엄마 행동을 바로 시킨다 (페이크 없음) */
export function forceAct(sim: Sim, act: 'glance' | 'quick' | 'focus' | 'approach' | 'refill') {
  startAct(sim, act, () => 0.99, []);
}

function startSuspect(sim: Sim, events: SimEvent[]) {
  setMom(sim, 'suspectTurn', SUSPECT.TURN);
  say(sim, SUSPECT.LINE, SUSPECT.TURN + SUSPECT.WATCH);
  sim.beatT = AUDIO.HEARTBEAT_EVERY;
  events.push('suspect');
}

function stepMom(sim: Sim, dt: number, rng: Rng, events: SimEvent[]) {
  const m = sim.mom;
  m.t += dt;
  if (m.nextActIn < 0) m.nextActIn = lerp(MOM_ACT.FIRST[0], MOM_ACT.FIRST[1], rng());

  if (m.state === 'cook') {
    // 의심도 100이면 무엇보다 먼저 의심 감시
    if (sim.suspicion >= SUSPICION.MAX) {
      startSuspect(sim, events);
    } else {
      // 오빠가 예고·지나가는 동안, 리필 타임 동안은 행동을 미룬다 (이벤트가 겹치지 않게)
      const oppaBusy = sim.oppa.phase === 'warn' || sim.oppa.phase === 'walk' || sim.oppa.phase === 'pause' || sim.oppa.phase === 'spot' || sim.oppa.phase === 'point';
      if (!oppaBusy && sim.refillTime.phase !== 'on') m.nextActIn -= dt;
      if (m.nextActIn <= 0) startAct(sim, pickAct(sim, rng), rng, events);
    }
  } else if (m.t >= m.duration) {
    switch (m.state) {
      case 'glance':
        backToCook(sim, rng);
        break;
      case 'quickStop':
        setMom(sim, 'quickLook', QUICK.LOOK);
        events.push('look');
        break;
      case 'quickLook':
        clearLook(sim, rng, events);
        backToCook(sim, rng);
        break;
      case 'focusStop':
        setMom(sim, 'focusSuspect', FOCUS.SUSPECT);
        break;
      case 'focusSuspect':
        if (m.fake) {
          setMom(sim, 'fakeBack', FOCUS.FAKE_BACK);
          say(sim, MOM_LINES.FAKE_LINE, 1.2);
          events.push('fake');
        } else setMom(sim, 'focusRise', FOCUS.RISE);
        break;
      case 'fakeBack':
        backToCook(sim, rng);
        break;
      case 'focusRise':
        setMom(sim, 'focusSweep', FOCUS.SWEEP);
        events.push('look');
        break;
      case 'focusSweep':
        setMom(sim, 'focusStare', lerp(FOCUS.STARE_MIN, FOCUS.STARE_MAX, rng()));
        break;
      case 'focusStare':
      case 'approachLook':
        clearLook(sim, rng, events);
        backToCook(sim, rng);
        break;
      case 'approachLean':
        setMom(sim, 'approachLook', APPROACH.LOOK);
        events.push('look');
        break;
      case 'refill':
        refillOne(sim, rng, events, m.refillType);
        backToCook(sim, rng);
        break;
      case 'suspectTurn':
        m.watchFrom = sim.elapsed;
        setMom(sim, 'suspectWatch', SUSPECT.WATCH);
        events.push('look');
        break;
      case 'suspectWatch':
        // 무사히 넘김: 의심도 50
        clearLook(sim, rng, events);
        sim.suspicion = SUSPICION.AFTER_SUSPECT;
        m.line = '';
        m.lineT = 0;
        events.push('suspectClear');
        backToCook(sim, rng);
        break;
      case 'react':
      case 'angry':
        backToCook(sim, rng);
        if (m.nextActIn < 1.5) m.nextActIn = 1.5;
        break;
    }
  }
  stepMomLine(sim, dt, events);
  stepMomPose(sim, dt);
}

/** 의심도 혼잣말: 가끔, 전 부칠 때만 */
function stepMomLine(sim: Sim, dt: number, events: SimEvent[]) {
  const m = sim.mom;
  if (m.lineT > 0) {
    m.lineT -= dt;
    if (m.lineT <= 0) m.line = '';
  }
  m.lineCooldown = Math.max(0, m.lineCooldown - dt);
  const level = suspicionLevel(sim.suspicion);
  if (m.state !== 'cook' || sim.gameOver) {
    m.lineLevel = Math.min(m.lineLevel, level);
    return;
  }
  const rising = level > m.lineLevel;
  if (level > 0 && rising && m.lineCooldown === 0 && m.lineT <= 0) {
    say(sim, level === 2 ? MOM_LINES.HIGH_LINE : MOM_LINES.MID_LINE);
    m.lineCooldown = MOM_LINES.COOLDOWN;
    events.push('momLine');
  }
  m.lineLevel = level;
}

/** 엄마 자세(상체·시선)를 상태 목표로 부드럽게 옮긴다 */
function stepMomPose(sim: Sim, dt: number) {
  const m = sim.mom;
  let lean = 0;
  let rise = 0;
  let gaze = 0;
  let away = 0;
  const toKid = clamp((sim.kid.x - MOM.BASE_X) / 52, -1, 1);
  const k = clamp(m.t / Math.max(0.01, m.duration), 0, 1);
  switch (m.state) {
    case 'glance':
      // 천천히 한쪽으로 돌렸다가 돌아옴
      gaze = m.glanceDir * Math.sin(k * Math.PI) * 0.9;
      lean = gaze * 2;
      break;
    case 'quickStop':
      // 멈칫: 고개가 살짝 아이 쪽으로
      gaze = toKid * 0.25;
      break;
    case 'quickLook':
      gaze = toKid;
      lean = toKid * 3;
      rise = -2;
      break;
    case 'fakeBack':
      gaze = 0;
      break;
    case 'react':
      rise = MOM_POSE.REACT_RISE;
      gaze = toKid * 0.6;
      lean = toKid * 4;
      break;
    case 'focusSuspect':
      gaze = m.side * 0.25;
      break;
    case 'focusRise':
      rise = MOM_POSE.FOCUS_RISE;
      gaze = m.side * 0.9 * Math.min(1, m.t / FOCUS.RISE);
      break;
    case 'focusSweep':
      // '?' 쪽 끝 → 가운데를 조금 넘는 데까지 (반대쪽 끝은 안 본다)
      rise = MOM_POSE.FOCUS_RISE;
      gaze = lerp(m.side, -m.side * 0.2, k);
      lean = gaze * 4;
      break;
    case 'focusStare':
      // '?' 쪽을 지켜본다
      rise = MOM_POSE.FOCUS_RISE;
      gaze = m.side * 0.6;
      break;
    case 'approachLean':
    case 'approachLook':
      rise = MOM_POSE.APPROACH_RISE;
      gaze = toKid;
      lean = toKid * 9;
      break;
    case 'suspectTurn':
    case 'suspectWatch':
      rise = MOM_POSE.FOCUS_RISE;
      gaze = toKid * 0.8;
      lean = toKid * 5;
      break;
    case 'refill':
      lean = 4;
      gaze = 0.2;
      break;
    case 'angry':
      rise = MOM_POSE.ANGRY_RISE;
      lean = toKid * 6;
      gaze = toKid;
      break;
    case 'leaveAlert':
      rise = -3;
      gaze = 1;
      break;
    case 'leave':
    case 'away':
      gaze = 1;
      away = 1;
      break;
    case 'happy':
      rise = -2;
      gaze = toKid * 0.5;
      break;
  }
  m.lean = approach(m.lean, lean, MOM_POSE.LEAN_RATE, dt);
  m.rise = approach(m.rise, rise, MOM_POSE.LEAN_RATE, dt);
  m.gaze = m.state === 'focusSweep' ? gaze : approach(m.gaze, gaze, MOM_POSE.GAZE_RATE, dt);
  // 나가기: LEAVE 동안 0→1, 돌아오기(happy): 1→0
  const target = m.state === 'leave' ? Math.min(1, m.t / FEVER.LEAVE) : m.state === 'away' ? 1 : m.state === 'happy' ? Math.max(0, 1 - m.t / 0.9) : 0;
  m.away = away || m.state === 'happy' ? target : approach(m.away, 0, 8, dt);
}

/** 엄마가 볼 때 판정 */
function checkLook(sim: Sim, events: SimEvent[]) {
  const m = sim.mom;
  const k = sim.kid;
  if (isFever(sim) || m.caughtThis) return;
  // 화면에 그린 노란 시야가 눈에서 다 뻗어 나온 뒤(GRACE), 그 안(시선 중심 ± HALF_PX)에서 먹고 있을 때만 들킨다
  if (!sightOn(sim) || m.sightT < SIGHT.GRACE || !isEating(sim) || !inSight(sim)) return;
  m.sightHold = SIGHT.HOLD;
  m.sightHoldC = sightCenterX(sim);
  if (m.state === 'suspectWatch') {
    // 빨간 시야(의심 감시): 집거나, 옆으로 돌아 오물오물 씹거나, 삼키는 중이면 모두 들킨다
    k.stun = KID.STUN;
    bust(sim, { kind: 'caught' }, SUSPECT.BUSTED_LINE, events);
    events.push('caught');
    return;
  }
  m.caughtThis = true;
  k.stun = KID.STUN;
  k.smug = null;
  breakRun(sim);
  events.push('caught');
  addSuspicion(sim, SUSPICION.FOCUS_CAUGHT);
  setMom(sim, 'angry', FOCUS.CAUGHT_REACT);
  say(sim, MOM_LINES.CAUGHT_LINE, FOCUS.CAUGHT_REACT + 0.6);
  m.caughtThis = true;
  if (k.eat === 'reach') {
    k.eat = 'idle';
    k.reach = 0;
    k.slot = -1;
  }
  k.headDown = false;
}

// ───────── 오빠 ─────────


function oppaBeginWalk(sim: Sim, rng: Rng, events: SimEvent[]) {
  const o = sim.oppa;
  o.x = o.dir > 0 ? -14 : WORLD.WIDTH + 14;
  o.t = 0;
  o.stepT = 0;
  o.speed = (WORLD.WIDTH + 28) / lerp(OPPA.WALK_TIME[0], OPPA.WALK_TIME[1], rng());
  o.pauseX = rng() < OPPA.PAUSE_CHANCE ? lerp(30, WORLD.WIDTH - 30, rng()) : NaN;
  o.phase = 'walk';
  events.push('oppaEnter');
}

function stepOppa(sim: Sim, dt: number, rng: Rng, events: SimEvent[]) {
  const o = sim.oppa;
  const m = sim.mom;
  if (o.phase === 'wait' && o.at < 0) o.at = lerp(OPPA.AT_MIN, OPPA.AT_MAX, rng()) * GAME.DURATION;
  if (o.phase === 'none' || o.phase === 'done') return;
  if (o.phase === 'wait') {
    // 엄마가 전만 부치고 있을 때 예고 시작 (감시·리필 타임과 겹치지 않게)
    if (sim.elapsed >= o.at && m.state === 'cook' && sim.refillTime.phase !== 'on' && !isMomAway(sim)) {
      o.dir = rng() < 0.5 ? 1 : -1;
      o.phase = 'warn';
      o.t = 0;
      m.nextActIn = Math.max(m.nextActIn, 1);
      events.push('oppaWarn');
    }
    return;
  }
  o.t += dt;
  if (o.phase === 'warn') {
    o.stepT += dt;
    if (o.stepT >= OPPA.STEP_EVERY * 1.6) {
      o.stepT = 0;
      events.push('step');
    }
    if (o.t >= OPPA.WARN) oppaBeginWalk(sim, rng, events);
    return;
  }
  if (o.phase === 'walk' || o.phase === 'pause') {
    if (o.phase === 'walk') {
      o.x += o.dir * o.speed * dt;
      o.stepT += dt;
      if (o.stepT >= OPPA.STEP_EVERY) {
        o.stepT -= OPPA.STEP_EVERY;
        events.push('step');
      }
      if (!Number.isNaN(o.pauseX) && (o.dir > 0 ? o.x >= o.pauseX : o.x <= o.pauseX)) {
        o.pauseX = NaN;
        o.phase = 'pause';
        o.t = 0;
      }
    } else if (o.t >= OPPA.PAUSE_TIME) {
      o.phase = 'walk';
      o.t = 0;
    }
    // 실제로 보았을 때만: 화면 안, 앞쪽(또는 바로 옆) SIGHT 안에서 먹고 있음
    const dx = sim.kid.x - o.x;
    const onScreen = o.x > 4 && o.x < WORLD.WIDTH - 4;
    const ahead = dx * o.dir > -8 && Math.abs(dx) <= OPPA.SIGHT;
    if (!o.spotted && onScreen && ahead && isEating(sim) && !isFever(sim)) {
      o.spotted = true;
      o.phase = 'spot';
      o.t = 0;
      o.line = OPPA.SPOT_LINE;
      events.push('oppaSpot');
    }
    if ((o.dir > 0 && o.x > WORLD.WIDTH + 16) || (o.dir < 0 && o.x < -16)) o.phase = 'done';
    return;
  }
  if (o.phase === 'spot') {
    const reactTime = OPPA.REACT;
    if (o.t >= reactTime) {
      if (isEating(sim) && !isFever(sim)) {
        o.tattled = true;
        o.phase = 'point';
        o.t = 0;
        o.line = OPPA.LINE;
        breakRun(sim);
        events.push('tattle');
        if (m.state === 'cook' || m.state === 'glance') setMom(sim, 'react', OPPA.MOM_REACT);
        addSuspicion(sim, SUSPICION.OPPA_TATTLE);
      } else {
        o.phase = 'walk';
        o.t = 0;
        o.line = OPPA.MISS_LINE;
        events.push('oppaMiss');
      }
    }
    return;
  }
  if (o.phase === 'point' && o.t >= OPPA.POINT_TIME) {
    o.phase = 'walk';
    o.t = 0;
    o.line = '';
  }
}

// ───────── 아이 ─────────

/** 손이 닿는 범위 안에서 가장 가까운, 아직 남아 있는 전 */
export function nearestSlot(sim: Sim, x: number): number {
  let best = -1;
  let bestD = KID.REACH_RANGE + 1e-6;
  sim.slots.forEach((s, i) => {
    const d = Math.abs(s.x - x);
    if (s.has && d <= bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

function stepKid(sim: Sim, dt: number, input: FrameInput, events: SimEvent[]) {
  const k = sim.kid;
  if (k.stun > 0) k.stun = Math.max(0, k.stun - dt);
  const canAct = k.stun === 0;
  const speed = isFever(sim) ? FEVER.EAT_SPEED : 1;

  if (k.smug) {
    k.smugT += dt;
    if (input.eat || input.dir !== 0 || k.smugT >= KID.SMUG_TIME) {
      k.smug = null;
      k.smugT = 0;
    }
  }

  const prevX = k.x;
  const dir = canAct ? Math.sign(input.dir) : 0;
  k.x = clamp(k.x + dir * KID.SPEED * dt, KID.MIN_X, KID.MAX_X);
  k.moving = Math.abs(k.x - prevX) > 1e-6;
  k.headDown = canAct && input.eat;
  sim.combo.since += dt;
  if (sim.combo.n > 0 && sim.combo.since > COMBO.WINDOW && k.eat === 'idle') sim.combo.n = 0;

  switch (k.eat) {
    case 'idle':
      if (k.headDown) {
        k.eat = 'reach';
        k.reach = 0;
        k.slot = nearestSlot(sim, k.x);
      }
      break;
    case 'reach':
      if (!k.headDown) {
        k.eat = 'idle';
        k.reach = 0;
        k.slot = -1;
        break;
      }
      if (k.moving) {
        k.reach = 0;
        k.slot = nearestSlot(sim, k.x);
        break;
      }
      k.reach += (dt * speed) / KID.REACH_TIME;
      if (k.reach >= 1) {
        const s = sim.slots[k.slot];
        if (s && s.has && Math.abs(s.x - k.x) <= KID.REACH_RANGE) {
          s.has = false;
          k.mouthType = s.type;
          k.mouthFresh = s.fresh;
          s.fresh = false;
          k.grabAt = sim.elapsed;
          k.eat = 'chew';
          k.chew = 0;
          k.reach = 0;
          // 콤보: 지난 전을 다 먹고 WINDOW초 안에 집으면 이어진다
          sim.combo.n = sim.combo.n > 0 && sim.combo.since <= COMBO.WINDOW ? sim.combo.n + 1 : 1;
          sim.combo.best = Math.max(sim.combo.best, sim.combo.n);
          if (sim.combo.n >= 2) events.push('combo');
          events.push('grab');
          if (k.mouthFresh) events.push('hotBite');
          addSuspicion(sim, suspicionOf());
        } else {
          k.reach = 0;
          k.slot = nearestSlot(sim, k.x);
        }
      }
      break;
    case 'chew': {
      k.chew += dt * speed;
      if (k.chew >= JEON_TYPES[k.mouthType].eat) {
        k.eat = 'swallow';
        k.chew = 0;
      }
      break;
    }
    case 'swallow':
      k.chew += dt * speed;
      if (k.chew >= KID.SWALLOW_TIME) {
        k.eat = 'idle';
        k.chew = 0;
        sim.eaten += 1;
        sim.byType[k.mouthType] += 1;
        if (k.mouthFresh) sim.hotEaten += 1;
        sim.cleanRun += 1;
        sim.cleanBest = Math.max(sim.cleanBest, sim.cleanRun);
        addGain(sim, k.mouthFresh);
        sim.combo.since = 0;
        const swallowed = k.mouthType;
        k.mouthType = -1;
        k.mouthFresh = false;
        events.push('swallow');
        onSwallowMission(sim, swallowed, events);
      }
      break;
  }
}

/** 의심 감시 시작 시각을 잡을 수 있게 */
export const swallowScore = (_sim: Sim, fresh: boolean) => (fresh ? SCORE.HOT : SCORE.NORMAL);

/** 전 하나 삼킴: 기본(일반 10 / 갓 부친 20) + 콤보 보너스 */
function addGain(sim: Sim, hot: boolean) {
  const base = hot ? SCORE.HOT : SCORE.NORMAL;
  sim.score += base;
  sim.lastGain = { base, bonus: 0, hot, combo: sim.combo.n };
}

/** 엄마 시야 안에 아이가 있는가 (화면의 시야 표시와 같은 계산) */
export function sightCenterX(sim: Sim) {
  return MOM.BASE_X + sim.mom.gaze * SIGHT.GAZE_PX;
}
/** 지금 엄마 시야(노란 빛)가 나와 있는가 — 보는 동작 전부 + 두리번(고개가 충분히 돌아갔을 때) */
export function sightOn(sim: Sim) {
  if (sim.phase !== 'play' || isFever(sim) || sim.gameOver) return false;
  const st = sim.mom.state;
  return isLooking(st) || (st === 'glance' && Math.abs(sim.mom.gaze) > GLANCE.TURN_MIN);
}
/** 그릴 시야: 진하기(뻗어 나오는 중엔 옅게)·중심. 판정은 alpha가 1일 때만 */
export function sightView(sim: Sim): { alpha: number; center: number; reach: number } | null {
  const m = sim.mom;
  if (sightOn(sim)) {
    const r = Math.min(1, m.sightT / SIGHT.GRACE);
    return { alpha: 0.45 + 0.55 * r, center: sightCenterX(sim), reach: r };
  }
  if (m.sightHold > 0) return { alpha: Math.min(1, m.sightHold / 0.3), center: m.sightHoldC, reach: 1 };
  return null;
}
function stepSight(sim: Sim, dt: number) {
  const m = sim.mom;
  m.sightT = sightOn(sim) ? m.sightT + dt : 0;
  m.sightHold = Math.max(0, m.sightHold - dt);
}
export function inSight(sim: Sim) {
  return Math.abs(sim.kid.x - sightCenterX(sim)) <= SIGHT.HALF_PX;
}

function stepCool(sim: Sim, dt: number) {
  for (const s of sim.slots) {
    if (!s.fresh || s.heat <= 0) continue;
    s.heat -= dt;
    if (s.heat <= 0) {
      s.heat = 0;
      s.fresh = false;
    }
  }
}

/** 리필 타임 (30초) */
function stepRefillTime(sim: Sim, dt: number, events: SimEvent[]) {
  const rt = sim.refillTime;
  const m = sim.mom;
  if (rt.phase === 'wait') {
    if (sim.elapsed >= REFILL_TIME.AT && m.state === 'cook' && sim.suspicion < SUSPICION.MAX) {
      rt.phase = 'on';
      rt.t = 0;
      m.nextActIn = Math.max(m.nextActIn, 1.5);
      say(sim, REFILL_TIME.LINE, MOM_LINES.SHOW_TIME + 0.6);
      // 대사와 함께 바로 빈 자리를 갓 부친 전으로 채운다
      let n = 0;
      for (const s of sim.slots) {
        if (s.has) continue;
        s.has = true;
        s.fresh = true;
        s.heat = FRESH.COOL_TIME;
        n++;
      }
      sim.lastRefill = { type: -1, count: n, t: 0 };
      events.push('refillTime');
    }
    return;
  }
  if (rt.phase !== 'on') return;
  // 발그레 뿌듯한 표정을 잠깐 보여 주고 다시 전 부치기
  rt.t += dt;
  if (rt.t >= REFILL_TIME.DURATION) rt.phase = 'done';
}

/** 피버 타임: 남은 10초에 초인종 → '!' → 엄마가 나감 → 피버 */
function stepFever(sim: Sim, dt: number, events: SimEvent[]) {
  const f = sim.fever;
  if (f.phase === 'wait') {
    if (GAME.DURATION - sim.elapsed <= FEVER.AT_LEFT) {
      f.phase = 'alert';
      f.t = 0;
      setMom(sim, 'leaveAlert', FEVER.ALERT);
      say(sim, '손님 왔나?', FEVER.ALERT + FEVER.LEAVE);
      sim.refillTime.phase = sim.refillTime.phase === 'on' ? 'done' : sim.refillTime.phase;
      events.push('doorbell');
    }
    return;
  }
  f.t += dt;
  if (f.phase === 'alert' && f.t >= FEVER.ALERT) {
    f.phase = 'leave';
    f.t = 0;
    setMom(sim, 'leave', FEVER.LEAVE);
  } else if (f.phase === 'leave' && f.t >= FEVER.LEAVE) {
    f.phase = 'on';
    f.t = 0;
    setMom(sim, 'away', 999);
    sim.mom.line = '';
    // 지나가던 오빠는 고자질하지 않고 지나간다
    if (sim.oppa.phase === 'spot' || sim.oppa.phase === 'point') sim.oppa.phase = 'walk';
    events.push('feverStart');
  }
}

/** 입을 비우고 기다리면 의심도가 내려간다. 먹는 중·입에 전이 있으면 안 내려감 */
function stepSuspicion(sim: Sim, dt: number) {
  if (!isEating(sim) && sim.kid.eat === 'idle') sim.calmT += dt;
  else sim.calmT = 0;
  if (sim.mom.state === 'suspectTurn' || sim.mom.state === 'suspectWatch') return;
  if (sim.calmT > SUSPICION.DECAY_DELAY) sim.suspicion = Math.max(0, sim.suspicion - SUSPICION.DECAY_PER_SEC * dt);
}

function stepSounds(sim: Sim, dt: number, events: SimEvent[]) {
  sim.tickT += dt;
  const interval = tickInterval(GAME.DURATION - sim.elapsed);
  if (sim.tickT >= interval) {
    sim.tickT = Math.min(sim.tickT - interval, interval);
    events.push('clockTick');
  }
  if (isFocus(sim.mom.state)) {
    sim.beatT += dt;
    if (sim.beatT >= AUDIO.HEARTBEAT_EVERY) {
      sim.beatT -= AUDIO.HEARTBEAT_EVERY;
      events.push('heartbeat');
    }
  }
}

// ───────── 한 프레임 ─────────

export function stepSim(sim: Sim, rawDt: number, input: FrameInput, rng: Rng = Math.random): SimEvent[] {
  const events: SimEvent[] = [];
  if (sim.paused) return events;
  const dt = Math.max(0, Math.min(MAX_FRAME_DT, rawDt));
  sim.clock += dt;
  sim.phaseTime += dt;

  switch (sim.phase) {
    case 'idle':
    case 'result':
      sim.mom.t = 0;
      break;
    case 'countdown': {
      const tick = COUNTDOWN_DURATION / 3;
      if (Math.floor((sim.phaseTime - dt) / tick) !== Math.floor(sim.phaseTime / tick) && sim.phaseTime < COUNTDOWN_DURATION) events.push('countdownTick');
      if (sim.phaseTime >= COUNTDOWN_DURATION) {
        sim.phase = 'play';
        sim.phaseTime = 0;
        sim.tickT = AUDIO.TICK.NORMAL;
        events.push('start');
      }
      break;
    }
    case 'play': {
      sim.elapsed = Math.min(GAME.DURATION, sim.elapsed + dt);
      if (sim.lastRefill) sim.lastRefill.t += dt;
      if (!sim.gaugeHidden && sim.elapsed >= SUSPICION.HIDE_AT) {
        sim.gaugeHidden = true;
        events.push('gaugeHidden');
      }
      stepSounds(sim, dt, events);
      if (!sim.gameOver) stepFever(sim, dt, events);
      if (!isMomAway(sim) || sim.oppa.phase === 'walk' || sim.oppa.phase === 'pause') stepOppa(sim, dt, rng, events);
      if (!sim.gameOver && !isMomAway(sim)) stepRefillTime(sim, dt, events);
      if (!sim.gameOver) {
        if (isMomAway(sim)) {
          sim.mom.t += dt;
          stepMomLine(sim, dt, events);
          stepMomPose(sim, dt);
        } else stepMom(sim, dt, rng, events);
      }
      stepCool(sim, dt);
      if (!sim.gameOver) stepKid(sim, dt, input, events);
      stepSight(sim, dt);
      if (!sim.gameOver) checkLook(sim, events);
      if (!sim.gameOver) stepSuspicion(sim, dt);
      if (sim.gameOver || sim.elapsed >= GAME.DURATION) {
        sim.phase = 'end';
        sim.phaseTime = 0;
        // 마지막 순간 입에 있던 전도 먹은 걸로 쳐 준다
        if (!sim.gameOver && isMouthFull(sim) && sim.kid.mouthType >= 0) {
          const k = sim.kid;
          sim.eaten += 1;
          sim.byType[k.mouthType] += 1;
          if (k.mouthFresh) sim.hotEaten += 1;
          addGain(sim, k.mouthFresh);
          k.eat = 'idle';
          onSwallowMission(sim, k.mouthType, events);
          k.mouthType = -1;
        }
        if (!sim.gameOver && sim.eaten < GOAL.MIN_EAT) {
          sim.lastCause = { kind: 'tooFew' };
          events.push('tooFew');
        }
        sim.cleared = !sim.gameOver && sim.eaten >= GOAL.MIN_EAT;
        sim.kid.headDown = false;
        sim.kid.moving = false;
        sim.kid.smug = null;
        if (sim.kid.eat === 'reach') sim.kid.eat = 'idle';
        if (sim.cleared) {
          // 고득점이면 엄마가 돌아와 웃는다 (해피엔딩)
          if (sim.score >= GOAL.MASTER_SCORE) {
            setMom(sim, 'happy', 99);
            say(sim, MOM_LINES.MASTER_LINE, 99);
          }
          events.push('cleared');
        }
        events.push('end');
      }
      break;
    }
    case 'end':
      sim.mom.t += dt;
      stepMomPose(sim, dt);
      if (sim.phaseTime >= (sim.cleared && sim.score >= GOAL.MASTER_SCORE ? GAME.END_ANIM_HAPPY : GAME.END_ANIM)) {
        sim.phase = 'result';
        sim.phaseTime = 0;
        events.push('result');
      }
      break;
  }
  return events;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec - 1e-6));
  return `00:${String(s).padStart(2, '0')}`;
}
