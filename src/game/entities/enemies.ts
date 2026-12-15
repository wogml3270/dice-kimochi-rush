/** 적(임시 카툰 실루엣) 엔티티. */
import type { EnemyKey } from '../types';

export interface Enemy {
  key: EnemyKey;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  hp: number;
  maxHp: number;
  /** 피격 플래시 0..1 */
  flash: number;
  /** 넉백 오프셋 (스프링처럼 복귀) */
  knockX: number;
  knockY: number;
  knockVX: number;
  knockVY: number;
  /** 대기 모션 위상 */
  anim: number;
  /** 즉사기 패링 후 경직 */
  stagger: number;
}

export function createEnemy(
  key: EnemyKey,
  name: string,
  subtitle: string,
  hp: number,
  x: number,
  y: number,
): Enemy {
  return {
    key,
    name,
    subtitle,
    x,
    y,
    homeX: x,
    homeY: y,
    hp,
    maxHp: hp,
    flash: 0,
    knockX: 0,
    knockY: 0,
    knockVX: 0,
    knockVY: 0,
    anim: Math.random() * 6,
    stagger: 0,
  };
}

export function damageEnemy(e: Enemy, amount: number): void {
  e.hp = Math.max(0, e.hp - amount);
  e.flash = 1;
}

export function knockEnemy(e: Enemy, dirX: number, dirY: number, force: number): void {
  e.knockVX += dirX * force;
  e.knockVY += dirY * force;
  e.flash = 1;
}

export function updateEnemy(e: Enemy, dt: number): void {
  e.anim += dt;
  e.flash = Math.max(0, e.flash - dt * 3.2);
  e.stagger = Math.max(0, e.stagger - dt);

  // 스프링 복귀
  const stiffness = 12;
  const damping = 5.4;
  e.knockVX += -e.knockX * stiffness * dt;
  e.knockVY += -e.knockY * stiffness * dt;
  e.knockVX *= Math.max(0, 1 - damping * dt);
  e.knockVY *= Math.max(0, 1 - damping * dt);
  e.knockX += e.knockVX * dt;
  e.knockY += e.knockVY * dt;
  e.knockX = Math.max(-80, Math.min(80, e.knockX));
  e.knockY = Math.max(-60, Math.min(60, e.knockY));

  e.x = e.homeX + e.knockX;
  e.y = e.homeY + e.knockY + Math.sin(e.anim * 1.8) * 3;
}
