import { describe, expect, it } from 'vitest';
import { ARMOR_PART_IDS, BESTIARY, DuelModel, RAID, RULES, STAGES } from '../src/duel/model';

function tick(m: DuelModel, seconds: number) {
  for (let i = 0; i < Math.ceil(seconds * 60); i++) m.step(1 / 60);
}

describe('VIP 황금도끼', () => {
  it('갑옷과 독립적으로 구매해 다음 전투까지 사용하고, 새 런에서는 초기화한다', () => {
    const m = new DuelModel();
    m.setPerks({ armorParts: [...ARMOR_PART_IDS] });
    m.start();
    expect(m.hasGoldenAxe).toBe(false);
    m.openShop();
    expect(m.offers[0]).toMatchObject({ id: 'golden-axe', price: 20 });
    m.gold = 30;
    expect(m.buyOffer(0)).toBe(false);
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
    expect(m.hasGoldenAxe).toBe(true);
    expect(m.rushDamageMult()).toBe(1.25);
    m.start();
    expect(m.hasGoldenAxe).toBe(false);
    expect(m.rollOffers(20).map(o => o.id)).not.toContain('axe-overload');
  });

  it.each(['axe','fist'])('%s 피격 하트가 러시 및 피니시에 남지 않는다', style => {
    const m = new DuelModel();
    m.start();
    if (style === 'axe') m.owned['golden-axe'] = 1;
    m.taunt();
    tick(m, 1);
    expect(m.bursts.some(b => b.kind === 'heart')).toBe(true);
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    expect(m.rushStyle).toBe(style);
    tick(m, 0.5);
    expect(m.stats.swings).toBe(0);
    expect(m.enemyHp).toBe(m.enemyMaxHp);
    m.mash();
    expect(m.stats.swings).toBe(1);
    for (let i = 0; i < 250; i++) {
      m.step(1 / 60);
      expect(m.bursts.some(b => b.kind === 'heart')).toBe(false);
    }
    expect(m.rushing).toBe(false);
    expect(m.bursts.some(b => b.kind === (style === 'axe' ? 'finisher' : 'headbutt'))).toBe(true);
  });
});

describe('외해 원정', () => {
  it('일반 모드와 독립된 6개 전투 및 5개 상점을 거쳐 클리어한다', () => {
    const m = new DuelModel();
    const met: string[] = [];
    m.onMetaEvent = event => { if (event.type === 'meet') met.push(event.enemy); };
    m.start('raid');
    expect(new Set(BESTIARY.map(s => s.id)).size).toBe(10);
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
