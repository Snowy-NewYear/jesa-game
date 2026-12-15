// 마을 랭킹 게시판 연동 — 연날리기(kite-game src/kite/villageRank.ts)와 같은 방식.
// 전 훔쳐먹기는 마을(snowy-newyear.github.io/snow-village) 안의 iframe에서 같은 주소로 열린다.
// 기록 저장·순위 계산은 마을의 window.SV_RANK가 맡는다 (마을의 Supabase 로그인을 그대로 쓴다):
//   SV_RANK.submit('jeon', { score: 점수, clear_ms: null })
//     → { rank: 내 전체 순위, total: 기록이 있는 사람 수, saved: 서버에 저장됐는지, loggedIn }
// 로그인한 사람은 계정마다 최고 점수 한 줄이 서버(sv_rank, game='jeon')에 남고,
// 손님은 저장 없이 '이 기록이면 몇 등'만 받는다.
// 마을 밖에서 열었거나 마을이 서버에 연결되지 않았으면 순위를 보여 주지 않는다
// (그래도 이 기기 최고 점수는 마을과 같은 localStorage sv_rank.jeon에 남겨 게시판의 '나' 줄에 나온다).

export const GAME_ID = 'jeon';

export interface RankInfo {
  rank: number;
  total: number;
  /** 이번 기록(또는 더 좋은 예전 기록)이 서버 랭킹에 올라가 있는지 */
  saved: boolean;
  /** 로그인한 사람인지 */
  loggedIn: boolean;
}

interface RankRow {
  score: number;
  clear_ms: null;
}

interface VillageRankApi {
  submit(game: string, row: RankRow): Promise<unknown>;
}

function villageApi(win: Window): VillageRankApi | null {
  const pick = (w: Window | null | undefined): VillageRankApi | null => {
    try {
      const api = (w as unknown as { SV_RANK?: VillageRankApi } | null)?.SV_RANK;
      return api && typeof api.submit === 'function' ? api : null;
    } catch {
      return null; // 다른 주소의 창이면 읽을 수 없다
    }
  };
  return (win.parent !== win ? pick(win.parent) : null) ?? pick(win);
}

const isRank = (v: unknown): v is RankInfo => {
  const r = v as Partial<RankInfo> | null;
  return !!r && Number.isInteger(r.rank) && (r.rank ?? 0) > 0 && Number.isInteger(r.total) && (r.total ?? 0) >= (r.rank ?? 1);
};

/** 마을 밖에서 열었을 때: 이 기기 최고 점수만 마을과 같은 키(sv_rank.jeon)에 남긴다 */
function keepLocalBest(score: number, win: Window) {
  try {
    const raw = win.localStorage.getItem('sv_rank');
    const r = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
    const prev = typeof r[GAME_ID] === 'number' ? (r[GAME_ID] as number) : 0;
    if (score > prev) win.localStorage.setItem('sv_rank', JSON.stringify({ ...r, [GAME_ID]: score }));
  } catch {
    /* 저장이 막혀도 결과 화면은 보인다 */
  }
}

/** 한 판 점수를 마을 랭킹에 보내고 내 전체 순위를 받는다. 못 받으면 null (순위 줄을 숨긴다) */
export async function submitJeonRank(score: number, win: Window = window, timeoutMs = 8000): Promise<RankInfo | null> {
  const s = Math.max(0, Math.floor(score));
  const api = villageApi(win);
  if (!api) {
    keepLocalBest(s, win);
    return null;
  }
  try {
    const r = await Promise.race([api.submit(GAME_ID, { score: s, clear_ms: null }), new Promise((res) => setTimeout(() => res(null), timeoutMs))]);
    if (!isRank(r)) return null;
    return { rank: r.rank, total: r.total, saved: !!r.saved, loggedIn: !!r.loggedIn };
  } catch {
    return null;
  }
}
