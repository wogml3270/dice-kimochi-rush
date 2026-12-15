/** 다이스(플레이어) 엔티티: 이동·돌진 상태만 담는다. */
import { CFG } from '../data/config';
import type { Rect } from '../types';

export interface AfterImage {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  facing: number;
}

export interface Player {
  x: number;
  y: number;
  radius: number;
  facing: number;
  vx: number;
  vy: number;
  /** 박치기 돌진 남은 시간 */
  dashTime: number;
  dashDirX: number;
  dashDirY: number;
  hurtFlash: number;
  /** 대기 모션 위상 */
  anim: number;
  afterimages: AfterImage[];
}

export function createPlayer(x: number, y: number): Player {
  return {
    x,
    y,
    radius: CFG.playerRadius,
    facing: 1,
    vx: 0,
    vy: 0,
    dashTime: 0,
    dashDirX: 1,
    dashDirY: 0,
    hurtFlash: 0,
    anim: 0,
    afterimages: [],
  };
}

export function isDashing(p: Player): boolean {
  return p.dashTime > 0;
}

export function startDash(p: Player, dirX: number, dirY: number, duration = CFG.headbuttDuration): void {
  const len = Math.hypot(dirX, dirY) || 1;
  p.dashDirX = dirX / len;
  p.dashDirY = dirY / len;
  p.dashTime = duration;
  if (Math.abs(p.dashDirX) > 0.05) p.facing = p.dashDirX > 0 ? 1 : -1;
}

/** 이동 + 돌진 + 아레나 경계 클램프 */
export function updatePlayer(p: Player, moveX: number, moveY: number, dt: number, bounds: Rect): void {
  p.anim += dt;

  if (p.dashTime > 0) {
    p.dashTime = Math.max(0, p.dashTime - dt);
    p.vx = p.dashDirX * CFG.headbuttSpeed;
    p.vy = p.dashDirY * CFG.headbuttSpeed;
    p.afterimages.push({ x: p.x, y: p.y, life: 0.22, maxLife: 0.22, facing: p.facing });
  } else {
    let mx = moveX;
    let my = moveY;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    p.vx = mx * CFG.playerSpeed;
    p.vy = my * CFG.playerSpeed;
    if (Math.abs(mx) > 0.2) p.facing = mx > 0 ? 1 : -1;
  }

  p.x += p.vx * dt;
  p.y += p.vy * dt;

  const minX = bounds.x + p.radius;
  const maxX = bounds.x + bounds.w - p.radius;
  const minY = bounds.y + p.radius;
  const maxY = bounds.y + bounds.h - p.radius;
  p.x = Math.min(maxX, Math.max(minX, p.x));
  p.y = Math.min(maxY, Math.max(minY, p.y));

  p.hurtFlash = Math.max(0, p.hurtFlash - dt);
  for (const a of p.afterimages) a.life -= dt;
  p.afterimages = p.afterimages.filter((a) => a.life > 0);
}
