// 캐릭터 그림 리소스 — 눈꽃마을(Snowy-NewYear/snow-village) world/chars 의 4방향 시트를 그대로 쓴다.
// 플레이어 캐릭터를 바꾸려면 PLAYER_CHARACTER 만 바꾸거나, CHARACTERS 에 시트를 추가하면 된다.
//
// 시트 형식 (마을과 같음)
//   걷기: 128×128, 4프레임 × 4행 (행 순서: 앞, 왼쪽, 오른쪽, 뒤)
//   서기: 128×32,  4칸 (칸 순서: 앞, 뒤, 왼쪽, 오른쪽)

import pigWalkUrl from './assets/pig_walk.png';
import pigIdleUrl from './assets/pig_idle.png';
import rabbitWalkUrl from './assets/rabbit_walk.png';
import rabbitIdleUrl from './assets/rabbit_idle.png';
import momSeatedUrl from './assets/mom_seated.png';
import momSeatedAngryUrl from './assets/mom_seated_angry.png';
import type { Dir } from './logic';

export interface CharacterArt {
  id: string;
  name: string;
  walkSheet: string;
  idleSheet: string;
  /** 걷기 프레임 간격(ms) — 마을 motion_guide.md */
  frameMs: number;
}

export const CHARACTERS = {
  rabbit: { id: 'rabbit', name: '토끼', walkSheet: rabbitWalkUrl, idleSheet: rabbitIdleUrl, frameMs: 150 },
  pig: { id: 'pig', name: '돼지', walkSheet: pigWalkUrl, idleSheet: pigIdleUrl, frameMs: 150 },
} satisfies Record<string, CharacterArt>;
export type CharacterId = keyof typeof CHARACTERS;

/** 플레이어 캐릭터 (임시: 토끼) */
export const PLAYER_CHARACTER: CharacterId = 'rabbit';
/** 엄마 = 마을 전 부치기 마당의 곱슬머리 돼지 엄마 */
export const MOM_CHARACTER: CharacterId = 'pig';
/** 엄마가 앉아서 전 부치는 정면 모습 (마을 v_mom / 화난 얼굴 v_mom_a) */
export const MOM_SEATED = { normal: momSeatedUrl, angry: momSeatedAngryUrl } as const;

const CELL = 32;
/** 서기 시트 칸 순서 → Dir(0앞 1왼 2오 3뒤) */
const IDLE_COL: Record<Dir, number> = { 0: 0, 1: 2, 2: 3, 3: 1 };

export interface SpriteSet {
  /** [dir][frame] */
  walk: HTMLCanvasElement[][];
  /** [dir] */
  idle: HTMLCanvasElement[];
  frameMs: number;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = url;
  });
}

function cut(img: HTMLImageElement, sx: number, sy: number, w = CELL, h = CELL): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  if (img.naturalWidth > 0) g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  return c;
}

/** 프레임을 꾸미는 함수 (엄마 곱슬머리 등). 캔버스를 그대로 고친다. */
type Decorate = (frame: HTMLCanvasElement, dir: Dir) => void;

export async function loadSpriteSet(art: CharacterArt, decorate?: Decorate): Promise<SpriteSet> {
  const [walkImg, idleImg] = await Promise.all([loadImage(art.walkSheet), loadImage(art.idleSheet)]);
  const dirs: Dir[] = [0, 1, 2, 3];
  const walk = dirs.map((d) => [0, 1, 2, 3].map((f) => cut(walkImg, f * CELL, d * CELL)));
  const idle = dirs.map((d) => cut(idleImg, IDLE_COL[d] * CELL, 0));
  if (decorate) {
    dirs.forEach((d) => {
      walk[d].forEach((f) => decorate(f, d));
      decorate(idle[d], d);
    });
  }
  return { walk, idle, frameMs: art.frameMs };
}

// ───────── 엄마 곱슬머리: v_mom 그림에서 머리카락 픽셀만 떼어 돼지 시트에 얹는다 ─────────

const HAIR = ['#462c28', '#966248', '#c48c68', '#744838'];
const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

interface Head {
  top: number;
  cx: number;
}

/** 프레임에서 머리 꼭대기와 가로 가운데 */
function headOf(data: Uint8ClampedArray, w: number, h: number): Head {
  let top = 0;
  outer: for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 10) {
    top = y;
    break outer;
  }
  let minX = w;
  let maxX = -1;
  for (let y = top + 8; y < Math.min(h, top + 15); y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 10) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
      }
  return { top, cx: maxX >= 0 ? (minX + maxX) / 2 : w / 2 };
}

export interface MomArt {
  set: SpriteSet;
  seated: HTMLImageElement;
  seatedAngry: HTMLImageElement;
}

export async function loadMomArt(): Promise<MomArt> {
  const art = CHARACTERS[MOM_CHARACTER];
  const [seated, seatedAngry, idleImg] = await Promise.all([
    loadImage(MOM_SEATED.normal),
    loadImage(MOM_SEATED.angry),
    loadImage(art.idleSheet),
  ]);

  // 머리카락 마스크 (v_mom 위쪽 23줄의 갈색 픽셀)
  const HAIR_ROWS = 23;
  const hair = document.createElement('canvas');
  hair.width = CELL;
  hair.height = HAIR_ROWS;
  const hg = hair.getContext('2d')!;
  let hairHead: Head = { top: 5, cx: 16 };
  if (seated.naturalWidth > 0) {
    hg.drawImage(seated, 0, 0);
    const id = hg.getImageData(0, 0, CELL, HAIR_ROWS);
    for (let i = 0; i < id.data.length; i += 4) {
      if (!HAIR.includes(hex(id.data[i], id.data[i + 1], id.data[i + 2]))) id.data[i + 3] = 0;
    }
    hg.putImageData(id, 0, 0);
  }
  // 기준: 돼지 정면 서기 프레임의 머리 위치 ↔ v_mom 얼굴 (눈 높이 차 8줄)
  const ref = cut(idleImg, 0, 0);
  const refHead = headOf(ref.getContext('2d')!.getImageData(0, 0, CELL, CELL).data, CELL, CELL);
  hairHead = { top: refHead.top, cx: refHead.cx };

  const decorate: Decorate = (frame, dir) => {
    const g = frame.getContext('2d')!;
    const data = g.getImageData(0, 0, CELL, CELL);
    const head = headOf(data.data, CELL, CELL);
    if (dir === 3) {
      // 뒷모습: 머리 부분을 통째로 곱슬머리 색으로
      for (let y = head.top; y < Math.min(CELL, head.top + 20); y++)
        for (let x = 0; x < CELL; x++) {
          const i = (y * CELL + x) * 4;
          if (data.data[i + 3] < 10) continue;
          const lum = data.data[i] * 0.3 + data.data[i + 1] * 0.59 + data.data[i + 2] * 0.11;
          const c = lum < 110 ? [0x46, 0x2c, 0x28] : lum < 190 ? [0x74, 0x48, 0x38] : (x + y) % 3 === 0 ? [0xc4, 0x8c, 0x68] : [0x96, 0x62, 0x48];
          data.data[i] = c[0];
          data.data[i + 1] = c[1];
          data.data[i + 2] = c[2];
        }
      g.putImageData(data, 0, 0);
    }
    const shift = dir === 1 ? -2 : dir === 2 ? 2 : 0;
    g.drawImage(hair, Math.round(head.cx - hairHead.cx) + shift, head.top - refHead.top - 8 + (dir === 3 ? 1 : 0));
  };
  const set = await loadSpriteSet(art, decorate);
  return { set, seated, seatedAngry };
}

export function loadPlayerArt(id: CharacterId = PLAYER_CHARACTER): Promise<SpriteSet> {
  return loadSpriteSet(CHARACTERS[id]);
}

// ───────── 아빠 돼지: 같은 돼지 시트에 회청색 조끼 + 검은 상투 (엄마와 구별) ─────────

/** 돼지 몸 색 → 조끼 색 (윤곽선·주둥이·발은 그대로). 너무 파랗지 않게 회색빛을 섞었다 */
const VEST: Record<string, [number, number, number]> = {
  '#ffd2d3': [0x5c, 0x68, 0x80],
  '#ffe5e4': [0x78, 0x84, 0x9a],
  '#f6b4bc': [0x48, 0x54, 0x6a],
  '#ffa6b2': [0x36, 0x40, 0x52],
};

export function loadDadArt(): Promise<SpriteSet> {
  const decorate: Decorate = (frame, dir) => {
    const g = frame.getContext('2d')!;
    const data = g.getImageData(0, 0, CELL, CELL);
    const d = data.data;
    const head = headOf(d, CELL, CELL);
    // 조끼: 머리 아래 몸통 줄의 분홍 살색만 남색으로
    const y0 = head.top + 16;
    const y1 = Math.min(CELL, head.top + 24);
    for (let y = y0; y < y1; y++)
      for (let x = 0; x < CELL; x++) {
        const i = (y * CELL + x) * 4;
        if (d[i + 3] < 10) continue;
        const c = VEST[hex(d[i], d[i + 1], d[i + 2])];
        if (!c) continue;
        // 앞모습은 가운데 앞섶을 살짝 열어 둔다
        if (dir === 0 && Math.abs(x + 0.5 - head.cx) < 1) continue;
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
      }
    g.putImageData(data, 0, 0);
    const cx = Math.round(head.cx);
    // 조끼 단추 (금색)
    if (dir === 0) {
      g.fillStyle = '#e8c040';
      g.fillRect(cx + 1, y0 + 2, 1, 1);
      g.fillRect(cx + 1, y0 + 5, 1, 1);
    }
    // 상투 + 망건 띠
    g.fillStyle = '#1e1614';
    g.fillRect(cx - 1, head.top - 4, 3, 4);
    g.fillRect(cx - 2, head.top - 1, 5, 2);
    g.fillStyle = '#4a3a34';
    g.fillRect(cx, head.top - 4, 1, 1);
    g.fillStyle = '#c89040';
    g.fillRect(cx - 1, head.top - 2, 3, 1);
  };
  return loadSpriteSet(CHARACTERS.pig, decorate);
}
