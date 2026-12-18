import { describe, expect, it } from 'vitest';
import { DuelModel, RULES, STAGES, type MetaEvent, type Sound } from '../src/duel/model';
import {
  MAX_UPGRADE_LEVEL,
  META_KEY,
  UPGRADES,
  applyMetaEvent,
  buyUpgrade,
  clearMeta,
  defaultMeta,
  loadMeta,
  normalizeMeta,
  perksFromMeta,
  resetUpgrades,
  saveMeta,
  selectPreviewArmor,
  totalUpgradeSpent,
  upgradeCost,
  type MetaState,
} from '../src/duel/meta';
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

describe('로비 영구 강화 6종 — 정의와 비용', () => {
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
    expect(descs[5]).toContain('테소로 칩 보너스 +15%');
    for (const def of UPGRADES) {
      expect(def.costs).toHaveLength(MAX_UPGRADE_LEVEL);
      expect(upgradeCost(def.id, 4)).toBe(def.costs[4]);
      expect(upgradeCost(def.id, 5)).toBeNull();
    }
  });

  it('구매하면 칩이 차감되고 레벨이 오르며, 칩이 모자라거나 최고 레벨이면 거절한다', () => {
    const meta: MetaState = { ...defaultMeta(), chips: 100 };
    const cost1 = upgradeCost('vitality', 0)!;
    const after1 = buyUpgrade(meta, 'vitality');
    expect(after1).not.toBe(meta);
    expect(after1.upgrades.vitality).toBe(1);
    expect(after1.chips).toBe(100 - cost1);

    let cur = after1;
    for (let lv = 1; lv < MAX_UPGRADE_LEVEL; lv++) {
      const cost = upgradeCost('vitality', lv)!;
      const next = buyUpgrade(cur, 'vitality');
      expect(next.upgrades.vitality).toBe(lv + 1);
      expect(next.chips).toBe(cur.chips - cost);
      cur = next;
    }
    expect(cur.upgrades.vitality).toBe(5);
    expect(buyUpgrade(cur, 'vitality')).toBe(cur); // MAX

    const poor = { ...defaultMeta(), chips: 0 };
    expect(buyUpgrade(poor, 'vitality')).toBe(poor);
  });

  it('무료 초기화는 쓴 칩을 전액 환불하고 모든 레벨을 0으로 되돌린다', () => {
    let meta: MetaState = { ...defaultMeta(), chips: 500 };
    meta = buyUpgrade(meta, 'vitality');
    meta = buyUpgrade(meta, 'vitality');
    meta = buyUpgrade(meta, 'pervert');
    meta = buyUpgrade(meta, 'gambler');
    const spent = totalUpgradeSpent(meta);
    expect(spent).toBeGreaterThan(0);
    const chipsBefore = meta.chips;

    const reset = resetUpgrades(meta);
    expect(reset.chips).toBe(chipsBefore + spent);
    expect(reset.chips).toBe(500);
    for (const def of UPGRADES) expect(reset.upgrades[def.id]).toBe(0);
    expect(totalUpgradeSpent(reset)).toBe(0);

    // 다시 초기화해도 환불액이 없으므로 변화 없음
    expect(resetUpgrades(reset)).toBe(reset);
  });

  it('영구 강화 레벨이 실제 DuelModel 보너스 수치로 변환된다', () => {
    const meta: MetaState = {
      ...defaultMeta(),
      upgrades: { vitality: 2, pervert: 3, haki: 1, seed: 2, axe: 4, gambler: 5 },
    };
    const perks = perksFromMeta(meta);
    expect(perks.bonusHp).toBe(30);
    expect(perks.kimochiGainMult).toBeCloseTo(1.3, 5);
    expect(perks.hakiRegenMult).toBeCloseTo(1.12, 5);
    expect(perks.startGold).toBe(16);
    expect(perks.rushBaseMult).toBeCloseTo(1.4, 5);
    expect(perks.chipBonusMult).toBeCloseTo(1.75, 5);
  });
});

describe('localStorage 영구 저장 — 저장 · 불러오기 · 초기화', () => {
  it('메타 상태를 JSON 으로 저장하고 그대로 불러온다', () => {
    const storage = memStorage();
    let meta = { ...defaultMeta(), chips: 42, chipsEarnedTotal: 77 };
    meta = buyUpgrade(meta, 'vitality');
    meta = applyMetaEvent(meta, { type: 'meet', enemy: 'franky', stage: 1 });
    meta = applyMetaEvent(meta, { type: 'runEnd', result: 'win', stage: 4, runDefeats: 4 });
    meta = { ...meta, settings: { ...meta.settings, sfxVolume: 0.5, screenShake: false } };

    saveMeta(meta, storage);
    expect(storage.getItem(META_KEY)).toContain('"chips"');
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
    saveMeta({ ...defaultMeta(), chips: 50, cleared: true }, storage);
    const fresh = clearMeta(storage);
    expect(storage.getItem(META_KEY)).toBeNull();
    expect(fresh).toEqual(defaultMeta());
    expect(clearMeta(null)).toEqual(defaultMeta());
  });

  it('잘못된 타입·범위의 값은 안전한 기본값으로 정규화한다', () => {
    const meta = normalizeMeta({
      chips: -5,
      upgrades: { vitality: 99, seed: 'x' },
      best: { stage: 'a', defeats: 10 },
      collection: { metEnemies: ['franky', 3, 'franky'], unlockedArmor: 9 },
      previewArmor: 3,
      settings: { sfxVolume: 5, voiceVolume: -1, screenShake: false, damageNumbers: 'no' },
    });
    expect(meta.chips).toBe(0);
    expect(meta.upgrades.vitality).toBe(5);
    expect(meta.upgrades.seed).toBe(0);
    expect(meta.best).toEqual({ stage: 0, defeats: 4 });
    expect(meta.collection.metEnemies).toEqual(['franky']);
    expect(meta.collection.unlockedArmor).toBe(3);
    expect(meta.previewArmor).toBe(3);
    expect(meta.settings).toEqual({ sfxVolume: 1, voiceVolume: 0, screenShake: false, damageNumbers: true });
  });
});

describe('도감 해금 · 최고 기록 — DuelModel 이벤트 반영', () => {
  it('만남/격파/아이템/갑옷/런 종료 이벤트가 도감과 최고 기록을 갱신한다', () => {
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

    meta = applyMetaEvent(meta, { type: 'armor', tier: 2 });
    expect(meta.collection.unlockedArmor).toBe(2);

    meta = applyMetaEvent(meta, { type: 'chips', amount: 9, reason: 'defeat' });
    expect(meta.chips).toBe(9);
    expect(meta.chipsEarnedTotal).toBe(9);

    meta = applyMetaEvent(meta, { type: 'runEnd', result: 'win', stage: 4, runDefeats: 4 });
    expect(meta.cleared).toBe(true);
    expect(meta.best).toEqual({ stage: 4, defeats: 4 });
  });

  it('황금갑옷 미리 입기는 해금한 티어 안에서만 선택된다', () => {
    let meta = defaultMeta();
    expect(selectPreviewArmor(meta, 2).previewArmor).toBe(0); // 아직 미해금
    meta = applyMetaEvent(meta, { type: 'armor', tier: 2 });
    expect(selectPreviewArmor(meta, 3).previewArmor).toBe(2);
    expect(selectPreviewArmor(meta, 2).previewArmor).toBe(2);
    expect(selectPreviewArmor(meta, 1).previewArmor).toBe(1);
    expect(selectPreviewArmor(meta, -1).previewArmor).toBe(0);
  });

  it('런 시작 → 상점 구매(갑옷·아이템) → 다음 스테이지 이벤트가 실제 모델에서 흘러나온다', () => {
    let meta = defaultMeta();
    const { m, events } = make(meta);
    m.setPerks(perksFromMeta(meta));
    expect(events[0]).toEqual({ type: 'meet', enemy: 'franky', stage: 1 });

    openShop(m);
    m.gold = 200;
    expect(m.buyArmor()).toBe(true);
    const offer = m.offers[0];
    expect(m.buyOffer(0)).toBe(true);

    for (const ev of events) meta = applyMetaEvent(meta, ev);
    expect(meta.collection.metEnemies).toContain('franky');
    expect(meta.collection.defeatedEnemies).toContain('franky');
    expect(meta.collection.unlockedArmor).toBe(1);
    expect(meta.collection.unlockedItems).toContain(offer.id);
    expect(meta.best).toEqual({ stage: 1, defeats: 1 });
    expect(meta.chips).toBe(6); // 격파 4 + 클리어 2
    expect(m.chipsEarned).toBe(6);
  });

  it('패배하면 도달 스테이지에 따른 런 종료 칩과 runEnd(lose) 이벤트가 나온다', () => {
    const { m, events } = make();
    m.hp = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.phase).toBe('lose');
    expect(events).toContainEqual({ type: 'runEnd', result: 'lose', stage: 1, runDefeats: 0 });
    expect(events.filter(e => e.type === 'chips').map(e => e.amount)).toEqual([1]);
    expect(m.chipsEarned).toBe(1);
  });

  it('4스테이지 클리어(runEnd win)는 클리어 보너스 칩을 주고 cleared 를 세운다', () => {
    let meta = defaultMeta();
    const { m, events } = make(undefined, 3);
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 3;
    m.startRush();
    m.mash();
    expect(m.phase).toBe('win');
    expect(events).toContainEqual({ type: 'runEnd', result: 'win', stage: 4, runDefeats: 1 });
    const chips = events.filter(e => e.type === 'chips').map(e => e.amount);
    expect(chips).toEqual([4, 2, 10]);
    for (const ev of events) meta = applyMetaEvent(meta, ev);
    expect(meta.cleared).toBe(true);
    expect(meta.best).toEqual({ stage: 4, defeats: 1 });
    expect(meta.chips).toBe(16);
  });
});

describe('영구 강화·설정이 실제 런(DuelModel)에 적용된다', () => {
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

  it('도박사의 촉: 획득 테소로 칩 보너스 +15%/레벨', () => {
    const { m, events } = make(meta);
    openShop(m);
    const chips = events.filter(e => e.type === 'chips').map(e => e.amount);
    // 격파 4 × 1.3 = 5.2 → 5, 클리어 2 × 1.3 = 2.6 → 3
    expect(chips).toEqual([5, 3]);
    expect(m.chipsEarned).toBe(8);
  });

  it('기본값(강화 0)이면 기존 수치가 그대로다', () => {
    const { m } = make(defaultMeta());
    expect(m.maxHp).toBe(RULES.playerHp);
    expect(m.gold).toBe(0);
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(m.kimochi).toBe(21);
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

describe('DuelSound — 효과음·아저씨 보이스 음량 개별 조절', () => {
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
});
