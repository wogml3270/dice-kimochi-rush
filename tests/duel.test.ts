import { describe, expect, it } from 'vitest';
import { DuelModel, RULES, STAGES, type Sound } from '../src/duel/model';

function make(stageIndex = 0) {
  const sounds: Sound[] = [];
  const m = new DuelModel(cue => sounds.push(cue));
  if (stageIndex === 0) m.start();
  else m.startAt(stageIndex);
  return { m, sounds };
}

function run(m: DuelModel, time: number) {
  let guard = 0;
  while (m.phase === 'fight' && m.time < time - 1e-9 && guard++ < 40000) {
    m.step(Math.min(1 / 240, Math.max(0, time - m.time)));
  }
}

function waitFor(m: DuelModel, cond: () => boolean, maxSeconds = 12) {
  const end = m.time + maxSeconds;
  let guard = 0;
  while (m.phase === 'fight' && !cond() && m.time < end && guard++ < 40000) m.step(1 / 240);
}

function oneBasicSwing(m: DuelModel) {
  m.attack();
  const until = m.time + 0.4;
  run(m, until);
}

describe('boss rush configuration', () => {
  it('has 3 stages, each with at least two distinct attack kinds and blue/red mix', () => {
    expect(STAGES).toHaveLength(3);
    for (const stage of STAGES) {
      const kinds = new Set(stage.patterns.map(p => p.kind === 'feint' ? `feint-${p.real?.kind}` : p.kind));
      expect(kinds.size).toBeGreaterThanOrEqual(2);
      expect(stage.patterns.some(p => p.tone === 'guard')).toBe(true);
      expect(stage.patterns.some(p => p.tone === 'danger')).toBe(true);
      expect(stage.hp).toBeGreaterThan(0);
    }
    expect(new Set(STAGES.map(s => s.id)).size).toBe(3);
  });
});

describe('telegraph colors and guard rules', () => {
  it('blue dash: holding haki guard chips HP, charges +38 and staggers the boss', () => {
    const { m, sounds } = make(0);
    m.patternIndex = 0; // 톱니 돌진 (guard/blue)
    m.setGuard(true);
    waitFor(m, () => m.stats.guarded > 0);
    expect(m.hp).toBe(RULES.playerHp - 4);
    expect(m.charge).toBe(RULES.guardCharge);
    expect(m.staggered).toBe(true);
    expect(m.stats.guarded).toBe(1);
    expect(sounds).toContain('guard');
    expect(m.activeAttack).toBe(null);
    // stagger cancels the dash and knocks the boss back off the player
    expect(m.stats.hurt).toBe(0);
    expect(Math.hypot(m.boss.x - m.player.x, m.boss.y - m.player.y)).toBeGreaterThan(90);
  });

  it('blue dash without guard deals full damage and grants no charge', () => {
    const { m } = make(0);
    m.patternIndex = 0;
    waitFor(m, () => m.stats.hurt > 0);
    expect(m.hp).toBe(RULES.playerHp - 15);
    expect(m.charge).toBe(0);
    expect(m.staggered).toBe(false);
  });

  it('red fan: guarding breaks the guard with heavy damage and gives no charge', () => {
    const { m, sounds } = make(0);
    m.patternIndex = 1; // 가시 탄막 (danger/red)
    m.setGuard(true);
    waitFor(m, () => m.stats.hurt > 0 || m.guardBroken);
    expect(m.guardBroken).toBe(true);
    expect(m.hp).toBe(RULES.playerHp - 18);
    expect(m.charge).toBe(0);
    expect(sounds).toContain('guardBreak');
  });

  it('red fan: unguarded shot hurts less than a broken guard', () => {
    const { m } = make(0);
    m.patternIndex = 1;
    waitFor(m, () => m.stats.hurt > 0);
    expect(m.hp).toBe(RULES.playerHp - 14);
    expect(m.charge).toBe(0);
  });

  it('dash i-frames evade attacks and grant a small charge', () => {
    const { m, sounds } = make(0);
    m.patternIndex = 1; // red fan
    run(m, 2.62); // shots fired right after 2.55
    expect(m.shots.length).toBeGreaterThanOrEqual(5);
    let stepped = 0;
    while (m.phase === 'fight' && stepped++ < 4000) {
      const near = Math.min(...m.shots.map(s => Math.hypot(s.x - m.player.x, s.y - m.player.y)));
      if (near < 72) break;
      m.step(1 / 240);
    }
    expect(m.dash()).toBe(true);
    run(m, m.time + 0.5);
    expect(m.hp).toBe(RULES.playerHp);
    expect(sounds).toContain('evade');
    expect(m.stats.dodged).toBeGreaterThan(0);
    expect(m.charge).toBeGreaterThanOrEqual(RULES.evadeCharge);
  });
});

describe('player offense', () => {
  it('basic combo chains 7 / 8 / 13 damage within the combo window', () => {
    const { m } = make(0);
    m.player = { x: 240, y: 300 };
    oneBasicSwing(m);
    expect(m.bossHp).toBe(130 - 7);
    oneBasicSwing(m);
    expect(m.bossHp).toBe(130 - 7 - 8);
    oneBasicSwing(m);
    expect(m.bossHp).toBe(130 - 7 - 8 - 13);
  });

  it('whiffs out of reach without damaging the boss', () => {
    const { m, sounds } = make(0);
    m.player = { x: 80, y: 420 };
    m.attack();
    run(m, 0.3);
    expect(m.bossHp).toBe(130);
    expect(sounds).not.toContain('swingHit');
  });

  it('golden axe spends 100 charge for 58 damage, 87 against a staggered boss', () => {
    const { m, sounds } = make(0);
    m.charge = 100;
    expect(m.special()).toBe(true);
    expect(m.charge).toBe(0);
    expect(sounds).toContain('special');
    run(m, 0.3);
    expect(m.bossHp).toBe(130 - RULES.specialDamage);
    expect(sounds).toContain('specialHit');

    const second = make(0);
    second.m.charge = 100;
    second.m.staggerUntil = 10;
    expect(second.m.special()).toBe(true);
    run(second.m, 0.3);
    expect(second.m.bossHp).toBe(130 - Math.round(RULES.specialDamage * RULES.staggerBonus));
  });

  it('cannot spend a special without full charge', () => {
    const { m } = make(0);
    m.charge = 99;
    expect(m.special()).toBe(false);
    expect(m.charge).toBe(99);
  });

  it('starting an attack lowers a raised guard so guard can cancel into a counterattack', () => {
    const { m } = make(0);
    m.setGuard(true);
    expect(m.isGuarding()).toBe(true);
    expect(m.attack()).toBe(true);
    expect(m.guardHeld).toBe(false);
    expect(m.isGuarding()).toBe(false);
  });
});

describe('boss patterns', () => {
  it('stage 1 combo: guarding all three hits charges 13 each (39 total), chips 9 HP and staggers', () => {
    const { m } = make(1); // 보일러 K, pattern 0 = 증기 3연격 (blue)
    m.patternIndex = 0;
    m.setGuard(true);
    waitFor(m, () => m.staggered, 8);
    expect(m.stats.guarded).toBe(3);
    expect(m.charge).toBe(RULES.comboGuardCharge * 3);
    expect(m.hp).toBe(RULES.playerHp - 9);
    expect(m.staggered).toBe(true);
    expect(m.stats.hurt).toBe(0);
  });

  it('stage 2 feint: shows a fake warning then launches a real short-tell dash', () => {
    const { m, sounds } = make(1);
    m.patternIndex = 3; // 기습 돌진 (feint)
    waitFor(m, () => m.activeAttack?.kind === 'feint', 4);
    expect(m.activeAttack?.kind).toBe('feint');
    waitFor(m, () => m.activeAttack?.kind === 'dash', 4);
    expect(sounds).toContain('feint');
    expect(m.activeAttack?.id).toBe('feint-real');
    expect(m.activeAttack?.label).toBe('진짜 돌진!');
  });

  it('stage 1 blue ring: guarding blue projectiles charges per orb', () => {
    const { m } = make(1);
    m.patternIndex = 2; // 증기 파열 (blue ring)
    m.setGuard(true);
    m.player = { x: 240, y: 340 };
    waitFor(m, () => m.charge > 0 || m.stats.hurt > 0, 8);
    expect(m.stats.guarded).toBeGreaterThan(0);
    expect(m.charge).toBeGreaterThan(0);
    expect(m.stats.hurt).toBe(0);
  });
});

describe('win / lose flow', () => {
  it('does not clear a stage by merely surviving: the boss HP must reach 0', () => {
    const { m } = make(0);
    for (let i = 0; i < 45 * 60; i++) {
      m.dashInvulnUntil = m.time + 1; // 고의로 무적 유지
      m.player = { x: 430, y: 430 };
      m.step(1 / 60);
    }
    expect(m.phase).toBe('fight');
    expect(m.bossHp).toBe(130);
  });

  it('defeating a boss moves to stageClear; nextStage heals +35 and loads the next boss', () => {
    const { m } = make(0);
    m.hp = 50;
    m.player = { x: 240, y: 300 };
    m.bossHp = 5;
    oneBasicSwing(m);
    expect(m.bossHp).toBe(0);
    expect(m.phase).toBe('stageClear');
    m.nextStage();
    expect(m.phase).toBe('fight');
    expect(m.stageIndex).toBe(1);
    expect(m.bossHp).toBe(STAGES[1].hp);
    expect(m.hp).toBe(Math.min(RULES.playerHp, 50 + RULES.nextStageHeal));
    expect(m.activeAttack).toBe(null);
  });

  it('clearing the final boss wins the run; restarting resets everything', () => {
    const { m, sounds } = make(2);
    m.player = { x: 240, y: 300 };
    m.bossHp = 5;
    oneBasicSwing(m);
    expect(m.phase).toBe('win');
    expect(sounds).toContain('win');
    m.start();
    expect(m.stageIndex).toBe(0);
    expect(m.hp).toBe(100);
    expect(m.charge).toBe(0);
    expect(m.bossHp).toBe(STAGES[0].hp);
    expect(m.stats.guarded).toBe(0);
  });

  it('repeated unguarded hits cause a KO and pause freezes combat', () => {
    const { m, sounds } = make(0);
    m.patternIndex = 0;
    for (let i = 0; i < 20 && m.phase === 'fight'; i++) {
      m.hp = 10;
      while (m.phase === 'fight' && m.stats.hurt === 0 && m.time < 60) m.step(1 / 240);
      if (m.stats.hurt > 0) break;
    }
    expect(m.phase).toBe('lose');
    expect(sounds).toContain('lose');

    const paused = make(0);
    run(paused.m, 1);
    paused.m.pause();
    const t = paused.m.time;
    paused.m.step(0.05);
    paused.m.attack();
    expect(paused.m.time).toBe(t);
    expect(paused.m.swinging()).toBe(false);
    paused.m.resume();
    expect(paused.m.phase).toBe('fight');
  });
});
