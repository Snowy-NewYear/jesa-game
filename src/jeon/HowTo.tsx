// 게임 방법 — 연날리기처럼 한 장씩 넘기며 '움직이는 그림'으로만 설명한다 (직접 해 보는 연습 없음).
// 그림은 실제 게임 화면을 그대로 쓴다: 장마다 정해 둔 대본(내 캐릭터 입력·엄마/오빠 행동)대로
// 작은 게임을 돌려 그 장면만 반복해서 보여 준다.

import { useEffect, useRef, useState } from 'react';
import { COMBO, FEVER, GAME, GOAL, MISSIONS, OPPA, REFILL_TIME, SUSPICION } from './constants';
import { createSim, forceAct, stepSim, type FrameInput, type Sim } from './logic';
import { Renderer, sceneLayout } from './render';
import { jeonIconUrl } from './sprites';

type Cue = { eat?: boolean; dir?: -1 | 0 | 1; blow?: boolean };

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
  /** 아래 버튼 줄에 '호호 불기'도 */
  blow?: boolean;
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
    items: ['엄마가 보는 동안 먹으면 들켜요.'],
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
    title: '④ 들키면 꼼짝 마!',
    lead: '5초간 움직일 수 없어요.',
    items: [`의심도 +${SUSPICION.FOCUS_CAUGHT}`],
    loop: 9,
    setup: (s) => (s.kid.x = 40),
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
    title: '⑥ 뜨거운 전',
    lead: '30초 후 갓 부친 전 등장!',
    items: ['점수 1.5배, 먹는 속도는 느려요.', '호호 버튼으로 빨리 식혀요.'],
    loop: 7,
    setup: (s) => {
      s.kid.x = 50;
      s.elapsed = REFILL_TIME.AT - 0.4;
      s.refillTime.phase = 'wait';
    },
    script: (_s, t) => ({ eat: t > 3 && t < 6.6, blow: t > 3.9 && t < 6 && Math.floor(t * 6) % 2 === 0 }),
    blow: true,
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
    title: '⑧ 성공 조건',
    lead: `${GAME.DURATION}초 안에 전 ${GOAL.MIN_EAT}개 이상 먹기!`,
    items: ['집중 감시 중 들키면 탈락!', `${COMBO.WINDOW}초 안에 이어 먹으면 콤보!`, '보너스 미션으로 추가 점수 획득!'],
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
      sim.mission = null;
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
      const input: FrameInput = { eat: !!c.eat, dir: c.dir ?? 0, blow: c.blow ? 1 : 0 };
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
        {page.blow && <span className={`howto-pad__blow${cue.blow ? ' is-on' : ''}`}>호호</span>}
      </div>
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
  const typed = MISSIONS.filter((m) => m.kind === 'type').slice(0, 3);
  return (
    <div className="howto-icons howto-icons--mission">
      {typed.map((m) => (
        <span key={m.id}>
          <img src={jeonIconUrl(m.type ?? 0)} alt="" />×{m.target}
        </span>
      ))}
    </div>
  );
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
