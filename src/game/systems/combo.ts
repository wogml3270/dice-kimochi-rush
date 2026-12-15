/** 콤보 배율·점수 (README 3.3). */
import { CFG } from '../data/config';

export function comboMultiplier(combo: number): number {
  if (combo >= 15) return 2;
  if (combo >= 10) return 1.5;
  if (combo >= 5) return 1.2;
  return 1;
}

export function comboColor(combo: number): string {
  if (combo >= 15) return '#FF3FA4';
  if (combo >= 10) return '#FF7AC8';
  if (combo >= 5) return '#F5C542';
  return '#C9C3B8';
}

/** 기본 점수 × 콤보 배율 × (피버 중이면 2배) */
export function scoreFor(base: number, combo: number, fever = false): number {
  const mult = comboMultiplier(combo) * (fever ? CFG.feverScoreMult : 1);
  return Math.round(base * mult);
}
