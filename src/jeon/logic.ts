// 게임 규칙. 화면·입력과 분리된 순수 상태 기계라 테스트로 검증할 수 있다.
//
// 핵심: 엄마와 오빠의 행동을 보고 판단하는 눈치싸움
//  - 바구니의 전은 고정 위치의 개별 객체. 손 닿는 범위의 전만 먹을 수 있고, 먹으면 그 자리만 빈다.
//  - 엄마는 전을 부치다가 주변 살피기 · 갑자기 뒤돌아보기 · 집중 감시(가끔 페이크) · 다가가기 · 리필을 한다.
//    모든 행동은 판정 전에 전조(뒤집개 멈춤, 고개 돌림, 상체 들기)가 있다.
//  - 엄마가 볼 때 먹다가 걸리면 의심도 +40. 전을 먹을 때도 조금씩 오르고, 쉬면 초당 7씩 내려간다.
//  - 의심도 100 → '엄마가 의심해!' 1초 전조 뒤 5초 집중 감시. 그동안 새로 먹다 걸리면 탈락, 넘기면 의심도 50.
//  - 한 종류의 마지막 전을 먹으면 접시가 텅 비어 탈락.
//  - 오빠는 예고(발소리) 뒤 지나가며, 먹는 걸 실제로 보면 '너 뭐 먹어?' → 반응 시간 안에 멈추거나 전을 나눠 주면 넘어간다.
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
  HOHO,
  JEON_TYPES,
  KID,
  MAX_FRAME_DT,
  MISSIONS,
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
  WORLD,
  comboMult,
  suspicionOf,
  tickInterval,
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

export type OppaPhase = 'none' | 'wait' | 'warn' | 'walk' | 'pause' | 'spot' | 'point' | 'share' | 'done';

/** 탈락·실패 원인 */
export type Cause = { kind: 'caught' } | { kind: 'empty'; type: number } | { kind: 'tooFew' } | null;

export interface FrameInput {
  /** 전 먹기 버튼을 누르고 있는가 */
  eat: boolean;
  /** -1 왼쪽, 0 정지, +1 오른쪽 */
  dir: number;
  /** 이번 프레임에 호호 분 횟수 */
  blow?: number;
  /** 이번 프레임에 '전 나눠주기'를 눌렀는가 */
  bribe?: boolean;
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
  | 'refillTimeDone'
  | 'hotBite'
  | 'blow'
  | 'cooled'
  | 'oppaWarn'
  | 'oppaEnter'
  | 'step'
  | 'oppaSpot'
  | 'oppaMiss'
  | 'tattle'
  | 'bribe'
  | 'lowFood'
  | 'lastFood'
  | 'missionDone'
  | 'doorbell'
  | 'feverStart'
  | 'busted'
  | 'cleared'
  | 'tooFew'
  | 'end'
  | 'result'
  | 'tutStep'
  | 'tutDone';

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

export type TutStep = 'move' | 'eat' | 'look' | 'rest' | 'last' | 'share' | 'goal';
export const TUT_STEPS: readonly TutStep[] = ['move', 'eat', 'look', 'rest', 'last', 'share', 'goal'];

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
    hotLeft: number;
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
    /** 이번 집중 감시가 페이크인가 (전조 단계에서 정해짐) */
    fake: boolean;
    /** 주변 살피기 방향 (-1 / 1) */
    glanceDir: number;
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
    bribed: boolean;
    /** 나눠 준 전 종류 */
    gift: number;
    line: string;
  };
  /** 콤보: 현재 연속 수, 마지막으로 다 먹은 뒤 경과, 최고 */
  combo: { n: number; since: number; best: number };
  mission: { def: MissionDef; done: boolean } | null;
  /** 뜨거운 전 먹은 수 · 걸리지 않고 연속으로 먹은 수 (미션용) */
  hotEaten: number;
  cleanRun: number;
  cleanBest: number;
  fever: { phase: 'wait' | 'alert' | 'leave' | 'on'; t: number };
  /** 종류별 '얼마 안 남았어' 경고를 한 단계씩 한 번만 알림 (0 없음 · 1 적음 · 2 마지막) */
  lowWarned: number[];
  eaten: number;
  byType: number[];
  score: number;
  gameOver: boolean;
  cleared: boolean;
  /** 튜토리얼 진행 (null이면 본 게임) */
  tutorial: { step: number; t: number; retry: boolean; started: boolean } | null;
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
    kid: { x: KID.START_X, moving: false, headDown: false, eat: 'idle', reach: 0, slot: -1, chew: 0, mouthType: -1, mouthFresh: false, hotLeft: 0, grabAt: 0, stun: 0, smug: null, smugT: 0 },
    slots: createSlots(),
    mom: {
      state: 'cook',
      t: 0,
      duration: 999,
      nextActIn: -1,
      caughtThis: false,
      fake: false,
      glanceDir: 1,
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
    oppa: { phase: 'wait', at: -1, x: -20, dir: 1, t: 0, stepT: 0, speed: 36, pauseX: NaN, spotted: false, tattled: false, bribed: false, gift: -1, line: '' },
    combo: { n: 0, since: 99, best: 0 },
    mission: null,
    hotEaten: 0,
    cleanRun: 0,
    cleanBest: 0,
    fever: { phase: 'wait', t: 0 },
    lowWarned: JEON_TYPES.map(() => 0),
    eaten: 0,
    byType: JEON_TYPES.map(() => 0),
    score: 0,
    gameOver: false,
    cleared: false,
    tutorial: null,
  };
}

/** 새 판 시작: 모든 상태 초기화 + 이번 판 보너스 미션 */
export function startGame(sim: Sim, rng: Rng = Math.random) {
  const clock = sim.clock;
  Object.assign(sim, createSim(), { phase: 'countdown', clock });
  sim.mission = { def: MISSIONS[Math.min(MISSIONS.length - 1, Math.floor(rng() * MISSIONS.length))], done: false };
}

/** 튜토리얼 시작: 시간·무작위 이벤트 없이 단계별로 */
export function startTutorial(sim: Sim) {
  const clock = sim.clock;
  Object.assign(sim, createSim(), { phase: 'play', clock });
  sim.tutorial = { step: 0, t: 0, retry: false, started: false };
  sim.oppa.phase = 'none';
  sim.mom.nextActIn = 999;
  sim.kid.x = KID.MIN_X;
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

/** 미션 진행도 */
export function missionProgress(sim: Sim): number {
  const m = sim.mission;
  if (!m) return 0;
  const d = m.def;
  switch (d.kind) {
    case 'type':
      return sim.byType[d.type ?? 0];
    case 'distinct':
      return sim.byType.filter((n) => n > 0).length;
    case 'hot':
      return sim.hotEaten;
    case 'clean':
      return sim.cleanBest;
    case 'share':
      return sim.oppa.bribed ? 1 : 0;
  }
}

function checkMission(sim: Sim, events: SimEvent[]) {
  const m = sim.mission;
  if (!m || m.done || sim.tutorial) return;
  if (missionProgress(sim) >= m.def.target) {
    m.done = true;
    sim.score += m.def.bonus;
    events.push('missionDone');
  }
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
  for (let i = 0; i < n; i++) {
    empty[i].has = true;
    empty[i].fresh = true;
    empty[i].heat = FRESH.COOL_TIME;
  }
  sim.lastRefill = { type: t, count: n, t: 0 };
  sim.lowWarned[t] = 0;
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
  sim.mom.nextActIn = sim.tutorial ? 999 : actGap(sim.elapsed, rng);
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
      m.fake = !sim.tutorial && rng() < lerp(FOCUS.FAKE_EARLY, FOCUS.FAKE_LATE, progress(sim));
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
      const oppaBusy = sim.oppa.phase === 'warn' || sim.oppa.phase === 'walk' || sim.oppa.phase === 'pause' || sim.oppa.phase === 'spot' || sim.oppa.phase === 'point' || sim.oppa.phase === 'share';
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
  if (m.state !== 'cook' || sim.gameOver || sim.tutorial) {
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
    case 'focusRise':
      rise = MOM_POSE.FOCUS_RISE;
      gaze = -0.4 * Math.min(1, m.t / FOCUS.RISE);
      break;
    case 'focusSweep':
      rise = MOM_POSE.FOCUS_RISE;
      gaze = lerp(-1, 1, k);
      lean = gaze * 4;
      break;
    case 'focusStare':
      rise = MOM_POSE.FOCUS_RISE;
      gaze = toKid * 0.6;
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
  if (m.state === 'glance') {
    // 고개가 아이 쪽을 향한 동안 먹고 있으면 '음?'
    const toKid = clamp((k.x - MOM.BASE_X) / 52, -1, 1);
    if (isEating(sim) && Math.abs(m.gaze - toKid) < GLANCE.SIGHT && Math.abs(m.gaze) > 0.25) {
      m.caughtThis = true;
      addSuspicion(sim, SUSPICION.GLANCE_SEEN);
      say(sim, MOM_LINES.GLANCE_LINE, 1.0);
      sim.cleanRun = 0;
      events.push('glanceSeen');
    }
    return;
  }
  if (!isLooking(m.state) || !isEating(sim)) return;
  if (m.state === 'suspectWatch') {
    // 의심 감시 전에 입에 넣은 전은 봐준다 (새로 집거나, 감시 중에 문 전만)
    const fresh = k.headDown || k.eat === 'reach' || (isMouthFull(sim) && k.grabAt >= m.watchFrom);
    if (!fresh) return;
    if (sim.tutorial) return;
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
  if (!sim.tutorial) addSuspicion(sim, SUSPICION.FOCUS_CAUGHT);
  setMom(sim, 'angry', FOCUS.CAUGHT_REACT);
  m.caughtThis = true;
  if (k.eat === 'reach') {
    k.eat = 'idle';
    k.reach = 0;
    k.slot = -1;
  }
  k.headDown = false;
}

// ───────── 오빠 ─────────

/** 오빠가 지금 전 나눠주기를 받을 수 있는가 */
export function canBribe(sim: Sim): boolean {
  return sim.oppa.phase === 'spot' && !sim.oppa.bribed && bribeType(sim) >= 0;
}

/** 나눠 줄 전: 2개 이상 남은 종류 중 가장 많이 남은 것 (접시를 비우지 않게) */
export function bribeType(sim: Sim): number {
  let best = -1;
  let n = 1;
  for (let t = 0; t < JEON_TYPES.length; t++) {
    const r = remainingOf(sim, t);
    if (r > n) {
      best = t;
      n = r;
    }
  }
  return best;
}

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

function stepOppa(sim: Sim, dt: number, rng: Rng, events: SimEvent[], input: FrameInput) {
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
    if (input.bribe && canBribe(sim)) {
      // 전 하나를 건넨다: 바구니에서 빠지지만 점수는 없음
      const t = bribeType(sim);
      const s = sim.slots.find((q) => q.type === t && q.has)!;
      s.has = false;
      s.fresh = false;
      o.gift = t;
      o.bribed = true;
      o.phase = 'share';
      o.t = 0;
      o.line = OPPA.BRIBE_KID;
      events.push('bribe');
      checkMission(sim, events);
      return;
    }
    const reactTime = sim.tutorial ? 999 : OPPA.REACT;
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
  if (o.phase === 'share') {
    if (o.t >= OPPA.SHARE_TIME * 0.45 && o.line === OPPA.BRIBE_KID) o.line = OPPA.BRIBE_OPPA;
    if (o.t >= OPPA.SHARE_TIME) {
      o.phase = 'walk';
      o.t = 0;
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
          const t = JEON_TYPES[s.type];
          k.hotLeft = k.mouthFresh ? t.eat * (FRESH.CHEW_MULT - 1) : 0;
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
          addSuspicion(sim, Math.round(suspicionOf(t) * (k.mouthFresh ? FRESH.SUSPICION_MULT : 1)));
          // 남은 개수 경고 / 마지막 전을 먹으면 접시가 텅 → 탈락
          const left = remainingOf(sim, s.type);
          if (left === 0 && !sim.tutorial) {
            bust(sim, { kind: 'empty', type: s.type }, MOM_LINES.EMPTY_LINE, events);
          } else if (left === 1 && sim.lowWarned[s.type] < 2) {
            sim.lowWarned[s.type] = 2;
            events.push('lastFood');
          } else if (left <= BASKET.LOW_AT && sim.lowWarned[s.type] < 1) {
            sim.lowWarned[s.type] = 1;
            events.push('lowFood');
          }
        } else {
          k.reach = 0;
          k.slot = nearestSlot(sim, k.x);
        }
      }
      break;
    case 'chew': {
      // 호호 불기: 뜨거움이 빨리 식는다 (소리로 의심도 조금)
      const blow = input.blow ?? 0;
      if (blow > 0 && k.hotLeft > 0) {
        k.hotLeft = Math.max(0, k.hotLeft - HOHO.CUT * blow);
        addSuspicion(sim, HOHO.SUSPICION * blow);
        events.push('blow');
        if (k.hotLeft === 0) events.push('cooled');
      }
      k.chew += dt * speed;
      if (k.chew >= JEON_TYPES[k.mouthType].eat + k.hotLeft) {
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
        sim.score += Math.round(JEON_TYPES[k.mouthType].score * (k.mouthFresh ? FRESH.SCORE_MULT : 1) * comboMult(sim.combo.n));
        sim.combo.since = 0;
        k.mouthType = -1;
        k.mouthFresh = false;
        k.hotLeft = 0;
        events.push('swallow');
        checkMission(sim, events);
      }
      break;
  }
}

/** 의심 감시 시작 시각을 잡을 수 있게 */
export const swallowScore = (sim: Sim, type: number, fresh: boolean) => Math.round(JEON_TYPES[type].score * (fresh ? FRESH.SCORE_MULT : 1) * comboMult(sim.combo.n));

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
      events.push('refillTime');
    }
    return;
  }
  if (rt.phase !== 'on') return;
  rt.t += dt;
  if (rt.t < REFILL_TIME.DURATION) return;
  rt.phase = 'done';
  let n = 0;
  for (const s of sim.slots) {
    if (s.has) continue;
    s.has = true;
    s.fresh = true;
    s.heat = FRESH.COOL_TIME;
    n++;
  }
  sim.lowWarned = JEON_TYPES.map(() => 0);
  sim.lastRefill = { type: -1, count: n, t: 0 };
  events.push('refillTimeDone');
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
  if (sim.tutorial) return;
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

// ───────── 튜토리얼 ─────────

function tutNext(sim: Sim, events: SimEvent[]) {
  const tu = sim.tutorial!;
  tu.step += 1;
  tu.t = 0;
  tu.retry = false;
  tu.started = false;
  events.push('tutStep');
  const step = TUT_STEPS[tu.step];
  if (step === 'rest') {
    sim.suspicion = 70;
  } else if (step === 'last') {
    // 애호박전을 2개만 남겨 깜빡이게
    sim.slots.filter((s) => s.type === 0).forEach((s, i) => (s.has = i < 2));
    sim.lowWarned[0] = 1;
  } else if (step === 'share') {
    sim.slots.filter((s) => s.type === 0).forEach((s) => (s.has = true));
    sim.oppa.phase = 'wait';
    sim.oppa.at = 0;
    sim.oppa.spotted = false;
  }
  if (step === undefined) {
    sim.tutorial = null;
    events.push('tutDone');
  }
}

function stepTutorial(sim: Sim, dt: number, rng: Rng, events: SimEvent[]) {
  const tu = sim.tutorial!;
  tu.t += dt;
  const step = TUT_STEPS[tu.step];
  const m = sim.mom;
  switch (step) {
    case 'move': {
      // 동태전 근처로
      const i = nearestSlot(sim, sim.kid.x);
      if (i >= 0 && sim.slots[i].type === 1) tutNext(sim, events);
      break;
    }
    case 'eat':
      if (events.includes('swallow')) tutNext(sim, events);
      break;
    case 'look':
      // 엄마가 진짜 집중 감시를 한 번 한다. 걸리면 다시
      if (events.includes('caught')) tu.retry = true;
      if (m.state === 'cook') {
        if (!tu.started && tu.t >= 1.2) {
          tu.started = true;
          startAct(sim, 'focus', rng, events);
        } else if (tu.started) {
          if (tu.retry) {
            tu.retry = false;
            tu.started = false;
            tu.t = 0;
          } else tutNext(sim, events);
        }
      }
      break;
    case 'rest':
      if (sim.suspicion <= 35) tutNext(sim, events);
      break;
    case 'last':
      if (tu.t >= 4) tutNext(sim, events);
      // 마지막 하나까지 먹으면 다시 채워 준다
      if (remainingOf(sim, 0) === 0) sim.slots.filter((s) => s.type === 0).forEach((s, i) => (s.has = i < 2));
      break;
    case 'share':
      // 오빠가 와서 아이를 발견하면 나눠 줄 때까지 기다린다
      if (sim.oppa.phase === 'walk' && !sim.oppa.spotted && Math.abs(sim.oppa.x - sim.kid.x) < 26) {
        sim.oppa.spotted = true;
        sim.oppa.phase = 'spot';
        sim.oppa.t = 0;
        sim.oppa.line = OPPA.SPOT_LINE;
        events.push('oppaSpot');
      }
      if (sim.oppa.phase === 'done' && sim.oppa.bribed) tutNext(sim, events);
      if (sim.oppa.phase === 'done' && !sim.oppa.bribed) {
        sim.oppa.phase = 'wait';
        sim.oppa.at = 0;
        sim.oppa.spotted = false;
      }
      break;
    case 'goal':
      if (tu.t >= 3) tutNext(sim, events);
      break;
  }
}

/** 튜토리얼 건너뛰기 */
export function skipTutorial(sim: Sim) {
  resetToIdle(sim);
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
      if (sim.tutorial) {
        stepOppa(sim, dt, rng, events, input);
        stepMom(sim, dt, rng, events);
        stepCool(sim, dt);
        stepKid(sim, dt, input, events);
        checkLook(sim, events);
        stepSuspicion(sim, dt);
        stepTutorial(sim, dt, rng, events);
        if (!sim.tutorial) resetToIdle(sim);
        break;
      }
      sim.elapsed = Math.min(GAME.DURATION, sim.elapsed + dt);
      if (sim.lastRefill) sim.lastRefill.t += dt;
      if (!sim.gaugeHidden && sim.elapsed >= SUSPICION.HIDE_AT) {
        sim.gaugeHidden = true;
        events.push('gaugeHidden');
      }
      stepSounds(sim, dt, events);
      if (!sim.gameOver) stepFever(sim, dt, events);
      if (!isMomAway(sim)) stepOppa(sim, dt, rng, events, input);
      else if (sim.oppa.phase === 'walk' || sim.oppa.phase === 'share' || sim.oppa.phase === 'pause') stepOppa(sim, dt, rng, events, { ...input, bribe: false });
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
          sim.score += swallowScore(sim, k.mouthType, k.mouthFresh);
          k.eat = 'idle';
          k.mouthType = -1;
          checkMission(sim, events);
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
            say(sim, '아이고, 우리 막내 많이 먹었네~ 하나 더 먹어!', 99);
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
