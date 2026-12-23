// 게임 방법 — 연날리기처럼 한 장씩 넘기며 '움직이는 그림'으로만 설명한다 (직접 해 보는 연습 없음).
// 그림은 실제 게임 화면을 그대로 쓴다: 장마다 정해 둔 대본(내 캐릭터 입력·엄마 행동)대로
// 작은 게임을 돌려 그 장면만 반복해서 보여 준다.

import { useEffect, useRef, useState } from 'react';
import { FEVER, FRESH, GAME, GOAL, REFILL_TIME, SCORE, SUSPICION, missionBonus } from './constants';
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
    items: [`${SUSPICION.MAX}이 되면 5초간 집중 감시!`, '30초 후에는 의심도가 숨겨져요\n엄마 표정을 살펴요'],
    warn: '집중 감시 중 먹으면 탈락해요.',
    loop: 7,
    setup: (s) => (s.kid.x = 64),
    script: (_s, t) => ({ eat: t < 3.6 }),
    gauge: true,
  },
  {
    title: '④ 물음표 쪽을 조심!',
    lead: '물음표가 뜬 쪽부터 훑어보고 그쪽을 지켜봐요',
    items: ['반대쪽으로 피하거나 손을 떼요.', `들키면 5초간 꼼짝 마! (의심도 +${SUSPICION.FOCUS_CAUGHT})`],
    loop: 9,
    setup: (s) => (s.kid.x = 72),
    script: (s, t, p) => {
      if (at(t, p, 0.6)) forceAct(s, 'focus');
      return { eat: t < 4, dir: t > 3.5 && t < 7 ? 1 : 0 };
    },
  },
  {
    title: '⑤ 갓 부친 전',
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
    title: '⑥ 피버 타임',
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
    title: '⑦ 미션 · 성공 조건',
    lead: '위쪽 미션 전을 차례대로 먹어요!',
    items: ['깰 때마다 다음 미션이 나오고 보너스가 커져요.', `${GAME.DURATION}초 안에 전 ${GOAL.MIN_EAT}개 이상 먹으면 성공!`],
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
        {page.gauge && (
          <div className="howto-gauge">
            <span>의심</span>
            <i>
              <b style={{ width: `${susp}%` }} className={susp < SUSPICION.GREEN_BELOW ? 'is-green' : susp < SUSPICION.YELLOW_BELOW ? 'is-yellow' : 'is-red'} />
            </i>
          </div>
        )}
        </div>
        {/* 조작 예시: 게임 예시 화면(그림 상자) 안 아래쪽에 — 실제 버튼처럼 보이지 않게 평평하게 */}
        <div className="howto-padbox">
          <span className="howto-padbox__label">조작</span>
          <div className="howto-pad">
            <span className={cue.dir === -1 ? 'is-on' : ''}>◀</span>
            <span className={`howto-pad__eat${cue.eat ? ' is-on' : ''}`}>{cue.eat ? '꾹!' : '먹기'}</span>
            <span className={cue.dir === 1 ? 'is-on' : ''}>▶</span>
          </div>
        </div>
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
    <div className="jeon-notice jeon-mission howto-missions">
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
  // 그림 높이는 쪽과 상관없이 화면(게임 영역) 높이로만 정한다 → 모든 쪽이 같은 크기, 작은 화면에서도 버튼까지 다 보이게
  const boxRef = useRef<HTMLDivElement>(null);
  const [frameH, setFrameH] = useState(168);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const fit = () => {
      const card = el.querySelector('.howto-card') as HTMLElement | null;
      const frame = el.querySelector('.howto-frame') as HTMLElement | null;
      if (!card || !frame) return;
      const cs = getComputedStyle(el);
      const room = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const rest = card.scrollHeight - frame.offsetHeight + (card.querySelector('.tut-body') as HTMLElement).scrollHeight - (card.querySelector('.tut-body') as HTMLElement).clientHeight;
      setFrameH(Math.max(90, Math.min(168, Math.floor(room - rest - 12))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={boxRef} className="overlay tut-overlay" role="dialog" aria-modal="true" aria-label="게임 방법" style={{ ['--howto-frame' as string]: `${frameH}px` }}>
      <div className="v-card tut-card howto-card">
        <div className="tut-body">
          <button type="button" className="tut-close" aria-label="게임 방법 닫기" onClick={onClose}>
            ✕
          </button>
          {/* 페이지 수(1/8)·아래 동그라미는 뺐다 (수정 요청 2026-12-21). 단계 제목(① …)으로 어디쯤인지 보인다 */}
          <p className="card-eyebrow">게임 방법</p>
          <h2 className="card-title tut-title">{page.title}</h2>
          <Scene key={i} page={page} />
          {/* 쪽마다 내용이 달라도 상자·글자·버튼 위치가 그대로이게: 칸 높이를 모두 고정 */}
          <div className="howto-slot howto-slot--icons">{page.icons && <Icons kind={page.icons} />}</div>
          <p className="tut-lead howto-slot howto-slot--lead">{page.lead}</p>
          <ul className="tut-lines howto-slot howto-slot--lines">
            {page.items?.map((l) => (
              <li key={l}>{l}</li>
            ))}
            {page.warn && <li className="howto-warn">{page.warn}</li>}
          </ul>
        </div>
        <div className="card-actions card-actions--row tut-actions">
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
