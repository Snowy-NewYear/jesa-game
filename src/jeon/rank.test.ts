import { describe, expect, it } from 'vitest';
import { submitJeonRank } from './rank';

function fakeWin(api: unknown, store: Record<string, string> = {}) {
  const ls = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
  };
  const parent = { SV_RANK: api } as unknown as Window;
  return { parent, localStorage: ls } as unknown as Window;
}

describe('마을 랭킹 연동 (SV_RANK)', () => {
  it('마을 안이면 jeon 점수를 보내고 순위를 받는다', async () => {
    const sent: unknown[] = [];
    const win = fakeWin({ submit: async (g: string, row: unknown) => (sent.push([g, row]), { rank: 3, total: 20, saved: true, loggedIn: true }) });
    const r = await submitJeonRank(1234.7, win);
    expect(sent).toEqual([['jeon', { score: 1234, clear_ms: null }]]);
    expect(r).toEqual({ rank: 3, total: 20, saved: true, loggedIn: true });
  });

  it('손님이면 loggedIn=false 그대로', async () => {
    const r = await submitJeonRank(500, fakeWin({ submit: async () => ({ rank: 7, total: 9, saved: false, loggedIn: false }) }));
    expect(r?.loggedIn).toBe(false);
  });

  it('마을 밖이면 순위 없이 이 기기 최고 점수만 sv_rank.jeon에', async () => {
    const store: Record<string, string> = { sv_rank: JSON.stringify({ kite: 300, jeon: 800 }) };
    const win = fakeWin(undefined, store);
    expect(await submitJeonRank(600, win)).toBeNull();
    expect(JSON.parse(store.sv_rank)).toEqual({ kite: 300, jeon: 800 });
    await submitJeonRank(900, win);
    expect(JSON.parse(store.sv_rank)).toEqual({ kite: 300, jeon: 900 });
  });

  it('이상한 답이나 실패면 null', async () => {
    expect(await submitJeonRank(100, fakeWin({ submit: async () => null }))).toBeNull();
    expect(await submitJeonRank(100, fakeWin({ submit: async () => ({ rank: 0, total: 0 }) }))).toBeNull();
    expect(await submitJeonRank(100, fakeWin({ submit: async () => Promise.reject(new Error('x')) }))).toBeNull();
  });
});
