// 엄마 동선 찾기: 격자 A* + 줄 당기기(보이는 곳까지 곧게).
// 장애물 사각형만 바꾸면 경로도 저절로 다시 찾는다. 결과는 꺾이는 점만 남은 최소한의 웨이포인트.

import { BOUNDS, MOM_SOLIDS, PLAYER_BOX, type Rect, type Vec } from './map';

/** 격자 한 칸 크기(px) */
const CELL = 4;
/** 가구와 띄우는 여유(px) — 모서리를 스치며 떨리지 않게 */
const MARGIN = 1;

interface Nav {
  cols: number;
  rows: number;
  free: Uint8Array;
  solids: readonly Rect[];
}

const cache = new WeakMap<readonly Rect[], Nav>();

/** 발 위치(x, y)에 엄마가 설 수 있는가 */
export function standable(x: number, y: number, solids: readonly Rect[] = MOM_SOLIDS): boolean {
  if (x < BOUNDS.minX || x > BOUNDS.maxX || y < BOUNDS.minY || y > BOUNDS.maxY) return false;
  const hw = PLAYER_BOX.hw + MARGIN;
  const hh = PLAYER_BOX.hh + MARGIN;
  for (const s of solids) {
    if (x - hw < s.x + s.w && x + hw > s.x && y - hh < s.y + s.h && y + hh > s.y) return false;
  }
  return true;
}

function nav(solids: readonly Rect[]): Nav {
  let n = cache.get(solids);
  if (n) return n;
  const cols = Math.ceil(BOUNDS.maxX / CELL) + 1;
  const rows = Math.ceil(BOUNDS.maxY / CELL) + 1;
  const free = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) free[r * cols + c] = standable(c * CELL + CELL / 2, r * CELL + CELL / 2, solids) ? 1 : 0;
  n = { cols, rows, free, solids };
  cache.set(solids, n);
  return n;
}

const center = (c: number, r: number): Vec => ({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 });

/** a→b 직선을 엄마가 장애물에 닿지 않고 걸을 수 있는가 */
export function walkable(a: Vec, b: Vec, solids: readonly Rect[] = MOM_SOLIDS): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(d));
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    if (!standable(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, solids)) return false;
  }
  return true;
}

/** 가장 가까운 설 수 있는 칸 */
function nearestFree(g: Nav, p: Vec): number {
  const c0 = Math.floor(p.x / CELL);
  const r0 = Math.floor(p.y / CELL);
  let best = -1;
  let bestD = Infinity;
  for (let rad = 0; rad < 40 && best < 0; rad++) {
    for (let r = r0 - rad; r <= r0 + rad; r++) {
      for (let c = c0 - rad; c <= c0 + rad; c++) {
        if (c < 0 || r < 0 || c >= g.cols || r >= g.rows || !g.free[r * g.cols + c]) continue;
        const q = center(c, r);
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = r * g.cols + c;
        }
      }
    }
  }
  return best;
}

interface Goal {
  isGoal: (p: Vec) => boolean;
  /** 남은 거리의 하한 (A* 휴리스틱) */
  h: (p: Vec) => number;
}

const SQ2 = Math.SQRT2;

/** 8방향 A*. 모서리를 가로지르는 대각선은 막는다. 찾은 칸 번호 목록(시작 제외) */
function astar(g: Nav, start: number, goal: Goal): number[] | null {
  const N = g.cols * g.rows;
  const gs = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  // 작은 격자라 단순 이진 힙
  const heap: { i: number; f: number }[] = [];
  const push = (i: number, f: number) => {
    heap.push({ i, f });
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p].f <= heap[k].f) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  gs[start] = 0;
  push(start, goal.h(center(start % g.cols, (start / g.cols) | 0)));
  while (heap.length) {
    const { i } = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    const c = i % g.cols;
    const r = (i / g.cols) | 0;
    if (goal.isGoal(center(c, r))) {
      const out: number[] = [];
      for (let k = i; k !== start; k = from[k]) out.push(k);
      return out.reverse();
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
        const j = nr * g.cols + nc;
        if (!g.free[j] || closed[j]) continue;
        if (dr && dc && (!g.free[r * g.cols + nc] || !g.free[nr * g.cols + c])) continue;
        const ng = gs[i] + (dr && dc ? SQ2 : 1) * CELL;
        if (ng < gs[j]) {
          gs[j] = ng;
          from[j] = i;
          push(j, ng + goal.h(center(nc, nr)));
        }
      }
    }
  }
  return null;
}

/** 줄 당기기: 직선으로 걸어갈 수 있는 가장 먼 점까지 건너뛴다 */
function smooth(pts: Vec[], solids: readonly Rect[]): Vec[] {
  if (pts.length <= 2) return pts.slice(1);
  const out: Vec[] = [];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !walkable(pts[i], pts[j], solids)) j--;
    out.push(pts[j]);
    i = j;
  }
  return out;
}

function solve(from: Vec, goal: Goal, finalPoint: ((last: Vec) => Vec | null) | null, solids: readonly Rect[]): Vec[] {
  const g = nav(solids);
  if (goal.isGoal(from) && (!finalPoint || walkable(from, finalPoint(from) ?? from, solids))) {
    const f = finalPoint?.(from);
    return f && Math.hypot(f.x - from.x, f.y - from.y) > 0.01 ? [f] : [];
  }
  const start = nearestFree(g, from);
  if (start < 0) return finalPoint ? [finalPoint(from) ?? from] : [];
  const cells = astar(g, start, goal) ?? [];
  const raw: Vec[] = [{ ...from }, center(start % g.cols, (start / g.cols) | 0), ...cells.map((i) => center(i % g.cols, (i / g.cols) | 0))];
  const end = raw[raw.length - 1];
  const f = finalPoint?.(end);
  if (f && Math.hypot(f.x - end.x, f.y - end.y) > 0.01) raw.push(f);
  // 같은 자리 중복 제거
  const dedup = raw.filter((p, k) => k === 0 || Math.hypot(p.x - raw[k - 1].x, p.y - raw[k - 1].y) > 0.01);
  return smooth(dedup, solids);
}

/** from → to 최단 경로 (to 자체가 막혔으면 가장 가까운 설 수 있는 곳까지). 시작점은 빠진 웨이포인트 목록 */
export function findPath(from: Vec, to: Vec, solids: readonly Rect[] = MOM_SOLIDS): Vec[] {
  const target = standable(to.x, to.y, solids) ? to : null;
  const g = nav(solids);
  const goalCell = target ? -1 : nearestFree(g, to);
  const goalPt = target ?? (goalCell >= 0 ? center(goalCell % g.cols, (goalCell / g.cols) | 0) : to);
  return solve(
    from,
    {
      isGoal: (p) => Math.abs(p.x - goalPt.x) <= CELL / 2 + 0.01 && Math.abs(p.y - goalPt.y) <= CELL / 2 + 0.01,
      h: (p) => Math.hypot(p.x - goalPt.x, p.y - goalPt.y),
    },
    (last) => (walkable(last, goalPt, solids) ? goalPt : null),
    solids,
  );
}

/** target에서 reach 안의 설 수 있는 곳 중 from에서 가장 빨리 닿는 곳까지의 경로 (전 놓을 자리 찾기) */
export function findPathNear(from: Vec, target: Vec, reach: number, solids: readonly Rect[] = MOM_SOLIDS): Vec[] {
  return solve(
    from,
    {
      isGoal: (p) => Math.hypot(p.x - target.x, p.y - target.y) <= reach,
      h: (p) => Math.max(0, Math.hypot(p.x - target.x, p.y - target.y) - reach),
    },
    null,
    solids,
  );
}

/** 경로 길이 (시작점 포함) */
export function pathLength(from: Vec, pts: readonly Vec[]): number {
  let len = 0;
  let a = from;
  for (const b of pts) {
    len += Math.hypot(b.x - a.x, b.y - a.y);
    a = b;
  }
  return len;
}
