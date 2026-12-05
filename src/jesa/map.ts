// 제사상 방 배치 (월드 좌표 = 도트 1칸 = 1px, 위에서 내려다본 탑뷰).
// 위: 신위 방향 + 엄마가 전 부치는 자리 · 가운데: 큰 제사상(5열 차림) · 아래: 플레이어 시작 위치.
// 충돌(이동 막힘)과 시야 가림은 모두 여기 사각형으로 판정하고, 화면도 같은 사각형 위에 그린다.
// 가구를 옮겨도 엄마 동선은 path.ts가 이 사각형들로 다시 찾는다.

import { ZONE_SCORE, type FoodType, type Zone } from './config';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Vec {
  x: number;
  y: number;
}

export const WORLD = { W: 256, H: 320 } as const;

/** 뒷벽(창호) 높이: 이 아래부터 바닥 */
export const WALL_H = 36;

/**
 * 큰 제사상 하나 (낮은 상이라 시야는 가리지 않는다). 위쪽이 신위(북쪽, 1열), 아래쪽이 5열.
 * 이 게임에서는 화면 왼쪽이 동쪽, 오른쪽이 서쪽이다.
 */
export const TABLE: Rect = { x: 36, y: 138, w: 184, h: 82 };

/** 엄마가 앉아 전 부치는 자리 (발 위치) */
export const MOM_SEAT: Vec = { x: 128, y: 60 };
/** 솥뚜껑 불판 가운데 */
export const GRIDDLE: Vec = { x: 128, y: 86 };
export const GRIDDLE_R = 20;
/** 엄마 자리 + 불판: 플레이어가 지나갈 수 없다 */
export const COOK_BLOCK: Rect = { x: 104, y: 40, w: 48, h: 60 };
/** 엄마가 걸을 때 피하는 불판·화로 */
export const GRIDDLE_BOX: Rect = { x: 106, y: 74, w: 44, h: 28 };
/** 엄마가 앉은 돗자리 (그림만) */
export const MAT: Rect = { x: 84, y: 36, w: 88, h: 70 };

/**
 * 한옥 실내 가구·살림. 이동 막힘(solid)과 시야 가림(blocksSight)은 따로 정한다.
 * - 시야를 가리는 건 수납장(찬장·반닫이)과 병풍뿐이다.
 * - 제사상·소반·소쿠리는 낮아서 이동만 막고, 방석은 밟고 지나갈 수 있다.
 */
export type PropKind = 'bandaji' | 'chanjang' | 'byeongpung' | 'soban' | 'basket' | 'cushion';

export interface Prop {
  id: string;
  kind: PropKind;
  /** 바닥에 닿는 부분 */
  box: Rect;
  /** 그림 높이 (바닥 위로 올라오는 픽셀) */
  height: number;
  /** 이동을 막는가 */
  solid: boolean;
  /** 시야를 가리는가 (높은 가구만) */
  blocksSight: boolean;
}

export const PROPS: readonly Prop[] = [
  // 부엌 쪽 (낮음): 전 재료 소반 · 재료 소쿠리
  { id: 'prepSoban', kind: 'soban', box: { x: 50, y: 50, w: 28, h: 12 }, height: 8, solid: true, blocksSight: false },
  { id: 'baskets', kind: 'basket', box: { x: 172, y: 52, w: 30, h: 10 }, height: 6, solid: true, blocksSight: false },
  // 엄마 오른쪽 아래(서쪽) 반닫이: 수납장이라 뒤에 숨으면 엄마 시야를 가린다
  { id: 'bandaji', kind: 'bandaji', box: { x: 172, y: 110, w: 50, h: 14 }, height: 18, solid: true, blocksSight: true },
  // 키 큰 찬장: 오른쪽 위 벽에 붙임 (상에서 멀다)
  { id: 'chanjang', kind: 'chanjang', box: { x: 214, y: 72, w: 36, h: 14 }, height: 26, solid: true, blocksSight: true },
  // 병풍: 왼쪽 아래 구석 벽가
  { id: 'byeongpung', kind: 'byeongpung', box: { x: 6, y: 266, w: 40, h: 6 }, height: 30, solid: true, blocksSight: true },
  // 아빠의 과일 준비 소반: 오른쪽 벽 출입구 옆 (낮음)
  { id: 'fruitSoban', kind: 'soban', box: { x: 226, y: 246, w: 24, h: 22 }, height: 8, solid: true, blocksSight: false },
  // 아래쪽 낮은 살림: 제기 얹은 소반(이동만 막음) · 방석(밟고 지나감)
  { id: 'jegiSoban', kind: 'soban', box: { x: 92, y: 262, w: 30, h: 12 }, height: 8, solid: true, blocksSight: false },
  { id: 'cushion1', kind: 'cushion', box: { x: 150, y: 276, w: 16, h: 14 }, height: 2, solid: false, blocksSight: false },
  { id: 'cushion2', kind: 'cushion', box: { x: 168, y: 282, w: 16, h: 14 }, height: 2, solid: false, blocksSight: false },
];

/** 오른쪽 벽 출입구 (아빠가 드나듦). 방 밖 점 → 문턱 안쪽 점 */
/** 방 밖 점은 캐릭터가 화면에 걸치지 않을 만큼 멀리 둔다 */
export const DOOR = { y: 274, h: 26, outside: { x: 280, y: 287 }, inside: { x: 240, y: 287 } } as const;
/** 아빠가 과일을 손질하며 서 있는 자리 (과일 소반 앞) */
export const DAD_WORK: Vec = { x: 214, y: 257 };

const solidProps = PROPS.filter((p) => p.solid).map((p) => p.box);

/** 플레이어 이동을 막는 사각형 전부 */
export const SOLIDS: readonly Rect[] = [TABLE, COOK_BLOCK, ...solidProps];
/** 엄마·아빠가 걸을 때 피하는 사각형 (엄마 자리는 막지 않고, 불판만 피한다) */
export const MOM_SOLIDS: readonly Rect[] = [TABLE, GRIDDLE_BOX, ...solidProps];
/** 시야를 가리는 사각형 (찬장·반닫이·병풍. 제사상·불판·소반·방석은 낮아서 안 가림). 방 벽은 바깥이라 판정할 필요가 없다. */
export const SIGHT_BLOCKERS: readonly Rect[] = PROPS.filter((p) => p.blocksSight).map((p) => p.box);

/** 다닐 수 있는 범위 (발 위치) */
export const BOUNDS = { minX: 6, maxX: WORLD.W - 6, minY: WALL_H + 6, maxY: WORLD.H - 4 } as const;
/** 발 충돌 상자 반폭·반높이 (엄마·아빠도 같은 크기) */
export const PLAYER_BOX = { hw: 6, hh: 3 } as const;
export const PLAYER_START: Vec = { x: 128, y: 296 };

/** 제사상 5열 (위=1열 신위 쪽 → 아래=5열) 의 세로 위치 */
export const ROW_Y = [148, 163, 178, 193, 208] as const;
/** 일곱 칸 가로 위치 (왼쪽=동 → 오른쪽=서) */
const COL = [49, 75, 102, 128, 154, 181, 207] as const;

export type PlateArt = 'jeon' | 'soup' | 'tteokguk' | 'sanjeok' | 'tteok' | 'apple' | 'pear' | 'yakgwa' | 'yugwa';

/** 먹을 수 있는 접시 (놋그릇, 반짝임 표시) */
export interface PlateDef {
  id: string;
  food: FoodType;
  art: PlateArt;
  x: number;
  y: number;
  /** 먹는 자리 방향 (점수 기준) */
  zone: Zone;
  /** 한 개 먹으면 얻는 점수 (ZONE_SCORE) */
  score: number;
}

const plate = (id: string, food: FoodType, art: PlateArt, x: number, y: number, zone: Zone): PlateDef => ({
  id,
  food,
  art,
  x,
  y,
  zone,
  score: ZONE_SCORE[zone][food] ?? 0,
});

/**
 * 먹을 수 있는 음식 (진설 원칙: 반서갱동 · 어동육서 · 조율이시 · 홍동백서, 왼쪽=동).
 * - 1열(북): 국·떡국 — 밥의 동쪽(왼쪽). 상 위쪽에서 먹는다 (엄마 정면)
 * - 2열 양끝: 모둠전 — 동쪽(왼쪽)·서쪽(오른쪽) 옆에서 먹는다 (엄마가 리필)
 * - 3열 양끝: 떡(동) · 산적(서, 고기는 서쪽) — 옆에서만 닿아서 탕 줄 끝에 둔다
 * - 5열(남): 유과·약과·사과(붉은 과일 동쪽) · 배(흰 과일 서쪽) — 상 아래쪽에서 먹는다
 */
export const PLATES: readonly PlateDef[] = [
  plate('soupL', 'soup', 'soup', COL[1], ROW_Y[0], 'N'),
  plate('soupR', 'soup', 'tteokguk', COL[4], ROW_Y[0], 'N'),
  plate('jeonL', 'jeon', 'jeon', COL[0], ROW_Y[1], 'E'),
  plate('jeonR', 'jeon', 'jeon', COL[6], ROW_Y[1], 'W'),
  plate('tteok', 'tteok', 'tteok', COL[0], ROW_Y[2], 'E'),
  plate('sanjeok', 'sanjeok', 'sanjeok', COL[6], ROW_Y[2], 'W'),
  plate('yugwa', 'hangwa', 'yugwa', COL[0], ROW_Y[4], 'S'),
  plate('yakgwa', 'hangwa', 'yakgwa', COL[1], ROW_Y[4], 'S'),
  plate('apple', 'fruit', 'apple', COL[2], ROW_Y[4], 'S'),
  plate('pear', 'fruit', 'pear', COL[4], ROW_Y[4], 'S'),
];

export type DecorArt =
  | 'rice'
  | 'cup'
  | 'yukjeok'
  | 'fish'
  | 'tofu'
  | 'tang'
  | 'po'
  | 'gosari'
  | 'doraji'
  | 'sigeumchi'
  | 'kimchi'
  | 'sikhye'
  | 'jujube'
  | 'chestnut'
  | 'persimmon';

/** 고증용 차림 (먹을 수 없음: 나무 제기에 담고 반짝이지 않는다. 탕은 뚜껑을 덮었다) */
export interface DecorDef {
  art: DecorArt;
  x: number;
  y: number;
  /** 탕 종류 (그림 색) */
  variant?: 0 | 1 | 2;
}

export const TABLE_DECOR: readonly DecorDef[] = [
  // 1열 식사: (국) · 밥 · 술잔 · (떡국) · 밥 — 반서갱동: 밥은 서쪽(오른쪽), 국은 동쪽(왼쪽)
  { art: 'rice', x: COL[2], y: ROW_Y[0] },
  { art: 'cup', x: COL[3], y: ROW_Y[0] },
  { art: 'rice', x: COL[5], y: ROW_Y[0] },
  // 2열 적·전: (전) · 조기 · 두부 · 육적 · (전) — 어동육서, 두동미서(생선 머리가 동쪽)
  { art: 'fish', x: 88, y: ROW_Y[1] },
  { art: 'tofu', x: 128, y: ROW_Y[1] },
  { art: 'yukjeok', x: 168, y: ROW_Y[1] },
  // 3열 탕: (떡) · 어탕 · 소탕 · 육탕 · (산적) — 생선은 동쪽, 고기는 서쪽
  { art: 'tang', x: 88, y: ROW_Y[2], variant: 2 },
  { art: 'tang', x: 128, y: ROW_Y[2], variant: 1 },
  { art: 'tang', x: 168, y: ROW_Y[2], variant: 0 },
  // 4열 반찬: 식혜 · 김치 · 시금치 · 고사리 · 도라지 · 북어포 — 좌포우혜(포는 서쪽, 식혜는 동쪽)
  { art: 'sikhye', x: COL[0], y: ROW_Y[3] },
  { art: 'kimchi', x: 79, y: ROW_Y[3] },
  { art: 'sigeumchi', x: 109, y: ROW_Y[3] },
  { art: 'gosari', x: 139, y: ROW_Y[3] },
  { art: 'doraji', x: 169, y: ROW_Y[3] },
  { art: 'po', x: COL[6], y: ROW_Y[3] },
  // 5열 후식: (유과 · 약과 · 사과) · 감 · (배) · 밤 · 대추 — 조율이시(서쪽부터 대추·밤·배·감), 홍동백서
  { art: 'persimmon', x: COL[3], y: ROW_Y[4] },
  { art: 'chestnut', x: COL[5], y: ROW_Y[4] },
  { art: 'jujube', x: COL[6], y: ROW_Y[4] },
];

/** 촛대 (상 뒤쪽 양끝) */
export const CANDLES: readonly Vec[] = [
  { x: TABLE.x + 3, y: TABLE.y + 4 },
  { x: TABLE.x + TABLE.w - 4, y: TABLE.y + 4 },
];
