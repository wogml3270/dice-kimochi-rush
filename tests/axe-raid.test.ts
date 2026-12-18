import { describe, expect, it } from 'vitest';
import { ARMOR_PART_IDS, BESTIARY, DuelModel, RAID, RULES, STAGES } from '../src/duel/model';

function tick(m: DuelModel, seconds: number) {
  for (let i = 0; i < Math.ceil(seconds * 60); i++) m.step(1 / 60);
}

/** 60·120·30fps 고정으로 초당 `rate`회 일정한 간격 입력하며 러시가 끝날 때까지 진행한다 */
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
  return { swings: m.stats.swings, damage: hp0 - m.enemyHp };
}

describe('VIP 황금도끼', () => {
  it('갑옷과 독립적으로 구매해 다음 전투까지 사용하고, 새 런에서는 초기화한다', () => {
    const m = new DuelModel();
    m.setPerks({ armorParts: [...ARMOR_PART_IDS] });
    m.start();
    expect(m.hasGoldenAxe).toBe(false);
    expect(m.armored).toBe(true);
    m.openShop();
    expect(m.offers[0]).toMatchObject({ id: 'golden-axe', price: 20 });
    m.gold = 30;
    expect(m.buyOffer(0)).toBe(false); // 입력 락
    tick(m, 1);
    m.gold = 19;
    expect(m.buyOffer(0)).toBe(false);
    m.gold = 20;
    expect(m.buyOffer(0)).toBe(true);
    expect(m.gold).toBe(0);
    expect(m.buyOffer(0)).toBe(false);
    expect(m.rollOffers(20).map(o => o.id)).not.toContain('golden-axe');
    m.leaveShop();
    m.setPerks({ armorParts: [] });
    expect(m.armored).toBe(false);
    expect(m.hasGoldenAxe).toBe(true);
    expect(m.rushDamageMult()).toBeCloseTo(1.25, 5);
    m.start();
    expect(m.hasGoldenAxe).toBe(false);
    expect(m.rushDamageMult()).toBe(1);
    expect(m.rollOffers(20).map(o => o.id)).not.toContain('axe-overload');
  });

  it('황금도끼를 사기 전에는 과부하가 상점 풀에 나오지 않는다', () => {
    const m = new DuelModel(() => {}, () => 0.99);
    m.start();
    expect(m.rollOffers(20).map(o => o.id)).not.toContain('axe-overload');
    m.owned['golden-axe'] = 1;
    expect(m.rollOffers(20).map(o => o.id)).toContain('axe-overload');
  });

  it('다이스 원작 변태 콘셉트 대사와 하트 이펙트가 그대로 유지된다', () => {
    const m = new DuelModel(() => {});
    m.start();
    m.nextAttackAt = 1e9;
    expect(m.popups.some(p => p.text === '테소로 님, 잘 처맞겠습니다!')).toBe(true);

    m.owned['golden-axe'] = 1;
    m.owned['axe-overload'] = 1;
    m.enemyHp = 1_000_000;
    m.kimochi = RULES.maxKimochi;
    expect(m.startRush()).toBe(true);
    expect(m.popups.some(p => p.text === '테소로 님의 갑옷이 빛난다!')).toBe(true);
    expect(m.bursts.some(b => b.kind === 'heart')).toBe(true);

    // 과부하 타격마다 하트가 터진다
    m.bursts = [];
    m.mash();
    expect(m.bursts.some(b => b.kind === 'heart')).toBe(true);

    // 피니시에도 하트가 터진다
    m.bursts = [];
    m.swings = 0;
    m.hitstop = 0;
    m.rushEndsAt = m.time;
    tick(m, 0.05);
    expect(m.bursts.some(b => b.kind === 'finisher')).toBe(true);
    expect(m.bursts.some(b => b.kind === 'heart')).toBe(true);
  });

  it('도발·피격의 하트 버스트도 유지된다', () => {
    const tauntModel = new DuelModel(() => {});
    tauntModel.start();
    tauntModel.nextAttackAt = 1e9;
    tauntModel.taunt();
    expect(tauntModel.bursts.some(b => b.kind === 'heart')).toBe(true);

    const hitModel = new DuelModel(() => {});
    hitModel.start();
    hitModel.nextAttackAt = 1e9;
    hitModel.taunt();
    hitModel.activeAttack!.elapsed = RULES.tauntWindup;
    hitModel.step(1 / 60);
    expect(hitModel.stats.naked).toBe(1);
    expect(hitModel.bursts.some(b => b.kind === 'heart')).toBe(true);
  });
});

describe('러시 연타 입력 버퍼링 — 30/60/120fps', () => {
  it('히트스톱으로 게임 시간이 멈춰도 쿨다운(clock)은 흐르고, 쿨다운 직전 입력은 보관됐다 발동한다', () => {
    const m = new DuelModel(() => {});
    m.start();
    m.nextAttackAt = 1e9;
    m.enemyHp = 1_000_000;
    m.kimochi = RULES.maxKimochi;
    expect(m.startRush()).toBe(true);
    expect(m.mash()).toBe(true);
    expect(m.stats.swings).toBe(1);
    expect(m.hitstop).toBeGreaterThan(0);

    // 히트스톱(45ms)이 게임 시간(time)을 멈추는 동안 clock 을 50ms까지 진행
    while (m.clock < 0.05 - 1e-9) m.step(1 / 120);
    expect(m.time).toBeLessThan(m.clock); // time 은 멈춰 있다
    expect(m.clock).toBeLessThan(RULES.rushSwingGap);

    // 쿨다운 직전 입력 → 즉시 타격은 아니고 보관
    expect(m.mash()).toBe(false);
    expect(m.stats.swings).toBe(1);

    // 쿨다운 도래 시각(75ms)이 되면 추가 입력 없이도 다음 타격이 들어간다
    let guard = 0;
    while (m.stats.swings < 2 && guard++ < 20) m.step(1 / 120);
    expect(m.stats.swings).toBe(2);
    expect(m.lastSwingAt).toBeGreaterThanOrEqual(0);
  });

  it('같은 시각에 중복으로 들어온 입력은 버퍼에 쌓이지 않는다', () => {
    const m = new DuelModel(() => {});
    m.start();
    m.nextAttackAt = 1e9;
    m.enemyHp = 1_000_000;
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    expect(m.mash()).toBe(true);
    expect(m.mash()).toBe(false); // 같은 clock 중복 입력
    for (let i = 0; i < 24; i++) m.step(1 / 240); // clock 100ms 경과
    expect(m.stats.swings).toBe(1); // 버퍼에 남아 추가 타격이 나가지 않는다
  });

  it.each([30, 60, 120])('%ifps — 초당 5·6·7·8·9·10·12·13·14·15회 입력에서 타격 수·피해량이 역전·급감하지 않는다', fps => {
    const rates = [5, 6, 7, 8, 9, 10, 12, 13, 14, 15];
    const rows = rates.map(rate => ({ rate, ...rushAtRate(rate, fps) }));
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].swings, `${rows[i].rate}/s swings`).toBeGreaterThanOrEqual(rows[i - 1].swings);
      expect(rows[i].damage, `${rows[i].rate}/s damage`).toBeGreaterThanOrEqual(rows[i - 1].damage);
    }
    const at7 = rows.find(r => r.rate === 7)!;
    const at8 = rows.find(r => r.rate === 8)!;
    expect(at7.swings).toBeGreaterThanOrEqual(40);
    expect(at8.swings).toBeGreaterThan(at7.swings);
    const at12 = rows.find(r => r.rate === 12)!;
    expect(at12.swings).toBeGreaterThan(at7.swings * 2);
  });

  it('30fps 와 60fps, 120fps 측정값이 같은 추세를 보인다 (프레임 보정 오차 ≤ 8%)', () => {
    for (const rate of [5, 7, 10, 12]) {
      const a = rushAtRate(rate, 60);
      const b = rushAtRate(rate, 120);
      const c = rushAtRate(rate, 30);
      expect(Math.abs(a.swings - b.swings) / a.swings, `${rate}/s 60 vs 120 swings`).toBeLessThanOrEqual(0.08);
      expect(Math.abs(a.swings - c.swings) / a.swings, `${rate}/s 60 vs 30 swings`).toBeLessThanOrEqual(0.08);
      expect(Math.abs(a.damage - b.damage) / a.damage, `${rate}/s 60 vs 120 damage`).toBeLessThanOrEqual(0.08);
      expect(Math.abs(a.damage - c.damage) / a.damage, `${rate}/s 60 vs 30 damage`).toBeLessThanOrEqual(0.08);
    }
  });
});

describe('외해 원정', () => {
  it('일반 모드와 독립된 6개 전투 및 5개 상점을 거쳐 클리어한다', () => {
    const m = new DuelModel();
    const met: string[] = [];
    m.onMetaEvent = event => {
      if (event.type === 'meet') met.push(event.enemy);
    };
    m.start('raid');
    expect(new Set(BESTIARY.map(s => s.id)).size).toBe(10);
    expect(m.lineup).toBe(RAID);
    expect(RAID.map(s => s.sprite)).toEqual(['raider-0', 'raider-1', 'raider-2', 'raider-3', 'raider-4', 'raider-5']);
    for (const stage of RAID) {
      expect(m.stage.id).toBe(stage.id);
      expect(m.enemyHp).toBe(stage.hp);
      tick(m, 3);
      expect(m.hp).toBeLessThan(m.maxHp);
      m.enemyHp = 1;
      m.kimochi = RULES.maxKimochi;
      m.startRush();
      m.mash();
      if (stage !== RAID[5]) {
        expect(m.phase).toBe('shop');
        tick(m, 1);
        expect(m.leaveShop()).toBe(true);
      }
    }
    expect(met).toEqual(RAID.map(s => s.id));
    expect(m.phase).toBe('win');
    expect(m.shopsOpened).toBe(5);
    m.start();
    expect(m.lineup).toBe(STAGES);
    expect(m.stage.id).toBe('franky');
  });
});
