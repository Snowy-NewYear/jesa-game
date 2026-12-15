import type { SmugPose } from './logic';

// 캐릭터·음식 도트 스프라이트. 둥근 도형을 겹쳐 그린 뒤 윤곽선을 자동으로 넣어
// 손으로 찍은 도트처럼 깔끔한 윤곽을 만든다. (한 번만 만들어 두고 재사용)
//
// 캐릭터는 모두 머리가 크고 몸이 작은 2~2.5등신 SD 비율, 같은 픽셀 크기.
// 윤곽선은 검정이 아니라 각 부위 색을 어둡게 한 색(셀아웃)이라 부드럽다.
// 원근: 멀리 앉은 엄마 < 가장 가까운 아이 (어린이라 엄마보다 작음).

export interface Tone {
  base: string;
  light?: string;
  shade?: string;
}
type Fill = string | Tone;
interface Px {
  c: string;
  z: number;
  /** 앞에 겹친 부위와의 경계에 선을 그을지 */
  line: boolean;
}

/** 윤곽선을 만들 때 섞는 따뜻한 짙은 갈색 */
const INK = '#3b2620';

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** 두 색을 t 비율로 섞는다 (#rrggbb) */
export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export class PixelSprite {
  px: (Px | null)[];
  /** 모든 좌표에 더하는 가로 여백 (튀어나오는 부위를 위해 캔버스를 넓힐 때) */
  ox = 0;
  /** 도형 좌표·크기 배율: 같은 그림을 비율을 유지한 채 작게 그릴 때 (윤곽선 두께는 그대로 1칸) */
  scale = 1;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.px = new Array(w * h).fill(null);
  }

  private put(x: number, y: number, c: string, z: number, line: boolean) {
    x = Math.round(x + this.ox);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[y * this.w + x] = { c, z, line };
  }
  private S(v: number) {
    return v * this.scale;
  }

  /** 왼쪽 위가 밝고 오른쪽 아래가 어두운 3톤 음영 */
  private pick(f: Fill, u: number, v: number) {
    if (typeof f === 'string') return f;
    const s = u * 0.55 + v * 0.85;
    if (f.shade && s > 0.5) return f.shade;
    if (f.light && s < -0.6) return f.light;
    return f.base;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, f: Fill, z: number, line = true) {
    cx = this.S(cx);
    cy = this.S(cy);
    rx = Math.max(1, Math.round(this.S(rx)));
    ry = Math.max(1, Math.round(this.S(ry)));
    for (let dy = -ry; dy <= ry; dy++) {
      const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / (ry + 0.5)) ** 2)));
      for (let dx = -hw; dx <= hw; dx++) this.put(cx + dx, cy + dy, this.pick(f, dx / Math.max(1, rx), dy / Math.max(1, ry)), z, line);
    }
    return this;
  }

  rect(x: number, y: number, w: number, h: number, f: Fill, z: number, line = true) {
    x = this.S(x);
    y = this.S(y);
    w = Math.max(1, Math.round(this.S(w)));
    h = Math.max(1, Math.round(this.S(h)));
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) this.put(x + i, y + j, this.pick(f, ((i + 0.5) / w) * 2 - 1, ((j + 0.5) / h) * 2 - 1), z, line);
    return this;
  }

  line(x0: number, y0: number, x1: number, y1: number, width: number, f: Fill, z: number, line = true) {
    [x0, y0, x1, y1] = [this.S(x0), this.S(y0), this.S(x1), this.S(y1)];
    width = Math.max(1, Math.round(this.S(width)));
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    const lo = -Math.floor((width - 1) / 2);
    const hi = Math.ceil((width - 1) / 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      for (let oy = lo; oy <= hi; oy++) for (let ox = lo; ox <= hi; ox++) this.put(cx + ox, cy + oy, this.pick(f, 0, 0), z, line);
    }
    return this;
  }

  /** 바깥 윤곽선 + 앞에 겹친 부위와의 경계선 */
  outline(outer: string, inner: string) {
    const { w, h } = this;
    const out = this.px.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = this.px[y * w + x];
        if (!p) continue;
        let edge = false;
        let seam = false;
        for (const [dx, dy] of N4) {
          const nx = x + dx;
          const ny = y + dy;
          const q = nx < 0 || ny < 0 || nx >= w || ny >= h ? null : this.px[ny * w + nx];
          if (!q) {
            edge = true;
            break;
          }
          if (q.z > p.z && q.line) seam = true;
        }
        if (edge) out[y * w + x] = { ...p, c: outer };
        else if (seam) out[y * w + x] = { ...p, c: inner };
      }
    }
    this.px = out;
    return this;
  }

  /** 부드러운 윤곽선: 바깥은 그 부위 색을 진하게, 겹친 경계는 살짝만 어둡게 */
  softOutline() {
    const { w, h } = this;
    const out = this.px.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = this.px[y * w + x];
        if (!p) continue;
        let edge = false;
        let seam = false;
        for (const [dx, dy] of N4) {
          const nx = x + dx;
          const ny = y + dy;
          const q = nx < 0 || ny < 0 || nx >= w || ny >= h ? null : this.px[ny * w + nx];
          if (!q) {
            edge = true;
            break;
          }
          if (q.z > p.z && q.line) seam = true;
        }
        if (edge) out[y * w + x] = { ...p, c: mix(p.c, INK, 0.62) };
        else if (seam) out[y * w + x] = { ...p, c: mix(p.c, INK, 0.38) };
      }
    }
    this.px = out;
    return this;
  }

  /** 윤곽선 처리 뒤에 찍는 세부 점 */
  dot(x: number, y: number, c: string) {
    this.put(this.S(x), this.S(y), c, 99, false);
    return this;
  }
  dots(list: ReadonlyArray<readonly [number, number]>, c: string) {
    for (const [x, y] of list) this.dot(x, y, c);
    return this;
  }

  /** 행마다 채워진 가로 범위 (시선 가림 계산용) */
  rowSpans(): Array<[number, number] | null> {
    const spans: Array<[number, number] | null> = [];
    for (let y = 0; y < this.h; y++) {
      let a = -1;
      let b = -1;
      for (let x = 0; x < this.w; x++) {
        if (!this.px[y * this.w + x]) continue;
        if (a < 0) a = x;
        b = x;
      }
      spans.push(a < 0 ? null : [a, b]);
    }
    return spans;
  }

  toCanvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    const g = c.getContext('2d')!;
    this.px.forEach((p, i) => {
      if (!p) return;
      g.fillStyle = p.c;
      g.fillRect(i % this.w, Math.floor(i / this.w), 1, 1);
    });
    return c;
  }
}

// ───────── 색 ─────────

export const C = {
  skin: { base: '#f7d5bc', light: '#fde6d3', shade: '#ecbc9e' },
  blush: '#f3a6a2',
  eye: '#4a3430',
  mouth: '#c9726a',
  red: '#d9645a',
  // 엄마: 눈꽃마을 전 부치기 마당의 곱슬머리 돼지 엄마 (v_mom 색), 크림색 앞치마
  momHair: { base: '#966248', light: '#c48c68', shade: '#744838' },
  pig: { base: '#ffd2d3', light: '#ffe5e4', shade: '#f6b4bc' },
  pigAngry: { base: '#ffa2a6', light: '#ffbcbe', shade: '#f2868e' },
  snout: { base: '#f6aab8', light: '#ffc4cc', shade: '#ee96a8' },
  nostril: '#b4566a',
  momApron: { base: '#fff6e6', light: '#ffffff', shade: '#ece2d0' },
  // 오빠: 눈꽃마을 뱀 (v_snake 색)
  snake: { base: '#cde8b2', light: '#e5f5d4', shade: '#aed396' },
  snakeBelly: { base: '#fff3d4', light: '#fffbea', shade: '#f2deae' },
  // 아이: 연날리기 아이와 같은 색동저고리·분홍 치마, 양쪽 똥머리에 빨간 댕기
  kidHair: { base: '#3e302c', light: '#5c4943', shade: '#2e2320' },
  jacket: { base: '#8fb59a', light: '#a9caaf', shade: '#769c82' },
  skirt: { base: '#e7a0aa', light: '#f2bcc3', shade: '#d18592' },
  sole: '#6a5650',
  saekdong: ['#d9645a', '#f2d27a', '#6d8cc0'],
} as const;

// 엄마(돼지 엄마) 그림은 momArt.ts — 눈꽃마을 v_mom 그림을 그대로 쓴다.

// ───────── 아이 (비스듬한 뒷모습, 소쿠리 앞에 무릎 꿇고 앉음) ─────────
// 화면 맨 앞에서 소쿠리를 향해 앉아 있다. 머리 오른쪽으로 옆얼굴(눈·볼·입)이 살짝 보이는 3/4 뒷모습.
// 먹을 때는 고개를 더 돌려 빵빵한 볼이 보인다. 머리가 크고 몸이 작은 2등신, 양쪽 똥머리에 빨간 댕기, 색동저고리.
// 아래 좌표는 24×28 기준을 KID_SCALE배로 그린다.

/** 아이 동작 (모션) */
export type KidPose =
  | 'idle' // 기본 대기
  | 'walk' // 좌우 이동 (2프레임)
  | 'duck' // 몸을 숙여 전 집기 (손은 소쿠리 테두리에)
  | 'chewA' // 볼 빵빵 오물오물 1
  | 'chewB' // 볼 빵빵 오물오물 2
  | 'swallow' // 꿀꺽
  | 'panic' // 당황 (감시에 걸림)
  | 'busted' // 발각 (게임 오버)
  | 'joy' // 성공 기쁨 (2프레임)
  | SmugPose; // 시치미 떼기: 휘파람 · 천장 보기 · 머리 긁적 · 뒷짐 · 콧노래 흔들기

export interface KidLook {
  pose: KidPose;
  frame: 0 | 1;
}
export const KID_SCALE = 1.25;
export const KID_W = Math.round(27 * KID_SCALE);
export const KID_H = Math.round(29 * KID_SCALE);

export function buildKid({ pose, frame }: KidLook): PixelSprite {
  const s = new PixelSprite(KID_W, KID_H);
  s.scale = KID_SCALE;
  s.ox = 1;
  const sway = pose === 'toeTap' ? (frame ? 1 : -1) : 0;
  const cx = 12 + sway;
  const hy = pose === 'duck' ? 10 : pose === 'lookUp' ? 8 : pose === 'joy' ? 8 + frame : 9; // 머리 중심
  const bob = pose === 'walk' ? frame : pose === 'duck' ? 1 : 0;
  // 얼굴을 얼마나 돌렸나: 먹을 때·표정이 중요할 때 더 많이 보인다
  const turned = ['chewA', 'chewB', 'swallow', 'whistle', 'lookUp', 'panic', 'busted', 'joy', 'scratch', 'handsBack'].includes(pose);
  const fx = cx + (turned ? 6 : 5); // 옆얼굴 중심

  // 무릎 꿇고 앉은 치마 + 발바닥 (발끝 톡톡: 오른발이 들썩)
  s.ellipse(12, 26, 10, 3, C.skirt, 0);
  s.ellipse(7, 28, 2, 1, C.sole, 1);
  s.ellipse(17, pose === 'toeTap' && frame ? 26 : 28, 2, 1, C.sole, 1);
  // 작은 몸통 (저고리 등)
  s.ellipse(12, 21 + bob, 7, 5, C.jacket, 2);
  // 팔
  const arm = (x: number, y: number) => s.ellipse(x, y, 2, 3, C.jacket, 3);
  const hand = (x: number, y: number) => s.ellipse(x, y, 1, 1, C.skin, 3.5);
  switch (pose) {
    case 'panic':
      arm(3, 15); arm(21, 15); hand(3, 12); hand(21, 12);
      break;
    case 'joy':
      arm(3, 13 - frame); arm(21, 13 - frame); hand(3, 10 - frame); hand(21, 10 - frame);
      break;
    case 'busted':
      // 오른손으로 볼을 감싸며 깜짝, 왼팔은 움찔
      arm(4, 18); hand(4, 15); arm(20, 16); hand(fx + 3, hy + 5);
      break;
    case 'scratch':
      arm(5, 22); hand(6, 25);
      arm(20, 14); hand(18, hy - 5 + frame);
      break;
    case 'handsBack':
      // 뒷짐: 등 뒤에서 두 손을 모음 (뒷모습이라 잘 보인다)
      s.ellipse(7, 21, 2, 2, C.jacket, 3);
      s.ellipse(17, 21, 2, 2, C.jacket, 3);
      s.ellipse(11, 24, 1, 1, C.skin, 3.5);
      s.ellipse(13, 24, 1, 1, C.skin, 3.5);
      break;
    case 'duck':
      // 두 손은 앞의 소쿠리 테두리를 짚음 (그림에서 따로) — 팔은 앞으로 올라가 머리 뒤에 가려짐
      arm(5, 18); arm(19, 18);
      break;
    case 'walk':
      arm(5, 22 + frame); arm(19, 23 - frame); hand(6, 25 + frame); hand(18, 26 - frame);
      break;
    default:
      arm(5, 22 + bob); arm(19, 22 + bob); hand(6, 25 + bob); hand(18, 25 + bob);
  }
  // 큰 머리: 똥머리 → 뒷머리 → 돌린 옆얼굴
  s.ellipse(cx - 8, hy - 6, 3, 3, C.kidHair, 3.8);
  s.ellipse(cx + 7, hy - 7, 3, 3, C.kidHair, 3.8);
  s.ellipse(cx, hy, 10, 9, C.kidHair, 4);
  s.ellipse(fx, hy + 2, turned ? 5 : 4, 5, C.skin, 4.5, false);
  // 볼 빵빵: 옆얼굴 바깥으로 볼록
  if (pose === 'chewA' || pose === 'chewB') {
    const r = pose === 'chewB' ? 3 : 2;
    s.ellipse(fx + 4, hy + 4, r, r, C.skin, 4.6, false);
  }
  // 옆얼굴 위 앞머리 몇 가닥
  s.rect(fx - 3, hy - 3, 5, 2, C.kidHair, 4.7, false);
  // 땋아 내린 뒷머리 + 댕기
  s.rect(cx - 2, hy + 7, 3, 5, C.kidHair, 5);
  s.softOutline();

  // ── 세부 (윤곽선 뒤) ──
  const ink = C.eye;
  const ex = fx + 2; // 눈
  const ey = hy + 1;
  s.dots([[cx - 7, hy - 3], [cx - 6, hy - 3], [cx + 6, hy - 4], [cx + 7, hy - 4]], C.red); // 똥머리 댕기
  s.dots([[cx - 2, hy + 12], [cx - 1, hy + 12], [cx, hy + 12], [cx - 1, hy + 13]], C.red); // 땋은 머리 댕기
  s.dots([[cx - 5, hy - 6], [cx - 4, hy - 7], [cx - 3, hy - 7], [cx - 6, hy - 4]], C.kidHair.light); // 머리 윤기
  if (pose !== 'handsBack' && pose !== 'duck' && pose !== 'panic' && pose !== 'joy' && pose !== 'busted') {
    C.saekdong.forEach((col, i) => {
      s.dot(5, 20 + bob + i, col);
      s.dot(19, 20 + bob + i, col);
    });
  }
  // 볼터치
  const chew = pose === 'chewA' || pose === 'chewB';
  s.dots([[ex + 1 + (chew ? 2 : 0), ey + 2], [ex + 2 + (chew ? 2 : 0), ey + 2]], C.blush);
  const M = C.mouth;
  switch (pose) {
    case 'chewA':
    case 'chewB':
      // 눈 감고 오물오물
      s.dots([[ex - 1, ey + 1], [ex, ey], [ex + 1, ey + 1]], ink);
      s.dots(pose === 'chewA' ? [[ex + 3, ey + 4], [ex + 4, ey + 4]] : [[ex + 3, ey + 5], [ex + 4, ey + 4]], M);
      break;
    case 'swallow':
      s.dots([[ex - 1, ey + 1], [ex, ey + 1]], ink);
      s.dot(ex + 3, ey + 4, M);
      break;
    case 'duck':
      // 고개 숙여 소쿠리를 내려다봄
      s.dot(ex, ey + 1, ink);
      break;
    case 'whistle':
      s.dots([[ex - 1, ey + 1], [ex, ey + 1]], ink);
      s.dots([[ex + 3, ey + 3], [ex + 3, ey + 4], [ex + 4, ey + 3], [ex + 4, ey + 4]], M);
      break;
    case 'lookUp':
      s.dots([[ex, ey - 2], [ex, ey - 1]], ink);
      s.dots([[ex + 2, ey + 3], [ex + 3, ey + 3]], M);
      break;
    case 'scratch':
    case 'handsBack':
      s.dots([[ex - 1, ey + 1], [ex, ey], [ex + 1, ey + 1]], ink);
      s.dots([[ex + 2, ey + 3], [ex + 3, ey + 4]], M);
      break;
    case 'toeTap':
      s.dots([[ex + (frame ? 1 : 0), ey], [ex + (frame ? 1 : 0), ey + 1]], ink);
      s.dot(ex + 3, ey + 3, M);
      break;
    case 'panic':
    case 'busted':
      s.dots([[ex - 1, ey - 1], [ex, ey - 1], [ex - 1, ey], [ex, ey], [ex - 1, ey + 1], [ex, ey + 1]], ink);
      s.dot(ex - 1, ey - 1, '#ffffff');
      s.dots(pose === 'busted' ? [[ex + 2, ey + 3], [ex + 3, ey + 3], [ex + 2, ey + 4], [ex + 3, ey + 4]] : [[ex + 2, ey + 3], [ex + 3, ey + 4]], '#8a3a34');
      break;
    case 'joy':
      s.dots([[ex - 1, ey + 1], [ex, ey], [ex + 1, ey + 1]], ink);
      s.dots([[ex + 1, ey + 3], [ex + 2, ey + 4], [ex + 3, ey + 4], [ex + 4, ey + 3]], '#8a3a34');
      break;
    default:
      // 평소: 소쿠리를 바라보는 작은 점 눈
      s.dots([[ex, ey], [ex, ey + 1]], ink);
      s.dot(ex + 2, ey + 3, M);
  }
  return s;
}

// ───────── 오빠 = 뱀 (똬리 틀고 스르륵 다님, 오른쪽을 향함, 24×34) ─────────
// 눈꽃마을 뱀 캐릭터. 큰 동그란 머리 + 크림색 배 줄무늬 똬리, 얄미운 웃음.
// 걷기: 머리와 똬리가 반대로 출렁, 고자질: 꼬리를 쳐들어 아이 쪽을 가리킴.

export type OppaPose = 'walkA' | 'walkB' | 'point';
export const OPPA_W = 24;
export const OPPA_H = 34;

export function buildOppa(pose: OppaPose): PixelSprite {
  const s = new PixelSprite(OPPA_W, OPPA_H);
  const sway = pose === 'walkA' ? 1 : pose === 'walkB' ? -1 : 0;
  // 꼬리: 걷기 땐 뒤(왼쪽)에서 살랑, 고자질할 땐 앞(오른쪽)으로 쳐들어 가리킴
  if (pose === 'point') {
    s.line(17, 30, 21, 25, 3, C.snake, 0);
    s.line(21, 25, 22, 17, 3, C.snake, 0);
    s.ellipse(22, 16, 1, 1, C.snake, 0);
  } else {
    s.line(5, 30, 2, 26 + sway, 3, C.snake, 0);
    s.ellipse(2, 25 + sway, 1, 1, C.snake, 0);
  }
  // 똬리 (아래 큰 고리 → 위 작은 고리)
  s.ellipse(12 - sway, 30, 9, 3, C.snake, 1);
  s.ellipse(12 + sway, 25, 7, 3, C.snake, 2);
  s.ellipse(13 + sway, 21, 5, 3, C.snake, 2.2); // 목
  // 배 (크림색 줄무늬)
  s.ellipse(13 - sway, 31, 6, 1, C.snakeBelly, 1.5, false);
  s.ellipse(14 + sway, 23, 3, 4, C.snakeBelly, 2.5, false);
  // 큰 동그란 머리 (옆을 향한 3/4 얼굴)
  s.ellipse(13, 11, 10, 9, C.snake, 3);
  s.softOutline();
  // 머리 위 무늬
  s.dots([[9, 4], [8, 5], [10, 5], [9, 6], [15, 4], [14, 5], [16, 5], [15, 6]], C.snake.shade);
  s.dots([[7, 7], [12, 3]], C.snake.light);
  // 배 줄무늬
  for (const y of [21, 23, 25]) s.dots([[13 + sway, y], [14 + sway, y], [15 + sway, y]], '#f2deae');
  // 얄미운 표정: 실눈 웃음, 씩 웃는 입, 볼터치
  s.dots([[14, 11], [15, 10], [16, 11]], C.eye);
  s.dots([[19, 11], [20, 10], [21, 11]], C.eye);
  s.dots([[16, 15], [17, 16], [18, 16], [19, 15]], '#8a3a34');
  s.dots([[17, 15], [18, 15]], '#ffffff');
  s.dots([[13, 13], [14, 13], [21, 13], [22, 13]], '#ffaab0');
  return s;
}

// ───────── 전 (종류마다 따로 그린 스프라이트, JEON_TYPES 순서) ─────────
// 전 6종(애호박전·동태전·동그랑땡·꼬치전·표고전·감자전)을 마을 그림처럼 짙은 밤색 테두리 + 아래 두께 한 줄로.
// 크기 12×10 (윗면 12×9 + 두께 1)

const JEON_ART: Record<number, { rows: string[]; colors: Record<string, string> }> = {
  // 애호박전: 연두 껍질 테두리 + 살구빛 속 + 초록·빨강 잎 고명
  0: {
    rows: [
      '...xxxxxx...',
      '..xGGGGGGx..',
      '.xGPPppppGx.',
      'xGppkpprppGx',
      'xGppkpprppGx',
      'xGpppkrpppGx',
      'xGppppppppGx',
      '.xGppppppGx.',
      '..xGGGGGGx..',
      '...xxxxxx...',
    ],
    colors: {'x':  '#733d2f', 't':  '#7f9a3c', 'G':  '#a9c75c', 'p':  '#ffcf86', 'P':  '#ffe2ac', 'k':  '#2f7a3e', 'r':  '#c8423a'},
  },
  // 동태전: 둥근 네모 크림색 + 초록·빨강 잎 고명
  1: {
    rows: [
      '..xxxxxxxx..',
      '.xCCCCCCCCx.',
      'xCccccccccCx',
      'xCcckccrccCx',
      'xCcckccrccCx',
      'xCccckrcccCx',
      'xCccccccccCx',
      'xCccccccccCx',
      '.xCCCCCCCCx.',
      '..xxxxxxxx..',
    ],
    colors: {'x':  '#733d2f', 't':  '#d9a85e', 'C':  '#f6cf8c', 'c':  '#ffeebc', 'k':  '#2f7a3e', 'r':  '#c8423a'},
  },
  // 동그랑땡: 주황 동그라미 + 쑥갓 잎
  2: {
    rows: [
      '...xxxxxx...',
      '..xOOOOOOx..',
      '.xOookkooOx.',
      'xOookkkkooOx',
      'xOoookkoooOx',
      'xOookkkkooOx',
      'xOoooKkoooOx',
      '.xOooooooOx.',
      '..xOOOOOOx..',
      '...xxxxxx...',
    ],
    colors: {'x':  '#733d2f', 't':  '#c9822e', 'O':  '#f2a64e', 'o':  '#fbbd68', 'k':  '#236e3a', 'K':  '#18502a'},
  },
  // 꼬치전: 노랑·초록·분홍·주황 줄 + 나무 꼬치
  3: {
    rows: [
      '.....s......',
      '.xxxxxxxxxx.',
      'xYYYYsYYYYYx',
      'xGGGGsGGGGGx',
      'xPPPPsPPPPPx',
      'xRRRRsRRRRRx',
      'xRRRRsRRRRRx',
      '.xxxxxxxxxx.',
      '.....s......',
      '.....s......',
    ],
    colors: {'x':  '#733d2f', 's':  '#b9783e', 'Y':  '#f7e33a', 'G':  '#1f8a3c', 'P':  '#ffe0c8', 'R':  '#ee6f5f'},
  },
  // 표고전: 진한 밤색 버섯 + 크림색 꽃 칼집
  4: {
    rows: [
      '...xxxxxx...',
      '..xbbwwbbx..',
      '.xbwbwwbwbx.',
      'xbbbwwwwbbbx',
      'xbwwwbbwwwbx',
      'xbbbwwwwbbbx',
      'xbbwbwwbwbbx',
      '.xbbbwwbbbx.',
      '..xbbbbbbx..',
      '...xxxxxx...',
    ],
    colors: {'x':  '#3a2010', 't':  '#2a170b', 'b':  '#5a3416', 'w':  '#ffe8b4'},
  },
  // 감자전: 노릇한 노란 동그라미
  5: {
    rows: [
      '...xxxxxx...',
      '..xYYYYYYx..',
      '.xYyyyyyyYx.',
      'xYyyLLyyyyYx',
      'xYyLyyyyyyYx',
      'xYyyyyyyyyYx',
      'xYyyyyyyyyYx',
      '.xYyyyyyyYx.',
      '..xYYYYYYx..',
      '...xxxxxx...',
    ],
    colors: {'x':  '#733d2f', 't':  '#c98f1c', 'Y':  '#f8d25a', 'y':  '#f2bf30', 'L':  '#ffe08a'},
  },
};

/**
 * 전 스프라이트. variant 0~5 = 뒤집기(×2) × 기울기(-,0,+) 조합으로
 * 하나하나 놓인 방향이 조금씩 달라 보이게 한다. pale = 아직 덜 익은 색.
 */
export function buildJeon(type: number, variant: number, pale = false): HTMLCanvasElement {
  const art = JEON_ART[type];
  const flip = variant % 2 === 1;
  const shear = 0; // 마을 전처럼 동글동글하게 (기울이지 않고 뒤집기만)
  const h = art.rows.length;
  const w = art.rows[0].length;
  const extra = Math.ceil(Math.abs(shear) * h);
  const c = document.createElement('canvas');
  c.width = w + extra;
  c.height = h;
  const g = c.getContext('2d')!;
  art.rows.forEach((row, y) => {
    const off = Math.round((y - (h - 1) / 2) * shear + extra / 2);
    for (let x = 0; x < w; x++) {
      const ch = row[flip ? w - 1 - x : x];
      const col = art.colors[ch];
      if (!col) continue;
      g.fillStyle = pale ? mix(col, '#fff6dc', 0.35) : col;
      g.fillRect(x + off, y, 1, 1);
    }
  });
  return c;
}

/** 화면 글자 대신 쓰는 전 그림 (미션·결과 화면). 도트 그대로 키워 PNG 주소로 */
const iconCache = new Map<number, string>();
export function jeonIconUrl(type: number): string {
  const hit = iconCache.get(type);
  if (hit) return hit;
  if (typeof document === 'undefined') return '';
  const src = buildJeon(type, 0);
  const S = 4;
  const c = document.createElement('canvas');
  c.width = src.width * S;
  c.height = src.height * S;
  const g = c.getContext('2d');
  if (!g) return '';
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0, c.width, c.height);
  const url = c.toDataURL();
  iconCache.set(type, url);
  return url;
}
