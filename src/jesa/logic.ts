// 제사상 훔쳐 먹기 — 게임 규칙 (화면·소리와 분리된 순수 로직, 테스트 가능)
//
// 엄마 상태 머신 (한 번에 하나만):
//   cook ──(감시 시간)──▶ telegraph ──▶ watch ──▶ cook
//     │                     ├─(페이크)──────────▶ cook
//     │                     └─(순찰 시간)──▶ patrol ──▶ cook   (일어나 상 모서리 몇 곳을 돌며 살피고 복귀)
//     └──(리필 시각)──▶ refill ──▶ cook                        (순찰 중이면 순찰을 접고 바로 리필)
//   어느 상태든 ──(의심도 100)──▶ focus ──(10초)──▶ 하던 일(cook·refill·patrol)을 이어서
//   리필 시각이 focus 중에 오면 pendingRefills에 쌓아 두었다가 끝난 직후 시작한다.
//   점수가 HAPPY_ENDING_SCORE에 닿으면 phase 'ending' (모든 감시 중단, 엄마·아빠 mode 'ending').
//
// 아빠(후반 60초): away ─(60초)─▶ enter ─▶ work(과일 깎기) ─▶ deliver(딱 한 번 채우고 둘러본 뒤 나감) ─▶ away
//
// refill·patrol·아빠 운반은 같은 '동선(route)' 단계 목록으로 움직인다. 걷기 단계는 시작할 때 path.ts로
// 지금 위치에서 목적지까지 최단 경로를 찾는다 (가구 배치가 바뀌어도 그대로 동작).
// 엄마와 아빠가 서로 앞을 막으면 아빠가 기다렸다가(엄마는 서 있는 아빠만) 상대를 피해 경로를 다시 찾는다.
//
// 의심도는 감시자 상태에 따라 기준이 다르다 (config SUSPICION.RATE) — 하나의 게이지를 함께 쓴다:
//   cook(앉아서 부침) < watch(앉아서 감시) < roam(일어나 돌아다님: 상 근처에 있는 것 자체가 수상)
//   두 감시자에게 동시에 보이면 큰 쪽의 최대 1.5배.

import {
  DAD,
  DEPLETION,
  DIFFICULTY,
  DOUBLE_GAP,
  DURATION_JITTER,
  ENDING,
  FAKE_COOLDOWN,
  FOCUS,
  FOODS,
  FOOD_ORDER,
  GAME,
  HAPPY_ENDING_SCORE,
  HEAT,
  LINES,
  PATROL,
  PATROL_ROUTES,
  PLAYER,
  PROXIMITY,
  REFILL,
  STOCK,
  SUSPICION,
  VISION,
  YIELD,
  halfRad,
  tierAt,
  watchDegAt,
  type DifficultyTier,
  type FoodType,
  type Lookout,
  type WatchPattern,
} from './config';
import { angleDiff, clamp, distToRect, inCone, lineOfSight, moveWithCollision, turnToward, type Cone } from './geometry';
import { DAD_WORK, DOOR, MOM_SEAT, MOM_SOLIDS, PLATES, PLAYER_BOX, PLAYER_START, SIGHT_BLOCKERS, TABLE, WORLD, type PlateDef, type Rect, type Vec } from './map';
import { findPath, findPathNear, pathLength, standable } from './path';

export type Phase = 'idle' | 'countdown' | 'play' | 'ending' | 'end' | 'result';
export type MomMode = 'cook' | 'telegraph' | 'watch' | 'refill' | 'patrol' | 'focus' | 'ending';
export type DadMode = 'away' | 'enter' | 'work' | 'deliver' | 'ending';
export type Posture = 'sit' | 'stand' | 'walk';
/** 0=아래(정면) 1=왼쪽 2=오른쪽 3=위(뒤) — 마을 스프라이트 시트 행 순서 */
export type Dir = 0 | 1 | 2 | 3;
/** 'near' = 제사상 위험 구역 안 (먹지도 씹지도 않음) */
export type PlayerAction = 'eating' | 'chewing' | 'near' | 'move' | 'still';
/** 의심도 기준이 되는 감시자 상태 */
export type Watchfulness = 'cook' | 'watch' | 'roam';
export type Side = 'L' | 'R';
export type Speaker = 'mom' | 'dad' | 'player';

export interface Plate {
  def: PlateDef;
  count: number;
  /** 의심 판정 기준 (처음 수량) */
  initial: number;
  flaggedLow: boolean;
  flaggedEmpty: boolean;
}

export interface Player {
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  /** 걷기 애니메이션 시간 */
  walkT: number;
  /** 지금 먹고 있는 접시 (-1 = 없음) */
  eatPlate: number;
  /** 섭취 게이지 0~1 */
  progress: number;
  /** 남은 씹기 시간 */
  chew: number;
  chewFood: FoodType | null;
  /** 집중 감시 시작 때 누르고 있던 먹기 버튼 (유예 시간 안에 떼야 무사) */
  eatLock: boolean;
  /** 모두의 시야 밖에서 안전하게 지낸 시간 */
  safeTime: number;
}

export interface WatchSeg {
  from: number;
  to: number;
  dur: number;
}

type WalkGoal = { kind: 'near'; x: number; y: number; reach: number } | { kind: 'to'; x: number; y: number };
export type LookPlan =
  | { kind: 'inspect' }
  | { kind: 'lookout'; at: Lookout }
  | { kind: 'back' }
  | { kind: 'dadTable' };

export interface WalkStep {
  k: 'walk';
  goal: WalkGoal;
  /** 걷기를 시작할 때 지금 위치에서 찾는다 (미리 정해 둘 수도 있음) */
  pts: Vec[] | null;
  /** 복귀 도중 멈춰 뒤돌아볼 지점 (경로 길이 비율, null = 안 멈춤) */
  stopAt: number | null;
  total: number;
  traveled: number;
}

export type RouteStep =
  | { k: 'finish'; dur: number }
  | { k: 'stand'; dur: number }
  /** 불판·소반에서 전·과일을 집어 든다 */
  | { k: 'pickup'; dur: number }
  | WalkStep
  | { k: 'place'; plate: number; dur: number }
  | { k: 'look'; plan: LookPlan; segs: WatchSeg[] | null }
  | { k: 'sit'; dur: number };

export interface Route {
  steps: RouteStep[];
  i: number;
}

/** 걷는 캐릭터 공통 (엄마·아빠) */
export interface Walker {
  x: number;
  y: number;
  posture: Posture;
  /** 일어선 정도 0(앉음)~1(섬) — 그림용 */
  rise: number;
  /** 실제 시야 (판정과 그림 모두 이것) */
  cone: Cone;
  walkT: number;
  /** 앞을 막혀 기다린 시간 */
  blockT: number;
  /** 다시 찾은 경로로 상대를 지나치는 동안 막힘 무시 */
  blockCooldown: number;
  route: Route | null;
  carrying: boolean;
  /** 지금 상태(또는 동선 단계)에 들어온 뒤 지난 시간 */
  t: number;
}

export interface Mom extends Walker {
  mode: MomMode;
  /** 다음 앉은 감시까지 남은 시간 (cook 중에만 줄어듦) */
  nextWatch: number;
  /** 다음 비정기 순찰까지 남은 시간 (cook 중에만 줄어듦) */
  nextPatrol: number;
  pattern: WatchPattern | 'patrol' | null;
  /** 연속 감시 두 번째 차례 */
  forced: WatchPattern | null;
  segs: WatchSeg[];
  seg: number;
  segT: number;
  watchHalf: number;
  watchRange: number;
  pendingRefills: number;
  /** 집중 감시: 끝나면 돌아갈 상태 */
  focusT: number;
  focusResume: 'cook' | 'refill' | 'patrol';
  /** 전 뒤집기 애니메이션 시간 */
  flipT: number;
  /** 최근 순찰 경로 두 개 (같은 경로 반복 방지) */
  recentPatrols: number[];
}

export interface Dad extends Walker {
  present: boolean;
  mode: DadMode;
  /** 과일을 다 깎을 때까지 남은 시간 */
  nextDelivery: number;
}

export interface EndingState {
  t: number;
  stage: 'freeze' | 'gather' | 'talk' | 'fade';
  /** 엔딩 대사 차례 (TENSE → 정적 → HAPPY) */
  idx: number;
  idxT: number;
  /** 긴장 → 웃음 */
  mood: 'tense' | 'happy';
  gatherT: number;
  arrived: { mom: boolean; dad: boolean };
}

export type SimEvent =
  | { type: 'countdownTick' }
  | { type: 'start' }
  | { type: 'clockTick' }
  | { type: 'bite'; food: FoodType; plate: number; score: number }
  | { type: 'eatCancel' }
  | { type: 'flip' }
  | { type: 'telegraph'; pattern: WatchPattern | 'patrol' }
  | { type: 'watch'; pattern: WatchPattern }
  | { type: 'fake' }
  | { type: 'refillStart' }
  | { type: 'refillPlace'; plate: number }
  | { type: 'patrolStart'; route: readonly Lookout[] }
  | { type: 'returnStop' }
  | { type: 'dadEnter' }
  | { type: 'dadDeliver' }
  | { type: 'fruitPlace'; plate: number }
  | { type: 'spotted'; by: 'mom' | 'dad' }
  | { type: 'depleted'; amount: number }
  | { type: 'warn'; level: number }
  | { type: 'focusStart' }
  | { type: 'focusEnd' }
  | { type: 'momLine'; text: string }
  | { type: 'hideScore' }
  | { type: 'busted' }
  | { type: 'timeUp' }
  | { type: 'happyStart' }
  | { type: 'happyTurn' }
  | { type: 'happyFade' }
  | { type: 'end' }
  | { type: 'result' };

export interface Input {
  /** 이동 방향 (-1~1, 길이 1 이하) */
  mx: number;
  my: number;
  /** 먹기 버튼(스페이스)을 누르고 있는가 */
  eat: boolean;
}

export type EndReason = 'time' | 'busted' | 'happy';

export interface Sim {
  phase: Phase;
  phaseT: number;
  paused: boolean;
  elapsed: number;
  score: number;
  eaten: number;
  byType: Record<FoodType, number>;
  focusCount: number;
  suspicion: number;
  /** 이번 프레임에 누군가에게 보였는가 */
  seen: boolean;
  seenBy: { mom: boolean; dad: boolean };
  /** 제사상 위험 구역 안인가 */
  near: boolean;
  action: PlayerAction;
  /** 엄마의 지금 의심도 기준 (focus·ending 중엔 null) */
  watchfulness: Watchfulness | null;
  /** 돌아다니는 감시자에게 위험 구역에서 발견된 상태 (최초 1회 가산용, 두 감시자 공통) */
  spotted: boolean;
  /** 마지막으로 위험 구역에서 발견된 뒤 지난 시간 */
  unspotT: number;
  /** 자주 먹는 쪽 (왼쪽·오른쪽 접시에서 먹은 정도, 서서히 식음) */
  heat: Record<Side, number>;
  /** 지금 먹을 수 있는 가장 가까운 접시 (-1 = 없음) */
  target: number;
  player: Player;
  mom: Mom;
  dad: Dad;
  plates: Plate[];
  /** 다음에 확인할 REFILL.TIMES 칸 */
  refillIdx: number;
  scoreHidden: boolean;
  endReason: EndReason | null;
  /** 실제로 버틴 시간 */
  survival: number;
  line: { text: string; t: number; angry: boolean; who: Speaker } | null;
  lineCooldown: number;
  /** 지금 의심도 단계 (대사·경고음 한 번씩만) */
  warned: number[];
  mood: 0 | 1 | 2;
  /** 히든 해피엔딩 (한 판에 한 번) */
  ending: EndingState | null;
  rng: () => number;
}

const DOWN = Math.PI / 2;

function createPlates(): Plate[] {
  return PLATES.map((def) => {
    const n = STOCK[def.food];
    return { def, count: n, initial: n, flaggedLow: false, flaggedEmpty: false };
  });
}

function createPlayer(): Player {
  return {
    x: PLAYER_START.x,
    y: PLAYER_START.y,
    dir: 3,
    moving: false,
    walkT: 0,
    eatPlate: -1,
    progress: 0,
    chew: 0,
    chewFood: null,
    eatLock: false,
    safeTime: 0,
  };
}

const cone = (x: number, y: number, angle: number, deg: number, range: number): Cone => ({ x, y, angle, half: halfRad(deg), range });

function createMom(rng: () => number): Mom {
  return {
    mode: 'cook',
    t: 0,
    x: MOM_SEAT.x,
    y: MOM_SEAT.y,
    posture: 'sit',
    rise: 0,
    cone: cone(MOM_SEAT.x, MOM_SEAT.y, DOWN, VISION.COOK.DEG, VISION.COOK.RANGE),
    nextWatch: randRange(rng, DIFFICULTY[0].interval),
    nextPatrol: randRange(rng, DIFFICULTY[0].patrolInterval),
    pattern: null,
    forced: null,
    segs: [],
    seg: 0,
    segT: 0,
    watchHalf: halfRad(VISION.COOK.DEG),
    watchRange: VISION.COOK.RANGE,
    route: null,
    pendingRefills: 0,
    carrying: false,
    focusT: 0,
    focusResume: 'cook',
    flipT: 0,
    walkT: 0,
    blockT: 0,
    blockCooldown: 0,
    recentPatrols: [],
  };
}

function createDad(): Dad {
  return {
    present: false,
    mode: 'away',
    t: 0,
    x: DOOR.outside.x,
    y: DOOR.outside.y,
    posture: 'stand',
    rise: 1,
    cone: cone(DOOR.outside.x, DOOR.outside.y, Math.PI, DAD.VISION.CARRY.DEG, 0),
    walkT: 0,
    blockT: 0,
    blockCooldown: 0,
    route: null,
    carrying: false,
    nextDelivery: 0,
  };
}

const emptyByType = (): Record<FoodType, number> =>
  Object.fromEntries(FOOD_ORDER.map((f) => [f, 0])) as Record<FoodType, number>;

export function createSim(rng: () => number = Math.random): Sim {
  return {
    phase: 'idle',
    phaseT: 0,
    paused: false,
    elapsed: 0,
    score: 0,
    eaten: 0,
    byType: emptyByType(),
    focusCount: 0,
    suspicion: 0,
    seen: false,
    seenBy: { mom: false, dad: false },
    near: false,
    action: 'still',
    watchfulness: 'cook',
    spotted: false,
    unspotT: 0,
    heat: { L: 0, R: 0 },
    target: -1,
    player: createPlayer(),
    mom: createMom(rng),
    dad: createDad(),
    plates: createPlates(),
    refillIdx: 0,
    scoreHidden: false,
    endReason: null,
    survival: 0,
    line: null,
    lineCooldown: 0,
    warned: [],
    mood: 0,
    ending: null,
    rng,
  };
}

/** 새 판: 점수·타이머·음식 수량·의심도·엔딩·이벤트 상태를 모두 처음으로 */
export function startGame(sim: Sim) {
  const rng = sim.rng;
  Object.assign(sim, createSim(rng));
  sim.phase = 'countdown';
}

export function resetToIdle(sim: Sim) {
  const rng = sim.rng;
  Object.assign(sim, createSim(rng));
}

export const isActivePhase = (p: Phase) => p === 'countdown' || p === 'play';

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function randRange(rng: () => number, [a, b]: readonly [number, number]) {
  return a + (b - a) * rng();
}

function pickWeighted<T extends string>(rng: () => number, weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((s, [, w]) => s + Math.max(0, w), 0);
  let r = rng() * total;
  for (const [k, w] of entries) {
    r -= Math.max(0, w);
    if (r <= 0 && w > 0) return k;
  }
  return entries.find(([, w]) => w > 0)?.[0] ?? entries[0][0];
}

/** 각도 → 스프라이트 방향 */
export function dirFromAngle(a: number): Dir {
  const c = Math.cos(a);
  const s = Math.sin(a);
  if (Math.abs(c) > Math.abs(s)) return c < 0 ? 1 : 2;
  return s > 0 ? 0 : 3;
}

/** 발 위치에서 REACH 안에 있는 가장 가까운 (남은) 접시 */
export function nearestPlate(sim: Sim, x = sim.player.x, y = sim.player.y): number {
  let best = -1;
  let bestD: number = PLAYER.REACH;
  sim.plates.forEach((p, i) => {
    if (p.count <= 0) return;
    const d = Math.hypot(p.def.x - x, p.def.y - y);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** 제사상 위험 구역 안인가 */
export const inDangerZone = (p: Vec) => distToRect(p, TABLE) <= SUSPICION.DANGER_ZONE;

/** 엄마가 일어나 돌아다니는 중인가 (리필·순찰에서 서 있거나 걷는 중) */
export const isRoaming = (m: Mom) => (m.mode === 'refill' || m.mode === 'patrol') && m.posture !== 'sit';

/** 아빠가 방 안에서 활동 중인가 */
export const dadActive = (d: Dad) => d.present && d.mode !== 'away' && d.mode !== 'ending' && d.x <= WORLD.W - 4;

export function watchfulness(m: Mom): Watchfulness | null {
  if (m.mode === 'focus' || m.mode === 'ending') return null;
  if (isRoaming(m)) return 'roam';
  if (m.mode === 'watch') return 'watch';
  return 'cook';
}

/** 인기척 감지가 켜져 있는가 (서 있거나 걷는 감시자) */
export const proximityOn = (w: Walker & { mode: string }) => w.posture !== 'sit' && w.mode !== 'focus' && w.mode !== 'ending' && w.mode !== 'away';

/** 감시자가 p를 보는가: 부채꼴 시야 또는 가까운 인기척 (둘 다 높은 가구 너머는 안 됨) */
export function watcherSees(w: Walker & { mode: string }, p: Vec): boolean {
  if (inCone(w.cone, p, SIGHT_BLOCKERS)) return true;
  if (!proximityOn(w)) return false;
  return Math.hypot(p.x - w.x, p.y - w.y) <= PROXIMITY.RADIUS && lineOfSight(w, p, SIGHT_BLOCKERS);
}

function say(sim: Sim, ev: SimEvent[], text: string, angry = false, dur = 2.2, who: Speaker = 'mom') {
  sim.line = { text, t: dur, angry, who };
  sim.lineCooldown = 3.5;
  ev.push({ type: 'momLine', text });
}

function pickLine(sim: Sim, list: readonly string[]) {
  return list[Math.floor(sim.rng() * list.length) % list.length];
}

function addSuspicion(sim: Sim, ev: SimEvent[], amount: number) {
  if (sim.phase !== 'play') return;
  const before = sim.suspicion;
  sim.suspicion = clamp(sim.suspicion + amount, 0, SUSPICION.MAX);
  for (const lv of SUSPICION.WARN_LEVELS) {
    if (before < lv && sim.suspicion >= lv && !sim.warned.includes(lv)) {
      sim.warned.push(lv);
      ev.push({ type: 'warn', level: lv });
    }
  }
  // 충분히 내려가면 다시 경고할 수 있게
  sim.warned = sim.warned.filter((lv) => sim.suspicion >= lv - 15);
  if (sim.suspicion >= SUSPICION.MAX && sim.mom.mode !== 'focus') startFocus(sim, ev);
}

// ───────── 자주 먹는 쪽 ─────────

const sideOfX = (x: number): Side | null => (x < MOM_SEAT.x - 8 ? 'L' : x > MOM_SEAT.x + 8 ? 'R' : null);

export function hotSide(sim: Sim): Side | null {
  const d = sim.heat.L - sim.heat.R;
  return d >= HEAT.MIN_DIFF ? 'L' : -d >= HEAT.MIN_DIFF ? 'R' : null;
}

/** 살펴볼 쪽: 자주 먹는 쪽이 있으면 BIAS 확률로 그쪽 */
function pickSide(sim: Sim): Side {
  const hot = hotSide(sim);
  if (!hot) return sim.rng() < 0.5 ? 'L' : 'R';
  return sim.rng() < HEAT.BIAS ? hot : hot === 'L' ? 'R' : 'L';
}

// ───────── 걷기 (엄마·아빠 공통) ─────────

const walkTo = (p: Vec, stopAt: number | null = null): WalkStep => ({ k: 'walk', goal: { kind: 'to', x: p.x, y: p.y }, pts: null, stopAt, total: 0, traveled: 0 });
const walkNear = (p: Vec, reach: number): WalkStep => ({ k: 'walk', goal: { kind: 'near', x: p.x, y: p.y, reach }, pts: null, stopAt: null, total: 0, traveled: 0 });

function planWalk(a: Walker, step: WalkStep, solids: readonly Rect[] = MOM_SOLIDS) {
  const from = { x: a.x, y: a.y };
  step.pts = step.goal.kind === 'near' ? findPathNear(from, step.goal, step.goal.reach, solids) : findPath(from, step.goal, solids);
  step.total = pathLength(from, step.pts);
  step.traveled = 0;
}

const bodyRect = (w: Vec): Rect => ({ x: w.x - PLAYER_BOX.hw - 2, y: w.y - PLAYER_BOX.hh - 2, w: PLAYER_BOX.hw * 2 + 4, h: PLAYER_BOX.hh * 2 + 4 });

/**
 * 웨이포인트를 따라 걷는다. 끝까지 가면 true.
 * 상대(엄마↔아빠)가 바로 앞을 막으면: 아빠는 늘 양보, 엄마는 서 있는 아빠에게만 양보 → 잠시 뒤 상대를 피해 경로를 다시 찾는다.
 */
function walkAlong(a: Walker, step: WalkStep, dt: number, speed: number, other: Walker | null, yieldsAlways: boolean): boolean {
  if (!step.pts) planWalk(a, step);
  const pts = step.pts!;
  a.posture = 'walk';
  a.rise = 1;
  a.blockCooldown = Math.max(0, a.blockCooldown - dt);
  if (other && pts.length && a.blockCooldown <= 0) {
    const nx = pts[0].x - a.x;
    const ny = pts[0].y - a.y;
    const nl = Math.hypot(nx, ny) || 1;
    const ox = other.x - a.x;
    const oy = other.y - a.y;
    const d = Math.hypot(ox, oy);
    const ahead = (ox * nx + oy * ny) / nl > 2;
    if (d < YIELD.DIST && ahead && (yieldsAlways || other.posture !== 'walk')) {
      a.blockT += dt;
      a.posture = 'stand';
      if (a.blockT >= (yieldsAlways ? YIELD.DAD_REPLAN : YIELD.MOM_REPLAN)) {
        a.blockT = 0;
        a.blockCooldown = 1.5;
        const keep = step.goal;
        planWalk(a, step, [...MOM_SOLIDS, bodyRect(other)]);
        step.goal = keep;
      }
      return false;
    }
  }
  a.blockT = 0;
  let budget = speed * dt;
  if (pts.length) a.walkT += dt;
  while (budget > 0 && pts.length) {
    const p = pts[0];
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d <= budget) {
      a.x = p.x;
      a.y = p.y;
      budget -= d;
      step.traveled += d;
      pts.shift();
    } else {
      a.x += (dx / d) * budget;
      a.y += (dy / d) * budget;
      step.traveled += budget;
      budget = 0;
      // 걷는 방향 = 보는 방향 = 시야 방향
      a.cone.angle = turnToward(a.cone.angle, Math.atan2(dy, dx), VISION.WALK_TURN * dt);
    }
  }
  if (!pts.length) {
    a.posture = 'stand';
    return true;
  }
  return false;
}

/** 각도 목록에서 t초 지점의 각도 */
function segAngle(segs: readonly WatchSeg[], t: number): number {
  let rest = t;
  for (const s of segs) {
    if (rest <= s.dur) return s.from + angleDiff(s.to, s.from) * (s.dur > 0 ? rest / s.dur : 1);
    rest -= s.dur;
  }
  const last = segs[segs.length - 1];
  return last ? last.to : DOWN;
}
const segsTotal = (segs: readonly WatchSeg[]) => segs.reduce((s, g) => s + g.dur, 0);
const turnSeg = (from: number, to: number, speed: number): WatchSeg => ({ from, to, dur: Math.max(0.05, Math.abs(angleDiff(to, from)) / speed) });

/** 상 모서리 바깥 순찰 지점 */
export function lookoutPoint(at: Lookout): Vec {
  const o = PATROL.LOOKOUT_OFFSET;
  const left = TABLE.x - o;
  const right = TABLE.x + TABLE.w + o;
  const top = TABLE.y - 6;
  const bottom = TABLE.y + TABLE.h + 10;
  switch (at) {
    case 'LT':
      return { x: left, y: top };
    case 'RT':
      return { x: right, y: top };
    case 'LB':
      return { x: left, y: bottom };
    case 'RB':
      return { x: right, y: bottom };
    default:
      return { x: TABLE.x + TABLE.w / 2, y: bottom + 6 };
  }
}

/** 둘러보기 각도 목록 (지금 선 자리 기준) */
function lookSegs(w: Walker, plan: LookPlan, total: number): WatchSeg[] {
  const here = { x: w.x, y: w.y };
  const at = (x: number, y: number) => Math.atan2(y - here.y, x - here.x);
  const cur = w.cone.angle;
  const L = TABLE.x - 16;
  const R = TABLE.x + TABLE.w + 16;
  const B = TABLE.y + TABLE.h;
  const third = total / 3;
  const sweep3 = (a: number, b: number): WatchSeg[] => [turnSeg(cur, a, 6), { from: a, to: a, dur: third }, { from: a, to: b, dur: third }, { from: b, to: a, dur: third }];
  switch (plan.kind) {
    case 'inspect': {
      // 선 쪽 옆면을 내려다본 뒤 → 상 아래쪽을 지나 → 반대편 옆까지 훑는다
      const mine: Side = w.x < MOM_SEAT.x ? 'L' : 'R';
      const a = at(mine === 'L' ? L : R, B);
      const b = at(mine === 'L' ? R : L, TABLE.y + TABLE.h * 0.6);
      return [turnSeg(cur, a, 6), { from: a, to: a, dur: REFILL.INSPECT_HOLD }, { from: a, to: b, dur: REFILL.INSPECT_SWEEP }];
    }
    case 'lookout': {
      switch (plan.at) {
        case 'LT':
          return sweep3(at(L, B + 20), at(TABLE.x + TABLE.w / 2, B + 24));
        case 'RT':
          return sweep3(at(R, B + 20), at(TABLE.x + TABLE.w / 2, B + 24));
        case 'LB':
          return sweep3(at(L, TABLE.y - 10), at(R, B + 16));
        case 'RB':
          return sweep3(at(R, TABLE.y - 10), at(L, B + 16));
        default:
          return sweep3(at(L - 4, B), at(R + 4, B));
      }
    }
    case 'back': {
      // 복귀하다 멈춰 뒤돌아보기
      const back = cur + Math.PI * 0.85;
      return [turnSeg(cur, back, 7), { from: back, to: back, dur: total * 0.55 }, turnSeg(back, cur, 7)];
    }
    case 'dadTable':
    default: {
      // 아빠: 상 아래쪽에서 왼쪽 옆 → 오른쪽 옆까지
      return sweep3(at(L, TABLE.y + 20), at(R, TABLE.y + 20));
    }
  }
}

// ───────── 엄마: 앉아서 감시 ─────────

function pickPattern(sim: Sim, tier: DifficultyTier): WatchPattern {
  const w = { ...tier.weights };
  const hot = hotSide(sim);
  if (hot) {
    const bonus = Math.min(HEAT.MAX_BONUS, Math.abs(sim.heat.L - sim.heat.R) * HEAT.WEIGHT);
    w.side += bonus;
    w.stare += bonus * 0.5;
  }
  return pickWeighted(sim.rng, w);
}

function beginTelegraph(sim: Sim, ev: SimEvent[], pattern: WatchPattern | 'patrol') {
  const m = sim.mom;
  m.mode = 'telegraph';
  m.t = 0;
  m.pattern = pattern;
  ev.push({ type: 'telegraph', pattern });
}

/** 앉은 자리에서 상 옆면을 보는 각도 */
function sideAngle(side: Side, from: Vec = MOM_SEAT): number {
  const x = side === 'L' ? TABLE.x - 14 : TABLE.x + TABLE.w + 14;
  return Math.atan2(TABLE.y + TABLE.h * 0.4 - from.y, x - from.x);
}

const jitterDur = (sim: Sim, base: number) => base * randRange(sim.rng, DURATION_JITTER);

function buildSegs(sim: Sim, pattern: WatchPattern, tier: DifficultyTier): WatchSeg[] {
  const rng = sim.rng;
  const L = VISION.LEFT_ANGLE;
  const R = VISION.RIGHT_ANGLE;
  const turn = (from: number, to: number, speed: number): WatchSeg => ({ from, to, dur: Math.abs(angleDiff(to, from)) / speed });
  const hold = (a: number, dur: number): WatchSeg => ({ from: a, to: a, dur });
  const sweep = (from: number, to: number): WatchSeg[] => {
    const head = turn(DOWN, from, tier.turnSpeed);
    if (rng() < tier.jitter) {
      // 훑다가 잠깐 되돌아봤다가 다시 진행 (불규칙한 시선 전환)
      const f = 0.35 + rng() * 0.35;
      const mid = from + (to - from) * f;
      const back = mid - Math.sign(to - from) * 0.45;
      return [head, turn(from, mid, tier.sweepSpeed), turn(mid, back, tier.sweepSpeed * 1.4), turn(back, to, tier.sweepSpeed)];
    }
    return [head, turn(from, to, tier.sweepSpeed)];
  };
  switch (pattern) {
    case 'sweepLR':
      return sweep(L, R);
    case 'sweepRL':
      return sweep(R, L);
    case 'stare': {
      const hot = hotSide(sim);
      const dirs = [R + 0.1, Math.PI * 0.33, DOWN, Math.PI * 0.67, L - 0.1];
      let a = dirs[Math.floor(rng() * dirs.length) % dirs.length];
      if (hot && rng() < 0.5) a = hot === 'L' ? Math.PI * 0.67 : Math.PI * 0.33;
      return [turn(DOWN, a, tier.turnSpeed), hold(a, jitterDur(sim, tier.stare))];
    }
    case 'side': {
      // 상 한쪽 옆을 휙 돌아보고 잠깐 머물렀다가, 가끔 반대쪽도 확인
      const s = pickSide(sim);
      const a = sideAngle(s);
      const segs = [turn(DOWN, a, tier.turnSpeed * 1.2), hold(a, jitterDur(sim, tier.stare * 0.7))];
      if (rng() < tier.jitter + 0.2) {
        const b = sideAngle(s === 'L' ? 'R' : 'L');
        segs.push(turn(a, b, tier.sweepSpeed * 1.6), hold(b, jitterDur(sim, tier.glance * 0.6)));
      }
      return segs;
    }
    case 'glance':
    default:
      return [hold(DOWN, jitterDur(sim, tier.glance))];
  }
}

function beginWatch(sim: Sim, ev: SimEvent[]) {
  const m = sim.mom;
  const tier = tierAt(sim.elapsed);
  let first: WatchPattern = m.pattern && m.pattern !== 'patrol' ? m.pattern : 'glance';
  if (first === 'double') {
    // 첫 감시 뒤 잠깐 전 부치다가 바로 다시 감시
    const opts: WatchPattern[] = ['glance', 'sweepLR', 'sweepRL', 'side'];
    first = opts[Math.floor(sim.rng() * opts.length) % opts.length];
    const second: WatchPattern[] = ['glance', 'stare', 'sweepLR', 'sweepRL', 'side'];
    m.forced = second[Math.floor(sim.rng() * second.length) % second.length];
  }
  m.mode = 'watch';
  m.t = 0;
  m.segs = buildSegs(sim, first, tier);
  m.seg = 0;
  m.segT = 0;
  m.watchHalf = halfRad(watchDegAt(sim.elapsed));
  m.watchRange = VISION.WATCH.RANGE;
  ev.push({ type: 'watch', pattern: first });
}

function backToCook(sim: Sim, nextWatch?: number) {
  const m = sim.mom;
  const tier = tierAt(sim.elapsed);
  // 안전장치: 자리에서 벗어난 채 전 부치기로 돌아가지 않게, 걸어서 자리로 돌아간 뒤 앉는다
  if (Math.hypot(m.x - MOM_SEAT.x, m.y - MOM_SEAT.y) > 0.5) {
    m.mode = 'patrol';
    m.t = 0;
    m.pattern = null;
    m.segs = [];
    m.route = { i: 0, steps: [walkTo(MOM_SEAT), { k: 'sit', dur: REFILL.SIT }] };
    return;
  }
  m.mode = 'cook';
  m.t = 0;
  m.pattern = null;
  m.segs = [];
  m.route = null;
  m.posture = 'sit';
  m.rise = 0;
  m.carrying = false;
  m.nextWatch = nextWatch ?? randRange(sim.rng, tier.interval);
}

// ───────── 엄마: 동선 (리필·순찰) ─────────

/** 복귀 길에 멈춰 뒤돌아볼지 */
const returnStop = (sim: Sim): number | null => (sim.rng() < tierAt(sim.elapsed).returnStop ? PATROL.RETURN_STOP_AT : null);

function beginRefill(sim: Sim, ev: SimEvent[]) {
  const m = sim.mom;
  m.pendingRefills = Math.max(0, m.pendingRefills - 1);
  const iL = sim.plates.findIndex((p) => p.def.id === 'jeonL');
  const iR = sim.plates.findIndex((p) => p.def.id === 'jeonR');
  // 자주 먹는 쪽을 나중에 채우고 그 자리에서 둘러본다 (없으면 무작위)
  const hot = hotSide(sim) ?? (sim.rng() < 0.5 ? 'L' : 'R');
  const [first, second] = hot === 'L' ? [iR, iL] : [iL, iR];
  const reach = REFILL.PLACE_REACH;
  const atSeat = Math.hypot(m.x - MOM_SEAT.x, m.y - MOM_SEAT.y) < 0.5;
  // 앉아 있었으면 마무리하고 일어나고, 순찰 중이었으면 불판으로 돌아가 전을 집어 든다
  const head: RouteStep[] = atSeat
    ? m.posture === 'sit'
      ? [{ k: 'finish', dur: REFILL.FINISH }, { k: 'stand', dur: REFILL.STAND }]
      : [{ k: 'pickup', dur: REFILL.STAND }]
    : [walkTo(MOM_SEAT), { k: 'pickup', dur: REFILL.STAND }];
  m.mode = 'refill';
  m.t = 0;
  m.pattern = null;
  m.forced = null;
  m.segs = [];
  m.route = {
    i: 0,
    steps: [
      ...head,
      walkNear(sim.plates[first].def, reach),
      { k: 'place', plate: first, dur: REFILL.PLACE },
      walkNear(sim.plates[second].def, reach),
      { k: 'place', plate: second, dur: REFILL.PLACE },
      { k: 'look', plan: { kind: 'inspect' }, segs: null },
      // 복귀 길에 가끔 멈춰 뒤돌아본다 (순찰과 같은 규칙)
      walkTo(MOM_SEAT, returnStop(sim)),
      { k: 'sit', dur: REFILL.SIT },
    ],
  };
  ev.push({ type: 'refillStart' });
  say(sim, ev, LINES.refill, false, 1.6);
}

/** 순찰 경로 고르기: 후반엔 아래쪽(아빠 담당) 경로 제외, 최근 두 경로 제외, 자주 먹는 쪽부터 */
function pickPatrolRoute(sim: Sim): number {
  const late = sim.dad.present && sim.dad.mode !== 'away';
  const allowed = PATROL_ROUTES.map((_, i) => i).filter((i) => !late || PATROL_ROUTES[i].late);
  const fresh = allowed.filter((i) => !sim.mom.recentPatrols.includes(i));
  const ok = fresh.length ? fresh : allowed.filter((i) => i !== sim.mom.recentPatrols[sim.mom.recentPatrols.length - 1]);
  const hot = hotSide(sim);
  let pool = ok;
  if (hot && sim.rng() < HEAT.BIAS) {
    const hotFirst = ok.filter((i) => PATROL_ROUTES[i].pts[0][0] === hot);
    if (hotFirst.length) pool = hotFirst;
  }
  return pool[Math.floor(sim.rng() * pool.length) % pool.length];
}

function beginPatrol(sim: Sim, ev: SimEvent[]) {
  const m = sim.mom;
  const idx = pickPatrolRoute(sim);
  m.recentPatrols = [...m.recentPatrols, idx].slice(-2);
  const pts = PATROL_ROUTES[idx].pts;
  const steps: RouteStep[] = [{ k: 'stand', dur: REFILL.STAND }];
  for (const at of pts) steps.push(walkNear(lookoutPoint(at), 6), { k: 'look', plan: { kind: 'lookout', at }, segs: null });
  steps.push(walkTo(MOM_SEAT, returnStop(sim)), { k: 'sit', dur: REFILL.SIT });
  m.mode = 'patrol';
  m.t = 0;
  m.pattern = null;
  m.segs = [];
  m.route = { i: 0, steps };
  ev.push({ type: 'patrolStart', route: pts });
  say(sim, ev, LINES.patrol, false, 1.6);
}

/** 상을 둘러보고 음식이 너무 줄었으면 의심 */
function inspectTable(sim: Sim, ev: SimEvent[]) {
  let add = 0;
  for (const p of sim.plates) {
    if (p.def.food === 'jeon') continue;
    if (!p.flaggedLow && p.count <= p.initial * DEPLETION.LOW_RATIO) {
      p.flaggedLow = true;
      add += DEPLETION.LOW_PENALTY;
    }
    if (!p.flaggedEmpty && p.count <= 0) {
      p.flaggedEmpty = true;
      add += DEPLETION.EMPTY_PENALTY;
    }
  }
  if (add > 0) {
    say(sim, ev, LINES.depleted, true);
    ev.push({ type: 'depleted', amount: add });
    addSuspicion(sim, ev, add);
  }
}

/** 걷기 단계에서 '복귀 중 멈춰 둘러보기' 끼워 넣기 */
function maybeReturnStop(w: Walker, step: WalkStep, ev: SimEvent[]): boolean {
  if (step.stopAt === null || !w.route || step.total < 40) return false;
  if (step.traveled < step.total * step.stopAt) return false;
  step.stopAt = null;
  w.route.steps.splice(w.route.i, 0, { k: 'look', plan: { kind: 'back' }, segs: null });
  w.t = 0;
  ev.push({ type: 'returnStop' });
  return true;
}

function stepMomRoute(sim: Sim, dt: number, ev: SimEvent[]) {
  const m = sim.mom;
  const r = m.route;
  if (!r) return backToCook(sim);
  const step = r.steps[r.i];
  if (!step) {
    m.route = null;
    m.posture = 'sit';
    m.rise = 0;
    m.carrying = false;
    const wasPatrol = m.mode === 'patrol';
    backToCook(sim);
    if (m.mode === 'cook') {
      const tier = tierAt(sim.elapsed);
      m.nextPatrol = wasPatrol ? randRange(sim.rng, tier.patrolInterval) : Math.max(m.nextPatrol, PATROL.REST_AFTER_REFILL);
    }
    return;
  }
  m.t += dt;
  const next = () => {
    r.i += 1;
    m.t = 0;
  };
  switch (step.k) {
    case 'finish':
      m.posture = 'sit';
      m.flipT += dt;
      if (m.t >= step.dur) next();
      break;
    case 'stand':
      m.posture = 'stand';
      if (m.mode === 'refill') m.carrying = true;
      m.rise = clamp(m.t / step.dur, 0, 1);
      if (m.t >= step.dur) next();
      break;
    case 'pickup':
      m.posture = 'stand';
      m.rise = 1;
      if (m.t >= step.dur) {
        m.carrying = true;
        next();
      }
      break;
    case 'walk': {
      const other = dadActive(sim.dad) ? sim.dad : null;
      if (walkAlong(m, step, dt, REFILL.WALK_SPEED, other, false)) next();
      else maybeReturnStop(m, step, ev);
      break;
    }
    case 'place': {
      m.posture = 'stand';
      const plate = sim.plates[step.plate];
      if (m.t <= dt && plate && plate.count <= 0) {
        say(sim, ev, LINES.jeonGone, true);
        ev.push({ type: 'depleted', amount: DEPLETION.JEON_EMPTY_PENALTY });
        addSuspicion(sim, ev, DEPLETION.JEON_EMPTY_PENALTY);
      }
      if (m.t >= step.dur) {
        if (plate) {
          plate.count = Math.min(REFILL.MAX, plate.count + REFILL.AMOUNT);
          // 새로 채운 전 접시는 '처음 수량'도 새로 본다
          plate.initial = Math.max(plate.initial, plate.count);
          plate.flaggedLow = false;
          plate.flaggedEmpty = false;
        }
        if (!r.steps.slice(r.i + 1).some((s) => s.k === 'place')) m.carrying = false;
        ev.push({ type: 'refillPlace', plate: step.plate });
        next();
      }
      break;
    }
    case 'look': {
      m.posture = 'stand';
      if (step.plan.kind !== 'back') m.carrying = false;
      if (!step.segs) {
        step.segs = lookSegs(m, step.plan, step.plan.kind === 'back' ? PATROL.RETURN_STOP_LOOK : PATROL.LOOK);
        if (step.plan.kind === 'inspect') inspectTable(sim, ev);
        if (m.mode !== 'refill' && m.mode !== 'patrol') return; // 의심도 100 → 집중 감시로 넘어감
      }
      if (m.t >= segsTotal(step.segs)) next();
      break;
    }
    case 'sit':
      m.posture = 'stand';
      m.rise = clamp(1 - m.t / step.dur, 0, 1);
      if (m.t >= step.dur) {
        m.posture = 'sit';
        m.rise = 0;
        next();
      }
      break;
  }
}

/** 동선 단계에 맞는 엄마 시야. scripted = 각도를 그대로 쓴다 */
interface ConeTarget {
  angle: number | null;
  half: number;
  range: number;
  scripted?: boolean;
}

function momRouteCone(sim: Sim): ConeTarget {
  const m = sim.mom;
  const step = m.route?.steps[m.route.i];
  const R = VISION.ROAM;
  const v = { half: halfRad(R.WALK_DEG), range: R.RANGE };
  if (!step) return { angle: DOWN, half: halfRad(VISION.COOK.DEG), range: VISION.COOK.RANGE };
  switch (step.k) {
    case 'walk':
      return { angle: null, ...v };
    case 'place': {
      const p = sim.plates[step.plate]?.def;
      return { angle: p ? Math.atan2(p.y - m.y, p.x - m.x) : DOWN, half: halfRad(R.PLACE_DEG), range: R.RANGE };
    }
    case 'look':
      return { angle: step.segs ? segAngle(step.segs, m.t) : null, half: halfRad(R.LOOK_DEG), range: R.RANGE, scripted: !!step.segs };
    case 'stand':
    case 'pickup':
    case 'sit':
      return { angle: DOWN, half: v.half, range: v.range * 0.55 };
    default:
      return { angle: DOWN, half: halfRad(VISION.COOK.DEG), range: VISION.COOK.RANGE };
  }
}

// ───────── 엄마: 집중 감시 ─────────

function startFocus(sim: Sim, ev: SimEvent[]) {
  const m = sim.mom;
  m.focusResume = m.mode === 'refill' || m.mode === 'patrol' ? m.mode : 'cook';
  m.mode = 'focus';
  m.focusT = 0;
  m.pattern = null;
  m.forced = null;
  m.segs = [];
  // 걷던 중이면 그 자리에 멈춰 선다 (앉아 있었으면 앉은 채로)
  if (m.posture === 'walk') m.posture = 'stand';
  sim.focusCount += 1;
  sim.suspicion = SUSPICION.MAX;
  // 먹던 건 바로 멈추고(게이지 0), 입에 있던 건 꿀꺽. 누르고 있던 버튼은 유예 시간 안에 떼야 한다.
  const p = sim.player;
  if (p.progress > 0) ev.push({ type: 'eatCancel' });
  p.progress = 0;
  p.eatPlate = -1;
  p.chew = 0;
  p.chewFood = null;
  p.eatLock = true;
  ev.push({ type: 'focusStart' });
  say(sim, ev, LINES.focus, true, 2.6);
}

function endFocus(sim: Sim, ev: SimEvent[]) {
  const m = sim.mom;
  sim.suspicion = 0;
  sim.warned = [];
  sim.spotted = false;
  sim.player.safeTime = 0;
  ev.push({ type: 'focusEnd' });
  say(sim, ev, LINES.focusEnd, false, 2);
  if (m.focusResume !== 'cook' && m.route) {
    // 하던 동선을 이어서 (멈췄던 걷기는 남은 웨이포인트부터, 둘러보기는 처음부터)
    m.mode = m.focusResume;
    m.t = 0;
    const step = m.route.steps[m.route.i];
    if (step?.k === 'look') step.segs = null;
    return;
  }
  backToCook(sim);
  if (m.mode === 'cook' && m.pendingRefills > 0) beginRefill(sim, ev);
}

function applyCone(w: Walker, target: ConeTarget, dt: number, turnRate: number, growRate = 520) {
  const c = w.cone;
  c.x = w.x;
  c.y = w.y;
  if (target.angle !== null) {
    if (target.scripted) c.angle = target.angle;
    else c.angle = turnToward(c.angle, target.angle, turnRate * dt);
  }
  c.range = c.range < target.range ? Math.min(target.range, c.range + growRate * dt) : Math.max(target.range, c.range - 700 * dt);
  c.half = c.half < target.half ? Math.min(target.half, c.half + 3 * dt) : Math.max(target.half, c.half - 3 * dt);
}

function stepMom(sim: Sim, dt: number, ev: SimEvent[]) {
  const m = sim.mom;
  const tier = tierAt(sim.elapsed);

  // 리필 시각: 앉은 감시는 끊고, 순찰 중이면 순찰을 접고 리필이 먼저. 집중 감시 중이면 쌓아 둔다.
  if (m.pendingRefills > 0 && (m.mode === 'cook' || m.mode === 'telegraph' || m.mode === 'watch' || m.mode === 'patrol')) {
    if (m.mode === 'patrol' && m.posture === 'sit') {
      // 앉는 중이었으면 앉은 걸로 치고 바로 시작
      m.posture = 'sit';
      m.rise = 0;
    }
    beginRefill(sim, ev);
  }

  // 순찰 간격은 실제 시간으로 센다 (리필 중에 다 되면 돌아와서 잠깐 쉰 뒤 나간다)
  if (m.mode !== 'focus' && m.mode !== 'patrol') m.nextPatrol -= dt;

  let target: ConeTarget = { angle: DOWN, half: halfRad(VISION.COOK.DEG), range: VISION.COOK.RANGE };
  let turnRate = 5;

  switch (m.mode) {
    case 'cook': {
      m.t += dt;
      m.flipT += dt;
      if (m.flipT >= 2.3) {
        m.flipT = 0;
        ev.push({ type: 'flip' });
      }
      m.nextWatch -= dt;
      if (m.nextPatrol <= 0 && patrolAllowed(sim)) beginTelegraph(sim, ev, 'patrol');
      else if (m.nextWatch <= 0) {
        if (m.forced) {
          const f = m.forced;
          m.forced = null;
          beginTelegraph(sim, ev, f);
        } else beginTelegraph(sim, ev, pickPattern(sim, tier));
      }
      break;
    }
    case 'telegraph': {
      m.t += dt;
      if (m.t >= tier.telegraph) {
        if (m.pattern === 'fake') {
          ev.push({ type: 'fake' });
          backToCook(sim, FAKE_COOLDOWN + sim.rng() * 1.2);
        } else if (m.pattern === 'patrol') {
          if (patrolAllowed(sim)) beginPatrol(sim, ev);
          else {
            m.pattern = 'side';
            beginWatch(sim, ev);
          }
        } else beginWatch(sim, ev);
      }
      break;
    }
    case 'watch': {
      m.t += dt;
      m.segT += dt;
      while (m.seg < m.segs.length && m.segT >= m.segs[m.seg].dur) {
        m.segT -= m.segs[m.seg].dur;
        m.seg += 1;
      }
      if (m.seg >= m.segs.length) {
        backToCook(sim, m.forced ? DOUBLE_GAP : undefined);
        break;
      }
      const s = m.segs[m.seg];
      const k = s.dur > 0 ? clamp(m.segT / s.dur, 0, 1) : 1;
      const a = s.from + angleDiff(s.to, s.from) * k;
      // 고개를 드는 동안 시야가 넓어진다
      const lift = clamp(m.t / VISION.LIFT, 0, 1);
      const cookHalf = halfRad(VISION.COOK.DEG);
      target = { angle: a, half: cookHalf + (m.watchHalf - cookHalf) * lift, range: m.watchRange, scripted: true };
      break;
    }
    case 'refill':
    case 'patrol':
      stepMomRoute(sim, dt, ev);
      if (sim.mom.mode === 'refill' || sim.mom.mode === 'patrol') target = momRouteCone(sim);
      turnRate = 6;
      break;
    case 'focus': {
      m.focusT += dt;
      const p = sim.player;
      target = { angle: Math.atan2(p.y - m.y, p.x - m.x), half: halfRad(FOCUS.ANGLE_DEG), range: FOCUS.RANGE };
      turnRate = FOCUS.TURN_SPEED;
      if (m.focusT >= FOCUS.DURATION) endFocus(sim, ev);
      break;
    }
    case 'ending':
      return;
  }
  applyCone(m, target, dt, turnRate, m.mode === 'focus' ? 900 : 520);
}

/** 순찰은 리필이 쌓여 있지 않을 때만 (리필 시각이 오면 순찰을 접고 리필) */
function patrolAllowed(sim: Sim): boolean {
  if (sim.mom.pendingRefills > 0) return false;
  const next = REFILL.TIMES[sim.refillIdx];
  return next === undefined || next - sim.elapsed >= PATROL.MIN_GAP_TO_REFILL;
}

// ───────── 아빠 ─────────

function fruitPlates(sim: Sim): number[] {
  return sim.plates.map((p, i) => (p.def.food === 'fruit' ? i : -1)).filter((i) => i >= 0);
}

function beginDadEnter(sim: Sim, ev: SimEvent[], toWork = true) {
  const d = sim.dad;
  d.present = true;
  d.mode = 'enter';
  d.t = 0;
  d.x = DOOR.outside.x;
  d.y = DOOR.outside.y;
  d.cone.angle = Math.PI;
  const inside: WalkStep = { k: 'walk', goal: { kind: 'to', ...DOOR.inside }, pts: [{ ...DOOR.inside }], stopAt: null, total: DOOR.outside.x - DOOR.inside.x, traveled: 0 };
  d.route = { i: 0, steps: toWork ? [inside, walkTo(DAD_WORK)] : [inside] };
  ev.push({ type: 'dadEnter' });
}

function beginDelivery(sim: Sim, ev: SimEvent[]) {
  const d = sim.dad;
  const fruits = fruitPlates(sim);
  // 순서를 섞어 같은 동선만 반복하지 않게
  if (sim.rng() < 0.5) fruits.reverse();
  const steps: RouteStep[] = [{ k: 'pickup', dur: DAD.PICKUP }];
  for (const i of fruits) steps.push(walkNear(sim.plates[i].def, DAD.PLACE_REACH), { k: 'place', plate: i, dur: DAD.PLACE });
  // 한 번 둘러본 뒤 출입구로 나간다
  const outside: WalkStep = { k: 'walk', goal: { kind: 'to', ...DOOR.outside }, pts: [{ ...DOOR.outside }], stopAt: null, total: DOOR.outside.x - DOOR.inside.x, traveled: 0 };
  steps.push({ k: 'look', plan: { kind: 'dadTable' }, segs: null }, walkTo(DOOR.inside), outside);
  d.mode = 'deliver';
  d.t = 0;
  d.route = { i: 0, steps };
  ev.push({ type: 'dadDeliver' });
}

function stepDadRoute(sim: Sim, dt: number, ev: SimEvent[]): boolean {
  const d = sim.dad;
  const r = d.route;
  if (!r) return true;
  const step = r.steps[r.i];
  if (!step) {
    d.route = null;
    return true;
  }
  d.t += dt;
  const next = () => {
    r.i += 1;
    d.t = 0;
  };
  switch (step.k) {
    case 'pickup':
      d.posture = 'stand';
      if (d.t >= step.dur) {
        d.carrying = true;
        next();
      }
      break;
    case 'walk': {
      const other = sim.mom.mode !== 'cook' && sim.mom.posture !== 'sit' ? sim.mom : null;
      if (walkAlong(d, step, dt, DAD.WALK_SPEED, other, true)) next();
      break;
    }
    case 'place': {
      d.posture = 'stand';
      if (d.t >= step.dur) {
        const plate = sim.plates[step.plate];
        // 다 깎은 과일로 처음 수량까지 채운다 (넘지 않게)
        if (plate) plate.count = Math.max(plate.count, STOCK[plate.def.food]);
        if (!r.steps.slice(r.i + 1).some((s) => s.k === 'place')) d.carrying = false;
        ev.push({ type: 'fruitPlace', plate: step.plate });
        next();
      }
      break;
    }
    case 'look':
      d.posture = 'stand';
      if (!step.segs) step.segs = lookSegs(d, step.plan, DAD.LOOK);
      if (d.t >= segsTotal(step.segs)) next();
      break;
    default:
      next();
  }
  return false;
}

function dadCone(sim: Sim): ConeTarget {
  const d = sim.dad;
  const V = DAD.VISION;
  const v = (k: { DEG: number; RANGE: number }) => ({ half: halfRad(k.DEG), range: k.RANGE });
  if (d.mode === 'work') return { angle: 0, ...v(V.WORK) };
  const step = d.route?.steps[d.route.i];
  if (!step) return { angle: null, ...v(V.CARRY) };
  switch (step.k) {
    case 'walk':
      return { angle: null, ...v(V.CARRY) };
    case 'place': {
      const p = sim.plates[step.plate]?.def;
      return { angle: p ? Math.atan2(p.y - d.y, p.x - d.x) : DOWN, ...v(V.PLACE) };
    }
    case 'look':
      return { angle: step.segs ? segAngle(step.segs, d.t) : null, ...v(V.LOOK), scripted: !!step.segs };
    case 'pickup':
      return { angle: 0, ...v(V.WORK) };
    default:
      return { angle: null, ...v(V.CARRY) };
  }
}

function stepDad(sim: Sim, dt: number, ev: SimEvent[]) {
  const d = sim.dad;
  if (!d.present) {
    if (sim.elapsed >= DAD.ENTER_AT) {
      beginDadEnter(sim, ev);
      say(sim, ev, LINES.dadEnter, false, 1.8, 'dad');
    }
    return;
  }
  switch (d.mode) {
    case 'enter':
      if (stepDadRoute(sim, dt, ev)) {
        d.mode = 'work';
        d.t = 0;
        d.nextDelivery = randRange(sim.rng, DAD.PEEL_TIME);
      }
      break;
    case 'work':
      d.posture = 'stand';
      d.t += dt;
      d.nextDelivery -= dt;
      if (d.nextDelivery <= 0) beginDelivery(sim, ev);
      break;
    case 'deliver':
      if (stepDadRoute(sim, dt, ev)) {
        // 방 밖으로 나갔다 (이번 판에는 다시 오지 않음)
        d.mode = 'away';
        d.t = 0;
        d.carrying = false;
        d.route = null;
      }
      break;
    default:
      return;
  }
  applyCone(d, dadCone(sim), dt, d.mode === 'work' ? 3.5 : 6);
}

// ───────── 히든 해피엔딩 ─────────

const TIMELINE = [...ENDING.TENSE.map((l) => ({ ...l, mood: 'tense' as const })), { who: null, text: '', t: ENDING.SILENCE, mood: 'tense' as const }, ...ENDING.HAPPY.map((l) => ({ ...l, mood: 'happy' as const }))];

/** 엔딩: 플레이어 양옆(막혔으면 가장 가까운, 실제로 걸어갈 수 있는 곳). 엄마는 가까운 쪽, 아빠는 반대쪽 */
function endingSpots(sim: Sim): { mom: Vec; dad: Vec } {
  const p = sim.player;
  const s = ENDING.SIDE_DIST;
  const cands: { x: number; y: number; pen: number }[] = [];
  for (const r of [s, s + 6, s + 14])
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      // 양옆(수평)일수록, 가까울수록 좋다
      cands.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r * 1.35, pen: Math.abs(Math.sin(a)) * 30 + (r - s) * 2 });
    }
  const reach = (from: Vec, c: Vec): Vec | null => {
    if (Math.hypot(from.x - c.x, from.y - c.y) < 4) return { x: from.x, y: from.y };
    if (!standable(c.x, c.y)) return null;
    const pts = findPathNear(from, c, 4);
    const end = pts[pts.length - 1];
    return end && Math.hypot(end.x - c.x, end.y - c.y) <= 6 ? end : null;
  };
  const pick = (from: Vec, score: (c: { x: number; y: number; pen: number }) => number, ok: (v: Vec) => boolean): Vec | null => {
    for (const c of [...cands].sort((x, y) => score(x) - score(y))) {
      const v = reach(from, c);
      if (v && ok(v)) return v;
    }
    return null;
  };
  const m = sim.mom;
  const d = sim.dad;
  const dadFrom = d.x > WORLD.W - 8 ? DOOR.inside : d;
  const momSpot = pick(m, (c) => c.pen + Math.hypot(c.x - m.x, c.y - m.y) * 0.15, () => true) ?? { x: m.x, y: m.y };
  const momSide = Math.sign(momSpot.x - p.x) || 1;
  const dadSpot =
    pick(dadFrom, (c) => c.pen + (Math.sign(c.x - p.x) === momSide ? 40 : 0) + Math.hypot(c.x - dadFrom.x, c.y - dadFrom.y) * 0.05, (v) => Math.hypot(v.x - momSpot.x, v.y - momSpot.y) >= 18) ??
    { x: dadFrom.x, y: dadFrom.y };
  return { mom: momSpot, dad: dadSpot };
}

function startEnding(sim: Sim, ev: SimEvent[]) {
  sim.phase = 'ending';
  sim.phaseT = 0;
  sim.endReason = 'happy';
  sim.survival = sim.elapsed;
  sim.line = null;
  sim.seen = false;
  sim.seenBy = { mom: false, dad: false };
  const p = sim.player;
  p.progress = 0;
  p.eatPlate = -1;
  p.moving = false;
  sim.target = -1;
  const m = sim.mom;
  m.mode = 'ending';
  m.route = null;
  m.carrying = false;
  m.t = 0;
  m.pendingRefills = 0;
  const d = sim.dad;
  d.carrying = false;
  if (!d.present || d.x > WORLD.W - 6) {
    // 아빠가 아직 안 왔거나 방 밖이면 출입구로 들어온다
    beginDadEnter(sim, [], false);
  } else d.route = null;
  d.mode = 'ending';
  d.t = 0;
  sim.ending = { t: 0, stage: 'freeze', idx: -1, idxT: 0, mood: 'tense', gatherT: 0, arrived: { mom: false, dad: false } };
  ev.push({ type: 'happyStart' });
}

function faceTo(w: Walker, p: Vec, dt: number) {
  w.cone.angle = turnToward(w.cone.angle, Math.atan2(p.y - w.y, p.x - w.x), 8 * dt);
  w.cone.x = w.x;
  w.cone.y = w.y;
}

function stepEnding(sim: Sim, dt: number, ev: SimEvent[]) {
  const e = sim.ending!;
  const m = sim.mom;
  const d = sim.dad;
  const p = sim.player;
  e.t += dt;
  if (sim.line) {
    sim.line.t -= dt;
    if (sim.line.t <= 0) sim.line = null;
  }
  if (e.stage === 'freeze') {
    // 하던 일을 멈추고 일어나 플레이어를 본다
    if (m.posture === 'sit' || m.rise < 1) {
      m.rise = clamp(m.rise + dt / 0.35, 0, 1);
      if (m.rise >= 1) m.posture = 'stand';
    } else m.posture = 'stand';
    faceTo(m, p, dt);
    if (d.route) stepDadRouteEnding(sim, dt);
    else {
      d.posture = 'stand';
      faceTo(d, p, dt);
    }
    if (e.t >= ENDING.FREEZE) {
      const spots = endingSpots(sim);
      m.rise = 1;
      m.route = { i: 0, steps: [walkTo(spots.mom)] };
      const dadSteps: RouteStep[] = d.route ? d.route.steps.slice(d.route.i) : [];
      d.route = { i: 0, steps: [...dadSteps.filter((s) => s.k === 'walk' && s.pts?.length && s.goal.x > WORLD.W - 20), walkTo(spots.dad)] };
      e.stage = 'gather';
    }
    return;
  }
  // 걸어서 다가오기 (경로 찾기 그대로 — 가구·상을 통과하지 않음)
  const walkOne = (w: Walker, other: Walker, yields: boolean): boolean => {
    const st = w.route?.steps[w.route.i];
    if (!st || st.k !== 'walk') {
      w.posture = 'stand';
      faceTo(w, p, dt);
      return true;
    }
    if (walkAlong(w, st, dt, ENDING.WALK_SPEED, other, yields)) {
      w.route!.i += 1;
      return w.route!.i >= w.route!.steps.length;
    }
    w.cone.x = w.x;
    w.cone.y = w.y;
    return false;
  };
  e.arrived.mom = walkOne(m, d, false);
  e.arrived.dad = walkOne(d, m, true);
  if (e.stage === 'gather') {
    e.gatherT += dt;
    if ((e.arrived.mom && e.arrived.dad) || e.gatherT >= ENDING.MAX_GATHER) {
      e.stage = 'talk';
      e.idx = -1;
      e.idxT = 0;
    }
    return;
  }
  if (e.stage === 'talk') {
    e.idxT -= dt;
    if (e.idxT <= 0) {
      e.idx += 1;
      const l = TIMELINE[e.idx];
      if (!l) {
        e.stage = 'fade';
        e.idxT = ENDING.FADE;
        sim.line = null;
        ev.push({ type: 'happyFade' });
        // 엔딩 시작 시점의 실제 점수로 기록
        ev.push({ type: 'end' });
        return;
      }
      e.idxT = l.t;
      if (l.mood !== e.mood) {
        e.mood = l.mood;
        ev.push({ type: 'happyTurn' });
      }
      if (l.who) sim.line = { text: l.text, t: l.t, angry: l.mood === 'tense' && l.who !== 'player', who: l.who as Speaker };
      else sim.line = null;
    }
    return;
  }
  // fade
  e.idxT -= dt;
  if (e.idxT <= 0) {
    sim.phase = 'result';
    ev.push({ type: 'result' });
  }
}

function stepDadRouteEnding(sim: Sim, dt: number) {
  const d = sim.dad;
  const st = d.route?.steps[d.route.i];
  if (st?.k === 'walk' && walkAlong(d, st, dt, ENDING.WALK_SPEED, null, true)) d.route!.i += 1;
}

/** 엔딩 대사 진행 정보 (화면용) */
export const endingLineIndex = (sim: Sim) => sim.ending?.idx ?? -1;

// ───────── 한 프레임 ─────────

export function stepSim(sim: Sim, dtRaw: number, input: Input): SimEvent[] {
  const ev: SimEvent[] = [];
  if (sim.paused || sim.phase === 'idle' || sim.phase === 'result') return ev;
  const dt = Math.min(Math.max(dtRaw, 0), 0.05);
  const prevT = sim.phaseT;
  sim.phaseT += dt;

  if (sim.phase === 'countdown') {
    const n = 3;
    const step = GAME.COUNTDOWN / n;
    for (let i = 1; i < n; i++) if (prevT < step * i && sim.phaseT >= step * i) ev.push({ type: 'countdownTick' });
    if (sim.phaseT >= GAME.COUNTDOWN) {
      sim.phase = 'play';
      sim.phaseT = 0;
      ev.push({ type: 'start' });
    }
    return ev;
  }

  if (sim.phase === 'ending') {
    // 제한시간·조작·감시·의심도 모두 멈춘 채 연출만
    stepEnding(sim, dt, ev);
    return ev;
  }

  if (sim.phase === 'end') {
    if (sim.phaseT >= GAME.END_DELAY) {
      sim.phase = 'result';
      ev.push({ type: 'result' });
    }
    return ev;
  }

  // ── play ──
  const prevElapsed = sim.elapsed;
  sim.elapsed = Math.min(GAME.DURATION, sim.elapsed + dt);
  if (prevElapsed < GAME.HIDE_SCORE_AT && sim.elapsed >= GAME.HIDE_SCORE_AT) {
    sim.scoreHidden = true;
    ev.push({ type: 'hideScore' });
  }
  const left = GAME.DURATION - sim.elapsed;
  if (left <= 10 && Math.ceil(left) !== Math.ceil(GAME.DURATION - prevElapsed)) ev.push({ type: 'clockTick' });

  while (sim.refillIdx < REFILL.TIMES.length && sim.elapsed >= REFILL.TIMES[sim.refillIdx]) {
    sim.refillIdx += 1;
    sim.mom.pendingRefills += 1;
  }

  const p = sim.player;
  const mom = sim.mom;

  // 이동
  let mx = input.mx;
  let my = input.my;
  const mag = Math.hypot(mx, my);
  if (mag > 1) {
    mx /= mag;
    my /= mag;
  }
  const wantsMove = mag > PLAYER.DEADZONE;
  let moved = false;
  if (wantsMove) {
    const to = moveWithCollision(p, mx * PLAYER.SPEED * dt, my * PLAYER.SPEED * dt);
    moved = Math.hypot(to.x - p.x, to.y - p.y) > 0.01;
    p.x = to.x;
    p.y = to.y;
    p.dir = dirFromAngle(Math.atan2(my, mx));
    p.walkT += dt;
  }
  p.moving = wantsMove && moved;

  // 먹기
  sim.target = nearestPlate(sim);
  if (!input.eat) p.eatLock = false;
  const focusNow = mom.mode === 'focus';
  // 집중 감시 시작 때 누르고 있던 버튼은 유예 시간 동안만 봐준다 (그 뒤에도 누르고 있으면 먹으려는 것)
  const lockActive = p.eatLock && !(focusNow && mom.focusT >= FOCUS.INPUT_GRACE);
  const tryingToEat = input.eat && !lockActive && sim.target >= 0;

  if (tryingToEat && focusNow) {
    // 집중 감시 중에 먹으려 하면 바로 발각
    bust(sim, ev);
    return ev;
  }

  if (tryingToEat && !wantsMove) {
    if (p.eatPlate !== sim.target) {
      p.eatPlate = sim.target;
      p.progress = 0;
    }
    const plate = sim.plates[p.eatPlate];
    const spec = FOODS[plate.def.food];
    // 먹는 동안은 접시 쪽을 본다
    p.dir = dirFromAngle(Math.atan2(plate.def.y - p.y, plate.def.x - p.x));
    p.progress += dt / spec.eatTime;
    if (p.progress >= 1) {
      p.progress = 0;
      plate.count -= 1;
      sim.score += plate.def.score;
      sim.eaten += 1;
      sim.byType[spec.type] += 1;
      p.chew = PLAYER.CHEW_TIME;
      p.chewFood = spec.type;
      const side = sideOfX(plate.def.x);
      if (side) sim.heat[side] += 1;
      ev.push({ type: 'bite', food: spec.type, plate: p.eatPlate, score: plate.def.score });
      if (plate.count <= 0) p.eatPlate = -1;
      // 히든 해피엔딩: 정상적으로 먹어 목표 점수에 닿는 순간 (한 판에 한 번, 시간 종료보다 우선)
      if (!sim.ending && sim.score >= HAPPY_ENDING_SCORE) {
        startEnding(sim, ev);
        return ev;
      }
    }
  } else {
    // 이동하거나 손을 떼면 다 먹지 못한 게이지는 처음으로
    if (p.progress > 0) ev.push({ type: 'eatCancel' });
    p.progress = 0;
    p.eatPlate = -1;
  }
  if (p.chew > 0) {
    p.chew = Math.max(0, p.chew - dt);
    if (p.chew === 0) p.chewFood = null;
  }
  sim.heat.L = Math.max(0, sim.heat.L - HEAT.DECAY * dt);
  sim.heat.R = Math.max(0, sim.heat.R - HEAT.DECAY * dt);

  stepMom(sim, dt, ev);
  stepDad(sim, dt, ev);
  if ((sim.phase as Phase) !== 'play') return ev;

  // 시야 판정 (화면의 부채꼴·인기척 원과 같은 함수) + 제사상 위험 구역
  const dad = sim.dad;
  sim.seenBy.mom = watcherSees(mom, p);
  sim.seenBy.dad = dadActive(dad) && watcherSees(dad, p);
  sim.seen = sim.seenBy.mom || sim.seenBy.dad;
  sim.near = inDangerZone(p);
  sim.watchfulness = watchfulness(mom);
  const eating = p.progress > 0;
  const chewing = p.chew > 0;
  sim.action = eating ? 'eating' : chewing ? 'chewing' : sim.near ? 'near' : p.moving ? 'move' : 'still';

  if ((mom.mode as MomMode) !== 'focus') {
    const w = sim.watchfulness;
    // 돌아다니는 감시자에게 위험 구역에서 들키면: 연속 발견 한 번마다 최초 1회 크게 (엄마·아빠 공통 1회)
    const roamMom = w === 'roam' && sim.seenBy.mom;
    if (sim.near && (roamMom || sim.seenBy.dad)) {
      sim.unspotT = 0;
      if (!sim.spotted) {
        sim.spotted = true;
        const by = roamMom ? 'mom' : 'dad';
        ev.push({ type: 'spotted', by });
        if (sim.lineCooldown <= 0) say(sim, ev, by === 'mom' ? LINES.spotted : LINES.dadSpotted, true, 1.4, by);
        addSuspicion(sim, ev, SUSPICION.ROAM_SPOT);
      }
    } else {
      sim.unspotT += dt;
      if (sim.unspotT >= SUSPICION.SPOT_RESET) sim.spotted = false;
    }
    if ((sim.mom.mode as MomMode) !== 'focus') {
      const rates: number[] = [];
      if (sim.seenBy.mom && w) rates.push(SUSPICION.RATE[w][sim.action]);
      if (sim.seenBy.dad) rates.push(SUSPICION.RATE.roam[sim.action]);
      if (sim.seen) {
        p.safeTime = 0;
        rates.sort((a, b) => b - a);
        const hi = rates[0] ?? 0;
        // 동시에 보이면 큰 쪽 + 작은 쪽(큰 쪽의 절반까지) → 최대 1.5배
        const rate = hi + (rates[1] !== undefined && hi > 0 ? Math.min(Math.max(0, rates[1]), hi * (SUSPICION.BOTH_MAX - 1)) : 0);
        if (rate !== 0) addSuspicion(sim, ev, rate * dt);
      } else {
        p.safeTime += dt;
        if (p.safeTime >= SUSPICION.SAFE_DELAY) addSuspicion(sim, ev, -tierAt(sim.elapsed).decay * dt);
      }
    }
  }

  // 엄마 표정·대사
  const mood: 0 | 1 | 2 = sim.suspicion >= SUSPICION.ANGRY_AT ? 2 : sim.suspicion >= SUSPICION.CURIOUS_AT ? 1 : 0;
  if (sim.line) {
    sim.line.t -= dt;
    if (sim.line.t <= 0) sim.line = null;
  }
  sim.lineCooldown = Math.max(0, sim.lineCooldown - dt);
  if (mom.mode !== 'focus' && mood > 0 && (mood > sim.mood || (sim.seenBy.mom && sim.lineCooldown <= 0 && sim.rng() < dt * 0.4))) {
    say(sim, ev, pickLine(sim, mood === 2 ? LINES.angry : LINES.curious), mood === 2);
  }
  sim.mood = mood;

  if (sim.elapsed >= GAME.DURATION) {
    sim.endReason = 'time';
    sim.survival = GAME.DURATION;
    finish(sim, ev);
    ev.push({ type: 'timeUp' });
  }
  return ev;
}

function bust(sim: Sim, ev: SimEvent[]) {
  sim.endReason = 'busted';
  sim.survival = sim.elapsed;
  sim.player.progress = 0;
  say(sim, ev, LINES.busted, true, 5);
  ev.push({ type: 'busted' });
  finish(sim, ev);
}

function finish(sim: Sim, ev: SimEvent[]) {
  sim.phase = 'end';
  sim.phaseT = 0;
  ev.push({ type: 'end' });
}

/** 집중 감시 남은 초 */
export const focusLeft = (sim: Sim) => (sim.mom.mode === 'focus' ? Math.max(0, FOCUS.DURATION - sim.mom.focusT) : 0);

/** 테스트·디버그용: 집중 감시를 바로 시작 */
export function forceFocus(sim: Sim): SimEvent[] {
  const ev: SimEvent[] = [];
  startFocus(sim, ev);
  return ev;
}

/** 테스트·디버그용: 순찰을 바로 시작 */
export function forcePatrol(sim: Sim): SimEvent[] {
  const ev: SimEvent[] = [];
  beginPatrol(sim, ev);
  return ev;
}

/** 테스트·디버그용: 아빠를 바로 들여보낸다 */
export function forceDad(sim: Sim): SimEvent[] {
  const ev: SimEvent[] = [];
  beginDadEnter(sim, ev);
  return ev;
}

/** 테스트·디버그용: 히든 엔딩을 바로 시작 */
export function forceEnding(sim: Sim): SimEvent[] {
  const ev: SimEvent[] = [];
  startEnding(sim, ev);
  return ev;
}
