import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { setVibrationEnabled, vibrate } from '../kite/haptics';
import { loadSettings, saveSettings, type KiteSettings } from '../kite/storage';
import SettingsToggles from '../kite/ui/SettingsToggles';
import { jeonAudio } from './audio';
import { BASKET, COUNTDOWN_DURATION, GAME, GOAL, JEON_TYPES, OPPA, SUSPICION, VIBRATION, type MissionDef } from './constants';
import {
  canBribe,
  createSim,
  formatClock,
  isActivePhase,
  isFocus,
  isFever,
  missionProgress,
  remainingOf,
  resetToIdle,
  skipTutorial,
  startGame,
  startTutorial,
  stepSim,
  TUT_STEPS,
  type Cause,
  type MomState,
  type OppaPhase,
  type Phase,
  type Sim,
  type SimEvent,
} from './logic';
import { Renderer } from './render';
import { applyGame, LocalStorageJeonRepository, titleFor, type JeonOutcome, type JeonStats, type JeonStatsRepository } from './stats';
// 도트 UI 공용 스타일(버튼·카드·HUD)은 연날리기 스타일시트를 함께 쓴다
import '../kite/kite.css';
import './jeon.css';
import './jeon-village.css';

export interface JeonGameProps {
  onReturnToVillage?: () => void;
  onGameEnd?: (outcome: JeonOutcome) => void;
  statsRepository?: JeonStatsRepository;
}

interface Hud {
  timeLeft: number;
  score: number;
  suspicion: number;
  gaugeHidden: boolean;
  countdown: number;
  momState: MomState;
  momLine: string;
  stun: number;
  oppa: OppaPhase;
  oppaLine: string;
  momX: number;
  momY: number;
  oppaX: number;
  oppaY: number;
  kidX: number;
  kidY: number;
  eaten: number;
  mission: { def: MissionDef; done: boolean; progress: number } | null;
  hot: boolean;
  bribeShown: boolean;
  bribeOk: boolean;
  low: { x: number; y: number; text: string; last: boolean } | null;
  fever: boolean;
  tutStep: number;
}

const EMPTY_HUD: Hud = {
  timeLeft: GAME.DURATION,
  score: 0,
  suspicion: 0,
  gaugeHidden: false,
  countdown: 3,
  momState: 'cook',
  momLine: '',
  stun: 0,
  oppa: 'wait',
  oppaLine: '',
  momX: 0.5,
  momY: 0.05,
  oppaX: 0.5,
  oppaY: 0.6,
  kidX: 0.5,
  kidY: 0.8,
  eaten: 0,
  mission: null,
  hot: false,
  bribeShown: false,
  bribeOk: false,
  low: null,
  fever: false,
  tutStep: -1,
};
const HUD_INTERVAL_MS = 50;

/** 튜토리얼 단계별 안내 (짧게) */
const TUT_TEXT: Record<string, { main: string; sub: string }> = {
  move: { main: '음식 가까이 이동해!', sub: '◀ ▶ 로 동태전 앞까지' },
  eat: { main: '꾹 눌러 먹기', sub: '산적 버튼을 누르고 있으면 먹어요' },
  look: { main: '엄마가 본다! 손 떼!', sub: '엄마가 멈칫하면 먹기를 멈춰요' },
  rest: { main: '잠깐 쉬면 의심이 줄어들어!', sub: '의심 막대가 내려갈 때까지 기다려요' },
  last: { main: '마지막 하나는 남겨둬!', sub: '한 종류를 다 먹으면 접시가 텅 → 탈락' },
  share: { main: '오빠에게 전을 나눠줘!', sub: '오빠가 보면 ‘전 나눠주기’를 눌러요' },
  goal: { main: '5개 이상 먹으면 성공!', sub: '마지막 10초는 피버 타임!' },
};

/** 미션 칩 문구 */
function missionText(m: NonNullable<Hud['mission']>): string {
  const d = m.def;
  if (m.done) return `미션 완료! +${d.bonus}`;
  const p = Math.min(m.progress, d.target);
  switch (d.kind) {
    case 'distinct':
      return `${d.label} ${p}/${d.target}종`;
    case 'share':
      return `${d.label} ${p}/${d.target}`;
    case 'clean':
      return `${d.label} ${p}/${d.target}개`;
    default:
      return `${d.label} ${p}/${d.target}`;
  }
}

/** 실패 원인 문구 */
function causeText(cause: Cause, eaten: number): string {
  if (!cause) return '';
  if (cause.kind === 'caught') return '엄마가 의심할 때 먹다가 들켰어요.';
  if (cause.kind === 'empty') return `${JEON_TYPES[cause.type].name}을 마지막 하나까지 먹어서 접시가 텅 비었어요.`;
  return `목표를 달성하지 못했어! (${GOAL.MIN_EAT}개 중 ${eaten}개)`;
}

function resultTitle(o: JeonOutcome): string {
  if (o.cleared) return o.master ? '몰래 먹기의 달인!' : '몰래 먹기 성공!';
  if (o.lastCause?.kind === 'tooFew') return '너무 조금 먹었어요!';
  if (o.lastCause?.kind === 'empty') return '접시를 다 비워버렸어!';
  return '엄마에게 딱 걸렸어!';
}

type HoldKey = 'eat' | 'left' | 'right';

export default function JeonGame({ onReturnToVillage, onGameEnd, statsRepository }: JeonGameProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef(createSim());
  const rendererRef = useRef<Renderer | null>(null);
  const pointersRef = useRef<Record<HoldKey, Set<number>>>({ eat: new Set(), left: new Set(), right: new Set() });
  const keysRef = useRef<Record<HoldKey, boolean>>({ eat: false, left: false, right: false });
  /** 이번 프레임까지 모인 호호 횟수 · 전 나눠주기 */
  const blowRef = useRef(0);
  const bribeRef = useRef(false);
  const repo = useMemo(() => statsRepository ?? new LocalStorageJeonRepository(), [statsRepository]);
  const [stats, setStats] = useState<JeonStats>(() => repo.load());
  const onGameEndRef = useRef(onGameEnd);
  onGameEndRef.current = onGameEnd;
  const timersRef = useRef<number[]>([]);

  const [phase, setPhase] = useState<Phase>('idle');
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [outcome, setOutcome] = useState<JeonOutcome | null>(null);
  const [held, setHeld] = useState<Record<HoldKey, boolean>>({ eat: false, left: false, right: false });
  const [popups, setPopups] = useState<{ id: number; x: number; y: number; text: string; kind: 'score' | 'success' | 'penalty' | 'hot' | 'combo' | 'mission' }[]>([]);
  const [notice, setNoticeState] = useState<{ text: string; prio: number; tone: 'info' | 'warn' | 'fever' } | null>(null);
  const noticeRef = useRef<{ text: string; prio: number; until: number; lastText: string; lastAt: number }>({ text: '', prio: 0, until: 0, lastText: '', lastAt: -99 });
  const [settings, setSettings] = useState<KiteSettings>(() => loadSettings());
  const [tutorial, setTutorial] = useState(false);

  useEffect(() => {
    jeonAudio.setEnabled(settings.sound);
    setVibrationEnabled(settings.vibration);
  }, [settings]);

  const changeSettings = useCallback((next: KiteSettings) => {
    setSettings(next);
    saveSettings(next);
    if (next.sound) jeonAudio.unlock();
  }, []);
  const toggleSound = useCallback(() => changeSettings({ ...settings, sound: !settings.sound }), [changeSettings, settings]);

  const later = useCallback((fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  }, []);
  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  /**
   * 안내 띠: 중요한 경고가 먼저 (prio 3 경고 > 2 이벤트 > 1 안내).
   * 더 중요한 안내가 떠 있으면 덜 중요한 것은 건너뛰고, 같은 문구는 4초 안에 다시 띄우지 않는다.
   */
  const notify = useCallback(
    (text: string, prio: number, ms: number, tone: 'info' | 'warn' | 'fever' = 'info') => {
      const n = noticeRef.current;
      const now = performance.now();
      // 더 중요한 안내가 떠 있으면 그게 끝난 뒤에 (아직 의미가 있을 때만) 띄운다
      if (n.until > now && n.prio > prio) {
        const wait = n.until - now + 60;
        if (ms - wait > 600) later(() => notifyRef.current(text, prio, ms - wait, tone), wait);
        return;
      }
      if (n.lastText === text && now - n.lastAt < 4000) return;
      Object.assign(n, { text, prio, until: now + ms, lastText: text, lastAt: now });
      setNoticeState({ text, prio, tone });
      later(() => {
        if (noticeRef.current.text === text && performance.now() >= noticeRef.current.until - 5) {
          noticeRef.current.until = 0;
          setNoticeState((cur) => (cur?.text === text ? null : cur));
        }
      }, ms);
    },
    [later],
  );
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const isHeld = (key: HoldKey) => pointersRef.current[key].size > 0 || keysRef.current[key];
  const syncHeld = useCallback(() => {
    setHeld({ eat: isHeld('eat'), left: isHeld('left'), right: isHeld('right') });
  }, []);

  const releaseAllInput = useCallback(() => {
    (['eat', 'left', 'right'] as HoldKey[]).forEach((k) => {
      pointersRef.current[k].clear();
      keysRef.current[k] = false;
    });
    blowRef.current = 0;
    bribeRef.current = false;
    syncHeld();
  }, [syncHeld]);

  const pause = useCallback(() => {
    const sim = simRef.current;
    if (!isActivePhase(sim.phase) || sim.paused) return;
    sim.paused = true;
    releaseAllInput();
    jeonAudio.setPlaying(false);
    setPaused(true);
  }, [releaseAllInput]);

  const resume = useCallback(() => {
    simRef.current.paused = false;
    releaseAllInput();
    if (simRef.current.phase === 'play') jeonAudio.setPlaying(true);
    setPaused(false);
  }, [releaseAllInput]);

  const resetTransient = useCallback(() => {
    clearTimers();
    releaseAllInput();
    jeonAudio.setPlaying(false);
    setPaused(false);
    setOutcome(null);
    setPopups([]);
    noticeRef.current = { text: '', prio: 0, until: 0, lastText: '', lastAt: -99 };
    setNoticeState(null);
    setHud(EMPTY_HUD);
  }, [clearTimers, releaseAllInput]);

  const start = useCallback(() => {
    jeonAudio.unlock();
    startGame(simRef.current);
    resetTransient();
    setTutorial(false);
    setPhase('countdown');
  }, [resetTransient]);

  const openTutorial = useCallback(() => {
    jeonAudio.unlock();
    resetTransient();
    startTutorial(simRef.current);
    setTutorial(true);
    setPhase('play');
    jeonAudio.setPlaying(true);
  }, [resetTransient]);

  const closeTutorial = useCallback(() => {
    skipTutorial(simRef.current);
    resetTransient();
    setTutorial(false);
    setPhase('idle');
  }, [resetTransient]);

  const backToVillage = useCallback(() => {
    resetToIdle(simRef.current);
    resetTransient();
    setTutorial(false);
    setPhase('idle');
    onReturnToVillage?.();
  }, [onReturnToVillage, resetTransient]);

  // ───────── 캔버스 ─────────
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const renderer = new Renderer(canvas);
    rendererRef.current = renderer;
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__jeon = { sim: simRef.current, renderer };
    const fit = () => renderer.resize(stage.clientWidth, stage.clientHeight);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  // ───────── 이벤트 → 소리·진동·연출 ─────────
  const popupId = useRef(0);
  const handleEvent = useCallback(
    (ev: SimEvent, sim: Sim) => {
      const r = rendererRef.current;
      type PopKind = 'score' | 'success' | 'penalty' | 'hot' | 'combo' | 'mission';
      const pop = (text: string, kind: PopKind, at?: { x: number; y: number }) => {
        const id = ++popupId.current;
        const pos = at ?? (r ? r.kidFrac(sim) : { x: 0.5, y: 0.8 });
        setPopups((p) => [...p.slice(-4), { id, ...pos, text, kind }]);
        later(() => setPopups((p) => p.filter((q) => q.id !== id)), kind === 'success' || kind === 'mission' ? 1300 : 900);
      };
      const kidAbove = (dy: number) => {
        const k = r ? r.kidFrac(sim) : { x: 0.5, y: 0.8 };
        return { x: k.x, y: k.y - dy };
      };
      switch (ev) {
        case 'countdownTick':
          jeonAudio.play('tick');
          break;
        case 'start':
          jeonAudio.play('start');
          jeonAudio.setPlaying(true);
          notify(`${GOAL.MIN_EAT}개 이상 먹으면 성공!`, 1, 1800);
          break;
        case 'clockTick':
          jeonAudio.play('clock');
          break;
        case 'heartbeat':
          jeonAudio.play('heartbeat');
          break;
        case 'grab': {
          const t = JEON_TYPES[sim.kid.mouthType];
          jeonAudio.play(t.noise === 'crunch' ? 'crunch' : t.noise === 'small' ? 'chew' : 'nibble');
          vibrate(VIBRATION.GRAB);
          r?.burst(t.noise === 'crunch' ? 'crunch' : 'grab', sim.slots[sim.kid.slot]?.x ?? sim.kid.x);
          break;
        }
        case 'combo': {
          const n = sim.combo.n;
          jeonAudio.play('combo');
          r?.burst('combo', sim.kid.x);
          pop(n >= 4 ? '×2 BONUS!' : `${n} COMBO!`, 'combo', kidAbove(0.06));
          break;
        }
        case 'swallow':
          jeonAudio.play('swallow');
          r?.burst('swallow', sim.kid.x);
          if (gainRef.current > 0) pop(`+${gainRef.current}`, 'score');
          break;
        case 'focus':
          jeonAudio.play('focus');
          break;
        case 'look':
          // 엄마가 보기 시작: 짧은 경고음
          jeonAudio.play('warn');
          vibrate(VIBRATION.FOCUS);
          break;
        case 'refill':
          jeonAudio.play('refill');
          break;
        case 'focusClear':
          jeonAudio.play('success');
          vibrate(VIBRATION.SUCCESS);
          pop('휴~ 안 들켰다!', 'success');
          break;
        case 'fake':
          pop('…?', 'success', r ? r.momHeadFrac(sim) : undefined);
          break;
        case 'whistle':
          jeonAudio.play('whistle');
          break;
        case 'caught':
          jeonAudio.play('caught');
          vibrate(VIBRATION.CAUGHT);
          r?.burst('caught', sim.kid.x);
          if (!sim.gameOver) pop(sim.gaugeHidden ? '들켰다!' : `들켰다! 의심 +${SUSPICION.FOCUS_CAUGHT}`, 'penalty');
          break;
        case 'glanceSeen':
          jeonAudio.play('momLine');
          if (!sim.gaugeHidden) pop(`의심 +${SUSPICION.GLANCE_SEEN}`, 'penalty');
          break;
        case 'suspect':
          jeonAudio.play('warn');
          vibrate(VIBRATION.CAUGHT);
          notify('엄마가 의심해! 먹지 마!', 3, 2200, 'warn');
          break;
        case 'suspectClear':
          jeonAudio.play('success');
          pop('휴~ 넘겼다!', 'success');
          break;
        case 'momLine':
          jeonAudio.play('momLine');
          break;
        case 'gaugeHidden':
          jeonAudio.play('hide');
          notify('이제 엄마 표정을 살펴!', 1, 2200);
          break;
        case 'refillTime':
          jeonAudio.play('refill');
          notify('리필 타임! 뜨거운 전이 와요', 2, 2400);
          break;
        case 'refillTimeDone':
          jeonAudio.play('refill');
          notify('뜨거운 전은 호호 불어 먹어!', 1, 2200);
          break;
        case 'hotBite':
          pop('앗, 뜨거워!', 'hot', kidAbove(0.04));
          break;
        case 'blow':
          jeonAudio.play('blow');
          r?.burst('blow', sim.kid.x);
          break;
        case 'cooled':
          pop('다 식었다!', 'success', kidAbove(0.04));
          break;
        case 'oppaWarn':
          notify(sim.oppa.dir > 0 ? '◀ 오빠가 온다!' : '오빠가 온다! ▶', 2, OPPA.WARN * 1000, 'warn');
          break;
        case 'oppaEnter':
          break;
        case 'step':
          jeonAudio.play('step');
          break;
        case 'oppaSpot':
          jeonAudio.play('warn');
          vibrate(VIBRATION.FOCUS);
          break;
        case 'tattle':
          jeonAudio.play('tattle');
          if (!sim.gaugeHidden) pop(`의심 +${SUSPICION.OPPA_TATTLE}`, 'penalty');
          break;
        case 'bribe':
          jeonAudio.play('bribe');
          break;
        case 'lowFood':
          break;
        case 'lastFood':
          jeonAudio.play('empty');
          break;
        case 'missionDone':
          jeonAudio.play('mission');
          if (sim.mission) pop(`미션 완료! +${sim.mission.def.bonus}`, 'mission', kidAbove(0.1));
          break;
        case 'doorbell':
          jeonAudio.play('doorbell');
          notify('손님이 왔다!', 3, 1800, 'fever');
          break;
        case 'feverStart':
          jeonAudio.play('fever');
          vibrate(VIBRATION.SUCCESS);
          notify('지금이 기회야! 피버 타임!', 3, 2200, 'fever');
          break;
        case 'busted':
          releaseAllInput();
          jeonAudio.play(sim.lastCause?.kind === 'empty' ? 'empty' : 'caught');
          vibrate(VIBRATION.GAME_OVER);
          break;
        case 'tutStep':
          jeonAudio.play('success');
          break;
        case 'tutDone':
          break;
        case 'end': {
          releaseAllInput();
          jeonAudio.setPlaying(false);
          jeonAudio.play(sim.cleared ? 'end' : 'gameover');
          const m = sim.mission;
          const result = applyGame(repo.load(), {
            score: sim.score,
            eaten: sim.eaten,
            byType: [...sim.byType],
            cleared: sim.cleared,
            master: sim.cleared && sim.score >= GOAL.MASTER_SCORE,
            lastCause: sim.lastCause,
            maxCombo: sim.combo.best,
            mission: m ? { label: missionText({ def: m.def, done: false, progress: missionProgress(sim) }), done: m.done, bonus: m.def.bonus } : null,
          });
          repo.save(result.stats);
          setStats(result.stats);
          setOutcome(result);
          onGameEndRef.current?.(result);
          break;
        }
        case 'result':
          setOutcome((o) => {
            if (o?.isNewBest) {
              jeonAudio.play('newBest');
              vibrate(VIBRATION.NEW_BEST);
            }
            return o;
          });
          break;
      }
    },
    [repo, later, releaseAllInput, notify],
  );
  const handleEventRef = useRef(handleEvent);
  handleEventRef.current = handleEvent;
  /** 이번 프레임에 전을 삼켜 오른 점수 (미션 보너스 제외) */
  const gainRef = useRef(0);

  // ───────── 게임 루프 ─────────
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastHud = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const sim = simRef.current;
      const dt = (now - last) / 1000;
      last = now;
      const input = {
        eat: isHeld('eat'),
        dir: (isHeld('right') ? 1 : 0) - (isHeld('left') ? 1 : 0),
        blow: blowRef.current,
        bribe: bribeRef.current,
      };
      blowRef.current = 0;
      bribeRef.current = false;
      const prevPhase = sim.phase;
      const wasTutorial = !!sim.tutorial;
      const before = sim.score;
      const events = stepSim(sim, dt, input);
      gainRef.current = sim.score - before - (events.includes('missionDone') && sim.mission ? sim.mission.def.bonus : 0);
      events.forEach((ev) => handleEventRef.current(ev, sim));
      const r = rendererRef.current;
      r?.draw(sim);

      if (wasTutorial && !sim.tutorial) {
        // 튜토리얼 끝 → 시작 화면
        setTutorial(false);
        jeonAudio.setPlaying(false);
      }
      if (sim.phase !== prevPhase) setPhase(sim.phase);
      if (now - lastHud >= HUD_INTERVAL_MS || sim.phase !== prevPhase) {
        lastHud = now;
        const mom = r?.momHeadFrac(sim) ?? { x: 0.5, y: 0.05 };
        const oppa = r?.oppaFrac(sim) ?? { x: 0.5, y: 0.6 };
        const kid = r?.kidFrac(sim) ?? { x: 0.5, y: 0.8 };
        // 손 닿는 근처의 얼마 안 남은 종류 하나에만 문구
        let low: Hud['low'] = null;
        if (sim.phase === 'play' && r) {
          let bestD = 22;
          for (let t = 0; t < JEON_TYPES.length; t++) {
            const left = remainingOf(sim, t);
            if (left === 0 || left > BASKET.LOW_AT) continue;
            const d = Math.abs(BASKET.GROUP_X[t] - sim.kid.x);
            if (d < bestD) {
              bestD = d;
              const g = r.groupFrac(t);
              low = { ...g, text: left === 1 ? '마지막 하나!' : '얼마 안 남았어!', last: left === 1 };
            }
          }
        }
        setHud({
          timeLeft: GAME.DURATION - sim.elapsed,
          score: sim.score,
          suspicion: sim.suspicion,
          gaugeHidden: sim.gaugeHidden,
          countdown: Math.max(1, Math.ceil((COUNTDOWN_DURATION - sim.phaseTime) / (COUNTDOWN_DURATION / 3))),
          momState: sim.mom.state,
          momLine: sim.mom.line,
          stun: sim.kid.stun,
          oppa: sim.oppa.phase,
          oppaLine: sim.oppa.line,
          momX: mom.x,
          momY: mom.y,
          oppaX: oppa.x,
          oppaY: oppa.y,
          kidX: kid.x,
          kidY: kid.y,
          eaten: sim.eaten,
          mission: sim.mission ? { def: sim.mission.def, done: sim.mission.done, progress: missionProgress(sim) } : null,
          hot: sim.kid.eat === 'chew' && sim.kid.hotLeft > 0,
          bribeShown: sim.oppa.phase === 'spot' && !sim.oppa.bribed,
          bribeOk: canBribe(sim),
          low,
          fever: isFever(sim),
          tutStep: sim.tutorial ? sim.tutorial.step : -1,
        });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ───────── 탭 비활성화 시 자동 일시정지 ─────────
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      jeonAudio.setHidden(hidden);
      if (hidden) pause();
    };
    const onBlur = () => pause();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', onBlur);
    };
  }, [pause]);

  // ───────── 입력 ─────────
  const onHoldDown = (key: HoldKey) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    jeonAudio.unlock();
    if (simRef.current.paused) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* up/cancel 이벤트로 정리된다 */
    }
    pointersRef.current[key].add(e.pointerId);
    syncHeld();
  };
  const onHoldEnd = (key: HoldKey) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    pointersRef.current[key].delete(e.pointerId);
    syncHeld();
  };
  const holdProps = (key: HoldKey) => ({
    onPointerDown: onHoldDown(key),
    onPointerUp: onHoldEnd(key),
    onPointerCancel: onHoldEnd(key),
    onLostPointerCapture: onHoldEnd(key),
  });
  /** 탭 버튼(호호·나눠주기): 눌리는 순간 한 번 */
  const tapProps = (fn: () => void) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (simRef.current.paused) return;
      fn();
    },
  });
  const blow = () => {
    blowRef.current += 1;
  };
  const bribe = () => {
    bribeRef.current = true;
  };

  useEffect(() => {
    const keyOf = (k: string): HoldKey | null =>
      k === ' ' || k === 'ArrowDown' || k === 's' || k === 'S'
        ? 'eat'
        : k === 'ArrowLeft' || k === 'a' || k === 'A'
          ? 'left'
          : k === 'ArrowRight' || k === 'd' || k === 'D'
            ? 'right'
            : null;
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (simRef.current.paused) resume();
        else pause();
        return;
      }
      const ph = simRef.current.phase;
      if (ph !== 'play' && ph !== 'countdown') return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        if (!simRef.current.paused) blowRef.current += 1;
        return;
      }
      if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') {
        e.preventDefault();
        if (!simRef.current.paused) bribeRef.current = true;
        return;
      }
      const key = keyOf(e.key);
      if (!key) return;
      e.preventDefault();
      if (e.repeat || simRef.current.paused) return;
      jeonAudio.unlock();
      keysRef.current[key] = true;
      syncHeld();
    };
    const up = (e: KeyboardEvent) => {
      const key = keyOf(e.key);
      if (!key) return;
      keysRef.current[key] = false;
      syncHeld();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [pause, resume, syncHeld]);

  // ───────── 화면 ─────────
  const playing = phase === 'play';
  const canPause = isActivePhase(phase);
  const controlsLive = playing && !paused;
  const stunned = hud.stun > 0;
  const watching = playing && isFocus(hud.momState);
  const susp = Math.round(hud.suspicion);
  const gaugeColor = susp < SUSPICION.GREEN_BELOW ? 'green' : susp < SUSPICION.YELLOW_BELOW ? 'yellow' : 'red';
  const timeClass = hud.fever ? ' is-fever' : playing && hud.timeLeft <= 5 ? ' is-last5' : playing && hud.timeLeft <= 10 ? ' is-last10' : '';
  const showGauge = phase === 'countdown' || phase === 'play' || phase === 'end';
  const tutStep = tutorial && hud.tutStep >= 0 ? TUT_STEPS[hud.tutStep] : null;
  const tutText = tutStep ? TUT_TEXT[tutStep] : null;
  const goalDone = hud.eaten >= GOAL.MIN_EAT;
  const oppaTalking = playing && hud.oppaLine && (hud.oppa === 'spot' || hud.oppa === 'point' || hud.oppa === 'share' || (hud.oppa === 'walk' && hud.oppaLine === OPPA.MISS_LINE));
  const lineAtKid = hud.oppaLine === OPPA.BRIBE_KID;

  return (
    <div className="kite-root jeon-root" onContextMenu={(e) => e.preventDefault()}>
      <header className="kite-hud jeon-hud">
        <button
          type="button"
          className="px-btn px-btn--icon"
          aria-label={paused ? '계속하기' : '일시정지'}
          onClick={() => (paused ? resume() : pause())}
          disabled={!canPause}
        >
          {paused ? '▶' : 'Ⅱ'}
        </button>
        <div className="jeon-time" aria-label="남은 시간">
          <span className="jeon-time__label">{tutorial ? '연습' : hud.fever ? '피버 타임' : '남은 시간'}</span>
          <span className={`jeon-time__value${timeClass}`}>{tutorial ? '∞' : formatClock(hud.timeLeft)}</span>
        </div>
        <div className="jeon-count" aria-label={`점수 ${hud.score}점`}>
          <span className="jeon-count__icon" aria-hidden />
          <b key={hud.score}>{hud.score}</b>
          <span className="jeon-count__unit">점</span>
        </div>
        <button type="button" className="px-btn px-btn--icon jeon-mute" aria-label={settings.sound ? '소리 끄기' : '소리 켜기'} aria-pressed={!settings.sound} onClick={toggleSound}>
          {settings.sound ? '♪' : '×'}
        </button>
      </header>

      {showGauge && (
        <div className={`jeon-gauge${hud.gaugeHidden ? ' is-hidden' : ''}`} aria-label={hud.gaugeHidden ? '엄마의 의심도: 알 수 없음' : `엄마의 의심도 ${susp}`}>
          <span className="jeon-gauge__label">엄마의 의심</span>
          <div className="jeon-gauge__track">
            {hud.gaugeHidden ? <span className="jeon-gauge__mystery">? ? ?</span> : <div className={`jeon-gauge__fill is-${gaugeColor}`} style={{ width: `${susp}%` }} />}
          </div>
          <span className="jeon-gauge__value">{hud.gaugeHidden ? '?' : susp}</span>
        </div>
      )}
      {showGauge && !tutorial && (
        <div className="jeon-subhud">
          <span className={`jeon-chip-goal${goalDone ? ' is-done' : ''}`}>{goalDone ? '목표 달성!' : `먹은 음식 ${hud.eaten}/${GOAL.MIN_EAT}`}</span>
          {hud.mission && <span className={`jeon-chip-mission${hud.mission.done ? ' is-done' : ''}`}>{missionText(hud.mission)}</span>}
        </div>
      )}

      <div className={`kite-stage${watching ? ' is-watching' : ''}${hud.fever && playing ? ' is-fever' : ''}`} ref={stageRef}>
        <canvas ref={canvasRef} className="kite-canvas" aria-label="눈꽃마을 전 부치기 마당에서 돼지 엄마가 기름에 전을 부치고, 내 캐릭터가 소쿠리 앞에서 몰래 전을 먹는 장면" />
        <div className="jeon-vignette" aria-hidden />

        {tutText && (
          <div className="jeon-tut" role="status">
            <div className="jeon-tut__dots" aria-hidden>
              {TUT_STEPS.map((s, i) => (
                <i key={s} className={i < hud.tutStep ? 'is-done' : i === hud.tutStep ? 'is-on' : ''} />
              ))}
            </div>
            <b className="jeon-tut__main">{tutText.main}</b>
            <span className="jeon-tut__sub">{tutText.sub}</span>
            <button type="button" className="jeon-tut__skip" onClick={closeTutorial}>
              건너뛰기
            </button>
          </div>
        )}

        {notice && !tutText && (
          <div className={`jeon-notice is-${notice.tone}`} role="status">
            {notice.text}
          </div>
        )}

        {(playing || phase === 'end') && hud.momLine && hud.momX < 0.9 && hud.momState !== 'happy' && (
          <div className={`jeon-scold${phase === 'end' ? ' is-busted' : ''}`} style={{ left: `${hud.momX * 100}%`, top: `${hud.momY * 100}%` }}>
            {hud.momLine}
          </div>
        )}

        {oppaTalking && (
          <div
            className={`jeon-scold jeon-scold--oppa${lineAtKid ? ' is-kid' : ''}`}
            style={lineAtKid ? { left: `${Math.min(80, Math.max(20, hud.kidX * 100))}%`, top: `${(hud.kidY - 0.06) * 100}%` } : { left: `${Math.min(80, Math.max(20, hud.oppaX * 100))}%`, top: `${(hud.oppaY - 0.05) * 100}%` }}
          >
            {hud.oppaLine}
          </div>
        )}

        {playing && hud.low && (
          <div className={`jeon-low${hud.low.last ? ' is-last' : ''}`} style={{ left: `${Math.min(84, Math.max(16, hud.low.x * 100))}%`, top: `${hud.low.y * 100}%` }}>
            {hud.low.text}
          </div>
        )}

        {popups.map((p) => (
          <div key={p.id} className={`jeon-plus jeon-plus--${p.kind}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
            {p.text}
          </div>
        ))}

        {phase === 'countdown' && (
          <div className="center-pop" key={hud.countdown}>
            {hud.countdown}
          </div>
        )}
        {phase === 'end' && outcome && <div className={`banner${outcome.cleared ? ' banner--clear' : ''}`}>{outcome.cleared ? (outcome.master ? '몰래 먹기의 달인!' : '몰래 먹기 성공!') : outcome.lastCause?.kind === 'tooFew' ? '너무 조금 먹었어요!' : outcome.lastCause?.kind === 'empty' ? '접시가 텅 비었어!' : '딱 걸렸다!'}</div>}

        {phase === 'idle' && !tutorial && (
          <div className="overlay">
            <div className="px-card">
              <p className="card-eyebrow">눈꽃마을 · 전 부치기 마당</p>
              <h2 className="card-title">엄마 몰래 전 집어먹기!</h2>
              <p className="card-text jeon-tagline">
                엄마 눈치 보며 {GAME.DURATION}초 안에 전 {GOAL.MIN_EAT}개 이상 먹기!
              </p>
              <button type="button" className="px-btn tut-open" onClick={openTutorial}>
                게임 방법 (연습)
              </button>
              {stats.playCount > 0 && (
                <p className="card-stats">
                  최고 {stats.best}점 · {titleFor(stats.best).name}
                </p>
              )}
              <SettingsToggles settings={settings} onChange={changeSettings} />
              <div className="card-actions">
                <button type="button" className="px-btn px-btn--primary" onClick={start}>
                  게임 시작
                </button>
                <button type="button" className="px-btn" onClick={backToVillage}>
                  마을로 돌아가기
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'result' && outcome && <JeonResult outcome={outcome} onRetry={start} onVillage={backToVillage} />}

        {paused && (
          <div className="overlay">
            <div className="px-card">
              <h2 className="card-title">잠시 멈춤</h2>
              <p className="card-text">엄마도 잠깐 쉬는 중이에요.</p>
              <SettingsToggles settings={settings} onChange={changeSettings} />
              <div className="card-actions">
                <button type="button" className="px-btn px-btn--primary" onClick={resume}>
                  계속하기
                </button>
                {tutorial ? (
                  <button type="button" className="px-btn" onClick={closeTutorial}>
                    연습 그만하기
                  </button>
                ) : (
                  <button type="button" className="px-btn" onClick={start}>
                    처음부터
                  </button>
                )}
                <button type="button" className="px-btn" onClick={backToVillage}>
                  마을로 돌아가기
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <footer className={`kite-controls jeon-controls${controlsLive ? '' : ' is-idle'}`}>
        <div className="jeon-actions">
          {controlsLive && hud.hot && (
            <button type="button" className="px-btn jeon-act jeon-act--blow" aria-label="호호 불기 (여러 번 누르기)" {...tapProps(blow)}>
              호호 불기
            </button>
          )}
          {controlsLive && hud.bribeShown && (
            <button type="button" className="px-btn jeon-act jeon-act--bribe" aria-label="오빠에게 전 나눠주기" disabled={!hud.bribeOk} {...tapProps(bribe)}>
              전 나눠주기
            </button>
          )}
        </div>
        <button type="button" className={`px-btn jeon-move${held.left ? ' is-held' : ''}`} aria-label="왼쪽으로 이동 (누르고 있기)" {...holdProps('left')}>
          ◀
        </button>
        <div className={`tap-wrap jeon-eat-wrap${held.eat ? ' is-pressed' : ''}${controlsLive && !stunned ? '' : ' is-idle'}`}>
          <button type="button" className="tap-btn" aria-label="전 먹기 (누르고 있기)" {...holdProps('eat')}>
            <span className="tap-face">
              <SanjeokIcon />
              <span className="tap-sub">{stunned && playing ? '움찔!' : playing ? (held.eat ? '냠냠…' : '꾹 누르기') : phase === 'countdown' ? '준비' : ''}</span>
            </span>
          </button>
        </div>
        <button type="button" className={`px-btn jeon-move${held.right ? ' is-held' : ''}`} aria-label="오른쪽으로 이동 (누르고 있기)" {...holdProps('right')}>
          ▶
        </button>
      </footer>
    </div>
  );
}

/** 전 먹기 버튼 그림: 꼬치에 꿴 산적 (도트, 마을 전과 같은 색) */
const SANJEOK: [number, number, number, number, string][] = [
  [1, 7, 30, 2, '#be864c'],
  [1, 15, 30, 2, '#be864c'],
  [1, 7, 30, 1, '#da9a59'],
  [1, 15, 30, 1, '#da9a59'],
  [5, 3, 22, 18, '#733d2f'],
  [6, 4, 3, 16, '#a0583c'],
  [9, 4, 3, 16, '#7ec454'],
  [12, 4, 4, 16, '#de463c'],
  [16, 4, 3, 16, '#f6c858'],
  [19, 4, 4, 16, '#f4a0a0'],
  [23, 4, 3, 16, '#96663c'],
  [6, 4, 20, 1, '#ffe896'],
  [6, 19, 20, 1, '#d69634'],
  [7, 6, 1, 2, '#ffd2c0'],
  [10, 6, 1, 2, '#b8e890'],
  [13, 6, 1, 2, '#ff8a7a'],
  [17, 6, 1, 2, '#fff3c0'],
  [20, 6, 1, 2, '#ffd2d8'],
  [5, 8, 1, 1, '#be864c'],
  [26, 8, 1, 1, '#be864c'],
  [5, 16, 1, 1, '#be864c'],
  [26, 16, 1, 1, '#be864c'],
];

function SanjeokIcon() {
  return (
    <svg className="sanjeok" viewBox="0 0 32 24" shapeRendering="crispEdges" aria-hidden>
      {SANJEOK.map(([x, y, w, h, c], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={c} />
      ))}
    </svg>
  );
}

function JeonResult({ outcome, onRetry, onVillage }: { outcome: JeonOutcome; onRetry: () => void; onVillage: () => void }) {
  const { score, eaten, byType, cleared, isNewBest, stats, title, next, lastCause, maxCombo, mission, master } = outcome;
  return (
    <div className="overlay">
      {isNewBest && cleared && (
        <div className="confetti" aria-hidden>
          {Array.from({ length: 24 }, (_, i) => (
            <span
              key={i}
              style={{
                left: `${(i * 37) % 100}%`,
                animationDelay: `${((i * 53) % 900) / 1000}s`,
                animationDuration: `${1.6 + ((i * 29) % 10) / 10}s`,
                background: ['#c8574f', '#f2d27a', '#c98a3c', '#78a37f', '#f6f1e7'][i % 5],
                width: i % 3 === 0 ? 8 : 6,
                height: i % 3 === 0 ? 8 : 6,
              }}
            />
          ))}
        </div>
      )}
      <div className={`px-card result-card${isNewBest ? ' is-best' : ''}${master ? ' is-master' : ''}`}>
        <h2 className="card-title">{resultTitle(outcome)}</h2>
        {master && <p className="jeon-master">엄마: “아이고, 우리 막내 많이 먹었네~ 하나 더 먹어!”</p>}
        {!cleared && <p className="jeon-cause">{causeText(lastCause, eaten)}</p>}
        {isNewBest && <p className="new-best">최고 기록 갱신!</p>}
        <div className="title-badge">
          <span className="title-badge__label">칭호</span>
          <b>{title.name}</b>
        </div>
        <dl className="result-list">
          <div>
            <dt>최종 점수</dt>
            <dd className="result-big">{score}점</dd>
          </div>
          <div>
            <dt>먹은 음식</dt>
            <dd>
              {eaten}개 <small>(목표 {GOAL.MIN_EAT}개)</small>
            </dd>
          </div>
          <div>
            <dt>최고 콤보</dt>
            <dd>{maxCombo > 1 ? `${maxCombo} COMBO` : '-'}</dd>
          </div>
          {mission && (
            <div>
              <dt>보너스 미션</dt>
              <dd className={mission.done ? 'is-done' : ''}>{mission.done ? `완료! +${mission.bonus}` : `실패 · ${mission.label}`}</dd>
            </div>
          )}
        </dl>
        <ul className="jeon-bytype">
          {JEON_TYPES.map((t, i) => (
            <li key={t.id}>
              <span className={`jeon-chip jeon-chip--${t.id}`} aria-hidden />
              {t.name} <b>{byType[i]}</b>
            </li>
          ))}
        </ul>
        <dl className="result-list">
          <div>
            <dt>개인 최고 점수</dt>
            <dd>{stats.best}점</dd>
          </div>
        </dl>
        <p className="next-title">
          {next ? (
            <>
              <b>{next.title.name}</b>까지 {next.remaining}점 더!
            </>
          ) : (
            '가장 높은 칭호를 얻었어요!'
          )}
        </p>
        <div className="card-actions">
          <button type="button" className="px-btn px-btn--primary" onClick={onRetry}>
            다시 도전하기
          </button>
          <button type="button" className="px-btn" onClick={onVillage}>
            마을로 돌아가기
          </button>
        </div>
      </div>
    </div>
  );
}
