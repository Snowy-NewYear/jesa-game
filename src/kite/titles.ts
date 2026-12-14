// 최고 높이(m)별 칭호

export interface KiteTitle {
  id: string;
  /** 이 높이(m) 이상이면 획득 */
  minMeters: number;
  name: string;
}

// 완벽하게 날리면 초당 약 2.2m 오른다 (15초 ≈ 33m, 60초 ≈ 130m)
export const TITLES: readonly KiteTitle[] = [
  { id: 'awkward', minMeters: 0, name: '연과 아직 어색한 사이' },
  { id: 'sprout', minMeters: 10, name: '연날리기 새싹' },
  { id: 'kid', minMeters: 30, name: '동네 연날리기 어린이' },
  { id: 'master', minMeters: 60, name: '한옥마을 연날리기 고수' },
  { id: 'windTamer', minMeters: 120, name: '바람을 다스리는 자' },
  { id: 'skyRuler', minMeters: 240, name: '하늘의 지배자' },
  { id: 'legend', minMeters: 360, name: '전설의 연날리기 장인' },
];

export function titleFor(meters: number): KiteTitle {
  let found = TITLES[0];
  for (const t of TITLES) if (meters >= t.minMeters) found = t;
  return found;
}

/** 다음 칭호와 남은 높이(m). 마지막 칭호면 null */
export function nextTitle(meters: number): { title: KiteTitle; remaining: number } | null {
  const next = TITLES.find((t) => t.minMeters > meters);
  if (!next) return null;
  return { title: next, remaining: next.minMeters - meters };
}
