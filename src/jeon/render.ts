// 눈꽃마을 전 부치기 마당을 저해상도 캔버스(가로 112칸)에 도트로 그린 뒤 CSS로 확대한다.
// 비스듬히 위에서 내려다본 3/4 시점: 한옥 부엌채 앞 벽돌 마당에 앉은 돼지 엄마 → 기름 두른 넓은 튀김팬
// → 눈 덮인 앞마당의 전 소쿠리 → 소쿠리 앞에 앉은 내 캐릭터(마을 캐릭터, 없으면 토끼).
// 엄마 자세·시선, 소쿠리의 전은 모두 logic.ts 값을 그대로 그린다.

import { BASKET, KID, MOM, SIGHT, WORLD, JEON_TYPES, SUSPICION } from './constants';
import hanokUrl from './assets/yard/o_hanok.png';
import camAUrl from './assets/yard/o_camA.png';
import camTree2Url from './assets/yard/o_camTree2.png';
import plBUrl from './assets/yard/o_plB.png';
import { loadMomArt, MOM_DY, MOM_FACE, MOM_HAND, MOM_HEAD_W, type MomArt } from './momArt';
import { CELL, charFrame, loadCharSheets, sheetFrame, type CharSheets } from './kidArt';
import { isEating, isFever, isFocus, isMouthFull, nearestSlot, sightView, type Sim } from './logic';
import {
  buildJeon,
  buildKid,
  buildOppa,
  C,
  KID_H,
  KID_W,
  mix,
  OPPA_H,
  OPPA_W,
  type KidLook,
  type OppaPose,
} from './sprites';

export const LOGICAL_WIDTH = WORLD.WIDTH;

const P = {
  wall: '#efe4cf',
  wallShade: '#e2d4ba',
  beam: '#7a5240',
  beamDark: '#5e3d30',
  hanji: '#fbf3dc',
  hanjiWarm: '#f7e3b4',
  lattice: '#a87a5c',
  floor: '#c48d5a',
  floorLight: '#d09c69',
  floorLine: '#a06d45',
  paper: '#efebe0',
  paperShadow: 'rgba(90,60,40,0.18)',
  newsText: '#c3bcae',
  newsHead: '#8f877b',
  newsPhoto: '#a9a296',
  ink: '#3b3149',
  outline: '#733d2f',
  skin: C.skin.base,
  panRim: '#3d3b45',
  panRimLight: '#55535e',
  panFront: '#2c2b32',
  steel: '#cfd2d9',
  wood: '#b98b55',
  bowl: '#f6f1e7',
  bowlShade: '#ddd3c2',
  egg: '#f6c858',
  eggLight: '#ffe896',
  flour: '#fbf8f0',
  basket: '#d4a05c',
  basketLight: '#e4b474',
  basketDark: '#a06c40',
  towel: '#fff6e6',
  towelFold: '#ece2d0',
  red: '#d9645a',
  yellow: '#f2d27a',
  white: '#ffffff',
  sky: '#cdd8e6',
  skyLow: '#e0e7f0',
  snow: '#f7f9fc',
  roof: '#5d6680',
  screen: '#f4ead2',
  screenFrame: '#8a5a3a',
} as const;

/** 눈꽃마을 전 부치기 마당 색 (world/jeon/ground.png · o_hanok 에서 뽑음) */
const Y = {
  snow: '#f6ecef',
  snowTop: '#fffcff',
  speck: ['#e8dbe6', '#f4eefa', '#eee6f6', '#e0d6ee', '#e8e0f4'],
  brick: '#fad87c',
  brickLight: '#ffe896',
  brickShade: '#eec464',
  mortar: '#dcac54',
  edge: '#ce9646',
  // 돗자리
  mat: '#ead39a',
  matWeave: '#dcbf7e',
  matEdge: '#a8743c',
} as const;

const loadImg = (src: string) => {
  const i = new Image();
  i.src = src;
  return i;
};
/** 마을 마당 그림 크기 (그릴 위치 계산용) */
const YARD = { hanok: { w: 216, h: 134 } } as const;

const GLYPH_EX = ['#', '#', '#', '#', '.', '#'];
const GLYPH_Q = ['.##.', '#..#', '...#', '..#.', '....', '..#.'];
const GLYPH_HEART = ['.#.#.', '#####', '#####', '.###.', '..#..'];
/** 피버 때 엄마가 현관 쪽(오른쪽)으로 나가는 거리 */
const AWAY_DX = 80;
/** 머리 캔버스 위 여백 (머리카락 꼭대기까지) */
const HAIR_TOP = 12;
const GLYPH_NOTE = ['..##', '..#.', '..#.', '###.', '##..'];
const GLYPH_NOTE2 = ['.###', '.#.#', '.#.#', '##.#', '##..'];

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string }
interface Steam { x: number; y: number; life: number; phase: number }

/** 기름을 넉넉히 두른 넓고 얕은 튀김팬 (비스듬히 놓임: 가까운 줄일수록 왼쪽으로 밀림) */
const PAN = { W: 78, H: 24, FAR_X: 22, SKEW: -0.3 };

/** 팬 위에서 지져지는 전: u = 가로 비율, r = 줄. 같은 종류끼리 가까이. cook = 익기 시작한 시점 */
const PAN_JEON = [
  { t: 0, u: 0.13, r: 6, v: 0, cook: 0 },
  { t: 1, u: 0.37, r: 6, v: 1, cook: 2.2 },
  { t: 2, u: 0.61, r: 6, v: 0, cook: 1.1 },
  { t: 4, u: 0.85, r: 6, v: 1, cook: 3.4 },
  { t: 3, u: 0.24, r: 16, v: 0, cook: 0.6 },
  { t: 5, u: 0.49, r: 16, v: 1, cook: 2.9 },
  { t: 0, u: 0.74, r: 16, v: 0, cook: 1.7 },
] as const;
/** 엄마가 뒤집는 전 순서 (팔이 늘어나지 않도록 엄마 앞쪽 전만) */
const MOM_FLIPS = [2, 5, 6, 2, 6, 5];
/** 덜 익은 색 → 노릇한 색으로 바뀌는 주기 */
const FRY_CYCLE = 4.5;

/** 아래(가장 가까운 아이)부터 쌓아 올려 원근 순서를 고정한다. 남는 높이는 벽으로 간다. */
export function sceneLayout(H: number) {
  const extra = Math.max(0, H - 172);
  // 아이가 화면 맨 앞 (가장 가까움): 소쿠리를 향해 무릎 꿇고 앉은 비스듬한 뒷모습
  const kidFeet = H - 5 - Math.round(extra * 0.05);
  const kidTop = kidFeet - KID_H;
  // 아이 바로 앞에 소쿠리: 아이 머리가 소쿠리 앞쪽 테두리에 살짝 겹친다
  const basketY = kidTop + 12 - BASKET.RY - Math.round(extra * 0.04);
  // 소쿠리 너머로 팬, 그 너머에 엄마
  const panTop = basketY - BASKET.RY - (PAN.H + 3) + 7 - Math.round(extra * 0.04);
  const panY = panTop + PAN.H / 2;
  const momTop = panTop - 44;
  return { kidFeet, kidTop, basketY, panY, panTop, momTop, wallBottom: momTop + 22 };
}
type Layout = ReturnType<typeof sceneLayout>;

/** 신문지 한 장: 원점 o에서 u·v 두 변으로 펼친 평행사변형 (각자 다른 각도) */
interface Sheet { ox: number; oy: number; ux: number; uy: number; vx: number; vy: number; seed: number }

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  W = LOGICAL_WIDTH;
  H = 180;
  private bg: HTMLCanvasElement | null = null;
  /** 돼지 엄마 (마을 v_mom 그림) */
  private mom: MomArt | null = null;
  private kidCache = new Map<string, HTMLCanvasElement>();
  private jeonCache = new Map<string, HTMLCanvasElement>();
  private oppaChar: CharSheets | null = null;
  private oppaSprites = { walkA: buildOppa('walkA').toCanvas(), walkB: buildOppa('walkB').toCanvas(), point: buildOppa('point').toCanvas() } as Record<OppaPose, HTMLCanvasElement>;
  private particles: Particle[] = [];
  private steam: Steam[] = [];
  private bubbles: { x: number; y: number; life: number; size: number }[] = [];
  private lastClock = 0;
  private flash = 0;

  /** 마을 마당 그림 (다 불러오면 배경을 다시 만든다) */
  private yard = {
    hanok: loadImg(hanokUrl),
    camA: loadImg(camAUrl),
    camTree2: loadImg(camTree2Url),
    plB: loadImg(plBUrl),
  };
  /** 내 캐릭터 시트 (마을 캐릭터, 없으면 토끼) */
  private char: CharSheets | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    for (const im of Object.values(this.yard)) im.addEventListener('load', () => (this.bg = this.H ? this.buildBackground() : null));
    void loadCharSheets().then((c) => (this.char = c));
    // 오빠 = 마을 뱀 캐릭터 시트 그대로 (내 캐릭터와 같은 32×32 칸·비율)
    void loadCharSheets('snake').then((c) => (this.oppaChar = c));
    void loadMomArt().then((m) => (this.mom = m));
  }

  private img(g: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number) {
    if (im.complete && im.naturalWidth > 0) g.drawImage(im, Math.round(x), Math.round(y));
  }

  private kidSprite(look: KidLook) {
    const key = `${look.pose}|${look.frame}`;
    let c = this.kidCache.get(key);
    if (!c) this.kidCache.set(key, (c = buildKid(look).toCanvas()));
    return c;
  }
  private jeonSprite(type: number, variant: number, pale = false) {
    const key = `${type}|${variant}|${pale}`;
    let c = this.jeonCache.get(key);
    if (!c) this.jeonCache.set(key, (c = buildJeon(type, variant, pale)));
    return c;
  }
  /** 전 한 개를 (x, y) 중심에 */
  private jeon(type: number, x: number, y: number, variant = 0, pale = false) {
    const s = this.jeonSprite(type, variant, pale);
    this.ctx.drawImage(s, Math.round(x - s.width / 2), Math.round(y - s.height / 2));
  }

  resize(cssW: number, cssH: number) {
    const H = Math.max(168, Math.min(300, Math.round((LOGICAL_WIDTH * cssH) / Math.max(1, cssW))));
    if (H === this.H && this.bg) return;
    this.H = H;
    this.canvas.width = this.W;
    this.canvas.height = H;
    this.ctx.imageSmoothingEnabled = false;
    this.bg = this.buildBackground();
  }

  // ───────── DOM 오버레이용 좌표 (화면 비율) ─────────
  kidFrac(sim: Sim) {
    return { x: sim.kid.x / this.W, y: (sceneLayout(this.H).kidFeet - KID_H - 4) / this.H };
  }
  momHeadFrac(sim: Sim) {
    return { x: Math.min(0.85, (MOM.BASE_X + sim.mom.lean + sim.mom.away * AWAY_DX) / this.W), y: (sceneLayout(this.H).momTop + HAIR_TOP + sim.mom.rise - 4) / this.H };
  }
  /** 오빠 머리 위 (말풍선 자리) */
  oppaFrac(sim: Sim) {
    return { x: sim.oppa.x / this.W, y: (sceneLayout(this.H).kidFeet - CELL - 4) / this.H };
  }

  /** 소쿠리 속 한 종류 무더기 위 (경고 문구 자리) */
  groupFrac(type: number) {
    return { x: BASKET.GROUP_X[type] / this.W, y: (sceneLayout(this.H).basketY - BASKET.RY - 2) / this.H };
  }

  burst(kind: 'grab' | 'swallow' | 'caught' | 'crunch' | 'blow' | 'combo', x: number) {
    const L = sceneLayout(this.H);
    if (kind === 'grab' || kind === 'crunch') {
      const n = kind === 'crunch' ? 9 : 5;
      for (let i = 0; i < n; i++)
        this.particles.push({ x, y: L.basketY - 2, vx: (Math.random() - 0.5) * (kind === 'crunch' ? 30 : 16), vy: -6 - Math.random() * 10, life: 0.45, color: i % 2 ? '#e8b464' : '#fbe6a2' });
    } else if (kind === 'swallow') {
      const y = L.kidFeet - KID_H + 2;
      for (let i = 0; i < 5; i++)
        this.particles.push({ x: x + (Math.random() - 0.5) * 12, y, vx: (Math.random() - 0.5) * 10, vy: -14 - Math.random() * 6, life: 0.5, color: '#fff1b8' });
    } else if (kind === 'blow') {
      // 호호: 입에서 앞으로 바람
      const y = L.kidFeet - KID_H + 14;
      for (let i = 0; i < 6; i++)
        this.particles.push({ x: x + (Math.random() - 0.5) * 4, y, vx: (Math.random() - 0.5) * 24, vy: -18 - Math.random() * 10, life: 0.4, color: i % 2 ? '#ffffff' : '#d8f0ff' });
    } else if (kind === 'combo') {
      const y = L.kidFeet - KID_H;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        this.particles.push({ x, y, vx: Math.cos(a) * 26, vy: Math.sin(a) * 18 - 6, life: 0.45, color: i % 2 ? '#ffe896' : '#ff9ab0' });
      }
    } else {
      this.flash = 0.22;
    }
  }

  // ───────── 도형 도우미 ─────────

  private ellipseOn(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, col: string) {
    g.fillStyle = col;
    for (let dy = -ry; dy <= ry; dy++) {
      const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / (ry + 0.5)) ** 2)));
      g.fillRect(Math.round(cx - hw), Math.round(cy + dy), hw * 2 + 1, 1);
    }
  }
  private ell(cx: number, cy: number, rx: number, ry: number, col: string) {
    this.ellipseOn(this.ctx, cx, cy, rx, ry, col);
  }
  private R(x: number, y: number, w: number, h: number, col: string) {
    this.ctx.fillStyle = col;
    this.ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }
  private lineOn(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, col: string) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    g.fillStyle = col;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      g.fillRect(Math.round(x0 + (x1 - x0) * t - w / 2), Math.round(y0 + (y1 - y0) * t - w / 2), w, w);
    }
  }
  private line(x0: number, y0: number, x1: number, y1: number, w: number, col: string) {
    this.lineOn(this.ctx, x0, y0, x1, y1, w, col);
  }
  private glyph(rows: readonly string[], x: number, y: number, col: string) {
    this.ctx.fillStyle = col;
    rows.forEach((r, dy) => {
      for (let dx = 0; dx < r.length; dx++) if (r[dx] === '#') this.ctx.fillRect(x + dx, y + dy, 1, 1);
    });
  }
  private bubble(cx: number, top: number, rows: readonly string[], fill: string, ink: string) {
    const w = rows[0].length + 6;
    const h = rows.length + 5;
    const x = Math.round(cx - w / 2);
    this.R(x, top, w, h, P.ink);
    this.R(x + 1, top + 1, w - 2, h - 2, fill);
    this.R(cx - 1, top + h, 3, 1, P.ink);
    this.R(cx, top + h + 1, 1, 1, P.ink);
    this.glyph(rows, x + 3, top + 2, ink);
  }

  // ───────── 정적 배경 ─────────

  private sheets(L: Layout): Sheet[] {
    const p = L.panY;
    const b = L.basketY;
    return [
      { ox: 10, oy: p - 19, ux: 64, uy: -5, vx: 6, vy: 36, seed: 1 }, // 팬 왼쪽 밑
      { ox: 58, oy: p - 21, ux: 50, uy: 4, vx: -3, vy: 38, seed: 2 }, // 팬 오른쪽 밑
      { ox: 4, oy: b - 18, ux: 56, uy: 6, vx: 2, vy: 26, seed: 3 }, // 소쿠리 왼쪽 밑
      { ox: 54, oy: b - 14, ux: 54, uy: -4, vx: -1, vy: 24, seed: 4 }, // 소쿠리 오른쪽 밑
    ];
  }

  /** 신문지 한 장: 그림자 → 종이 → 제목·사진·기사 줄 (종이 방향을 따라 기울어짐) */
  private drawSheet(g: CanvasRenderingContext2D, s: Sheet) {
    const det = s.ux * s.vy - s.uy * s.vx;
    const xs = [s.ox, s.ox + s.ux, s.ox + s.vx, s.ox + s.ux + s.vx];
    const ys = [s.oy, s.oy + s.uy, s.oy + s.vy, s.oy + s.uy + s.vy];
    const lenU = Math.hypot(s.ux, s.uy);
    const lenV = Math.hypot(s.vx, s.vy);
    const local = (x: number, y: number) => {
      const dx = x - s.ox;
      const dy = y - s.oy;
      return [(dx * s.vy - dy * s.vx) / det, (s.ux * dy - s.uy * dx) / det];
    };
    for (let pass = 0; pass < 2; pass++) {
      const off = pass === 0 ? 1 : 0;
      for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)) + 1; y++) {
        for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)) + 1; x++) {
          const [a, b] = local(x - off, y - off);
          if (a < 0 || a > 1 || b < 0 || b > 1) continue;
          if (pass === 0) {
            g.fillStyle = P.paperShadow;
            g.fillRect(x, y, 1, 1);
            continue;
          }
          const ua = a * lenU;
          const vb = b * lenV;
          // 짚으로 엮은 돗자리: 가로 결 + 군데군데 엮은 매듭, 가장자리 천 테두리
          let col: string = Math.floor(vb) % 2 ? Y.mat : Y.matWeave;
          if (Math.floor(vb) % 2 && (Math.floor(ua) + Math.floor(vb / 2) * 3 + s.seed) % 7 === 0) col = Y.matWeave;
          if (ua < 1.5 || ua > lenU - 1.5 || vb < 1 || vb > lenV - 1) col = Y.matEdge;
          g.fillStyle = col;
          g.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  private bowl(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, fill: string, shine: string) {
    this.ellipseOn(g, cx + 1, cy + 2, rx, ry, P.paperShadow);
    this.ellipseOn(g, cx, cy + 2, rx, ry, P.outline);
    this.ellipseOn(g, cx, cy + 2, rx - 1, ry - 1, P.bowlShade);
    this.ellipseOn(g, cx, cy, rx, ry, P.outline);
    this.ellipseOn(g, cx, cy, rx - 1, ry - 1, P.bowl);
    this.ellipseOn(g, cx, cy, rx - 2, ry - 1, fill);
    g.fillStyle = shine;
    g.fillRect(cx - Math.round(rx / 3), cy - 1, Math.max(1, Math.round(rx / 3)), 1);
  }

  private plate(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
    this.ellipseOn(g, cx + 1, cy + 1, rx, ry, P.paperShadow);
    this.ellipseOn(g, cx, cy, rx, ry, P.outline);
    this.ellipseOn(g, cx, cy, rx - 1, ry - 1, '#7f9cc8');
    this.ellipseOn(g, cx, cy, rx - 2, ry - 1, P.bowl);
  }

  private buildBackground(): HTMLCanvasElement {
    const { W, H } = this;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    const L = sceneLayout(H);
    const R = (x: number, y: number, w: number, h: number, col: string) => {
      g.fillStyle = col;
      g.fillRect(Math.round(x), Math.round(y), w, h);
    };

    // ── 눈꽃마을 전 부치기 마당 (마을 그림 에셋을 같은 도트 크기로) ──
    // 뒤: 한옥 부엌채 · 가운데: 노란 벽돌 마당(엄마와 팬) · 앞: 눈 덮인 마당(소쿠리와 나)
    const terraceBottom = L.panTop + PAN.H + 6;
    // 눈 바닥 (분홍빛 흰 눈 + 보랏빛 점무늬, 마을 ground 색)
    R(0, 0, W, H, Y.snow);
    for (let i = 0; i < W * H * 0.06; i++) {
      const x = Math.floor(hash(i * 3 + 1) * W);
      const y = Math.floor(hash(i * 7 + 2) * H);
      R(x, y, 1 + (i % 3 === 0 ? 1 : 0), 1, Y.speck[i % Y.speck.length]);
    }
    // 한옥 뒤 마당 끝: 동백나무·벚나무 (한옥 지붕 위로 보이는 만큼만)
    const hanokTop = L.wallBottom - YARD.hanok.h;
    if (hanokTop > -20) {
      this.img(g, this.yard.camTree2, -40, hanokTop - 70);
      this.img(g, this.yard.plB, W - 30, hanokTop - 38);
    }
    // 한옥: 가운데 전 선반이 엄마 뒤에 오도록 가운데를 잘라 씀
    this.img(g, this.yard.hanok, -Math.round((YARD.hanok.w - W) / 2), hanokTop);
    // 노란 벽돌 마당 (엄마 · 팬 · 재료 소반)
    const ty0 = L.wallBottom - 1;
    R(0, ty0, W, terraceBottom - ty0, Y.brick);
    for (let y = ty0; y < terraceBottom; y++) {
      const row = Math.floor((y - ty0) / 4);
      if ((y - ty0) % 4 === 3) {
        R(0, y, W, 1, Y.mortar);
        continue;
      }
      if ((y - ty0) % 4 === 0) R(0, y, W, 1, Y.brickLight);
      for (let x = (row % 2) * 5; x < W; x += 10) R(x, y, 1, 1, Y.mortar);
    }
    for (let i = 0; i < 40; i++) R(Math.floor(hash(i + 90) * W), ty0 + Math.floor(hash(i + 140) * (terraceBottom - ty0)), 2, 1, Y.brickShade);
    R(0, ty0, W, 1, 'rgba(80,50,40,0.25)');
    // 마당 앞 가장자리: 진한 테두리 + 위에 쌓인 눈
    R(0, terraceBottom, W, 2, Y.edge);
    R(0, terraceBottom + 2, W, 1, 'rgba(90,60,50,0.2)');
    for (let x = 0; x < W; x++) {
      const h = Math.round(1 + hash(x * 0.37 + 4) * 1.6 + Math.sin(x * 0.4) * 0.6);
      R(x, terraceBottom - h + 1, 1, h, Y.snowTop);
    }
    // 눈 위 발자국 몇 개
    for (let i = 0; i < 5; i++) R(8 + i * 6, terraceBottom + 10 + (i % 2) * 3, 2, 1, Y.speck[3]);

    // ── 돗자리 (팬 밑 · 소쿠리 밑) ──
    for (const s of this.sheets(L)) this.drawSheet(g, s);

    // ── 프라이팬 주변 소품 ──
    const p = L.panY;
    // 엄마 왼쪽: 밀가루 접시 + 계란물 그릇·젓가락
    this.plate(g, 11, p - 8, 8, 3);
    this.ellipseOn(g, 11, p - 9, 4, 2, P.flour);
    this.bowl(g, 10, p + 6, 7, 3, P.egg, P.eggLight);
    this.lineOn(g, 3, p + 2, 17, p + 1, 1, '#8a5a3a');
    this.lineOn(g, 4, p + 3, 18, p + 3, 1, '#8a5a3a');
    // 엄마 오른쪽: 아직 부치지 않은 전 재료 쟁반
    this.plate(g, 102, p - 7, 9, 4);
    for (const [x, y] of [[98, p - 8], [102, p - 9], [100, p - 6]]) {
      this.ellipseOn(g, x, y, 2, 1, '#f5e7de');
    }
    for (const [x, y] of [[105, p - 7], [104, p - 5]]) this.ellipseOn(g, x, y, 2, 1, '#d9908a');
    // 오른쪽 앞: 여분의 간장 종지 + 꽃무늬 키친타월
    this.bowl(g, 104, p + 9, 5, 2, '#5a3a2a', '#8a6a5a');
    const tx = 98;
    const ty = L.basketY - 26;
    R(tx - 1, ty - 1, 11, 13, P.outline);
    R(tx, ty, 9, 11, P.towel);
    R(tx + 6, ty, 3, 11, '#e9e2d6');
    g.fillStyle = '#f4b8c6';
    for (const [fx, fy] of [[tx + 2, ty + 3], [tx + 4, ty + 7]]) g.fillRect(fx, fy, 1, 1);
    this.ellipseOn(g, tx + 4, ty - 1, 4, 1, P.outline);
    R(tx + 1, ty - 1, 7, 1, P.towel);
    R(tx + 3, ty - 1, 2, 1, '#a08a78');
    return c;
  }

  // ───────── 프레임 ─────────

  draw(sim: Sim) {
    const { ctx, W, H } = this;
    if (!this.bg) return;
    const dt = Math.max(0, Math.min(0.05, sim.clock - this.lastClock));
    this.lastClock = sim.clock;
    const L = sceneLayout(H);
    if (this.flash > 0 && !sim.paused) this.flash -= dt;

    ctx.drawImage(this.bg, 0, 0);
    const face = this.drawMom(sim, L);
    this.drawPan(sim, L, dt);
    this.drawMomArms(sim, L);
    this.drawSteam(sim, L, dt);
    this.drawBasket(sim, L);
    this.drawKid(sim, L);
    this.drawKidEffects(sim, L);
    // 엄마 시야는 소쿠리·내 캐릭터 위에 반투명으로 (가려지지 않게)
    this.drawFocusLight(sim, L, face);
    // 오빠는 내 캐릭터 앞을 지나간다 (잘 보이게)
    this.drawOppa(sim, L);
    // 수풀은 가장 앞
    this.drawFrontBushes(sim);
    this.drawFeverSparkle(sim);
    this.drawSnowfall(sim);
    this.drawParticles(dt, sim.paused);
    this.drawSignals(sim, face);

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(200,87,79,${(this.flash * 1.4).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  /** 앞마당 양쪽 끝 눈 쌓인 동백 덤불: 캐릭터보다 앞에 (화면 가장자리에 걸치게) */
  private drawFrontBushes(sim: Sim) {
    const { ctx, W, H } = this;
    // 화면 가장자리에만 살짝 걸치게. 캐릭터가 뒤에 오면 반투명해서 가려지지 않는다
    const near = (x0: number, x1: number) => [sim.kid.x, sim.oppa.phase === 'none' || sim.oppa.phase === 'wait' || sim.oppa.phase === 'warn' || sim.oppa.phase === 'done' ? -99 : sim.oppa.x].some((x) => x + 14 > x0 && x - 14 < x1);
    ctx.save();
    ctx.globalAlpha = near(0, 16) ? 0.45 : 1;
    this.img(ctx, this.yard.camA, -72, H - 34);
    ctx.globalAlpha = near(W - 16, W) ? 0.45 : 1;
    this.img(ctx, this.yard.camA, W - 16, H - 38);
    ctx.restore();
  }

  /** 피버 타임: 화면 가장자리에 반짝이 (가운데는 가리지 않음) */
  private drawFeverSparkle(sim: Sim) {
    if (!isFever(sim) || sim.phase !== 'play') return;
    const { W, H } = this;
    for (let i = 0; i < 18; i++) {
      if ((Math.floor(sim.clock * 8) + i) % 3) continue;
      const edge = i % 4;
      const t = hash(i * 13 + Math.floor(sim.clock * 2)) ;
      const x = edge === 0 ? 2 + t * 6 : edge === 1 ? W - 8 + t * 6 : t * W;
      const y = edge === 2 ? 2 + hash(i) * 6 : edge === 3 ? H - 8 + hash(i) * 6 : t * H;
      const c = i % 2 ? '#ffe896' : '#ff9ab0';
      this.R(Math.round(x) - 1, Math.round(y), 3, 1, c);
      this.R(Math.round(x), Math.round(y) - 1, 1, 3, c);
    }
  }

  /** 마당에 내리는 눈 (마을처럼 하얀 눈송이 + 가끔 반짝) */
  private drawSnowfall(sim: Sim) {
    const { ctx, W, H } = this;
    for (let i = 0; i < 26; i++) {
      const sp = 5 + hash(i + 5) * 7;
      const fy = (hash(i + 20) * H + sim.clock * sp) % H;
      const fx = (hash(i + 40) * W + Math.sin(sim.clock * 0.8 + i) * 2 + W) % W;
      ctx.fillStyle = i % 9 === 0 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.75)';
      ctx.fillRect(Math.round(fx), Math.round(fy), 1, 1);
      if (i % 9 === 0 && Math.floor(sim.clock * 3 + i) % 4 === 0) {
        ctx.fillRect(Math.round(fx) - 1, Math.round(fy), 3, 1);
        ctx.fillRect(Math.round(fx), Math.round(fy) - 1, 1, 3);
      }
    }
  }

  private momState(sim: Sim) {
    if (sim.mom.state === 'happy') return 'happy';
    // 갓 부친 전을 막 채우고 발그레 뿌듯
    if (sim.phase === 'play' && sim.refillTime.phase === 'on' && sim.mom.state === 'cook') return 'proud';
    return sim.phase === 'play' || (sim.phase === 'end' && sim.gameOver) ? sim.mom.state : 'cook';
  }

  /** 화들짝 놀랄 때: 그림 한 장 그대로 폴짝 뛴다 (머리·몸이 함께) */
  private momHop(sim: Sim) {
    const m = sim.mom;
    const st = this.momState(sim);
    const HOP = 0.36;
    if ((st === 'quickStop' || st === 'react' || st === 'leaveAlert' || st === 'suspectTurn' || st === 'angry') && m.t < HOP)
      return -Math.round(Math.sin((m.t / HOP) * Math.PI) * 6);
    if (st === 'proud') {
      const t = sim.refillTime.t;
      return t < 0.8 ? -Math.round(Math.abs(Math.sin(t * Math.PI * 2.5)) * 2) : 0;
    }
    return 0;
  }

  private momPose(sim: Sim, L: Layout) {
    const m = sim.mom;
    const shake = m.state === 'angry' && m.t >= 0.36 && m.t < 0.8 ? (Math.floor(sim.clock * 30) % 2 ? 1 : -1) : 0;
    const st = this.momState(sim);
    const nod = st === 'cook' || st === 'glance' ? Math.floor(sim.clock / 0.65) % 2 : st === 'happy' ? Math.floor(sim.clock / 0.3) % 2 : 0;
    // 걸어 나갈 때는 통통 걷기
    const walk = st === 'leave' ? -(Math.floor(sim.clock / 0.15) % 2) : 0;
    const ax = Math.round(m.away * AWAY_DX);
    const headX = Math.round(MOM.BASE_X + m.lean - MOM_HEAD_W / 2) + shake + ax;
    const headY = Math.round(L.momTop + m.rise) + nod + walk + this.momHop(sim);
    return { headX, headY, bodyY: headY + MOM_DY };
  }

  /**
   * 엄마: 평소엔 팬을 내려다보며 전을 부친다. 의심도가 높을수록 표정이 굳어진다 (후반부 힌트).
   * 집중 감시 예고: 뒤집개 멈춤 → 수상한 표정 → 상체 들기.
   */
  private drawMom(sim: Sim, L: Layout) {
    const { ctx } = this;
    if (sim.mom.away >= 0.999) {
      const p = this.momPose(sim, L);
      return { x: p.headX + MOM_HEAD_W / 2, top: p.headY, eyeY: p.headY + MOM_FACE.eyeY };
    }
    const m = sim.mom;
    const state = this.momState(sim);
    const { headX, headY, bodyY } = this.momPose(sim, L);
    const front = state === 'cook' || state === 'focusStop' || state === 'focusSuspect' || state === 'refill' || state === 'fakeBack' || state === 'happy' || state === 'proud';
    const turn: -1 | 0 | 1 = front ? 0 : m.gaze < -0.3 ? -1 : m.gaze > 0.3 ? 1 : 0;
    const art = this.mom;
    if (art) {
      // 달인 엔딩: 돌아올 땐 화난 얼굴 → 1초 뒤 따뜻한 웃음
      if (state === 'angry' || (state === 'happy' && m.t < 1.0)) {
        // 화난 얼굴은 마을 그림(v_mom_a) 그대로
        ctx.drawImage(art.angry, headX, bodyY);
        return { x: headX + MOM_HEAD_W / 2, top: headY, eyeY: headY + MOM_FACE.eyeY };
      }
      ctx.drawImage(art.body, headX, bodyY);
      ctx.drawImage(art.snout, headX + art.snoutAt.x + turn * MOM_FACE.turnShift, headY + art.snoutAt.y);
    }

    const f = turn * MOM_FACE.turnShift;
    const ink = C.eye;
    const ey = headY + MOM_FACE.eyeY;
    const lx = headX + MOM_FACE.leftEye + f;
    const rx = headX + MOM_FACE.rightEye + f;
    const mx = headX + MOM_FACE.mouthX + f;
    const my = headY + MOM_FACE.mouthY;
    const side = m.gaze < -0.15 ? -1 : m.gaze > 0.15 ? 1 : 0;
    const dotEyes = (dir: number, tall = 2) => {
      const o = dir < 0 ? 0 : dir > 0 ? 1 : 0;
      this.R(lx + o, ey - 1, 1, tall, ink);
      this.R(rx + o, ey - 1, 1, tall, ink);
      if (dir === 0) {
        this.R(lx + 1, ey - 1, 1, tall, ink);
        this.R(rx + 1, ey - 1, 1, tall, ink);
      }
    };
    const level = sim.suspicion >= 70 ? 2 : sim.suspicion >= 35 ? 1 : 0;

    switch (state) {
      case 'cook':
        if (level === 0) {
          // 마을 그림과 같은 동그란 점 눈 (2×3) — 콧노래 부르며 전 부치는 중
          dotEyes(0, 3);
        } else if (level === 1) {
          // 무슨 소리지? 점 눈 + 한쪽 눈썹이 살짝
          dotEyes(0, 3);
          this.R(rx, ey - 3, 2, 1, ink);
          this.R(mx - 1, my, 2, 1, C.mouth);
        } else {
          // 수상하다: 실눈 + 찌푸린 눈썹 + 굳은 입
          this.R(lx, ey, 2, 1, ink);
          this.R(rx, ey, 2, 1, ink);
          this.R(lx, ey - 3, 1, 1, ink);
          this.R(lx + 1, ey - 2, 1, 1, ink);
          this.R(rx + 1, ey - 3, 1, 1, ink);
          this.R(rx, ey - 2, 1, 1, ink);
          this.R(mx - 1, my, 3, 1, C.mouth);
        }
        break;
      case 'focusStop':
        dotEyes(0);
        this.R(mx, my, 1, 1, C.mouth);
        break;
      case 'focusSuspect':
        this.R(lx, ey, 2, 1, ink);
        this.R(rx, ey, 2, 1, ink);
        this.R(rx, ey - 3, 2, 1, ink);
        this.R(lx, ey - 2, 2, 1, ink);
        this.R(mx - 1, my, 3, 1, C.mouth);
        break;
      case 'react':
        dotEyes(side, 3);
        this.R(lx, ey - 4, 2, 1, ink);
        this.R(rx, ey - 4, 2, 1, ink);
        this.R(mx, my - 1, 1, 2, '#8a3a34');
        break;
      case 'focusRise':
      case 'focusSweep':
        dotEyes(side, 3);
        this.R(mx, my, 1, 1, C.mouth);
        break;
      case 'focusStare':
        dotEyes(side, 2);
        this.R(lx, ey - 3, 1, 1, ink);
        this.R(lx + 1, ey - 2, 1, 1, ink);
        this.R(rx + 1, ey - 3, 1, 1, ink);
        this.R(rx, ey - 2, 1, 1, ink);
        this.R(mx - 1, my, 3, 1, C.mouth);
        break;
      case 'glance':
      case 'leave':
      case 'away':
        dotEyes(side, 3);
        this.R(mx, my, 1, 1, C.mouth);
        break;
      case 'quickStop':
        // 멈칫: 눈이 동그래지고 눈썹이 올라감
        dotEyes(side, 3);
        this.R(lx, ey - 4, 2, 1, ink);
        this.R(rx, ey - 4, 2, 1, ink);
        break;
      case 'quickLook':
      case 'leaveAlert':
        dotEyes(side, 3);
        this.R(lx, ey - 4, 2, 1, ink);
        this.R(rx, ey - 4, 2, 1, ink);
        this.R(mx, my - 1, 1, 2, '#8a3a34');
        break;
      case 'fakeBack':
        dotEyes(0, 2);
        this.R(mx - 1, my, 3, 1, C.mouth);
        break;
      case 'approachLean':
      case 'approachLook':
      case 'suspectTurn':
      case 'suspectWatch':
        // 실눈 + 찌푸린 눈썹
        this.R(lx, ey, 2, 1, ink);
        this.R(rx, ey, 2, 1, ink);
        this.R(lx, ey - 3, 1, 1, ink);
        this.R(lx + 1, ey - 2, 1, 1, ink);
        this.R(rx + 1, ey - 3, 1, 1, ink);
        this.R(rx, ey - 2, 1, 1, ink);
        this.R(mx - 1, my, 3, 1, C.mouth);
        break;
      case 'proud': {
        // 뿌듯: 웃는 눈 ^ ^ + 발그레 볼 + 활짝 웃는 입 + 반짝
        this.R(lx, ey, 2, 1, ink);
        this.R(rx, ey, 2, 1, ink);
        this.R(lx - 1, ey + 1, 1, 1, ink);
        this.R(lx + 2, ey + 1, 1, 1, ink);
        this.R(rx - 1, ey + 1, 1, 1, ink);
        this.R(rx + 2, ey + 1, 1, 1, ink);
        const blush = 'rgba(240,96,110,0.75)';
        this.R(lx - 3, ey + 2, 3, 2, blush);
        this.R(rx + 2, ey + 2, 3, 2, blush);
        this.R(mx - 1, my, 3, 1, '#8a3a34');
        this.R(mx, my + 1, 1, 1, '#8a3a34');
        if (Math.floor(sim.clock * 4) % 2 === 0) {
          const sx = headX + MOM_HEAD_W + 1;
          this.R(sx, headY + 2, 1, 3, '#ffe066');
          this.R(sx - 1, headY + 3, 3, 1, '#ffe066');
        }
        break;
      }
      case 'refill':
      case 'happy':
        // 웃는 눈 ^ ^
        this.R(lx, ey, 2, 1, ink);
        this.R(rx, ey, 2, 1, ink);
        this.R(lx - 1, ey + 1, 1, 1, ink);
        this.R(lx + 2, ey + 1, 1, 1, ink);
        this.R(rx - 1, ey + 1, 1, 1, ink);
        this.R(rx + 2, ey + 1, 1, 1, ink);
        this.R(mx - 1, my, 3, 1, '#8a3a34');
        break;
      default:
        this.R(lx - 1, ey - 3, 1, 1, ink);
        this.R(lx, ey - 2, 2, 1, ink);
        this.R(rx, ey - 2, 2, 1, ink);
        this.R(rx + 2, ey - 3, 1, 1, ink);
        this.R(lx, ey, 2, 1, ink);
        this.R(rx, ey, 2, 1, ink);
        this.R(mx - 1, my - 1, 3, 2, '#8a3a34');
    }
    return { x: headX + MOM_HEAD_W / 2, top: headY, eyeY: ey };
  }

  private panRowX(r: number) {
    return PAN.FAR_X + Math.round(r * PAN.SKEW);
  }
  private panPoint(u: number, r: number, L: Layout) {
    return { x: this.panRowX(r) + u * PAN.W, y: L.panTop + r };
  }

  /** 긴 나무젓가락 한 쌍 (손 → 끝) */
  private chopsticks(hx: number, hy: number, tx: number, ty: number) {
    this.line(hx, hy, tx, ty, 1, '#8a5a3a');
    this.line(hx + 1, hy, tx + 1, ty + 1, 1, '#d9a066');
  }

  /**
   * 엄마 손에 든 긴 나무젓가락. 팔은 늘이지 않고(마을 그림 그대로) 젓가락이 길어서 불판까지 닿는다.
   * 부칠 때: 젓가락 끝으로 앞쪽 전을 집어 뒤집음 / 그 밖: 마을 그림의 뒤집개처럼 비스듬히 세워 듦
   */
  private drawMomArms(sim: Sim, L: Layout) {
    if (sim.mom.away > 0.6 || !this.mom) return;
    const { headX, bodyY } = this.momPose(sim, L);
    const state = this.momState(sim);
    const hx = headX + MOM_HAND.right.x;
    const hy = bodyY + MOM_HAND.right.y;
    if (state === 'cook' || state === 'glance' || state === 'focusStop' || state === 'focusSuspect' || state === 'quickStop' || state === 'fakeBack') {
      const frozen = state !== 'cook' && state !== 'glance';
      const k = Math.floor(sim.clock / 1.1);
      const t = frozen ? 0 : (sim.clock % 1.1) / 1.1;
      const j = PAN_JEON[MOM_FLIPS[k % MOM_FLIPS.length]];
      const pt = this.panPoint(j.u, j.r, L);
      const lift = frozen ? 5 : t < 0.25 ? Math.round(Math.sin((t / 0.25) * Math.PI) * 4) : 0;
      this.chopsticks(hx, hy, Math.round(pt.x + 1), Math.round(pt.y - 1 - lift));
    } else if (state === 'leave' || state === 'away') {
      return;
    } else {
      this.chopsticks(hx, hy, hx + 6, hy - 9);
    }
    // 손은 젓가락 위에 다시 (마을 그림의 손 색)
    this.R(hx, hy, 1, 1, '#d97f8d');
  }

  /** 기름을 넉넉히 두른 넓고 얕은 튀김팬. 기름이 일렁이고 전 둘레로 기포가 보글보글 */
  private drawPan(sim: Sim, L: Layout, dt: number) {
    const top = L.panTop;
    const h = PAN.H;
    const w = PAN.W;
    // 눈꽃마을 전 부치기 마당의 솥뚜껑 불판: 짙은 남색 무쇠 솥뚜껑을 나무 받침대 위에 얹었다 (마을 o_jtab)
    const cy = (h - 1) / 2;
    const half = (r: number) => Math.round((w / 2) * Math.sqrt(Math.max(0, 1 - ((r - cy) / (h / 2 + 0.3)) ** 2)));
    const cx = (r: number) => this.panRowX(r) + w / 2;
    const IRON = '#322c3c';
    const IRON2 = '#4c4258';
    const IRON3 = '#5e5470';
    const OIL = '#6a5f78';
    const OIL_LIGHT = '#8e84a0';
    const WOOD = '#b17043';
    const WOOD_L = '#da9a59';
    const WOOD_D = '#733d2f';
    // 바닥 그림자
    for (let r = 4; r < h + 8; r++) this.R(this.panRowX(Math.min(r, h)) + 6, top + r, w - 8, 1, 'rgba(60,40,30,0.18)');
    // 나무 받침대 (앞면: 널판 칸막이)
    const sTop = top + Math.round(h * 0.5);
    const sBot = top + h + 6;
    const sx0 = this.panRowX(h) + 6;
    const sw = w - 12;
    this.R(sx0 - 1, sTop, sw + 2, sBot - sTop + 1, WOOD_D);
    this.R(sx0, sTop, sw, sBot - sTop, WOOD);
    this.R(sx0, sBot - 2, sw, 1, mix(WOOD, WOOD_D, 0.4));
    for (let x = sx0 + 10; x < sx0 + sw - 4; x += 13) this.R(x, top + h + 1, 1, sBot - top - h - 2, WOOD_D);
    this.R(sx0, top + h, sw, 1, WOOD_L);
    // 솥뚜껑 손잡이 (양옆)
    const mid = Math.round(cy);
    for (const side of [-1, 1]) {
      const hx = Math.round(cx(mid) + side * (w / 2 + 1));
      this.R(hx - 2, top + mid - 1, 4, 3, IRON);
      this.R(hx - 1, top + mid - 1, 2, 1, IRON3);
    }
    // 솥뚜껑: 바깥 테두리 → 무쇠 → 기름 두른 안쪽
    for (let r = -1; r <= h; r++) {
      const hw = half(Math.max(0, Math.min(h - 1, r))) + 1;
      this.R(Math.round(cx(r) - hw), top + r, hw * 2, 1, IRON);
    }
    for (let r = 0; r < h; r++) {
      const hw = half(r);
      const x0 = Math.round(cx(r) - hw);
      this.R(x0, top + r, hw * 2, 1, r < 2 ? IRON3 : IRON2);
      const ihw = Math.round(hw * 0.86) - 1;
      if (r >= 2 && r < h - 2 && ihw > 0) {
        this.R(Math.round(cx(r) - ihw), top + r, ihw * 2, 1, OIL);
        if (r >= h - 4) this.R(Math.round(cx(r) - ihw), top + r, ihw * 2, 1, IRON2);
      }
    }
    // 앞쪽 두께
    for (let r = h; r < h + 2; r++) {
      const hw = half(h - 1) - 2 + (r - h);
      this.R(Math.round(cx(r) - hw), top + r, hw * 2, 1, IRON);
    }
    // 기름 윤기 일렁임
    for (let r = 4; r < h - 4; r += 2) {
      const span = Math.max(4, Math.round(half(r) * 1.6));
      const x0 = Math.round(cx(r) - span / 2);
      for (let k = 0; k < 2; k++) {
        const off = (((sim.clock * (4 + k * 2) + hash(r * 7 + k) * span + Math.sin(sim.clock * 2 + r) * 2) % span) + span) % span;
        this.R(x0 + Math.round(off), top + r, 3, 1, OIL_LIGHT);
      }
    }
    this.R(Math.round(cx(3) - w * 0.28), top + 3, 6, 1, '#7a7090');
    // 오른쪽: 간장 종지
    const dx = Math.round(cx(h) + w / 2 - 6);
    this.R(dx - 2, top + h + 1, 6, 4, WOOD_D);
    this.R(dx - 1, top + h + 1, 4, 3, '#fff6e6');
    this.R(dx, top + h + 2, 2, 1, '#623c26');
    const OIL_DEEP = IRON2;

    // 기름에 지져지는 전
    const frozen = this.momState(sim) !== 'cook';
    const momK = MOM_FLIPS[Math.floor(sim.clock / 1.1) % MOM_FLIPS.length];
    const momT = (sim.clock % 1.1) / 1.1;
    PAN_JEON.forEach((j, i) => {
      const pt = this.panPoint(j.u, j.r, L);
      const lift = i === momK && !frozen && momT < 0.25 ? Math.round(Math.sin((momT / 0.25) * Math.PI) * 4) : 0;
      const done = ((sim.clock + j.cook) % FRY_CYCLE) / FRY_CYCLE > 0.45;
      const pale = lift > 2 ? done : !done;
      if (lift === 0) this.ell(Math.round(pt.x), Math.round(pt.y) + 1, 4, 1, OIL_DEEP);
      this.jeon(j.t, pt.x, pt.y - lift, j.v, pale);
      if (!sim.paused && Math.random() < 0.3) {
        const a = Math.random() * Math.PI * 2;
        this.bubbles.push({ x: pt.x + Math.cos(a) * 5, y: pt.y + Math.sin(a) * 2.5, life: 0.25 + Math.random() * 0.35, size: Math.random() < 0.3 ? 2 : 1 });
      }
    });
    for (const b of this.bubbles) {
      if (!sim.paused) b.life -= dt;
      if (b.life <= 0) continue;
      const x = Math.round(b.x);
      const y = Math.round(b.y);
      if (b.size > 1 && b.life > 0.12) {
        this.R(x, y, 2, 1, '#fff3cc');
        this.R(x, y - 1, 2, 1, 'rgba(255,243,204,0.5)');
      } else {
        this.R(x, y, 1, 1, b.life < 0.08 ? 'rgba(255,255,255,0.9)' : '#fff3cc');
      }
    }
    this.bubbles = this.bubbles.filter((b) => b.life > 0).slice(-100);
  }

  private drawSteam(sim: Sim, L: Layout, dt: number) {
    if (!sim.paused && Math.random() < dt * 7) this.steam.push({ x: 26 + Math.random() * 60, y: L.panTop + 4, life: 1, phase: Math.random() * 6 });
    for (const s of this.steam) {
      if (!sim.paused) {
        s.y -= dt * 8;
        s.life -= dt * 0.9;
        s.phase += dt * 4;
      }
      this.ctx.fillStyle = `rgba(255,255,255,${(Math.max(0, s.life) * 0.5).toFixed(2)})`;
      const x = Math.round(s.x + Math.sin(s.phase) * 1.5);
      this.ctx.fillRect(x, Math.round(s.y), 1, 2);
      this.ctx.fillRect(x + 1, Math.round(s.y) - 2, 1, 1);
    }
    this.steam = this.steam.filter((s) => s.life > 0);
  }

  /** 집중 감시 판정 중: 엄마 눈에서 방 전체로 훑는 빛 (가려 주는 곳 없음) */
  /**
   * 엄마 시야: 눈에서 아이 줄까지 뻗는 또렷한 빛. 아이 줄에서의 폭이 곧 판정 범위다
   * (logic inSight: 시선 중심 MOM.BASE_X + gaze×GAZE_PX, 좌우 HALF_PX).
   * 보는 동작 전부 + 두리번(고개가 충분히 돌아갔을 때)에 그린다.
   */
  private drawFocusLight(sim: Sim, L: Layout, face: { x: number; eyeY: number }) {
    // 판정과 같은 함수(sightView)로 그린다: 뻗어 나오는 중(옅게) → 다 나오면 판정 시작
    const v = sightView(sim);
    if (!v) return;
    const { ctx, W } = this;
    // 두 눈에서 시작하는 사다리꼴 빛 → 아이 줄에서 판정 폭(시선 중심 ± HALF_PX)
    const ey = face.eyeY;
    const lx = face.x - 6;
    const rx = face.x + 5;
    const full = L.kidFeet + 2;
    const bottom = Math.round(ey + (full - ey) * v.reach);
    const kidRow = L.kidFeet - 14;
    const c = v.center;
    const fill = `rgba(255,248,200,${(0.26 * v.alpha).toFixed(3)})`;
    const edge = `rgba(255,212,60,${(0.85 * v.alpha).toFixed(3)})`;
    for (let y = ey + 1; y <= bottom; y++) {
      const t = (y - ey) / (kidRow - ey);
      const x0 = Math.round(lx + (c - SIGHT.HALF_PX - lx) * t);
      const x1 = Math.round(rx + (c + SIGHT.HALF_PX - rx) * t);
      const a = Math.max(0, x0 + 1);
      const b = Math.min(W - 1, x1 - 1);
      if (b >= a) {
        ctx.fillStyle = fill;
        ctx.fillRect(a, y, b - a + 1, 1);
      }
      if (x0 >= 0 && x0 < W) this.R(x0, y, 1, 1, edge);
      if (x1 >= 0 && x1 < W) this.R(x1, y, 1, 1, edge);
    }
  }

  /** 둥글고 깊은 대나무 소쿠리 + 키친타월. 전은 종류별로 모여 살짝 포개져 있다. */
  private drawBasket(sim: Sim, L: Layout) {
    const { CX: cx, RX: rx, RY: ry } = BASKET;
    const cy = L.basketY;
    const { ctx } = this;
    this.ell(cx + 2, cy + 5, rx, ry, 'rgba(60,40,30,0.22)');
    this.ell(cx, cy + 3, rx, ry, mix(P.basketDark, '#3b2620', 0.4));
    this.ell(cx, cy + 3, rx - 1, ry - 1, P.basketDark);
    ctx.fillStyle = mix(P.basketDark, '#3b2620', 0.25);
    for (let dy = 0; dy <= ry + 3; dy++) {
      const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - ((dy - 3) / (ry + 0.5)) ** 2)));
      for (let x = cx - hw + 1; x < cx + hw; x++) if ((x + dy * 2) % 4 === 0 && dy > ry - 4) ctx.fillRect(x, cy + dy, 1, 1);
    }
    this.ell(cx, cy, rx, ry, mix(P.basket, '#3b2620', 0.45));
    this.ell(cx, cy, rx - 1, ry - 1, P.basketLight);
    this.ell(cx, cy, rx - 3, ry - 2, P.basket);
    ctx.fillStyle = P.basketDark;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      ctx.fillRect(Math.round(cx + Math.cos(a) * (rx - 1.5)), Math.round(cy + Math.sin(a) * (ry - 1)), 1, 1);
    }
    this.ell(cx, cy + 1, rx - 4, ry - 3, P.basketDark);
    this.ell(cx, cy, rx - 6, ry - 4, P.towel);
    ctx.fillStyle = P.towelFold;
    for (const [x, y, w] of [[cx - 24, cy - 6, 6], [cx + 8, cy - 7, 8], [cx - 10, cy + 6, 7], [cx + 20, cy + 3, 5]]) ctx.fillRect(x, y, w, 1);
    for (const [x, y] of [[cx - 31, cy - 4], [cx + 29, cy - 6], [cx - 5, cy - 10]]) {
      this.R(x, y, 4, 2, P.towel);
      this.R(x, y + 2, 4, 1, P.towelFold);
    }
    // 손이 닿는 전에 작은 반짝임 (먹을 수 있는 곳 안내)
    const target = sim.phase === 'play' && !isMouthFull(sim) ? nearestSlot(sim, sim.kid.x) : -1;
    // 일반 전 먼저, 갓 부친 전은 김이 잘 보이게 맨 위에
    sim.slots.forEach((s, i) => {
      if (!s.has || s.fresh) return;
      this.jeon(s.type, s.x, cy + s.dy, s.variant);
      if (i === target && Math.floor(sim.clock * 3) % 2) this.R(s.x, cy + s.dy - 4, 1, 1, P.white);
    });
    sim.slots.forEach((s, i) => {
      if (!s.has || !s.fresh) return;
      this.jeon(s.type, s.x, cy + s.dy, s.variant);
      if (i === target && Math.floor(sim.clock * 3) % 2) this.R(s.x, cy + s.dy - 4, 1, 1, P.white);
    });
    // 갓 부친 전: 김이 모락모락 (세 줄기, 식기 2초 전부터 옅어짐)
    for (const s of sim.slots) {
      if (!s.has || !s.fresh) continue;
      const fade = s.heat > 2 ? 1 : 0.45;
      const y0 = cy + s.dy - 5;
      for (let w = 0; w < 3; w++) {
        const ph = (sim.clock * 1.1 + s.x * 0.37 + w * 0.33) % 1;
        const sx = s.x - 3 + w * 3 + Math.round(Math.sin(sim.clock * 3 + s.x + w * 2) * 1.5 * ph);
        const a = 0.95 * (1 - ph) * fade;
        this.R(sx, y0 - Math.round(ph * 10), 1, 2, `rgba(255,255,255,${a.toFixed(2)})`);
        if (ph < 0.6) this.R(sx + (w % 2 ? 1 : -1), y0 - Math.round(ph * 10) - 1, 1, 1, `rgba(255,255,255,${(a * 0.6).toFixed(2)})`);
      }
    }
    // 방금 리필된 종류: 반짝 뿅
    const r = sim.lastRefill;
    if (r && r.t < 0.7 && sim.phase === 'play') for (const gx of r.type < 0 ? BASKET.GROUP_X : [BASKET.GROUP_X[r.type]]) {
      for (let i = 0; i < 6; i++) {
        if ((Math.floor(r.t * 14) + i) % 2) continue;
        const a = (i / 6) * Math.PI * 2;
        this.R(Math.round(gx + Math.cos(a) * (6 + r.t * 8)), Math.round(cy + Math.sin(a) * (3 + r.t * 4)), 1, 1, P.yellow);
      }
    }
    for (let dy = ry - 3; dy <= ry; dy++) {
      const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / (ry + 0.5)) ** 2)));
      this.R(cx - hw, cy + dy, hw * 2 + 1, 1, dy === ry ? mix(P.basket, '#3b2620', 0.45) : dy === ry - 3 ? P.basketLight : P.basket);
    }
    ctx.fillStyle = P.basketDark;
    for (let x = cx - rx + 6; x < cx + rx - 5; x += 3) ctx.fillRect(x, cy + ry - 1, 1, 1);
  }

  /** 오빠: 화면을 가로질러 지나가다, 먹는 걸 보면 멈춰 서서 가리킨다 */
  /**
   * 오빠(뱀): 걷기 · 두리번(멈춤) · 발견('?') · 고자질(꼬리로 가리킴, '!'). 오빠는 고자질만 한다.
   * 걷는 방향으로 몸을 돌리고, 발견한 뒤엔 아이 쪽을 본다.
   */
  private drawOppa(sim: Sim, L: Layout) {
    const o = sim.oppa;
    if (o.phase !== 'walk' && o.phase !== 'pause' && o.phase !== 'spot' && o.phase !== 'point') return;
    const facingRight =
      o.phase === 'walk' ? o.dir > 0 : o.phase === 'pause' ? Math.floor(o.t / 0.4) % 2 === 0 : sim.kid.x >= o.x;
    const cx = Math.round(o.x);
    let top: number;
    if (this.oppaChar && this.oppaChar.walk.naturalWidth > 0) {
      // 마을 뱀 시트를 늘이거나 줄이지 않고 1:1로. 발끝을 내 캐릭터 발끝 줄에 맞춘다
      const side = facingRight ? 2 : 1;
      const f =
        o.phase === 'walk'
          ? sheetFrame(this.oppaChar, 'walk', side, sim.clock)
          : o.phase === 'point'
            ? sheetFrame(this.oppaChar, 'idle', 0, sim.clock, Math.floor(o.t / 0.15) % 2 ? -2 : 0) // 앞을 보고 콩콩 (엄마한테 이르기)
            : sheetFrame(this.oppaChar, 'idle', side, sim.clock);
      const x = cx - CELL / 2;
      top = L.kidFeet - CELL - 1 + f.dy;
      this.ctx.fillStyle = 'rgba(60,40,30,0.22)';
      this.ctx.fillRect(x + 8, L.kidFeet - 1, CELL - 16, 2);
      this.ctx.drawImage(f.img, f.sx, f.sy, CELL, CELL, x, top, CELL, CELL);
      top += 4;
    } else {
      const pose: OppaPose = o.phase === 'point' ? 'point' : o.phase === 'walk' ? (Math.floor(sim.clock * 8) % 2 ? 'walkA' : 'walkB') : 'walkA';
      const img = this.oppaSprites[pose];
      const x = cx - Math.floor(OPPA_W / 2);
      top = L.kidFeet - 3 - OPPA_H;
      if (facingRight) this.ctx.drawImage(img, x, top);
      else {
        this.ctx.save();
        this.ctx.translate(x + OPPA_W, top);
        this.ctx.scale(-1, 1);
        this.ctx.drawImage(img, 0, 0);
        this.ctx.restore();
      }
    }
    if (o.phase === 'spot') this.bubble(cx, top - 12, GLYPH_Q, '#fff6c8', P.ink);
    else if (o.phase === 'point') this.bubble(cx, top - 12, GLYPH_EX, P.red, P.white);
  }

  /** 지금 아이 동작 */
  private kidPose(sim: Sim): KidLook {
    const k = sim.kid;
    const frame: 0 | 1 = Math.floor(sim.clock * 4) % 2 ? 1 : 0;
    if (sim.phase === 'end' || sim.phase === 'result') {
      if (sim.gameOver) return { pose: 'busted', frame: 0 };
      if (sim.cleared) return { pose: 'joy', frame };
    }
    if (k.stun > 0) return { pose: 'panic', frame: 0 };
    if (k.eat === 'chew') return { pose: Math.floor(sim.clock * 7) % 2 ? 'chewB' : 'chewA', frame: 0 };
    if (k.eat === 'swallow') return { pose: 'swallow', frame: 0 };
    if (k.headDown || k.eat === 'reach') return { pose: 'duck', frame: 0 };
    if (k.smug) return { pose: k.smug, frame };
    if (k.moving) return { pose: 'walk', frame: Math.floor(sim.clock * 8) % 2 ? 1 : 0 };
    return { pose: 'idle', frame: 0 };
  }

  /**
   * 아이: 화면 맨 앞에서 소쿠리를 향해 앉은 비스듬한 뒷모습 (옆얼굴이 살짝 보임).
   * 버튼을 누르면 몸을 숙여 소쿠리 앞 테두리를 짚고(전이 하나 사라짐) → 고개를 돌려 볼 빵빵 오물오물 → 꿀꺽. 팔을 길게 뻗지 않는다.
   */
  private drawKid(sim: Sim, L: Layout) {
    const look = this.kidPose(sim);
    let x = Math.round(sim.kid.x) - Math.floor(KID_W / 2);
    // 먹을 때는 소쿠리 쪽으로 몸을 쑥 숙인다 (팔을 뻗지 않음)
    const y = L.kidTop + (look.pose === 'walk' ? look.frame : look.pose === 'duck' ? -3 : 0);
    if ((look.pose === 'panic' && sim.kid.stun > KID.STUN - 0.8) || (look.pose === 'busted' && sim.phaseTime < 0.6)) x += Math.floor(sim.clock * 30) % 2 ? 1 : -1;
    this.ctx.fillStyle = 'rgba(60,40,30,0.25)';
    this.ctx.fillRect(x + 6, L.kidFeet - 1, KID_W - 12, 2);
    if (this.char && this.char.walk.naturalWidth > 0) {
      // 내 캐릭터 (마을 시트 32×32, 발끝을 아이 자리 발끝에 맞춤)
      const f = charFrame(this.char, look, sim.clock, sim.kid.smugT);
      this.ctx.drawImage(f.img, f.sx, f.sy, CELL, CELL, x + Math.floor((KID_W - CELL) / 2), y + (KID_H - CELL) - 1 + f.dy, CELL, CELL);
    } else this.ctx.drawImage(this.kidSprite(look), x, y);
  }

  /** 아이 머리 위 연출: 휘파람 음표, 당황 땀, 감시 예고 중 식은땀, 성공 반짝이, 바삭 부스러기 */
  private drawKidEffects(sim: Sim, L: Layout) {
    const k = sim.kid;
    const look = this.kidPose(sim);
    const x = Math.round(k.x) - Math.floor(KID_W / 2);
    const y = L.kidTop;
    if (look.pose === 'chewA' || look.pose === 'chewB') {
      if (k.mouthType >= 0 && JEON_TYPES[k.mouthType].noise === 'crunch' && Math.floor(sim.clock * 10) % 3 === 0) {
        this.R(x + KID_W - 3, y + 16 + (Math.floor(sim.clock * 10) % 2), 1, 1, '#f2cf6e');
        this.R(x + 2, y + 17, 1, 1, '#f2cf6e');
      }
    }
    // 뜨거운 전을 물고 있음: 호호~ 입김과 김이 모락모락
    if ((look.pose === 'chewA' || look.pose === 'chewB' || look.pose === 'swallow') && k.mouthFresh) {
      for (let i = 0; i < 3; i++) {
        const ph = (sim.clock * 1.4 + i / 3) % 1;
        const sx = Math.round(k.x + (i - 1) * 4 + Math.sin(sim.clock * 4 + i * 2) * 1.5);
        const sy = Math.round(y + 10 - ph * 12);
        const a = (0.9 * (1 - ph)).toFixed(2);
        this.R(sx, sy, 2, 1, `rgba(255,255,255,${a})`);
        this.R(sx + 1, sy - 1, 1, 1, `rgba(255,255,255,${a})`);
      }
    }
    if (look.pose === 'swallow') {
      this.R(x + KID_W / 2 - 1, y + 24, 3, 1, P.white);
      this.R(x + KID_W / 2, y + 25, 1, 1, P.white);
    }
    if (look.pose === 'joy') {
      for (let i = 0; i < 4; i++) {
        if ((Math.floor(sim.clock * 6) + i) % 2) continue;
        const a = (i / 4) * Math.PI * 2 + sim.clock;
        this.R(Math.round(k.x + Math.cos(a) * 18), Math.round(y + 8 + Math.sin(a) * 10), 1, 1, P.yellow);
      }
    }
    if (sim.phase !== 'play') return;
    if (k.smug === 'whistle') {
      const t = k.smugT;
      this.glyph(t % 0.8 < 0.4 ? GLYPH_NOTE : GLYPH_NOTE2, x + KID_W - 2, y + 4 - Math.round((t % 0.8) * 8), P.ink);
    } else if (k.smug === 'toeTap' && Math.floor(sim.clock * 4) % 2) {
      this.glyph(GLYPH_NOTE, x - 4, y + 2, P.ink);
    }
    if (look.pose === 'panic') {
      if (k.stun > KID.STUN - 0.8) {
        this.bubble(x + KID_W / 2, y - 12, GLYPH_EX, P.red, P.white);
        this.sweat(x + KID_W - 2, y + 4, sim.clock);
      } else {
        // 꽁꽁 얼어붙음: 하늘색 눈송이가 둘레에서 반짝
        for (let i = 0; i < 6; i++) {
          if ((Math.floor(sim.clock * 5) + i) % 3 === 0) continue;
          const a = (i / 6) * Math.PI * 2 + sim.clock * 0.6;
          const sx = Math.round(k.x + Math.cos(a) * (KID_W / 2 + 2));
          const sy = Math.round(y + 14 + Math.sin(a) * 12);
          this.R(sx, sy - 1, 1, 3, '#bfe4ff');
          this.R(sx - 1, sy, 3, 1, '#bfe4ff');
          this.R(sx, sy, 1, 1, '#ffffff');
        }
      }
      return;
    }
    // 하늘색 땀: 의심도가 오를수록 많이 (50↑ 한 방울, 75↑ 두 방울), 엄마가 보려는데 먹고 있으면 식은땀
    if (k.stun > 0 || isFever(sim)) return;
    const drops = sim.suspicion >= 75 ? 2 : sim.suspicion >= 50 ? 1 : 0;
    const cold = isEating(sim) && isFocus(sim.mom.state) && sim.mom.state !== 'focusSweep' && sim.mom.state !== 'focusStare';
    if (drops >= 1 || cold) this.sweat(x + KID_W - 2, y + 4, sim.clock);
    if (drops >= 2 || (cold && drops >= 1)) this.sweat(x + 2, y + 6, sim.clock + 0.4);
  }

  private sweat(x: number, y: number, clock: number) {
    const dy = Math.floor(clock * 4) % 3;
    this.R(x, y + dy, 1, 1, '#bfe4ff');
    this.R(x - 1, y + dy + 1, 3, 2, '#7cc4f4');
    this.R(x, y + dy + 3, 1, 1, '#4a9ad8');
  }

  /**
   * 엄마 머리 위 신호. 후반(의심도 숨김)에는 수치 대신 ?(높음) / !(매우 높음)으로만 알려 준다.
   * 의심 감시·손님 소리에는 빨간 '!', 수상한 표정(집중 감시 전조)에는 '?'.
   */
  private drawSignals(sim: Sim, face: { x: number; top: number }) {
    const state = this.momState(sim);
    const top = face.top + HAIR_TOP;
    if (state === 'angry' && Math.floor(sim.clock * 6) % 2) {
      this.R(face.x - 16, top - 4, 2, 2, P.white);
      this.R(face.x + 15, top - 5, 2, 2, P.white);
    }
    if (sim.mom.away >= 0.999 && state !== 'happy') return;
    // 머리 오른쪽 위 (엄마 말풍선과 겹치지 않게)
    const bx = Math.min(this.W - 6, Math.max(6, face.x + 20));
    const by = Math.max(1, top - 4);
    if (state === 'happy') {
      if (sim.mom.t < 1.0) return;
      for (let i = 0; i < 3; i++) {
        const ph = (sim.clock * 0.8 + i / 3) % 1;
        this.glyph(GLYPH_HEART, Math.round(face.x - 14 + i * 12), Math.round(top - 4 - ph * 10), i % 2 ? '#ff7f9a' : '#ff9ab0');
      }
      return;
    }
    if (sim.phase !== 'play') return;
    // 집중 감시의 큰 빨간 느낌표는 화면(DOM)이 그린다
    if (state === 'suspectTurn' || state === 'suspectWatch') return;
    if (state === 'leaveAlert') {
      this.bubble(bx, by, GLYPH_EX, P.red, P.white);
      return;
    }
    if (state === 'focusSuspect') {
      // '?'는 엄마가 먼저 훑을 쪽에 뜬다
      const qx = Math.min(this.W - 6, Math.max(6, face.x + sim.mom.side * 20));
      this.bubble(qx, by, GLYPH_Q, P.white, P.ink);
      return;
    }
    if (!sim.gaugeHidden || state !== 'cook') return;
    if (sim.suspicion >= SUSPICION.HINT_EXCLAIM) this.bubble(bx, by, GLYPH_EX, '#ffd2c8', P.red);
    else if (sim.suspicion >= SUSPICION.HINT_QUESTION) this.bubble(bx, by, GLYPH_Q, P.white, P.ink);
  }

  private drawParticles(dt: number, paused: boolean) {
    for (const p of this.particles) {
      if (!paused) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 40 * dt;
        p.life -= dt;
      }
      if (p.life <= 0) continue;
      this.ctx.fillStyle = p.color;
      this.ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }
}
