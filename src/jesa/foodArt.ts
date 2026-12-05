// 제사상 음식 도트 그림. 접시 가운데(cx, cy) 기준.
// 규칙: 먹을 수 있는 음식 = 반짝이는 놋(금색) 제기 · 먹을 수 없는 차림 = 짙은 나무 제기(목기)·뚜껑 덮은 그릇.
// 색만 봐도 종류가 구분되게: 맑은 국(연한 베이지 국물+흰 무+소고기) · 떡국(흰 떡+노란 지단) · 노란 모둠전 ·
// 알록달록 꼬치 산적 · 팥 시루떡 · 연노랑 배 · 빨간 사과 · 꽃모양 약과 · 흰 길쭉한 유과

import type { DecorArt, PlateArt } from './map';

type G = CanvasRenderingContext2D;

export function px(g: G, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

/** 채운 타원 (도트) */
export function oval(g: G, cx: number, cy: number, rx: number, ry: number, c: string) {
  g.fillStyle = c;
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / (ry + 0.5)) ** 2)));
    if (w > 0) g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2, 1);
  }
}

// ───────── 그릇 ─────────

/** 놋 제기 (먹을 수 있는 음식) */
function brassPlate(g: G, cx: number, cy: number, rx = 10, ry = 6) {
  oval(g, cx, cy + 2, rx + 1, ry, 'rgba(40,16,10,.35)');
  oval(g, cx, cy, rx + 1, ry + 1, '#8a5a1c');
  oval(g, cx, cy, rx, ry, '#e8b448');
  oval(g, cx, cy, rx - 2, ry - 2, '#cf9430');
  px(g, cx - rx + 3, cy - ry + 2, 4, 1, '#fff0b8');
}

/** 흰 사기 국그릇을 놋 받침에 얹음 (먹을 수 있는 국) */
function soupBowl(g: G, cx: number, cy: number) {
  oval(g, cx, cy + 2, 11, 6, 'rgba(40,16,10,.35)');
  oval(g, cx, cy + 1, 11, 6, '#8a5a1c');
  oval(g, cx, cy + 1, 10, 5, '#e8b448');
  oval(g, cx, cy, 8, 6, '#a8a090');
  oval(g, cx, cy, 8, 5, '#f8f4ec');
  px(g, cx - 6, cy - 4, 3, 1, '#ffffff');
}

/** 나무 제기 (먹을 수 없는 차림) */
function woodPlate(g: G, cx: number, cy: number, rx = 10, ry = 6) {
  oval(g, cx, cy + 2, rx + 1, ry, 'rgba(30,10,6,.35)');
  oval(g, cx, cy, rx + 1, ry + 1, '#22100a');
  oval(g, cx, cy, rx, ry, '#4a2416');
  oval(g, cx, cy, rx - 2, ry - 2, '#3a1c10');
  px(g, cx - rx + 3, cy - ry + 2, 3, 1, '#6e3a24');
}

function woodBowl(g: G, cx: number, cy: number, r = 7) {
  oval(g, cx, cy + 2, r + 1, r - 2, 'rgba(30,10,6,.35)');
  oval(g, cx, cy + 1, r, r - 2, '#22100a');
  oval(g, cx, cy, r, r - 2, '#4a2416');
}

// ───────── 먹을 수 있는 음식 한 개씩 ─────────

/** 모둠전: 0 동그랑땡 · 1 명태전 · 2 호박전 */
function jeon(g: G, x: number, y: number, k: number) {
  switch (k % 3) {
    case 0: // 동그랑땡: 둥글고 노릇, 고기·채소 점
      oval(g, x, y, 3, 2, '#a8641c');
      oval(g, x, y, 3, 2, '#f0bc50');
      px(g, x - 1, y - 1, 1, 1, '#7a4a2a');
      px(g, x + 1, y, 1, 1, '#6e9a3c');
      px(g, x - 2, y, 1, 1, '#fff0a8');
      break;
    case 1: // 명태전: 길쭉, 연노랑 + 흰 살
      px(g, x - 4, y - 1, 8, 3, '#b8782a');
      px(g, x - 3, y - 1, 6, 2, '#f6d870');
      px(g, x - 2, y, 3, 1, '#fff6dc');
      break;
    default: // 호박전: 노란 테두리 + 연두 속
      oval(g, x, y, 3, 2, '#c08a2a');
      oval(g, x, y, 2, 1, '#f6d24a');
      px(g, x - 1, y, 2, 1, '#a6c85a');
      px(g, x, y, 1, 1, '#e8f0b0');
  }
}

/** 산적: 꼬치에 쇠고기·파·당근·단무지·버섯 */
function skewer(g: G, x: number, y: number) {
  px(g, x - 8, y, 16, 1, '#d8b070');
  const cols = ['#7a3e22', '#5f9a3c', '#e8762c', '#f2d23c', '#8a6a4a'];
  for (let i = 0; i < 5; i++) {
    px(g, x - 6 + i * 3, y - 2, 2, 4, cols[i]);
    if (i === 0) px(g, x - 6, y - 2, 2, 1, '#a65a34');
  }
}

/** 시루떡: 팥고물 + 흰 떡 층 */
function tteokSlice(g: G, x: number, y: number) {
  px(g, x - 5, y - 2, 10, 4, '#5a3a2c');
  px(g, x - 4, y - 2, 8, 1, '#9a5a44');
  px(g, x - 4, y - 1, 8, 1, '#fbf3e4');
  px(g, x - 4, y, 8, 1, '#a86a50');
  px(g, x - 3, y - 2, 1, 1, '#6a3a2c');
  px(g, x + 2, y, 1, 1, '#6a3a2c');
}

function apple(g: G, x: number, y: number) {
  oval(g, x, y, 3, 3, '#8a1e1e');
  oval(g, x, y, 3, 2, '#d8363a');
  px(g, x - 2, y - 1, 1, 1, '#ff9a8a');
  px(g, x, y - 4, 1, 2, '#5a3a20');
  px(g, x + 1, y - 4, 2, 1, '#6ab040');
}

function pear(g: G, x: number, y: number) {
  oval(g, x, y, 3, 3, '#a08a3c');
  oval(g, x, y, 3, 2, '#eedc84');
  px(g, x - 1, y, 1, 1, '#c8a850');
  px(g, x + 1, y + 1, 1, 1, '#c8a850');
  px(g, x - 2, y - 1, 1, 1, '#fff8c8');
  px(g, x, y - 4, 1, 2, '#5a3a20');
}

/** 약과: 황금빛~갈색 꽃모양, 가운데 조청 */
function yakgwa(g: G, x: number, y: number) {
  px(g, x - 1, y - 3, 3, 1, '#7a3a14');
  px(g, x - 1, y + 2, 3, 1, '#7a3a14');
  px(g, x - 3, y - 1, 1, 3, '#7a3a14');
  px(g, x + 3, y - 1, 1, 3, '#7a3a14');
  px(g, x - 2, y - 2, 5, 5, '#c0702c');
  px(g, x - 1, y - 1, 3, 3, '#e09a3c');
  px(g, x, y, 1, 1, '#8a4416');
  px(g, x - 2, y - 2, 1, 1, '#f4c070');
}

/** 유과: 흰색·연베이지 길쭉한 강정 */
function yugwa(g: G, x: number, y: number) {
  px(g, x - 4, y - 1, 8, 3, '#d8c8a8');
  px(g, x - 3, y - 2, 6, 4, '#d8c8a8');
  px(g, x - 3, y - 1, 6, 2, '#fffaf0');
  px(g, x - 2, y - 2, 4, 1, '#f6efdf');
  px(g, x + 1, y, 1, 1, '#efe4cc');
}

/** 개수별 자리 */
const PILE: Record<string, readonly (readonly [number, number])[]> = {
  jeon: [[-4, 2], [4, 2], [0, -1], [-4, -3], [4, -3], [0, 3]],
  round: [[-4, 1], [4, 1], [0, -2]],
  small: [[-4, 2], [0, 3], [4, 2], [-3, -2], [3, -2]],
};

export function drawPlate(g: G, art: PlateArt, cx: number, cy: number, count: number, initial: number) {
  switch (art) {
    case 'jeon':
      brassPlate(g, cx, cy);
      for (let i = 0; i < Math.min(count, 6); i++) jeon(g, cx + PILE.jeon[i][0], cy + PILE.jeon[i][1], i);
      break;
    case 'soup':
    case 'tteokguk': {
      soupBowl(g, cx, cy);
      if (count <= 0) break;
      // 국물 높이: 숟갈마다 줄어든다 (맑은 국물 — 고춧가루 없음)
      const k = count / Math.max(1, initial);
      const rx = Math.max(2, Math.round(6 * (0.45 + 0.55 * k)));
      const ry = Math.max(1, Math.round(4 * (0.45 + 0.55 * k)));
      oval(g, cx, cy, rx, ry, '#d8bc84');
      oval(g, cx, cy - 1, rx - 1, Math.max(1, ry - 1), '#ecd9a8');
      px(g, cx - rx + 2, cy - ry + 1, 2, 1, '#fbf1d4');
      if (art === 'soup') {
        // 소고기뭇국: 흰 무 조각 · 소고기 · 파 조금
        if (count >= 1) px(g, cx - 3, cy - 1, 2, 2, '#fffaf0');
        if (count >= 2) px(g, cx + 1, cy, 2, 2, '#fffaf0');
        if (count >= 1) px(g, cx + 2, cy - 2, 2, 1, '#7a4630');
        if (count >= 3) px(g, cx - 1, cy + 1, 2, 1, '#7a4630');
        if (count >= 2) px(g, cx - 1, cy - 2, 1, 1, '#7aa84a');
      } else {
        // 떡국: 흰 떡 어슷썰기 · 노란·흰 지단 · 김 조금
        if (count >= 1) oval(g, cx - 2, cy, 2, 1, '#fffcf4');
        if (count >= 2) oval(g, cx + 2, cy + 1, 2, 1, '#fffcf4');
        if (count >= 3) oval(g, cx + 1, cy - 2, 2, 1, '#fffcf4');
        if (count >= 1) px(g, cx - 1, cy - 2, 2, 1, '#f6d64a');
        if (count >= 2) px(g, cx + 2, cy - 1, 2, 1, '#ffffff');
        if (count >= 2) px(g, cx - 3, cy + 1, 1, 1, '#2e3a2a');
      }
      break;
    }
    case 'sanjeok':
      brassPlate(g, cx, cy);
      for (let i = 0; i < Math.min(count, 4); i++) skewer(g, cx, cy + 3 - i * 2);
      break;
    case 'tteok':
      brassPlate(g, cx, cy);
      for (let i = 0; i < Math.min(count, 5); i++) tteokSlice(g, cx, cy + 3 - i * 2);
      break;
    case 'apple':
    case 'pear':
      brassPlate(g, cx, cy);
      for (let i = 0; i < Math.min(count, 3); i++) (art === 'apple' ? apple : pear)(g, cx + PILE.round[i][0], cy + PILE.round[i][1]);
      break;
    case 'yakgwa':
    case 'yugwa':
      brassPlate(g, cx, cy);
      for (let i = 0; i < Math.min(count, 5); i++) (art === 'yakgwa' ? yakgwa : yugwa)(g, cx + PILE.small[i][0], cy + PILE.small[i][1]);
      break;
  }
}

/** 먹을 수 있는 접시의 반짝임 (가끔 반짝 — 나무 제기 차림과 구분) */
export function drawGlint(g: G, cx: number, cy: number, k: number) {
  if (k <= 0) return;
  const x = cx + 7;
  const y = cy - 6;
  const c = '#fffbe0';
  px(g, x, y, 1, 1, c);
  if (k > 0.3) {
    px(g, x - 1, y, 3, 1, c);
    px(g, x, y - 1, 1, 3, c);
  }
  if (k > 0.7) {
    px(g, x - 2, y, 1, 1, 'rgba(255,250,220,.7)');
    px(g, x + 2, y, 1, 1, 'rgba(255,250,220,.7)');
    px(g, x, y - 2, 1, 1, 'rgba(255,250,220,.7)');
    px(g, x, y + 2, 1, 1, 'rgba(255,250,220,.7)');
  }
}

// ───────── 먹을 수 없는 차림 (나무 제기) ─────────

export function drawDecor(g: G, art: DecorArt, cx: number, cy: number, variant = 0) {
  switch (art) {
    case 'rice': // 메(밥): 소복한 흰 밥, 뚜껑은 옆에 기대 둠
      woodBowl(g, cx, cy, 7);
      oval(g, cx, cy - 1, 5, 3, '#f4efe4');
      oval(g, cx, cy - 2, 4, 2, '#fffdf8');
      px(g, cx - 2, cy - 2, 1, 1, '#e4dccb');
      px(g, cx + 1, cy - 3, 1, 1, '#e4dccb');
      break;
    case 'cup': // 술잔: 잔대 위 흰 잔, 맑은 술
      woodPlate(g, cx, cy + 1, 6, 4);
      oval(g, cx, cy - 1, 3, 2, '#b8b0a4');
      oval(g, cx, cy - 1, 2, 1, '#f0ead8');
      px(g, cx - 1, cy - 2, 1, 1, '#ffffff');
      break;
    case 'yukjeok': // 육적: 넓적한 쇠고기 구이
      woodPlate(g, cx, cy);
      for (let i = 0; i < 3; i++) {
        px(g, cx - 6 + i, cy + 1 - i * 2, 11, 3, '#5a2c18');
        px(g, cx - 5 + i, cy + 1 - i * 2, 9, 1, '#8a4a2a');
      }
      break;
    case 'fish': // 조기: 은빛 생선 한 마리
      woodPlate(g, cx, cy, 11, 5);
      px(g, cx - 7, cy - 1, 11, 3, '#9a9480');
      px(g, cx - 6, cy - 1, 9, 1, '#d8d0b0');
      px(g, cx - 7, cy, 2, 1, '#2a2420');
      px(g, cx + 4, cy - 2, 2, 5, '#8a8470');
      px(g, cx + 6, cy - 3, 2, 2, '#8a8470');
      px(g, cx + 6, cy + 2, 2, 2, '#8a8470');
      px(g, cx - 2, cy + 1, 4, 1, '#c8a040');
      break;
    case 'tofu': // 두부부침: 하얀 네모, 노릇한 테두리
      woodPlate(g, cx, cy);
      for (const [dx, dy] of [[-4, 0], [3, 1], [-1, -3]]) {
        px(g, cx + dx - 3, cy + dy - 2, 6, 4, '#d8a850');
        px(g, cx + dx - 2, cy + dy - 2, 4, 3, '#fbf6e8');
      }
      break;
    case 'tang': { // 탕: 뚜껑 덮은 탕기 (육탕·소탕·어탕)
      woodBowl(g, cx, cy, 7);
      const lid = ['#5a2a1a', '#4e2616', '#5e3020'][variant];
      oval(g, cx, cy - 1, 6, 3, '#22100a');
      oval(g, cx, cy - 2, 6, 3, lid);
      px(g, cx - 1, cy - 4, 3, 2, '#2a140c');
      px(g, cx - 4, cy - 3, 2, 1, '#7a4028');
      break;
    }
    case 'po': // 북어포: 연갈색 길쭉한 포
      woodPlate(g, cx, cy, 11, 5);
      for (let i = 0; i < 3; i++) {
        px(g, cx - 8, cy - 2 + i * 2, 15, 2, '#c8a678');
        px(g, cx - 7, cy - 2 + i * 2, 12, 1, '#e8d0a8');
      }
      px(g, cx + 7, cy - 3, 2, 6, '#a88458');
      break;
    case 'gosari': // 고사리: 갈색 줄기
      woodPlate(g, cx, cy);
      for (let i = 0; i < 6; i++) px(g, cx - 5 + i * 2, cy - 2 + (i % 2), 1, 4, i % 2 ? '#6a4424' : '#8a5a30');
      px(g, cx - 4, cy - 2, 9, 1, '#7a5030');
      break;
    case 'doraji': // 도라지: 흰 가닥
      woodPlate(g, cx, cy);
      for (let i = 0; i < 5; i++) px(g, cx - 5 + i * 2, cy - 2 + (i % 2), 2, 4, i % 2 ? '#f6f0e0' : '#e4dcc4');
      break;
    case 'sigeumchi': // 시금치: 짙은 초록
      woodPlate(g, cx, cy);
      oval(g, cx, cy - 1, 5, 3, '#2e6a28');
      px(g, cx - 3, cy - 2, 2, 1, '#4e9a3c');
      px(g, cx + 1, cy - 1, 2, 1, '#4e9a3c');
      px(g, cx, cy - 3, 1, 1, '#c8463c');
      break;
    case 'sikhye': // 식혜: 연한 물에 밥알·잣
      woodBowl(g, cx, cy, 7);
      oval(g, cx, cy - 1, 5, 2, '#f2ead0');
      px(g, cx - 2, cy - 1, 1, 1, '#ffffff');
      px(g, cx + 1, cy - 2, 1, 1, '#ffffff');
      px(g, cx + 2, cy, 1, 1, '#ffffff');
      px(g, cx - 1, cy, 1, 1, '#e8d8a0');
      break;
    case 'kimchi': // 김치: 붉은 배추김치
      woodBowl(g, cx, cy, 7);
      oval(g, cx, cy - 1, 5, 3, '#c8382a');
      px(g, cx - 3, cy - 2, 3, 1, '#f0e6c8');
      px(g, cx + 1, cy - 1, 3, 1, '#e8dcb8');
      px(g, cx - 1, cy - 3, 2, 1, '#e85a3c');
      px(g, cx + 2, cy - 3, 1, 1, '#6a9a3c');
      break;
    case 'persimmon': // 감: 주황빛 둥근 감 (곶감 대신 생감)
      woodPlate(g, cx, cy);
      for (const [dx, dy] of [[-4, 1], [4, 1], [0, -1]]) {
        oval(g, cx + dx, cy + dy, 3, 3, '#c8541c');
        oval(g, cx + dx, cy + dy - 1, 2, 2, '#f08a2c');
        px(g, cx + dx, cy + dy - 3, 1, 1, '#3a5a1c');
      }
      break;
    case 'jujube': // 대추: 짙은 붉은 갈색 알
      woodPlate(g, cx, cy);
      for (const [dx, dy] of [[-4, 1], [0, 2], [4, 1], [-2, -2], [2, -2], [0, -1]]) {
        px(g, cx + dx - 1, cy + dy - 1, 3, 2, '#6a1410');
        px(g, cx + dx - 1, cy + dy - 1, 1, 1, '#b83a2a');
      }
      break;
    case 'chestnut': // 밤: 껍질 깐 연노랑 밤
      woodPlate(g, cx, cy);
      for (const [dx, dy] of [[-4, 1], [0, 2], [4, 1], [-2, -2], [2, -2]]) {
        px(g, cx + dx - 2, cy + dy - 1, 4, 3, '#c8a860');
        px(g, cx + dx - 1, cy + dy - 1, 2, 2, '#f4e4b0');
      }
      break;
  }
}

/** 엄마가 들고 다니는 전 한 접시 */
export function drawCarriedJeon(g: G, cx: number, cy: number) {
  brassPlate(g, cx, cy, 8, 4);
  jeon(g, cx - 3, cy, 0);
  jeon(g, cx + 3, cy - 1, 2);
}

/** 부스러기 색 (먹을 때 튀는 조각) */
export const CRUMB: Record<string, string> = {
  jeon: '#f2c25a',
  soup: '#ecd9a8',
  sanjeok: '#7a3e22',
  tteok: '#fbf3e4',
  fruit: '#eedc84',
  hangwa: '#e09a3c',
};

/** 아빠가 들고 오는 과일 바구니 (배·사과) */
export function drawCarriedFruit(g: G, cx: number, cy: number) {
  oval(g, cx, cy + 1, 7, 3, '#6a4a22');
  oval(g, cx, cy, 6, 3, '#b08a4e');
  oval(g, cx - 3, cy - 3, 2, 2, '#e8d070');
  oval(g, cx + 2, cy - 3, 2, 2, '#d8323a');
  px(g, cx + 2, cy - 6, 1, 1, '#5a3a1a');
}
