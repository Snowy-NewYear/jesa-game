import { describe, expect, it } from 'vitest';
import {
  APPROACH,
  BASKET,
  COMBO,
  COUNTDOWN_DURATION,
  FEVER,
  FOCUS,
  FRESH,
  GAME,
  GOAL,
  HOHO,
  JEON_TYPES,
  KID,
  MISSIONS,
  MOM_LINES,
  OPPA,
  QUICK,
  REFILL_TIME,
  SUSPECT,
  SUSPICION,
  comboMult,
  suspicionOf,
  tickInterval,
} from './constants';
import {
  createSim,
  formatClock,
  isLooking,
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
  it('전 하나의 의심도는 점수·씹는 시간에 비례하고 쉬면 초당 7씩 내려간다', () => {
    const v = JEON_TYPES.map(suspicionOf);
    expect(v.every((n) => n > 0 && n <= 15)).toBe(true);
    expect(v[0]).toBeLessThan(v[5]);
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

  it('의심 감시 전에 입에 넣은 전은 봐준다', () => {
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
    const ev = run(sim, QUICK.STOP + 0.1, () => hold);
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
    expect(MISSIONS.some((m) => (m.kind as string) === 'share')).toBe(false);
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

describe('콤보', () => {
  it('다 먹고 4초 안에 다음 전을 집으면 이어지고 배율이 오른다 (최대 2배)', () => {
    expect([1, 2, 3, 4, 9].map(comboMult)).toEqual([1, 1.2, 1.5, 2, 2]);
    const sim = toPlay();
    eatOne(sim, 0);
    eatOne(sim, 0);
    expect(sim.combo.n).toBe(2);
    const before = sim.score;
    eatOne(sim, 1);
    expect(sim.combo.n).toBe(3);
    expect(sim.score - before).toBe(Math.round(JEON_TYPES[1].score * 1.5));
    run(sim, COMBO.WINDOW + 0.5);
    eatOne(sim, 1);
    expect(sim.combo.n).toBe(1);
    expect(sim.combo.best).toBe(3);
  });
});

describe('뜨거운 전 · 호호 불기', () => {
  it('뜨거운 전은 더 오래 씹고, 호호 불면 빨리 식지만 의심도가 조금 오른다', () => {
    const sim = toPlay();
    sim.slots.filter((s) => s.type === 3).forEach((s) => (s.fresh = true));
    standAt(sim, 3);
    const ev = grabOne(sim);
    expect(ev).toContain('hotBite');
    expect(sim.kid.hotLeft).toBeCloseTo(JEON_TYPES[3].eat * (FRESH.CHEW_MULT - 1), 3);
    const s0 = sim.suspicion;
    const ev2 = run(sim, DT, () => ({ eat: false, dir: 0, blow: 3 }));
    expect(ev2).toContain('blow');
    expect(sim.kid.hotLeft).toBeCloseTo(Math.max(0, JEON_TYPES[3].eat * (FRESH.CHEW_MULT - 1) - HOHO.CUT * 3), 3);
    expect(sim.suspicion).toBe(s0 + HOHO.SUSPICION * 3);
  });

  it('호호 안 불어도 먹을 수 있다', () => {
    const sim = toPlay();
    sim.slots.filter((s) => s.type === 0).forEach((s) => (s.fresh = true));
    eatOne(sim, 0);
    expect(sim.eaten).toBe(1);
    expect(sim.hotEaten).toBe(1);
    expect(sim.score).toBe(Math.round(JEON_TYPES[0].score * FRESH.SCORE_MULT));
  });

  it('리필된 뜨거운 전은 COOL_TIME 뒤 식는다', () => {
    const sim = toPlay();
    sim.slots.filter((s) => s.type === 2).slice(0, 3).forEach((s) => {
      s.fresh = true;
      s.heat = FRESH.COOL_TIME;
    });
    run(sim, FRESH.COOL_TIME - 0.5);
    expect(sim.slots.filter((s) => s.fresh)).toHaveLength(3);
    run(sim, 1);
    expect(sim.slots.filter((s) => s.fresh)).toHaveLength(0);
  });
});

describe('리필 타임', () => {
  it('30초에 엄마가 바쁜 동안 감시가 없고, 끝나면 빈 자리가 뜨거운 전으로 찬다', () => {
    const sim = toPlay();
    sim.slots.filter((s) => s.type === 1 && s.has).slice(0, 3).forEach((s) => (s.has = false));
    sim.elapsed = REFILL_TIME.AT - 0.1;
    const ev1 = run(sim, 0.2);
    expect(ev1).toContain('refillTime');
    const ev2 = run(sim, REFILL_TIME.DURATION);
    expect(ev2).not.toContain('look');
    expect(ev2).toContain('refillTimeDone');
    expect(sim.slots.every((s) => s.has)).toBe(true);
    expect(sim.slots.filter((s) => s.fresh)).toHaveLength(3 + (BASKET.MAX_PER_TYPE - BASKET.START_PER_TYPE) * JEON_TYPES.length);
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

describe('보너스 미션', () => {
  it('모든 미션이 실제로 달성 가능하다 (전 개수·이벤트 기준)', () => {
    for (const m of MISSIONS) {
      if (m.kind === 'type') expect(m.target).toBeLessThan(BASKET.MAX_PER_TYPE);
      if (m.kind === 'distinct') expect(m.target).toBeLessThanOrEqual(JEON_TYPES.length);
      expect(m.bonus).toBeGreaterThan(0);
    }
  });

  it('달성하면 보너스 점수 (한 번만)', () => {
    const sim = toPlay();
    sim.mission = { def: MISSIONS.find((m) => m.id === 'distinct4')!, done: false };
    for (const t of [0, 1, 2]) eatOne(sim, t);
    expect(missionProgress(sim)).toBe(3);
    const before = sim.score;
    const ev = eatOne(sim, 5);
    expect(ev).toContain('missionDone');
    expect(sim.mission.done).toBe(true);
    expect(sim.score - before).toBeGreaterThanOrEqual(sim.mission.def.bonus);
    const ev2 = eatOne(sim, 4);
    expect(ev2).not.toContain('missionDone');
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
    expect(sim.mission).not.toBeNull();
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
    const out = applyGame(createStats(), { score: 500, eaten: 9, byType: [1, 1, 1, 2, 2, 2], cleared: true, master: false, lastCause: null, maxCombo: 4, mission: null });
    expect(out.isNewBest).toBe(true);
    expect(out.stats.best).toBe(500);
    expect(out.stats.totalEaten).toBe(9);
  });
});
