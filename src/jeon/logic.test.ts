import { describe, expect, it } from 'vitest';
import {
  APPROACH,
  BASKET,
  COUNTDOWN_DURATION,
  FEVER,
  FOCUS,
  FRESH,
  GAME,
  GOAL,
  JEON_TYPES,
  KID,
  MISSION,
  missionBonus,
  MOM,
  MOM_LINES,
  OPPA,
  QUICK,
  REFILL_TIME,
  SUSPECT,
  SUSPICION,
  SCORE,
  SIGHT,
  suspicionOf,
  tickInterval,
} from './constants';
import {
  createSim,
  formatClock,
  inSight,
  isLooking,
  refillOne,
  sightCenterX,
  sightView,
  isEating,
  missionProgress,
  remainingOf,
  startGame,
  stepSim,
  type FrameInput,
  type MomState,
  type Sim,
  type SimEvent,
} from './logic';
import { applyGame, createStats, titleFor } from './stats';

const DT = 1 / 60;
const idle: FrameInput = { eat: false, dir: 0 };
const hold: FrameInput = { eat: true, dir: 0 };

function seededRng(seed: number) {
  let s = seed;
  const next = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 5; i++) next();
  return next;
}

function run(sim: Sim, seconds: number, input: (s: Sim) => FrameInput = () => idle, rng: () => number = () => 0.5) {
  const events: SimEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += DT) events.push(...stepSim(sim, DT, input(sim), rng));
  return events;
}

/** 놀이 시작 (엄마 행동·오빠는 각 테스트에서 따로) */
function toPlay(): Sim {
  const sim = createSim();
  startGame(sim, () => 0);
  run(sim, COUNTDOWN_DURATION + DT);
  expect(sim.phase).toBe('play');
  sim.oppa.phase = 'none';
  sim.mom.nextActIn = 999;
  return sim;
}
function standAt(sim: Sim, type: number) {
  const s = sim.slots.find((q) => q.type === type && q.has)!;
  sim.kid.x = s.x;
}
function grabOne(sim: Sim) {
  return run(sim, KID.REACH_TIME + 2 * DT, () => hold);
}
/** 하나를 먹고 다 삼키자마자 멈춤 (콤보 이어 먹기용) */
function eatQuick(sim: Sim, type: number) {
  standAt(sim, type);
  const ev = grabOne(sim);
  for (let i = 0; i < 400 && sim.kid.eat !== 'idle'; i++) ev.push(...stepSim(sim, DT, idle, () => 0.5));
  return ev;
}
/** 하나를 끝까지 먹기 */
function eatOne(sim: Sim, type: number) {
  standAt(sim, type);
  const ev = grabOne(sim);
  ev.push(...run(sim, 3));
  return ev;
}

describe('성공 조건', () => {
  it('하나도 안 먹으면 성공이 아니다 (0점 성공 없음)', () => {
    const sim = toPlay();
    const ev = run(sim, GAME.DURATION + 1);
    expect(ev).toContain('tooFew');
    expect(sim.cleared).toBe(false);
    expect(sim.lastCause).toEqual({ kind: 'tooFew' });
  });

  it(`${GOAL.MIN_EAT}개를 먹고 살아남으면 성공, 목표를 채워도 끝까지 진행`, () => {
    const sim = toPlay();
    for (let i = 0; i < GOAL.MIN_EAT; i++) eatOne(sim, i % 2);
    expect(sim.eaten).toBe(GOAL.MIN_EAT);
    expect(sim.phase).toBe('play');
    run(sim, GAME.DURATION);
    expect(sim.cleared).toBe(true);
    expect(sim.lastCause).toBeNull();
  });

  it('끝나는 순간 입에 있던 전도 먹은 걸로 친다', () => {
    const sim = toPlay();
    for (let i = 0; i < GOAL.MIN_EAT - 1; i++) eatOne(sim, 1);
    sim.elapsed = GAME.DURATION - 0.4;
    sim.fever.phase = 'on';
    standAt(sim, 3);
    grabOne(sim);
    run(sim, 0.3);
    expect(sim.cleared).toBe(true);
    expect(sim.eaten).toBe(GOAL.MIN_EAT);
  });
});

describe('의심도', () => {
  it('전 하나의 의심도는 종류와 관계없이 같고, 쉬면 초당 7씩 내려간다', () => {
    expect(suspicionOf()).toBe(SUSPICION.PER_JEON);
    expect(new Set(JEON_TYPES.map((t) => t.eat)).size).toBe(1);
    const a = toPlay();
    eatOne(a, 0);
    const b = toPlay();
    b.slots.filter((x) => x.type === 5).forEach((x) => (x.fresh = true));
    eatOne(b, 5);
    expect(a.suspicion).toBe(b.suspicion);
    const sim = toPlay();
    sim.suspicion = 50;
    run(sim, SUSPICION.DECAY_DELAY + 1 + DT);
    expect(sim.suspicion).toBeCloseTo(50 - SUSPICION.DECAY_PER_SEC * 1, 0);
  });

  it('먹는 동안에는 내려가지 않는다', () => {
    const sim = toPlay();
    sim.suspicion = 50;
    standAt(sim, 3);
    grabOne(sim);
    const after = sim.suspicion;
    run(sim, 0.5);
    expect(sim.suspicion).toBe(after);
  });

  it('100이 되면 바로 탈락하지 않고 엄마가 의심해 → 5초 감시 → 넘기면 50', () => {
    const sim = toPlay();
    sim.suspicion = 100;
    const ev = run(sim, 0.1);
    expect(ev).toContain('suspect');
    expect(sim.gameOver).toBe(false);
    expect(sim.mom.state).toBe('suspectTurn');
    const ev2 = run(sim, SUSPECT.TURN + SUSPECT.WATCH + 0.1);
    expect(ev2).toContain('suspectClear');
    expect(sim.gameOver).toBe(false);
    expect(sim.suspicion).toBeLessThanOrEqual(SUSPICION.AFTER_SUSPECT);
    expect(sim.suspicion).toBeGreaterThan(SUSPICION.AFTER_SUSPECT - 2);
  });

  it('의심 감시 중 새로 먹으면 탈락 (원인: 딱 걸림)', () => {
    const sim = toPlay();
    sim.suspicion = 100;
    run(sim, SUSPECT.TURN + 0.2);
    expect(sim.mom.state).toBe('suspectWatch');
    standAt(sim, 1);
    run(sim, 0.1, () => hold);
    expect(sim.gameOver).toBe(true);
    expect(sim.lastCause).toEqual({ kind: 'caught' });
  });

  it('빨간 시야 동안 옆으로 돌아 씹고 있어도 들킨다', () => {
    const sim = toPlay();
    sim.mom.state = 'suspectWatch';
    sim.mom.t = 0;
    sim.mom.duration = SUSPECT.WATCH;
    sim.mom.watchFrom = sim.elapsed;
    standAt(sim, 3);
    sim.kid.eat = 'chew';
    sim.kid.mouthType = 3;
    sim.kid.chew = 0;
    sim.kid.grabAt = sim.elapsed - 2;
    run(sim, SIGHT.GRACE + 0.15, (x) => {
      x.mom.gaze = (x.kid.x - MOM.BASE_X) / SIGHT.GAZE_PX;
      return idle;
    });
    expect(sim.gameOver).toBe(true);
  });

  it('의심 감시가 시작되기 전(돌아보는 1초)에 다 삼키면 괜찮다', () => {
    const sim = toPlay();
    sim.suspicion = 95;
    standAt(sim, 3);
    grabOne(sim); // 이 한 입으로 100
    expect(sim.suspicion).toBe(100);
    run(sim, SUSPECT.TURN + 0.3);
    expect(sim.mom.state).toBe('suspectWatch');
    run(sim, 2);
    expect(sim.gameOver).toBe(false);
  });
});

describe('엄마의 행동', () => {
  /** 한 판 동안 엄마 상태 전환을 기록 */
  function momTrace(seed: number) {
    const sim = createSim();
    const rng = seededRng(seed);
    startGame(sim, rng);
    const trace: { s: MomState; t: number }[] = [];
    let prev: MomState = 'cook';
    let since = 0;
    for (let i = 0; i < 70 * 60 && sim.phase !== 'end'; i++) {
      stepSim(sim, DT, idle, rng);
      since += DT;
      if (sim.mom.state !== prev) {
        trace.push({ s: prev, t: since });
        prev = sim.mom.state;
        since = 0;
      }
    }
    return trace;
  }

  it('보는 상태(판정) 바로 앞에는 언제나 0.4초 이상 전조가 있다', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const tr = momTrace(seed);
      for (let i = 1; i < tr.length; i++) {
        if (!isLooking(tr[i].s) || isLooking(tr[i - 1].s)) continue;
        const before = tr[i - 1];
        expect(before.s === 'cook' || before.s === 'glance').toBe(false);
        expect(before.t).toBeGreaterThanOrEqual(0.4 - 1e-6);
      }
    }
  });

  it('여러 행동(살피기·뒤돌아보기·집중 감시·리필)이 고루 나온다', () => {
    const seen = new Set<MomState>();
    for (let seed = 1; seed <= 20; seed++) momTrace(seed).forEach((x) => seen.add(x.s));
    for (const s of ['glance', 'quickStop', 'quickLook', 'focusStop', 'focusSweep', 'focusStare'] as MomState[]) expect(seen.has(s)).toBe(true);
  });

  it('뒤돌아볼 때 먹다 걸리면 의심도 +45, 콤보 초기화, 바로 탈락은 아님', () => {
    const sim = toPlay();
    sim.combo.n = 3;
    sim.mom.state = 'quickStop';
    sim.mom.t = 0;
    sim.mom.duration = QUICK.STOP;
    standAt(sim, 1);
    const ev = run(sim, QUICK.STOP + SIGHT.GRACE + 0.15, () => hold);
    expect(ev).toContain('caught');
    expect(sim.suspicion).toBeGreaterThanOrEqual(SUSPICION.FOCUS_CAUGHT);
    expect(sim.combo.n).toBe(0);
    expect(sim.gameOver).toBe(false);
    // '전 그만 먹으랬지!!' + 5초 동안 꼼짝 못 함
    expect(sim.mom.line).toBe(MOM_LINES.CAUGHT_LINE);
    expect(sim.kid.stun).toBeGreaterThan(KID.STUN - 0.5);
    const x = sim.kid.x;
    run(sim, KID.STUN - 0.6, () => ({ eat: true, dir: 1 }));
    expect(sim.kid.x).toBe(x);
    run(sim, 0.8, () => ({ eat: false, dir: 1 }));
    expect(sim.kid.x).toBeGreaterThan(x);
  });

  it('전조 때 손을 떼면 걸리지 않는다', () => {
    const sim = toPlay();
    sim.mom.state = 'focusStop';
    sim.mom.t = 0;
    sim.mom.duration = FOCUS.STOP;
    sim.mom.fake = false;
    const ev = run(sim, FOCUS.STOP + FOCUS.SUSPECT + FOCUS.RISE + FOCUS.SWEEP + FOCUS.STARE_MAX + 0.2);
    expect(ev).not.toContain('caught');
    expect(ev).toContain('focusClear');
  });

  it('페이크 감시는 수상한 표정 뒤 다시 전을 부치고, 판정하지 않는다', () => {
    const sim = toPlay();
    sim.mom.state = 'focusStop';
    sim.mom.t = 0;
    sim.mom.duration = FOCUS.STOP;
    sim.mom.fake = true;
    standAt(sim, 0);
    const ev = run(sim, FOCUS.STOP + FOCUS.SUSPECT + FOCUS.FAKE_BACK + 0.1, () => hold);
    expect(ev).toContain('fake');
    expect(ev).not.toContain('caught');
  });

  it('다가가기는 의심도가 높을 때만, 전조 1초 뒤 판정', () => {
    const sim = toPlay();
    sim.suspicion = 70;
    sim.mom.state = 'approachLean';
    sim.mom.t = 0;
    sim.mom.duration = APPROACH.LEAN;
    standAt(sim, 1);
    const ev = run(sim, APPROACH.LEAN - 0.1, () => hold);
    expect(ev).not.toContain('caught');
  });
});

describe('오빠', () => {
  function oppaSim() {
    const sim = toPlay();
    sim.oppa.phase = 'wait';
    sim.oppa.at = 0;
    return sim;
  }

  it('등장 2~3초 전에 예고가 있고, 그 뒤에 걸어 들어온다', () => {
    const sim = oppaSim();
    const ev = run(sim, 0.1);
    expect(ev).toContain('oppaWarn');
    const ev2 = run(sim, OPPA.WARN - 0.2);
    expect(ev2).not.toContain('oppaEnter');
    const ev3 = run(sim, 0.4);
    expect(ev3).toContain('oppaEnter');
  });

  it('먹는 걸 실제로 봐야 발견하고, 반응 시간 안에 멈추면 고자질하지 않는다', () => {
    const sim = oppaSim();
    run(sim, OPPA.WARN + 0.1);
    // 아이를 오빠 앞쪽에 둔다
    sim.oppa.x = sim.oppa.dir > 0 ? 30 : 82;
    sim.oppa.pauseX = NaN;
    sim.kid.x = sim.oppa.x + sim.oppa.dir * 14;
    // 먹지 않으면 발견하지 않는다
    expect(run(sim, 0.3)).not.toContain('oppaSpot');
    const ev = run(sim, 0.4, () => hold);
    expect(ev).toContain('oppaSpot');
    expect(sim.oppa.phase).toBe('spot');
    const ev2 = run(sim, OPPA.REACT + 1.5);
    expect(ev2).not.toContain('tattle');
    expect(ev2).toContain('oppaMiss');
  });

  it('계속 먹으면 반응 시간 뒤 고자질 (+25, 그것만으로 탈락하지는 않음)', () => {
    const sim = oppaSim();
    run(sim, OPPA.WARN + 0.1);
    sim.oppa.x = sim.oppa.dir > 0 ? 30 : 82;
    sim.oppa.pauseX = NaN;
    sim.kid.x = sim.oppa.x + sim.oppa.dir * 14;
    sim.suspicion = 40;
    const before = sim.eaten;
    const ev = run(sim, OPPA.REACT + 0.6, () => hold);
    expect(ev).toContain('oppaSpot');
    expect(ev).toContain('tattle');
    expect(sim.gameOver).toBe(false);
    expect(sim.eaten).toBeGreaterThanOrEqual(before);
  });

  it('오빠는 고자질만 한다 (전 나눠주기 없음)', () => {
    const sim = toPlay();
    expect('bribed' in sim.oppa).toBe(false);
  });
});

describe('음식 소진 · 리필', () => {
  it('한 종류를 마지막 하나까지 다 먹어도 탈락하지 않는다', () => {
    const sim = toPlay();
    const t = 1;
    sim.slots.filter((s) => s.type === t && s.has).slice(0, BASKET.START_PER_TYPE - 1).forEach((s) => (s.has = false));
    expect(remainingOf(sim, t)).toBe(1);
    const ev = eatOne(sim, t);
    expect(ev).toContain('swallow');
    expect(remainingOf(sim, t)).toBe(0);
    expect(sim.gameOver).toBe(false);
    expect(sim.lastCause).toBeNull();
  });

  it('리필하면 처음보다 더 많이 쌓인다', () => {
    const sim = toPlay();
    const before = sim.slots.filter((s) => s.has).length;
    expect(before).toBe(BASKET.START_PER_TYPE * JEON_TYPES.length);
    sim.elapsed = REFILL_TIME.AT - 0.1;
    run(sim, 0.2 + REFILL_TIME.DURATION);
    const after = sim.slots.filter((s) => s.has).length;
    expect(after).toBe(BASKET.MAX_PER_TYPE * JEON_TYPES.length);
    expect(after).toBeGreaterThan(before);
  });
});

describe('점수 · 콤보', () => {
  it('일반 전 10점, 갓 부친 전 20점 (전 종류 무관)', () => {
    for (let t = 0; t < JEON_TYPES.length; t++) {
      const sim = toPlay();
      eatOne(sim, t);
      expect(sim.score).toBe(SCORE.NORMAL);
    }
    const sim = toPlay();
    sim.slots.filter((x) => x.type === 3).forEach((x) => (x.fresh = true));
    eatOne(sim, 3);
    expect(sim.score).toBe(SCORE.HOT);
    expect(sim.hotEaten).toBe(1);
    expect(sim.lastGain).toEqual({ base: SCORE.HOT, bonus: 0, hot: true, combo: 1 });
  });

  it('이어 먹어도(연속) 점수는 그대로 — 추가 점수는 미션으로만', () => {
    const sim = toPlay();
    sim.missions.queue = [];
    const gains: number[] = [];
    for (let i = 0; i < 6; i++) {
      const before = sim.score;
      eatQuick(sim, i % 6);
      gains.push(sim.score - before);
    }
    expect(gains).toEqual([10, 10, 10, 10, 10, 10]);
    expect(sim.combo.best).toBe(6);
  });
});

describe('갓 부친 뜨거운 전', () => {
  it('30초 전 리필은 일반 전, 그 뒤 리필은 뜨거운 전', () => {
    const early = toPlay();
    early.elapsed = 10;
    refillOne(early, () => 0.5, [], 1);
    expect(early.slots.some((x) => x.fresh)).toBe(false);
    const late = toPlay();
    late.elapsed = FRESH.FROM + 1;
    refillOne(late, () => 0.5, [], 1);
    expect(late.slots.filter((x) => x.fresh).length).toBeGreaterThan(0);
  });

  it(`리필 뒤 ${FRESH.COOL_TIME}초 지나면 일반 전이 된다`, () => {
    const sim = toPlay();
    sim.slots.filter((x) => x.type === 2).slice(0, 3).forEach((x) => {
      x.fresh = true;
      x.heat = FRESH.COOL_TIME;
    });
    run(sim, FRESH.COOL_TIME - 0.5);
    expect(sim.slots.filter((x) => x.fresh)).toHaveLength(3);
    run(sim, 1);
    expect(sim.slots.filter((x) => x.fresh)).toHaveLength(0);
  });
});

describe('엄마 시야', () => {
  it("'?'가 뜬 쪽부터 훑고 그쪽을 지켜본다: 반대쪽 끝에서 먹으면 안 들킨다", () => {
    for (const side of [-1, 1]) {
      const sim = toPlay();
      sim.mom.side = side;
      sim.mom.state = 'focusSuspect';
      sim.mom.t = 0;
      sim.mom.duration = 0.65;
      sim.kid.x = side > 0 ? KID.MIN_X : KID.MAX_X;
      let minSide = 9;
      const ev = run(sim, 3, (x) => {
        if (x.mom.state === 'focusSweep' || x.mom.state === 'focusStare') minSide = Math.min(minSide, x.mom.gaze * side);
        return hold;
      });
      expect(ev).not.toContain('caught');
      expect(minSide).toBeGreaterThan(-0.25);
    }
  });

  it('보는 중이어도 시야(시선 중심 ± HALF_PX) 밖이면 먹어도 안 들킨다', () => {
    const sim = toPlay();
    sim.kid.x = KID.MAX_X;
    sim.mom.state = 'focusStare';
    sim.mom.t = 0;
    sim.mom.duration = 1;
    sim.mom.gaze = -1;
    expect(inSight(sim)).toBe(false);
    // 시선을 왼쪽 끝에 고정한 채 먹기
    const ev = run(sim, 0.4, (s) => {
      s.mom.gaze = -1;
      return hold;
    });
    expect(ev).not.toContain('caught');
  });

  it('시야 안이면 들킨다', () => {
    const sim = toPlay();
    sim.mom.state = 'focusStare';
    sim.mom.t = 0;
    sim.mom.duration = 1;
    sim.kid.x = MOM.BASE_X + 4;
    const ev = run(sim, 0.4, (s) => {
      s.mom.gaze = 0;
      return hold;
    });
    expect(Math.abs(sim.kid.x - sightCenterX(sim))).toBeLessThanOrEqual(SIGHT.HALF_PX);
    expect(ev).toContain('caught');
  });
});

describe('리필 타임', () => {
  it('30초에 대사와 함께 바로 빈 자리가 뜨거운 전으로 차고, 그동안 엄마는 감시하지 않는다', () => {
    const sim = toPlay();
    sim.slots.filter((s) => s.type === 1 && s.has).slice(0, 3).forEach((s) => (s.has = false));
    sim.elapsed = REFILL_TIME.AT - 0.1;
    const ev1 = run(sim, 0.2);
    expect(ev1).toContain('refillTime');
    expect(sim.mom.line).toBe(REFILL_TIME.LINE);
    expect(sim.slots.every((s) => s.has)).toBe(true);
    expect(sim.slots.filter((s) => s.fresh)).toHaveLength(3 + (BASKET.MAX_PER_TYPE - BASKET.START_PER_TYPE) * JEON_TYPES.length);
    const ev2 = run(sim, REFILL_TIME.DURATION);
    expect(ev2).not.toContain('look');
    expect(sim.refillTime.phase).toBe('done');
  });

  it('노란 시야가 눈에서 다 뻗어 나오기 전에는 걸리지 않고, 걸릴 땐 언제나 시야가 다 나와 있다', () => {
    let catches = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const sim = createSim();
      const rng = seededRng(seed);
      startGame(sim, rng);
      run(sim, COUNTDOWN_DURATION + DT, () => idle, rng);
      sim.oppa.phase = 'none';
      for (let i = 0; i < 50 * 60 && !sim.gameOver && sim.phase === 'play'; i++) {
        const before = sim.mom.sightT;
        const ev = stepSim(sim, DT, { eat: rng() < 0.7, dir: rng() < 0.1 ? (rng() < 0.5 ? -1 : 1) : 0 }, rng);
        if (ev.includes('caught')) {
          catches++;
          expect(before + DT).toBeGreaterThanOrEqual(SIGHT.GRACE);
          expect(sightView(sim)?.alpha).toBe(1);
        }
      }
    }
    expect(catches).toBeGreaterThan(0);
  });
});

describe('피버 타임', () => {
  it('남은 10초에 초인종 → 엄마가 나감 → 피버: 의심도 안 오르고 1.5배 빨리 먹는다', () => {
    const sim = toPlay();
    sim.elapsed = GAME.DURATION - FEVER.AT_LEFT - 0.05;
    const ev = run(sim, 0.1);
    expect(ev).toContain('doorbell');
    expect(sim.mom.state).toBe('leaveAlert');
    const ev2 = run(sim, FEVER.ALERT + FEVER.LEAVE + 0.1);
    expect(ev2).toContain('feverStart');
    expect(sim.fever.phase).toBe('on');
    const s0 = sim.suspicion;
    standAt(sim, 1);
    run(sim, (KID.REACH_TIME + JEON_TYPES[1].eat + KID.SWALLOW_TIME) / FEVER.EAT_SPEED + 0.1, () => hold);
    expect(sim.eaten).toBe(1);
    expect(sim.suspicion).toBe(s0);
  });

  it('대부분의 판은 피버 전에 끝나지 않는다 (아무것도 안 해도 피버까지 감)', () => {
    const sim = toPlay();
    const ev = run(sim, GAME.DURATION);
    expect(ev).toContain('feverStart');
  });
});

describe('미션 (차례대로 끝없이)', () => {
  it('시작하면 미션 3개가 줄지어 있고, 전 그림 × 2~3개, 보너스는 +30부터 10씩 최대 +80', () => {
    const sim = toPlay();
    const q = sim.missions.queue;
    expect(q).toHaveLength(MISSION.SHOW);
    expect(q.map((m) => m.no)).toEqual([1, 2, 3]);
    expect(q.every((m) => m.target >= MISSION.MIN_TARGET && m.target <= MISSION.MAX_TARGET && m.type >= 0 && m.type < JEON_TYPES.length)).toBe(true);
    for (let i = 1; i < q.length; i++) expect(q[i].type).not.toBe(q[i - 1].type);
    expect([1, 2, 3, 6, 7, 20].map(missionBonus)).toEqual([30, 40, 50, 80, 80, 80]);
  });

  it('맨 앞 미션만 센다: 다른 전은 진행도 그대로', () => {
    const sim = toPlay();
    const cur = sim.missions.queue[0];
    eatOne(sim, (cur.type + 1) % JEON_TYPES.length);
    expect(missionProgress(sim)).toBe(0);
    eatOne(sim, cur.type);
    expect(missionProgress(sim)).toBe(1);
  });

  it('깨면 보너스 + 다음 미션이 앞으로, 끝에 새 미션 — 계속 이어진다', () => {
    const sim = toPlay();
    let total = 0;
    for (let round = 0; round < 7; round++) {
      const cur = sim.missions.queue[0];
      const before = sim.score;
      let ev: SimEvent[] = [];
      for (let i = 0; i < cur.target; i++) ev = eatOne(sim, cur.type);
      expect(ev).toContain('missionDone');
      expect(sim.score - before).toBe(cur.target * SCORE.NORMAL + cur.bonus);
      total += cur.bonus;
      expect(sim.missions.queue).toHaveLength(MISSION.SHOW);
      expect(sim.missions.queue[0].no).toBe(cur.no + 1);
      // 리필해서 전이 떨어지지 않게 (일반 전으로)
      sim.slots.forEach((x) => {
        x.has = true;
        x.fresh = false;
      });
      sim.refillTime.phase = 'done';
    }
    expect(sim.missions.cleared).toBe(7);
    expect(sim.missions.bonus).toBe(total);
    expect(total).toBe(30 + 40 + 50 + 60 + 70 + 80 + 80);
  });

  it('지금 미션의 전이 소쿠리에 모자라면 남은 게 많은 전으로 바뀐다', () => {
    const sim = toPlay();
    const was = sim.missions.queue[0].type;
    sim.slots.filter((x) => x.type === was).forEach((x) => (x.has = false));
    eatOne(sim, (was + 1) % JEON_TYPES.length);
    expect(sim.missions.queue[0].type).not.toBe(was);
  });
});

describe('종료 · 기타', () => {
  it('재시작하면 모든 상태가 초기화되고 미션이 정해진다', () => {
    const sim = toPlay();
    eatOne(sim, 1);
    sim.suspicion = 80;
    startGame(sim, () => 0.3);
    expect(sim.eaten).toBe(0);
    expect(sim.suspicion).toBe(0);
    expect(sim.combo.n).toBe(0);
    expect(sim.missions.queue).toHaveLength(MISSION.SHOW);
    expect(sim.missions.cleared).toBe(0);
    expect(sim.fever.phase).toBe('wait');
  });

  it('멈춤 중엔 아무것도 진행되지 않는다', () => {
    const sim = toPlay();
    sim.paused = true;
    const e = sim.elapsed;
    run(sim, 2, () => hold);
    expect(sim.elapsed).toBe(e);
    expect(isEating(sim)).toBe(false);
  });

  it('째깍 간격 · 시간 표기 · 칭호', () => {
    expect(tickInterval(30)).toBe(1);
    expect(tickInterval(8)).toBe(0.5);
    expect(tickInterval(3)).toBe(0.25);
    expect(formatClock(60)).toBe('00:60');
    expect(formatClock(0.2)).toBe('00:01');
    expect(titleFor(0).name).toBe('아기 생쥐');
    const out = applyGame(createStats(), { score: 500, eaten: 9, byType: [1, 1, 1, 2, 2, 2], cleared: true, master: false, lastCause: null, hotEaten: 2, missionsCleared: 1, missionBonus: 30 });
    expect(out.isNewBest).toBe(true);
    expect(out.stats.best).toBe(500);
    expect(out.stats.totalEaten).toBe(9);
  });
});
