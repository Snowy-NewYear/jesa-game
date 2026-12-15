// 게임 방법 — 연날리기처럼 한 장씩 넘기며 '움직이는 그림'으로만 설명한다 (직접 해 보는 연습 없음).
// 그림은 실제 게임 화면을 그대로 쓴다: 장마다 정해 둔 대본(내 캐릭터 입력·엄마/오빠 행동)대로
// 작은 게임을 돌려 그 장면만 반복해서 보여 준다.

import { useEffect, useRef, useState } from 'react';
import { FEVER, FRESH, GAME, GOAL, MISSION, OPPA, REFILL_TIME, SCORE, SUSPICION, missionBonus } from './constants';
import { createSim, forceAct, stepSim, type FrameInput, type Sim } from './logic';
import { Renderer, sceneLayout } from './render';
import { jeonIconUrl } from './sprites';

type Cue = { eat?: boolean; dir?: -1 | 0 | 1 };

interface Page {
  title: string;
  lead: string;
  items?: string[];
  /** 빨간 글씨로 강조할 한 줄 */
  warn?: string;
  /** 한 번 도는 길이(초) */
  loop: number;
  /** 대본 시작 (새 판) */
  setup?: (sim: Sim) => void;
  /** 대본: t초에 무엇을 누르고, 무엇이 일어나는지 */
  script: (sim: Sim, t: number, prev: number) => Cue;
  /** 의심 막대를 그림 위에 같이 보여 줄지 */
  gauge?: boolean;
  /** 그림 아래 전 그림 줄 */
  icons?: 'all' | 'missions';
}

const at = (t: number, prev: number, when: number) => prev < when && t >= when;

const PAGES: Page[] = [
  {
    title: '① 전 먹기',
    lead: '전 가까이 가서 먹기 버튼을 꾹!',
    items: ['◀ ▶ 버튼으로 이동해요.'],
    loop: 4.6,
    setup: (s) => (s.kid.x = 30),
    script: (_s, t) => (t < 0.7 ? { dir: 1 } : t > 1 && t < 3.6 ? { eat: true } : {}),
    icons: 'all',
  },
  {
    title: '② 엄마 조심!',
    lead: '엄마가 폴짝 뛰면 손 떼기!',
    items: ['엄마가 보는 동안 먹으면 들켜요.', '노란 빛이 엄마의 시야예요. 빛 밖은 안전!'],
    loop: 4.4,
    setup: (s) => (s.kid.x = 50),
    script: (s, t, p) => {
      if (at(t, p, 1.1)) forceAct(s, 'quick');
      return { eat: t < 1.25 };
    },
  },
  {
    title: '③ 의심도',
    lead: '먹으면 상승, 쉬면 감소!',
    items: [`${SUSPICION.MAX}이 되면 5초간 집중 감시!`, '30초 후에는 의심도가 숨겨져요. 엄마 표정을 살펴요.'],
    warn: '집중 감시 중 먹으면 탈락해요.',
    loop: 7,
    setup: (s) => (s.kid.x = 64),
    script: (_s, t) => ({ eat: t < 3.6 }),
    gauge: true,
  },
  {
    title: '④ 물음표 쪽을 조심!',
    lead: '?가 뜬 쪽부터 훑어보고 그쪽을 지켜봐요',
    items: ['반대쪽으로 피하거나 손을 떼요.', `들키면 5초간 꼼짝 마! (의심도 +${SUSPICION.FOCUS_CAUGHT})`],
    loop: 9,
    setup: (s) => (s.kid.x = 72),
    script: (s, t, p) => {
      if (at(t, p, 0.6)) forceAct(s, 'focus');
      return { eat: t < 4, dir: t > 3.5 && t < 7 ? 1 : 0 };
    },
  },
  {
    title: '⑤ 오빠 조심!',
    lead: '오빠가 오면 먹기 멈추기!',
    items: [`들키면 ${OPPA.REACT}초 안에 손을 떼요.`, `고자질하면 의심도 +${SUSPICION.OPPA_TATTLE}`],
    loop: 8.5,
    setup: (s) => {
      s.kid.x = 60;
      s.oppa.phase = 'wait';
      s.oppa.at = s.elapsed + 0.3;
      s.oppa.dir = 1;
    },
    script: () => ({ eat: true }),
  },
  {
    title: '⑥ 갓 부친 전',
    lead: '30초 후 김 나는 갓 부친 전 등장!',
    items: [`일반 전 ${SCORE.NORMAL}점, 갓 부친 전 ${SCORE.HOT}점`, `${FRESH.COOL_TIME}초 지나면 식어서 일반 전이 돼요.`],
    loop: 7,
    setup: (s) => {
      s.kid.x = 50;
      s.elapsed = REFILL_TIME.AT - 0.4;
      s.refillTime.phase = 'wait';
    },
    script: (_s, t) => ({ eat: t > 3 && t < 6.6 }),
  },
  {
    title: '⑦ 피버 타임',
    lead: `마지막 ${FEVER.AT_LEFT}초, 마음껏 먹기!`,
    items: ['엄마도 없고 먹는 속도도 빨라져요.'],
    loop: 7,
    setup: (s) => {
      s.kid.x = 44;
      s.elapsed = GAME.DURATION - FEVER.AT_LEFT - 0.5;
    },
    script: (_s, t) => ({ eat: t > 2.2, dir: t > 4.5 && t < 5 ? 1 : 0 }),
  },
  {
    title: '⑧ 미션 · 성공 조건',
    lead: '의심도 아래 미션 전을 차례대로 먹어요!',
    items: [`깰 때마다 다음 미션이 나오고 보너스가 커져요 (+${MISSION.FIRST} → +${MISSION.FIRST + MISSION.STEP} → … 최대 +${MISSION.MAX})`, `${GAME.DURATION}초 안에 전 ${GOAL.MIN_EAT}개 이상 먹으면 성공!`],
    loop: 5.5,
    setup: (s) => (s.kid.x = 76),
    script: (_s, t) => ({ eat: t > 0.3 && t < 5.2 }),
    icons: 'missions',
  },
];

/** 그림 한 장: 작은 게임을 대본대로 돌려 장면 부분만 잘라서 그린다 */
function Scene({ page }: { page: Page }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [cue, setCue] = useState<Cue>({});
  const [line, setLine] = useState<{ mom: string; oppa: string; mx: number; my: number; ox: number; oy: number }>({ mom: '', oppa: '', mx: 0, my: 0, ox: 0, oy: 0 });
  const [susp, setSusp] = useState(0);

  useEffect(() => {
    const view = ref.current;
    if (!view) return;
    const off = document.createElement('canvas');
    const r = new Renderer(off);
    r.resize(112, 168);
    const H = off.height;
    const L = sceneLayout(H);
    const top = Math.max(0, L.momTop - 4);
    view.width = 112;
    view.height = H - top;
    const g = view.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;

    let sim: Sim = createSim();
    let t = 0;
    const fresh = () => {
      sim = Object.assign(createSim(), { phase: 'play' as const });
      sim.elapsed = 8;
      sim.missions.queue = [];
      sim.oppa.phase = 'done';
      sim.refillTime.phase = 'done';
      sim.mom.nextActIn = 999;
      page.setup?.(sim);
      t = 0;
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__howto = sim;
    };
    fresh();
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const prev = t;
      t += dt;
      if (t >= page.loop) {
        fresh();
        return;
      }
      const c = page.script(sim, t, prev);
      if (sim.mom.state === 'cook') sim.mom.nextActIn = 999;
      const input: FrameInput = { eat: !!c.eat, dir: c.dir ?? 0 };
      stepSim(sim, dt, input, () => 0.5);
      r.draw(sim);
      g.clearRect(0, 0, view.width, view.height);
      g.drawImage(off, 0, top, 112, H - top, 0, 0, 112, H - top);
      if (now - lastUi > 80) {
        lastUi = now;
        setCue(c);
        setSusp(Math.round(sim.suspicion));
        const m = r.momHeadFrac(sim);
        const o = r.oppaFrac(sim);
        const y = (f: number) => (f * H - top) / (H - top);
        setLine({
          mom: sim.mom.away < 0.9 ? sim.mom.line : '',
          oppa: sim.oppa.phase === 'spot' || sim.oppa.phase === 'point' ? sim.oppa.line : sim.oppa.phase === 'warn' ? OPPA.WARN_LINE : '',
          mx: m.x,
          my: y(m.y),
          ox: Math.min(0.8, Math.max(0.2, o.x)),
          oy: y(o.y),
        });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [page]);

  return (
    <div className="howto-scene" aria-hidden>
      <div className="howto-view">
        <div className="howto-frame">
        <canvas ref={ref} className="howto-canvas" />
        {line.mom && (
          <span className="howto-say" style={{ left: `${line.mx * 100}%`, top: `${line.my * 100}%` }}>
            {line.mom}
          </span>
        )}
        {line.oppa && (
          <span className="howto-say howto-say--oppa" style={{ left: `${line.ox * 100}%`, top: `${line.oy * 100}%` }}>
            {line.oppa}
          </span>
        )}
        {page.gauge && (
          <div className="howto-gauge">
            <span>의심</span>
            <i>
              <b style={{ width: `${susp}%` }} className={susp < SUSPICION.GREEN_BELOW ? 'is-green' : susp < SUSPICION.YELLOW_BELOW ? 'is-yellow' : 'is-red'} />
            </i>
          </div>
        )}
        </div>
      </div>
      <div className="howto-pad">
        <span className={cue.dir === -1 ? 'is-on' : ''}>◀</span>
        <span className={`howto-pad__eat${cue.eat ? ' is-on' : ''}`}>{cue.eat ? '꾹!' : '먹기'}</span>
        <span className={cue.dir === 1 ? 'is-on' : ''}>▶</span>
      </div>
    </div>
  );
}

/** 미션 줄 예시: 맨 앞 미션이 0 → 다 채워지면 '클리어!' 하고 다음 미션이 앞으로 (게임과 같은 모양) */
const DEMO = [4, 2, 5, 0, 3, 1];
function MissionDemo() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setStep((n) => n + 1), 650);
    return () => window.clearInterval(id);
  }, []);
  // 미션 하나 = 2개 먹기(2칸) + 클리어 표시(1칸)
  const k = Math.floor(step / 3) % DEMO.length;
  const p = step % 3;
  const list = [0, 1, 2].map((i) => ({ type: DEMO[(k + i) % DEMO.length], no: k + i + 1 }));
  return (
    <div className="jeon-missions howto-missions">
      {list.map((m, i) => (
        <span key={m.no} className={`jeon-mq${i === 0 ? ' is-now' : ''}`}>
          <img className="jeon-ico" src={jeonIconUrl(m.type)} alt="" />
          {i === 0 ? (
            p === 2 ? (
              <b className="howto-clear">클리어! +{missionBonus(m.no)}</b>
            ) : (
              <>
                <b>{p}/2</b>
                <em>+{missionBonus(m.no)}</em>
              </>
            )
          ) : (
            <b>×2</b>
          )}
        </span>
      ))}
    </div>
  );
}

function Icons({ kind }: { kind: 'all' | 'missions' }) {
  if (kind === 'all')
    return (
      <div className="howto-icons">
        {[0, 1, 2, 3, 4, 5].map((t) => (
          <img key={t} src={jeonIconUrl(t)} alt="" />
        ))}
      </div>
    );
  return <MissionDemo />;
}

/** 게임 방법 (시작 화면의 [게임 방법]으로 연다). 마지막 장의 [시작]은 바로 게임을 시작한다. */
export default function HowTo({ onClose, onStart }: { onClose: () => void; onStart: () => void }) {
  const [i, setI] = useState(0);
  const page = PAGES[i];
  const last = i === PAGES.length - 1;
  return (
    <div className="overlay tut-overlay" role="dialog" aria-modal="true" aria-label="게임 방법">
      <div className="v-card tut-card howto-card">
        <button type="button" className="tut-close" aria-label="게임 방법 닫기" onClick={onClose}>
          ✕
        </button>
        <p className="card-eyebrow">
          게임 방법 {i + 1}/{PAGES.length}
        </p>
        <h2 className="card-title tut-title">{page.title}</h2>
        <Scene key={i} page={page} />
        {page.icons && <Icons kind={page.icons} />}
        <p className="tut-lead">{page.lead}</p>
        {(page.items || page.warn) && (
          <ul className="tut-lines">
            {page.items?.map((l) => (
              <li key={l}>{l}</li>
            ))}
            {page.warn && <li className="howto-warn">{page.warn}</li>}
          </ul>
        )}
        <div className="tut-dots" aria-hidden>
          {PAGES.map((_, k) => (
            <i key={k} className={k === i ? 'is-on' : ''} />
          ))}
        </div>
        <div className="card-actions card-actions--row">
          <button type="button" className="v-btn" onClick={() => (i === 0 ? onClose() : setI(i - 1))}>
            {i === 0 ? '닫기' : '이전'}
          </button>
          <button type="button" className="v-btn v-btn--main" onClick={() => (last ? onStart() : setI(i + 1))}>
            {last ? '시작' : '다음'}
          </button>
        </div>
      </div>
    </div>
  );
}
