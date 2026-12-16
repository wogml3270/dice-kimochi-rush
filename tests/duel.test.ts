import { describe, expect, it } from 'vitest';
import { DuelModel, RULES, STAGES, WEIGHTS, type Sound } from '../src/duel/model';

function make(stageIndex = 0) {
  const sounds: Sound[] = [];
  const m = new DuelModel(cue => sounds.push(cue));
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

describe('밀짚모자 해적단 스테이지 구성', () => {
  it('프랑키 → 상디 → 조로 → 루피 4단계다', () => {
    expect(STAGES.map(s => s.name)).toEqual(['프랑키', '상디', '조로', '루피']);
    expect(STAGES.map(s => s.id)).toEqual(['franky', 'sanji', 'zoro', 'luffy']);
    expect(new Set(STAGES.map(s => s.id)).size).toBe(4);
    for (const stage of STAGES) {
      expect(stage.hp).toBeGreaterThan(0);
      expect(stage.patterns.length).toBeGreaterThanOrEqual(3);
      expect(stage.sprite.length).toBeGreaterThan(0);
      // 각 공격은 최소 한 번은 때린다
      for (const p of stage.patterns) expect(p.hits.length).toBeGreaterThan(0);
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
    // 상디는 빠른 연속 발차기, 루피는 개틀링 연타
    expect(minGap('sanji')).toBeLessThan(0.4);
    expect(minGap('luffy')).toBeLessThanOrEqual(0.2);
    expect(maxHits('luffy')).toBeGreaterThanOrEqual(6);
    // 조로는 멈칫하는 엇박이 있다 (0.6초 이상 벌어지는 구간)
    const zoro = STAGES.find(s => s.id === 'zoro')!;
    const zoroGaps = zoro.patterns.flatMap(p => p.hits.slice(1).map((h, i) => h.at - p.hits[i].at));
    expect(Math.max(...zoroGaps)).toBeGreaterThanOrEqual(0.6);
    // 프랑키는 묵직하고 느리다
    expect(minGap('franky')).toBeGreaterThan(0.4);
    expect(maxHits('franky')).toBeLessThanOrEqual(2);
  });

  it('이동·회피·평타가 모델에서 사라졌다', () => {
    const { m } = make(0);
    const raw = m as unknown as Record<string, unknown>;
    expect(raw.move).toBeUndefined();
    expect(raw.dash).toBeUndefined();
    expect(raw.attack).toBeUndefined();
    expect(raw.special).toBeUndefined();
    expect(typeof m.pressGuard).toBe('function');
    expect(typeof m.startRush).toBe('function');
    expect(typeof m.mash).toBe('function');
  });
});

describe('무장색 패기 판정', () => {
  it('적중 직전에 누르면 저스트 패기 — 피해 0~1, 기모찌 대폭', () => {
    const { m, sounds } = make(0);
    const a = openPattern(m, 0); // 프랑키 스트롱 펀치(heavy)
    const at = a.def.hits[0].at;
    advanceElapsed(m, at - 0.08);
    expect(m.pressGuard()).toBe(true);
    advanceElapsed(m, at + 0.05);
    expect(m.stats.just).toBe(1);
    expect(m.hp).toBe(RULES.playerHp - WEIGHTS.heavy.just);
    expect(m.kimochi).toBe(WEIGHTS.heavy.kimochi.just);
    expect(sounds).toContain('guardJust');
  });

  it('미리 눌러 두면 일반 가드 — 피해 경감, 기모찌 소폭', () => {
    const { m, sounds } = make(0);
    const a = openPattern(m, 0);
    const at = a.def.hits[0].at;
    advanceElapsed(m, 0.25);
    expect(m.pressGuard()).toBe(true);
    advanceElapsed(m, at + 0.05);
    expect(m.stats.guarded).toBe(1);
    expect(m.stats.just).toBe(0);
    expect(m.hp).toBe(RULES.playerHp - WEIGHTS.heavy.guarded);
    expect(m.kimochi).toBe(WEIGHTS.heavy.kimochi.guarded);
    expect(sounds).toContain('guardNormal');
  });

  it('탭(눌렀다 바로 뗌)도 최소 유지 시간 동안 가드로 인정된다', () => {
    const { m } = make(0);
    const a = openPattern(m, 0);
    const at = a.def.hits[0].at;
    advanceElapsed(m, at - 0.1);
    m.pressGuard();
    m.releaseGuard();
    expect(m.isGuarding()).toBe(true);
    advanceElapsed(m, at + 0.05);
    expect(m.stats.just).toBe(1);
    expect(m.stats.naked).toBe(0);
  });

  it('막지 않으면 맨몸 피격 — 큰 피해, 기모찌는 조금', () => {
    const { m, sounds } = make(0);
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.05);
    expect(m.stats.naked).toBe(1);
    expect(m.hp).toBe(RULES.playerHp - WEIGHTS.heavy.naked);
    expect(m.kimochi).toBe(WEIGHTS.heavy.kimochi.naked);
    expect(sounds).toContain('naked');
  });

  it('패기 게이지는 계속 켜둘 수 없다 — 고갈되면 봉인', () => {
    const { m, sounds } = make(0);
    advanceTime(m, 0.05);
    m.pressGuard();
    advanceTime(m, 3.6);
    expect(m.guardBroken).toBe(true);
    expect(m.guardMeter).toBeLessThan(20);
    expect(sounds).toContain('guardBreak');
    expect(m.pressGuard()).toBe(false);
    advanceTime(m, 5.2);
    expect(m.guardBroken).toBe(false);
    expect(m.pressGuard()).toBe(true);
  });

  it('저스트는 누른 시점부터 0.2초 안에만 성립한다', () => {
    const { m } = make(0);
    const a = openPattern(m, 0);
    const at = a.def.hits[0].at;
    advanceElapsed(m, at - RULES.justWindow - 0.06);
    m.pressGuard();
    advanceElapsed(m, at + 0.05);
    expect(m.stats.just).toBe(0);
    expect(m.stats.guarded).toBe(1);
  });

  it('상디 3연각 — 매 타마다 새로 눌러야 저스트가 이어진다', () => {
    const { m } = make(1);
    const a = openPattern(m, 0); // kick3
    const hits = a.def.hits;
    for (const hit of hits) {
      advanceElapsed(m, hit.at - 0.08);
      m.pressGuard();
      m.releaseGuard();
      advanceElapsed(m, hit.at + 0.06);
    }
    expect(m.stats.just).toBe(3);
    expect(m.stats.naked).toBe(0);
    expect(m.kimochi).toBe(WEIGHTS.light.kimochi.just * 2 + WEIGHTS.heavy.kimochi.just);
  });

  it('루피 개틀링 6연타를 계속 눌러 두면 일반 가드로만 버틴다', () => {
    const { m } = make(3);
    openPattern(m, 0); // gatling
    advanceElapsed(m, 0.2);
    m.pressGuard();
    advanceElapsed(m, 2.05);
    // 첫 타만 저스트, 이후는 일반 가드
    expect(m.stats.just).toBe(0);
    expect(m.stats.guarded).toBeGreaterThanOrEqual(5);
    expect(m.stats.naked).toBe(0);
  });
});

describe('기모찌 100% 황금도끼 러시', () => {
  it('기모찌가 100% 미만이면 발동할 수 없다', () => {
    const { m } = make(0);
    m.kimochi = RULES.maxKimochi - 1;
    expect(m.startRush()).toBe(false);
    expect(m.rushing).toBe(false);
  });

  it('100%에서 발동하면 예고 중인 공격을 끊고 러시가 시작된다', () => {
    const { m, sounds } = make(0);
    openPattern(m, 0);
    m.kimochi = RULES.maxKimochi;
    expect(m.startRush()).toBe(true);
    expect(m.rushing).toBe(true);
    expect(m.activeAttack).toBe(null);
    expect(m.stats.rushes).toBe(1);
    expect(sounds).toContain('rushStart');
  });

  it('연타는 쿨다운을 가지며 황금도끼 피해가 누적된다', () => {
    const { m } = make(0);
    m.kimochi = RULES.maxKimochi;
    m.startRush();
    const hp = m.enemyHp;
    expect(m.mash()).toBe(true);
    expect(m.mash()).toBe(false); // 같은 프레임 연타 무시
    advanceTime(m, 0.1);
    expect(m.mash()).toBe(true);
    expect(m.enemyHp).toBe(hp - RULES.rushBaseDamage * 2);
    expect(m.stats.swings).toBe(2);
    expect(m.stats.damageDealt).toBe(RULES.rushBaseDamage * 2);
  });

  it('러시가 끝나면 마무리 일격 뒤 기모찌가 0으로 돌아온다', () => {
    const { m, sounds } = make(0);
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 5000; // 러시 전 구간을 관찰하기 위해 충분히 큰 HP
    m.startRush();
    const before = m.enemyHp;
    for (let i = 0; i < 40; i++) {
      m.mash();
      advanceTime(m, m.time + 0.08);
    }
    expect(m.enemyHp).toBeLessThan(before);
    advanceTime(m, RULES.rushDuration + 0.2);
    expect(m.rushing).toBe(false);
    expect(m.kimochi).toBe(0);
    expect(m.phase).toBe('fight');
    expect(sounds).toContain('axeFinisher');
    // 마무리 일격이 들어갔는지: 남은 HP가 연타 피해만으로 설명되지 않아야 한다
    const swingDamage = before - m.enemyHp;
    expect(swingDamage).toBeGreaterThan(RULES.rushBaseDamage * 40);
  });

  it('러시 중 적 HP가 0이 되면 격파로 넘어간다', () => {
    const { m } = make(0);
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 3;
    m.startRush();
    m.mash();
    expect(m.enemyHp).toBe(0);
    expect(m.phase).toBe('stageClear');
    expect(m.rushing).toBe(false);
  });

  it('마지막 스테이지에서 격파하면 WIN', () => {
    const { m, sounds } = make(3);
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 3;
    m.startRush();
    m.mash();
    expect(m.phase).toBe('win');
    expect(sounds).toContain('win');
  });
});

describe('진행과 종료', () => {
  it('시간만 보내서는 스테이지가 클리어되지 않는다', () => {
    const { m } = make(0);
    for (let i = 0; i < 60 * 60; i++) {
      m.hp = RULES.playerHp; // KO 방지: 순수하게 시간 경과만 본다
      m.enemyHp = m.enemyHp; // 그대로
      m.step(1 / 60);
    }
    expect(m.phase).toBe('fight');
    expect(m.enemyHp).toBe(STAGES[0].hp);
    expect(m.stageIndex).toBe(0);
  });

  it('격파하면 클리어 카드가 뜨고, 다음 스테이지에서 +30 회복한다', () => {
    const { m } = make(0);
    m.hp = 40;
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 3;
    m.startRush();
    m.mash();
    expect(m.phase).toBe('stageClear');
    m.nextStage();
    expect(m.phase).toBe('fight');
    expect(m.stageIndex).toBe(1);
    expect(m.enemyHp).toBe(STAGES[1].hp);
    expect(m.hp).toBe(Math.min(RULES.playerHp, 40 + RULES.nextStageHeal));
    expect(m.kimochi).toBe(0);
  });

  it('4단계를 모두 격파하면 WIN, 다시 시작하면 초기 상태', () => {
    const { m } = make(0);
    for (let i = 0; i < STAGES.length; i++) {
      m.enemyHp = 1;
      m.kimochi = RULES.maxKimochi;
      m.startRush();
      m.mash();
      if (i < STAGES.length - 1) {
        expect(m.phase).toBe('stageClear');
        m.nextStage();
      }
    }
    expect(m.phase).toBe('win');
    m.start();
    expect(m.phase).toBe('fight');
    expect(m.stageIndex).toBe(0);
    expect(m.hp).toBe(RULES.playerHp);
    expect(m.kimochi).toBe(0);
    expect(m.enemyHp).toBe(STAGES[0].hp);
    expect(m.stats.rushes).toBe(0);
  });

  it('체력이 0이 되면 KO, 일시 정지는 전투를 멈춘다', () => {
    const { m, sounds } = make(0);
    m.hp = 1;
    const a = openPattern(m, 0);
    advanceElapsed(m, a.def.hits[0].at + 0.05);
    expect(m.phase).toBe('lose');
    expect(sounds).toContain('lose');

    const paused = make(0);
    advanceTime(paused.m, 0.5);
    paused.m.pause();
    const t = paused.m.time;
    paused.m.step(0.05);
    paused.m.startRush();
    expect(paused.m.time).toBe(t);
    expect(paused.m.rushing).toBe(false);
    paused.m.resume();
    expect(paused.m.phase).toBe('fight');
  });

  it('각 스테이지 첫 공격은 firstDelay 뒤에 온다', () => {
    const m = new DuelModel();
    m.startAt(2);
    let guard = 0;
    while (!m.activeAttack && guard++ < 5000) m.step(1 / 240);
    expect(m.activeAttack?.def.id).toBe('offbeat');
    expect(m.time).toBeGreaterThanOrEqual(STAGES[2].firstDelay - 0.02);
    expect(m.time).toBeLessThan(STAGES[2].firstDelay + 0.2);
  });
});
