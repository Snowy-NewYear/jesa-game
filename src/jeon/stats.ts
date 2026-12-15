// 누적 기록·칭호. 저장 방식은 storage.ts가 담당한다.

import { STATS_KEY, TITLES as TITLE_TABLE } from './constants';
import type { MissionDef } from './constants';
import type { Cause } from './logic';

/** 누적 기록. best = 최고 점수 */
export interface JeonStats {
  best: number;
  playCount: number;
  totalEaten: number;
}

export interface JeonTitle {
  min: number;
  name: string;
}

export const TITLES: readonly JeonTitle[] = TITLE_TABLE;

export function titleFor(score: number): JeonTitle {
  let t = TITLES[0];
  for (const x of TITLES) if (score >= x.min) t = x;
  return t;
}

export interface JeonGameData {
  score: number;
  eaten: number;
  byType: number[];
  /** 5개 이상 먹고 살아남아 성공 */
  cleared: boolean;
  /** 고득점 해피엔딩 ('몰래 먹기의 달인!') */
  master: boolean;
  /** 실패 원인 */
  lastCause: Cause;
  maxCombo: number;
  /** 이번 판 보너스 미션 */
  mission: { def: MissionDef; progress: number; done: boolean } | null;
}

export interface JeonOutcome extends JeonGameData {
  isNewBest: boolean;
  previousBest: number;
  title: JeonTitle;
  next: { title: JeonTitle; remaining: number } | null;
  stats: JeonStats;
}

export const createStats = (): JeonStats => ({ best: 0, playCount: 0, totalEaten: 0 });

export function sanitizeStats(raw: unknown): JeonStats {
  const r = (raw ?? {}) as Partial<JeonStats>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return { best: n(r.best), playCount: n(r.playCount), totalEaten: n(r.totalEaten) };
}

export function applyGame(prev: JeonStats, game: JeonGameData): JeonOutcome {
  const isNewBest = game.score > prev.best;
  const stats: JeonStats = {
    best: Math.max(prev.best, game.score),
    playCount: prev.playCount + 1,
    totalEaten: prev.totalEaten + game.eaten,
  };
  const title = titleFor(game.score);
  const nextTitle = TITLES.find((t) => t.min > game.score) ?? null;
  return {
    ...game,
    isNewBest,
    previousBest: prev.best,
    title,
    next: nextTitle ? { title: nextTitle, remaining: nextTitle.min - game.score } : null,
    stats,
  };
}

// ───────── 저장소 ─────────

export interface JeonStatsRepository {
  load(): JeonStats;
  save(stats: JeonStats): void;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class LocalStorageJeonRepository implements JeonStatsRepository {
  private memory: JeonStats | null = null;
  constructor(private storage: StorageLike | null = safeStorage()) {}

  load(): JeonStats {
    try {
      const raw = this.storage?.getItem(STATS_KEY);
      if (raw) return (this.memory = sanitizeStats(JSON.parse(raw)));
    } catch {
      /* 손상된 값은 무시 */
    }
    return (this.memory ??= createStats());
  }

  save(stats: JeonStats): void {
    this.memory = stats;
    try {
      this.storage?.setItem(STATS_KEY, JSON.stringify(stats));
    } catch {
      /* 저장이 막혀도 이번 세션 동안은 메모리 값으로 유지 */
    }
  }
}
