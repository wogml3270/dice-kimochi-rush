import { describe, expect, it } from 'vitest';
import { DuelModel, ITEMS, RULES, STAGES, type Sound } from '../src/duel/model';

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

/** 러시로 적을 즉시 격파해 상점을 연다. */
function clearStage(m: DuelModel) {
  m.kimochi = RULES.maxKimochi;
  m.enemyHp = 3;
  m.startRush();
  m.mash();
}

describe('밀짚모자 해적단 스테이지 구성', () => {
  it('프랑키 → 상디 → 조로 → 루피 4단계다', () => {
    expect(STAGES.map(s => s.name)).toEqual(['프랑키', '상디', '조로', '루피']);
    expect(STAGES.map(s => s.id)).toEqual(['franky', 'sanji', 'zoro', 'luffy']);
    for (const stage of STAGES) {
      expect(stage.hp).toBeGreaterThan(0);
      expect(stage.patterns.length).toBeGreaterThanOrEqual(3);
      for (const p of stage.patterns) expect(p.hits.length).toBeGreaterThan(0);
      // 극장판 복장 반영: 스프라이트 접두사가 새 시트 이름과 맞는다
      expect(stage.sprite).toBe(stage.id);
    }
  });

  it('멤버마다 공격 박자가 뚜렷하게 다르다', () => {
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

describe('그란 테소로 상점 — 황금갑옷은 사 입는다', () => {
  it('스테이지 클리어 시 상점이 열리고 첫 상점엔 황금갑옷이 반드시 진열된다', () => {
    const { m } = make(0);
    m.hp = 50;
    clearStage(m);
    expect(m.phase).toBe('shop');
    expect(m.offers).toHaveLength(3);
    expect(m.offers[0].id).toBe('tesoro-armor');
    expect(m.gold).toBe(RULES.defeatGold + RULES.clearGold);
    expect(m.armorTier).toBe(0);
    expect(m.armored).toBe(false);
  });

  it('황금갑옷을 사면 골드가 줄고 즉시 착용된다', () => {
    const { m, sounds } = make(0);
    clearStage(m);
    const gold = m.gold;
    const price = m.offers[0].price;
    expect(m.buyOffer(0)).toBe(true);
    expect(m.gold).toBe(gold - price);
    expect(m.armorTier).toBe(1);
    expect(m.armored).toBe(true);
    expect(m.owned['tesoro-armor']).toBe(1);
    expect(m.offers[0].sold).toBe(true);
    expect(sounds).toContain('armor');
    // 같은 자리를 두 번 살 수 없다
    expect(m.buyOffer(0)).toBe(false);
  });

  it('황금갑옷은 다음 스테이지의 받는 피해를 줄인다', () => {
    const bare = make(0);
    const ba = openPattern(bare.m, 0);
    advanceElapsed(bare.m, ba.def.hits[0].at + 0.03);
    const bareLoss = RULES.playerHp - bare.m.hp;

    const armored = make(0);
    armored.m.owned['tesoro-armor'] = 1;
    const aa = openPattern(armored.m, 0);
    advanceElapsed(armored.m, aa.def.hits[0].at + 0.03);
    const armoredLoss = RULES.playerHp - armored.m.hp;
    expect(armoredLoss).toBe(Math.round(RULES.naked.heavy * 0.8));
    expect(armoredLoss).toBeLessThan(bareLoss);
  });

  it('골드가 모자라면 못 사고, 리롤은 골드를 먹는다', () => {
    const { m } = make(0);
    clearStage(m);
    m.gold = 0;
    expect(m.buyOffer(0)).toBe(false);
    expect(m.armorTier).toBe(0);
    m.gold = 20;
    const before = m.offers.map(o => o.id).join(',');
    expect(m.reroll()).toBe(true);
    expect(m.gold).toBe(20 - RULES.rerollPrice);
    expect(m.rerollPrice).toBe(RULES.rerollPrice + 2);
    expect(m.offers).toHaveLength(3);
    expect(m.offers.map(o => o.id).join(',')).not.toBe(before + ',');
  });

  it('갑옷을 보유하면 다음 상점에 상위 티어가 진열된다', () => {
    const { m } = make(0);
    clearStage(m);
    m.buyOffer(0);
    m.leaveShop();
    m.enemyHp = 1;
    clearStage(m);
    expect(m.phase).toBe('shop');
    expect(m.offers[0].id).toBe('tesoro-armor-2');
    m.gold = 100;
    expect(m.buyOffer(0)).toBe(true);
    expect(m.armorTier).toBe(2);
  });

  it('상점에서 다음 스테이지로 넘어가면 체력을 회복하고 전투가 시작된다', () => {
    const { m } = make(0);
    m.hp = 40;
    clearStage(m);
    expect(m.phase).toBe('shop');
    m.leaveShop();
    expect(m.phase).toBe('fight');
    expect(m.stageIndex).toBe(1);
    expect(m.enemyHp).toBe(STAGES[1].hp);
    expect(m.hp).toBe(Math.min(RULES.playerHp, 40 + RULES.nextStageHeal));
    expect(m.kimochi).toBe(0);
  });

  it('테소로의 보험을 사면 회복량이 늘어난다', () => {
    const { m } = make(0);
    clearStage(m);
    m.owned['tesoro-insurance'] = 1;
    m.hp = 40;
    m.leaveShop();
    expect(m.hp).toBe(Math.min(RULES.playerHp, 40 + RULES.nextStageHeal + 20));
  });

  it('상점 아이템 풀에는 변태 패시브가 6종 이상 있다', () => {
    const passives = ITEMS.filter(i => !i.armor);
    expect(passives.length).toBeGreaterThanOrEqual(6);
    for (const item of ITEMS) {
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.desc.length).toBeGreaterThan(0);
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
});

describe('기모찌 100% 황금도끼 러시', () => {
  it('100% 미만이면 발동할 수 없다', () => {
    const { m } = make(0);
    m.kimochi = 99;
    expect(m.startRush()).toBe(false);
    expect(m.rushing).toBe(false);
  });

  it('발동하면 예고 중인 공격을 끊고 기모찌를 0으로 쓴다', () => {
    const { m, sounds } = make(0);
    openPattern(m, 0);
    m.kimochi = RULES.maxKimochi;
    expect(m.startRush()).toBe(true);
    expect(m.activeAttack).toBe(null);
    expect(m.kimochi).toBe(0);
    expect(m.kimochiDisplay).toBe(100);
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

  it('황금갑옷 완전체는 러시 피해를 25% 올린다', () => {
    const { m } = make(0);
    m.owned['tesoro-armor'] = 1;
    m.owned['tesoro-armor-2'] = 1;
    m.owned['tesoro-armor-3'] = 1;
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    const hp = m.enemyHp;
    m.mash();
    expect(hp - m.enemyHp).toBe(Math.round(RULES.rushBaseDamage * 1.25));
  });

  it('러시가 끝나면 마무리 일격이 들어가고 기모찌가 0으로 돌아온다', () => {
    const { m, sounds } = make(0);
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
  });
});

describe('진행과 종료', () => {
  it('시간만 보내서는 스테이지가 클리어되지 않는다', () => {
    const { m } = make(0);
    for (let i = 0; i < 60 * 30; i++) {
      m.hp = RULES.playerHp;
      m.step(1 / 60);
    }
    expect(m.phase).toBe('fight');
    expect(m.enemyHp).toBe(STAGES[0].hp);
  });

  it('4단계를 모두 격파하면 WIN', () => {
    const { m } = make(0);
    for (let i = 0; i < STAGES.length; i++) {
      m.enemyHp = 1;
      clearStage(m);
      if (i < STAGES.length - 1) {
        expect(m.phase).toBe('shop');
        m.gold = 0;
        m.leaveShop();
      }
    }
    expect(m.phase).toBe('win');
    m.start();
    expect(m.phase).toBe('fight');
    expect(m.armorTier).toBe(0);
    expect(m.stats.rushes).toBe(0);
  });

  it('체력이 0이 되면 KO', () => {
    const { m, sounds } = make(0);
    m.hp = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.phase).toBe('lose');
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
