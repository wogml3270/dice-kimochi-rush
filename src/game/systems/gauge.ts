/**
 * 기모찌 게이지 / 피격 결과 계산 — 순수 함수 (Vitest 대상).
 * 규칙: README 3.2 / 3.3, brief의 테스트 웨이브 수치.
 */
import { CFG } from '../data/config';
import type { AttackGrade, Expression } from '../types';

export interface HitOutcome {
  /** 음수 = HP 감소 */
  hpDelta: number;
  /** + 기모찌 획득, - 기모찌 감소 */
  kimochiDelta: number;
  hitstop: number;
  shake: number;
  score: number;
  /** 콤보를 끊는 피격인지 (패링 판정 성공, 즉사기 피격) */
  breaksCombo: boolean;
  kos: boolean;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** HP 30% 이하 '벼랑 끝 쾌감' 배율 */
export function kimochiMultiplier(hpRatio: number): number {
  return hpRatio <= CFG.lowHpThreshold ? CFG.lowHpKimochiMult : 1;
}

/**
 * 한 번의 피격(또는 패링) 결과를 계산한다.
 * @param grade 공격 등급
 * @param opts.parried 패기로 튕겨냈는지
 * @param opts.hpRatio 현재 HP 비율 (기모찌 획득 배율)
 * @param opts.jabStreak 짤짤이 연속 피격 수 (3연속이면 추가 감소)
 */
export function resolveHit(
  grade: AttackGrade,
  opts: { parried?: boolean; hpRatio?: number; jabStreak?: number } = {},
): HitOutcome {
  const parried = opts.parried ?? false;
  const hpRatio = opts.hpRatio ?? 1;

  if (parried) {
    if (grade === 'death') {
      return {
        hpDelta: 0,
        kimochiDelta: CFG.parryKimochi,
        hitstop: 0.05,
        shake: 6,
        score: CFG.parryScore,
        breaksCombo: true,
        kos: false,
      };
    }
    // 일반 공격 패링: 기모찌 0, 피해 0 (쾌감 없음)
    return { hpDelta: 0, kimochiDelta: 0, hitstop: 0, shake: 3, score: 40, breaksCombo: true, kos: false };
  }

  if (grade === 'jab') {
    const streak = opts.jabStreak ?? 0;
    const extra = streak > 0 && streak % CFG.jabStreakEvery === 0 ? CFG.jabStreakPenalty : 0;
    return {
      hpDelta: -CFG.jab.hp,
      kimochiDelta: CFG.jab.kimochi - extra,
      hitstop: CFG.jab.hitstop,
      shake: CFG.jab.shake,
      score: 0,
      breaksCombo: false,
      kos: false,
    };
  }

  if (grade === 'heavy') {
    const gain = Math.round(CFG.heavy.kimochi * kimochiMultiplier(hpRatio));
    return {
      hpDelta: -CFG.heavy.hp,
      kimochiDelta: gain,
      hitstop: CFG.heavy.hitstop,
      shake: CFG.heavy.shake,
      score: CFG.heavy.score,
      breaksCombo: false,
      kos: false,
    };
  }

  // 즉사기 미패링
  return {
    hpDelta: -CFG.death.hp,
    kimochiDelta: CFG.death.kimochi,
    hitstop: CFG.death.hitstop,
    shake: CFG.death.shake,
    score: 0,
    breaksCombo: true,
    kos: false,
  };
}

/** 게이지 적용 + 100% 초과분을 점수로 환산 */
export function applyGauge(
  current: number,
  delta: number,
  max = CFG.maxKimochi,
): { gauge: number; overflowScore: number } {
  const raw = current + delta;
  const gauge = clamp(raw, 0, max);
  const overflow = Math.max(0, raw - max);
  return { gauge, overflowScore: Math.round(overflow * CFG.overflowScorePerPercent) };
}

/** 표정 5단계 중 게이지 기반 4단계 (KO는 별도 처리) */
export function expressionFor(gauge: number, ko = false): Expression {
  if (ko) return 'ko';
  if (gauge >= 80) return 'fever';
  if (gauge >= 40) return 'joy';
  if (gauge > 0) return 'smile';
  return 'calm';
}

/** 피버 사용 가능 여부 (게이지 100%) */
export function canStartFever(gauge: number): boolean {
  return gauge >= CFG.maxKimochi;
}
