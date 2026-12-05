import { describe, expect, it } from 'vitest';
import { DAD, ENDING, FOCUS, FOODS, GAME, HAPPY_ENDING_SCORE, PATROL, PATROL_ROUTES, PROXIMITY, REFILL, STOCK, SUSPICION, VISION, halfRad, watchDegAt } from './config';
import { angleDiff, conePolygon, distToRect, inCone, lineOfSight, moveWithCollision } from './geometry';
import {
  createSim,
  forceDad,
  forceEnding,
  forceFocus,
  forcePatrol,
  inDangerZone,
  lookoutPoint,
  nearestPlate,
  startGame,
  stepSim,
  watcherSees,
  type Input,
  type Sim,
  type SimEvent,
} from './logic';
import { DAD_WORK, MOM_SEAT, MOM_SOLIDS, PLATES, PROPS, SIGHT_BLOCKERS, SOLIDS, TABLE, TABLE_DECOR, WORLD, type Rect } from './map';
import { findPath, findPathNear, pathLength, standable, walkable } from './path';

const IDLE: Input = { mx: 0, my: 0, eat: false };
const EAT: Input = { mx: 0, my: 0, eat: true };
const DT = 1 / 60;

function run(sim: Sim, seconds: number, input: Input | ((s: Sim) => Input) = IDLE): SimEvent[] {
  const all: SimEvent[] = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) all.push(...stepSim(sim, DT, typeof input === 'function' ? input(sim) : input));
  return all;
}

/** rng=0 → 감시 패턴은 항상 '정면 확인', 간격은 최소값 */
function playing(rng: () => number = () => 0): Sim {
  const sim = createSim(rng);
  startGame(sim);
  run(sim, GAME.COUNTDOWN + DT);
  expect(sim.phase).toBe('play');
  return sim;
}

const plateIndex = (id: string) => PLATES.findIndex((p) => p.id === id);

/** 접시 앞(상 바깥)에 세운다: 1열은 위, 5열은 아래, 그 사이는 옆 */
function standAt(sim: Sim, id: string) {
  const p = PLATES[plateIndex(id)];
  if (p.y < TABLE.y + 15) {
    sim.player.x = p.x;
    sim.player.y = TABLE.y - 4;
  } else if (p.y > TABLE.y + TABLE.h - 15) {
    sim.player.x = p.x;
    sim.player.y = TABLE.y + TABLE.h + 4;
  } else {
    sim.player.x = p.x < 128 ? TABLE.x - 7 : TABLE.x + TABLE.w + 7;
    sim.player.y = p.y;
  }
}

/** 엄마를 감시하지 않는 상태로 붙잡아 둔다 */
function calmMom(sim: Sim) {
  sim.mom.nextWatch = 999;
  sim.mom.nextPatrol = 999;
}

/** 앉은 채 정면을 오래 보는 감시로 고정 */
function holdWatch(sim: Sim, angle = Math.PI / 2) {
  const m = sim.mom;
  m.mode = 'watch';
  m.t = 1;
  m.segs = [{ from: angle, to: angle, dur: 60 }];
  m.seg = 0;
  m.segT = 0;
  m.watchHalf = 0.6;
  m.watchRange = 260;
  m.cone.angle = angle;
  m.cone.half = 0.6;
  m.cone.range = 260;
}

/** 엄마를 서서 둘러보는 리필 단계로 고정 (돌아다니는 상태) */
function holdRoaming(sim: Sim, at: { x: number; y: number }, angle: number) {
  const m = sim.mom;
  m.mode = 'refill';
  m.x = at.x;
  m.y = at.y;
  m.posture = 'stand';
  m.rise = 1;
  m.route = { i: 0, steps: [{ k: 'look', plan: { kind: 'inspect' }, segs: [{ from: angle, to: angle, dur: 60 }] }] };
  m.t = 0;
  m.cone.x = at.x;
  m.cone.y = at.y;
  m.cone.angle = angle;
  m.cone.half = 0.5;
  m.cone.range = 135;
}

describe('먹기', () => {
  it('섭취 시간만큼 누르고 있으면 1개를 먹고 점수를 얻는다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'yakgwa');
    expect(sim.plates[plateIndex('yakgwa')].count).toBe(STOCK.hangwa);
    const ev = run(sim, FOODS.hangwa.eatTime + 0.05, EAT);
    expect(ev.filter((e) => e.type === 'bite')).toHaveLength(1);
    expect(sim.score).toBe(PLATES[plateIndex('yakgwa')].score);
    expect(sim.plates[plateIndex('yakgwa')].count).toBe(STOCK.hangwa - 1);
    expect(sim.byType.hangwa).toBe(1);
  });

  it('계속 누르고 있으면 같은 음식을 연속으로 먹고, 다 떨어지면 멈춘다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'yugwa');
    run(sim, FOODS.hangwa.eatTime * (STOCK.hangwa + 2), EAT);
    expect(sim.plates[plateIndex('yugwa')].count).toBe(0);
    expect(sim.byType.hangwa).toBe(STOCK.hangwa);
  });

  it('손을 떼면 미완료 게이지가 초기화되고, 씹기는 잠시 이어진다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'apple');
    run(sim, FOODS.fruit.eatTime * 0.6, EAT);
    expect(sim.player.progress).toBeGreaterThan(0.4);
    run(sim, DT);
    expect(sim.player.progress).toBe(0);
    run(sim, FOODS.fruit.eatTime + 0.05, EAT);
    expect(sim.byType.fruit).toBe(1);
    run(sim, 0.1);
    expect(sim.player.chew).toBeGreaterThan(0);
    expect(sim.action).toBe('chewing');
  });

  it('먹는 도중 움직이면 섭취가 취소된다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'pear');
    run(sim, FOODS.fruit.eatTime * 0.7, EAT);
    const ev = run(sim, 0.1, { mx: 1, my: 0, eat: true });
    expect(ev.some((e) => e.type === 'eatCancel')).toBe(true);
    expect(sim.player.progress).toBe(0);
    expect(sim.byType.fruit).toBe(0);
  });

  it('가장 가까운 먹을 수 있는 접시만 고르고, 차림(나무 제기)은 고르지 않는다', () => {
    const sim = playing();
    expect(nearestPlate(sim, 75, TABLE.y - 4)).toBe(plateIndex('soupL'));
    expect(nearestPlate(sim, 154, TABLE.y - 4)).toBe(plateIndex('soupR'));
    expect(nearestPlate(sim, 128, 296)).toBe(-1);
    expect(nearestPlate(sim, TABLE.x - 7, 178)).toBe(plateIndex('tteok'));
    expect(nearestPlate(sim, TABLE.x + TABLE.w + 7, 178)).toBe(plateIndex('sanjeok'));
    // 술잔(1열 가운데)·밥 앞에 서도 먹을 접시가 없다
    const cup = TABLE_DECOR.find((d) => d.art === 'cup')!;
    expect(nearestPlate(sim, cup.x, TABLE.y - 4)).toBe(-1);
  });
});

describe('제사상 차림', () => {
  it('방향별 점수: 서(오른쪽) < 남(아래) < 동(왼쪽) < 북(엄마 쪽)', () => {
    const scores = (z: string) => PLATES.filter((p) => p.zone === z).map((p) => p.score);
    for (const z of ['N', 'E', 'S', 'W']) expect(scores(z).length).toBeGreaterThan(0);
    expect(Math.max(...scores('W'))).toBeLessThan(Math.min(...scores('S')));
    expect(Math.max(...scores('S'))).toBeLessThan(Math.min(...scores('E')));
    expect(Math.max(...scores('E'))).toBeLessThan(Math.min(...scores('N')));
    // 방향과 실제 위치가 맞는다 (왼쪽=동, 오른쪽=서)
    for (const p of PLATES) {
      if (p.zone === 'N') expect(p.y).toBe(148);
      if (p.zone === 'S') expect(p.y).toBe(208);
      if (p.zone === 'E') expect(p.x).toBeLessThan(TABLE.x + 20);
      if (p.zone === 'W') expect(p.x).toBeGreaterThan(TABLE.x + TABLE.w - 20);
    }
    // 같은 전이라도 동쪽이 서쪽보다 점수가 높다
    expect(PLATES[plateIndex('jeonL')].score).toBeGreaterThan(PLATES[plateIndex('jeonR')].score);
  });

  it('진설 원칙: 반서갱동 · 어동육서 · 두동미서 · 좌포우혜 · 조율이시 · 홍동백서 (왼쪽=동)', () => {
    const at = (art: string) => TABLE_DECOR.filter((d) => d.art === art).map((d) => d.x);
    const plateX = (id: string) => PLATES[plateIndex(id)].x;
    // 반서갱동: 국은 같은 차림 밥의 동쪽(왼쪽)
    const rice = at('rice').sort((a, b) => a - b);
    expect(plateX('soupL')).toBeLessThan(rice[0]);
    expect(plateX('soupR')).toBeLessThan(rice[1]);
    expect(plateX('soupR')).toBeGreaterThan(rice[0]);
    // 어동육서: 생선은 동쪽, 고기는 서쪽 (적·탕·산적)
    expect(at('fish')[0]).toBeLessThan(at('yukjeok')[0]);
    const tang = TABLE_DECOR.filter((d) => d.art === 'tang');
    expect(tang.find((d) => d.variant === 2)!.x).toBeLessThan(tang.find((d) => d.variant === 0)!.x);
    expect(plateX('sanjeok')).toBeGreaterThan(plateX('tteok'));
    // 좌포우혜: 포는 서쪽, 식혜는 동쪽
    expect(at('po')[0]).toBeGreaterThan(at('sikhye')[0]);
    // 조율이시: 서쪽(오른쪽)부터 대추 · 밤 · 배 · 감
    expect(at('jujube')[0]).toBeGreaterThan(at('chestnut')[0]);
    expect(at('chestnut')[0]).toBeGreaterThan(plateX('pear'));
    expect(plateX('pear')).toBeGreaterThan(at('persimmon')[0]);
    // 홍동백서: 붉은 사과는 흰 배의 동쪽
    expect(plateX('apple')).toBeLessThan(plateX('pear'));
    // 상이 가로로 더 길다
    expect(TABLE.w).toBeGreaterThanOrEqual(TABLE.h * 2);
  });

  it('5열 차림: 1열 밥·잔, 3열 탕, 4열 포·나물, 5열 대추·밤이 놓여 있다', () => {
    const rowOf = (y: number) => [148, 163, 178, 193, 208].indexOf(y) + 1;
    const arts = (r: number) => TABLE_DECOR.filter((d) => rowOf(d.y) === r).map((d) => d.art);
    expect(arts(1)).toEqual(expect.arrayContaining(['rice', 'cup']));
    expect(arts(3)).toEqual(['tang', 'tang', 'tang']);
    expect(arts(4)).toEqual(expect.arrayContaining(['po', 'gosari', 'doraji', 'sigeumchi']));
    expect(arts(5)).toEqual(expect.arrayContaining(['jujube', 'chestnut']));
  });

  it('먹기 쉬운 남·서쪽 음식만으로는 높은 점수가 나오지 않는다', () => {
    const low = PLATES.filter((p) => p.zone === 'S' || p.zone === 'W').reduce((s, p) => s + STOCK[p.food] * p.score, 0);
    expect(low).toBeLessThan(HAPPY_ENDING_SCORE / 2);
  });
});

describe('한옥 실내 가구', () => {
  it('장독·건초 대신 한옥 살림만 있고, 수납장(찬장·반닫이)·병풍만 시야를 가린다', () => {
    const kinds = PROPS.map((p) => p.kind as string);
    expect(kinds).not.toContain('jars');
    expect(kinds).not.toContain('bales');
    for (const p of PROPS) {
      if (p.kind === 'soban' || p.kind === 'cushion' || p.kind === 'basket') expect(p.blocksSight).toBe(false);
      if (p.kind === 'chanjang' || p.kind === 'byeongpung' || p.kind === 'bandaji') expect(p.blocksSight).toBe(true);
      if (p.kind === 'cushion') expect(p.solid).toBe(false);
      else expect(p.solid).toBe(true);
    }
    // 키 큰 찬장·병풍은 방 가장자리(벽에 붙어 있고 상에서 멀다)에만 (반닫이는 엄마 옆 수납장)
    for (const p of PROPS.filter((q) => q.blocksSight && q.kind !== 'bandaji')) {
      const b = p.box;
      const onWall = b.x <= 8 || b.x + b.w >= WORLD.W - 8;
      expect(onWall).toBe(true);
      expect(distToRect({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, TABLE)).toBeGreaterThan(40);
    }
  });

  it('낮은 소반 뒤에 있어도 엄마 시야에 보인다', () => {
    const soban = PROPS.find((p) => p.id === 'jegiSoban')!.box;
    const behind = { x: soban.x + soban.w / 2, y: soban.y + soban.h + 8 };
    const cone = { x: MOM_SEAT.x, y: MOM_SEAT.y, angle: Math.atan2(behind.y - MOM_SEAT.y, behind.x - MOM_SEAT.x), half: 0.4, range: 300 };
    expect(inCone(cone, behind, SIGHT_BLOCKERS)).toBe(true);
  });

  it('플레이어는 상 네 방향과 시작 위치 사이를 모두 오갈 수 있다', () => {
    const spots = [
      { x: 98, y: TABLE.y - 4 },
      { x: TABLE.x - 7, y: 170 },
      { x: TABLE.x + TABLE.w + 7, y: 170 },
      { x: 141, y: TABLE.y + TABLE.h + 4 },
    ];
    // 엄마 동선 격자로 확인 (플레이어 몸 크기와 같다)
    for (const s of spots) expect(findPath({ x: 128, y: 296 }, s, [TABLE, ...PROPS.filter((p) => p.solid).map((p) => p.box)]).length).toBeGreaterThan(0);
  });
});

describe('충돌·시야', () => {
  it('제사상·가구는 통과할 수 없다', () => {
    const to = moveWithCollision({ x: 140, y: 240 }, 0, -100);
    expect(to.y).toBeGreaterThanOrEqual(TABLE.y + TABLE.h);
    const box = SIGHT_BLOCKERS[0];
    const to2 = moveWithCollision({ x: box.x + box.w / 2, y: box.y + box.h + 10 }, 0, -40);
    expect(to2.y).toBeGreaterThanOrEqual(box.y + box.h);
  });

  it('부채꼴 안이라도 키 큰 가구에 가리면 보이지 않는다 (그림도 같은 곳에서 잘린다)', () => {
    const box = SIGHT_BLOCKERS[0];
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const cone = { x: MOM_SEAT.x, y: MOM_SEAT.y, angle: Math.atan2(cy - MOM_SEAT.y, cx - MOM_SEAT.x), half: 0.5, range: 300 };
    const far = { x: MOM_SEAT.x + (cx - MOM_SEAT.x) * 1.6, y: MOM_SEAT.y + (cy - MOM_SEAT.y) * 1.6 };
    expect(lineOfSight(cone, far, SIGHT_BLOCKERS)).toBe(false);
    expect(inCone(cone, far, SIGHT_BLOCKERS)).toBe(false);
    expect(inCone(cone, far, [])).toBe(true);
    const poly = conePolygon({ ...cone, half: 0.01 }, SIGHT_BLOCKERS, 2);
    const tip = poly[2];
    expect(Math.hypot(tip.x - cone.x, tip.y - cone.y)).toBeLessThan(Math.hypot(far.x - cone.x, far.y - cone.y));
  });
});

describe('엄마 동선 (경로 찾기)', () => {
  it('찾은 경로의 모든 구간은 가구·상·불판을 통과하지 않는다', () => {
    const pts = findPathNear(MOM_SEAT, PLATES[plateIndex('jeonL')], REFILL.PLACE_REACH);
    let a = MOM_SEAT;
    for (const b of pts) {
      expect(walkable(a, b)).toBe(true);
      a = b;
    }
    const last = pts[pts.length - 1];
    expect(Math.hypot(last.x - PLATES[plateIndex('jeonL')].x, last.y - PLATES[plateIndex('jeonL')].y)).toBeLessThanOrEqual(REFILL.PLACE_REACH);
  });

  it('꺾이는 점이 적은 짧은 경로: 자리 → 전 접시 → 반대편 전 접시 → 자리', () => {
    const toL = findPathNear(MOM_SEAT, PLATES[plateIndex('jeonL')], REFILL.PLACE_REACH);
    const atL = toL[toL.length - 1];
    const toR = findPathNear(atL, PLATES[plateIndex('jeonR')], REFILL.PLACE_REACH);
    const atR = toR[toR.length - 1];
    const back = findPath(atR, MOM_SEAT);
    expect(toL.length).toBeLessThanOrEqual(3);
    expect(toR.length).toBeLessThanOrEqual(2);
    expect(back.length).toBeLessThanOrEqual(3);
    // 상 위쪽 통로로 바로 건너간다 (상을 빙 돌지 않음)
    expect(Math.max(...toR.map((p) => p.y))).toBeLessThan(TABLE.y);
    expect(pathLength(atL, toR)).toBeLessThan(Math.hypot(atR.x - atL.x, atR.y - atL.y) * 1.1);
    const total = pathLength(MOM_SEAT, toL) + pathLength(atL, toR) + pathLength(atR, back);
    expect(total).toBeLessThan(360);
  });

  it('가구 배치가 바뀌면 새 배치를 피해 다시 경로를 찾는다', () => {
    const atL = { x: 78, y: 131 };
    const atR = { x: 178, y: 131 };
    const wall: Rect = { x: 120, y: 104, w: 16, h: 33 };
    const solids = [...MOM_SOLIDS, wall];
    expect(walkable(atL, atR, solids)).toBe(false);
    const pts = findPath(atL, atR, solids);
    expect(pts.length).toBeGreaterThan(0);
    let a = atL;
    for (const b of pts) {
      expect(walkable(a, b, solids)).toBe(true);
      a = b;
    }
    expect(pts[pts.length - 1]).toEqual(atR);
  });

  it('20초에 엄마가 걸어가서 전을 채우고, 둘러본 뒤 자리로 돌아온다 (순간이동·끼임·떨림 없음)', () => {
    const sim = playing(() => 0.5);
    calmMom(sim);
    sim.player.x = 128;
    sim.player.y = 300;
    const iL = plateIndex('jeonL');
    const iR = plateIndex('jeonR');
    sim.plates[iL].count = 1;
    sim.plates[iR].count = 2;
    run(sim, REFILL.TIMES[0] - sim.elapsed - 0.05);
    expect(sim.mom.mode).not.toBe('refill');
    const order: string[] = [];
    let maxJump = 0;
    let px = sim.mom.x;
    let py = sim.mom.y;
    let walkFrames = 0;
    let aligned = 0;
    let stuck = 0;
    let turns = 0;
    let prevHeading: number | null = null;
    let inspected = false;
    let done = -1;
    let started = false;
    for (let i = 0; i < 60 * 19; i++) {
      const ev = stepSim(sim, DT, IDLE);
      for (const e of ev) if (e.type === 'refillPlace') order.push(sim.plates[e.plate].def.id);
      const m = sim.mom;
      const step = m.route?.steps[m.route.i];
      if (step?.k === 'look') inspected = true;
      const dx = m.x - px;
      const dy = m.y - py;
      const d = Math.hypot(dx, dy);
      maxJump = Math.max(maxJump, d);
      if (m.mode === 'refill' && m.posture !== 'sit') expect(standable(m.x, m.y)).toBe(true);
      if (m.posture === 'walk') {
        walkFrames++;
        if (d < 0.2) stuck++;
        if (d > 0.2) {
          const h = Math.atan2(dy, dx);
          if (prevHeading !== null && Math.abs(angleDiff(h, prevHeading)) > 0.35) turns++;
          prevHeading = h;
          if (Math.abs(angleDiff(m.cone.angle, h)) < 0.35) aligned++;
        }
      } else prevHeading = null;
      if (m.mode === 'refill') started = true;
      if (started && done < 0 && m.mode === 'cook') done = sim.elapsed;
      px = m.x;
      py = m.y;
    }
    expect(order.sort()).toEqual(['jeonL', 'jeonR']);
    expect(inspected).toBe(true);
    expect(sim.plates[iL].count).toBe(1 + REFILL.AMOUNT);
    expect(sim.plates[iR].count).toBe(2 + REFILL.AMOUNT);
    expect(maxJump).toBeLessThan(2);
    // 걷는 동안 멈추거나 제자리걸음하지 않는다
    expect(stuck).toBe(0);
    // 꺾이는 점에서만 방향이 바뀐다 (네 구간 합쳐 몇 번)
    expect(turns).toBeLessThanOrEqual(6);
    // 걷는 방향 = 보는 방향(시야)
    expect(aligned / walkFrames).toBeGreaterThan(0.9);
    // 리필은 다음 리필 전에 끝나고 자리에 앉는다
    expect(done).toBeGreaterThan(REFILL.TIMES[0]);
    expect(done - REFILL.TIMES[0]).toBeLessThan(15);
    expect(sim.mom.x).toBe(MOM_SEAT.x);
    expect(sim.mom.y).toBe(MOM_SEAT.y);
    expect(sim.mom.posture).toBe('sit');
  });

  it('자주 먹은 쪽 전 접시를 나중에 채우고 그쪽에서 상을 둘러본다', () => {
    const sim = playing(() => 0.5);
    calmMom(sim);
    sim.heat.L = 4;
    sim.heat.R = 0;
    sim.player.x = 128;
    sim.player.y = 300;
    const order: string[] = [];
    const ev = run(sim, REFILL.TIMES[0] - sim.elapsed + 12);
    for (const e of ev) if (e.type === 'refillPlace') order.push(sim.plates[e.plate].def.id);
    expect(order).toEqual(['jeonR', 'jeonL']);
  });

  it('자리 밖에서 감시가 끝나도 순간이동 없이 걸어서 자리로 돌아간다', () => {
    const sim = playing(() => 0.5);
    sim.mom.x = 178;
    sim.mom.y = 131;
    sim.mom.posture = 'stand';
    sim.mom.rise = 1;
    sim.mom.mode = 'watch';
    sim.mom.segs = [{ from: Math.PI / 2, to: Math.PI / 2, dur: 0.1 }];
    run(sim, 0.3);
    expect(sim.mom.mode).toBe('patrol');
    expect(Math.hypot(sim.mom.x - MOM_SEAT.x, sim.mom.y - MOM_SEAT.y)).toBeGreaterThan(20);
    run(sim, 6);
    expect(sim.mom.x).toBe(MOM_SEAT.x);
    expect(sim.mom.y).toBe(MOM_SEAT.y);
    expect(sim.mom.posture).toBe('sit');
  });

  it('순찰: 상 모서리까지 걸어가 옆면을 살피고 돌아와 앉는다', () => {
    const sim = playing(() => 0.2);
    calmMom(sim);
    sim.heat.L = 5;
    const ev = forcePatrol(sim);
    expect(ev.some((e) => e.type === 'patrolStart')).toBe(true);
    let reached = false;
    let looked = false;
    for (let i = 0; i < 60 * 16; i++) {
      stepSim(sim, DT, { mx: 0, my: 0, eat: false });
      const lp = lookoutPoint('LT');
      if (Math.hypot(sim.mom.x - lp.x, sim.mom.y - lp.y) < 8) reached = true;
      if (sim.mom.route?.steps[sim.mom.route.i]?.k === 'look') looked = true;
    }
    expect(reached).toBe(true);
    expect(looked).toBe(true);
    expect(sim.mom.mode).toBe('cook');
    expect(sim.mom.x).toBe(MOM_SEAT.x);
  });

  it('리필이 곧 오면 순찰을 나가지 않는다 (리필과 겹치지 않음)', () => {
    const sim = playing(() => 0.5);
    run(sim, REFILL.TIMES[0] - PATROL.MIN_GAP_TO_REFILL + 1 - sim.elapsed);
    sim.mom.mode = 'telegraph';
    sim.mom.pattern = 'patrol';
    sim.mom.t = 10;
    const ev = run(sim, DT * 2);
    expect(ev.some((e) => e.type === 'patrolStart')).toBe(false);
    expect(sim.mom.mode).toBe('watch');
  });
});

describe('의심도: 엄마 상태별 기준', () => {
  it('전 부칠 때 시야 밖에서 먹으면 오르지 않는다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'yakgwa');
    run(sim, 2, EAT);
    expect(sim.suspicion).toBe(0);
  });

  it('앉아서 감시: 상 근처에서 발견되면 조금씩, 씹으면 더, 먹으면 가장 빨리 오른다', () => {
    const sim = playing();
    sim.player.x = 154;
    sim.player.y = TABLE.y - 4; // 떡국 앞 (엄마 시야 안)
    holdWatch(sim);
    run(sim, DT);
    expect(sim.seen).toBe(true);
    expect(sim.near).toBe(true);
    const s0 = sim.suspicion;
    run(sim, 1);
    const near = sim.suspicion - s0;
    expect(near).toBeCloseTo(SUSPICION.RATE.watch.near, 0);
    const s1 = sim.suspicion;
    run(sim, 0.8, EAT);
    const eating = (sim.suspicion - s1) / 0.8;
    expect(eating).toBeGreaterThan(SUSPICION.RATE.watch.eating * 0.9);
    expect(eating).toBeGreaterThan(near * 3);
  });

  it('앉아서 감시: 버튼을 떼도 입에 음식이 남아 있으면(씹는 중) 계속 오른다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'apple');
    run(sim, FOODS.fruit.eatTime + 0.02, EAT);
    expect(sim.player.chew).toBeGreaterThan(0);
    holdWatch(sim);
    const s0 = sim.suspicion;
    run(sim, 0.5, IDLE);
    expect(sim.action).toBe('chewing');
    expect(sim.suspicion - s0).toBeGreaterThan(SUSPICION.RATE.watch.chewing * 0.4);
  });

  it('돌아다니는 엄마에게 상 근처에서 들키면: 즉시 +25, 가만히 있어도 약 2초 안에 집중 감시', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'jeonR'); // 상 오른쪽 옆
    holdRoaming(sim, { x: 178, y: 131 }, Math.atan2(sim.player.y - 131, sim.player.x - 178));
    const ev = run(sim, DT);
    expect(ev.some((e) => e.type === 'spotted')).toBe(true);
    expect(sim.suspicion).toBeGreaterThanOrEqual(SUSPICION.ROAM_SPOT);
    // 버튼을 안 누르고 가만히 있어도
    let t = DT;
    while (sim.mom.mode !== 'focus' && t < 4) {
      run(sim, DT, IDLE);
      t += DT;
    }
    expect(sim.mom.mode).toBe('focus');
    expect(t).toBeLessThan(2.4);
  });

  it('최초 발견 가산은 연속 발견 한 번에 한 번만', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'jeonR');
    holdRoaming(sim, { x: 178, y: 131 }, Math.atan2(sim.player.y - 131, sim.player.x - 178));
    const ev = run(sim, 1);
    expect(ev.filter((e) => e.type === 'spotted')).toHaveLength(1);
    // 최초 1회 +25, 그 뒤는 초당 증가만
    expect(sim.suspicion).toBeCloseTo(SUSPICION.ROAM_SPOT + SUSPICION.RATE.roam.near * 1, 0);
  });

  it('돌아다니는 엄마라도 상에서 먼 곳에서 움직이면 훨씬 덜 오른다', () => {
    const sim = playing();
    calmMom(sim);
    sim.player.x = 128;
    sim.player.y = 300;
    expect(inDangerZone(sim.player)).toBe(false);
    holdRoaming(sim, { x: 128, y: 240 }, Math.PI / 2);
    run(sim, 1, { mx: 0.25, my: 0, eat: false });
    expect(sim.seen).toBe(true);
    expect(sim.suspicion).toBeLessThan(SUSPICION.RATE.roam.near / 3);
    expect(sim.suspicion).toBeGreaterThan(0);
  });

  it('돌아다니는 엄마라도 키 큰 가구 뒤는 못 본다 (위치를 무조건 알지 않음)', () => {
    const sim = playing();
    calmMom(sim);
    const tall = PROPS.find((p) => p.id === 'chanjang')!.box;
    sim.player.x = tall.x + tall.w / 2;
    sim.player.y = tall.y - 8;
    const at = { x: tall.x + tall.w / 2, y: tall.y + tall.h + 40 };
    holdRoaming(sim, at, -Math.PI / 2);
    run(sim, 1);
    expect(sim.seen).toBe(false);
    expect(sim.suspicion).toBe(0);
  });

  it('시야 밖에서 한동안 안전해야 의심도가 내려가기 시작한다', () => {
    const sim = playing();
    calmMom(sim);
    sim.suspicion = 50;
    sim.player.x = 128;
    sim.player.y = 300;
    run(sim, SUSPICION.SAFE_DELAY - 0.2);
    expect(sim.suspicion).toBe(50);
    run(sim, 1.2);
    expect(sim.suspicion).toBeLessThan(50);
  });
});

describe('집중 감시', () => {
  it('의심도 100이면 게임 오버가 아니라 10초 집중 감시, 버티면 0으로 초기화', () => {
    const sim = playing();
    sim.suspicion = 99.9;
    sim.player.x = 98;
    sim.player.y = TABLE.y - 4;
    holdWatch(sim);
    const ev = run(sim, 0.5, EAT);
    expect(ev.some((e) => e.type === 'focusStart')).toBe(true);
    expect(sim.phase).toBe('play');
    expect(sim.focusCount).toBe(1);
    // 누르고 있던 버튼은 짧은 유예 시간 동안 무시 → 그 안에 떼면 안 걸림
    expect(sim.player.progress).toBe(0);
    run(sim, 0.05, EAT);
    expect(sim.phase).toBe('play');
    // 이동은 가능
    const y0 = sim.player.y;
    run(sim, 0.5, { mx: 0, my: -1, eat: false });
    expect(sim.player.y).toBeLessThan(y0);
    const left = run(sim, FOCUS.DURATION, IDLE);
    expect(left.some((e) => e.type === 'focusEnd')).toBe(true);
    expect(sim.suspicion).toBeLessThan(5);
    expect(sim.mom.mode).not.toBe('focus');
  });

  it('집중 감시 중 음식을 먹으려 하면 즉시 발각되어 끝난다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'apple');
    forceFocus(sim);
    run(sim, 0.2, IDLE);
    const ev = run(sim, 0.1, EAT);
    expect(ev.some((e) => e.type === 'busted')).toBe(true);
    expect(sim.phase).toBe('end');
    expect(sim.endReason).toBe('busted');
    expect(sim.survival).toBeLessThan(GAME.DURATION);
  });

  it('집중 감시 중에도 제한시간은 줄어든다', () => {
    const sim = playing();
    forceFocus(sim);
    const t0 = sim.elapsed;
    run(sim, 3);
    expect(sim.elapsed - t0).toBeCloseTo(3, 1);
  });

  it('리필하러 걷다가 집중 감시가 시작되면 그 자리에 멈췄다가, 끝나면 리필을 이어서 마친다', () => {
    const sim = playing(() => 0.5);
    calmMom(sim);
    sim.player.x = 128;
    sim.player.y = 300;
    run(sim, REFILL.TIMES[0] - sim.elapsed + 2.2);
    expect(sim.mom.mode).toBe('refill');
    expect(sim.mom.posture).toBe('walk');
    forceFocus(sim);
    const x0 = sim.mom.x;
    const y0 = sim.mom.y;
    run(sim, 3);
    expect(sim.mom.x).toBe(x0);
    expect(sim.mom.y).toBe(y0);
    let places = 0;
    let seated = false;
    for (let i = 0; i < 60 * (FOCUS.DURATION - 3 + 14) && !seated; i++) {
      const ev = stepSim(sim, DT, IDLE);
      places += ev.filter((e) => e.type === 'refillPlace').length;
      if (sim.mom.mode === 'cook') seated = true;
    }
    expect(places).toBe(2);
    expect(seated).toBe(true);
    expect(sim.mom.x).toBe(MOM_SEAT.x);
  });

  it('집중 감시 중 리필 시각이 오면 기다렸다가 끝난 직후 진행한다', () => {
    const sim = playing(() => 0.5);
    run(sim, REFILL.TIMES[0] - sim.elapsed - 1);
    forceFocus(sim);
    run(sim, 2);
    expect(sim.mom.mode).toBe('focus');
    expect(sim.mom.pendingRefills).toBe(1);
    const ev = run(sim, FOCUS.DURATION);
    expect(ev.findIndex((e) => e.type === 'focusEnd')).toBeLessThan(ev.findIndex((e) => e.type === 'refillStart'));
    expect(sim.mom.pendingRefills).toBe(0);
  });
});

describe('리필·진행', () => {
  it('리필하러 와서 음식이 너무 줄어 있으면 의심도가 오른다', () => {
    const sim = playing(() => 0.5);
    sim.plates[plateIndex('apple')].count = 0;
    sim.player.x = 128;
    sim.player.y = 300;
    const ev = run(sim, REFILL.TIMES[0] + 14 - sim.elapsed);
    expect(ev.some((e) => e.type === 'depleted')).toBe(true);
  });

  it('60초부터 점수를 숨기고, 120초에 끝나며 20초마다 리필한다', () => {
    const sim = playing(() => 0.5);
    sim.player.x = 128;
    sim.player.y = 300;
    const ev = run(sim, GAME.DURATION + 1);
    expect(ev.some((e) => e.type === 'hideScore')).toBe(true);
    expect(sim.scoreHidden).toBe(true);
    expect(ev.filter((e) => e.type === 'refillStart').length).toBe(REFILL.TIMES.length);
    expect(sim.phase === 'end' || sim.phase === 'result').toBe(true);
    expect(sim.endReason).toBe('time');
    expect(sim.survival).toBe(GAME.DURATION);
  });

  it('여러 판을 무작위로 돌려도 리필·순찰·감시가 충돌하지 않고 엄마는 늘 설 수 있는 곳에 있다', () => {
    for (let seed = 1; seed <= 6; seed++) {
      let x = seed * 9301;
      const rng = () => ((x = (x * 16807) % 2147483647) / 2147483647);
      const sim = playing(rng);
      sim.player.x = 20;
      sim.player.y = 300;
      let refills = 0;
      let minGap = Infinity;
      const deliveries = new Set<unknown>();
      for (let i = 0; i < 60 * GAME.DURATION; i++) {
        const ev = stepSim(sim, DT, IDLE);
        refills += ev.filter((e) => e.type === 'refillStart').length;
        const m = sim.mom;
        if (m.posture !== 'sit') expect(standable(m.x, m.y)).toBe(true);
        if (m.mode === 'cook') expect(m.x === MOM_SEAT.x && m.y === MOM_SEAT.y).toBe(true);
        const d = sim.dad;
        if (d.present && d.x < WORLD.W - 8) {
          expect(standable(d.x, d.y)).toBe(true);
          // 엄마·아빠는 겹치지 않는다
          if (m.posture !== 'sit') minGap = Math.min(minGap, Math.hypot(m.x - d.x, m.y - d.y));
        }
        if (d.mode === 'deliver') deliveries.add(d.route);
        if (sim.phase !== 'play') break;
      }
      expect(refills).toBe(REFILL.TIMES.length);
      expect(minGap).toBeGreaterThan(8);
      // 아빠는 막혀 서 있지 않고, 후반에 딱 한 번 운반을 마치고 나간다
      expect(deliveries.size).toBe(1);
      expect(sim.dad.mode).toBe('away');
    }
  });

  it('다시 시작하면 모든 상태가 초기화된다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'yakgwa');
    run(sim, 2, EAT);
    sim.suspicion = 50;
    sim.heat.L = 3;
    forceFocus(sim);
    startGame(sim);
    expect(sim.phase).toBe('countdown');
    expect(sim.score).toBe(0);
    expect(sim.elapsed).toBe(0);
    expect(sim.suspicion).toBe(0);
    expect(sim.focusCount).toBe(0);
    expect(sim.heat).toEqual({ L: 0, R: 0 });
    expect(sim.mom.mode).toBe('cook');
    expect(sim.mom.route).toBe(null);
    expect(sim.mom.pendingRefills).toBe(0);
    expect(sim.plates[plateIndex('yakgwa')].count).toBe(STOCK.hangwa);
    expect(sim.scoreHidden).toBe(false);
    expect(sim.dad.present).toBe(false);
    expect(sim.ending).toBe(null);
    expect(sim.endReason).toBe(null);
  });
});

// ───────────────────────── 난이도 개선 · 아빠 · 히든 엔딩 ─────────────────────────

/** 아빠를 방 안 한 자리에 세워 두고 상 아래쪽을 바라보게 고정 */
function holdDad(sim: Sim, at: { x: number; y: number }, look: { x: number; y: number }) {
  const d = sim.dad;
  d.present = true;
  d.mode = 'deliver';
  d.x = at.x;
  d.y = at.y;
  d.posture = 'stand';
  d.t = 0;
  const angle = Math.atan2(look.y - at.y, look.x - at.x);
  d.route = { i: 0, steps: [{ k: 'look', plan: { kind: 'dadTable' }, segs: [{ from: angle, to: angle, dur: 999 }] }] };
  const deg = DAD.VISION.LOOK;
  d.cone = { x: at.x, y: at.y, angle, half: halfRad(deg.DEG), range: deg.RANGE };
}

/** 플레이어가 서서 먹을 수 있는 모든 자리 (상 바깥, 접시 REACH 안) */
function eatSpots(plateId: string) {
  const p = PLATES[plateIndex(plateId)];
  const out: { x: number; y: number }[] = [];
  for (let x = p.x - 24; x <= p.x + 24; x += 2)
    for (let y = p.y - 24; y <= p.y + 24; y += 2) {
      if (Math.hypot(x - p.x, y - p.y) > 24) continue;
      if (!standable(x, y, SOLIDS)) continue;
      out.push({ x, y });
    }
  return out;
}

describe('엄마 시야 (상태별 설정값)', () => {
  it('이전 버전 시야각: 부치기 34° · 감시 44°→57°(30초마다) · 걷기 63° — 판정에 쓰는 부채꼴이 그대로 그려진다', () => {
    let x = 77;
    const rng = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const sim = playing(rng);
    sim.player.x = 20;
    sim.player.y = 300;
    expect(sim.mom.cone.half).toBeCloseTo(halfRad(VISION.COOK.DEG), 5);
    const seen = { watchE: 0, watchL: 0, patrol: 0, refill: 0 };
    for (let i = 0; i < 60 * GAME.DURATION && sim.phase === 'play'; i++) {
      stepSim(sim, DT, IDLE);
      sim.suspicion = 0; // 집중 감시로 빠지지 않게
      const m = sim.mom;
      if (VISION.WATCH.DEG_STEPS.some((st) => st.from > 0 && Math.abs(sim.elapsed - st.from) < 1.2)) continue;
      if (m.mode === 'watch' && m.t > 0.6) {
        expect(m.cone.half).toBeCloseTo(halfRad(watchDegAt(sim.elapsed)), 2);
        if (sim.elapsed < 60) seen.watchE++;
        else seen.watchL++;
      }
      const step = m.route?.steps[m.route.i];
      if (step?.k === 'walk' && m.t > 0.6 && m.posture === 'walk') {
        if (m.mode === 'refill') {
          expect(m.cone.half).toBeCloseTo(halfRad(VISION.ROAM.WALK_DEG), 2);
          seen.refill++;
        } else if (m.mode === 'patrol') {
          expect(m.cone.half).toBeCloseTo(halfRad(VISION.ROAM.WALK_DEG), 2);
          seen.patrol++;
        }
      }
    }
    expect(seen.watchE).toBeGreaterThan(0);
    expect(seen.watchL).toBeGreaterThan(0);
    expect(seen.patrol).toBeGreaterThan(0);
    expect(seen.refill).toBeGreaterThan(0);
    expect(watchDegAt(0)).toBeCloseTo(43.5, 1);
    expect(watchDegAt(31)).toBeCloseTo(48.1, 1);
    expect(watchDegAt(61)).toBeCloseTo(52.7, 1);
    expect(watchDegAt(91)).toBeCloseTo(57.3, 1);
  });

  it('앉은 엄마에게는 반닫이 뒤(상 오른쪽=서쪽 옆)만 가려지고, 나머지 먹는 자리는 모두 보인다 — 가려진 곳도 순찰하면 보인다', () => {
    for (const plate of PLATES) {
      const spots = eatSpots(plate.id);
      expect(spots.length).toBeGreaterThan(0);
      for (const p of spots) {
        if (!lineOfSight(MOM_SEAT, p, SIGHT_BLOCKERS)) {
          // 반닫이 그늘: 상 오른쪽(서쪽) 옆뿐, 오른쪽 위 순찰 지점에서는 보인다
          expect(p.x).toBeGreaterThan(TABLE.x + TABLE.w);
          expect(lineOfSight(lookoutPoint('RT'), p, SIGHT_BLOCKERS)).toBe(true);
          continue;
        }
        expect(Math.hypot(p.x - MOM_SEAT.x, p.y - MOM_SEAT.y)).toBeLessThanOrEqual(VISION.WATCH.RANGE);
        const a = Math.atan2(p.y - MOM_SEAT.y, p.x - MOM_SEAT.x);
        // 앉은 감시의 좌우 끝 + 시야 반각 안
        expect(a).toBeGreaterThan(VISION.RIGHT_ANGLE - halfRad(watchDegAt(0)));
        expect(a).toBeLessThan(VISION.LEFT_ANGLE + halfRad(watchDegAt(0)));
      }
    }
  });

  it('제사상·소반 너머는 보이고, 엄마 옆 수납장(반닫이) 뒤는 가려진다', () => {
    const soban = PROPS.find((p) => p.id === 'prepSoban')!.box;
    const pastSoban = { x: soban.x + soban.w / 2, y: soban.y + soban.h + 20 };
    expect(lineOfSight(MOM_SEAT, pastSoban, SIGHT_BLOCKERS)).toBe(true);
    const bandaji = PROPS.find((p) => p.id === 'bandaji')!.box;
    const behind = { x: bandaji.x + bandaji.w / 2, y: bandaji.y + bandaji.h + 6 };
    expect(lineOfSight(MOM_SEAT, behind, SIGHT_BLOCKERS)).toBe(false);
    const under = { x: 128, y: TABLE.y + TABLE.h + 6 };
    expect(lineOfSight(MOM_SEAT, under, SIGHT_BLOCKERS)).toBe(true);
  });
});

describe('인기척 감지 (360°)', () => {
  it('서 있는 감시자 바로 뒤도 반경 안이면 감지, 반경 밖·키 큰 가구 너머·앉아 부칠 때는 아님', () => {
    const sim = playing();
    calmMom(sim);
    const m = sim.mom;
    holdRoaming(sim, { x: 60, y: 286 }, Math.PI / 2); // 아래(벽)를 본다
    m.cone.x = 60;
    m.cone.y = 286;
    const behind = { x: 60, y: 286 - (PROXIMITY.RADIUS - 6) };
    expect(inCone(m.cone, behind, SIGHT_BLOCKERS)).toBe(false);
    expect(watcherSees(m, behind)).toBe(true);
    expect(watcherSees(m, { x: 60, y: 286 - PROXIMITY.RADIUS - 6 })).toBe(false);
    // 반경이 캐릭터 크기의 1.5~2배 정도로 시야보다 훨씬 작다
    expect(PROXIMITY.RADIUS).toBeGreaterThanOrEqual(12 * 1.5);
    expect(PROXIMITY.RADIUS).toBeLessThanOrEqual(12 * 2.2);
    // 찬장 너머
    const tall = PROPS.find((p) => p.id === 'chanjang')!.box;
    holdRoaming(sim, { x: tall.x + tall.w / 2, y: tall.y + tall.h + 4 }, Math.PI / 2);
    const over = { x: tall.x + tall.w / 2, y: tall.y - 4 };
    expect(Math.hypot(over.x - m.x, over.y - m.y)).toBeLessThanOrEqual(PROXIMITY.RADIUS);
    expect(watcherSees(m, over)).toBe(false);
    // 앉아서 전 부칠 때는 인기척 감지 없음
    const fresh = playing();
    const near = { x: MOM_SEAT.x - 14, y: MOM_SEAT.y - 8 };
    expect(watcherSees(fresh.mom, near)).toBe(false);
  });
});

describe('엄마 비정기 순찰', () => {
  it('리필과 별개로 여러 번, 서로 다른 경로로 순찰하고 리필과 겹치지 않는다', () => {
    let stops = 0;
    let patrols = 0;
    for (let seed = 1; seed <= 4; seed++) {
      let x = seed * 4421;
      const rng = () => ((x = (x * 16807) % 2147483647) / 2147483647);
      const sim = playing(rng);
      sim.player.x = 20;
      sim.player.y = 300;
      const routes: string[] = [];
      let lateBottom = 0;
      for (let i = 0; i < 60 * GAME.DURATION && sim.phase === 'play'; i++) {
        const ev = stepSim(sim, DT, IDLE);
        sim.suspicion = 0;
        for (const e of ev) {
          if (e.type === 'patrolStart') {
            routes.push(e.route.join('-'));
            expect(sim.mom.pendingRefills).toBe(0);
            if (sim.dad.present && sim.dad.mode !== 'away' && !PATROL_ROUTES.find((r) => r.pts.join('-') === e.route.join('-'))!.late) lateBottom++;
          }
          if (e.type === 'returnStop') stops++;
        }
      }
      patrols += routes.length;
      expect(routes.length).toBeGreaterThanOrEqual(2);
      expect(new Set(routes).size).toBeGreaterThanOrEqual(Math.min(3, routes.length));
      for (let i = 1; i < routes.length; i++) expect(routes[i]).not.toBe(routes[i - 1]);
      // 후반에는 아래쪽(아빠 담당) 순찰 경로를 쓰지 않는다
      expect(lateBottom).toBe(0);
    }
    // 평균 한 판에 2.5번 이상 (리필 20초 주기와 겹치지 않는 틈마다)
    expect(patrols / 4).toBeGreaterThanOrEqual(2.5);
    // 복귀하다 갑자기 멈춰 뒤돌아보기도 나온다
    expect(stops).toBeGreaterThan(0);
  });
});

describe('아빠 돼지 (후반 60초)', () => {
  it('60초에 들어와 과일을 깎는 동안은 소반만 보고, 다 깎으면 딱 한 번 과일 접시를 처음 수량까지 채운 뒤 나간다', () => {
    const sim = playing(() => 0.5);
    calmMom(sim);
    sim.player.x = 20;
    sim.player.y = 300;
    const pear = plateIndex('pear');
    const apple = plateIndex('apple');
    sim.plates[pear].count = 0;
    sim.plates[apple].count = 1;
    const before = run(sim, DAD.ENTER_AT - sim.elapsed - 0.1);
    expect(before.some((e) => e.type === 'dadEnter')).toBe(false);
    expect(sim.dad.present).toBe(false);
    // 60초 전에는 과일이 채워지지 않는다
    expect(sim.plates[pear].count).toBe(0);
    const ev: SimEvent[] = [];
    let maxFruit = 0;
    let workLooks = 0;
    for (let i = 0; i < 60 * (GAME.DURATION - DAD.ENTER_AT - 1); i++) {
      ev.push(...stepSim(sim, DT, IDLE));
      sim.suspicion = 0;
      maxFruit = Math.max(maxFruit, sim.plates[pear].count, sim.plates[apple].count);
      if (sim.dad.present && sim.dad.x < WORLD.W - 8) expect(standable(sim.dad.x, sim.dad.y)).toBe(true);
      // 깎는 동안 고개를 들어 둘러보지 않는다 (소반 쪽 좁은 시야만)
      if (sim.dad.mode === 'work' && sim.dad.t > 0.5 && Math.abs(sim.dad.cone.angle) > 0.05) workLooks++;
    }
    expect(workLooks).toBe(0);
    expect(ev.some((e) => e.type === 'dadEnter')).toBe(true);
    const places = ev.filter((e): e is Extract<SimEvent, { type: 'fruitPlace' }> => e.type === 'fruitPlace');
    expect(places).toHaveLength(2);
    for (const e of places) expect(sim.plates[e.plate].def.food).toBe('fruit');
    expect(sim.plates[pear].count).toBe(STOCK.fruit);
    expect(sim.plates[apple].count).toBe(STOCK.fruit);
    expect(maxFruit).toBeLessThanOrEqual(STOCK.fruit);
    // 딱 한 번만 오고, 다 채운 뒤에는 방을 나간다
    expect(ev.filter((e) => e.type === 'dadDeliver')).toHaveLength(1);
    expect(sim.dad.mode).toBe('away');
    expect(sim.dad.x).toBeGreaterThan(WORLD.W);
  });

  it('아빠는 걷는 방향으로 시야가 향하고, 운반 63° · 내려놓기 69° · 둘러보기 57°', () => {
    const sim = playing(() => 0.3);
    calmMom(sim);
    sim.player.x = 20;
    sim.player.y = 300;
    forceDad(sim);
    const seen = new Set<string>();
    for (let i = 0; i < 60 * 30; i++) {
      stepSim(sim, DT, IDLE);
      sim.suspicion = 0;
      const d = sim.dad;
      const step = d.route?.steps[d.route.i];
      if (d.mode !== 'deliver' || !step || d.t < 0.3) continue;
      if (step.k === 'walk' && d.posture === 'walk') {
        expect(d.cone.half).toBeCloseTo(halfRad(DAD.VISION.CARRY.DEG), 2);
        seen.add('carry');
      }
      if (step.k === 'place') {
        expect(d.cone.half).toBeCloseTo(halfRad(DAD.VISION.PLACE.DEG), 2);
        seen.add('place');
      }
      if (step.k === 'look') {
        expect(d.cone.half).toBeCloseTo(halfRad(DAD.VISION.LOOK.DEG), 2);
        seen.add('look');
      }
    }
    expect([...seen].sort()).toEqual(['carry', 'look', 'place']);
  });

  it('아빠가 상 근처의 플레이어를 보면 빠르게 오르고, 100이 되면 엄마의 집중 감시가 시작된다', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'apple');
    holdDad(sim, DAD_WORK, { x: 128, y: TABLE.y + TABLE.h });
    const ev = run(sim, DT);
    expect(sim.seenBy.dad).toBe(true);
    expect(sim.seenBy.mom).toBe(false);
    expect(ev.some((e) => e.type === 'spotted' && e.by === 'dad')).toBe(true);
    let t = 0;
    while (sim.mom.mode !== 'focus' && t < 5) {
      run(sim, DT);
      t += DT;
    }
    expect(sim.mom.mode).toBe('focus');
    expect(t).toBeLessThan(2.5);
  });

  it('둘에게 동시에 보이면 더 빨리 오르지만, 큰 쪽의 1.5배를 넘지 않는다', () => {
    const one = playing();
    calmMom(one);
    standAt(one, 'apple');
    holdDad(one, DAD_WORK, { x: 128, y: TABLE.y + TABLE.h });
    run(one, DT);
    const a0 = one.suspicion;
    run(one, 0.5);
    const single = (one.suspicion - a0) / 0.5;

    const both = playing();
    calmMom(both);
    standAt(both, 'apple');
    holdDad(both, DAD_WORK, { x: 128, y: TABLE.y + TABLE.h });
    holdRoaming(both, { x: 60, y: 250 }, Math.atan2(both.player.y - 250, both.player.x - 60));
    run(both, DT);
    expect(both.seenBy.mom && both.seenBy.dad).toBe(true);
    const b0 = both.suspicion;
    run(both, 0.5);
    const rate = (both.suspicion - b0) / 0.5;
    expect(rate).toBeGreaterThan(single * 1.2);
    expect(rate).toBeLessThanOrEqual(SUSPICION.RATE.roam.near * SUSPICION.BOTH_MAX + 0.5);
  });

  it('집중 감시 중에도 아빠는 하던 일을 계속하고, 그동안 들켜도 집중 감시 시간이 늘지 않는다', () => {
    const sim = playing(() => 0.4);
    calmMom(sim);
    sim.player.x = 20;
    sim.player.y = 300;
    forceDad(sim);
    run(sim, 6);
    forceFocus(sim);
    const x0 = sim.dad.x;
    const y0 = sim.dad.y;
    const t0 = sim.dad.t;
    // 상 근처로 가서 아빠에게 보여도
    standAt(sim, 'apple');
    const ev = run(sim, FOCUS.DURATION + 0.2);
    expect(Math.hypot(sim.dad.x - x0, sim.dad.y - y0) > 1 || sim.dad.t !== t0).toBe(true);
    expect(ev.some((e) => e.type === 'focusEnd')).toBe(true);
    expect(sim.focusCount).toBe(1);
  });
});

describe('집중 감시 입력 유예', () => {
  it('시작할 때 누르고 있던 먹기는 바로 취소되고, 유예 시간이 지나도록 계속 누르면 발각', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'apple');
    run(sim, 0.4, EAT);
    expect(sim.player.progress).toBeGreaterThan(0);
    const ev = forceFocus(sim);
    expect(ev.some((e) => e.type === 'eatCancel')).toBe(true);
    expect(sim.player.progress).toBe(0);
    run(sim, FOCUS.INPUT_GRACE - 0.1, EAT);
    expect(sim.phase).toBe('play');
    const after = run(sim, 0.3, EAT);
    expect(after.some((e) => e.type === 'busted')).toBe(true);
  });

  it('유예 시간 안이라도 손을 뗐다가 다시 누르면 발각', () => {
    const sim = playing();
    calmMom(sim);
    standAt(sim, 'apple');
    run(sim, 0.2, EAT);
    forceFocus(sim);
    run(sim, 0.1, IDLE);
    const ev = run(sim, 0.05, EAT);
    expect(ev.some((e) => e.type === 'busted')).toBe(true);
  });
});

describe('히든 해피엔딩', () => {
  function happyAt(sim: Sim, id = 'soupL') {
    calmMom(sim);
    standAt(sim, id);
    sim.score = HAPPY_ENDING_SCORE - 1;
  }

  it('목표 점수에 닿는 순간 시간이 남아도 바로 시작: 타이머·입력·감시·의심도 정지, 엄마·아빠가 양옆으로 와서 대사 후 결과', () => {
    const sim = playing(() => 0.5);
    happyAt(sim);
    sim.suspicion = 40;
    let ev: SimEvent[] = [];
    while (sim.phase === 'play' && sim.elapsed < 10) ev = stepSim(sim, DT, EAT);
    expect(sim.phase).toBe('ending');
    expect(ev.some((e) => e.type === 'happyStart')).toBe(true);
    expect(sim.endReason).toBe('happy');
    const score = sim.score;
    const susp = sim.suspicion;
    expect(score).toBeGreaterThanOrEqual(HAPPY_ENDING_SCORE);
    const elapsed = sim.elapsed;
    const px0 = sim.player.x;
    const py0 = sim.player.y;
    const all: SimEvent[] = [];
    const lines: string[] = [];
    let t = 0;
    let minGap = Infinity;
    while (sim.phase === 'ending' && t < 20) {
      const e = stepSim(sim, DT, { mx: 1, my: 0, eat: true });
      all.push(...e);
      t += DT;
      if (sim.line && lines[lines.length - 1] !== `${sim.line.who}:${sim.line.text}`) lines.push(`${sim.line.who}:${sim.line.text}`);
      expect(sim.seen).toBe(false);
      expect(standable(sim.mom.x, sim.mom.y)).toBe(true);
      if (sim.dad.x < WORLD.W - 8) expect(standable(sim.dad.x, sim.dad.y)).toBe(true);
      minGap = Math.min(minGap, Math.hypot(sim.mom.x - sim.dad.x, sim.mom.y - sim.dad.y));
    }
    expect(sim.phase).toBe('result');
    // 8~12초 안팎
    expect(t).toBeGreaterThan(8);
    expect(t).toBeLessThan(13);
    expect(sim.elapsed).toBe(elapsed);
    expect(sim.player.x).toBe(px0);
    expect(sim.player.y).toBe(py0);
    expect(sim.suspicion).toBe(susp);
    expect(sim.score).toBe(score);
    expect(sim.mom.mode).toBe('ending');
    // 60초 전이었으므로 아빠가 출입구로 들어와 합류
    expect(sim.dad.present).toBe(true);
    expect(all.filter((e) => e.type === 'end')).toHaveLength(1);
    expect(all.filter((e) => e.type === 'result')).toHaveLength(1);
    expect(all.some((e) => e.type === 'busted' || e.type === 'timeUp' || e.type === 'focusStart' || e.type === 'watch' || e.type === 'refillStart' || e.type === 'patrolStart')).toBe(false);
    expect(all.findIndex((e) => e.type === 'happyTurn')).toBeLessThan(all.findIndex((e) => e.type === 'happyFade'));
    expect(lines).toEqual([...ENDING.TENSE, ...ENDING.HAPPY].map((l) => `${l.who}:${l.text}`));
    // 엄마·아빠가 플레이어 양옆에 서고 서로 겹치지 않는다
    const p = sim.player;
    expect(Math.hypot(sim.mom.x - p.x, sim.mom.y - p.y)).toBeLessThan(ENDING.SIDE_DIST + 10);
    expect(Math.hypot(sim.dad.x - p.x, sim.dad.y - p.y)).toBeLessThan(ENDING.SIDE_DIST + 10);
    expect(Math.sign(sim.mom.x - p.x)).not.toBe(Math.sign(sim.dad.x - p.x));
    expect(minGap).toBeGreaterThan(8);
  });

  it('시간 종료와 같은 프레임이면 엔딩이 우선한다', () => {
    const sim = playing(() => 0.5);
    happyAt(sim);
    sim.elapsed = GAME.DURATION - 0.005;
    sim.refillIdx = REFILL.TIMES.length;
    sim.dad.present = true;
    sim.dad.mode = 'work';
    sim.dad.x = DAD_WORK.x;
    sim.dad.y = DAD_WORK.y;
    sim.dad.nextDelivery = 999;
    sim.player.eatPlate = sim.target = plateIndex('soupL');
    sim.player.progress = 0.999;
    const ev = stepSim(sim, DT, EAT);
    expect(ev.some((e) => e.type === 'happyStart')).toBe(true);
    expect(ev.some((e) => e.type === 'timeUp')).toBe(false);
    expect(sim.phase).toBe('ending');
  });

  it('집중 감시 중에 먹으려 하면 점수도 엔딩도 없이 발각', () => {
    const sim = playing();
    happyAt(sim);
    forceFocus(sim);
    run(sim, 0.1, IDLE);
    run(sim, 0.1, EAT);
    expect(sim.endReason).toBe('busted');
    expect(sim.ending).toBe(null);
    expect(sim.score).toBe(HAPPY_ENDING_SCORE - 1);
  });

  it('리필·순찰·아빠 운반 중이든, 벽·가구 옆이든 엔딩은 시작되고 둘 다 갈 수 있는 곳에 선다', () => {
    const cases: ((s: Sim) => void)[] = [
      (s) => run(s, REFILL.TIMES[0] - s.elapsed + 2.5), // 리필하러 걷는 중
      (s) => {
        forcePatrol(s);
        run(s, 2);
      },
      (s) => {
        forceDad(s);
        run(s, 7);
      },
    ];
    const spots = [
      { x: 10, y: 300 },
      { x: 128, y: TABLE.y - 4 },
      { x: TABLE.x - 7, y: 178 },
      { x: 246, y: 312 },
    ];
    for (const prep of cases)
      for (const at of spots) {
        const sim = playing(() => 0.5);
        calmMom(sim);
        sim.player.x = 128;
        sim.player.y = 300;
        prep(sim);
        sim.suspicion = 0;
        sim.player.x = at.x;
        sim.player.y = at.y;
        forceEnding(sim);
        let t = 0;
        let minGap = Infinity;
        while (sim.phase === 'ending' && t < 20) {
          stepSim(sim, DT, IDLE);
          t += DT;
          expect(standable(sim.mom.x, sim.mom.y)).toBe(true);
          if (sim.dad.x < WORLD.W - 8) expect(standable(sim.dad.x, sim.dad.y)).toBe(true);
          if (sim.dad.x < WORLD.W - 8) minGap = Math.min(minGap, Math.hypot(sim.mom.x - sim.dad.x, sim.mom.y - sim.dad.y));
        }
        expect(sim.phase).toBe('result');
        expect(t).toBeLessThan(14);
        expect(minGap).toBeGreaterThan(6);
        expect(Math.hypot(sim.mom.x - at.x, sim.mom.y - at.y)).toBeLessThan(50);
        expect(Math.hypot(sim.dad.x - at.x, sim.dad.y - at.y)).toBeLessThan(50);
      }
  });

  it('한 판에 한 번만, 다시 시작하면 엔딩 상태가 모두 초기화된다', () => {
    const sim = playing(() => 0.5);
    happyAt(sim);
    run(sim, 5, EAT);
    run(sim, 15);
    expect(sim.phase).toBe('result');
    expect(stepSim(sim, DT, EAT)).toEqual([]);
    startGame(sim);
    expect(sim.ending).toBe(null);
    expect(sim.endReason).toBe(null);
    expect(sim.mom.mode).toBe('cook');
    expect(sim.dad.present).toBe(false);
    expect(sim.dad.mode).toBe('away');
    expect(sim.line).toBe(null);
  });

  it('목표 점수는 위험한 음식(국·전)을 먹어야 닿고, 안전한 음식만으로는 닿지 않는다', () => {
    const safe = PLATES.filter((p) => p.zone === 'S').reduce((s, p) => s + STOCK[p.food] * p.score, 0);
    // 아빠가 과일 접시를 처음 수량까지 한 번 다시 채워 줘도
    const dadMax = PLATES.filter((p) => p.food === 'fruit').reduce((s, p) => s + STOCK.fruit * p.score, 0);
    // 위험한 북·동쪽 없이 (서쪽 전 리필까지 다 먹어도)
    const westJeonRefills = REFILL.TIMES.length * REFILL.AMOUNT * PLATES[plateIndex('jeonR')].score;
    const noRisky = PLATES.filter((p) => p.zone === 'S' || p.zone === 'W').reduce((s, p) => s + STOCK[p.food] * p.score, 0) + dadMax + westJeonRefills;
    expect(safe + dadMax).toBeLessThan(HAPPY_ENDING_SCORE / 2);
    expect(noRisky).toBeLessThan(HAPPY_ENDING_SCORE);
    // 들키지 않는다고 가정한 '완벽한' 플레이로는 시간 안에 닿는다 (먹는 시간·리필 규칙상 가능)
    const sim = playing(() => 0.5);
    let triggeredAt = -1;
    for (let i = 0; i < 60 * GAME.DURATION && sim.phase === 'play'; i++) {
      sim.suspicion = 0;
      const order = sim.plates
        .map((p, idx) => ({ p, idx }))
        .filter(({ p }) => p.count > 0)
        .sort((a, b) => b.p.def.score / FOODS[b.p.def.food].eatTime - a.p.def.score / FOODS[a.p.def.food].eatTime);
      const want = order[0];
      if (want && sim.player.eatPlate !== want.idx && sim.player.progress === 0) standAt(sim, want.p.def.id);
      stepSim(sim, DT, sim.mom.mode === 'focus' ? IDLE : EAT);
      if ((sim.phase as string) === 'ending') triggeredAt = sim.elapsed;
    }
    expect(triggeredAt).toBeGreaterThan(30);
    expect(triggeredAt).toBeLessThan(GAME.DURATION);
  });
});
