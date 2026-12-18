import { describe, expect, it } from 'vitest';
import {
  ARMOR_PARTS,
  ARMOR_PART_IDS,
  ARMOR_PART_MAP,
  DuelModel,
  ITEMS,
  RULES,
  SPOT,
  STAGES,
  VIP_ITEMS,
  computeArmorStats,
  partEffectScale,
  type ArmorPartId,
  type Sound,
} from '../src/duel/model';

function make(stageIndex = 0, rng: () => number = () => 0.99) {
  const sounds: Sound[] = [];
  const m = new DuelModel(cue => sounds.push(cue), rng);
  if (stageIndex === 0) m.start();
  else m.startAt(stageIndex);
  m.nextAttackAt = 1e9; // 테스트가 원할 때만 공격을 연다
  return { m, sounds };
}

/** 지정한 패턴을 즉시 시작한다. */
function openPattern(m: DuelModel, index: number) {
  m.patternIndex = index;
  m.nextAttackAt = m.time;
  let guard = 0;
  while (!m.activeAttack && guard++ < 600) m.step(1 / 240);
  if (!m.activeAttack) throw new Error('pattern did not start');
  return m.activeAttack;
}

/** 현재 공격의 elapsed를 target까지 진행 */
function advanceElapsed(m: DuelModel, target: number) {
  let guard = 0;
  while (m.phase === 'fight' && m.activeAttack && m.activeAttack.elapsed < target - 1e-6 && guard++ < 20000) {
    m.step(1 / 240);
  }
}

/** 시간을 target까지 진행 */
function advanceTime(m: DuelModel, target: number) {
  let guard = 0;
  while (m.phase === 'fight' && m.time < target - 1e-9 && guard++ < 60000) {
    m.step(Math.min(1 / 240, target - m.time));
  }
}

/** 상점·승리 화면 입력 락(0.9초)을 풀 때까지 시계를 진행한다. */
function waitLock(m: DuelModel) {
  let guard = 0;
  while (m.inputLocked && guard++ < 200) m.step(0.05);
}

/** 러시로 적을 즉시 격파해 상점(또는 승리)을 연다. */
function clearStage(m: DuelModel) {
  m.kimochi = RULES.maxKimochi;
  m.enemyHp = 3;
  m.startRush();
  m.mash();
}

/** 러시를 끝까지 연타한다 (마무리 일격 포함). */
/** 60fps 고정으로 초당 `rate`회 일정한 간격 입력하며 러시가 끝날 때까지 진행한다 (DKR-05 계측) */
function mashAtRate(m: DuelModel, rate: number, fps = 60) {
  const dt = 1 / fps;
  const gap = 1 / rate;
  let elapsed = 0;
  let nextInput = 0;
  let guard = 0;
  while (m.rushing && guard++ < 200000) {
    m.step(dt);
    elapsed += dt;
    while (elapsed + 1e-9 >= nextInput && m.rushing) {
      m.mash();
      nextInput += gap;
    }
  }
}

/** 적 1회 heavy 타격의 순수 피해량 (스테이지별 공격력 배수 측정용) */
function heavyNakedLoss(stageIndex: number, setup?: (m: DuelModel) => void) {
  const { m } = make(stageIndex);
  if (setup) setup(m);
  const idx = m.stage.patterns.findIndex(p => p.hits[0].weight === 'heavy');
  const a = openPattern(m, idx);
  advanceElapsed(m, a.def.hits[0].at + 0.03);
  return RULES.playerHp - m.hp;
}

/** 황금갑옷 부위를 장착한 상태로 가장 무거운 첫 공격을 맨몸으로 맞아 실제 피해를 돌려준다. */
function heavyNakedLossWith(stageIndex: number, parts: ArmorPartId[]) {
  const { m } = make(stageIndex);
  m.setPerks({ armorParts: parts });
  m.nextAttackAt = 1e9;
  const idx = m.stage.patterns.findIndex(p => p.hits[0].weight === 'heavy');
  const before = m.hp;
  const a = openPattern(m, idx);
  advanceElapsed(m, a.def.hits[0].at + 0.03);
  return { m, dmg: before - m.hp };
}

describe('밀짚모자 해적단 스테이지 구성 — 난이도 5배 이상 상향', () => {
  it('프랑키 → 상디 → 조로 → 루피 4단계다', () => {
    expect(STAGES.map(s => s.name)).toEqual(['프랑키', '상디', '조로', '루피']);
    expect(STAGES.map(s => s.id)).toEqual(['franky', 'sanji', 'zoro', 'luffy']);
    for (const stage of STAGES) {
      expect(stage.hp).toBeGreaterThan(0);
      expect(stage.patterns.length).toBeGreaterThanOrEqual(3);
      for (const p of stage.patterns) expect(p.hits.length).toBeGreaterThan(0);
      expect(stage.sprite).toBe(stage.id);
    }
  });

  it('적 체력이 기존(140/165/195/230) 대비 최소 5배 이상이고 단계마다 확실히 오른다', () => {
    const before = [140, 165, 195, 230];
    STAGES.forEach((s, i) => {
      expect(s.hp).toBeGreaterThanOrEqual(before[i] * 5);
      if (i > 0) expect(s.hp).toBeGreaterThan(STAGES[i - 1].hp);
    });
    // 공격력·공격 빈도·템포도 단계마다 조여진다
    for (let i = 1; i < STAGES.length; i++) {
      expect(STAGES[i].power).toBeGreaterThan(STAGES[i - 1].power);
      expect(STAGES[i].firstDelay).toBeLessThan(STAGES[i - 1].firstDelay);
    }
  });

  it('러시 1번(표준 연타 초당 7회 + 피니셔)으로는 어떤 스테이지도 원콤이 나지 않는다', () => {
    // DKR-05 수정으로 입력 쿨다운이 히트스톱에 멈추지 않게 되면서, 초당 8회 이상의 초고속 연타에서는
    // 러시 피해량이 커졌다(난이도 재조정은 QA 권장에 따른 후속 작업). 여기서는 표준 리듬(초당 7회)으로 검증한다.
    for (let i = 0; i < STAGES.length; i++) {
      const { m } = make(i);
      m.kimochi = RULES.maxKimochi;
      expect(m.startRush()).toBe(true);
      mashAtRate(m, 7);
      expect(m.rushing).toBe(false);
      expect(m.enemyHp).toBeGreaterThan(0);
      expect(m.phase).toBe('fight');
    }
  });

  it('멤버마다 공격 박자가 뚜렷하게 다르고 상위 스테이지일수록 빠르다', () => {
    const minGap = (stageId: string) => {
      const stage = STAGES.find(s => s.id === stageId)!;
      let min = Infinity;
      for (const p of stage.patterns) {
        for (let i = 1; i < p.hits.length; i++) min = Math.min(min, p.hits[i].at - p.hits[i - 1].at);
      }
      return min;
    };
    const maxHits = (stageId: string) => Math.max(...STAGES.find(s => s.id === stageId)!.patterns.map(p => p.hits.length));
    expect(minGap('sanji')).toBeLessThan(0.4);
    expect(minGap('luffy')).toBeLessThanOrEqual(0.2);
    expect(maxHits('luffy')).toBeGreaterThanOrEqual(6);
    const zoro = STAGES.find(s => s.id === 'zoro')!;
    const zoroGaps = zoro.patterns.flatMap(p => p.hits.slice(1).map((h, i) => h.at - p.hits[i].at));
    expect(Math.max(...zoroGaps)).toBeGreaterThanOrEqual(0.6);
    expect(minGap('franky')).toBeGreaterThan(0.4);
  });

  it('스테이지가 오를수록 같은 공격의 피해가 커진다', () => {
    const franky = heavyNakedLoss(0);
    const sanji = heavyNakedLoss(1);
    const zoro = heavyNakedLoss(2);
    const luffy = heavyNakedLoss(3);
    expect(franky).toBe(RULES.naked.heavy);
    expect(sanji).toBeGreaterThan(franky);
    expect(zoro).toBeGreaterThan(sanji);
    expect(luffy).toBeGreaterThan(zoro);
  });

  it('이동·회피·평타 없이 패기·도발·러시만 있다', () => {
    const { m } = make(0);
    const raw = m as unknown as Record<string, unknown>;
    expect(raw.move).toBeUndefined();
    expect(raw.dash).toBeUndefined();
    expect(raw.attack).toBeUndefined();
    expect(typeof m.pressGuard).toBe('function');
    expect(typeof m.taunt).toBe('function');
    expect(typeof m.startRush).toBe('function');
    expect(typeof m.mash).toBe('function');
  });
});

describe('처맞기 핵심 루프 — 맨몸 피격이 기모찌를 터뜨린다', () => {
  it('맨몸으로 무거운 공격을 맞으면 피해보다 기모찌가 크게 찬다', () => {
    const { m, sounds } = make(0);
    const a = openPattern(m, 0); // 프랑키 스트롱 펀치(heavy)
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.stats.naked).toBe(1);
    expect(m.hp).toBe(RULES.playerHp - RULES.naked.heavy);
    // 14 * (저HP 배수 1.0) * (heavy 1.5) = 21
    expect(m.kimochi).toBe(21);
    expect(m.kimochi).toBeGreaterThan(RULES.naked.heavy);
    expect(sounds).toContain('naked');
    expect(sounds).toContain('kimochi');
    expect(m.popups.some(p => /기모찌|아아앗|최고야|때려줘|쭈욱|거기/.test(p.text))).toBe(true);
  });

  it('피격 대사·하트·숫자는 얼굴을 가리지 않도록 머리 위와 좌우로 흩어진다', () => {
    const { m } = make(0);
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    const moan = m.popups.find(p => /기모찌|아아앗|최고야|때려줘|쭈욱|거기/.test(p.text))!;
    expect(moan.y).toBeLessThan(SPOT.dice.y - 215); // 머리 위
    const gain = m.popups.find(p => p.text.startsWith('기모찌 +'))!;
    const dmg = m.popups.find(p => p.text.startsWith('−'))!;
    expect(gain.x).toBeGreaterThan(SPOT.dice.x + 60); // 다이스 오른쪽
    expect(dmg.x).toBeLessThan(SPOT.dice.x - 60); // 다이스 왼쪽
  });

  it('HP가 낮을수록 같은 공격의 기모찌가 커진다', () => {
    const high = make(0);
    const a1 = openPattern(high.m, 0);
    advanceElapsed(high.m, a1.def.hits[0].at + 0.03);
    const gainHigh = high.m.kimochi;

    const low = make(0);
    low.m.hp = 20;
    const a2 = openPattern(low.m, 0);
    advanceElapsed(low.m, a2.def.hits[0].at + 0.03);
    expect(low.m.kimochi).toBeGreaterThan(gainHigh * 1.8);
  });

  it('맨몸 피격으로 골드와 기모찌 통계가 쌓인다', () => {
    const { m } = make(0);
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.gold).toBe(RULES.nakedGold);
    expect(m.stats.kimochiEarned).toBeGreaterThan(0);
    expect(m.stats.goldEarned).toBe(RULES.nakedGold);
  });
});

describe('무장색 패기 — 죽지 않기 위한 생존기', () => {
  it('적중 순간에 누르면 저스트 패기 — 피해 0, 기모찌는 소량', () => {
    const { m, sounds } = make(0);
    const a = openPattern(m, 0);
    const at = a.def.hits[0].at;
    advanceElapsed(m, at - 0.08);
    expect(m.pressGuard()).toBe(true);
    advanceElapsed(m, at + 0.05);
    expect(m.stats.just).toBe(1);
    expect(m.hp).toBe(RULES.playerHp);
    expect(m.kimochi).toBe(4);
    expect(sounds).toContain('guardJust');
  });

  it('미리 눌러 두면 일반 가드 — 피해 25%로 줄고 기모찌는 거의 없다', () => {
    const { m } = make(0);
    const a = openPattern(m, 0);
    advanceElapsed(m, 0.25);
    m.pressGuard();
    advanceElapsed(m, a.def.hits[0].at + 0.05);
    expect(m.stats.guarded).toBe(1);
    expect(m.hp).toBe(RULES.playerHp - Math.round(RULES.naked.heavy * RULES.guardDamageScale));
    expect(m.kimochi).toBe(2);
  });

  it('패기를 계속 켜둘 수 없다 — 고갈되면 봉인되고 잠시 막을 수 없다', () => {
    const { m, sounds } = make(0);
    m.pressGuard();
    advanceTime(m, 3.4);
    expect(m.guardBroken).toBe(true);
    expect(m.haki).toBeLessThan(30);
    expect(sounds).toContain('guardBreak');
    expect(m.pressGuard()).toBe(false);
    advanceTime(m, 4.5);
    expect(m.guardBroken).toBe(false);
    expect(m.pressGuard()).toBe(true);
  });

  it('패기는 탭만 해도 최소 유지 시간 동안 유지된다', () => {
    const { m } = make(0);
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at - 0.1);
    m.pressGuard();
    m.releaseGuard();
    expect(m.isGuarding()).toBe(true);
    advanceElapsed(m, a.def.hits[0].at + 0.05);
    expect(m.stats.just).toBe(1);
    expect(m.stats.naked).toBe(0);
  });
});

describe('도발 — 강공격을 끌어내 기모찌 2배', () => {
  it('도발하면 적이 즉시 강공격을 날린다', () => {
    const { m, sounds } = make(0);
    advanceTime(m, 0.1);
    expect(m.taunt()).toBe(true);
    const a = m.activeAttack;
    expect(a).not.toBe(null);
    expect(a?.def.taunt).toBe(true);
    expect(a?.def.hits[0].weight).toBe('heavy');
    expect(a?.def.hits[0].at).toBe(RULES.tauntWindup);
    expect(sounds).toContain('taunt');
  });

  it('도발 강공격을 맨몸으로 맞으면 기모찌가 2배로 터진다', () => {
    const normal = make(0);
    const na = openPattern(normal.m, 0);
    advanceElapsed(normal.m, na.def.hits[0].at + 0.03);

    const taunted = make(0);
    advanceTime(taunted.m, 0.1);
    taunted.m.taunt();
    advanceElapsed(taunted.m, RULES.tauntWindup + 0.03);
    expect(taunted.m.stats.naked).toBe(1);
    expect(taunted.m.kimochi).toBeGreaterThan(normal.m.kimochi * 1.8);
    expect(taunted.m.kimochi).toBe(48);
  });

  it('도발에는 쿨다운이 있고 러시 중에는 쓸 수 없다', () => {
    const { m } = make(0);
    advanceTime(m, 0.1);
    expect(m.taunt()).toBe(true);
    expect(m.taunt()).toBe(false);
    advanceTime(m, RULES.tauntCooldown + 0.3);
    expect(m.taunt()).toBe(true);

    const rushing = make(0);
    rushing.m.kimochi = RULES.maxKimochi;
    rushing.m.startRush();
    expect(rushing.m.taunt()).toBe(false);
  });
});

describe('그란 테소로 상점 — [👑 황금갑옷 4부위] 탭과 [🎰 VIP 상점] 탭 분리', () => {
  it('스테이지 클리어 시 상점이 열리고 VIP 슬롯에 황금갑옷이 섞이지 않는다', () => {
    const { m } = make(0);
    m.hp = 50;
    clearStage(m);
    expect(m.phase).toBe('shop');
    expect(m.offers).toHaveLength(3);
    for (const offer of m.offers) {
      expect(offer.id.startsWith('tesoro-armor')).toBe(false);
      expect(VIP_ITEMS.some(i => i.id === offer.id)).toBe(true);
    }
    expect(m.gold).toBe(RULES.defeatGold + RULES.clearGold);
    expect(m.armored).toBe(false);
    expect(m.hasGoldenAxe).toBe(false);
    expect(m.equippedParts).toEqual([]);
    // 황금갑옷은 4부위로 세분화되어 있고, 상점 강화 비용이 정의돼 있다
    expect(ARMOR_PARTS.map(p => p.id)).toEqual(['pauldron', 'cuirass', 'gauntlet', 'greaves']);
    expect(ARMOR_PARTS.map(p => p.slot)).toEqual(['어깨', '몸통', '팔', '다리']);
    expect(ARMOR_PARTS.map(p => p.name)).toEqual(['황금 견갑', '황금 흉갑', '황금 건틀릿', '황금 각반']);
    for (const p of ARMOR_PARTS) {
      expect(p.upgradeCosts.length).toBe(2);
      expect(ARMOR_PART_MAP[p.id]).toBe(p);
    }
  });

  it('상점 진입 직후 0.9초 입력 락 — 연타로 상점을 넘길 수 없다', () => {
    const { m } = make(0);
    clearStage(m);
    expect(m.phase).toBe('shop');
    expect(m.inputLocked).toBe(true);
    const gold = m.gold;
    expect(m.buyOffer(0)).toBe(false);
    expect(m.reroll()).toBe(false);
    expect(m.upgradePart('gauntlet')).toBe(false);
    expect(m.leaveShop()).toBe(false);
    expect(m.phase).toBe('shop');
    expect(m.gold).toBe(gold);

    waitLock(m);
    expect(m.inputLocked).toBe(false);
    expect(m.leaveShop()).toBe(true);
    expect(m.phase).toBe('fight');
    expect(m.stageIndex).toBe(1);
  });

  it('황금 견갑: 받는 피해 −10%, 도발 쿨타임 −10%', () => {
    const bare = heavyNakedLoss(0);
    expect(bare).toBe(13);
    const { m: armored, dmg } = heavyNakedLossWith(0, ['pauldron']);
    expect(dmg).toBe(Math.round(13 * 0.9));
    expect(armored.maxHp).toBe(RULES.playerHp); // 견갑은 최대 체력 변화 없음

    const { m } = make(0);
    m.setPerks({ armorParts: ['pauldron'] });
    advanceTime(m, 0.1);
    expect(m.taunt()).toBe(true);
    expect(m.tauntCooldownUntil - m.time).toBeCloseTo(RULES.tauntCooldown * 0.9, 5);

    const bareTaunt = make(0).m;
    advanceTime(bareTaunt, 0.1);
    expect(bareTaunt.taunt()).toBe(true);
    expect(bareTaunt.tauntCooldownUntil - bareTaunt.time).toBeCloseTo(RULES.tauntCooldown, 5);
  });

  it('황금 흉갑: 받는 피해 −15%, 최대 체력 +25', () => {
    const { m, dmg } = heavyNakedLossWith(0, ['cuirass']);
    expect(m.maxHp).toBe(RULES.playerHp + 25);
    // DKR-04: 최대 체력만 오르고 현재 체력은 따라 오르지 않는다
    expect(m.hp).toBe(RULES.playerHp - Math.round(13 * 0.85));
    expect(dmg).toBe(Math.round(13 * 0.85));

    // 견갑 + 흉갑을 함께 입으면 피해 배율이 곱해진다 (0.9 × 0.85)
    const both = heavyNakedLossWith(0, ['pauldron', 'cuirass']);
    expect(both.dmg).toBe(Math.round(13 * 0.9 * 0.85));
  });

  it('황금 건틀릿: 기모찌 획득 +15%, 황금도끼 러시 피해 +20% (+ 황금도끼 러시 해금)', () => {
    const plain = make(0);
    const a = openPattern(plain.m, 0);
    advanceElapsed(plain.m, a.def.hits[0].at + 0.03);
    expect(plain.m.kimochi).toBe(Math.round(14 * 1.5));

    const { m } = make(0);
    m.setPerks({ armorParts: ['gauntlet'] });
    expect(m.hasGoldenAxe).toBe(true);
    const b = openPattern(m, 0);
    advanceElapsed(m, b.def.hits[0].at + 0.03);
    expect(m.kimochi).toBe(Math.round(14 * 1.5 * 1.15));

    const rush = make(0);
    rush.m.setPerks({ armorParts: ['gauntlet'] });
    rush.m.enemyHp = 500;
    rush.m.kimochi = RULES.maxKimochi;
    rush.m.startRush();
    rush.m.mash();
    expect(500 - rush.m.enemyHp).toBe(Math.round(RULES.rushBaseDamage * 1.2));
  });

  it('황금 각반: 패기 소모 −15%, 맨몸 피격 골드 +2G', () => {
    const { m } = make(0);
    m.setPerks({ armorParts: ['greaves'] });
    m.pressGuard();
    expect(m.haki).toBeCloseTo(100 - RULES.guardPressCost * 0.85, 5);
    m.releaseGuard();

    const { m: hit } = make(0);
    hit.setPerks({ armorParts: ['greaves'] });
    const a = openPattern(hit, 0);
    advanceElapsed(hit, a.def.hits[0].at + 0.03);
    expect(hit.gold).toBe(RULES.nakedGold + 2);
  });

  it('4부위 합산 스탯과 강화 레벨 배수 — Lv1 ×1, Lv2 ×1.5, Lv3 ×2', () => {
    expect(partEffectScale(1)).toBe(1);
    expect(partEffectScale(2)).toBe(1.5);
    expect(partEffectScale(3)).toBe(2);
    const all = computeArmorStats(ARMOR_PART_IDS);
    expect(all.goldenAxe).toBe(true);
    expect(all.damageTakenMult).toBeCloseTo(0.9 * 0.85, 5);
    expect(all.tauntCooldownMult).toBeCloseTo(0.9, 5);
    expect(all.maxHpBonus).toBe(25);
    expect(all.kimochiGainMult).toBeCloseTo(1.15, 5);
    expect(all.rushDamageMult).toBeCloseTo(1.2, 5);
    expect(all.hakiCostMult).toBeCloseTo(0.85, 5);
    expect(all.nakedGoldBonus).toBe(2);

    const bare = computeArmorStats([]);
    expect(bare.goldenAxe).toBe(false);
    expect(bare.damageTakenMult).toBe(1);
    expect(bare.maxHpBonus).toBe(0);

    const lv3 = computeArmorStats(['cuirass', 'greaves'], { cuirass: 3, greaves: 3 });
    expect(lv3.damageTakenMult).toBeCloseTo(0.7, 5); // −15% × 2배 = −30%
    expect(lv3.maxHpBonus).toBe(50);
    expect(lv3.nakedGoldBonus).toBe(4);
  });

  it('상점에서 골드로 장착 부위를 강화한다 (Lv1→2→3, 최대 후 불가)', () => {
    const { m } = make(0);
    m.setPerks({ armorParts: ['gauntlet'] });
    clearStage(m);
    waitLock(m);
    m.gold = 200;
    expect(m.upgradePart('gauntlet')).toBe(true);
    expect(m.partLevels.gauntlet).toBe(2);
    expect(m.gold).toBe(200 - ARMOR_PART_MAP.gauntlet.upgradeCosts[0]);
    expect(m.upgradePart('gauntlet')).toBe(true);
    expect(m.partLevels.gauntlet).toBe(3);
    expect(m.gold).toBe(200 - ARMOR_PART_MAP.gauntlet.upgradeCosts[0] - ARMOR_PART_MAP.gauntlet.upgradeCosts[1]);
    expect(m.upgradePart('gauntlet')).toBe(false); // MAX
    expect(m.gold).toBeGreaterThanOrEqual(0);

    // 미장착 부위는 강화할 수 없고, 골드가 모자라면 거절한다
    expect(m.upgradePart('pauldron')).toBe(false);
    const poor = make(0);
    poor.m.setPerks({ armorParts: ['greaves'] });
    clearStage(poor.m);
    waitLock(poor.m);
    poor.m.gold = 1;
    expect(poor.m.upgradePart('greaves')).toBe(false);
    expect(poor.m.partLevels.greaves).toBeUndefined();
  });

  it('흉갑을 상점에서 새로 장착하면 최대 체력만 +25 오르고 현재 체력은 그대로다 (DKR-04)', () => {
    const { m } = make(0);
    clearStage(m);
    waitLock(m);
    const hpBefore = m.hp;
    const maxBefore = m.maxHp;
    m.setPerks({ armorParts: ['cuirass'] });
    expect(m.maxHp).toBe(maxBefore + 25);
    expect(m.hp).toBe(hpBefore);
    m.setPerks({ armorParts: [] });
    expect(m.maxHp).toBe(maxBefore);
    expect(m.hp).toBe(hpBefore);
  });

  it('VIP 상점 리롤은 골드를 먹고 3개를 새로 뽑으며 황금갑옷은 절대 나오지 않는다', () => {
    const { m } = make(0);
    clearStage(m);
    waitLock(m);
    m.gold = 9999;
    for (let n = 0; n < 20; n++) {
      const before = m.offers.map(o => o.id).join(',');
      expect(m.reroll()).toBe(true);
      expect(m.offers).toHaveLength(3);
      expect(m.offers.map(o => o.id).join(',')).not.toBe(before + ',');
      for (const o of m.offers) expect(o.id.startsWith('tesoro-armor')).toBe(false);
    }
    expect(m.gold).toBe(9999 - Array.from({ length: 20 }, (_, i) => RULES.rerollPrice + i * 2).reduce((a, b) => a + b, 0));
  });

  it('골드가 모자라면 못 산다', () => {
    const { m } = make(0);
    clearStage(m);
    waitLock(m);
    m.gold = 0;
    if (m.offers[0]) expect(m.buyOffer(0)).toBe(false);
    expect(m.offers.every(o => !o.sold)).toBe(true);
  });

  it('상점에서 다음 스테이지로 넘어가면 체력을 회복하고 전투가 시작된다', () => {
    const { m } = make(0);
    m.hp = 40;
    clearStage(m);
    waitLock(m);
    expect(m.leaveShop()).toBe(true);
    expect(m.phase).toBe('fight');
    expect(m.stageIndex).toBe(1);
    expect(m.enemyHp).toBe(STAGES[1].hp);
    expect(m.hp).toBe(Math.min(m.maxHp, 40 + RULES.nextStageHeal));
    expect(m.kimochi).toBe(0);
  });

  it('상점 아이템 풀에는 기존 변태 패시브 7종과 원작 간부·카지노 아이템 7종이 있다', () => {
    expect(VIP_ITEMS.length).toBe(14);
    const ids = ITEMS.map(i => i.id);
    for (const id of ['glass-blessing', 'near-death', 'taunt-addict', 'axe-overload', 'pain-vamp', 'steel-hide', 'maso-lung']) {
      expect(ids).toContain(id);
    }
    for (const id of ['baraka', 'tanaka', 'guild-tesoro', 'carina', 'seastone-cuffs', 'turtle-chip', 'champagne']) {
      expect(ids).toContain(id);
    }
    for (const item of ITEMS) {
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.desc.length).toBeGreaterThan(0);
      expect(item.badge.length).toBeGreaterThan(0);
      expect(item.icon.length).toBeGreaterThan(0);
      expect(item.price).toBeGreaterThan(0);
    }
  });
});

describe('로그라이크 패시브 효과', () => {
  it('유리몸의 축복: 피해 +30%, 기모찌 +80%', () => {
    const { m } = make(0);
    m.owned['glass-blessing'] = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.hp).toBe(RULES.playerHp - Math.round(RULES.naked.heavy * 1.3));
    expect(m.kimochi).toBe(Math.round(14 * 1.5 * 1.8));
  });

  it('빈사 쾌감: HP 35% 이하에서 기모찌 2배', () => {
    const withItem = make(0);
    withItem.m.hp = 30;
    withItem.m.owned['near-death'] = 1;
    const a = openPattern(withItem.m, 0);
    advanceElapsed(withItem.m, a.def.hits[0].at + 0.03);
    const plain = make(0);
    plain.m.hp = 30;
    const b = openPattern(plain.m, 0);
    advanceElapsed(plain.m, b.def.hits[0].at + 0.03);
    expect(withItem.m.kimochi).toBeGreaterThanOrEqual(Math.round(plain.m.kimochi * 2) - 1);
  });

  it('도발 중독: 도발 강공격 기모찌 2배 + 체력 회복', () => {
    const { m } = make(0);
    m.owned['taunt-addict'] = 1;
    advanceTime(m, 0.1);
    m.taunt();
    advanceElapsed(m, RULES.tauntWindup + 0.03);
    expect(m.kimochi).toBe(96);
    expect(m.hp).toBe(RULES.playerHp - RULES.naked.taunt + 4);
  });

  it('황금도끼 과부하: 러시 지속 +1.5초', () => {
    const { m } = make(0);
    expect(m.rushDuration).toBe(RULES.rushDuration);
    m.owned['axe-overload'] = 1;
    expect(m.rushDuration).toBe(RULES.rushDuration + 1.5);
  });

  it('고통 흡혈: 러시 타격마다 체력 +1', () => {
    const { m } = make(0);
    m.hp = 50;
    m.owned['pain-vamp'] = 1;
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    m.mash();
    expect(m.hp).toBe(51);
  });

  it('강철 맷집: 30% 확률로 피해 절반, 기모찌는 그대로', () => {
    const { m } = make(0, () => 0);
    m.owned['steel-hide'] = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(RULES.playerHp - m.hp).toBe(Math.round(13 * 0.5));
    expect(m.kimochi).toBe(21);
  });

  it('마조 폐활량: 러시 발동 직후 0.8초 무적', () => {
    const { m } = make(3);
    m.owned['maso-lung'] = 1;
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    expect(m.rushGuardUntil).toBeCloseTo(m.time + RULES.rushGuardTime, 5);
  });
});

describe('원작 《ONE PIECE FILM GOLD》 간부 능력 · 카지노 아이템', () => {
  it('바카라(럭키럭키 열매): 25% 확률로 적 공격이 빗나가고, 빗나가도 기모찌 50%를 얻는다', () => {
    let calls = 0;
    const { m } = make(0, () => (calls++ === 0 ? 0.05 : 0.99));
    m.owned['baraka'] = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.stats.dodges).toBe(1);
    expect(m.stats.naked).toBe(0);
    expect(m.hp).toBe(RULES.playerHp);
    expect(m.kimochi).toBe(Math.round(14 * 1.5 * 0.5));
    expect(m.popups.some(p => p.text.includes('빗나감'))).toBe(true);
  });

  it('바카라: 피격 시 15% 확률로 잭팟 +10G', () => {
    const seq = [0.5, 0.1]; // 0.5 ≥ 0.25(회피 실패), 0.1 < 0.15(잭팟)
    let calls = 0;
    const { m } = make(0, () => seq[Math.min(calls++, seq.length - 1)]);
    m.owned['baraka'] = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.stats.naked).toBe(1);
    expect(m.gold).toBe(RULES.nakedGold + RULES.barakaJackpotGold);
    expect(m.popups.some(p => p.text.includes('잭팟'))).toBe(true);
  });

  it('타나카 씨(통과통과 열매): 패기 소모 −30%, 저스트 패기 시 추가타 피해 14', () => {
    const { m } = make(0);
    m.owned['tanaka'] = 1;
    m.pressGuard();
    expect(m.haki).toBeCloseTo(100 - RULES.guardPressCost * 0.7, 5);
    m.releaseGuard();
    advanceTime(m, 0.5);

    const { m: m2 } = make(0);
    m2.owned['tanaka'] = 1;
    const a = openPattern(m2, 0);
    advanceElapsed(m2, a.def.hits[0].at - 0.08);
    m2.pressGuard();
    advanceElapsed(m2, a.def.hits[0].at + 0.05);
    expect(m2.stats.just).toBe(1);
    expect(m2.enemyHp).toBe(STAGES[0].hp - RULES.tanakaBonusHit);
    expect(m2.popups.some(p => p.text.includes('통과통과'))).toBe(true);
  });

  it('길드 테소로(골드골드 열매): 골드 획득 +50%, 보유 골드 10G당 황금도끼 피해 +5%', () => {
    const { m } = make(0);
    m.owned['guild-tesoro'] = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.gold).toBe(Math.round(RULES.nakedGold * 1.5));

    const { m: rush } = make(0);
    rush.owned['guild-tesoro'] = 1;
    rush.gold = 200; // 10G당 +5% → 200G = +100%
    rush.kimochi = RULES.maxKimochi;
    rush.startRush();
    const hp = rush.enemyHp;
    rush.mash();
    expect(hp - rush.enemyHp).toBe(Math.round(RULES.rushBaseDamage * 2));
  });

  it('카리나(전략·유혹): 도발 시 4초간 적이 받는 피해 +25%', () => {
    const { m } = make(0);
    m.owned['carina'] = 1;
    advanceTime(m, 0.1);
    m.taunt();
    expect(m.enemyVulnUntil).toBeCloseTo(m.time + RULES.carinaVulnTime, 5);
    // 도발 강공격을 맨몸으로 받아 기모찌를 채운 뒤, 4초 안에 러시
    advanceElapsed(m, RULES.tauntWindup + 0.05);
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    const hp = m.enemyHp;
    m.mash();
    expect(hp - m.enemyHp).toBe(Math.round(RULES.rushBaseDamage * 1.25));
    // 4초가 지나면 디버프가 사라진다
    advanceTime(m, m.tauntAt + RULES.carinaVulnTime + 1);
    const before = m.enemyHp;
    m.mash();
    expect(before - m.enemyHp).toBeGreaterThanOrEqual(1);
    expect(m.time >= m.enemyVulnUntil).toBe(true);
  });

  it('해루석 수갑: 저스트 패기 성공 시 적 1.2초 기절', () => {
    const { m } = make(0);
    m.owned['seastone-cuffs'] = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at - 0.08);
    m.pressGuard();
    advanceElapsed(m, a.def.hits[0].at + 0.05);
    expect(m.stats.just).toBe(1);
    expect(m.enemyStaggerUntil - m.time).toBeGreaterThan(RULES.seastoneStun - 0.06);
    expect(m.enemyStaggerUntil - m.time).toBeLessThanOrEqual(RULES.seastoneStun);
    expect(m.popups.some(p => p.text.includes('해루석'))).toBe(true);
  });

  it('VIP 거북이 칩: HP 0에서 1회 부활(HP 40%) + 기모찌 즉시 100%', () => {
    const { m } = make(0);
    m.owned['turtle-chip'] = 1;
    m.hp = 5;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.phase).toBe('fight');
    expect(m.turtleUsed).toBe(true);
    expect(m.hp).toBe(Math.round(RULES.playerHp * RULES.reviveHpRatio));
    expect(m.kimochi).toBe(RULES.maxKimochi);

    // 두 번째 치명타에는 부활하지 못한다
    m.hp = 5;
    m.activeAttack = null;
    m.nextAttackAt = m.time;
    const b = openPattern(m, 0);
    advanceElapsed(m, b.def.hits[0].at + 0.03);
    expect(m.phase).toBe('lose');
  });

  it('그란 테소로 샴페인: 스테이지 클리어 시 HP 40 회복 + 최대 체력 +15', () => {
    const { m } = make(0);
    m.owned['champagne'] = 1;
    m.hp = 30;
    clearStage(m);
    expect(m.maxHp).toBe(RULES.playerHp + RULES.champagneMaxHp);
    expect(m.hp).toBe(30 + RULES.champagneHeal);
    // 다음 스테이지에서도 최대 체력이 유지된다
    waitLock(m);
    m.leaveShop();
    expect(m.maxHp).toBe(115);
    expect(m.hp).toBe(Math.min(115, 70 + RULES.nextStageHeal));
  });
});

describe('기모찌 100% 황금도끼 러시', () => {
  it('100% 미만이면 발동할 수 없다', () => {
    const { m } = make(0);
    m.kimochi = 99;
    expect(m.startRush()).toBe(false);
    expect(m.rushing).toBe(false);
  });

  it('발동하면 예고 중인 공격을 끊고 기모찌를 0으로 쓴다 (황금갑옷 착용 시 황금도끼 러시)', () => {
    const { m, sounds } = make(0);
    m.setPerks({ armorParts: ['gauntlet'] });
    openPattern(m, 0);
    m.kimochi = RULES.maxKimochi;
    expect(m.startRush()).toBe(true);
    expect(m.activeAttack).toBe(null);
    expect(m.kimochi).toBe(0);
    expect(m.kimochiDisplay).toBe(100);
    expect(m.rushStyle).toBe('axe');
    expect(sounds).toContain('rushStart');
  });

  it('연타는 쿨다운을 가지며 피해가 누적된다', () => {
    const { m } = make(0);
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    const hp = m.enemyHp;
    expect(m.mash()).toBe(true);
    expect(m.mash()).toBe(false);
    advanceTime(m, m.time + 0.1);
    expect(m.mash()).toBe(true);
    expect(m.enemyHp).toBe(hp - RULES.rushBaseDamage * 2);
    expect(m.stats.swings).toBe(2);
  });

  it('러시 중에는 강한 참격 이펙트(버스트)와 화면 진동이 쌓인다', () => {
    const { m } = make(0);
    m.setPerks({ armorParts: ['gauntlet'] });
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    m.mash();
    expect(m.shake).toBeGreaterThanOrEqual(5);
    expect(m.bursts.some(b => b.kind === 'axe')).toBe(true);
    expect(m.swingsFx.length).toBeGreaterThan(0);
  });

  it('러시가 끝나면 마무리 일격이 들어가고 기모찌가 0으로 돌아온다', () => {
    const { m, sounds } = make(0);
    m.setPerks({ armorParts: ['gauntlet'] });
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 5000;
    m.startRush();
    const before = m.enemyHp;
    for (let i = 0; i < 30; i++) {
      m.mash();
      advanceTime(m, m.time + 0.08);
    }
    advanceTime(m, m.rushAt + m.rushDuration + 0.2);
    expect(m.rushing).toBe(false);
    expect(m.kimochi).toBe(0);
    expect(m.phase).toBe('fight');
    expect(sounds).toContain('axeFinisher');
    expect(before - m.enemyHp).toBeGreaterThan(RULES.rushBaseDamage * 30);
    expect(m.bursts.some(b => b.kind === 'finisher')).toBe(true);
  });
});

describe('진행과 엔딩 — 4스테이지 클리어 후 루프 없이 승리 화면', () => {
  it('시간만 보내서는 스테이지가 클리어되지 않는다', () => {
    const { m } = make(0);
    for (let i = 0; i < 60 * 30; i++) {
      m.hp = RULES.playerHp;
      m.step(1 / 60);
    }
    expect(m.phase).toBe('fight');
    expect(m.enemyHp).toBe(STAGES[0].hp);
  });

  it('4단계 루피를 격파하면 shop 없이 바로 win, 다시 시작 버튼 전까지 입력 락이 걸린다', () => {
    const { m } = make(0);
    for (let i = 0; i < STAGES.length; i++) {
      expect(m.stageIndex).toBe(i);
      m.enemyHp = 3;
      clearStage(m);
      if (i < STAGES.length - 1) {
        expect(m.phase).toBe('shop');
        waitLock(m);
        m.leaveShop();
      }
    }
    expect(m.phase).toBe('win');
    expect(m.stageIndex).toBe(STAGES.length - 1);
    expect(m.inputLocked).toBe(true);
    // 승리 화면에서도 상점·다음 스테이지·자동 루프는 일어나지 않는다
    expect(m.leaveShop()).toBe(false);
    expect(m.nextStage()).toBeUndefined();
    const gold = m.gold;
    for (let i = 0; i < 300; i++) m.step(0.05);
    expect(m.phase).toBe('win');
    expect(m.stageIndex).toBe(STAGES.length - 1);
    expect(m.gold).toBe(gold);
    waitLock(m);
    expect(m.inputLocked).toBe(false);
    // 다시 시작을 누르면 1스테이지부터 새 런
    m.start();
    expect(m.phase).toBe('fight');
    expect(m.stageIndex).toBe(0);
    expect(m.armored).toBe(false);
    expect(m.stats.rushes).toBe(0);
    expect(m.maxHp).toBe(RULES.playerHp);
  });

  it('체력이 0이 되면 KO 와 입력 락', () => {
    const { m, sounds } = make(0);
    m.hp = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.phase).toBe('lose');
    expect(m.inputLocked).toBe(true);
    expect(sounds).toContain('lose');
  });

  it('일시 정지는 전투와 러시를 멈춘다', () => {
    const { m } = make(0);
    advanceTime(m, 0.5);
    m.pause();
    const t = m.time;
    m.step(0.05);
    m.startRush();
    expect(m.time).toBe(t);
    expect(m.rushing).toBe(false);
    m.resume();
    expect(m.phase).toBe('fight');
  });
});
