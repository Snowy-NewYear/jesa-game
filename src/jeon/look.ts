// 마을에서 지금 입은 옷까지 그대로인 "내 모습" 그림.
// 마을(snow-village world/merge/game_look.js)이 옷 입은 내 캐릭터를 한 장에 그려 localStorage 'svlook'에 둔다.
// 게임은 마을과 같은 주소라 그대로 읽는다. 없거나 지금 동물·옷과 안 맞으면 null → 게임이 옷 없는 기본 동물로 그린다.
//
// svlook = { v:1, a:동물, w:sv_wear2 원문, cw, ch, ox, oy, img }
//   칸 cw×ch, 5칸(서기, 걷기 1~4) × 4줄(앞, 왼쪽, 오른쪽, 뒤). 칸 안 (ox, oy)가 원래 32×32 몸 그림의 왼쪽 위
//   (모자·날개가 몸 밖으로 나와도 안 잘리게 둘레가 있다)

export interface MyLook {
  animal: string;
  img: HTMLImageElement;
  cw: number;
  ch: number;
  ox: number;
  oy: number;
}

export interface LookData {
  a: string;
  cw: number;
  ch: number;
  ox: number;
  oy: number;
  img: string;
}

/** 저장된 그림 정보 검사. 옷(w)이 지금 저장된 옷과 다르면(다른 계정·예전 옷) 안 쓴다 */
export function parseLook(raw: string | null, wear: string | null): LookData | null {
  if (!raw) return null;
  try {
    const l = JSON.parse(raw) as (LookData & { v?: unknown; w?: unknown }) | null;
    if (!l || l.v !== 1 || typeof l.a !== 'string' || l.w !== (wear ?? '')) return null;
    if (![l.cw, l.ch].every((n) => Number.isInteger(n) && n >= 32 && n <= 128)) return null;
    if (![l.ox, l.oy].every((n) => Number.isInteger(n) && n >= 0 && n <= 64)) return null;
    if (typeof l.img !== 'string' || !l.img.startsWith('data:image/png;base64,')) return null;
    return { a: l.a, cw: l.cw, ch: l.ch, ox: l.ox, oy: l.oy, img: l.img };
  } catch {
    return null;
  }
}

let cur: MyLook | null = null;
let curSrc = '';

function refresh() {
  let d: LookData | null = null;
  try {
    d = parseLook(localStorage.getItem('svlook'), localStorage.getItem('sv_wear2'));
  } catch {
    /* 저장소를 못 읽으면 기본 동물 */
  }
  if (!d) {
    cur = null;
    curSrc = '';
    return;
  }
  const key = d.a + d.img;
  if (key === curSrc) return;
  curSrc = key;
  const { a, cw, ch, ox, oy } = d;
  const img = new Image();
  img.onload = () => {
    if (curSrc === key && img.naturalWidth >= cw * 5 && img.naturalHeight >= ch * 4) cur = { animal: a, img, cw, ch, ox, oy };
  };
  img.src = d.img;
}

if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
  refresh();
  // 마을이 뒤늦게 그림을 넣거나 바꾸면 바로 반영 (같은 주소의 다른 창이 저장하면 오는 신호)
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === 'svlook' || e.key === 'sv_wear2') refresh();
  });
}

/** 지금 쓸 수 있는 내 모습 (이 동물일 때만). 없으면 null */
export function myLook(animal: string): MyLook | null {
  return cur && cur.animal === animal ? cur : null;
}

/** dir: 0 앞 · 1 왼쪽 · 2 오른쪽 · 3 뒤 / frame: 0 서기 · 1~4 걷기. (x, y) = 원래 32×32 몸 그림을 그리던 자리 */
export function drawLook(g: CanvasRenderingContext2D, l: MyLook, dir: number, frame: number, x: number, y: number) {
  g.drawImage(l.img, frame * l.cw, dir * l.ch, l.cw, l.ch, x - l.ox, y - l.oy, l.cw, l.ch);
}
