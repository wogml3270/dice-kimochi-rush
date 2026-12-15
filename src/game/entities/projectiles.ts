/** 투사체: 짤짤이 / 강타 / 즉사기 참격. */
import type { AttackGrade, Rect, Vec2 } from '../types';

export type ProjectileKind = AttackGrade;

export interface Projectile {
  id: number;
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** 발사 전 예고 시간 (초) */
  telegraph: number;
  telegraphTotal: number;
  /** 예고가 끝나 실제로 날아오는 중인지 */
  fired: boolean;
  /** 참격 판정이 살아있는 시간 */
  life: number;
  angle: number;
  origin: Vec2;
  hit: boolean;
  dead: boolean;
  wobble: number;
  spent: number;
}

let nextId = 1;

const JAB_SPEED = 330;
const HEAVY_SPEED = 400;
const DEATH_TELEGRAPH = 0.95;
const DEATH_ACTIVE = 0.17;

export function spawnJab(from: Vec2, target: Vec2): Projectile {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return {
    id: nextId++,
    kind: 'jab',
    x: from.x,
    y: from.y,
    vx: (dx / len) * JAB_SPEED,
    vy: (dy / len) * JAB_SPEED,
    r: 8,
    telegraph: 0.16,
    telegraphTotal: 0.16,
    fired: false,
    life: 4,
    angle: Math.atan2(dy, dx),
    origin: { ...from },
    hit: false,
    dead: false,
    wobble: Math.random() * 6,
    spent: 0,
  };
}

export function spawnHeavy(from: Vec2, target: Vec2, telegraph = 0.95): Projectile {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return {
    id: nextId++,
    kind: 'heavy',
    x: from.x,
    y: from.y,
    vx: (dx / len) * HEAVY_SPEED,
    vy: (dy / len) * HEAVY_SPEED,
    r: 22,
    telegraph,
    telegraphTotal: telegraph,
    fired: false,
    life: 5,
    angle: Math.atan2(dy, dx),
    origin: { ...from },
    hit: false,
    dead: false,
    wobble: Math.random() * 6,
    spent: 0,
  };
}

export function spawnDeath(from: Vec2, target: Vec2): Projectile {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const angle = Math.atan2(dy, dx);
  return {
    id: nextId++,
    kind: 'death',
    x: from.x,
    y: from.y,
    vx: Math.cos(angle),
    vy: Math.sin(angle),
    r: 0,
    telegraph: DEATH_TELEGRAPH,
    telegraphTotal: DEATH_TELEGRAPH,
    fired: false,
    life: DEATH_ACTIVE,
    angle,
    origin: { ...from },
    hit: false,
    dead: false,
    wobble: 0,
    spent: 0,
  };
}

export function updateProjectile(p: Projectile, dt: number, bounds: Rect): void {
  p.wobble += dt;

  if (!p.fired) {
    p.telegraph -= dt;
    if (p.telegraph <= 0) {
      p.fired = true;
      if (p.kind === 'death') {
        p.life = DEATH_ACTIVE;
      }
    }
    return;
  }

  if (p.kind === 'death') {
    p.life -= dt;
    if (p.life <= 0) p.dead = true;
    return;
  }

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.life -= dt;
  const margin = 120;
  if (
    p.life <= 0 ||
    p.x < bounds.x - margin ||
    p.x > bounds.x + bounds.w + margin ||
    p.y < bounds.y - margin ||
    p.y > bounds.y + bounds.h + margin
  ) {
    p.dead = true;
  }
}

/** 점-선분 거리 (즉사기 참격 판정) */
export function distanceToLine(point: Vec2, origin: Vec2, angle: number): number {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  // 법선 방향 거리
  return Math.abs(-Math.sin(angle) * dx + Math.cos(angle) * dy);
}

/** 참격이 아레나 밖으로 뻗는 끝점 (그리기용) */
export function deathLineEnd(p: Projectile, bounds: Rect): Vec2 {
  const far = Math.hypot(bounds.w, bounds.h) * 1.6;
  return { x: p.origin.x + Math.cos(p.angle) * far, y: p.origin.y + Math.sin(p.angle) * far };
}
