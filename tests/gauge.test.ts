import { describe, expect, it } from 'vitest';
import { CFG } from '../src/game/data/config';
import {
  applyGauge,
  canStartFever,
  clamp,
  expressionFor,
  kimochiMultiplier,
  resolveHit,
} from '../src/game/systems/gauge';

describe('기모찌 게이지 계산', () => {
  it('짤짤이는 HP 1 피해와 기모찌 -5%', () => {
    const out = resolveHit('jab');
    expect(out.hpDelta).toBe(-1);
    expect(out.kimochiDelta).toBe(-CFG.jab.kimochi * -1);
    expect(out.kimochiDelta).toBe(-5);
  });

  it('짤짤이 3연속 피격이면 추가로 -5%', () => {
    expect(resolveHit('jab', { jabStreak: 1 }).kimochiDelta).toBe(-5);
    expect(resolveHit('jab', { jabStreak: 2 }).kimochiDelta).toBe(-5);
    expect(resolveHit('jab', { jabStreak: 3 }).kimochiDelta).toBe(-10);
    expect(resolveHit('jab', { jabStreak: 6 }).kimochiDelta).toBe(-10);
  });

  it('강타는 기모찌 +18%, HP -14', () => {
    const out = resolveHit('heavy', { hpRatio: 1 });
    expect(out.kimochiDelta).toBe(18);
    expect(out.hpDelta).toBe(-14);
    expect(out.hitstop).toBeGreaterThan(0.05);
  });

  it('HP 30% 이하면 기모찌 획득이 1.5배', () => {
    expect(kimochiMultiplier(0.31)).toBe(1);
    expect(kimochiMultiplier(0.3)).toBe(1.5);
    expect(resolveHit('heavy', { hpRatio: 0.2 }).kimochiDelta).toBe(27);
  });

  it('즉사기는 미패링 시 -40 HP', () => {
    const out = resolveHit('death');
    expect(out.hpDelta).toBe(-40);
    expect(out.kimochiDelta).toBe(0);
  });

  it('즉사기를 패링하면 기모찌 +25%와 보너스 점수', () => {
    const out = resolveHit('death', { parried: true });
    expect(out.hpDelta).toBe(0);
    expect(out.kimochiDelta).toBe(CFG.parryKimochi);
    expect(out.score).toBe(CFG.parryScore);
  });

  it('일반 공격 패링은 기모찌를 주지 않는다', () => {
    expect(resolveHit('heavy', { parried: true }).kimochiDelta).toBe(0);
    expect(resolveHit('jab', { parried: true }).hpDelta).toBe(0);
  });

  it('게이지는 0~100으로 제한되고 초과분은 점수로 환산', () => {
    expect(applyGauge(40, 30)).toEqual({ gauge: 70, overflowScore: 0 });
    expect(applyGauge(95, 18)).toEqual({ gauge: 100, overflowScore: 13 * 100 });
    expect(applyGauge(3, -5)).toEqual({ gauge: 0, overflowScore: 0 });
    expect(applyGauge(90, 20)).toEqual({ gauge: 100, overflowScore: 10 * 100 });
  });

  it('표정은 게이지 구간을 따른다', () => {
    expect(expressionFor(0)).toBe('calm');
    expect(expressionFor(1)).toBe('smile');
    expect(expressionFor(39)).toBe('smile');
    expect(expressionFor(40)).toBe('joy');
    expect(expressionFor(79)).toBe('joy');
    expect(expressionFor(80)).toBe('fever');
    expect(expressionFor(100)).toBe('fever');
    expect(expressionFor(100, true)).toBe('ko');
  });

  it('피버는 게이지 100%에서만 발동', () => {
    expect(canStartFever(99)).toBe(false);
    expect(canStartFever(100)).toBe(true);
    expect(canStartFever(140)).toBe(true);
  });

  it('clamp 유틸', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
  });
});
