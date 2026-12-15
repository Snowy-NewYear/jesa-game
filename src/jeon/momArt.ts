// 돼지 엄마 = 눈꽃마을 전 부치기 마당의 곱슬머리 돼지 엄마 그림(world/jeon/v_mom.png · v_mom_a.png)을
// 머리부터 발끝까지 한 장 그대로 쓴다. 몸·팔을 늘이거나 머리와 몸을 따로 움직이지 않는다.
//   - 평소: 마을 그림에서 눈과 코만 지운 그림 + 코·눈은 게임이 고개 방향에 맞춰 얹음
//   - 화났을 때: 마을의 화난 얼굴(v_mom_a) 그대로
//   - 원래 손에 든 뒤집개만 지우고, 그 손에 긴 나무젓가락을 쥐여 준다 (젓가락은 게임이 그림)

import momUrl from './assets/mom.png';
import momAngryUrl from './assets/mom_angry.png';

/** 마을 그림 크기 */
export const MOM_W = 32;
export const MOM_H = 40;
/** 예전 '머리 캔버스' 기준(headY)에서 그림 맨 위까지 — 얼굴 기준점은 이 기준으로 적는다 */
export const MOM_DY = 7;
/** 예전 코드와 같은 이름 (얼굴·말풍선 위치 계산용) */
export const MOM_HEAD_W = MOM_W;

/** 얼굴 기준점 (headY 기준): 마을 그림 눈(23~25줄, 10~11·20~21칸), 코 아래 입 */
export const MOM_FACE = { eyeY: 23 + MOM_DY + 1, leftEye: 10, rightEye: 20, mouthX: 15, mouthY: 31 + MOM_DY, turnShift: 1 };
/** 손 위치 (그림 기준): 마을 그림 36줄의 분홍 손 */
export const MOM_HAND = { left: { x: 8, y: 36 }, right: { x: 23, y: 36 } };
/** 코 위치 (그림 기준) */
const SNOUT = { sx: 12, sy: 26, w: 8, h: 5 };

const FACE = '#ffd2d3';
const EYE = '#35222a';
/** 뒤집개 색 (지운다) */
const SPATULA = ['#be7e4c', '#ecc464'];

export interface MomArt {
  /** 눈·코·뒤집개를 지운 마을 그림 한 장 */
  body: HTMLCanvasElement;
  /** 마을 화난 그림 (뒤집개만 지움) */
  angry: HTMLCanvasElement;
  snout: HTMLCanvasElement;
  snoutAt: { x: number; y: number };
}

const hex = (d: Uint8ClampedArray, i: number) => `#${[d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const rgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = src;
  });
}

function sheet(img: HTMLImageElement) {
  const c = document.createElement('canvas');
  c.width = MOM_W;
  c.height = MOM_H;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, MOM_W, MOM_H);
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] > 10 && SPATULA.includes(hex(d.data, i))) d.data[i + 3] = 0;
  g.putImageData(d, 0, 0);
  return c;
}

export async function loadMomArt(): Promise<MomArt | null> {
  const [img, angryImg] = await Promise.all([load(momUrl), load(momAngryUrl)]);
  if (!img.naturalWidth || !angryImg.naturalWidth) return null;

  const body = sheet(img);
  const bg = body.getContext('2d')!;
  const bd = bg.getImageData(0, 0, MOM_W, MOM_H);
  const face = rgb(FACE);
  const paint = (x: number, y: number) => {
    const i = (y * MOM_W + x) * 4;
    [bd.data[i], bd.data[i + 1], bd.data[i + 2], bd.data[i + 3]] = [face[0], face[1], face[2], 255];
  };
  // 눈 지우기 (얼굴 줄만: 머리카락 진한 색과 헷갈리지 않게 20~26줄)
  for (let y = 20; y < 27; y++) for (let x = 0; x < MOM_W; x++) if (bd.data[(y * MOM_W + x) * 4 + 3] > 10 && hex(bd.data, (y * MOM_W + x) * 4) === EYE) paint(x, y);
  // 코 떼어 두기
  const snout = document.createElement('canvas');
  snout.width = SNOUT.w;
  snout.height = SNOUT.h;
  const sg = snout.getContext('2d')!;
  const sd = sg.createImageData(SNOUT.w, SNOUT.h);
  for (let y = 0; y < SNOUT.h; y++)
    for (let x = 0; x < SNOUT.w; x++) {
      const i = ((SNOUT.sy + y) * MOM_W + SNOUT.sx + x) * 4;
      const o = (y * SNOUT.w + x) * 4;
      if (bd.data[i + 3] > 10 && hex(bd.data, i) !== FACE) for (let k = 0; k < 4; k++) sd.data[o + k] = bd.data[i + k];
      paint(SNOUT.sx + x, SNOUT.sy + y);
    }
  sg.putImageData(sd, 0, 0);
  bg.putImageData(bd, 0, 0);

  return { body, angry: sheet(angryImg), snout, snoutAt: { x: SNOUT.sx, y: SNOUT.sy + MOM_DY } };
}
