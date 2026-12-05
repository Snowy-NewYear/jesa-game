// 한옥 실내 가구·살림 도트 그림 (map.ts PROPS의 바닥 상자 위에 그린다).
// 3/4 탑뷰: 윗면(깊이 = 상자 높이) + 앞면(높이 = prop.height).
// 반닫이·찬장의 무쇠 장석, 병풍의 모란 그림, 뒤주, 소반, 대소쿠리, 색동 방석 — 한국 한옥 살림.

import { oval, px } from './foodArt';
import type { Prop } from './map';

type G = CanvasRenderingContext2D;

const WOOD_DARK = '#3a1e12';
const IRON = '#26201e';
const BRASS = '#d8a83c';

function shadow(g: G, p: Prop) {
  const b = p.box;
  px(g, b.x + 2, b.y + b.h - 1, b.w - 1, 3, 'rgba(60,30,10,.3)');
}

/** 상자 모양 가구의 윗면·앞면 영역 */
function faces(p: Prop) {
  const b = p.box;
  const topY = b.y - p.height;
  return { x: b.x, w: b.w, topY, topH: b.h, frontY: topY + b.h, frontH: p.height };
}

/** 반닫이: 앞판 위쪽이 열리는 궤. 짙은 나무 + 무쇠 장석 + 놋 자물쇠, 위에 보자기·제기 */
function bandaji(g: G, p: Prop) {
  const f = faces(p);
  // 윗면
  px(g, f.x, f.topY, f.w, f.topH, '#8a5232');
  px(g, f.x, f.topY, f.w, 1, '#a86a42');
  for (let y = f.topY + 3; y < f.topY + f.topH; y += 4) px(g, f.x + 2, y, f.w - 4, 1, '#7a4628');
  // 앞면
  px(g, f.x, f.frontY, f.w, f.frontH, '#6a3a22');
  px(g, f.x, f.frontY, f.w, 1, WOOD_DARK);
  px(g, f.x, f.frontY + f.frontH - 3, f.w, 3, WOOD_DARK);
  px(g, f.x, f.frontY, 2, f.frontH, WOOD_DARK);
  px(g, f.x + f.w - 2, f.frontY, 2, f.frontH, WOOD_DARK);
  // 위쪽 문판
  const dx = f.x + 6;
  const dw = f.w - 12;
  px(g, dx, f.frontY + 2, dw, 8, '#7a4428');
  px(g, dx, f.frontY + 10, dw, 1, WOOD_DARK);
  // 무쇠 장석 (박쥐·나비 모양 경첩)
  for (const hx of [dx + 3, dx + dw - 8]) {
    px(g, hx, f.frontY + 1, 5, 4, IRON);
    px(g, hx + 1, f.frontY + 5, 3, 2, IRON);
    px(g, hx + 1, f.frontY + 2, 1, 1, '#5a5450');
  }
  // 가운데 놋 앞바탕 + 자물쇠
  const cx = f.x + f.w / 2;
  px(g, cx - 4, f.frontY + 5, 8, 7, BRASS);
  px(g, cx - 3, f.frontY + 6, 6, 1, '#f2d27a');
  px(g, cx - 1, f.frontY + 9, 2, 4, '#8a6a1c');
  // 다리
  px(g, f.x + 1, f.frontY + f.frontH, 3, 1, WOOD_DARK);
  px(g, f.x + f.w - 4, f.frontY + f.frontH, 3, 1, WOOD_DARK);
  // 위: 붉은 보자기 꾸러미 + 포개 둔 나무 제기
  px(g, f.x + 6, f.topY - 3, 12, 8, '#b8362c');
  px(g, f.x + 6, f.topY - 3, 12, 2, '#d85040');
  px(g, f.x + 10, f.topY - 5, 4, 3, '#b8362c');
  for (let i = 0; i < 3; i++) oval(g, f.x + f.w - 12, f.topY + 5 - i * 2, 6, 2, i % 2 ? '#4a2416' : '#5a2c1a');
}

/** 찬장(머릿장): 두 칸 문짝, 놋 경첩·고리, 위에 흰 사발 */
function chanjang(g: G, p: Prop) {
  const f = faces(p);
  px(g, f.x, f.topY, f.w, f.topH, '#8a5634');
  px(g, f.x, f.topY, f.w, 1, '#a8704a');
  px(g, f.x, f.frontY, f.w, f.frontH, '#6e3e24');
  px(g, f.x, f.frontY, f.w, 1, WOOD_DARK);
  px(g, f.x, f.frontY + f.frontH - 2, f.w, 2, WOOD_DARK);
  px(g, f.x, f.frontY, 2, f.frontH, WOOD_DARK);
  px(g, f.x + f.w - 2, f.frontY, 2, f.frontH, WOOD_DARK);
  const mid = f.frontY + Math.floor(f.frontH / 2);
  px(g, f.x, mid, f.w, 2, WOOD_DARK);
  // 두 층 × 두 짝 문
  const half = Math.floor((f.w - 4) / 2);
  for (const [ry, rh] of [[f.frontY + 2, mid - f.frontY - 2], [mid + 2, f.frontY + f.frontH - mid - 4]] as const) {
    for (let k = 0; k < 2; k++) {
      const x0 = f.x + 2 + k * half;
      px(g, x0 + 1, ry + 1, half - 2, rh - 2, '#7e4a2c');
      px(g, x0 + 1, ry + 1, half - 2, 1, '#9a6038');
    }
    // 놋 경첩·둥근 앞바탕·고리
    px(g, f.x + 3, ry + 2, 3, 2, BRASS);
    px(g, f.x + f.w - 6, ry + 2, 3, 2, BRASS);
    const cx = f.x + f.w / 2;
    oval(g, cx, ry + rh / 2, 3, 2, BRASS);
    px(g, cx - 1, ry + rh / 2 + 1, 2, 2, '#8a6a1c');
  }
  // 위: 흰 사발 포개기
  for (let i = 0; i < 3; i++) {
    oval(g, f.x + 12, f.topY + 6 - i * 2, 6, 2, '#c8c0b4');
    oval(g, f.x + 12, f.topY + 5 - i * 2, 5, 1, '#f8f4ec');
  }
  oval(g, f.x + f.w - 13, f.topY + 5, 5, 3, '#8a6a1c');
  oval(g, f.x + f.w - 13, f.topY + 4, 4, 2, BRASS);
}

/** 병풍: 여덟 폭, 접힌 굴곡 명암, 모란·산수 그림 */
function byeongpung(g: G, p: Prop) {
  const b = p.box;
  const top = b.y - p.height;
  const panels = 8;
  const pw = Math.floor(b.w / panels);
  for (let i = 0; i < panels; i++) {
    const x = b.x + i * pw;
    const lit = i % 2 === 0;
    px(g, x, top, pw, p.height + b.h, WOOD_DARK);
    px(g, x + 1, top + 2, pw - 2, p.height + b.h - 5, lit ? '#f4ead0' : '#ddd0b0');
    // 위아래 비단 띠
    px(g, x + 1, top + 2, pw - 2, 2, '#3a5a8c');
    px(g, x + 1, top + p.height + b.h - 6, pw - 2, 2, '#3a5a8c');
    // 그림: 짝수 폭은 모란, 홀수 폭은 먹 산수
    const cy = top + 12 + (i % 3) * 2;
    if (i % 2 === 0) {
      px(g, x + 2, cy + 3, 1, 6, '#5a7a3a');
      oval(g, x + 3, cy, 1, 1, lit ? '#d8466a' : '#b83a5a');
      px(g, x + 1, cy + 4, 2, 1, '#6e9a4a');
    } else {
      px(g, x + 1, cy + 5, pw - 2, 1, '#8a8478');
      px(g, x + 2, cy + 2, 2, 3, '#6a6458');
      px(g, x + 3, cy + 1, 1, 1, '#6a6458');
    }
  }
  px(g, b.x, b.y + b.h - 1, panels * pw, 1, '#22100a');
}

/** 소반: 낮은 개다리소반 (위에 그릇) — 낮아서 숨을 수 없다 */
function soban(g: G, p: Prop) {
  const b = p.box;
  const cx = b.x + b.w / 2;
  const topY = b.y - p.height + b.h / 2;
  // 다리
  px(g, b.x + 3, topY + 2, 2, p.height + 2, WOOD_DARK);
  px(g, b.x + b.w - 5, topY + 2, 2, p.height + 2, WOOD_DARK);
  px(g, b.x + 4, topY + p.height, b.w - 8, 1, '#4a2616');
  // 판
  oval(g, cx, topY + 1, b.w / 2, b.h / 2, '#5a2e1a');
  oval(g, cx, topY, b.w / 2, b.h / 2, '#a0602e');
  oval(g, cx, topY, b.w / 2 - 2, b.h / 2 - 2, '#b8743a');
  if (p.id === 'prepSoban') {
    // 전 반죽 그릇 · 달걀 · 애호박 · 도마
    oval(g, cx - 6, topY - 1, 4, 3, '#c8c0b4');
    oval(g, cx - 6, topY - 1, 3, 2, '#f2d27a');
    oval(g, cx + 2, topY - 2, 1, 1, '#fffaf0');
    oval(g, cx + 5, topY - 1, 1, 1, '#fffaf0');
    px(g, cx + 1, topY + 1, 7, 2, '#6e9a3c');
    px(g, cx + 2, topY + 1, 2, 1, '#cfe39a');
  } else if (p.id === 'fruitSoban') {
    // 아빠의 과일 소반: 배·사과 바구니 · 과도
    oval(g, cx, topY - 2, 7, 4, '#8a6a3a');
    oval(g, cx, topY - 3, 6, 3, '#b08a4e');
    oval(g, cx - 3, topY - 7, 3, 3, '#e8d070');
    oval(g, cx + 3, topY - 7, 3, 3, '#d8323a');
    oval(g, cx, topY - 9, 3, 3, '#d8323a');
    px(g, cx + 3, topY - 11, 1, 2, '#5a3a1a');
    oval(g, cx - 1, topY + 7, 4, 3, '#e8d070');
    oval(g, cx + 4, topY + 8, 3, 3, '#c82a32');
    px(g, cx - 7, topY + 5, 5, 1, '#c8c8d0');
  } else {
    // 포개 둔 나무 제기 · 수저
    for (let i = 0; i < 3; i++) oval(g, cx - 5, topY + 1 - i * 2, 5, 2, i % 2 ? '#4a2416' : '#5a2c1a');
    oval(g, cx + 6, topY, 4, 2, '#4a2416');
    px(g, cx + 2, topY - 2, 7, 1, '#e0c070');
  }
}

/** 대소쿠리: 전 재료 (애호박·달걀·동태포·고기) */
function basket(g: G, p: Prop) {
  const b = p.box;
  const topY = b.y - p.height;
  for (let k = 0; k < 2; k++) {
    const cx = b.x + 8 + k * 15;
    const cy = topY + b.h / 2 + 2;
    oval(g, cx, cy + 1, 8, 5, '#8a6030');
    oval(g, cx, cy, 8, 5, '#c89a58');
    for (let i = -6; i <= 6; i += 3) px(g, cx + i, cy - 3, 1, 6, '#b0844a');
    oval(g, cx, cy - 1, 6, 3, '#a8803c');
    if (k === 0) {
      oval(g, cx - 2, cy - 2, 1, 1, '#fffaf0');
      oval(g, cx + 1, cy - 1, 1, 1, '#fffaf0');
      oval(g, cx + 3, cy - 3, 1, 1, '#f6ecd8');
      px(g, cx - 4, cy, 6, 2, '#5f9a3c');
    } else {
      px(g, cx - 4, cy - 2, 7, 2, '#e6e0d0');
      px(g, cx - 3, cy, 6, 2, '#c45a50');
      px(g, cx - 2, cy, 2, 1, '#f0a0a0');
    }
  }
}

/** 방석: 색동 테두리 사각 방석 (밟고 지나갈 수 있음) */
function cushion(g: G, p: Prop) {
  const b = p.box;
  const red = p.id.endsWith('1');
  px(g, b.x, b.y + 1, b.w, b.h, 'rgba(60,30,10,.25)');
  px(g, b.x, b.y, b.w, b.h, red ? '#a8322b' : '#2e4a7a');
  const stripes = ['#e04a3c', '#f2c23c', '#4aa05a', '#3a6ac8', '#f6f0e0'];
  for (let i = 0; i < b.w - 2; i++) px(g, b.x + 1 + i, b.y + 1, 1, 1, stripes[i % stripes.length]);
  for (let i = 0; i < b.w - 2; i++) px(g, b.x + 1 + i, b.y + b.h - 2, 1, 1, stripes[i % stripes.length]);
  px(g, b.x + 3, b.y + 3, b.w - 6, b.h - 6, red ? '#c84238' : '#3a5a92');
  // 가운데 수(繡)
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  px(g, cx - 1, cy - 1, 2, 2, '#f2c23c');
  px(g, cx - 2, cy, 1, 1, '#f6f0e0');
  px(g, cx + 1, cy - 1, 1, 1, '#f6f0e0');
}

export function drawProp(g: G, p: Prop) {
  if (p.kind !== 'cushion') shadow(g, p);
  switch (p.kind) {
    case 'bandaji':
      return bandaji(g, p);
    case 'chanjang':
      return chanjang(g, p);
    case 'byeongpung':
      return byeongpung(g, p);
    case 'soban':
      return soban(g, p);
    case 'basket':
      return basket(g, p);
    case 'cushion':
      return cushion(g, p);
  }
}
