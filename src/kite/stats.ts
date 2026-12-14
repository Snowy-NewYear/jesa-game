// 누적 기록과 보상 계산 (순수 함수). 저장 방식은 storage.ts의 저장소가 담당한다.
// 기록 기준 = 한 판에서 도달한 최고 높이(m).

import { REWARDS } from './constants';
import { nextTitle, titleFor, TITLES, type KiteTitle } from './titles';

/** 한옥마을 본 프로젝트와 공유할 연날리기 기록 */
export interface KiteStats {
  version: 2;
  /** 최고 높이 (m) */
  bestHeight: number;
  /** 누적 비행 시간(초) */
  totalFlightTime: number;
  /** 총 플레이 횟수 (STEP 1 실패 포함) */
  playCount: number;
  bestCombo: number;
  /** 가장 길게 구간 안에서 버틴 시간 */
  bestStreak: number;
  /** 획득한 칭호 id */
  unlockedTitles: string[];
  /** 복주머니 재화 (상점·다른 미니게임과 연동 예정) */
  pouches: number;
}

export function createStats(): KiteStats {
  return {
    version: 2,
    bestHeight: 0,
    totalFlightTime: 0,
    playCount: 0,
    bestCombo: 0,
    bestStreak: 0,
    unlockedTitles: [],
    pouches: 0,
  };
}

/** 한 판의 결과 */
export interface GameSummary {
  /** STEP 1을 통과했는가 (false면 비행 기록 없음) */
  launched: boolean;
  /** 이번 판 최고 높이 (m) */
  height: number;
  /** 비행 시간 (초, 누적용) */
  flightTime: number;
  maxCombo: number;
  bestStreak: number;
  /** 이번 판에 PERFECT COMBO로 받은 복주머니 */
  comboPouches: number;
}

export interface GameOutcome {
  stats: KiteStats;
  /** 이번 판 최고 높이 (m) */
  height: number;
  flightTime: number;
  isNewBest: boolean;
  title: KiteTitle;
  /** 이번 판에 처음 얻은 칭호인가 */
  isNewTitle: boolean;
  /** 다음 칭호와 남은 높이(m) */
  next: { title: KiteTitle; remaining: number } | null;
  maxCombo: number;
  comboPouches: number;
  pouchesEarned: number;
}

/** 이번 판 복주머니 = 콤보로 받은 것 + 최고 기록 보너스 */
export function pouchesFor(summary: GameSummary, isNewBest: boolean): number {
  if (!summary.launched) return 0;
  return summary.comboPouches + (isNewBest ? REWARDS.POUCH_NEW_BEST : 0);
}

/** 이전 기록 + 이번 판 → 새 기록 (원본은 바꾸지 않음) */
export function applyGame(prev: KiteStats, summary: GameSummary): GameOutcome {
  const height = summary.launched ? Math.max(0, Math.floor(summary.height)) : 0;
  const flightTime = summary.launched ? summary.flightTime : 0;
  const isNewBest = summary.launched && height > prev.bestHeight;
  const title = titleFor(height);
  const isNewTitle = summary.launched && !prev.unlockedTitles.includes(title.id);
  const pouchesEarned = pouchesFor(summary, isNewBest);

  const unlocked = new Set(prev.unlockedTitles);
  if (summary.launched) for (const t of TITLES) if (height >= t.minMeters) unlocked.add(t.id);

  const stats: KiteStats = {
    ...prev,
    bestHeight: Math.max(prev.bestHeight, height),
    totalFlightTime: Math.round((prev.totalFlightTime + flightTime) * 10) / 10,
    playCount: prev.playCount + 1,
    bestCombo: Math.max(prev.bestCombo, summary.maxCombo),
    bestStreak: Math.max(prev.bestStreak, Math.floor(summary.bestStreak * 10) / 10),
    unlockedTitles: TITLES.filter((t) => unlocked.has(t.id)).map((t) => t.id),
    pouches: prev.pouches + pouchesEarned,
  };
  return {
    stats,
    height,
    flightTime,
    isNewBest,
    title,
    isNewTitle,
    next: nextTitle(height),
    maxCombo: summary.maxCombo,
    comboPouches: summary.launched ? summary.comboPouches : 0,
    pouchesEarned,
  };
}

function readNumber(r: Record<string, unknown>, k: string): number {
  const v = Number(r[k]);
  return Number.isFinite(v) && v >= 0 ? v : 0;
}

/** 저장된 값이 깨졌어도 안전하게 읽는다 */
export function sanitizeStats(raw: unknown): KiteStats {
  const base = createStats();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  return {
    version: 2,
    bestHeight: Math.floor(readNumber(r, 'bestHeight')),
    totalFlightTime: readNumber(r, 'totalFlightTime'),
    playCount: Math.floor(readNumber(r, 'playCount')),
    bestCombo: Math.floor(readNumber(r, 'bestCombo')),
    bestStreak: readNumber(r, 'bestStreak'),
    unlockedTitles: Array.isArray(r.unlockedTitles) ? r.unlockedTitles.filter((x): x is string => typeof x === 'string') : [],
    pouches: Math.floor(readNumber(r, 'pouches')),
  };
}

/**
 * 예전(비행 시간 기준) 통계에서 옮겨 올 것만 옮긴다.
 * 최고 기록과 칭호는 기준(초 → m)이 달라 새로 시작하고, 복주머니·플레이 횟수 등은 그대로 이어 간다.
 */
export function migrateFromV1(raw: unknown): KiteStats {
  const stats = createStats();
  if (!raw || typeof raw !== 'object') return stats;
  const r = raw as Record<string, unknown>;
  stats.totalFlightTime = readNumber(r, 'totalFlightTime');
  stats.playCount = Math.floor(readNumber(r, 'playCount'));
  stats.bestCombo = Math.floor(readNumber(r, 'bestCombo'));
  stats.bestStreak = readNumber(r, 'bestStreak');
  stats.pouches = Math.floor(readNumber(r, 'pouches'));
  return stats;
}
