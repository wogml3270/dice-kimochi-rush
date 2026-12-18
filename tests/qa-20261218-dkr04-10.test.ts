import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ARMOR_PART_MAP,
  DuelModel,
  GOLD_REWARDS,
  RULES,
  runEndLoseGold,
  type MetaEvent,
} from '../src/duel/model';
import { canDispatchLobbyStart, hasOpenDialog, isInteractiveTarget } from '../src/duel/input';

function make(stageIndex = 0) {
  const m = new DuelModel(() => {});
  if (stageIndex === 0) m.start();
  else m.startAt(stageIndex);
  m.nextAttackAt = 1e9;
  return m;
}

function waitLock(m: DuelModel) {
  let guard = 0;
  while (m.inputLocked && guard++ < 200) m.step(0.05);
}

/** 러시로 적을 즉시 격파해 상점을 열고 입력 락을 푼다 */
function openShopByRush(m: DuelModel) {
  m.kimochi = RULES.maxKimochi;
  m.enemyHp = 3;
  m.startRush();
  m.mash();
  expect(m.phase).toBe('shop');
  waitLock(m);
}

/** 60·120fps 고정으로 초당 `rate`회 일정한 간격 입력하며 러시가 끝날 때까지 진행한다 */
function rushAtRate(rate: number, fps: number) {
  const m = new DuelModel(() => {});
  m.start();
  m.nextAttackAt = 1e9;
  m.enemyHp = 1_000_000;
  m.kimochi = RULES.maxKimochi;
  expect(m.startRush()).toBe(true);
  const hp0 = m.enemyHp;
  const dt = 1 / fps;
  const gap = 1 / rate;
  let elapsed = 0;
  let nextInput = 0;
  let guard = 0;
  while (m.rushing && guard++ < 400000) {
    m.step(dt);
    elapsed += dt;
    while (elapsed + 1e-9 >= nextInput && m.rushing) {
      m.mash();
      nextInput += gap;
    }
  }
  expect(m.rushing).toBe(false);
  expect(elapsed).toBeCloseTo(RULES.rushDuration, 1);
  return { swings: m.stats.swings, damage: hp0 - m.enemyHp };
}

// ───────────────────────────── DKR-04 ─────────────────────────────

describe('DKR-04 — 황금 흉갑 해제·재착용 체력 회복 버그', () => {
  it('상점에서 흉갑을 벗었다 다시 입어도 최초 체력(81)을 넘지 않는다', () => {
    const m = new DuelModel(() => {});
    m.setPerks({ armorParts: ['cuirass'] });
    m.start();
    m.nextAttackAt = 1e9;
    expect(m.maxHp).toBe(RULES.playerHp + 25); // 125
    expect(m.hp).toBe(125);

    // 전투 중 피해를 받아 81 / 125 로 상점 진입
    m.hp = 81;
    openShopByRush(m);
    expect(m.hp).toBe(81);

    for (let i = 0; i < 2; i++) {
      m.setPerks({ armorParts: [] });
      expect(m.maxHp).toBe(RULES.playerHp); // 100
      expect(m.hp).toBeLessThanOrEqual(81);

      m.setPerks({ armorParts: ['cuirass'] });
      expect(m.maxHp).toBe(RULES.playerHp + 25); // 125
      expect(m.hp).toBeLessThanOrEqual(81);
    }
    // 해제·재착용 2회 반복 후에도 81/125 그대로 (체력 이득 없음)
    expect(m.hp).toBe(81);
    expect(m.maxHp).toBe(125);
  });

  it('해제로 최대 체력이 내려가면 현재 체력도 새 상한으로 잘린다', () => {
    const m = new DuelModel(() => {});
    m.setPerks({ armorParts: ['cuirass'] });
    m.start();
    m.nextAttackAt = 1e9;
    openShopByRush(m);
    expect(m.hp).toBe(125); // 풀 피로 상점 진입

    m.setPerks({ armorParts: [] });
    expect(m.maxHp).toBe(100);
    expect(m.hp).toBe(100);

    m.setPerks({ armorParts: ['cuirass'] });
    expect(m.maxHp).toBe(125);
    expect(m.hp).toBe(100); // 다시 장착해도 125로 회복되지 않는다
  });

  it('흉갑 강화는 최대 체력만 올리고 현재 체력은 늘리지 않는다', () => {
    const m = make();
    m.setPerks({ armorParts: ['cuirass'] });
    m.hp = 81;
    openShopByRush(m);
    m.gold = 200;
    expect(m.upgradePart('cuirass')).toBe(true);
    const lv2Bonus = Math.round(25 * 1.5); // partEffectScale(2) = 1.5 → +38
    expect(m.maxHp).toBe(RULES.playerHp + lv2Bonus);
    expect(m.hp).toBe(81);
    expect(m.gold).toBe(200 - ARMOR_PART_MAP.cuirass.upgradeCosts[0]);
  });

  it('다음 스테이지의 정상 회복(+20)은 그대로 동작한다', () => {
    const m = make();
    m.setPerks({ armorParts: ['cuirass'] });
    m.hp = 81;
    openShopByRush(m);
    m.setPerks({ armorParts: [] });
    m.setPerks({ armorParts: ['cuirass'] });
    expect(m.hp).toBe(81);
    expect(m.leaveShop()).toBe(true);
    expect(m.phase).toBe('fight');
    expect(m.hp).toBe(Math.min(m.maxHp, 81 + RULES.nextStageHeal));
  });
});

// ───────────────────────────── DKR-05 ─────────────────────────────

describe('DKR-05 — 러시 연타 속도 역전 버그 (입력 쿨다운 ↔ 히트스톱 분리)', () => {
  it('히트스톱이 입력 쿨다운(75ms)을 멈추지 않는다', () => {
    const m = new DuelModel(() => {});
    m.start();
    m.nextAttackAt = 1e9;
    m.enemyHp = 1_000_000;
    m.kimochi = RULES.maxKimochi;
    expect(m.startRush()).toBe(true);
    expect(m.mash()).toBe(true);
    m.hitstop = 0.045;
    const swingAt = m.time;

    // 60fps 5프레임 = 83.3ms 경과: 러시 타이머는 히트스톱과 독립적이다
    for (let i = 0; i < 5; i++) m.step(1 / 60);
    expect(m.time - swingAt).toBeCloseTo(5 / 60);
    expect(m.mash()).toBe(true); // 입력 쿨다운은 clock 으로 흘러 다음 연타가 들어간다
  });

  it.each([30, 60, 120])('%ifps — 초당 5·6·7·8·9·10·12·13·14·15회 입력에서 타격 수와 피해량이 역전·급감하지 않는다', fps => {
    const rates = [5, 6, 7, 8, 9, 10, 12, 13, 14, 15];
    const rows = rates.map(rate => ({ rate, ...rushAtRate(rate, fps) }));
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].swings, `${rows[i].rate}/s swings`).toBeGreaterThanOrEqual(rows[i - 1].swings);
      expect(rows[i].damage, `${rows[i].rate}/s damage`).toBeGreaterThanOrEqual(rows[i - 1].damage);
    }
    // 7회 → 8회에서 급감(기존 385 → 153)하던 역전이 사라졌다
    const at7 = rows.find(r => r.rate === 7)!;
    const at8 = rows.find(r => r.rate === 8)!;
    expect(at7.swings).toBeCloseTo(Math.ceil(7 * RULES.rushDuration), 0);
    expect(at8.swings).toBeGreaterThan(at7.swings);
    expect(at8.damage).toBeGreaterThan(at7.damage);
    // 12회/초 입력은 쿨다운 상한(1/0.075 ≈ 13.3회/초) 안에서 7회 대비 충분히 많이 들어간다
    const at12 = rows.find(r => r.rate === 12)!;
    expect(at12.swings).toBeGreaterThanOrEqual(Math.floor(12 * RULES.rushDuration));
  });

  it('60fps 와 120fps 측정값이 같은 추세를 보인다 (프레임 보정 오차 ≤ 5%)', () => {
    for (const rate of [5, 7, 10, 12]) {
      const a = rushAtRate(rate, 60);
      const b = rushAtRate(rate, 120);
      expect(Math.abs(a.swings - b.swings) / a.swings, `${rate}/s swings`).toBeLessThanOrEqual(0.05);
      expect(Math.abs(a.damage - b.damage) / a.damage, `${rate}/s damage`).toBeLessThanOrEqual(0.05);
    }
  });
});

// ───────────────────────────── DKR-06 / 07 / 08 ─────────────────────────────

describe('DKR-06 — 키보드 자동 반복(e.repeat)으로는 러시 공격이 인정되지 않는다', () => {
  it('e.repeat 차단이 러시(mash) 처리보다 먼저 적용된다', () => {
    const src = readFileSync(join(process.cwd(), 'src/duel/Duel.tsx'), 'utf8');
    const actionAt = src.indexOf("const action = e.code === 'Space' || e.code === 'KeyK' || e.code === 'KeyE' || e.code === 'KeyJ';");
    expect(actionAt).toBeGreaterThan(-1);
    const repeatAt = src.indexOf('if (e.repeat) return;', actionAt);
    const rushAt = src.indexOf('if (m.rushing) {', actionAt);
    expect(repeatAt).toBeGreaterThan(actionAt);
    expect(rushAt).toBeGreaterThan(repeatAt);
  });
});

describe('DKR-07 — 모달이 열려 있으면 글로벌 시작 단축키가 동작하지 않는다', () => {
  it('hasOpenDialog: role="dialog" + aria-modal="true" 요소가 있으면 true', () => {
    expect(hasOpenDialog({ querySelector: (sel: string) => (sel === '[role="dialog"][aria-modal="true"]' ? {} : null) })).toBe(true);
    expect(hasOpenDialog({ querySelector: () => null })).toBe(false);
    expect(hasOpenDialog(null)).toBe(false);
  });

  it('canDispatchLobbyStart: 모달이 열려 있으면 false', () => {
    expect(
      canDispatchLobbyStart({ phase: 'intro', tab: 'sortie', target: null, dialogOpen: true, repeat: false }),
    ).toBe(false);
    expect(
      canDispatchLobbyStart({ phase: 'intro', tab: 'sortie', target: null, dialogOpen: false, repeat: false }),
    ).toBe(true);
  });

  it('Duel.tsx 가 모달이 열려 있을 때 키 핸들러를 빠져나가고, 도감 모달은 Esc 로만 닫힌다', () => {
    const src = readFileSync(join(process.cwd(), 'src/duel/Duel.tsx'), 'utf8');
    expect(src).toContain('hasOpenDialog(document)');
    const escAt = src.indexOf("if (e.code === 'Escape' && !e.repeat) {");
    const dialogAt = src.indexOf('if (hasOpenDialog(document)) return;');
    expect(dialogAt).toBeGreaterThan(escAt); // Esc 처리 뒤, 시작 단축키보다 먼저
    const introAt = src.indexOf("if (m.phase === 'intro') {");
    expect(dialogAt).toBeLessThan(introAt);
  });
});

describe('DKR-08 — 로비 버튼 포커스·다른 탭에서는 Enter 가 전투를 시작하지 않는다', () => {
  it('isInteractiveTarget: 버튼·입력 요소면 true, 일반 요소·null 이면 false', () => {
    const button = { closest: (sel: string) => (sel.includes('button') ? {} : null) };
    const plain = { closest: () => null };
    expect(isInteractiveTarget(button as unknown as EventTarget)).toBe(true);
    expect(isInteractiveTarget(plain as unknown as EventTarget)).toBe(false);
    expect(isInteractiveTarget(null)).toBe(false);
  });

  it('canDispatchLobbyStart: 게임 시작 탭이 아니거나 버튼에 포커스가 있으면 false', () => {
    const base = { phase: 'intro', tab: 'sortie', target: null, dialogOpen: false, repeat: false };
    expect(canDispatchLobbyStart({ ...base, tab: 'upgrade' })).toBe(false);
    expect(canDispatchLobbyStart({ ...base, tab: 'inventory' })).toBe(false);
    expect(canDispatchLobbyStart({ ...base, target: { closest: () => ({}) } as unknown as EventTarget })).toBe(false);
    expect(canDispatchLobbyStart({ ...base, repeat: true })).toBe(false);
    expect(canDispatchLobbyStart({ ...base, phase: 'fight' })).toBe(false);
  });

  it('Duel.tsx 가 로비 활성 탭을 추적하고 시작 키를 canDispatchLobbyStart 로 판정한다', () => {
    const duel = readFileSync(join(process.cwd(), 'src/duel/Duel.tsx'), 'utf8');
    expect(duel).toContain('canDispatchLobbyStart({');
    expect(duel).toContain('lobbyTabRef');
    expect(duel).toContain('onTabChange');
    const lobby = readFileSync(join(process.cwd(), 'src/duel/Lobby.tsx'), 'utf8');
    expect(lobby).toContain('onTabChange?.(tab)');
  });
});

// ───────────────────────────── DKR-09 ─────────────────────────────

describe('DKR-09 — 미착용 장비의 강화 버튼 비활성화', () => {
  it('모델: 미착용 부위는 강화되지 않고 골드도 그대로다', () => {
    const m = make();
    openShopByRush(m);
    m.gold = 100;
    expect(m.upgradePart('pauldron')).toBe(false);
    expect(m.gold).toBe(100);
    expect(m.partLevels.pauldron).toBeUndefined();
  });

  it('상점 UI: 미착용 부위는 "착용 후 강화 가능" 안내와 비활성 버튼이고, 착용 시 정상 강화된다', () => {
    const src = readFileSync(join(process.cwd(), 'src/duel/Duel.tsx'), 'utf8');
    expect(src).toContain('착용 후 강화 가능');
    expect(src).toContain('const canUpgrade = unlocked && equipped && !locked && cost !== null && m.gold >= cost;');
    expect(src).toMatch(/!equipped \?\s*\(\s*<button type="button" disabled/);

    // 모델 경로: 착용 후에는 골드 차감 + 레벨업
    const m = make();
    m.setPerks({ armorParts: ['pauldron'] });
    openShopByRush(m);
    m.gold = 100;
    expect(m.upgradePart('pauldron')).toBe(true);
    expect(m.partLevels.pauldron).toBe(2);
    expect(m.gold).toBe(100 - ARMOR_PART_MAP.pauldron.upgradeCosts[0]);
  });
});

// ───────────────────────────── DKR-10 ─────────────────────────────

describe('DKR-10 — 패배 시 지급 골드: 가이드와 실제 계산 일치', () => {
  it('runEndLoseGold: 1 + (도달 스테이지 − 1) × 2 → 1·3·5·7G', () => {
    expect(runEndLoseGold(1)).toBe(1);
    expect(runEndLoseGold(2)).toBe(3);
    expect(runEndLoseGold(3)).toBe(5);
    expect(runEndLoseGold(4)).toBe(7);
    expect(GOLD_REWARDS.runEndLoseBase).toBe(1);
    expect(GOLD_REWARDS.runEndLosePerStage).toBe(2);
  });

  it.each([0, 1, 2, 3])('스테이지 %i 에서 패배하면 실제 지급 골드가 runEndLoseGold 와 같다', stageIndex => {
    const events: MetaEvent[] = [];
    const m = new DuelModel(() => {});
    m.onMetaEvent = ev => events.push(ev);
    m.startAt(stageIndex);
    m.hp = 1; // 첫 피격에 패배
    let guard = 0;
    while (m.phase === 'fight' && guard++ < 60 * 60) m.step(1 / 60);
    expect(m.phase).toBe('lose');
    const expected = runEndLoseGold(stageIndex + 1);
    expect(events.filter(e => e.type === 'gold').map(e => (e as { amount: number }).amount)).toEqual([expected]);
  });

  it('가이드 문구가 실제 공식(1 + (도달 스테이지 − 1) × 2)과 같다', () => {
    const guide = readFileSync(join(process.cwd(), 'src/duel/GuideModal.tsx'), 'utf8');
    expect(guide).toContain('1 + (도달 스테이지 − 1) × 2');
    expect(guide).not.toContain('도달 스테이지×2');
  });
});
