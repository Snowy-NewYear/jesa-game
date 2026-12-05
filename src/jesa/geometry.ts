// 충돌·시야 판정용 기하 함수 (화면 그리기와 로직이 같은 함수를 쓴다)

import { BOUNDS, PLAYER_BOX, SOLIDS, type Rect, type Vec } from './map';

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** -π~π 로 맞춘 각도 차이 */
export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** a에서 b로 최대 step만큼 회전 */
export function turnToward(a: number, b: number, step: number): number {
  const d = angleDiff(b, a);
  if (Math.abs(d) <= step) return b;
  return a + Math.sign(d) * step;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function playerBox(x: number, y: number): Rect {
  return { x: x - PLAYER_BOX.hw, y: y - PLAYER_BOX.hh, w: PLAYER_BOX.hw * 2, h: PLAYER_BOX.hh * 2 };
}

export function blockedAt(x: number, y: number, solids: readonly Rect[] = SOLIDS): boolean {
  if (x < BOUNDS.minX || x > BOUNDS.maxX || y < BOUNDS.minY || y > BOUNDS.maxY) return true;
  const b = playerBox(x, y);
  return solids.some((s) => rectsOverlap(b, s));
}

/** 축을 나눠 움직여 벽을 따라 미끄러지게 한다. 실제로 간 위치를 돌려준다. */
export function moveWithCollision(p: Vec, dx: number, dy: number, solids: readonly Rect[] = SOLIDS): Vec {
  let { x, y } = p;
  // 한 번에 너무 멀리 가면 얇은 벽을 뚫으니 잘게 나눈다
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx && !blockedAt(x + sx, y, solids)) x += sx;
    if (sy && !blockedAt(x, y + sy, solids)) y += sy;
  }
  return { x, y };
}

/** 점에서 사각형까지 거리 (안이면 0) */
export function distToRect(p: Vec, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/**
 * 선분 a→b가 사각형에 처음 닿는 비율 t(0~1). 안 닿으면 null.
 * (Liang–Barsky)
 */
export function segmentRectHit(a: Vec, b: Vec, r: Rect): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - r.x, r.x + r.w - a.x, a.y - r.y, r.y + r.h - a.y];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return null;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0;
}

export function lineOfSight(a: Vec, b: Vec, blockers: readonly Rect[]): boolean {
  return !blockers.some((r) => {
    const t = segmentRectHit(a, b, r);
    return t !== null && t < 1;
  });
}

export interface Cone {
  x: number;
  y: number;
  angle: number;
  half: number;
  range: number;
}

/** 부채꼴 안에 있고, 가림막에 막히지 않았는가 */
export function inCone(cone: Cone, p: Vec, blockers: readonly Rect[]): boolean {
  const dx = p.x - cone.x;
  const dy = p.y - cone.y;
  const d = Math.hypot(dx, dy);
  if (d > cone.range) return false;
  if (d > 0.5 && Math.abs(angleDiff(Math.atan2(dy, dx), cone.angle)) > cone.half) return false;
  return lineOfSight(cone, p, blockers);
}

/** 화면에 그릴 시야 다각형: 가림막에서 잘린 광선 끝점들 (inCone과 같은 가림막 사용) */
export function conePolygon(cone: Cone, blockers: readonly Rect[], rays = 48): Vec[] {
  const pts: Vec[] = [{ x: cone.x, y: cone.y }];
  for (let i = 0; i <= rays; i++) {
    const a = cone.angle - cone.half + (cone.half * 2 * i) / rays;
    const end = { x: cone.x + Math.cos(a) * cone.range, y: cone.y + Math.sin(a) * cone.range };
    let t = 1;
    for (const r of blockers) {
      const h = segmentRectHit(cone, end, r);
      if (h !== null && h < t) t = h;
    }
    pts.push({ x: cone.x + (end.x - cone.x) * t, y: cone.y + (end.y - cone.y) * t });
  }
  return pts;
}
