import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { jesaAudio } from './audio';
import { DAD, ENDING, FOCUS, FOODS, FOOD_ORDER, GAME, REFILL, VIBRATION, ZONE_NAME, type FoodType } from './config';
import { PLATES } from './map';
import { createSim, focusLeft, formatClock, isActivePhase, resetToIdle, startGame, stepSim, type MomMode, type Phase, type Sim, type SimEvent, type Speaker } from './logic';
import { Renderer, suspicionColor } from './render';
import {
  applyGame,
  loadSettings,
  LocalStorageJesaRepository,
  saveSettings,
  setVibration,
  titleFor,
  vibrate,
  type JesaOutcome,
  type JesaSettings,
  type JesaStats,
  type JesaStatsRepository,
} from './stats';
import Joystick, { type StickValue } from './ui/Joystick';
import './jesa.css';

export interface JesaGameProps {
  /** '한옥마을로 돌아가기' 버튼 */
  onReturnToVillage?: () => void;
  /** 한 판이 끝나 기록이 확정될 때 */
  onGameEnd?: (outcome: JesaOutcome) => void;
  /** 기록 저장 방식. 기본은 localStorage */
  statsRepository?: JesaStatsRepository;
}

interface Hud {
  timeLeft: number;
  score: number;
  scoreHidden: boolean;
  suspicion: number;
  countdown: number;
  momMode: MomMode;
  focusLeft: number;
  line: { text: string; angry: boolean; who: Speaker } | null;
  /** 히든 엔딩 마지막 문구 */
  fade: boolean;
  momX: number;
  momY: number;
  canEat: boolean;
  eatingFood: string | null;
  refills: number;
}

const EMPTY_HUD: Hud = {
  timeLeft: GAME.DURATION,
  score: 0,
  scoreHidden: false,
  suspicion: 0,
  countdown: 3,
  momMode: 'cook',
  focusLeft: 0,
  line: null,
  fade: false,
  momX: 0.5,
  momY: 0.1,
  canEat: false,
  eatingFood: null,
  refills: 0,
};
const HUD_INTERVAL_MS = 50;

type Popup = { id: number; x: number; y: number; text: string; kind: 'score' | 'good' | 'bad' };

export default function JesaGame({ onReturnToVillage, onGameEnd, statsRepository }: JesaGameProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<Sim>(createSim());
  const rendererRef = useRef<Renderer | null>(null);
  const stickRef = useRef<StickValue>({ x: 0, y: 0 });
  const eatPointers = useRef(new Set<number>());
  const keys = useRef({ up: false, down: false, left: false, right: false, eat: false });
  const repo = useMemo(() => statsRepository ?? new LocalStorageJesaRepository(), [statsRepository]);
  const [stats, setStats] = useState<JesaStats>(() => repo.load());
  const onGameEndRef = useRef(onGameEnd);
  onGameEndRef.current = onGameEnd;

  const [phase, setPhase] = useState<Phase>('idle');
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [outcome, setOutcome] = useState<JesaOutcome | null>(null);
  const [eatHeld, setEatHeld] = useState(false);
  const [popups, setPopups] = useState<Popup[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [settings, setSettings] = useState<JesaSettings>(() => loadSettings());
  const timers = useRef<number[]>([]);

  useEffect(() => {
    jesaAudio.setEnabled(settings.sound);
    setVibration(settings.vibration);
  }, [settings]);
  const changeSettings = useCallback((next: JesaSettings) => {
    setSettings(next);
    saveSettings(next);
    if (next.sound) jesaAudio.unlock();
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  const isEatHeld = () => eatPointers.current.size > 0 || keys.current.eat;
  const syncEat = useCallback(() => setEatHeld(eatPointers.current.size > 0 || keys.current.eat), []);

  /** 일시정지·재시작·종료 때 눌린 입력을 모두 푼다 (버튼이 눌린 채 남지 않게) */
  const releaseAllInput = useCallback(() => {
    eatPointers.current.clear();
    keys.current = { up: false, down: false, left: false, right: false, eat: false };
    stickRef.current = { x: 0, y: 0 };
    syncEat();
  }, [syncEat]);

  const pause = useCallback(() => {
    const sim = simRef.current;
    if (!isActivePhase(sim.phase) || sim.paused) return;
    sim.paused = true;
    releaseAllInput();
    jesaAudio.setPlaying(false);
    setPaused(true);
  }, [releaseAllInput]);

  const resume = useCallback(() => {
    simRef.current.paused = false;
    releaseAllInput();
    if (simRef.current.phase === 'play') jesaAudio.setPlaying(true);
    setPaused(false);
  }, [releaseAllInput]);

  const resetTransient = useCallback(() => {
    clearTimers();
    releaseAllInput();
    jesaAudio.setPlaying(false);
    setPaused(false);
    setOutcome(null);
    setPopups([]);
    setNotice(null);
    setHud(EMPTY_HUD);
  }, [clearTimers, releaseAllInput]);

  const start = useCallback(() => {
    jesaAudio.unlock();
    startGame(simRef.current);
    resetTransient();
    setPhase('countdown');
  }, [resetTransient]);

  const backToVillage = useCallback(() => {
    resetToIdle(simRef.current);
    resetTransient();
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
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__jesa = { sim: simRef.current, renderer, simRef };
    const fit = () => renderer.resize(stage.clientWidth, stage.clientHeight);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  // ───────── 이벤트 → 소리·진동·연출 ─────────
  const popupId = useRef(0);
  const flash = useCallback(
    (text: string, ms = 2200) => {
      setNotice(text);
      later(() => setNotice((n) => (n === text ? null : n)), ms);
    },
    [later],
  );
  const handleEvent = useCallback(
    (ev: SimEvent, sim: Sim) => {
      const r = rendererRef.current;
      const pop = (text: string, kind: Popup['kind'], at?: { x: number; y: number }) => {
        const id = ++popupId.current;
        const pos = at ?? r?.playerFrac(sim) ?? { x: 0.5, y: 0.8 };
        setPopups((p) => [...p.slice(-4), { id, ...pos, text, kind }]);
        later(() => setPopups((p) => p.filter((q) => q.id !== id)), 950);
      };
      switch (ev.type) {
        case 'countdownTick':
          jesaAudio.play('tick');
          break;
        case 'start':
          jesaAudio.play('start');
          jesaAudio.setPlaying(true);
          break;
        case 'clockTick':
          jesaAudio.play('clock');
          break;
        case 'flip':
          jesaAudio.play('flip');
          break;
        case 'bite': {
          const spec = FOODS[ev.food];
          jesaAudio.play(spec.sound);
          vibrate(VIBRATION.EAT);
          const plate = sim.plates[ev.plate].def;
          r?.burst(spec.hot ? 'hot' : 'bite', plate.x, plate.y, ev.food);
          if (spec.hot) jesaAudio.play('hot');
          // 후반 1분은 획득 점수도 숨긴다
          if (!sim.scoreHidden) pop(`+${ev.score}`, 'score');
          break;
        }
        case 'telegraph':
          jesaAudio.play('telegraph');
          break;
        case 'watch':
          jesaAudio.play('watch');
          break;
        case 'warn':
          jesaAudio.play('warn');
          vibrate(VIBRATION.WARN);
          break;
        case 'refillStart':
          jesaAudio.play('step');
          flash('엄마가 전을 채우러 일어났어요! 상 근처를 벗어나요');
          break;
        case 'patrolStart':
          jesaAudio.play('step');
          flash('엄마가 상 주변을 살피러 일어났어요!');
          break;
        case 'spotted':
          jesaAudio.play('warn');
          vibrate(VIBRATION.WARN);
          break;
        case 'dadEnter':
          jesaAudio.play('step');
          flash('아빠가 과일을 깎으러 들어왔어요! 다 깎으면 채우러 와요');
          break;
        case 'fruitPlace': {
          jesaAudio.play('refill');
          const p = sim.plates[ev.plate]?.def;
          if (p) r?.burst('place', p.x, p.y);
          break;
        }
        case 'happyStart':
          releaseAllInput();
          setNotice(null);
          jesaAudio.setPlaying(false);
          jesaAudio.play('surprise');
          vibrate(VIBRATION.WARN);
          break;
        case 'happyTurn':
          jesaAudio.play('happy');
          break;
        case 'refillPlace': {
          jesaAudio.play('refill');
          const p = sim.plates[ev.plate]?.def;
          if (p) r?.burst('place', p.x, p.y);
          break;
        }
        case 'depleted':
          jesaAudio.play('warn');
          break;
        case 'focusStart':
          jesaAudio.play('focusStart');
          vibrate(VIBRATION.FOCUS);
          break;
        case 'focusEnd':
          jesaAudio.play('focusEnd');
          pop('버텼다!', 'good', r?.playerFrac(sim));
          break;
        case 'hideScore':
          jesaAudio.play('hide');
          flash('이제부터 점수는 비밀! 끝나면 공개돼요', 2600);
          break;
        case 'busted':
          releaseAllInput();
          jesaAudio.play('busted');
          vibrate(VIBRATION.BUSTED);
          r?.burst('busted', sim.player.x, sim.player.y - 16);
          break;
        case 'timeUp':
          releaseAllInput();
          jesaAudio.play('timeUp');
          break;
        case 'end': {
          jesaAudio.setPlaying(false);
          const result = applyGame(repo.load(), {
            score: sim.score,
            eaten: sim.eaten,
            byType: { ...sim.byType },
            focusCount: sim.focusCount,
            survival: sim.survival,
            endReason: sim.endReason ?? 'time',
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
              jesaAudio.play('newBest');
            }
            return o;
          });
          break;
        default:
          break;
      }
    },
    [repo, later, releaseAllInput, flash],
  );
  const handleEventRef = useRef(handleEvent);
  handleEventRef.current = handleEvent;

  // ───────── 게임 루프 (requestAnimationFrame + delta time) ─────────
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastHud = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const sim = simRef.current;
      const dt = (now - last) / 1000;
      last = now;
      const k = keys.current;
      let mx = (k.right ? 1 : 0) - (k.left ? 1 : 0);
      let my = (k.down ? 1 : 0) - (k.up ? 1 : 0);
      if (mx || my) {
        const l = Math.hypot(mx, my);
        mx /= l;
        my /= l;
      } else {
        mx = stickRef.current.x;
        my = stickRef.current.y;
      }
      const prevPhase = sim.phase;
      const events = stepSim(sim, dt, { mx, my, eat: isEatHeld() });
      events.forEach((ev) => handleEventRef.current(ev, sim));
      jesaAudio.setSizzle(sim.phase === 'play' && sim.mom.posture === 'sit' && sim.mom.mode !== 'focus');
      const r = rendererRef.current;
      r?.draw(sim, now);

      if (sim.phase !== prevPhase) setPhase(sim.phase);
      if (now - lastHud >= HUD_INTERVAL_MS || sim.phase !== prevPhase) {
        lastHud = now;
        const head = (sim.line ? r?.speakerFrac(sim, sim.line.who) : r?.momHeadFrac(sim)) ?? { x: 0.5, y: 0.1 };
        const plate = sim.player.eatPlate >= 0 ? sim.plates[sim.player.eatPlate] : null;
        setHud({
          timeLeft: GAME.DURATION - sim.elapsed,
          score: sim.score,
          scoreHidden: sim.scoreHidden,
          suspicion: sim.suspicion,
          countdown: Math.max(1, Math.ceil((GAME.COUNTDOWN - sim.phaseT) / (GAME.COUNTDOWN / 3))),
          momMode: sim.mom.mode,
          focusLeft: focusLeft(sim),
          line: sim.line ? { text: sim.line.text, angry: sim.line.angry, who: sim.line.who } : null,
          fade: sim.ending?.stage === 'fade',
          momX: head.x,
          momY: head.y,
          canEat: sim.target >= 0,
          eatingFood: plate ? FOODS[plate.def.food].name : null,
          refills: sim.refillIdx,
        });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ───────── 탭 비활성화 시 자동 일시정지 + 입력 풀기 ─────────
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      jesaAudio.setHidden(hidden);
      if (hidden) pause();
    };
    const onBlur = () => {
      releaseAllInput();
      pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', onBlur);
    };
  }, [pause, releaseAllInput]);

  // ───────── 먹기 버튼: 꾹 누르는 동안 (포인터마다 따로 — 조이스틱과 동시에) ─────────
  const onEatDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    jesaAudio.unlock();
    if (simRef.current.paused) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* up/cancel로 정리 */
    }
    eatPointers.current.add(e.pointerId);
    syncEat();
  };
  const onEatEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    eatPointers.current.delete(e.pointerId);
    syncEat();
  };

  // ───────── 키보드: 방향키/WASD 이동, 스페이스 먹기, P·Esc 일시정지 ─────────
  useEffect(() => {
    type K = keyof typeof keys.current;
    const keyOf = (k: string): K | null => {
      switch (k) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          return 'up';
        case 'ArrowDown':
        case 's':
        case 'S':
          return 'down';
        case 'ArrowLeft':
        case 'a':
        case 'A':
          return 'left';
        case 'ArrowRight':
        case 'd':
        case 'D':
          return 'right';
        case ' ':
          return 'eat';
        default:
          return null;
      }
    };
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (simRef.current.paused) resume();
        else pause();
        return;
      }
      const key = keyOf(e.key);
      if (!key) return;
      const ph = simRef.current.phase;
      if (ph !== 'play' && ph !== 'countdown') return;
      e.preventDefault();
      if (simRef.current.paused) return;
      jesaAudio.unlock();
      keys.current[key] = true;
      if (key === 'eat') syncEat();
    };
    const up = (e: KeyboardEvent) => {
      const key = keyOf(e.key);
      if (!key) return;
      keys.current[key] = false;
      if (key === 'eat') syncEat();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [pause, resume, syncEat]);

  // ───────── 화면 ─────────
  const playing = phase === 'play';
  const ending = phase === 'ending';
  const controlsLive = playing && !paused;
  const focus = playing && hud.momMode === 'focus';
  const susp = Math.round(hud.suspicion);
  const timeClass = playing && hud.timeLeft <= 5 ? ' is-last5' : playing && hud.timeLeft <= 10 ? ' is-last10' : '';
  const showGauge = phase === 'countdown' || phase === 'play' || phase === 'end' || ending;
  const eatLabel = focus ? '참아!' : hud.canEat ? '먹기' : '먹기';
  const eatSub = !playing ? (phase === 'countdown' ? '준비' : '') : focus ? '먹으면 들켜요' : hud.canEat ? (eatHeld ? '냠냠…' : '꾹 누르기') : '접시 가까이';

  return (
    <div className="jesa-root" onContextMenu={(e) => e.preventDefault()}>
      <header className="jesa-hud">
        <button type="button" className="j-btn j-btn--icon" aria-label={paused ? '계속하기' : '일시정지'} onClick={() => (paused ? resume() : pause())} disabled={!isActivePhase(phase)}>
          {paused ? '▶' : 'Ⅱ'}
        </button>
        <div className="jesa-time" aria-label="남은 시간">
          <span className="jesa-hud__label">남은 시간</span>
          <span className={`jesa-time__value${timeClass}`}>{formatClock(hud.timeLeft)}</span>
        </div>
        <div className="jesa-score" aria-label={hud.scoreHidden && phase !== 'result' ? '점수 비공개' : `점수 ${hud.score}점`}>
          <span className="jesa-hud__label">점수</span>
          {hud.scoreHidden && phase !== 'result' ? <b className="is-secret">???</b> : <b key={hud.score}>{hud.score}</b>}
        </div>
        <button
          type="button"
          className="j-btn j-btn--icon"
          aria-label={settings.sound ? '소리 끄기' : '소리 켜기'}
          aria-pressed={!settings.sound}
          onClick={() => changeSettings({ ...settings, sound: !settings.sound })}
        >
          {settings.sound ? '♪' : '×'}
        </button>
      </header>

      {showGauge && (
        <div className={`jesa-gauge${focus ? ' is-focus' : ''}`} aria-label={`엄마의 의심도 ${susp}`}>
          <span className="jesa-gauge__label">엄마의 의심</span>
          <div className="jesa-gauge__track">
            <div className={`jesa-gauge__fill is-${suspicionColor(susp)}`} style={{ width: `${focus ? 100 : susp}%` }} />
          </div>
          <span className="jesa-gauge__value">{focus ? '!!' : susp}</span>
        </div>
      )}

      <div className={`jesa-stage${focus ? ' is-focus' : ''}`} ref={stageRef}>
        <canvas ref={canvasRef} className="jesa-canvas" aria-label="엄마가 전을 부치고, 가운데 큰 제사상에 음식이 차려진 방을 위에서 내려다본 장면" />
        <div className="jesa-vignette" style={{ opacity: playing ? Math.max(0, (hud.suspicion - 40) / 60) : 0 }} aria-hidden />

        {focus && (
          <div className="jesa-focus" role="status">
            <b>집중 감시!</b>
            <span className="jesa-focus__count">{Math.ceil(hud.focusLeft)}</span>
            <small>아무것도 먹지 말고 버티세요</small>
          </div>
        )}

        {notice && !focus && (
          <div className="jesa-notice" role="status">
            {notice}
          </div>
        )}

        {(playing || ending || phase === 'end') && hud.line && (
          <div
            key={hud.line.text}
            className={`jesa-line jesa-line--${hud.line.who}${hud.line.angry ? ' is-angry' : ''}`}
            style={{ left: `${Math.min(82, Math.max(18, hud.momX * 100))}%`, top: `${hud.momY * 100}%` }}
          >
            {hud.line.who === 'dad' && <span className="jesa-line__who">아빠</span>}
            {hud.line.who === 'mom' && ending && <span className="jesa-line__who">엄마</span>}
            {hud.line.text}
          </div>
        )}

        {ending && hud.fade && (
          <div className="jesa-fade" role="status">
            <p>{ENDING.FINAL_TEXT}</p>
          </div>
        )}

        {popups.map((p) => (
          <div key={p.id} className={`jesa-plus jesa-plus--${p.kind}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
            {p.text}
          </div>
        ))}

        {phase === 'countdown' && (
          <div className="jesa-pop" key={hud.countdown}>
            {hud.countdown}
          </div>
        )}
        {phase === 'end' && outcome && (
          <div className={`jesa-banner${outcome.endReason === 'time' ? ' is-clear' : ''}`}>{outcome.endReason === 'time' ? '그만! 시간 끝!' : '딱 걸렸다!'}</div>
        )}

        {phase === 'idle' && (
          <div className="jesa-overlay">
            <div className="j-card">
              <p className="j-eyebrow">설맞이 한옥마을</p>
              <h2 className="j-title">제사상 훔쳐 먹기</h2>
              <div className="jesa-intro">
                <p>엄마가 전을 부치는 동안 제사상 음식을 몰래 먹어요! 시간은 {GAME.DURATION}초.</p>
                <p>
                  엄마의 <b>부채꼴 시야</b>를 피해 다니세요. 찬장·반닫이 같은 수납장과 병풍 뒤는 가려지지만, 제사상·소반 같은 낮은 가구 너머는 다 보여요. 서 있는 엄마는 <b>바로 옆 인기척</b>(점선 원)도 느껴요.
                </p>
                <p>
                  점수는 음식이 놓인 <b>방향</b>에 따라 달라요: 북(엄마 쪽 위) &gt; 동(왼쪽) &gt; 남(아래) &gt; 서(오른쪽).
                </p>
                <p>
                  <b>반짝이는 놋그릇</b> 음식만 먹을 수 있어요. 나무 제기·뚜껑 덮은 탕은 차례 음식이라 손대면 안 돼요.
                </p>
                <p>
                  시야 안에서 먹거나 씹으면 <b>의심</b>이 빨리 올라요. 엄마가 <b>일어나 돌아다닐 땐</b> 상 근처(붉은 점선)에 서 있기만 해도 들켜요 — 얼른 벗어나세요!
                </p>
                <p>
                  의심이 100이 되면 <b>10초 집중 감시</b> — 그동안 하나라도 먹으려 하면 끝!
                </p>
                <p>
                  {REFILL.TIMES[0]}초마다 엄마가 전을 들고 와서 채우고, 틈틈이 상 주변을 둘러봐요. {DAD.ENTER_AT}초부터는 <b>아빠</b>가 들어와 과일을 깎은 뒤 한 번 채우러 와요(파란 시야). 그때부터 점수는 비밀!
                </p>
              </div>
              <ul className="jesa-menu">
                {FOOD_ORDER.map((f) => (
                  <li key={f}>
                    <span className={`jesa-chip jesa-chip--${f}`} aria-hidden />
                    <span>{FOODS[f].name}</span>
                    <small>
                      {foodScores(f)}점 · {FOODS[f].eatTime}초
                    </small>
                  </li>
                ))}
              </ul>
              <p className="jesa-keys">
                왼쪽 조이스틱 = 이동 · 오른쪽 먹기 버튼 꾹
                <br />
                PC: 방향키/WASD 이동 · 스페이스 먹기 · P 일시정지
              </p>
              {stats.playCount > 0 && (
                <p className="jesa-best">
                  최고 {stats.best}점 · {titleFor(stats.best).name}
                </p>
              )}
              <Toggles settings={settings} onChange={changeSettings} />
              <div className="j-actions">
                <button type="button" className="j-btn j-btn--main" onClick={start}>
                  게임 시작
                </button>
                <button type="button" className="j-btn" onClick={backToVillage}>
                  한옥마을로 돌아가기
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'result' && outcome && <Result outcome={outcome} onRetry={start} onVillage={backToVillage} />}

        {paused && (
          <div className="jesa-overlay">
            <div className="j-card">
              <h2 className="j-title">잠시 멈춤</h2>
              <p className="jesa-intro">남은 시간과 의심도도 함께 멈춰 있어요.</p>
              <Toggles settings={settings} onChange={changeSettings} />
              <div className="j-actions">
                <button type="button" className="j-btn j-btn--main" onClick={resume}>
                  계속하기
                </button>
                <button type="button" className="j-btn" onClick={start}>
                  처음부터
                </button>
                <button type="button" className="j-btn" onClick={backToVillage}>
                  한옥마을로 돌아가기
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <footer className={`jesa-controls${controlsLive ? '' : ' is-idle'}${ending || (phase === 'result' && outcome?.endReason === 'happy') ? ' is-hidden' : ''}`} aria-hidden={ending || undefined}>
        <Joystick valueRef={stickRef} disabled={!controlsLive} onTouch={() => jesaAudio.unlock()} />
        <div className="jesa-controls__mid" aria-hidden>
          {playing && hud.eatingFood ? hud.eatingFood : ''}
        </div>
        <button
          type="button"
          className={`jesa-eat${eatHeld ? ' is-pressed' : ''}${controlsLive && hud.canEat ? '' : ' is-off'}${focus ? ' is-focus' : ''}`}
          aria-label="먹기 (누르고 있기)"
          aria-disabled={!(controlsLive && hud.canEat)}
          onPointerDown={onEatDown}
          onPointerUp={onEatEnd}
          onPointerCancel={onEatEnd}
          onLostPointerCapture={onEatEnd}
        >
          <span className="jesa-eat__label">{eatLabel}</span>
          <span className="jesa-eat__sub">{eatSub}</span>
        </button>
      </footer>
    </div>
  );
}

/** 음식별 방향 점수 (예: 동 8 · 서 2) */
function foodScores(f: FoodType): string {
  const seen = new Map<string, number>();
  for (const p of PLATES) if (p.food === f) seen.set(ZONE_NAME[p.zone], p.score);
  if (seen.size === 1) return String([...seen.values()][0]);
  return [...seen].map(([z, sc]) => `${z} ${sc}`).join(' · ');
}

function Toggles({ settings, onChange }: { settings: JesaSettings; onChange: (s: JesaSettings) => void }) {
  return (
    <div className="jesa-toggles">
      <button type="button" className={`j-toggle${settings.sound ? ' is-on' : ''}`} aria-pressed={settings.sound} onClick={() => onChange({ ...settings, sound: !settings.sound })}>
        소리 {settings.sound ? '켜짐' : '꺼짐'}
      </button>
      <button type="button" className={`j-toggle${settings.vibration ? ' is-on' : ''}`} aria-pressed={settings.vibration} onClick={() => onChange({ ...settings, vibration: !settings.vibration })}>
        진동 {settings.vibration ? '켜짐' : '꺼짐'}
      </button>
    </div>
  );
}

function Result({ outcome, onRetry, onVillage }: { outcome: JesaOutcome; onRetry: () => void; onVillage: () => void }) {
  const { score, eaten, byType, focusCount, survival, endReason, isNewBest, stats, title, next } = outcome;
  const happy = endReason === 'happy';
  return (
    <div className="jesa-overlay">
      <div className={`j-card jesa-result${isNewBest ? ' is-best' : ''}${happy ? ' is-happy' : ''}`}>
        {happy && <p className="jesa-hidden-badge">★ 히든 해피엔딩 ★</p>}
        <h2 className="j-title">{happy ? '몰래 먹을 필요 없었잖아!' : endReason === 'time' ? '배불리 먹었다!' : '“제사상 음식을 먹다니!!”'}</h2>
        {happy && <p className="jesa-cause is-happy">너무 맛있게 먹어서 엄마 아빠가 웃고 말았어요. 다음엔 달라고 해요!</p>}
        {endReason === 'busted' && <p className="jesa-cause">집중 감시 중에 음식에 손을 댔어요.</p>}
        {isNewBest && <p className="jesa-newbest">최고 점수 갱신!</p>}
        <div className="jesa-final">
          <span>최종 점수</span>
          <b>{score}점</b>
        </div>
        <div className="jesa-badge">
          <span>칭호</span>
          <b>{title.name}</b>
        </div>
        <dl className="jesa-list">
          <div>
            <dt>먹은 음식</dt>
            <dd>{eaten}개</dd>
          </div>
          <div>
            <dt>집중 감시</dt>
            <dd>{focusCount}번</dd>
          </div>
          <div>
            <dt>{happy ? '플레이 시간' : '버틴 시간'}</dt>
            <dd>{survival >= GAME.DURATION ? `${GAME.DURATION}초 (끝까지)` : `${survival.toFixed(1)}초`}</dd>
          </div>
          <div>
            <dt>개인 최고</dt>
            <dd>{stats.best}점</dd>
          </div>
        </dl>
        <ul className="jesa-bytype">
          {FOOD_ORDER.map((f) => (
            <li key={f}>
              <span className={`jesa-chip jesa-chip--${f}`} aria-hidden />
              <span>{FOODS[f].name}</span>
              <b>{byType[f]}</b>
            </li>
          ))}
        </ul>
        <p className="jesa-next">{next ? <>
            <b>{next.title.name}</b>까지 {next.remaining}점 더!
          </> : '가장 높은 칭호를 얻었어요!'}</p>
        <div className="j-actions">
          <button type="button" className="j-btn j-btn--main" onClick={onRetry}>
            다시 하기
          </button>
          <button type="button" className="j-btn" onClick={onVillage}>
            한옥마을로 돌아가기
          </button>
        </div>
      </div>
    </div>
  );
}

export const JESA_FOCUS_SECONDS = FOCUS.DURATION;
