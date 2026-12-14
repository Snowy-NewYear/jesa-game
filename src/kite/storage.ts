// 저장소. 지금은 localStorage지만, 나중에 서버 저장으로 바꿀 땐
// KiteStatsRepository를 구현한 새 클래스를 KiteGame의 statsRepository prop으로 넘기면 된다.

import { OLD_STATS_KEY_V1, SETTINGS_KEY, STATS_KEY } from './constants';
import { createStats, migrateFromV1, sanitizeStats, type KiteStats } from './stats';

export interface KiteStatsRepository {
  load(): KiteStats;
  save(stats: KiteStats): void;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * localStorage 기반 저장소. 매번 저장소에서 새로 읽으므로 탭을 여러 개 열어도 서로 덮어쓰지 않는다.
 * 사생활 보호 모드 등으로 막히면 메모리 값으로만 동작한다.
 */
export class LocalStorageStatsRepository implements KiteStatsRepository {
  private memory: KiteStats | null = null;

  constructor(private storage: StorageLike | null = safeStorage()) {}

  load(): KiteStats {
    try {
      const raw = this.storage?.getItem(STATS_KEY);
      if (raw) return (this.memory = sanitizeStats(JSON.parse(raw)));
      if (this.memory) return this.memory;
      // 예전(비행 시간 기준) 통계가 있으면 복주머니·플레이 횟수 등만 이어 간다
      const old = this.storage?.getItem(OLD_STATS_KEY_V1);
      return (this.memory = old ? migrateFromV1(JSON.parse(old)) : createStats());
    } catch {
      return (this.memory ??= createStats());
    }
  }

  save(stats: KiteStats): void {
    this.memory = stats;
    try {
      this.storage?.setItem(STATS_KEY, JSON.stringify(stats));
    } catch {
      /* 저장 실패해도 이번 세션 동안은 메모리 값으로 유지된다 */
    }
  }
}

/** 테스트·임시용 메모리 저장소 */
export class MemoryStatsRepository implements KiteStatsRepository {
  constructor(private stats: KiteStats = createStats()) {}
  load() {
    return this.stats;
  }
  save(stats: KiteStats) {
    this.stats = stats;
  }
}

// ───────── 설정 (소리·진동) ─────────

export interface KiteSettings {
  sound: boolean;
  vibration: boolean;
}

export const DEFAULT_SETTINGS: KiteSettings = { sound: true, vibration: true };

export function loadSettings(storage: StorageLike | null = safeStorage()): KiteSettings {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const r = JSON.parse(raw) as Partial<KiteSettings>;
    return { sound: r.sound !== false, vibration: r.vibration !== false };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: KiteSettings, storage: StorageLike | null = safeStorage()) {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* 무시 */
  }
}

export const formatSeconds = (s: number) => `${(Math.floor(s * 10) / 10).toFixed(1)}초`;
export const formatMeters = (m: number) => `${Math.max(0, Math.floor(m))}m`;
