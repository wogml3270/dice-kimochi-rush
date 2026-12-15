/** 황금 도끼 피버 타이머 (README 4.1). */
import { CFG } from '../data/config';

export interface FeverState {
  /** 남은 피버 시간 (0이면 비활성) */
  time: number;
  /** 현재 사이클에서 이미 터진 참격 수 */
  slashes: number;
}

export function createFeverState(): FeverState {
  return { time: 0, slashes: 0 };
}

export function isFeverActive(f: FeverState): boolean {
  return f.time > 0;
}

export function startFever(f: FeverState, duration = CFG.feverDuration): void {
  f.time = duration;
  f.slashes = 0;
}

/** 남은 시간에 따라 이번 틱에 터져야 할 참격이 있으면 true */
export function consumeSlash(f: FeverState, duration = CFG.feverDuration): boolean {
  if (f.time <= 0) return false;
  const elapsed = duration - f.time;
  const due = CFG.feverSlashTimes.filter((t) => elapsed >= t).length;
  if (due > f.slashes) {
    f.slashes = due;
    return true;
  }
  return false;
}

export function tickFever(f: FeverState, dt: number): void {
  f.time = Math.max(0, f.time - dt);
}
