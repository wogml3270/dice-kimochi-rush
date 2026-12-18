import { describe, expect, it } from 'vitest';
import { DuelModel, RULES, runShopHotkey, shopHotkey, type ShopOffer } from '../src/duel/model';

function make() {
  const m = new DuelModel(() => {});
  m.start();
  m.nextAttackAt = 1e9;
  return m;
}

/** 러시로 적을 즉시 격파해 상점을 열고 입력 락을 풀어 둔다. */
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

/** step 은 한 번에 0.05초까지만 진행하므로 초 단위로 나누어 돌린다. */
function advance(m: DuelModel, seconds: number) {
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(1 / 60, left);
    m.step(dt);
    left -= dt;
  }
}

const snapshot = (m: DuelModel) => ({
  gold: m.gold,
  offers: JSON.parse(JSON.stringify(m.offers)) as ShopOffer[],
  owned: { ...m.owned },
  rerollPrice: m.rerollPrice,
});

describe('DKR-01 — 상점 단축키는 VIP 탭에서만 구매·리롤한다', () => {
  it('황금갑옷 탭에서는 1·2·3·R 단축키가 아무 동작도 만들지 않는다', () => {
    for (const code of ['Digit1', 'Digit2', 'Digit3', 'KeyR']) {
      expect(shopHotkey(code, 'armor')).toBeNull();
    }
    // 화면 핸들러와 같은 경로: 동작이 null 이면 모델을 건드리지 않는다
    const m = make();
    openShop(m);
    const before = snapshot(m);
    for (const code of ['Digit1', 'Digit2', 'Digit3', 'KeyR']) {
      const hotkey = shopHotkey(code, 'armor');
      if (hotkey) runShopHotkey(m, hotkey);
    }
    expect(snapshot(m)).toEqual(before);
    expect(m.phase).toBe('shop');
    expect(m.equippedParts).toEqual([]);
    expect(m.hasGoldenAxe).toBe(false);
  });

  it('VIP 탭에서는 1·2·3 구매와 R 리롤이 동작한다', () => {
    expect(shopHotkey('Digit1', 'vip')).toBe('buy1');
    expect(shopHotkey('Digit2', 'vip')).toBe('buy2');
    expect(shopHotkey('Digit3', 'vip')).toBe('buy3');
    expect(shopHotkey('KeyR', 'vip')).toBe('reroll');

    const m = make();
    openShop(m);
    m.gold = 200;
    const offer = m.offers[0];
    expect(runShopHotkey(m, shopHotkey('Digit1', 'vip')!)).toBe(true);
    expect(m.offers[0].sold).toBe(true);
    expect(m.gold).toBe(200 - offer.price);
    expect(m.owned[offer.id]).toBe(1);

    const rerollPrice = m.rerollPrice;
    expect(runShopHotkey(m, shopHotkey('KeyR', 'vip')!)).toBe(true);
    expect(m.rerollPrice).toBe(rerollPrice + 2);
  });

  it('두 탭 모두 Enter(다음 스테이지)는 동작한다', () => {
    expect(shopHotkey('Enter', 'armor')).toBe('leave');
    expect(shopHotkey('Enter', 'vip')).toBe('leave');

    for (const tab of ['armor', 'vip'] as const) {
      const m = make();
      openShop(m);
      expect(runShopHotkey(m, shopHotkey('Enter', tab)!)).toBe(true);
      expect(m.phase).toBe('fight');
      expect(m.stageIndex).toBe(1);
    }
  });

  it('입력 락 중에는 단축키 실행이 막힌다', () => {
    const m = make();
    m.kimochi = RULES.maxKimochi;
    m.enemyHp = 3;
    m.startRush();
    m.mash();
    expect(m.phase).toBe('shop');
    expect(m.inputLocked).toBe(true);
    const before = snapshot(m);
    expect(runShopHotkey(m, shopHotkey('Digit1', 'vip')!)).toBe(false);
    expect(runShopHotkey(m, shopHotkey('Enter', 'vip')!)).toBe(false);
    expect(snapshot(m)).toEqual(before);
    expect(m.phase).toBe('shop');
  });
});

describe('DKR-02 — 방어 키를 개별 추적한다', () => {
  it('K를 누른 채 J를 떼도 방어가 유지된다', () => {
    const m = make();
    expect(m.pressGuardKey('k')).toBe(true);
    expect(m.pressGuardKey('j')).toBe(true);
    expect(m.isGuarding()).toBe(true);

    m.releaseGuardKey('j');
    expect(m.isGuarding()).toBe(true);
    expect(m.guardKeys.has('k')).toBe(true);

    m.releaseGuardKey('k');
    // 탭 유지(!) 0.26초까지는 자세가 남는다 — 그 뒤에는 확실히 풀린다
    advance(m, RULES.guardTapHold + 0.02);
    expect(m.isGuarding()).toBe(false);
    expect(m.guardKeys.size).toBe(0);
  });

  it('0.26초 탭 유지 시간이 지나도 다른 방어 키가 눌려 있으면 방어가 남는다', () => {
    const m = make();
    m.pressGuardKey('k');
    m.releaseGuardKey('j'); // 누른 적 없는 키를 떼는 입력
    advance(m, RULES.guardTapHold + 0.05);
    expect(m.isGuarding()).toBe(true);

    m.releaseGuardKey('k');
    advance(m, RULES.guardTapHold + 0.02);
    expect(m.isGuarding()).toBe(false);
  });

  it('E(황금도끼 러시)는 방어 키가 아니다 — 떼도 방어가 풀리지 않는다', () => {
    const m = make();
    m.pressGuardKey('k');
    // Duel.tsx 의 keyup 경로: E 는 guardKeyOf 가 null 이라 releaseGuardKey 를 부르지 않는다
    expect(m.guardKeys.has('k')).toBe(true);
    expect(m.isGuarding()).toBe(true);
    expect(m.guardKeys.size).toBe(1);

    // 설령 E 코드가 방어 해제 경로로 들어와도 눌린 K 가 남아 방어는 유지돼야 한다
    m.releaseGuardKey('e' as unknown as 'k');
    expect(m.isGuarding()).toBe(true);
    expect(m.guardKeys.has('k')).toBe(true);
  });

  it('모든 방어 키를 떼면 방어가 풀린다', () => {
    const m = make();
    for (const key of ['space', 'k', 'j'] as const) {
      m.pressGuardKey(key);
      expect(m.isGuarding()).toBe(true);
    }
    m.releaseGuardKey('space');
    expect(m.isGuarding()).toBe(true);
    m.releaseGuardKey('k');
    expect(m.isGuarding()).toBe(true);
    m.releaseGuardKey('j');
    advance(m, RULES.guardTapHold + 0.02);
    expect(m.isGuarding()).toBe(false);
  });

  it('패기 소진으로 방어가 깨지면 키를 모두 놓친 것으로 처리한다', () => {
    const m = make();
    m.pressGuardKey('k');
    m.haki = 0;
    m.step(0.05);
    expect(m.guardBroken).toBe(true);
    expect(m.guardKeys.size).toBe(0);
    expect(m.isGuarding()).toBe(false);
  });

  it('일시정지와 다시 시작은 방어 상태를 남기지 않는다', () => {
    const m = make();
    m.pressGuardKey('k');
    expect(m.isGuarding()).toBe(true);
    m.pause();
    expect(m.isGuarding()).toBe(false);
    expect(m.guardKeys.size).toBe(0);
    m.resume();
    expect(m.isGuarding()).toBe(false);
  });
});
