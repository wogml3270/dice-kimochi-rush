import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ARMOR_PART_IDS,
  DuelModel,
  GOLD_REWARDS,
  RULES,
  SPOT,
  WORLD,
  computeArmorStats,
  reductionPct,
  type ArmorPartId,
  type Sound,
} from '../src/duel/model';
import {
  ARMOR_DUPLICATE_GOLD,
  defaultMeta,
  drawArmorPart,
  equipPart,
  lockPart,
  unlockAllArmorParts,
  type MetaState,
} from '../src/duel/meta';
import { ARMOR_OVERLAY_SHEETS, drawDuel, drawLobby, type Art } from '../src/duel/render';

function make(parts: ArmorPartId[] = [], stageIndex = 0) {
  const sounds: Sound[] = [];
  const m = new DuelModel(cue => sounds.push(cue), () => 0.99);
  m.setPerks({ armorParts: parts });
  if (stageIndex === 0) m.start();
  else m.startAt(stageIndex);
  m.nextAttackAt = 1e9;
  return { m, sounds };
}

function openPattern(m: DuelModel, index = 0) {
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

function advanceTime(m: DuelModel, target: number) {
  let guard = 0;
  while (m.phase === 'fight' && m.time < target - 1e-9 && guard++ < 60000) {
    m.step(Math.min(1 / 240, target - m.time));
  }
}

function finishRush(m: DuelModel) {
  let guard = 0;
  while (m.rushing && guard++ < 400) {
    m.mash();
    m.step(0.08);
  }
}

function mockCtx() {
  const calls: string[] = [];
  const gradient = { addColorStop: () => {} };
  const target: Record<string, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    measureText: () => ({ width: 12 }),
  };
  const methods = [
    'save',
    'restore',
    'translate',
    'rotate',
    'scale',
    'setTransform',
    'beginPath',
    'closePath',
    'moveTo',
    'lineTo',
    'arc',
    'ellipse',
    'arcTo',
    'rect',
    'fill',
    'stroke',
    'clip',
    'fillRect',
    'strokeRect',
    'setLineDash',
    'drawImage',
    'fillText',
    'strokeText',
    'quadraticCurveTo',
    'bezierCurveTo',
    'clearRect',
  ];
  for (const name of methods) {
    target[name] = (...args: unknown[]) => calls.push(name + ':' + args.length);
  }
  return { ctx: new Proxy(target, { get: (t, p) => t[p as string], set: (t, p, v) => ((t[p as string] = v), true) }) as unknown as CanvasRenderingContext2D, calls };
}

function art(): Art {
  const img = { complete: true, naturalWidth: 1024, naturalHeight: 1024 } as unknown as HTMLImageElement;
  const names = [
    'dice-base-idle', 'dice-base-hit', 'dice-base-parry', 'dice-base-taunt', 'dice-base-rush', 'dice-base-ko',
    ...ARMOR_OVERLAY_SHEETS,
    'franky-idle', 'franky-attack', 'franky-hurt', 'sanji-idle', 'sanji-attack', 'sanji-hurt',
    'zoro-idle', 'zoro-attack', 'zoro-hurt', 'luffy-idle', 'luffy-attack', 'luffy-hurt',
  ];
  return Object.fromEntries(names.map(n => [n, img])) as Art;
}

describe('① 와이드 전투 UI·맵 비율 (860×440)', () => {
  it('논리 좌표계가 1:1 정사각형(480×480)에서 와이드(860×440)로 확장됐다', () => {
    expect(WORLD).toEqual({ w: 860, h: 440 });
    expect(WORLD.w / WORLD.h).toBeGreaterThan(1.9);
    expect(WORLD.w).toBeGreaterThan(480);
    // 두 사람이 넓은 무대 위에 좌우로 떨어져 대치한다
    expect(SPOT.dice.x).toBeLessThan(SPOT.enemy.x);
    expect(SPOT.enemy.x - SPOT.dice.x).toBeGreaterThan(300);
    expect(SPOT.dice.y).toBeGreaterThan(WORLD.h * 0.8);
    expect(SPOT.enemy.y).toBeGreaterThan(WORLD.h * 0.8);
  });

  it('와이드 캔버스(860×440, 2배 DPR)에서 전투·로비를 예외 없이 그린다', () => {
    const { m } = make();
    for (const [w, h] of [[860, 440], [1720, 880], [370, 189]] as const) {
      const { ctx, calls } = mockCtx();
      expect(() => drawDuel(ctx, m, art(), w, h, false)).not.toThrow();
      expect(calls).toContain('drawImage:9');
      expect(calls).toContain('setTransform:6');
    }
    const { ctx } = mockCtx();
    expect(() => drawLobby(ctx, art(), { parts: [], clock: 1, reduced: false }, 860, 680)).not.toThrow();
  });

  it('전투 화면 소스에 무대 바로 위 좌우 HUD(다이스 / 적)가 있다', () => {
    const src = readFileSync(join(process.cwd(), 'src/duel/Duel.tsx'), 'utf8');
    expect(src).toContain('du-hud__card--player');
    expect(src).toContain('du-hud__card--enemy');
    expect(src).toContain('다음 공격');
    // 기존 좌측 좁은 레일 카드 제거
    expect(src).not.toContain('du-rail--player');
  });
});

describe('② 맨몸이면 황금도끼 금지 — 아이언 피스트 / 갑옷 착용 시에만 황금도끼 러시', () => {
  it('맨몸(0부위)은 아이언 피스트 러시 — 도끼 스프라이트·도끼 참격 VFX·黄金の斧 보이스가 없다', () => {
    const { m, sounds } = make([]);
    expect(m.armored).toBe(false);
    expect(m.hasGoldenAxe).toBe(false);
    m.kimochi = RULES.maxKimochi;
    expect(m.hint().text).toBe('아이언 피스트!');
    expect(m.startRush()).toBe(true);
    expect(m.rushStyle).toBe('fist');
    expect(sounds).toContain('fistRushStart');
    expect(sounds).not.toContain('rushStart');
    // 시작 팝업·버스트에 황금도끼 연출이 없다
    expect(m.popups.some(p => p.text.includes('아이언 피스트'))).toBe(true);
    expect(m.popups.some(p => p.text.includes('주사위 박치기 피니시'))).toBe(true);
    expect(m.popups.some(p => /황금도끼|黄金の斧/.test(p.text))).toBe(false);
    expect(m.bursts.some(b => b.kind === 'gold' || b.kind === 'axe')).toBe(false);
    expect(m.bursts.some(b => b.kind === 'fist')).toBe(true);
    expect(m.hint().text).toBe('연타!! 주사위 박치기!');

    // 연타 — 주먹 타격음·주먹 버스트만
    m.enemyHp = 5000;
    m.mash();
    expect(sounds).toContain('fistHit');
    expect(sounds).not.toContain('axeHit');
    expect(m.bursts.some(b => b.kind === 'axe')).toBe(false);
    expect(m.bursts.some(b => b.kind === 'fist')).toBe(true);

    // 마무리 — 주사위 박치기 피니시 (금빛 X자 참격 버스트 아님)
    advanceTime(m, m.rushAt + m.rushDuration + 0.2);
    expect(m.rushing).toBe(false);
    expect(sounds).toContain('fistFinisher');
    expect(sounds).not.toContain('axeFinisher');
    expect(m.bursts.some(b => b.kind === 'headbutt')).toBe(true);
    expect(m.bursts.some(b => b.kind === 'finisher')).toBe(false);
    expect(m.bursts.some(b => b.kind === 'gold')).toBe(false);
    expect(m.popups.some(p => p.text.includes('황금도끼'))).toBe(false);
    expect(m.log.some(l => l.text.includes('주사위 박치기'))).toBe(true);
    expect(m.log.some(l => l.text.includes('황금도끼'))).toBe(false);

    // 소스의 startRush 도 맨몸이면 fistRushStart 분기를 탄다
    const src = readFileSync(join(process.cwd(), 'src/duel/model.ts'), 'utf8');
    expect(src).toContain("this.sound('fistRushStart')");
    expect(src).toContain("const useAxe = this.hasGoldenAxe;");
    expect(src).toContain("this.rushStyle = useAxe ? 'axe' : 'fist';");
  });

  it('황금갑옷은 무기를 해금하지 않고 구매한 도끼만 러시를 바꾼다', () => {
    for (const part of ARMOR_PART_IDS) {
      const { m, sounds } = make([part]);
      expect(m.hasGoldenAxe).toBe(false);
      m.owned['golden-axe'] = 1;
      expect(m.hasGoldenAxe).toBe(true);
      m.kimochi = RULES.maxKimochi;
      expect(m.hint().text).toBe('황금도끼 러시!');
      expect(m.startRush()).toBe(true);
      expect(m.rushStyle).toBe('axe');
      expect(sounds).toContain('rushStart');
      expect(sounds).not.toContain('fistRushStart');
      expect(m.popups.some(p => p.text.includes('황금도끼 러시'))).toBe(true);
      expect(m.bursts.some(b => b.kind === 'gold')).toBe(true);
    }
  });

  it('새 런을 시작하면 무기가 초기화된다', () => {
    const { m } = make([]);
    m.owned['golden-axe'] = 1;
    m.enemyHp = 100000; // DKR-05 수정 후 고속 연타 피해가 커져 적이 죽기 전에 러시를 끝내기 위함
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    expect(m.rushStyle).toBe('axe');
    finishRush(m);
    m.start();
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    expect(m.rushStyle).toBe('fist');
  });
});

describe('⑥ 황금갑옷 4부위 세분화 · 뽑기 · 영구 저장', () => {
  it('4부위 효과가 요구 수치와 정확히 일치한다', () => {
    const p = computeArmorStats(['pauldron']);
    expect(reductionPct(p.damageTakenMult)).toBe(10);
    expect(reductionPct(p.tauntCooldownMult)).toBe(10);
    const c = computeArmorStats(['cuirass']);
    expect(reductionPct(c.damageTakenMult)).toBe(15);
    expect(c.maxHpBonus).toBe(25);
    const g = computeArmorStats(['gauntlet']);
    expect(Math.round((g.kimochiGainMult - 1) * 100)).toBe(15);
    expect(Math.round((g.rushDamageMult - 1) * 100)).toBe(20);
    const l = computeArmorStats(['greaves']);
    expect(reductionPct(l.hakiCostMult)).toBe(15);
    expect(l.nakedGoldBonus).toBe(2);
  });

  it('4부위 전부 장착 시 실전 수치가 모두 반영된다', () => {
    const { m } = make([...ARMOR_PART_IDS]);
    expect(m.maxHp).toBe(RULES.playerHp + 25);
    expect(m.hasGoldenAxe).toBe(false);
    // 받는 피해 13 × 0.9 × 0.85 = 9.945 → 10
    const a = openPattern(m, 0);
    const before = m.hp;
    advanceElapsed(m, a.def.hits[0].at + 0.03);
    expect(before - m.hp).toBe(Math.round(13 * 0.9 * 0.85));
    // 기모찌 14 × 1.5 × 1.15 = 24.15 → 24
    expect(m.kimochi).toBe(Math.round(14 * 1.5 * 1.15));
    // 맨몸 피격 골드 3 + 2 = 5
    expect(m.gold).toBe(RULES.nakedGold + 2);
    // 패기 소모 8 × 0.85 = 6.8
    const { m: m2 } = make([...ARMOR_PART_IDS]);
    m2.pressGuard();
    expect(m2.haki).toBeCloseTo(100 - RULES.guardPressCost * 0.85, 5);
    // 도발 쿨다운 3.2 × 0.9
    const { m: m3 } = make([...ARMOR_PART_IDS]);
    advanceTime(m3, 0.1);
    m3.taunt();
    expect(m3.tauntCooldownUntil - m3.time).toBeCloseTo(RULES.tauntCooldown * 0.9, 5);
    // 러시 피해 3 × 1.2 = 3.6 → 4
    const { m: m4 } = make([...ARMOR_PART_IDS]);
    m4.enemyHp = 500;
    m4.kimochi = RULES.maxKimochi;
    m4.startRush();
    m4.mash();
    expect(500 - m4.enemyHp).toBe(Math.round(RULES.rushBaseDamage * 1.2));
  });

  it('전 스테이지 클리어 뽑기: 미보유 우선 → 4부위 완성 후 중복 골드 보상, 해금 부위는 영구 보관', () => {
    let meta: MetaState = defaultMeta();
    const got: ArmorPartId[] = [];
    // 4번 뽑으면 중복 없이 4부위를 모두 모은다
    for (let i = 0; i < 4; i++) {
      const res = drawArmorPart(meta, () => i * 0.21);
      expect(res.duplicate).toBe(false);
      expect(res.partId).not.toBeNull();
      got.push(res.partId!);
      meta = res.meta;
    }
    expect([...got].sort()).toEqual([...ARMOR_PART_IDS].sort());
    expect(meta.collection.armorParts).toEqual(ARMOR_PART_IDS);
    // 5번째는 중복 → 골드 보상
    const dup = drawArmorPart(meta, () => 0.5);
    expect(dup.duplicate).toBe(true);
    expect(dup.partId).toBeNull();
    expect(dup.goldReward).toBe(ARMOR_DUPLICATE_GOLD);
    expect(dup.meta.gold).toBe(meta.gold + ARMOR_DUPLICATE_GOLD);
  });

  it('뽑기로 얻은 부위는 인벤토리에서 장착·해제되고 잠그면 장착에서 빠진다', () => {
    let meta = defaultMeta();
    meta = drawArmorPart(meta, () => 0.8).meta; // greaves (4부위 중 4번째)
    expect(meta.collection.armorParts).toEqual(['greaves']);
    expect(meta.equippedParts).toEqual([]);
    meta = equipPart(meta, 'greaves');
    expect(meta.equippedParts).toEqual(['greaves']);
    expect(equipPart(meta, 'cuirass')).toBe(meta); // 미해금
    meta = lockPart(meta, 'greaves');
    expect(meta.collection.armorParts).toEqual([]);
    expect(meta.equippedParts).toEqual([]);
    meta = unlockAllArmorParts(meta);
    expect(meta.collection.armorParts).toEqual(ARMOR_PART_IDS);
  });
});

describe('⑦ 재화 단위 통일 — 테소로 칩 → 골드 (GOLD / G)', () => {
  it('런 보상 상수·모델 필드·메타 필드가 모두 골드로 통일됐다', () => {
    expect(GOLD_REWARDS).toEqual({ defeat: 4, clear: 2, runEndLoseBase: 1, runEndLosePerStage: 2, runEndWin: 10 });
    const { m, sounds } = make();
    expect(m.goldEarned).toBe(0);
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 3;
    m.startRush();
    m.mash();
    expect(m.phase).toBe('shop');
    expect(m.goldEarned).toBe(GOLD_REWARDS.defeat + GOLD_REWARDS.clear);
    expect((m as unknown as Record<string, unknown>).chipsEarned).toBeUndefined();
    expect(sounds).toContain('stageClear');
    const meta = defaultMeta();
    expect(meta.gold).toBe(0);
    expect(meta.goldEarnedTotal).toBe(0);
    expect((meta as unknown as Record<string, unknown>).chips).toBeUndefined();
  });

  it('src 어디에도 옛 표기(테소로 칩 / ? 가이드)가 남아 있지 않다', () => {
    const dir = join(process.cwd(), 'src/duel');
    const files = readdirSync(dir).filter(f => /\.(ts|tsx|css)$/.test(f));
    for (const f of files) {
      const text = readFileSync(join(dir, f), 'utf8');
      expect(text, f).not.toContain('테소로 칩');
      expect(text, f).not.toContain('? 가이드');
      expect(text, f).not.toContain('"chips"');
      // 구버전 세이브 이전 코드(meta.ts)에만 옛 필드 이름이 남는다
      if (f !== 'meta.ts') expect(text, f).not.toContain('chipsEarned');
    }
  });
});

describe('③ 설정 슬라이더 미리듣기 연결', () => {
  it('설정 패널은 효과음·아저씨 보이스 슬라이더에 150ms 디바운스 미리듣기를 연결한다', () => {
    const lobby = readFileSync(join(process.cwd(), 'src/duel/Lobby.tsx'), 'utf8');
    expect(lobby).toContain("createSliderPreview(() => previewRef.current?.('voice'), 150)");
    expect(lobby).toContain("createSliderPreview(() => previewRef.current?.('sfx'), 150)");
    expect(lobby).toContain('previews.current?.voice.trigger()');
    expect(lobby).toContain('previews.current?.sfx.trigger()');
    const duel = readFileSync(join(process.cwd(), 'src/duel/Duel.tsx'), 'utf8');
    expect(duel).toContain('sound.previewVoice()');
    expect(duel).toContain('sound.previewSfx()');
    const sound = readFileSync(join(process.cwd(), 'src/duel/sound.ts'), 'utf8');
    // kimochi-1 = index 0
    expect(sound).toContain('previewVoiceIndex(index = 0)');
    expect(sound).toContain('previewVoice() {\n    this.previewVoiceIndex(0);');
  });
});

describe('④⑤ 로비 워딩 · 인벤토리 · 도감 분리 · 설정 버튼 단일화', () => {
  const lobby = readFileSync(join(process.cwd(), 'src/duel/Lobby.tsx'), 'utf8');
  const nav = lobby.slice(lobby.indexOf('<nav'), lobby.indexOf('</nav>'));

  it('하단 내비게이션은 게임 시작·영구 강화·인벤토리 3탭이고 설정 탭이 없다', () => {
    expect(nav).toContain('게임 시작');
    expect(nav).toContain('영구 강화');
    expect(nav).toContain('인벤토리');
    expect(nav).not.toContain('출격');
    expect(nav).not.toContain('설정');
    expect(nav).not.toContain('도감');
    expect((nav.match(/<button/g) ?? []).length).toBe(3);
  });

  it('상단 헤더에 도감·가이드·DEV·설정 버튼이 각각 하나씩 있다', () => {
    const headStart = lobby.indexOf('className="lobby__head"');
  const head = lobby.slice(headStart, lobby.indexOf('</header>', headStart));
    for (const label of ['📖 도감', '가이드', '🛠️ DEV', '⚙️']) {
      expect(head.split(label).length - 1, label).toBe(1);
    }
    expect(head).not.toContain('? 가이드');
  });

  it('인벤토리는 가운데 다이스 쇼케이스 + 좌우 부위 슬롯 + 합산 스탯으로 구성된다', () => {
    expect(lobby).toContain('inv__col--left');
    expect(lobby).toContain('inv__col--right');
    expect(lobby).toContain('inv__showcase');
    expect(lobby).toContain('합산 스탯');
    expect(lobby).toContain("filter(p => p.id === 'pauldron' || p.id === 'cuirass')");
    expect(lobby).toContain("filter(p => p.id === 'gauntlet' || p.id === 'greaves')");
    expect(lobby).toContain('onTogglePart(part.id)');
  });

  it('가이드 모달 제목은 물음표 없는 "가이드"다', () => {
    const guide = readFileSync(join(process.cwd(), 'src/duel/GuideModal.tsx'), 'utf8');
    expect(guide).toContain('<h2 id="du-guide-title">가이드</h2>');
    expect(guide).not.toContain('? 가이드');
  });
});

describe('⑧ 개발자 테스트 기능 (?dev=1 / DEV 버튼)', () => {
  it('Duel 은 ?dev=1 또는 DEV 버튼으로 개발자 테스트를 열고 모든 항목을 제공한다', () => {
    const duel = readFileSync(join(process.cwd(), 'src/duel/Duel.tsx'), 'utf8');
    expect(duel).toContain("has('dev')");
    expect(duel).toContain('<DevPanel');
    const dev = readFileSync(join(process.cwd(), 'src/duel/DevPanel.tsx'), 'utf8');
    for (const label of [
      '골드 +10,000G',
      '골드 0으로',
      '전 부위 해금',
      '클리어 뽑기 모달 즉시 테스트',
      '상점',
      '승리 화면',
      '패배 화면',
      '기모찌 100%',
      'HP 1',
      '적 HP 1 (원탭 클리어)',
      '무적 토글',
      '보이스 1',
      '주요 효과음',
      '영구 강화 풀업',
      '무한 모드 해금',
      '세이브 초기화',
      '로비로',
    ]) {
      expect(dev, label).toContain(label);
    }
    expect(dev).toContain('STAGES.map((s, i) =>');
    expect(dev).toContain('{i + 1} {s.name}');
  });

  it('모델 DEV 점프·치트: 상점 · 승리 · 패배 · 골드 설정 · 무적', () => {
    const { m } = make();
    m.devSetGold(1234);
    expect(m.gold).toBe(1234);

    // 무적 — 피해 0, 기모찌는 그대로 획득
    const { m: inv } = make();
    inv.setInvincible(true);
    const a = openPattern(inv, 0);
    const hpBefore = inv.hp;
    advanceElapsed(inv, a.def.hits[0].at + 0.03);
    expect(inv.hp).toBe(hpBefore);
    expect(inv.kimochi).toBeGreaterThan(0);
    expect(inv.invincible).toBe(true);
    inv.setInvincible(false);

    // 상점 점프
    const { m: s } = make();
    s.devOpenShop(0);
    expect(s.phase).toBe('shop');
    expect(s.inputLocked).toBe(false);
    expect(s.offers).toHaveLength(3);

    // 승리 화면 점프 — 실제 격파 경로를 타서 runEnd(win) 이벤트가 나온다
    const { m: w, sounds: ws } = make(undefined, 0);
    const events: string[] = [];
    w.onMetaEvent = ev => events.push(ev.type === 'runEnd' ? ev.type + ':' + ev.result : ev.type);
    w.devJumpWin();
    expect(w.phase).toBe('win');
    expect(events).toContain('runEnd:win');
    expect(w.goldEarned).toBeGreaterThanOrEqual(16);
    expect(ws).toContain('win');

    // 패배 화면 점프
    const { m: l } = make();
    l.devJumpLose();
    expect(l.phase).toBe('lose');
    expect(l.hp).toBe(0);
  });

  it('DEV 패널을 소스에서 확인: 황금갑옷 개별 해금·장착·해제와 사운드 1~4 재생', () => {
    const dev = readFileSync(join(process.cwd(), 'src/duel/DevPanel.tsx'), 'utf8');
    expect(dev).toContain('unlockPart');
    expect(dev).toContain('lockPart');
    expect(dev).toContain('toggleEquippedPart');
    expect(dev).toContain('sound.previewVoiceIndex(i)');
    expect(dev).toContain('sound.previewCue(cue)');
    expect(dev).toContain('[0, 1, 2, 3].map');
    const sound = readFileSync(join(process.cwd(), 'src/duel/sound.ts'), 'utf8');
    expect(sound).toContain("case 'fistRushStart'");
    expect(sound).toContain("case 'fistFinisher'");
  });
});
