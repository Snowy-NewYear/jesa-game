import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { setVibrationEnabled, vibrate } from '../kite/haptics';
import { loadSettings, saveSettings, type KiteSettings } from '../kite/storage';
import SettingsPanel, { GearButton } from '../kite/ui/SettingsPanel';
import { jeonAudio } from './audio';
import { COUNTDOWN_DURATION, GAME, GOAL, JEON_TYPES, MOM_LINES, OPPA, SUSPECT, SUSPICION, VIBRATION, type MissionDef } from './constants';
import HowTo from './HowTo';
import {
  createSim,
  formatClock,
  isActivePhase,
  isFocus,
  isFever,
  missionProgress,
  resetToIdle,
  startGame,
  stepSim,
  type Cause,
  type MomState,
  type OppaPhase,
  type Phase,
  type Sim,
  type SimEvent,
} from './logic';
import { submitJeonRank, type RankInfo } from './rank';
import { Renderer } from './render';
import { jeonIconUrl } from './sprites';
import { applyGame, LocalStorageJeonRepository, titleFor, type JeonOutcome, type JeonStats, type JeonStatsRepository } from './stats';
// 공용 UI(HUD·카드·버튼·게임 방법)는 연날리기 스타일시트를 그대로 쓴다 → 크기·디자인 통일
import '../kite/kite.css';
import './jeon-ui.css';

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
  /** 엄마 상태가 시작된 뒤 지난 시간·길이 (감시 남은 초) */
  momT: number;
  momDur: number;
  clock: number;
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
  fever: boolean;
}

const EMPTY_HUD: Hud = {
  timeLeft: GAME.DURATION,
  score: 0,
  suspicion: 0,
  gaugeHidden: false,
  countdown: 3,
  momState: 'cook',
  momLine: '',
  momT: 0,
  momDur: 0,
  clock: 0,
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
  fever: false,
};
const HUD_INTERVAL_MS = 50;

/**
 * 의심도에 따른 화면 가장자리 어둠 (0~1). 30 아래는 없음 → 100에서 가장 진하게.
 * 엄마가 지켜보는 중이면 조금 더.
 */
export function darkness(suspicion: number, watching: boolean): number {
  const base = Math.max(0, Math.min(1, (suspicion - 30) / 70));
  return Math.min(1, base * 0.8 + (watching ? 0.25 : 0));
}

/** 미션 칩: 전 종류 미션은 글자 대신 전 그림 */
function MissionChip({ m }: { m: NonNullable<Hud['mission']> }) {
  const d = m.def;
  const p = Math.min(m.progress, d.target);
  return (
    <span className={`jeon-chip-mission${m.done ? ' is-done' : ''}`} aria-label={`보너스 미션 ${d.label} ${p}/${d.target}`}>
      <em>미션</em>
      {m.done ? (
        <>완료! +{d.bonus}</>
      ) : d.kind === 'type' ? (
        <>
          <img className="jeon-ico" src={jeonIconUrl(d.type ?? 0)} alt="" />
          {p}/{d.target}
        </>
      ) : d.kind === 'distinct' ? (
        <>
          전 {d.target}종 {p}/{d.target}
        </>
      ) : d.kind === 'hot' ? (
        <>
          뜨거운 전 {p}/{d.target}
        </>
      ) : (
        <>
          안 들키고 {p}/{d.target}
        </>
      )}
    </span>
  );
}

/** 실패 원인 문구 */
function causeText(cause: Cause, eaten: number): string {
  if (!cause) return '';
  if (cause.kind === 'caught') return '엄마의 감시 중 발각!';
  return `먹은 전 ${eaten}/${GOAL.MIN_EAT}개`;
}

function resultTitle(o: JeonOutcome): string {
  if (o.cleared) return o.master ? '몰래 먹기 달인!' : '몰래 먹기 성공!';
  if (o.lastCause?.kind === 'tooFew') return '목표 미달!';
  return '엄마한테 딱 걸렸다!';
}

type HoldKey = 'eat' | 'left' | 'right';

export default function JeonGame({ onReturnToVillage, onGameEnd, statsRepository }: JeonGameProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef(createSim());
  const rendererRef = useRef<Renderer | null>(null);
  const pointersRef = useRef<Record<HoldKey, Set<number>>>({ eat: new Set(), left: new Set(), right: new Set() });
  const keysRef = useRef<Record<HoldKey, boolean>>({ eat: false, left: false, right: false });
  /** 이번 프레임까지 모인 호호 횟수 */
  const blowRef = useRef(0);
  const repo = useMemo(() => statsRepository ?? new LocalStorageJeonRepository(), [statsRepository]);
  const [stats, setStats] = useState<JeonStats>(() => repo.load());
  const onGameEndRef = useRef(onGameEnd);
  onGameEndRef.current = onGameEnd;
  const timersRef = useRef<number[]>([]);

  const [phase, setPhase] = useState<Phase>('idle');
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [outcome, setOutcome] = useState<JeonOutcome | null>(null);
  const [rank, setRank] = useState<RankInfo | 'loading' | null>(null);
  const [held, setHeld] = useState<Record<HoldKey, boolean>>({ eat: false, left: false, right: false });
  const [popups, setPopups] = useState<{ id: number; x: number; y: number; text: string; kind: 'score' | 'success' | 'penalty' | 'hot' | 'combo' | 'mission' }[]>([]);
  const [notice, setNoticeState] = useState<{ text: string; prio: number; tone: 'info' | 'warn' | 'fever' } | null>(null);
  const noticeRef = useRef<{ text: string; prio: number; until: number; lastText: string; lastAt: number }>({ text: '', prio: 0, until: 0, lastText: '', lastAt: -99 });
  const [settings, setSettings] = useState<KiteSettings>(() => loadSettings());
  const [howto, setHowto] = useState(false);
  /** 톱니바퀴 설정 창 (시작 화면에서도, 게임 중에도: 게임 중엔 일시정지) */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** 들켰을 때 빨간 화면 + 큰 느낌표 (매번 다시 재생되게 번호) */
  const [caughtFx, setCaughtFx] = useState(0);
  const goalAtRef = useRef<number | null>(null);

  useEffect(() => {
    jeonAudio.setEnabled(settings.sound);
    setVibrationEnabled(settings.vibration);
  }, [settings]);

  const changeSettings = useCallback((next: KiteSettings) => {
    setSettings(next);
    saveSettings(next);
    if (next.sound) jeonAudio.unlock();
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  }, []);
  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  /**
   * 안내 띠: 한 번에 하나, 차례대로. 더 중요한 안내(prio 3 경고 > 2 이벤트 > 1 안내)는 바로 끼어들고,
   * 같거나 덜 중요한 안내는 지금 것이 끝난 뒤에 이어서 (30초에 겹치는 안내가 휙휙 바뀌지 않게).
   * 같은 문구는 4초 안에 다시 띄우지 않는다.
   */
  const queueRef = useRef<{ text: string; prio: number; ms: number; tone: 'info' | 'warn' | 'fever' }[]>([]);
  const showNotice = useCallback(
    (text: string, prio: number, ms: number, tone: 'info' | 'warn' | 'fever') => {
      const n = noticeRef.current;
      const now = performance.now();
      Object.assign(n, { text, prio, until: now + ms, lastText: text, lastAt: now });
      setNoticeState({ text, prio, tone });
      later(() => {
        if (noticeRef.current.text !== text || performance.now() < noticeRef.current.until - 5) return;
        noticeRef.current.until = 0;
        const next = queueRef.current.shift();
        if (next) showNoticeRef.current(next.text, next.prio, next.ms, next.tone);
        else setNoticeState((cur) => (cur?.text === text ? null : cur));
      }, ms);
    },
    [later],
  );
  const showNoticeRef = useRef(showNotice);
  showNoticeRef.current = showNotice;
  const notify = useCallback(
    (text: string, prio: number, ms: number, tone: 'info' | 'warn' | 'fever' = 'info') => {
      const n = noticeRef.current;
      const now = performance.now();
      if (n.lastText === text && now - n.lastAt < 4000) return;
      if (n.until > now && prio <= n.prio) {
        if (!queueRef.current.some((q) => q.text === text)) queueRef.current.push({ text, prio, ms, tone });
        return;
      }
      showNotice(text, prio, ms, tone);
    },
    [showNotice],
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
    syncHeld();
  }, [syncHeld]);

  const pause = useCallback(() => {
    const sim = simRef.current;
    if (!isActivePhase(sim.phase) || sim.paused) return;
    sim.paused = true;
    releaseAllInput();
    jeonAudio.setPlaying(false);
    setPaused(true);
    setSettingsOpen(true);
  }, [releaseAllInput]);

  const resume = useCallback(() => {
    setSettingsOpen(false);
    if (!simRef.current.paused) return;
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
    setSettingsOpen(false);
    setOutcome(null);
    setRank(null);
    setPopups([]);
    setCaughtFx(0);
    goalAtRef.current = null;
    noticeRef.current = { text: '', prio: 0, until: 0, lastText: '', lastAt: -99 };
    queueRef.current = [];
    setNoticeState(null);
    setHud(EMPTY_HUD);
  }, [clearTimers, releaseAllInput]);

  const start = useCallback(() => {
    jeonAudio.unlock();
    startGame(simRef.current);
    resetTransient();
    setHowto(false);
    setPhase('countdown');
  }, [resetTransient]);

  const backToVillage = useCallback(() => {
    resetToIdle(simRef.current);
    resetTransient();
    setHowto(false);
    setPhase('idle');
    onReturnToVillage?.();
  }, [onReturnToVillage, resetTransient]);

  const goHome = useCallback(() => {
    resetToIdle(simRef.current);
    resetTransient();
    setPhase('idle');
  }, [resetTransient]);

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
          notify(`전 ${GOAL.MIN_EAT}개 이상 먹기!`, 1, 1800);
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
          pop(n >= 4 ? '점수 ×2!' : `${n}콤보!`, 'combo', kidAbove(0.06));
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
          jeonAudio.play('warn');
          vibrate(VIBRATION.FOCUS);
          break;
        case 'refill':
          jeonAudio.play('refill');
          if (sim.lastRefill && sim.lastRefill.count > 0) notify(`전 +${sim.lastRefill.count}개!`, 1, 1500);
          break;
        case 'focusClear':
          jeonAudio.play('success');
          vibrate(VIBRATION.SUCCESS);
          pop('휴~', 'success');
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
          setCaughtFx((n) => n + 1);
          if (!sim.gameOver) pop(sim.gaugeHidden ? '들켰다!' : `들켰다! +${SUSPICION.FOCUS_CAUGHT}`, 'penalty', kidAbove(0.15));
          break;
        case 'glanceSeen':
          jeonAudio.play('momLine');
          if (!sim.gaugeHidden) pop(`의심 +${SUSPICION.GLANCE_SEEN}`, 'penalty');
          break;
        case 'suspect':
          jeonAudio.play('warn');
          vibrate(VIBRATION.CAUGHT);
          break;
        case 'suspectClear':
          jeonAudio.play('success');
          pop('위기 탈출!', 'success');
          break;
        case 'momLine':
          jeonAudio.play('momLine');
          break;
        case 'gaugeHidden':
          jeonAudio.play('hide');
          notify('이제 엄마 표정을 봐!', 2, 1800);
          break;
        case 'refillTime':
          jeonAudio.play('refill');
          notify('전 부치는 중…', 2, 1800);
          break;
        case 'refillTimeDone': {
          jeonAudio.play('refill');
          const n = sim.lastRefill?.count ?? 0;
          notify(n > 0 ? `뜨거운 전 +${n}개!` : '뜨거워! 호호 불기', 2, 2000);
          break;
        }
        case 'hotBite':
          pop('앗 뜨거!', 'hot', kidAbove(0.04));
          break;
        case 'blow':
          jeonAudio.play('blow');
          r?.burst('blow', sim.kid.x);
          break;
        case 'cooled':
          pop('다 식었다!', 'success', kidAbove(0.04));
          break;
        case 'oppaWarn':
          notify(sim.oppa.dir > 0 ? `◀ ${OPPA.WARN_LINE}` : `${OPPA.WARN_LINE} ▶`, 3, OPPA.WARN * 1000, 'warn');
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
          pop(sim.gaugeHidden ? '고자질!' : `고자질! +${SUSPICION.OPPA_TATTLE}`, 'penalty', kidAbove(0.15));
          break;
        case 'missionDone':
          jeonAudio.play('mission');
          if (sim.mission) pop(`미션 완료! +${sim.mission.def.bonus}`, 'mission', kidAbove(0.1));
          break;
        case 'doorbell':
          jeonAudio.play('doorbell');
          notify('손님 왔다!', 3, 1800, 'fever');
          break;
        case 'feverStart':
          jeonAudio.play('fever');
          vibrate(VIBRATION.SUCCESS);
          notify('피버! 마음껏 먹어!', 3, 2200, 'fever');
          break;
        case 'busted':
          releaseAllInput();
          jeonAudio.play('caught');
          vibrate(VIBRATION.GAME_OVER);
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
            mission: m ? { def: m.def, progress: missionProgress(sim), done: m.done } : null,
          });
          repo.save(result.stats);
          setStats(result.stats);
          setOutcome(result);
          onGameEndRef.current?.(result);
          // 마을 랭킹 게시판(SV_RANK)에 기록 → 전체 순위 (마을 밖이면 순위 없음)
          setRank('loading');
          void submitJeonRank(sim.score).then((rr) => setRank((cur) => (cur === 'loading' ? rr : cur)));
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
      };
      blowRef.current = 0;
      const prevPhase = sim.phase;
      const before = sim.score;
      const events = stepSim(sim, dt, input);
      gainRef.current = sim.score - before - (events.includes('missionDone') && sim.mission ? sim.mission.def.bonus : 0);
      events.forEach((ev) => handleEventRef.current(ev, sim));
      const r = rendererRef.current;
      r?.draw(sim);

      if (sim.phase !== prevPhase) setPhase(sim.phase);
      if (now - lastHud >= HUD_INTERVAL_MS || sim.phase !== prevPhase) {
        lastHud = now;
        const mom = r?.momHeadFrac(sim) ?? { x: 0.5, y: 0.05 };
        const oppa = r?.oppaFrac(sim) ?? { x: 0.5, y: 0.6 };
        const kid = r?.kidFrac(sim) ?? { x: 0.5, y: 0.8 };
        setHud({
          timeLeft: GAME.DURATION - sim.elapsed,
          score: sim.score,
          suspicion: sim.suspicion,
          gaugeHidden: sim.gaugeHidden,
          countdown: Math.max(1, Math.ceil((COUNTDOWN_DURATION - sim.phaseTime) / (COUNTDOWN_DURATION / 3))),
          momState: sim.mom.state,
          momLine: sim.mom.line,
          momT: sim.mom.t,
          momDur: sim.mom.duration,
          clock: sim.clock,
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
          fever: isFever(sim),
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
  /** 호호 불기: 눌리는 순간 한 번 */
  const blowProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (simRef.current.paused) return;
      blowRef.current += 1;
    },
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
  const controlsLive = playing && !paused;
  const stunned = hud.stun > 0;
  const watching = playing && isFocus(hud.momState);
  const susp = Math.round(hud.suspicion);
  const gaugeColor = susp < SUSPICION.GREEN_BELOW ? 'green' : susp < SUSPICION.YELLOW_BELOW ? 'yellow' : 'red';
  const showGauge = phase === 'countdown' || phase === 'play' || phase === 'end';
  const goalDone = hud.eaten >= GOAL.MIN_EAT;
  const oppaTalking = playing && hud.oppaLine && (hud.oppa === 'spot' || hud.oppa === 'point' || (hud.oppa === 'walk' && hud.oppaLine === OPPA.MISS_LINE));
  const dark = playing && !hud.fever ? darkness(hud.suspicion, watching) : 0;
  const angry = (playing || phase === 'end') && hud.momState === 'angry';
  const suspecting = playing && (hud.momState === 'suspectTurn' || hud.momState === 'suspectWatch');
  /** 집중 감시 남은 초 (5 → 1) */
  const watchLeft = hud.momState === 'suspectTurn' ? SUSPECT.WATCH : Math.max(1, Math.ceil(hud.momDur - hud.momT));
  const busted = (phase === 'end' || phase === 'result') && outcome?.lastCause?.kind === 'caught';
  // 목표 달성: 잠깐 '목표 달성!' → 작은 체크
  if (goalDone && goalAtRef.current === null) goalAtRef.current = hud.clock;
  if (!goalDone) goalAtRef.current = null;
  const goalCheck = goalDone && goalAtRef.current !== null && hud.clock - goalAtRef.current > 2;
  // 엄마 말풍선 색: 의심 단계에 따라
  const lineTone =
    hud.momLine === SUSPECT.LINE || hud.momLine === SUSPECT.BUSTED_LINE || angry
      ? ' is-angry'
      : hud.momLine === MOM_LINES.HIGH_LINE
        ? ' is-orange'
        : hud.momLine === MOM_LINES.MID_LINE
          ? ' is-question'
          : '';
  // 평상시: 엄마가 콧노래 ♪~ (가끔)
  const humming = playing && !hud.fever && !hud.momLine && hud.momState === 'cook' && hud.suspicion < MOM_LINES.MID && hud.clock % 7 < 2;

  const onGear = () => {
    if (settingsOpen) resume();
    else if (isActivePhase(phase)) pause();
    else setSettingsOpen(true);
  };

  return (
    <div className="kite-root jeon-root" onContextMenu={(e) => e.preventDefault()}>
      <header className="kite-hud jeon-hud">
        <h1 className="kite-title">전 훔쳐먹기</h1>
        <dl className="kite-scores">
          <div className={hud.fever ? 'is-fever' : playing && hud.timeLeft <= 10 ? 'is-hurry' : ''}>
            <dt>{hud.fever ? '피버 타임' : '남은 시간'}</dt>
            <dd>{formatClock(hud.timeLeft)}</dd>
          </div>
          <div>
            <dt>점수</dt>
            <dd key={hud.score}>{hud.score}</dd>
          </div>
        </dl>
        {/* 오른쪽 위 톱니바퀴: 연날리기와 같은 버튼·설정 창 (게임 중이면 멈춘다) */}
        <GearButton onClick={onGear} disabled={phase === 'end' || phase === 'result'} />
      </header>

      {showGauge && (
        <div className="jeon-strip">
          <div className={`jeon-gauge${hud.gaugeHidden ? ' is-hidden' : ''}`} aria-label={hud.gaugeHidden ? '의심도: 알 수 없음' : `의심도 ${susp}`}>
            <span className="jeon-gauge__label">의심도</span>
            <div className="jeon-gauge__track">
              {hud.gaugeHidden ? <span className="jeon-gauge__mystery">???</span> : <div className={`jeon-gauge__fill is-${gaugeColor}`} style={{ width: `${susp}%` }} />}
            </div>
          </div>
          <div className="jeon-subhud">
            <span className={`jeon-chip-goal${goalDone ? ' is-done' : ''}${goalCheck ? ' is-check' : ''}`} aria-label={goalDone ? '목표 달성' : `목표 ${hud.eaten}/${GOAL.MIN_EAT}`}>
              {goalCheck ? '✓' : goalDone ? '목표 달성!' : `목표 ${hud.eaten}/${GOAL.MIN_EAT}`}
            </span>
            {hud.mission && <MissionChip m={hud.mission} />}
          </div>
        </div>
      )}

      <div className={`kite-stage${hud.fever && playing ? ' is-fever' : ''}`} ref={stageRef}>
        <canvas ref={canvasRef} className="kite-canvas" aria-label="눈꽃마을 전 부치기 마당에서 돼지 엄마가 긴 나무젓가락으로 전을 부치고, 내 캐릭터가 소쿠리 앞에서 몰래 전을 먹는 장면" />
        {/* 의심할수록 가장자리가 검게 */}
        <div className="jeon-dark" style={{ opacity: dark }} aria-hidden />
        {/* 들켰을 때: 빨간 가장자리 */}
        {caughtFx > 0 && !busted && <div key={`r${caughtFx}`} className="jeon-red" aria-hidden />}
        {stunned && playing && <div className="jeon-red is-stay" aria-hidden />}
        {/* 집중 감시 중 탈락: 화면 전체가 빨갛게 (일반 발각과 구분) */}
        {busted && <div className="jeon-red is-bust" aria-hidden />}

        {suspecting ? (
          <div className="jeon-notice is-warn is-watch" role="status">
            감시 중! <b>먹지 마!</b> <span className="jeon-watch-sec">{watchLeft}초</span>
          </div>
        ) : (
          notice && (
            <div className={`jeon-notice is-${notice.tone}`} role="status">
              <NoticeText text={notice.text} />
            </div>
          )
        )}

        {(angry || suspecting) && hud.momX < 0.9 && (
          <div key={`x${caughtFx}`} className="jeon-bang" style={{ left: `${hud.momX * 100}%`, top: `${hud.momY * 100}%` }} aria-hidden />
        )}

        {(playing || phase === 'end') && hud.momLine && hud.momX < 0.9 && hud.momState !== 'happy' && (
          <div className={`jeon-scold${lineTone}${phase === 'end' ? ' is-busted' : ''}`} style={{ left: `${hud.momX * 100}%`, top: `${hud.momY * 100}%` }}>
            {hud.momLine}
          </div>
        )}
        {humming && hud.momX < 0.9 && (
          <div className="jeon-scold is-hum" style={{ left: `${hud.momX * 100}%`, top: `${hud.momY * 100}%` }} aria-hidden>
            ♪~
          </div>
        )}

        {oppaTalking && (
          <div className="jeon-scold jeon-scold--oppa" style={{ left: `${Math.min(80, Math.max(20, hud.oppaX * 100))}%`, top: `${(hud.oppaY - 0.05) * 100}%` }}>
            {hud.oppaLine}
          </div>
        )}

        {stunned && playing && (
          <div className="jeon-freeze" style={{ left: `${Math.min(80, Math.max(20, hud.kidX * 100))}%`, top: `${(hud.kidY - 0.05) * 100}%` }}>
            꼼짝 마! <b>{Math.ceil(hud.stun)}초</b>
          </div>
        )}

        {popups.map((p) => (
          <div key={p.id} className={`jeon-plus jeon-plus--${p.kind}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
            {p.text}
          </div>
        ))}

        {phase === 'countdown' && (
          <div className="center-pop">
            <span className="center-pop__num" key={hud.countdown}>
              {hud.countdown}
            </span>
          </div>
        )}
        {phase === 'end' && outcome && (
          <div className={`banner${outcome.cleared ? ' banner--clear' : ''}${busted ? ' banner--bust' : ''}`}>
            {outcome.cleared ? (outcome.master ? '몰래 먹기 달인!' : '성공!') : outcome.lastCause?.kind === 'tooFew' ? '목표 미달!' : '딱 걸렸다!'}
          </div>
        )}
        {/* 달인 엔딩: 엄마가 화난 얼굴로 돌아왔다가 1초 뒤 따뜻하게 한마디 */}
        {phase === 'end' && outcome?.master && hud.momState === 'happy' && hud.momT > 1 && <div className="jeon-master-say">{MOM_LINES.MASTER_LINE}</div>}

        {phase === 'idle' && !howto && !settingsOpen && (
          <div className="overlay">
            <div className="v-card start-card">
              <p className="card-eyebrow">눈꽃마을 · 전 부치기</p>
              <h2 className="card-title">전 훔쳐먹기</h2>
              <p className="card-text">엄마 몰래 전 {GOAL.MIN_EAT}개 이상 먹기!</p>
              {stats.playCount > 0 && (
                <p className="card-stats">
                  최고 {stats.best}점 · {titleFor(stats.best).name}
                </p>
              )}
              <div className="card-actions card-actions--row start-actions">
                <button type="button" className="v-btn" onClick={() => setHowto(true)}>
                  게임 방법
                </button>
                <button type="button" className="v-btn v-btn--main" onClick={start}>
                  게임 시작
                </button>
              </div>
            </div>
          </div>
        )}

        {howto && <HowTo onClose={() => setHowto(false)} onStart={start} />}

        {phase === 'result' && outcome && <JeonResult outcome={outcome} rank={rank} onRetry={start} onHome={goHome} onVillage={backToVillage} />}

        {settingsOpen && (
          <SettingsPanel
            settings={settings}
            onChange={changeSettings}
            onResume={resume}
            onHome={paused ? goHome : undefined}
            onVillage={backToVillage}
          />
        )}
      </div>

      <footer className={`kite-controls jeon-controls${controlsLive ? '' : ' is-idle'}`}>
        <div className="jeon-actions">
          {controlsLive && hud.hot && (
            <button type="button" className="v-btn jeon-act jeon-act--blow" aria-label="호호 불기 (여러 번 누르기)" {...blowProps}>
              호호 불기
            </button>
          )}
        </div>
        <button type="button" className={`v-btn jeon-move${held.left ? ' is-held' : ''}`} aria-label="왼쪽으로 이동 (누르고 있기)" disabled={!controlsLive || stunned} {...holdProps('left')}>
          ◀
        </button>
        <div className={`tap-wrap jeon-eat-wrap${held.eat && !stunned ? ' is-pressed' : ''}${controlsLive && !stunned ? '' : ' is-idle'}`}>
          <button type="button" className="tap-btn" aria-label="전 먹기 (누르고 있기)" {...holdProps('eat')}>
            <span className="tap-face">
              <SanjeokIcon />
              <span className="tap-sub">{stunned && playing ? '꼼짝 마!' : playing ? (held.eat ? '냠냠…' : '꾹 누르기') : phase === 'countdown' ? '준비' : ''}</span>
            </span>
          </button>
        </div>
        <button type="button" className={`v-btn jeon-move${held.right ? ' is-held' : ''}`} aria-label="오른쪽으로 이동 (누르고 있기)" disabled={!controlsLive || stunned} {...holdProps('right')}>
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

/** 안내 띠 글자: 오빠 등장 화살표(◀ ▶)는 크게 */
function NoticeText({ text }: { text: string }) {
  const parts = text.split(/([◀▶])/);
  return (
    <>
      {parts.map((p, i) =>
        p === '◀' || p === '▶' ? (
          <span key={i} className="jeon-arrow" aria-hidden>
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function JeonResult({ outcome, rank, onRetry, onHome, onVillage }: { outcome: JeonOutcome; rank: RankInfo | 'loading' | null; onRetry: () => void; onHome: () => void; onVillage: () => void }) {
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
                background: ['#c8574f', '#f2d27a', '#5d7bb0', '#9fd0a3', '#f6f1e7'][i % 5],
                width: i % 3 === 0 ? 8 : 6,
                height: i % 3 === 0 ? 8 : 6,
              }}
            />
          ))}
        </div>
      )}
      <div className={`v-card result-card jeon-result${isNewBest ? ' is-best' : ''}${master ? ' is-master' : ''}${!cleared ? ' is-fail' : ''}`}>
        {/* 1. 제목 */}
        <h2 className="card-title">{resultTitle(outcome)}</h2>
        {/* 2. 최종 점수 (가장 크게) */}
        <p className="jeon-score" aria-label={`점수 ${score}점`}>
          <span>점수</span>
          <b>{score}</b>
          <span>점</span>
        </p>
        {/* 3. 칭호 */}
        <div className="title-badge">
          <b>{title.name}</b>
        </div>
        {/* 4. 신기록 · 전체 순위 */}
        {(isNewBest || rank !== null) && (
          <div className="jeon-rank-row" aria-live="polite">
            {isNewBest && <span className="new-best">신기록!</span>}
            {rank !== null && (
              <span className="jeon-rank">
                {rank === 'loading' ? (
                  '순위 확인 중…'
                ) : (
                  <>
                    {rank.loggedIn ? '' : '이 기록이면 '}
                    {rank.total}명 중 <b>{rank.rank}위</b>
                  </>
                )}
              </span>
            )}
          </div>
        )}
        {rank !== null && rank !== 'loading' && !rank.loggedIn && <p className="jeon-rank-note">로그인하면 마을 랭킹 게시판에 올라가요</p>}
        {/* 5. 엄마 엔딩 대사 또는 실패 이유 */}
        {master && <p className="jeon-master">엄마: “{MOM_LINES.MASTER_LINE}”</p>}
        {!cleared && <p className="jeon-cause">{causeText(lastCause, eaten)}</p>}
        {/* 6. 먹은 전 · 최고 · 콤보 */}
        <div className="jeon-mini">
          <span>
            먹은 전 <b>{eaten}개</b>
          </span>
          <span>
            최고 <b>{stats.best}점</b>
          </span>
          <span>{maxCombo > 1 ? <>최고 <b>{maxCombo}콤보</b></> : '-'}</span>
        </div>
        {/* 7. 보너스 미션 */}
        {mission && (
          <p className={`jeon-mission-line${mission.done ? ' is-done' : ''}`}>
            {mission.def.kind === 'type' && <img className="jeon-ico" src={jeonIconUrl(mission.def.type ?? 0)} alt={mission.def.label} />}
            {mission.done ? `미션 완료! +${mission.def.bonus}` : `미션 ${Math.min(mission.progress, mission.def.target)}/${mission.def.target}`}
          </p>
        )}
        {/* 8. 종류별 먹은 전 */}
        <ul className="jeon-bytype" aria-label="종류별 먹은 전">
          {JEON_TYPES.map((t, i) => (
            <li key={t.id} title={t.name}>
              <img className="jeon-ico" src={jeonIconUrl(i)} alt={t.name} />
              <b>{byType[i]}</b>
            </li>
          ))}
        </ul>
        {/* 9. 다음 칭호 */}
        <p className="next-title">
          {next ? (
            <>
              <b>{next.title.name}</b>까지 {next.remaining}점
            </>
          ) : (
            '최고 칭호 달성!'
          )}
        </p>
        {/* 10. 버튼 */}
        <div className="card-actions">
          <button type="button" className="v-btn v-btn--main" onClick={onRetry}>
            재도전
          </button>
          <div className="card-actions--row">
            <button type="button" className="v-btn" onClick={onHome}>
              처음으로
            </button>
            <button type="button" className="v-btn" onClick={onVillage}>
              마을로
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
