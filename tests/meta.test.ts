import { afterEach, describe, expect, it, vi } from 'vitest';
import { DuelModel, RULES, STAGES, type MetaEvent, type Sound } from '../src/duel/model';
import {
  ARMOR_DUPLICATE_GOLD,
  MAX_UPGRADE_LEVEL,
  META_KEY,
  UPGRADES,
  applyMetaEvent,
  armorPartUpgradeCost,
  buyUpgrade,
  clearMeta,
  defaultMeta,
  drawArmorPart,
  equipPart,
  lockPart,
  loadMeta,
  maxAllUpgrades,
  normalizeMeta,
  perksFromMeta,
  resetUpgrades,
  saveMeta,
  setMetaGold,
  toggleEquippedPart,
  totalUpgradeSpent,
  unequipPart,
  unlockAllArmorParts,
  unlockEndless,
  unlockPart,
  upgradeCost,
  type MetaState,
} from '../src/duel/meta';
import { ARMOR_PART_IDS, ARMOR_PARTS } from '../src/duel/model';
import { createSliderPreview } from '../src/duel/sound';
import { shakeLevel } from '../src/duel/render';

function memStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function make(meta?: MetaState, stage?: number) {
  const sounds: Sound[] = [];
  const events: MetaEvent[] = [];
  const m = new DuelModel(cue => sounds.push(cue), () => 0.99);
  if (meta) {
    m.setPerks(perksFromMeta(meta));
    m.setSettings(meta.settings);
  }
  m.onMetaEvent = ev => events.push(ev);
  if (stage === undefined) {
    m.start();
  } else {
    m.startAt(stage);
  }
  m.nextAttackAt = 1e9;
  return { m, sounds, events };
}

function openPattern(m: DuelModel, index: number) {
  m.patternIndex = index;
  m.nextAttackAt = m.time;
  let guard = 0;
  while (!m.activeAttack && guard++ < 600) m.step(1 / 240);
  if (!m.activeAttack) throw new Error('pattern did not start');
  return m.activeAttack;
}

function advanceElapsed(m: DuelModel, target: number) {
  let guard = 0;
  while (m.phase === 'fight' && m.activeAttack && m.activeAttack.elapsed < target - 1e-6 && guard++ < 20000) {
    m.step(1 / 240);
  }
}

function openShop(m: DuelModel) {
  m.kimochi = RULES.maxKimochi;
  m.enemyHp = 3;
  m.startRush();
  m.mash();
  expect(m.phase).toBe('shop');
  let guard = 0;
  while (m.inputLocked && guard++ < 200) m.step(0.05);
  expect(m.inputLocked).toBe(false);
}

describe('로비 영구 강화 6종 — 정의와 비용 (골드 단위)', () => {
  it('요구된 6종 스탯이 각각 1~5레벨, 레벨당 수치와 함께 정의돼 있다', () => {
    expect(UPGRADES.map(u => u.id)).toEqual(['vitality', 'pervert', 'haki', 'seed', 'axe', 'gambler']);
    expect(UPGRADES.map(u => u.name)).toEqual([
      '맷집 단련',
      '변태 기질',
      '무장색 숙련',
      'VIP 시드머니',
      '황금도끼 연마',
      '도박사의 촉',
    ]);
    const descs = UPGRADES.map(u => u.name + ' ' + u.desc);
    expect(descs[0]).toContain('시작 최대 체력 +15');
    expect(descs[1]).toContain('기모찌 획득량 +10%');
    expect(descs[2]).toContain('패기 게이지 회복 +12%');
    expect(descs[3]).toContain('시작 골드 +8G');
    expect(descs[4]).toContain('러시 기본 피해 +10%');
    expect(descs[5]).toContain('골드 보너스 +15%');
    expect(UPGRADES.map(u => u.name + u.desc + u.perLevel).join(' ')).not.toContain('테소로 칩');
    for (const def of UPGRADES) {
      expect(def.costs).toHaveLength(MAX_UPGRADE_LEVEL);
      expect(upgradeCost(def.id, 4)).toBe(def.costs[4]);
      expect(upgradeCost(def.id, 5)).toBeNull();
    }
  });

  it('구매하면 골드가 차감되고 레벨이 오르며, 골드가 모자라거나 최고 레벨이면 거절한다', () => {
    const meta: MetaState = { ...defaultMeta(), gold: 100 };
    const cost1 = upgradeCost('vitality', 0)!;
    const after1 = buyUpgrade(meta, 'vitality');
    expect(after1).not.toBe(meta);
    expect(after1.upgrades.vitality).toBe(1);
    expect(after1.gold).toBe(100 - cost1);

    let cur = after1;
    for (let lv = 1; lv < MAX_UPGRADE_LEVEL; lv++) {
      const cost = upgradeCost('vitality', lv)!;
      const next = buyUpgrade(cur, 'vitality');
      expect(next.upgrades.vitality).toBe(lv + 1);
      expect(next.gold).toBe(cur.gold - cost);
      cur = next;
    }
    expect(cur.upgrades.vitality).toBe(5);
    expect(buyUpgrade(cur, 'vitality')).toBe(cur); // MAX

    const poor = { ...defaultMeta(), gold: 0 };
    expect(buyUpgrade(poor, 'vitality')).toBe(poor);
  });

  it('무료 초기화는 쓴 골드를 전액 환불하고 모든 레벨을 0으로 되돌린다', () => {
    let meta: MetaState = { ...defaultMeta(), gold: 500 };
    meta = buyUpgrade(meta, 'vitality');
    meta = buyUpgrade(meta, 'vitality');
    meta = buyUpgrade(meta, 'pervert');
    meta = buyUpgrade(meta, 'gambler');
    const spent = totalUpgradeSpent(meta);
    expect(spent).toBeGreaterThan(0);
    const goldBefore = meta.gold;

    const reset = resetUpgrades(meta);
    expect(reset.gold).toBe(goldBefore + spent);
    expect(reset.gold).toBe(500);
    for (const def of UPGRADES) expect(reset.upgrades[def.id]).toBe(0);
    expect(totalUpgradeSpent(reset)).toBe(0);

    // 다시 초기화해도 환불액이 없으므로 변화 없음
    expect(resetUpgrades(reset)).toBe(reset);
  });

  it('영구 강화 레벨과 장착 부위가 실제 DuelModel 보너스 수치로 변환된다', () => {
    const meta: MetaState = {
      ...defaultMeta(),
      upgrades: { vitality: 2, pervert: 3, haki: 1, seed: 2, axe: 4, gambler: 5 },
      collection: { ...defaultMeta().collection, armorParts: ['pauldron', 'gauntlet'] },
      equippedParts: ['gauntlet'],
    };
    const perks = perksFromMeta(meta);
    expect(perks.bonusHp).toBe(30);
    expect(perks.kimochiGainMult).toBeCloseTo(1.3, 5);
    expect(perks.hakiRegenMult).toBeCloseTo(1.12, 5);
    expect(perks.startGold).toBe(16);
    expect(perks.rushBaseMult).toBeCloseTo(1.4, 5);
    expect(perks.goldBonusMult).toBeCloseTo(1.75, 5);
    // 미해금 부위가 섞여 있어도 장착은 해금된 것만 넘어간다
    expect(perks.armorParts).toEqual(['gauntlet']);
  });
});

describe('localStorage 영구 저장 — 저장 · 불러오기 · 초기화 · 구버전 이전', () => {
  it('메타 상태를 JSON 으로 저장하고 그대로 불러온다', () => {
    const storage = memStorage();
    let meta = { ...defaultMeta(), gold: 42, goldEarnedTotal: 77 };
    meta = buyUpgrade(meta, 'vitality');
    meta = applyMetaEvent(meta, { type: 'meet', enemy: 'franky', stage: 1 });
    meta = applyMetaEvent(meta, { type: 'runEnd', result: 'win', stage: 4, runDefeats: 4 });
    meta = unlockPart(meta, 'pauldron');
    meta = equipPart(meta, 'pauldron');
    meta = { ...meta, settings: { ...meta.settings, sfxVolume: 0.5, screenShake: false } };

    saveMeta(meta, storage);
    expect(storage.getItem(META_KEY)).toContain('"gold"');
    expect(storage.getItem(META_KEY)).toContain('"armorParts"');
    expect(loadMeta(storage)).toEqual(meta);
  });

  it('저장된 값이 없거나 망가졌으면 기본값으로 안전하게 돌아간다', () => {
    expect(loadMeta(memStorage())).toEqual(defaultMeta());
    expect(loadMeta(memStorage({ [META_KEY]: '{broken json' }))).toEqual(defaultMeta());
    expect(loadMeta(memStorage({ [META_KEY]: 'null' }))).toEqual(defaultMeta());
    expect(loadMeta(null)).toEqual(defaultMeta());
    expect(() => saveMeta(defaultMeta(), null)).not.toThrow();
  });

  it('세이브 데이터 초기화는 저장 키를 지우고 기본 상태를 돌려준다', () => {
    const storage = memStorage();
    saveMeta({ ...defaultMeta(), gold: 50, cleared: true }, storage);
    const fresh = clearMeta(storage);
    expect(storage.getItem(META_KEY)).toBeNull();
    expect(fresh).toEqual(defaultMeta());
    expect(clearMeta(null)).toEqual(defaultMeta());
  });

  it('구버전 세이브(테소로 칩 chips · 3단계 갑옷)를 골드·4부위로 안전하게 옮긴다', () => {
    const legacy = {
      chips: 123,
      chipsEarnedTotal: 456,
      collection: { metEnemies: ['franky'], unlockedArmor: 2, unlockedItems: [] },
      previewArmor: 1,
    };
    const meta = normalizeMeta(legacy);
    expect(meta.gold).toBe(123);
    expect(meta.goldEarnedTotal).toBe(456);
    // 2단계 해금 → 건틀릿·각반·흉갑
    expect(meta.collection.armorParts).toEqual(['cuirass', 'gauntlet', 'greaves']);
    // previewArmor 1 → 해금된 앞 1부위 장착
    expect(meta.equippedParts).toEqual(['cuirass']);
  });

  it('잘못된 타입·범위의 값은 안전한 기본값으로 정규화한다', () => {
    const meta = normalizeMeta({
      gold: -5,
      upgrades: { vitality: 99, seed: 'x' },
      best: { stage: 'a', defeats: 10 },
      collection: { metEnemies: ['franky', 3, 'franky'], armorParts: ['gauntlet', 'bogus', 'gauntlet'] },
      equippedParts: ['pauldron', 'gauntlet', 4],
      settings: { sfxVolume: 5, voiceVolume: -1, screenShake: false, damageNumbers: 'no' },
    });
    expect(meta.gold).toBe(0);
    expect(meta.upgrades.vitality).toBe(5);
    expect(meta.upgrades.seed).toBe(0);
    expect(meta.best).toEqual({ stage: 0, defeats: 4 });
    expect(meta.collection.metEnemies).toEqual(['franky']);
    expect(meta.collection.armorParts).toEqual(['gauntlet']);
    // 해금되지 않은 부위는 장착에서 빠진다
    expect(meta.equippedParts).toEqual(['gauntlet']);
    expect(meta.settings).toEqual({ sfxVolume: 1, voiceVolume: 0, screenShake: false, damageNumbers: true });
  });
});

describe('황금갑옷 4부위 — 해금 · 장착 · 🎁 뽑기', () => {
  it('뽑기는 미보유 부위 중 1개를 무작위로 해금한다', () => {
    let meta = defaultMeta();
    const first = drawArmorPart(meta, () => 0);
    expect(first.duplicate).toBe(false);
    expect(first.partId).toBe(ARMOR_PART_IDS[0]);
    expect(first.meta.collection.armorParts).toEqual([ARMOR_PART_IDS[0]]);
    expect(first.meta.gold).toBe(0);
    meta = first.meta;

    const second = drawArmorPart(meta, () => 0.99);
    expect(second.partId).toBe(ARMOR_PART_IDS[3]);
    meta = second.meta;
    expect(meta.collection.armorParts).toEqual([ARMOR_PART_IDS[0], ARMOR_PART_IDS[3]]);

    // 이제 미보유는 2개 — 항상 그중에서만 나온다
    const third = drawArmorPart(meta, () => 0.5);
    expect([ARMOR_PART_IDS[1], ARMOR_PART_IDS[2]]).toContain(third.partId);
    expect(third.duplicate).toBe(false);
  });

  it('4부위를 모두 모으면 중복 대신 골드 보상을 준다', () => {
    let meta = unlockAllArmorParts(defaultMeta());
    expect(meta.collection.armorParts).toEqual(ARMOR_PART_IDS);
    const before = meta.gold;
    const res = drawArmorPart(meta, () => 0.3);
    expect(res.duplicate).toBe(true);
    expect(res.partId).toBeNull();
    expect(res.goldReward).toBe(ARMOR_DUPLICATE_GOLD);
    expect(res.meta.gold).toBe(before + ARMOR_DUPLICATE_GOLD);
    expect(res.meta.goldEarnedTotal).toBe(before + ARMOR_DUPLICATE_GOLD);
    meta = res.meta;
    expect(meta.collection.armorParts).toEqual(ARMOR_PART_IDS);
  });

  it('해금된 부위만 장착·해제할 수 있고 토글된다', () => {
    let meta = defaultMeta();
    expect(equipPart(meta, 'gauntlet')).toBe(meta); // 미해금
    expect(toggleEquippedPart(meta, 'gauntlet')).toBe(meta);

    meta = unlockPart(meta, 'gauntlet');
    meta = unlockPart(meta, 'pauldron');
    meta = toggleEquippedPart(meta, 'gauntlet');
    expect(meta.equippedParts).toEqual(['gauntlet']);
    meta = toggleEquippedPart(meta, 'pauldron');
    expect(meta.equippedParts).toEqual(['pauldron', 'gauntlet']);
    meta = toggleEquippedPart(meta, 'gauntlet');
    expect(meta.equippedParts).toEqual(['pauldron']);
    meta = unequipPart(meta, 'pauldron');
    expect(meta.equippedParts).toEqual([]);
    // 잠그면 장착에서도 빠진다
    meta = equipPart(meta, 'pauldron');
    meta = lockPart(meta, 'pauldron');
    expect(meta.collection.armorParts).not.toContain('pauldron');
    expect(meta.equippedParts).toEqual([]);
  });

  it('상점 강화 비용은 레벨 1→2, 2→3 순서로 오르고 최고 레벨이면 null', () => {
    for (const part of ARMOR_PARTS) {
      expect(armorPartUpgradeCost(part.id, 1)).toBe(part.upgradeCosts[0]);
      expect(armorPartUpgradeCost(part.id, 2)).toBe(part.upgradeCosts[1]);
      expect(armorPartUpgradeCost(part.id, 3)).toBeNull();
      expect(armorPartUpgradeCost(part.id, 5)).toBeNull();
    }
  });

  it('DEV 보조 — 골드 설정 · 전 부위 해금 · 영구 강화 풀업 · 무한 모드 해금', () => {
    let meta = defaultMeta();
    meta = setMetaGold(meta, 10000);
    expect(meta.gold).toBe(10000);
    expect(setMetaGold(meta, -50).gold).toBe(0);
    meta = unlockAllArmorParts(meta);
    expect(meta.collection.armorParts).toEqual(ARMOR_PART_IDS);
    expect(unlockAllArmorParts(meta)).toBe(meta);
    meta = maxAllUpgrades(meta);
    for (const def of UPGRADES) expect(meta.upgrades[def.id]).toBe(MAX_UPGRADE_LEVEL);
    meta = unlockEndless(meta);
    expect(meta.cleared).toBe(true);
    expect(unlockEndless(meta)).toBe(meta);
  });
});

describe('도감 해금 · 최고 기록 — DuelModel 이벤트 반영', () => {
  it('만남/격파/아이템/골드/런 종료 이벤트가 도감과 최고 기록을 갱신한다', () => {
    let meta = defaultMeta();
    meta = applyMetaEvent(meta, { type: 'meet', enemy: 'franky', stage: 1 });
    expect(meta.collection.metEnemies).toEqual(['franky']);
    expect(meta.best.stage).toBe(1);

    meta = applyMetaEvent(meta, { type: 'defeat', enemy: 'franky', stage: 1, runDefeats: 1 });
    expect(meta.collection.defeatedEnemies).toEqual(['franky']);
    expect(meta.best.defeats).toBe(1);

    meta = applyMetaEvent(meta, { type: 'item', id: 'baraka' });
    meta = applyMetaEvent(meta, { type: 'item', id: 'baraka' });
    expect(meta.collection.unlockedItems).toEqual(['baraka']);

    meta = applyMetaEvent(meta, { type: 'gold', amount: 9, reason: 'defeat' });
    expect(meta.gold).toBe(9);
    expect(meta.goldEarnedTotal).toBe(9);

    meta = applyMetaEvent(meta, { type: 'runEnd', result: 'win', stage: 4, runDefeats: 4 });
    expect(meta.cleared).toBe(true);
    expect(meta.best).toEqual({ stage: 4, defeats: 4 });
  });

  it('런 시작 → 상점 구매(아이템) → 다음 스테이지 이벤트가 실제 모델에서 흘러나온다', () => {
    let meta = defaultMeta();
    const { m, events } = make(meta);
    m.setPerks(perksFromMeta(meta));
    expect(events[0]).toEqual({ type: 'meet', enemy: 'franky', stage: 1 });

    openShop(m);
    m.gold = 200;
    const offer = m.offers[0];
    expect(m.buyOffer(0)).toBe(true);

    for (const ev of events) meta = applyMetaEvent(meta, ev);
    expect(meta.collection.metEnemies).toContain('franky');
    expect(meta.collection.defeatedEnemies).toContain('franky');
    expect(meta.collection.unlockedItems).toContain(offer.id);
    expect(meta.best).toEqual({ stage: 1, defeats: 1 });
    expect(meta.gold).toBe(6); // 격파 4G + 클리어 2G
    expect(m.goldEarned).toBe(6);
  });

  it('패배하면 도달 스테이지에 따른 런 종료 골드와 runEnd(lose) 이벤트가 나온다', () => {
    const { m, events } = make();
    m.hp = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.phase).toBe('lose');
    expect(events).toContainEqual({ type: 'runEnd', result: 'lose', stage: 1, runDefeats: 0 });
    expect(events.filter(e => e.type === 'gold').map(e => e.amount)).toEqual([1]);
    expect(m.goldEarned).toBe(1);
  });

  it('4스테이지 클리어(runEnd win)는 클리어 보너스 골드를 주고 cleared 를 세운다', () => {
    let meta = defaultMeta();
    const { m, events } = make(undefined, 3);
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 3;
    m.startRush();
    m.mash();
    expect(m.phase).toBe('win');
    expect(events).toContainEqual({ type: 'runEnd', result: 'win', stage: 4, runDefeats: 1 });
    const gold = events.filter(e => e.type === 'gold').map(e => e.amount);
    expect(gold).toEqual([4, 2, 10]);
    for (const ev of events) meta = applyMetaEvent(meta, ev);
    expect(meta.cleared).toBe(true);
    expect(meta.best).toEqual({ stage: 4, defeats: 1 });
    expect(meta.gold).toBe(16);
  });
});

describe('영구 강화·장착 갑옷·설정이 실제 런(DuelModel)에 적용된다', () => {
  const meta: MetaState = {
    ...defaultMeta(),
    upgrades: { vitality: 2, pervert: 2, haki: 2, seed: 3, axe: 2, gambler: 2 },
  };

  it('맷집 단련: 시작 최대 체력 +15/레벨', () => {
    const { m } = make(meta);
    expect(m.maxHp).toBe(RULES.playerHp + 30);
    expect(m.hp).toBe(130);
  });

  it('VIP 시드머니: 스테이지 1 시작 골드 +8G/레벨', () => {
    const { m } = make(meta);
    expect(m.gold).toBe(24);
  });

  it('변태 기질: 기본 기모찌 획득량 +10%/레벨', () => {
    const { m } = make(meta);
    const a = openPattern(m, 0); // 프랑키 heavy 맨몸
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    // 14 × heavy 1.5 × 변태 기질 1.2 = 25.2 → 25
    expect(m.kimochi).toBe(Math.round(14 * 1.5 * 1.2));
  });

  it('무장색 숙련: 패기 게이지 회복 +12%/레벨', () => {
    const { m } = make(meta);
    m.haki = 0;
    m.step(0.05);
    expect(m.haki).toBeCloseTo(RULES.guardRegen * 1.24 * 0.05, 5);
  });

  it('황금도끼 연마: 러시 기본 피해 +10%/레벨', () => {
    const { m } = make(meta);
    m.enemyHp = 500;
    m.kimochi = RULES.maxKimochi;
    expect(m.startRush()).toBe(true);
    m.mash();
    expect(500 - m.enemyHp).toBe(Math.round(RULES.rushBaseDamage * 1.2));
  });

  it('도박사의 촉: 획득 골드 보너스 +15%/레벨', () => {
    const { m, events } = make(meta);
    openShop(m);
    const gold = events.filter(e => e.type === 'gold').map(e => e.amount);
    // 격파 4 × 1.3 = 5.2 → 5, 클리어 2 × 1.3 = 2.6 → 3
    expect(gold).toEqual([5, 3]);
    expect(m.goldEarned).toBe(8);
  });

  it('장착한 황금 흉갑이 시작 최대 체력에 +25 를 더하고, 없으면 기본값 그대로다', () => {
    let equipped = defaultMeta();
    equipped = unlockPart(equipped, 'cuirass');
    equipped = equipPart(equipped, 'cuirass');
    const { m } = make(equipped);
    expect(m.maxHp).toBe(RULES.playerHp + 25);
    expect(m.hp).toBe(RULES.playerHp + 25);
    expect(m.equippedParts).toEqual(['cuirass']);
    expect(m.armorStats.maxHpBonus).toBe(25);

    const { m: bare } = make(defaultMeta());
    expect(bare.maxHp).toBe(RULES.playerHp);
    expect(bare.gold).toBe(0);
    const a = openPattern(bare, 0);
    advanceElapsed(bare, a.def.hits[0].at + 0.03);
    expect(bare.kimochi).toBe(21);
  });

  it('화면 흔들림 OFF면 셰이크 세기가 0이고, ON이면 적용된다', () => {
    const { m } = make(meta);
    m.shake = 20;
    m.setSettings({ screenShake: false });
    expect(shakeLevel(m, false)).toBe(0);
    m.setSettings({ screenShake: true });
    expect(shakeLevel(m, false)).toBe(20);
    expect(shakeLevel(m, true)).toBe(0); // 모션 감소 옵션
  });

  it('설정값은 모델에 그대로 보관된다', () => {
    const { m } = make(meta);
    m.setSettings({ sfxVolume: 0.4, voiceVolume: 0.7, screenShake: false, damageNumbers: false });
    expect(m.settings).toEqual({ sfxVolume: 0.4, voiceVolume: 0.7, screenShake: false, damageNumbers: false });
  });
});

describe('무한 모드 — 4인 순환과 바퀴마다 강화', () => {
  it('endless 로 시작하면 루피 격파 후에도 승리 대신 상점이 열리고 다음 바퀴 프랑키로 이어진다', () => {
    const { m } = make();
    m.start('endless');
    m.mode = 'endless';
    m.nextAttackAt = 1e9;
    expect(m.mode).toBe('endless');

    for (let i = 0; i < 3; i++) {
      openShop(m);
      expect(m.leaveShop()).toBe(true);
      m.nextAttackAt = 1e9;
    }
    expect(m.stageIndex).toBe(3);

    // 루피 격파 → 무한 모드는 승리 화면이 아니라 상점
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 3;
    m.startRush();
    m.mash();
    expect(m.phase).toBe('shop');
    let guard = 0;
    while (m.inputLocked && guard++ < 200) m.step(0.05);
    expect(m.leaveShop()).toBe(true);
    expect(m.cycle).toBe(1);
    expect(m.stageIndex).toBe(0);
    expect(m.stageNumber).toBe(5);
    expect(m.enemyHp).toBe(Math.round(STAGES[0].hp * 1.35));
    expect(m.stagePower).toBeCloseTo(STAGES[0].power * 1.15, 5);
  });
});

describe('DuelSound — 효과음·아저씨 보이스 음량 개별 조절 · 슬라이더 미리듣기', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('setVolumes 가 마스터(효과음)와 보이스 게인을 따로 조절하고, 음소거하면 둘 다 0이 된다', async () => {
    const { DuelSound } = await import('../src/duel/sound');
    const gains: Array<{ gain: { value: number; setTargetAtTime: (v: number) => void } }> = [];
    class FakeGain {
      gain = {
        value: 0,
        setTargetAtTime: (v: number) => {
          this.gain.value = v;
        },
      };
      connect() {
        return this;
      }
    }
    class FakeCtx {
      state = 'running';
      currentTime = 0;
      sampleRate = 44100;
      destination = {};
      createGain() {
        const g = new FakeGain();
        gains.push(g);
        return g;
      }
      createBuffer() {
        return { getChannelData: () => new Float32Array(8) };
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
    }
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = { AudioContext: FakeCtx };
    try {
      const s = new DuelSound();
      s.unlock();
      expect(gains.length).toBe(2);
      expect(gains[0].gain.value).toBeCloseTo(0.6, 5); // 기본 효과음 100%
      expect(gains[1].gain.value).toBeCloseTo(0.6, 5); // 기본 보이스 100%

      s.setVolumes(0.5, 0.25);
      expect(gains[0].gain.value).toBeCloseTo(0.3, 5);
      expect(gains[1].gain.value).toBeCloseTo(0.15, 5);

      s.mute(true);
      expect(gains[0].gain.value).toBe(0);
      expect(gains[1].gain.value).toBe(0);
      s.close();
    } finally {
      if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
      else (globalThis as Record<string, unknown>).window = prevWindow;
    }
  });

  it('createSliderPreview 는 150ms 안의 연속 변경을 한 번의 재생으로 묶는다', () => {
    vi.useFakeTimers();
    let plays = 0;
    const p = createSliderPreview(() => plays++, 150);
    p.trigger();
    vi.advanceTimersByTime(100);
    expect(plays).toBe(0);
    p.trigger();
    p.trigger();
    vi.advanceTimersByTime(149);
    expect(plays).toBe(0);
    vi.advanceTimersByTime(1);
    expect(plays).toBe(1);
    expect(p.pending()).toBe(false);

    // flush 는 대기 중이면 즉시 재생, 없으면 아무것도 안 한다
    p.trigger();
    p.flush();
    expect(plays).toBe(2);
    p.flush();
    expect(plays).toBe(2);
    p.trigger();
    p.cancel();
    vi.advanceTimersByTime(300);
    expect(plays).toBe(2);
  });

  it('previewVoiceIndex(0) 는 보이스 버퍼를 즉시 재생한다', async () => {
    const { DuelSound } = await import('../src/duel/sound');
    const started: Array<{ buffer: unknown; playbackRate: number }> = [];
    class FakeGain {
      gain = { value: 0, setTargetAtTime: () => {} };
      connect() {
        return this;
      }
    }
    class FakeSource {
      buffer: unknown = null;
      playbackRate = { value: 1 };
      onended: (() => void) | null = null;
      connect() {
        return { connect: () => ({}) };
      }
      start() {
        started.push({ buffer: this.buffer, playbackRate: this.playbackRate.value });
      }
      stop() {}
    }
    class FakeCtx {
      state = 'running';
      currentTime = 0;
      sampleRate = 44100;
      destination = {};
      createGain() {
        return new FakeGain();
      }
      createBufferSource() {
        return new FakeSource();
      }
      createBuffer() {
        return { getChannelData: () => new Float32Array(8) };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
          connect: () => ({ connect: () => ({}) }),
          start: () => {},
          stop: () => {},
        };
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
    }
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = { AudioContext: FakeCtx };
    try {
      const s = new DuelSound();
      s.unlock();
      const voice = { duration: 0.5 } as unknown as AudioBuffer;
      (s as unknown as { moanVoices: AudioBuffer[] }).moanVoices[0] = voice;
      s.previewVoice();
      expect(started).toHaveLength(1);
      expect(started[0].buffer).toBe(voice);
      s.previewVoiceIndex(3);
      // 3번 보이스는 아직 없으므로 즉시 재생되지 않는다 (로드 대기)
      expect(started).toHaveLength(1);
      s.close();
    } finally {
      if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
      else (globalThis as Record<string, unknown>).window = prevWindow;
    }
  });
});
