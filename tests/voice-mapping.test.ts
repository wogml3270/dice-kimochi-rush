import { describe, expect, it } from 'vitest';
import { VOICE_POOLS } from '../src/duel/sound';

/**
 * 일본어 원작 보이스 4종(kimochi-1~4.mp3)의 상황별 매칭 검증.
 *  1. キモティー！！          → 피격
 *  2. ォオ！イエス！キモティー！ → 피격
 *  3. もっと！もっと強く来いよ！！→ 도발
 *  4. テゾーロ様ぁ！！黄金の斧だぁ！！→ 러시 발동·황금갑옷
 */
describe('일본어 원작 보이스 매칭', () => {
  it('피격은 키모티~!!(1)·예스 키모티~!(2) 두 대사를 쓴다', () => {
    const pool = VOICE_POOLS.hit.pool;
    expect(pool).toContain(0);
    expect(pool).toContain(1);
    expect(pool.every(i => i === 0 || i === 1)).toBe(true);
    // "キモティー！！" 쪽이 더 자주 나온다.
    expect(pool.filter(i => i === 0).length).toBeGreaterThan(pool.filter(i => i === 1).length);
  });

  it('도발은 못토! 못토 츠요쿠 코이요!!(3)만 쓴다', () => {
    expect(VOICE_POOLS.taunt.pool).toEqual([2]);
  });

  it('러시 발동·황금갑옷은 테조로 사마~(4)만 쓴다', () => {
    expect(VOICE_POOLS.special.pool).toEqual([3]);
  });

  it('세 묶음 모두 쿨다운이 있어 연타에 대사가 겹치지 않는다', () => {
    for (const cfg of Object.values(VOICE_POOLS)) {
      expect(cfg.cooldown).toBeGreaterThanOrEqual(300);
    }
  });
});
