import { describe, expect, it } from 'vitest';
import { CFG } from '../src/game/data/config';
import {
  canParry,
  createParryState,
  isParryActive,
  parryReadyRatio,
  parrySucceeds,
  tickParry,
  tryParry,
} from '../src/game/systems/parry';

describe('무장색 패기 판정', () => {
  it('쿨타임이 없으면 발동하고 0.25초 판정이 열린다', () => {
    const s = createParryState();
    expect(canParry(s)).toBe(true);
    expect(tryParry(s)).toBe(true);
    expect(isParryActive(s)).toBe(true);
    expect(s.active).toBe(CFG.parryWindow);
    expect(s.cooldown).toBe(CFG.parryCooldown);
  });

  it('판정 시간이 지나면 더 이상 튕기지 않는다', () => {
    const s = createParryState();
    tryParry(s);
    tickParry(s, 0.2);
    expect(isParryActive(s)).toBe(true);
    expect(parrySucceeds(s)).toBe(true);
    tickParry(s, 0.06);
    expect(isParryActive(s)).toBe(false);
    expect(parrySucceeds(s)).toBe(false);
  });

  it('쿨타임 0.9초 동안은 재사용 불가', () => {
    const s = createParryState();
    tryParry(s);
    tickParry(s, 0.3);
    expect(canParry(s)).toBe(false);
    expect(tryParry(s)).toBe(false);
    tickParry(s, 0.61);
    expect(canParry(s)).toBe(true);
    expect(tryParry(s)).toBe(true);
  });

  it('쿨타임 진행도는 HUD 표시용 0~1', () => {
    const s = createParryState();
    tryParry(s);
    expect(parryReadyRatio(s)).toBe(0);
    tickParry(s, 0.45);
    expect(parryReadyRatio(s)).toBeCloseTo(0.5, 5);
    tickParry(s, 0.45);
    expect(parryReadyRatio(s)).toBe(1);
  });
});
