// 누적 기록·칭호·설정 저장 (기존 전 게임과 같은 localStorage 저장소 구조)

import { FOOD_ORDER, SETTINGS_KEY, STATS_KEY, TITLES, type FoodType } from './config';
import type { EndReason } from './logic';

export interface JesaStats {
  best: number;
  playCount: number;
  totalEaten: number;
  /** 히든 해피엔딩을 본 횟수 */
  happyCount: number;
}

export interface JesaGameData {
  score: number;
  eaten: number;
  byType: Record<FoodType, number>;
  focusCount: number;
  survival: number;
  endReason: EndReason;
}

export interface JesaTitle {
  min: number;
  name: string;
}

export interface JesaOutcome extends JesaGameData {
  isNewBest: boolean;
  previousBest: number;
  title: JesaTitle;
  next: { title: JesaTitle; remaining: number } | null;
  stats: JesaStats;
}

export function titleFor(score: number): JesaTitle {
  let t: JesaTitle = TITLES[0];
  for (const x of TITLES) if (score >= x.min) t = x;
  return t;
}

export const createStats = (): JesaStats => ({ best: 0, playCount: 0, totalEaten: 0, happyCount: 0 });

export function sanitizeStats(raw: unknown): JesaStats {
  const r = (raw ?? {}) as Partial<JesaStats>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return { best: n(r.best), playCount: n(r.playCount), totalEaten: n(r.totalEaten), happyCount: n(r.happyCount) };
}

export function applyGame(prev: JesaStats, game: JesaGameData): JesaOutcome {
  const isNewBest = game.score > prev.best;
  const stats: JesaStats = {
    best: Math.max(prev.best, game.score),
    playCount: prev.playCount + 1,
    totalEaten: prev.totalEaten + game.eaten,
    happyCount: (prev.happyCount ?? 0) + (game.endReason === 'happy' ? 1 : 0),
  };
  const nextTitle = TITLES.find((t) => t.min > game.score) ?? null;
  return {
    ...game,
    byType: Object.fromEntries(FOOD_ORDER.map((f) => [f, game.byType[f] ?? 0])) as Record<FoodType, number>,
    isNewBest,
    previousBest: prev.best,
    title: titleFor(game.score),
    next: nextTitle ? { title: nextTitle, remaining: nextTitle.min - game.score } : null,
    stats,
  };
}

export interface JesaStatsRepository {
  load(): JesaStats;
  save(stats: JesaStats): void;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class LocalStorageJesaRepository implements JesaStatsRepository {
  private memory: JesaStats | null = null;
  constructor(private storage: StorageLike | null = safeStorage()) {}

  load(): JesaStats {
    try {
      const raw = this.storage?.getItem(STATS_KEY);
      if (raw) return (this.memory = sanitizeStats(JSON.parse(raw)));
    } catch {
      /* 손상된 값은 무시 */
    }
    return (this.memory ??= createStats());
  }

  save(stats: JesaStats): void {
    this.memory = stats;
    try {
      this.storage?.setItem(STATS_KEY, JSON.stringify(stats));
    } catch {
      /* 저장이 막혀도 이번 세션은 메모리 값으로 */
    }
  }
}

export interface JesaSettings {
  sound: boolean;
  vibration: boolean;
}

export function loadSettings(storage: StorageLike | null = safeStorage()): JesaSettings {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<JesaSettings>;
      return { sound: v.sound !== false, vibration: v.vibration !== false };
    }
  } catch {
    /* 기본값 */
  }
  return { sound: true, vibration: true };
}

export function saveSettings(s: JesaSettings, storage: StorageLike | null = safeStorage()) {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* 무시 */
  }
}

let vibrationOn = true;
export function setVibration(on: boolean) {
  vibrationOn = on;
}
export function vibrate(pattern: readonly number[]) {
  if (!vibrationOn) return;
  try {
    navigator.vibrate?.([...pattern]);
  } catch {
    /* 진동을 막은 환경 */
  }
}
