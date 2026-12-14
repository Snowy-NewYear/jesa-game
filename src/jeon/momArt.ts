// 돼지 엄마 = 눈꽃마을 전 부치기 마당의 곱슬머리 돼지 엄마 그림(world/jeon/v_mom.png · v_mom_a.png)을 그대로 쓴다.
// 마을 그림과 같은 비율(큰 곱슬머리 · 아래쪽 넓은 얼굴 · 작은 몸)을 지키고,
// 게임에 필요한 표정(눈·입)과 고개 돌리기만 코드로 얹는다.
//   - 평소 머리: 마을 그림에서 눈과 코를 지운 '빈 얼굴' + 코는 따로 그려 고개 방향만큼 옮김
//   - 화났을 때: 마을의 화난 얼굴(v_mom_a) 그대로
//   - 몸: 마을 그림의 크림색 앞치마 몸통을 아래로 늘림 (팬 뒤에 가려짐)

import momUrl from './assets/mom.png';
import momAngryUrl from './assets/mom_angry.png';

/** 머리 그림 크기. 마을 그림 머리(5~32줄)를 위에 3칸 여백을 두고 넣는다 → 몸이 덜 보여 마을처럼 머리가 큰 비율 */
export const MOM_HEAD_W = 32;
export const MOM_HEAD_H = 40;
const SRC_TOP = 5;
const SRC_BOTTOM = 32;
/** 마을 그림 y → 머리 캔버스 y (+7: 머리를 불판 바로 위까지 내려, 마을 그림처럼 턱 아래 몸이 조금만 보이게) */
const DY = 7;

/** 몸통: 머리 바로 아래 (마을 그림 33줄부터) */
export const MOM_TORSO_W = 32;
export const MOM_TORSO_Y = 40;
const TORSO_H = 14;
/** 몸통 안 어깨 (팔 시작점) */
export const MOM_SHOULDER = { left: { x: 9, y: 2 }, right: { x: 23, y: 2 } };

/** 머리 캔버스 안 얼굴 기준점: 마을 그림 눈(23~25줄, 10~11·20~21칸), 코 아래 입 */
export const MOM_FACE = { eyeY: 23 + DY + 1, leftEye: 10, rightEye: 20, mouthX: 15, mouthY: 31 + DY, turnShift: 1 };
/** 코 위치 (머리 캔버스 기준, 고개 방향만큼 옮김) */
const SNOUT = { sx: 12, sy: 26 + DY, w: 8, h: 5 };

const FACE = '#ffd2d3';
const EYE = '#35222a';

export interface MomArt {
  /** 눈·코 지운 평소 머리 */
  head: HTMLCanvasElement;
  /** 마을 화난 얼굴 그대로 */
  angry: HTMLCanvasElement;
  snout: HTMLCanvasElement;
  torso: HTMLCanvasElement;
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

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 마을 그림 머리 부분을 머리 캔버스로 */
function headFrom(img: HTMLImageElement) {
  const c = canvas(MOM_HEAD_W, MOM_HEAD_H);
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, SRC_TOP, 32, SRC_BOTTOM - SRC_TOP + 1, 0, SRC_TOP + DY, 32, SRC_BOTTOM - SRC_TOP + 1);
  return c;
}

export async function loadMomArt(): Promise<MomArt | null> {
  const [img, angryImg] = await Promise.all([load(momUrl), load(momAngryUrl)]);
  if (!img.naturalWidth || !angryImg.naturalWidth) return null;

  // 평소 머리: 눈·코를 얼굴색으로 지움 (볼터치는 마을 그림 그대로)
  const head = headFrom(img);
  const hg = head.getContext('2d')!;
  const hd = hg.getImageData(0, 0, MOM_HEAD_W, MOM_HEAD_H);
  const face = rgb(FACE);
  const paint = (x: number, y: number) => {
    const i = (y * MOM_HEAD_W + x) * 4;
    [hd.data[i], hd.data[i + 1], hd.data[i + 2], hd.data[i + 3]] = [face[0], face[1], face[2], 255];
  };
  for (let y = 0; y < MOM_HEAD_H; y++)
    for (let x = 0; x < MOM_HEAD_W; x++) if (hd.data[(y * MOM_HEAD_W + x) * 4 + 3] > 10 && hex(hd.data, (y * MOM_HEAD_W + x) * 4) === EYE) paint(x, y);
  // 코 떼어 두기 (얼굴색은 비움)
  const snout = canvas(SNOUT.w, SNOUT.h);
  const sg = snout.getContext('2d')!;
  const sd = sg.createImageData(SNOUT.w, SNOUT.h);
  for (let y = 0; y < SNOUT.h; y++)
    for (let x = 0; x < SNOUT.w; x++) {
      const i = ((SNOUT.sy + y) * MOM_HEAD_W + SNOUT.sx + x) * 4;
      const o = (y * SNOUT.w + x) * 4;
      if (hd.data[i + 3] > 10 && hex(hd.data, i) !== FACE) for (let k = 0; k < 4; k++) sd.data[o + k] = hd.data[i + k];
      paint(SNOUT.sx + x, SNOUT.sy + y);
    }
  sg.putImageData(sd, 0, 0);
  hg.putImageData(hd, 0, 0);

  // 몸통: 마을 그림 33~35줄(앞치마 윗부분) + 35줄을 아래로 늘림. 손·뒤집개는 지운다 (팔은 게임이 그림)
  const torso = canvas(MOM_TORSO_W, TORSO_H);
  const tg = torso.getContext('2d')!;
  tg.drawImage(img, 0, 33, 32, 3, 0, 0, 32, 3);
  for (let y = 3; y < TORSO_H; y++) tg.drawImage(img, 0, 35, 32, 1, 0, y, 32, 1);
  const td = tg.getImageData(0, 0, MOM_TORSO_W, TORSO_H);
  for (let i = 0; i < td.data.length; i += 4) {
    const c = hex(td.data, i);
    if (c === '#be7e4c' || c === '#ecc464') td.data[i + 3] = 0; // 뒤집개
    else if (c === '#d97f8d') [td.data[i], td.data[i + 1], td.data[i + 2]] = face; // 손
  }
  tg.putImageData(td, 0, 0);

  return { head, angry: headFrom(angryImg), snout, torso, snoutAt: { x: SNOUT.sx, y: SNOUT.sy } };
}
