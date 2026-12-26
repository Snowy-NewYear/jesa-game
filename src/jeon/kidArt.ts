// 플레이어(가운데 앉은 아이) = 눈꽃마을에서 만든 "내 캐릭터".
// 마을과 같은 4방향 시트(world/chars/characters)를 쓴다. 내 캐릭터를 못 찾으면 임시로 토끼.
//
// 내 캐릭터 찾는 순서
//   1) 주소 ?animal=tiger  (마을이 iframe 주소에 붙여 줄 때)
//   2) localStorage sv_char = {"animal":"tiger",...}  (마을과 같은 주소(도메인)에서 열릴 때 공유됨)
//   3) 예전 키 sv_animal
//   4) 없으면 'rabbit'
//
// 시트 형식 (마을과 같음)
//   걷기: 128×128, 4프레임 × 4행 (행: 앞, 왼쪽, 오른쪽, 뒤)
//   서기: 128×32, 4칸 (칸: 앞, 뒤, 왼쪽, 오른쪽)

import type { KidLook } from './sprites';
import chickenWalk from './assets/chars/chicken_walk.png';
import chickenIdle from './assets/chars/chicken_idle.png';
import cowWalk from './assets/chars/cow_walk.png';
import cowIdle from './assets/chars/cow_idle.png';
import dogWalk from './assets/chars/dog_walk.png';
import dogIdle from './assets/chars/dog_idle.png';
import dragonWalk from './assets/chars/dragon_walk.png';
import dragonIdle from './assets/chars/dragon_idle.png';
import horseWalk from './assets/chars/horse_walk.png';
import horseIdle from './assets/chars/horse_idle.png';
import monkeyWalk from './assets/chars/monkey_walk.png';
import monkeyIdle from './assets/chars/monkey_idle.png';
import mouseWalk from './assets/chars/mouse_walk.png';
import mouseIdle from './assets/chars/mouse_idle.png';
import pigWalk from './assets/chars/pig_walk.png';
import pigIdle from './assets/chars/pig_idle.png';
import rabbitWalk from './assets/chars/rabbit_walk.png';
import rabbitIdle from './assets/chars/rabbit_idle.png';
import sheepWalk from './assets/chars/sheep_walk.png';
import sheepIdle from './assets/chars/sheep_idle.png';
import snakeWalk from './assets/chars/snake_walk.png';
import snakeIdle from './assets/chars/snake_idle.png';
import tigerWalk from './assets/chars/tiger_walk.png';
import tigerIdle from './assets/chars/tiger_idle.png';

const SHEETS: Record<string, { walk: string; idle: string }> = {
  chicken: { walk: chickenWalk, idle: chickenIdle },
  cow: { walk: cowWalk, idle: cowIdle },
  dog: { walk: dogWalk, idle: dogIdle },
  dragon: { walk: dragonWalk, idle: dragonIdle },
  horse: { walk: horseWalk, idle: horseIdle },
  monkey: { walk: monkeyWalk, idle: monkeyIdle },
  mouse: { walk: mouseWalk, idle: mouseIdle },
  pig: { walk: pigWalk, idle: pigIdle },
  rabbit: { walk: rabbitWalk, idle: rabbitIdle },
  sheep: { walk: sheepWalk, idle: sheepIdle },
  snake: { walk: snakeWalk, idle: snakeIdle },
  tiger: { walk: tigerWalk, idle: tigerIdle },
};
const url = (a: string, kind: 'walk' | 'idle') => SHEETS[a]?.[kind];

/** 마을 동물 12종 (id → 이름, 걷기 프레임 간격 ms — 마을 motion_guide.md) */
export const ANIMALS: Record<string, { name: string; frameMs: number }> = {
  rabbit: { name: '토끼', frameMs: 150 },
  mouse: { name: '쥐', frameMs: 100 },
  cow: { name: '소', frameMs: 240 },
  tiger: { name: '호랑이', frameMs: 180 },
  dragon: { name: '용', frameMs: 200 },
  snake: { name: '뱀', frameMs: 200 },
  horse: { name: '말', frameMs: 120 },
  sheep: { name: '양', frameMs: 180 },
  monkey: { name: '원숭이', frameMs: 150 },
  chicken: { name: '닭', frameMs: 150 },
  dog: { name: '강아지', frameMs: 150 },
  pig: { name: '돼지', frameMs: 150 },
};
export const DEFAULT_ANIMAL = 'rabbit';

const valid = (a: unknown): a is string => typeof a === 'string' && a in ANIMALS && !!url(a, 'walk');

/** 내 캐릭터 동물 id (없으면 토끼) */
export function myAnimal(): string {
  try {
    const q = new URLSearchParams(window.location.search).get('animal');
    if (valid(q)) return q;
  } catch {
    /* 주소를 못 읽으면 넘어감 */
  }
  try {
    const c = JSON.parse(localStorage.getItem('sv_char') || 'null');
    if (c && valid(c.animal)) return c.animal;
  } catch {
    /* 저장소를 못 읽으면 넘어감 */
  }
  try {
    const old = localStorage.getItem('sv_animal');
    if (valid(old)) return old;
    const parsed = old ? JSON.parse(old) : null;
    if (valid(parsed)) return parsed;
  } catch {
    /* 무시 */
  }
  return DEFAULT_ANIMAL;
}

export const CELL = 32;
export type Dir = 0 | 1 | 2 | 3; // 앞 · 왼쪽 · 오른쪽 · 뒤
/** 서기 시트 칸 순서 → Dir */
const IDLE_COL: Record<Dir, number> = { 0: 0, 1: 2, 2: 3, 3: 1 };

export interface CharSheets {
  animal: string;
  walk: HTMLImageElement;
  idle: HTMLImageElement;
  frameMs: number;
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = src;
  });
}

export async function loadCharSheets(animal = myAnimal()): Promise<CharSheets> {
  const a = valid(animal) ? animal : DEFAULT_ANIMAL;
  const [walk, idle] = await Promise.all([load(url(a, 'walk')), load(url(a, 'idle'))]);
  return { animal: a, walk, idle, frameMs: ANIMALS[a].frameMs };
}

/** 지금 그릴 칸: 시트·잘라낼 위치·위아래 흔들림 */
export interface CharFrame {
  img: HTMLImageElement;
  sx: number;
  sy: number;
  dy: number;
}

const idleF = (s: CharSheets, d: Dir, dy = 0): CharFrame => ({ img: s.idle, sx: IDLE_COL[d] * CELL, sy: 0, dy });
const walkF = (s: CharSheets, d: Dir, clock: number, dy = 0): CharFrame => ({
  img: s.walk,
  sx: (Math.floor((clock * 1000) / s.frameMs) % 4) * CELL,
  sy: d * CELL,
  dy,
});

/** 고른 칸이 '내 모습'(look.ts) 시트에서는 어느 줄(dir)·칸(frame)인지 */
export function lookCell(s: CharSheets, f: CharFrame): { dir: Dir; frame: number } {
  if (f.img === s.walk) return { dir: (f.sy / CELL) as Dir, frame: 1 + f.sx / CELL };
  return { dir: ([0, 3, 1, 2] as const)[f.sx / CELL], frame: 0 };
}

/** 다른 캐릭터(오빠)용: 시트 칸을 그대로 고른다. dir 0 앞 · 1 왼쪽 · 2 오른쪽 · 3 뒤 */
export function sheetFrame(s: CharSheets, kind: 'walk' | 'idle', dir: Dir, clock: number, dy = 0): CharFrame {
  return kind === 'walk' ? walkF(s, dir, clock, dy) : idleF(s, dir, dy);
}

/**
 * 아이 동작 → 마을 캐릭터 칸.
 * 평소엔 소쿠리(엄마 쪽)를 보는 뒷모습, 먹을 땐 옆으로 돌아 오물오물, 들키면 깜짝 놀라 돌아봄.
 */
export function charFrame(s: CharSheets, look: KidLook, clock: number, smugT = 0): CharFrame {
  switch (look.pose) {
    case 'walk':
      return walkF(s, 3, clock);
    case 'duck':
      return idleF(s, 3, 1);
    case 'chewA':
      return idleF(s, 2, 0);
    case 'chewB':
      return idleF(s, 2, 1);
    case 'swallow':
      return idleF(s, 2, -1);
    case 'panic':
    case 'busted':
      return idleF(s, 0);
    case 'joy':
      return walkF(s, 0, clock, look.frame ? -2 : 0);
    case 'lookUp':
      return idleF(s, 3, -1);
    case 'whistle':
    case 'toeTap':
      // 딴청: 좌우로 고개를 돌리며 흥얼
      return idleF(s, Math.floor(smugT / 0.6) % 2 ? 1 : 2, look.frame && look.pose === 'toeTap' ? -1 : 0);
    case 'scratch':
      return idleF(s, 1, look.frame ? -1 : 0);
    case 'handsBack':
      return idleF(s, 2);
    default:
      return idleF(s, 3);
  }
}
