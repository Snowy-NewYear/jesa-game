import { describe, expect, it } from 'vitest';
import { parseLook } from './look';

const wear = '{"top":"top_pirate"}';
const good = { v: 1, a: 'tiger', w: wear, cw: 56, ch: 48, ox: 12, oy: 14, img: 'data:image/png;base64,AAAA' };

describe('마을에서 넘겨받는 내 모습(svlook)', () => {
  it('지금 옷과 같으면 쓴다', () => {
    expect(parseLook(JSON.stringify(good), wear)?.a).toBe('tiger');
    expect(parseLook(JSON.stringify({ ...good, w: '' }), null)?.a).toBe('tiger');
  });
  it('옷이 다르거나 없거나 깨졌으면 안 쓴다(기본 동물로)', () => {
    expect(parseLook(JSON.stringify(good), '{}')).toBeNull();
    expect(parseLook(null, wear)).toBeNull();
    expect(parseLook('{깨짐', wear)).toBeNull();
    expect(parseLook(JSON.stringify({ ...good, img: 'https://x/y.png' }), wear)).toBeNull();
    expect(parseLook(JSON.stringify({ ...good, cw: 9999 }), wear)).toBeNull();
  });
});
