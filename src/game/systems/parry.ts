/**
 * 무장색 패기 판정 — 순수 함수 (Vitest 대상).
 * 판정 0.25초, 쿨타임 0.9초.
 */
import { CFG } from '../data/config';

export interface ParryState {
  /** 남은 판정 시간 (0이면 비활성) */
  active: number;
  /** 남은 쿨타임 */
  cooldown: number;
}

export function createParryState(): ParryState {
  return { active: 0, cooldown: 0 };
}

export function canParry(state: ParryState): boolean {
  return state.cooldown <= 0;
}

export function isParryActive(state: ParryState): boolean {
  return state.active > 0;
}

/** 패기 발동. 성공하면 true. */
export function tryParry(state: ParryState, window = CFG.parryWindow, cooldown = CFG.parryCooldown): boolean {
  if (!canParry(state)) return false;
  state.active = window;
  state.cooldown = cooldown;
  return true;
}

export function tickParry(state: ParryState, dt: number): void {
  state.active = Math.max(0, state.active - dt);
  state.cooldown = Math.max(0, state.cooldown - dt);
}

/** HUD용 쿨타임 진행도 0..1 (1 = 사용 가능) */
export function parryReadyRatio(state: ParryState, cooldown = CFG.parryCooldown): number {
  if (state.cooldown <= 0) return 1;
  return 1 - state.cooldown / cooldown;
}

/**
 * 패링 성공 판정: 판정이 살아있는 동안 들어온 공격만 튕긴다.
 * (즉사기 타이밍: 붉은 선이 가장 밝아질 때 = 판정 중이어야 함)
 */
export function parrySucceeds(state: ParryState): boolean {
  return isParryActive(state);
}
