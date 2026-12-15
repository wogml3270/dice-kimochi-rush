/** 웨이브 진행 상태 (테스트 웨이브 1~3). */
import { CFG, WAVES } from '../data/config';

export const WAVE_COUNT = WAVES.length;

export function waveTimeLeft(elapsed: number, duration = CFG.waveDuration): number {
  return Math.max(0, duration - elapsed);
}

export function isWaveFinished(elapsed: number, enemyHp: number, duration = CFG.waveDuration): boolean {
  return enemyHp <= 0 || elapsed >= duration;
}

export function isLastWave(index: number): boolean {
  return index >= WAVE_COUNT - 1;
}

/** 웨이브 클리어 보너스: 남은 시간 + 남은 적 HP 비중 */
export function waveClearBonus(elapsed: number, enemyHp: number, maxHp: number): number {
  const timeBonus = Math.round(waveTimeLeft(elapsed) * 40);
  const hpBonus = Math.round((enemyHp / Math.max(1, maxHp)) * 600);
  return timeBonus + hpBonus;
}
