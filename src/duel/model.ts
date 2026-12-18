/**
 * DICE: 기모찌 러시 — "처맞기 로그라이크 × 병맛 마조 아케이드"
 *
 * 이동도 회피도 없다. 다이스는 그란 테소로 VIP룸에 서서 밀짚모자 해적단의
 * 공격을 정면으로 받아내고, **맨몸으로 처맞을수록** 기모찌가 폭발적으로 찬다.
 *
 *  - 맨몸 피격: 큰 피해, 대신 기모찌가 크게 찬다. HP가 낮을수록, 공격이
 *    무거울수록, 도발로 유도한 강공격일수록 배수가 붙는다.
 *  - 무장색 패기: 죽지 않기 위한 생존기. 맞는 순간 누르면 저스트 패기로
 *    피해 0, 미리 누르면 피해 경감. 대신 기모찌는 거의 차지 않는다.
 *  - 도발: 적을 빡치게 해 즉시 강공격을 끌어낸다. 그 강공격을 맨몸으로
 *    맞으면 기모찌가 2배. 템포를 플레이어가 당긴다.
 *  - 황금도끼 러시: 기모찌 100%에서 해금되는 4.4초 연타 폭딜.
 *  - 스테이지 클리어 → 그란 테소로 상점: 골드로 테소로님의 황금갑옷과
 *    변태 패시브를 산다. 황금갑옷은 상점에서 사 입어야 생긴다.
 *
 * 모든 판정은 860×440 와이드 논리 좌표계(WORLD)에서 계산한다.
 */

/** 와이드 무대 논리 좌표계 — 그란 테소로 VIP룸을 시원하게 그린다 (860×440) */
export const WORLD = { w: 860, h: 440 } as const;

/** 무대 위 두 사람의 발 위치. 화면 비율과 관계없이 항상 같다. */
export const SPOT = {
  dice: { x: 250, y: 400 },
  enemy: { x: 612, y: 398 },
} as const;

export type Phase = 'intro' | 'fight' | 'shop' | 'win' | 'lose' | 'paused';
export type Weight = 'light' | 'mid' | 'heavy';
export type AttackKind = 'punch' | 'kick' | 'slash' | 'gatling' | 'giant';
export type ItemShop = 'armor' | 'vip';
export type ShopTab = ItemShop;
export type FxTone = 'gold' | 'blue' | 'red' | 'white' | 'teal' | 'pink';
export type HintTone = 'idle' | 'blue' | 'red' | 'gold' | 'pink';
export type GuardResult = 'just' | 'normal' | 'none';

/**
 * 방어(무장색 패기)에 쓰이는 키. E는 황금도끼 러시 전용이라 여기 들어오지 않는다.
 * 키마다 따로 추적해야 K를 누른 채 E를 떼도 방어가 풀리지 않는다 (DKR-02).
 */
export type GuardKey = 'space' | 'k' | 'j';
export type ItemTone = 'gold' | 'pink' | 'blue' | 'red' | 'teal';

export type Sound =
  | 'downbeat'
  | 'tell'
  | 'tellHeavy'
  | 'lock'
  | 'impact'
  | 'guardJust'
  | 'guardNormal'
  | 'guardBreak'
  | 'naked'
  | 'kimochi'
  | 'taunt'
  | 'rushStart'
  | 'axeSwing'
  | 'axeHit'
  | 'axeFinisher'
  | 'fistRushStart'
  | 'fistHit'
  | 'fistFinisher'
  | 'stagger'
  | 'bossDown'
  | 'stageClear'
  | 'win'
  | 'lose'
  | 'chargeReady'
  | 'coin'
  | 'buy'
  | 'armor'
  | 'ui';

export interface Point {
  x: number;
  y: number;
}

export const RULES = {
  playerHp: 100,
  maxKimochi: 100,

  /** 적중 justWindow초 전 안에 눌러야 저스트 패기 */
  justWindow: 0.2,
  /** 패기 입력 1회 소모 */
  guardPressCost: 8,
  /** 누르고 있는 동안 초당 소모 */
  guardDrain: 34,
  /** 놓고 있을 때 초당 회복 */
  guardRegen: 30,
  /** 패기가 깨진 뒤 봉인 시간 */
  guardBreak: 1.0,
  /** 탭 입력의 최소 패기 유지 시간 */
  guardTapHold: 0.26,
  /** 일반 가드(미리 누름) 피해 배율 */
  guardDamageScale: 0.25,
  /** 패기가 깨진 상태에서맞으면 추가 피해 */
  guardBrokenDamage: 1.2,

  /** 맨몸 피해 기본값 (무게별) */
  naked: { light: 6, mid: 9, heavy: 13, taunt: 16 },
  /** 맨몸 기모찌 기본값 (무게별) */
  kimochiBase: { light: 6, mid: 9, heavy: 14, taunt: 16 },
  /** HP가 낮을수록 붙는 기모찌 배수 상한 (HP 0에서 +1.2) */
  lowHpBonus: 1.2,
  /** 무거운 공격 기모찌 배수 */
  heavyBonus: 1.5,
  /** 도발로 유도한 강공격 기모찌 배수 */
  tauntBonus: 2,

  /** 도발 쿨다운 */
  tauntCooldown: 3.2,
  /** 도발에 끌려온 강공격이 날아오기까지 */
  tauntWindup: 0.85,

  /** 황금도끼 러시 */
  rushDuration: 4.4,
  rushSwingGap: 0.075,
  rushBaseDamage: 3,
  rushGrowthEvery: 5,
  rushFinisher: 24,
  rushFinisherMaxBonus: 14,
  /** 마조 폐활량: 러시 발동 직후 무적 */
  rushGuardTime: 0.8,

  /** 스테이지 클리어 기본 회복 */
  nextStageHeal: 20,
  /** 피격 경직 */
  hurtLock: 0.24,
  /** 스테이지 클리어 골드 */
  clearGold: 14,
  /** 적 격파 골드 */
  defeatGold: 24,
  /** 맨몸 피격 골드 */
  nakedGold: 3,
  /** 저스트 패기 골드 */
  parryGold: 2,
  /** 도발 강공격 피격 골드 */
  tauntGold: 6,
  /** 리롤 기본 가격 */
  rerollPrice: 4,

  /** 상점·승리 화면 진입 후 입력 락(초) — 연타 스킵 방지 */
  shopInputLock: 0.9,
  /** 바카라(럭키럭키 열매): 회피 확률 / 회피 시 기모찌 배율 */
  barakaDodge: 0.25,
  barakaDodgeKimochi: 0.5,
  /** 바카라: 피격 시 잭팟 확률 / 잭팟 골드 */
  barakaJackpot: 0.15,
  barakaJackpotGold: 10,
  /** 타나카 씨(통과통과 열매): 패기 소모 배율 / 저스트 패기 추가타 피해 */
  tanakaCostScale: 0.7,
  tanakaBonusHit: 14,
  /** 카리나(전략·유혹): 도발 디버프 지속 / 받는 피해 증가 */
  carinaVulnTime: 4,
  carinaVulnBonus: 0.25,
  /** 해루석 수갑: 저스트 패기 기절 */
  seastoneStun: 1.2,
  /** VIP 거북이 칩: 부활 시 최대 HP 비율 */
  reviveHpRatio: 0.4,
  /** 그란 테소로 샴페인: 스테이지 클리어 회복 / 최대 HP 증가 */
  champagneHeal: 40,
  champagneMaxHp: 15,
  /** 기본 필살기(아이언 피스트) 이름 — 황금도끼 미보유 시 사용 */
  fistRushName: '아이언 피스트 러시',
  /** 황금갑옷 부위별 강화 최대 레벨 */
  armorPartMaxLevel: 3,
} as const;

// ───────────────────────────── 로비 영구 진행 · 설정 ─────────────────────────────

export type DuelMode = 'normal' | 'endless' | 'raid';

/** 영구 강화가 실제 런에 넣는 보너스 (로비 upgrades → perksFromMeta) */
export interface DuelPerks {
  /** 맷집 단련: 시작 최대 체력 +15/레벨 */
  bonusHp: number;
  /** 변태 기질: 기본 기모찌 획득량 +10%/레벨 */
  kimochiGainMult: number;
  /** 무장색 숙련: 패기 게이지 회복 +12%/레벨 */
  hakiRegenMult: number;
  /** VIP 시드머니: 스테이지 1 시작 골드 +8G/레벨 */
  startGold: number;
  /** 황금도끼 연마: 러시 기본 피해 +10%/레벨 */
  rushBaseMult: number;
  /** 도박사의 촉: 획득 골드 보너스 +15%/레벨 */
  goldBonusMult: number;
  /** 영구 장착 중인 황금갑옷 부위 — 로비 인벤토리/상점에서 장착·해제를 바꾼다 */
  armorParts: ArmorPartId[];
}

export const DEFAULT_PERKS: DuelPerks = {
  bonusHp: 0,
  kimochiGainMult: 1,
  hakiRegenMult: 1,
  startGold: 0,
  rushBaseMult: 1,
  goldBonusMult: 1,
  armorParts: [],
};

/** 설정 탭에서 바꾸는 값들 — DuelSound·렌더와 연동된다. */
export interface DuelSettings {
  /** 효과음 음량 0~1 */
  sfxVolume: number;
  /** 아저씨 보이스 음량 0~1 */
  voiceVolume: number;
  /** 화면 흔들림(카메라 셰이크) ON/OFF */
  screenShake: boolean;
  /** 데미지 숫자 팝업 ON/OFF */
  damageNumbers: boolean;
}

export const DEFAULT_SETTINGS: DuelSettings = {
  sfxVolume: 1,
  voiceVolume: 1,
  screenShake: true,
  damageNumbers: true,
};

/** 영구 재화 '골드(GOLD)' 획득량 — 런 중 상점 골드와 같은 단위다 */
export const GOLD_REWARDS = {
  /** 적 격파 */
  defeat: 4,
  /** 스테이지 클리어 */
  clear: 2,
  /** 런 종료(패배) 기본 */
  runEndLoseBase: 1,
  /** 런 종료(패배) 도달 스테이지 1칸당 추가 */
  runEndLosePerStage: 2,
  /** 런 종료(4스테이지 완전 클리어) */
  runEndWin: 10,
} as const;

/**
 * 패배 시 지급하는 런 종료 골드 — 1 + (도달 스테이지 − 1) × 2 (1·2·3·4스테이지 → 1·3·5·7G).
 * 가이드 문구와 실제 계산은 이 함수 하나를 기준으로 삼는다 (DKR-10).
 */
export function runEndLoseGold(stageNumber: number): number {
  return GOLD_REWARDS.runEndLoseBase + Math.max(0, stageNumber - 1) * GOLD_REWARDS.runEndLosePerStage;
}

/** DuelModel 에서 로비 메타(localStorage)로 보내는 이벤트 */
export type MetaEvent =
  | { type: 'gold'; amount: number; reason: 'defeat' | 'clear' | 'runEnd' }
  | { type: 'meet'; enemy: string; stage: number }
  | { type: 'defeat'; enemy: string; stage: number; runDefeats: number }
  | { type: 'item'; id: string }
  | { type: 'runEnd'; result: 'win' | 'lose'; stage: number; runDefeats: number };

type HitProfile = {
  naked: number;
  guarded: number;
  just: number;
  kimochi: { naked: number; guarded: number; just: number };
};

/** 공격 무게별 피해·기모찌 (구 버전 호환용 표) */
export const WEIGHTS: Record<Weight, HitProfile> = {
  light: { naked: 6, guarded: 2, just: 0, kimochi: { naked: 6, guarded: 1, just: 3 } },
  mid: { naked: 9, guarded: 3, just: 0, kimochi: { naked: 9, guarded: 1, just: 3 } },
  heavy: { naked: 13, guarded: 4, just: 0, kimochi: { naked: 14, guarded: 2, just: 4 } },
};

// ───────────────────────────── items ─────────────────────────────

export interface ItemDef {
  id: string;
  name: string;
  short: string;
  desc: string;
  /** 카드에 굵게 박히는 핵심 수치 한 줄 배지 */
  badge: string;
  /** 전용 픽셀/SVG 아이콘 키 (icons.tsx) */
  icon: string;
  price: number;
  tone: ItemTone;
  /** 어느 상점 탭에 속하는지 */
  shop: ItemShop;
  /** 이 아이템이 상점에 나오려면 먼저 보유해야 하는 아이템 */
  requires?: string;
  /** 한 번만 살 수 있다 */
  unique?: boolean;
}

/**
 * 그란 테소로 상점의 변태 로그라이크 아이템.
 * `tesoro-armor`가 이 게임의 핵심: 테소로가 하사하는 황금갑옷.
 */
export const ITEMS: ItemDef[] = [
  // ── [🎰 VIP 상점] 기존 변태 패시브 ──
  {
    id: 'glass-blessing',
    name: '유리몸의 축복',
    short: '유리몸',
    desc: '받는 피해 +30%, 대신 맨몸 기모찌 획득 +80%. 아프면 아플수록 좋다.',
    badge: '피해 +30% · 기모찌 +80%',
    icon: 'glass',
    price: 18,
    tone: 'pink',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'near-death',
    name: '빈사 쾌감',
    short: '빈사',
    desc: 'HP 35% 이하에서 맨몸 기모찌 2배. 죽기 직전이 가장 기분 좋다.',
    badge: 'HP 35%↓ · 기모찌 ×2',
    icon: 'neardeath',
    price: 20,
    tone: 'pink',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'taunt-addict',
    name: '도발 중독',
    short: '도발 중독',
    desc: '도발로 유도한 강공격을 맞으면 기모찌 2배 추가, 체력 4 회복.',
    badge: '도발 기모찌 ×2 · HP +4',
    icon: 'taunt',
    price: 18,
    tone: 'pink',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'golden-axe',
    name: '황금도끼',
    short: '황금도끼',
    desc: '구매 즉시 장착. 이번 런 동안 아이언 피스트를 황금도끼 러시로 교체한다.',
    badge: '러시 피해 +25% · 자동 장착',
    icon: 'axe',
    price: 20,
    tone: 'gold',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'axe-overload',
    requires: 'golden-axe',
    name: '황금도끼 과부하',
    short: '도끼 과부하',
    desc: '황금도끼 러시 지속 +1.5초. 타격마다 하트가 터진다.',
    badge: '러시 지속 +1.5초',
    icon: 'axe',
    price: 22,
    tone: 'gold',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'pain-vamp',
    name: '고통 흡혈',
    short: '흡혈',
    desc: '러시 연타가 적중할 때마다 체력 +1. 맞은 만큼 돌려받는다.',
    badge: '러시 타격당 HP +1',
    icon: 'vamp',
    price: 20,
    tone: 'red',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'steel-hide',
    name: '강철 맷집',
    short: '맷집',
    desc: '맨몸 피격 피해가 30% 확률로 절반이 되고 기모찌는 그대로 들어온다.',
    badge: '30% 확률 피해 절반',
    icon: 'hide',
    price: 18,
    tone: 'blue',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'maso-lung',
    name: '마조 폐활량',
    short: '폐활량',
    desc: '황금도끼 러시 발동 직후 0.8초 무적. 숨을 크게 들이쉰다.',
    badge: '러시 직후 0.8초 무적',
    icon: 'lung',
    price: 16,
    tone: 'blue',
    shop: 'vip',
    unique: true,
  },

  // ── [🎰 VIP 상점] 원작 《ONE PIECE FILM GOLD》 간부 능력 & 카지노 아이템 ──
  {
    id: 'baraka',
    name: '바카라 (럭키럭키 열매)',
    short: '바카라',
    desc: '25% 확률로 적의 공격이 빗나간다(빗나가도 기모찌 50% 획득). 피격 시 15% 확률로 잭팟 +10G.',
    badge: '회피 25% · 잭팟 15% +10G',
    icon: 'dice',
    price: 26,
    tone: 'gold',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'tanaka',
    name: '타나카 씨 (통과통과 열매)',
    short: '타나카 씨',
    desc: '패기 소모 −30%. 저스트 패기 성공 시 통과통과 열매로 바닥에서 튀어나와 추가타 피해 14.',
    badge: '패기 소모 −30% · 저스트 추가타',
    icon: 'ghost',
    price: 24,
    tone: 'teal',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'guild-tesoro',
    name: '길드 테소로 (골드골드 열매)',
    short: '길드 테소로',
    desc: '골드 획득 +50%. 보유 골드 10G당 황금도끼 러시 피해 +5%.',
    badge: '골드 +50% · 10G당 러시 +5%',
    icon: 'ingot',
    price: 26,
    tone: 'gold',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'carina',
    name: '카리나 (전략·유혹)',
    short: '카리나',
    desc: '도발 시 적에게 4초간 받는 피해 +25% 디버프를 건다.',
    badge: '도발 시 적 피해 +25% · 4초',
    icon: 'charm',
    price: 22,
    tone: 'pink',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'seastone-cuffs',
    name: '해루석 수갑',
    short: '해루석 수갑',
    desc: '저스트 패기 성공 시 해루석 수갑으로 적을 1.2초 기절시킨다.',
    badge: '저스트 패기 → 1.2초 기절',
    icon: 'cuffs',
    price: 22,
    tone: 'blue',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'turtle-chip',
    name: 'VIP 거북이 칩',
    short: 'VIP 칩',
    desc: 'HP 0 도달 시 1회 부활(최대 HP의 40%)하고 기모찌를 즉시 100% 충전한다.',
    badge: '1회 부활 HP 40% · 기모찌 100%',
    icon: 'chip',
    price: 30,
    tone: 'teal',
    shop: 'vip',
    unique: true,
  },
  {
    id: 'champagne',
    name: '그란 테소로 샴페인',
    short: '샴페인',
    desc: '스테이지 클리어 시 HP 40 회복하고 최대 체력 +15.',
    badge: '클리어 시 HP +40 · 최대 HP +15',
    icon: 'champagne',
    price: 24,
    tone: 'gold',
    shop: 'vip',
    unique: true,
  },
];

export const VIP_ITEMS: ItemDef[] = ITEMS.filter(i => i.shop === 'vip');

// ───────────────────────────── 테소로 황금갑옷 4부위 ─────────────────────────────

export type ArmorPartId = 'pauldron' | 'cuirass' | 'gauntlet' | 'greaves';

export interface ArmorPartEffects {
  /** 받는 피해 배율 (0.9 = −10%) */
  damageTakenMult?: number;
  /** 도발 쿨타임 배율 (0.9 = −10%) */
  tauntCooldownMult?: number;
  /** 최대 체력 +N */
  maxHpBonus?: number;
  /** 기모찌 획득 배율 (1.15 = +15%) */
  kimochiGainMult?: number;
  /** 러시 피해 배율 (1.2 = +20%) */
  rushDamageMult?: number;
  /** 패기 소모 배율 (0.85 = −15%) */
  hakiCostMult?: number;
  /** 맨몸 피격 추가 골드 */
  nakedGoldBonus?: number;
}

export interface ArmorPartDef {
  id: ArmorPartId;
  name: string;
  slot: string;
  icon: string;
  desc: string;
  badge: string;
  effects: ArmorPartEffects;
  /** 상점 골드 강화 비용 — 레벨 1→2, 2→3 */
  upgradeCosts: readonly [number, number];
  tone: ItemTone;
}

/**
 * 테소로 황금갑옷 4부위. 4스테이지(루피)까지 클리어하면 열리는
 * 🎁 테소로 황금갑옷 뽑기에서 한 부위씩 해금된다.
 */
export const ARMOR_PARTS: ArmorPartDef[] = [
  {
    id: 'pauldron',
    name: '황금 견갑',
    slot: '어깨',
    icon: 'pauldron',
    desc: '황소뿔이 달린 황금 어깨 갑옷. 받는 피해가 줄고 도발이 더 빨리 돌아온다.',
    badge: '받는 피해 −10% · 도발 쿨타임 −10%',
    effects: { damageTakenMult: 0.9, tauntCooldownMult: 0.9 },
    upgradeCosts: [18, 30],
    tone: 'gold',
  },
  {
    id: 'cuirass',
    name: '황금 흉갑',
    slot: '몸통',
    icon: 'cuirass',
    desc: '각진 황금 가슴 갑옷. 단단해져서 덜 아프고 최대 체력이 늘어난다.',
    badge: '받는 피해 −15% · 최대 체력 +25',
    effects: { damageTakenMult: 0.85, maxHpBonus: 25 },
    upgradeCosts: [18, 30],
    tone: 'gold',
  },
  {
    id: 'gauntlet',
    name: '황금 건틀릿',
    slot: '팔',
    icon: 'gauntlet',
    desc: '주사위 너클을 감싸는 황금 장갑. 기모찌가 더 빨리 차오르고 러시가 강해진다.',
    badge: '기모찌 획득 +15% · 러시 피해 +20%',
    effects: { kimochiGainMult: 1.15, rushDamageMult: 1.2 },
    upgradeCosts: [18, 30],
    tone: 'gold',
  },
  {
    id: 'greaves',
    name: '황금 각반',
    slot: '다리',
    icon: 'greaves',
    desc: '무릎까지 올라오는 황금 정강이 갑옷. 패기 소모가 줄고 맨몸으로 맞을 때 골드가 더 붙는다.',
    badge: '패기 소모 −15% · 맨몸 피격 골드 +2G',
    effects: { hakiCostMult: 0.85, nakedGoldBonus: 2 },
    upgradeCosts: [18, 30],
    tone: 'gold',
  },
];

export const ARMOR_PART_IDS: ArmorPartId[] = ARMOR_PARTS.map(p => p.id);
export const ARMOR_PART_MAP: Record<ArmorPartId, ArmorPartDef> = Object.fromEntries(
  ARMOR_PARTS.map(p => [p.id, p]),
) as Record<ArmorPartId, ArmorPartDef>;

export function isArmorPartId(value: unknown): value is ArmorPartId {
  return typeof value === 'string' && (ARMOR_PART_IDS as string[]).includes(value);
}

/** 부위 강화 레벨(1~3)의 효과 배수 — Lv1 ×1, Lv2 ×1.5, Lv3 ×2 */
export function partEffectScale(level: number): number {
  const lv = Math.max(1, Math.min(RULES.armorPartMaxLevel, Math.round(Number.isFinite(level) ? level : 1)));
  return 1 + (lv - 1) * 0.5;
}

export interface ArmorStats {
  /** 실제 적용 배율·수치 — 장착 부위가 없으면 모두 기본값 */
  damageTakenMult: number;
  tauntCooldownMult: number;
  maxHpBonus: number;
  kimochiGainMult: number;
  rushDamageMult: number;
  hakiCostMult: number;
  nakedGoldBonus: number;
}

/**
 * 장착한 황금갑옷 부위들의 합산 스탯.
 * 강화 레벨(partLevels)은 런 안에서 상점 골드로 올린다 (기본 1).
 */
export function computeArmorStats(
  parts: readonly ArmorPartId[],
  levels: Partial<Record<ArmorPartId, number>> = {},
): ArmorStats {
  const stats: ArmorStats = {
    damageTakenMult: 1,
    tauntCooldownMult: 1,
    maxHpBonus: 0,
    kimochiGainMult: 1,
    rushDamageMult: 1,
    hakiCostMult: 1,
    nakedGoldBonus: 0,
  };
  const seen = new Set<ArmorPartId>();
  for (const id of parts) {
    if (seen.has(id) || !ARMOR_PART_MAP[id]) continue;
    seen.add(id);
    const def = ARMOR_PART_MAP[id];
    const scale = partEffectScale(levels[id] ?? 1);
    const e = def.effects;
    if (e.damageTakenMult !== undefined) {
      stats.damageTakenMult *= 1 - (1 - e.damageTakenMult) * scale;
    }
    if (e.tauntCooldownMult !== undefined) {
      stats.tauntCooldownMult *= 1 - (1 - e.tauntCooldownMult) * scale;
    }
    if (e.maxHpBonus !== undefined) {
      stats.maxHpBonus += Math.round(e.maxHpBonus * scale);
    }
    if (e.kimochiGainMult !== undefined) {
      stats.kimochiGainMult *= 1 + (e.kimochiGainMult - 1) * scale;
    }
    if (e.rushDamageMult !== undefined) {
      stats.rushDamageMult *= 1 + (e.rushDamageMult - 1) * scale;
    }
    if (e.hakiCostMult !== undefined) {
      stats.hakiCostMult *= 1 - (1 - e.hakiCostMult) * scale;
    }
    if (e.nakedGoldBonus !== undefined) {
      stats.nakedGoldBonus += Math.round(e.nakedGoldBonus * scale);
    }
  }
  return stats;
}

/** 화면 표시용: 받는 피해 −N% 같은 정수 퍼센트 */
export function reductionPct(mult: number): number {
  return Math.round((1 - mult) * 100);
}

export const ITEM_MAP: Record<string, ItemDef> = Object.fromEntries(ITEMS.map(i => [i.id, i]));

export interface ShopOffer {
  id: string;
  price: number;
  sold: boolean;
}

// ───────────────────────────── stages ─────────────────────────────

export interface HitDef {
  /** 공격 시작 후 적중 시각(초) */
  at: number;
  weight: Weight;
}

export interface PatternDef {
  id: string;
  name: string;
  kind: AttackKind;
  /** 이 공격이 끝난 뒤 다음 공격까지의 간격 */
  gap: number;
  hits: HitDef[];
  line: string;
  /** 도발로 끌려온 즉석 강공격 */
  taunt?: boolean;
}

export interface StageDef {
  id: 'franky' | 'sanji' | 'zoro' | 'luffy' | `raider-${number}`;
  name: string;
  title: string;
  subtitle: string;
  accent: string;
  hp: number;
  /** 적 공격력 배수 — 스테이지가 오를수록 확실히 아프다 */
  power: number;
  firstDelay: number;
  /** 스프라이트 시트 접두사 (enemy-<id>`-idle/attack/hurt`) */
  sprite: string;
  idleLines: string[];
  patterns: PatternDef[];
}

/**
 * 밀짚모자 해적단 4단계 — 전원 ONE PIECE FILM GOLD 최종결전 블랙레더 복장.
 * 멤버마다 타격 박자와 무게가 다르다.
 */
export const STAGES: StageDef[] = [
  {
    id: 'franky',
    name: '프랑키',
    title: '사이보그 목수',
    subtitle: '묵직한 한 방, 느린 박자',
    accent: '#5fe0e6',
    hp: 760,
    power: 1.0,
    firstDelay: 1.4,
    sprite: 'franky',
    idleLines: ['저 미친 변태 뭐야..!', '때리기가 싫어지네...', '으악 웃지 마!'],
    patterns: [
      {
        id: 'strong',
        name: '스트롱 펀치',
        kind: 'punch',
        gap: 0.75,
        hits: [{ at: 1.15, weight: 'heavy' }],
        line: '한 방이 묵직하다. 맨몸으로 받아 기모찌를 챙겨라.',
      },
      {
        id: 'double',
        name: '더블 스매시',
        kind: 'punch',
        gap: 0.8,
        hits: [
          { at: 0.95, weight: 'mid' },
          { at: 1.4, weight: 'heavy' },
        ],
        line: '두 번 온다. 두 번째가 진짜다.',
      },
      {
        id: 'coup',
        name: '쿠 드 방',
        kind: 'giant',
        gap: 0.9,
        hits: [{ at: 1.45, weight: 'heavy' }],
        line: '긴 예고. 안 죽을 선만 지키면서 맞아라.',
      },
    ],
  },
  {
    id: 'sanji',
    name: '상디',
    title: '검은 다리',
    subtitle: '빠른 3~4연속 발차기',
    accent: '#ffcf5c',
    hp: 980,
    power: 1.12,
    firstDelay: 1.15,
    sprite: 'sanji',
    idleLines: ['이 변태...!', '발차기가 부담스럽다', '제발 그 표정 좀 하지 마'],
    patterns: [
      {
        id: 'kick3',
        name: '콜리어 3연각',
        kind: 'kick',
        gap: 0.6,
        hits: [
          { at: 0.85, weight: 'light' },
          { at: 1.15, weight: 'light' },
          { at: 1.46, weight: 'heavy' },
        ],
        line: '짧은 박자 세 번. 마지막 발차기가 제일 아프다.',
      },
      {
        id: 'kick4',
        name: '파티나주 4연각',
        kind: 'kick',
        gap: 0.62,
        hits: [
          { at: 0.8, weight: 'light' },
          { at: 1.06, weight: 'light' },
          { at: 1.32, weight: 'light' },
          { at: 1.6, weight: 'mid' },
        ],
        line: '네 번. 리듬을 세면서 맞아라.',
      },
      {
        id: 'heel',
        name: '디아블 잼베',
        kind: 'kick',
        gap: 0.7,
        hits: [{ at: 1.15, weight: 'heavy' }],
        line: '불붙은 발꿈치. 한 번에 크게.',
      },
    ],
  },
  {
    id: 'zoro',
    name: '조로',
    title: '삼도류 검사',
    subtitle: '멈칫하는 엇박 참격',
    accent: '#8be07f',
    hp: 1250,
    power: 1.24,
    firstDelay: 1.1,
    sprite: 'zoro',
    idleLines: ['기분 나쁜 검기다', '검을 휘두르기가 민망하네', '웃으면서 맞지 마라'],
    patterns: [
      {
        id: 'offbeat',
        name: '엇박 삼도류',
        kind: 'slash',
        gap: 0.65,
        hits: [
          { at: 1.0, weight: 'mid' },
          { at: 1.62, weight: 'light' },
          { at: 1.78, weight: 'heavy' },
        ],
        line: '두 번째 앞에서 멈칫한다. 그 침묵이 함정이다.',
      },
      {
        id: 'iai',
        name: '일도 이아이',
        kind: 'slash',
        gap: 0.75,
        hits: [{ at: 1.28, weight: 'heavy' }],
        line: '긴 예고, 단 한 번의 참격.',
      },
      {
        id: 'shishi',
        name: '사자의 노래',
        kind: 'slash',
        gap: 0.7,
        hits: [
          { at: 0.9, weight: 'light' },
          { at: 1.18, weight: 'light' },
          { at: 1.85, weight: 'heavy' },
        ],
        line: '두 번 빠르게, 한 번 크게.',
      },
    ],
  },
  {
    id: 'luffy',
    name: '루피',
    title: '밀짚모자 선장',
    subtitle: '연타 러시 + 거대 주먹',
    accent: '#ff7b5c',
    hp: 1600,
    power: 1.38,
    firstDelay: 1.0,
    sprite: 'luffy',
    idleLines: ['기모찌가 뭐야?!', '때리는 게 무섭다...', '너 진짜 이상해!'],
    patterns: [
      {
        id: 'gatling',
        name: '고무고무 개틀링',
        kind: 'gatling',
        gap: 0.72,
        hits: [
          { at: 0.95, weight: 'light' },
          { at: 1.09, weight: 'light' },
          { at: 1.23, weight: 'light' },
          { at: 1.37, weight: 'light' },
          { at: 1.51, weight: 'light' },
          { at: 1.65, weight: 'light' },
          { at: 1.79, weight: 'mid' },
        ],
        line: '일곱 방. 손가락으로 박자를 튕기듯 맞아라.',
      },
      {
        id: 'bazooka',
        name: '고무고무 바주카',
        kind: 'punch',
        gap: 0.7,
        hits: [
          { at: 0.95, weight: 'mid' },
          { at: 1.25, weight: 'heavy' },
        ],
        line: '두 주먹이 겹쳐 온다.',
      },
      {
        id: 'giant',
        name: '기어 거대 주먹',
        kind: 'giant',
        gap: 0.85,
        hits: [{ at: 1.45, weight: 'heavy' }],
        line: '화면을 덮는 주먹. 안 죽을 만큼만 맞아라.',
      },
    ],
  },
];

function raider(
  index: number,
  name: string,
  title: string,
  accent: string,
  kind: AttackKind,
  move: string,
  rhythm: number[],
  hp: number,
): StageDef {
  const hits = rhythm.map((at, i): HitDef => ({
    at,
    weight: i === rhythm.length - 1 ? 'heavy' : i % 2 ? 'mid' : 'light',
  }));
  return {
    id: `raider-${index}`,
    sprite: `raider-${index}`,
    name,
    title,
    accent,
    hp,
    power: 1 + index * 0.09,
    firstDelay: 1.25,
    subtitle: move,
    idleLines: ['빈틈이 보인다!', '이번엔 피할 수 있을까?'],
    patterns: [
      { id: 'opening', name: move, kind, gap: 0.85, hits, line: '마지막 강타에 대비해!' },
      {
        id: 'counter',
        name: title + '의 역습',
        kind,
        gap: 1.05,
        hits: [
          { at: 0.68 + index * 0.05, weight: 'mid' },
          { at: 1.62 - index * 0.04, weight: 'heavy' },
        ],
        line: '두 번째 공격을 노려!',
      },
    ],
  };
}

/**
 * 외해 원정 6전 — 일반 모드와 독립된 신규 선장 6명.
 * 픽셀 스프라이트(`raider-<n>-idle/attack/hurt.png`)와 1:1로 대응한다.
 */
export const RAID: StageDef[] = [
  raider(0, '리프', '산호검사', '#ff806d', 'slash', '산호 가르기', [1.2], 630),
  raider(1, '버클', '갑판장', '#e5b54d', 'punch', '닻 내리기', [0.72, 1.55], 780),
  raider(2, '핀', '파도 사냥꾼', '#4de4dc', 'slash', '삼지창 돌진', [0.9, 1.14, 1.5], 880),
  raider(3, '녹스', '밤의 파수꾼', '#bc96ff', 'punch', '철퇴 낙하', [0.65, 1.8, 2.03], 1040),
  raider(4, '시로코', '모래폭풍', '#ffa43e', 'slash', '초승달 난무', [0.84, 1.06, 1.28, 1.85], 1260),
  raider(5, '브라인', '심해 제독', '#78b4ff', 'slash', '해일의 심판', [0.7, 1.04, 1.71, 1.95, 2.48], 1500),
];

/** 도감에 표시하는 전체 적 — 밀짚모자 해적단 4인 + 외해 선장 6인 */
export const BESTIARY: StageDef[] = [...STAGES, ...RAID];

export interface ActiveAttack {
  def: PatternDef;
  elapsed: number;
  hitIndex: number;
  justHits: number;
  guardedHits: number;
  nakedHits: number;
  lastImpact: number;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  tone: FxTone;
  at: number;
  size: number;
  life: number;
  vy?: number;
}

export type BurstKind =
  | 'just'
  | 'guard'
  | 'naked'
  | 'break'
  | 'slash'
  | 'axe'
  | 'gold'
  | 'shock'
  | 'dust'
  | 'ko'
  | 'heart'
  | 'coin'
  | 'finisher'
  | 'fist'
  | 'headbutt';

export interface Burst {
  kind: BurstKind;
  x: number;
  y: number;
  at: number;
  tone: FxTone;
  angle: number;
  radius: number;
  seed: number;
}

export interface LogLine {
  text: string;
  tone: FxTone;
  at: number;
}

export interface RunStats {
  just: number;
  guarded: number;
  naked: number;
  taunts: number;
  rushes: number;
  swings: number;
  damageDealt: number;
  damageTaken: number;
  goldEarned: number;
  kimochiEarned: number;
  dodges: number;
}

export interface SwingFx {
  at: number;
  index: number;
  angle: number;
  power: number;
}

export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const MOANS = ['기모찌~~~!!', '아아앗~♥', '더 세게 때려줘..!!', '최고야..!!', '쭈욱~ 좋아♥', '거기!! 거기야~♥'];
const TAUNT_LINES = ['이리 와, 한 방 더!', '때릴 수 있어?♥', '손이 약해~', '거기 말고~ 더 세게!'];
const ENEMY_SHOCK = ['저 미친 변태 뭐야..!', '때리기가 싫어지네...', '으악 웃지 마!', '왜 기뻐하는 거야?!'];

export class DuelModel {
  phase: Phase = 'intro';
  time = 0;
  clock = 0;
  stageIndex = 0;

  /** 일반 모드(1~4스테이지) / 무한 모드(클리어 후 해금, 4인 순환) */
  mode: DuelMode = 'normal';
  /** 무한 모드에서 해적단을 한 바퀴 돌았을 때마다 +1 */
  cycle = 0;
  /** 이번 런에서 격파한 해적 수 */
  runDefeats = 0;
  /** 이번 런에서 획득한 골드(영구 적립분) */
  goldEarned = 0;
  /** 영구 강화·장착 황금갑옷 보너스 — 로비에서 setPerks 로 넣는다 */
  perks: DuelPerks = { ...DEFAULT_PERKS };
  /** 장착 중인 황금갑옷 부위 (perks.armorParts 를 그대로 미러링) */
  equippedParts: ArmorPartId[] = [];
  /** 상점 골드 강화로 올린 부위별 레벨 (1~3, 런마다 초기화) */
  partLevels: Partial<Record<ArmorPartId, number>> = {};
  /** DEV 무적 토글 — 피해를 0으로 만든다 */
  invincible = false;
  /** 이번 러시의 스타일 — 황금도끼를 보유하면 'axe', 미보유 시 'fist' */
  rushStyle: 'axe' | 'fist' = 'axe';
  /** 설정값 — 렌더·사운드가 읽는다 */
  settings: DuelSettings = { ...DEFAULT_SETTINGS };
  /** 로비 메타 반영 콜백 (Duel.tsx 가 localStorage 에 저장) */
  onMetaEvent: ((ev: MetaEvent) => void) | null = null;

  hp: number = RULES.playerHp;
  /** 최대 HP — 샴페인으로 늘어난다 */
  maxHp: number = RULES.playerHp;
  kimochi = 0;
  haki = 100;
  gold = 0;
  enemyHp = STAGES[0].hp;

  /** 상점·승리 화면 입력 락 만료 시각 (clock 기준) */
  inputLockUntil = -1;
  /** 카리나 유혹 디버프: 이 시각까지 적이 받는 피해 +25% */
  enemyVulnUntil = -1;
  /** VIP 거북이 칩 부활 사용 여부 */
  turtleUsed = false;

  owned: Record<string, number> = {};
  offers: ShopOffer[] = [];
  rerollPrice = RULES.rerollPrice;
  shopsOpened = 0;

  guardHeld = false;
  /** 현재 눌려 있는 방어 키 — 남은 키가 없을 때만 방어를 내린다 (DKR-02) */
  readonly guardKeys = new Set<GuardKey>();
  guardPressAt = -10;
  /** 탭 입력도 최소 0.26초는 자세가 유지된다(모바일 탭 대응) */
  guardHoldUntil = -1;
  guardBrokenUntil = -1;
  hurtUntil = -1;
  enemyHurtUntil = -1;
  enemyStaggerUntil = -1;
  nextAttackAt = 0;
  tauntCooldownUntil = -1;
  tauntAt = -10;
  lastTauntHitAt = -10;
  rushGuardUntil = -1;

  patternIndex = 0;
  activeAttack: ActiveAttack | null = null;

  rushing = false;
  rushAt = -1;
  rushEndsAt = -1;
  lastSwingAt = -10;
  /** 러시 연타 입력 판정 시각 (clock 기준 — 히트스톱으로 멈추지 않는다, DKR-05) */
  lastMashAt = -10;
  /** 쿨다운 직전에 눌린 연타 입력 1회를 보관 — 쿨다운이 차는 순간 바로 타격한다 */
  private bufferedSwing = false;
  /** 같은 시각에 중복으로 들어온 입력을 버리기 위한 마지막 입력 시각 (clock) */
  private lastPressAt = -10;
  swings = 0;
  lastRushDamage = 0;

  popups: Popup[] = [];
  bursts: Burst[] = [];
  log: LogLine[] = [];
  swingsFx: SwingFx[] = [];
  hitstop = 0;
  shake = 0;
  flash = 0;
  flashTone: FxTone = 'white';
  kimochiReadyAt = -10;
  enemyDownAt = -1;
  lastTellAt = -10;
  nextId = 1;
  lastMoanAt = -10;
  lastShockAt = -10;
  koClock = -1;
  downClock = -1;

  stats: RunStats = {
    just: 0,
    guarded: 0,
    naked: 0,
    taunts: 0,
    rushes: 0,
    swings: 0,
    damageDealt: 0,
    damageTaken: 0,
    goldEarned: 0,
    kimochiEarned: 0,
    dodges: 0,
  };

  constructor(
    readonly sound: (cue: Sound) => void = () => {},
    private readonly rng: () => number = Math.random,
  ) {
    this.resetRun(0);
  }

  /** 현재 모드의 상대 목록 — 일반·무한은 밀짚모자 해적단 4인, 외해 원정은 선장 6인 */
  get lineup(): StageDef[] {
    return this.mode === 'raid' ? RAID : STAGES;
  }

  get stage(): StageDef {
    return this.lineup[this.stageIndex];
  }

  /** 현재 스테이지 번호 (1부터, 무한 모드는 바퀴 수를 이어 합산) */
  get stageNumber(): number {
    return this.cycle * this.lineup.length + this.stageIndex + 1;
  }

  /** 이번 상대의 최대 체력 — 무한 모드에서 한 바퀴 돌 때마다 35% 단단해진다 */
  get enemyMaxHp(): number {
    return Math.max(1, Math.round(this.stage.hp * Math.pow(1.35, this.cycle)));
  }

  /** 적 공격력 배수 — 무한 모드 바퀴마다 15% 상승 */
  get stagePower(): number {
    return this.stage.power * (1 + this.cycle * 0.15);
  }

  setPerks(perks: Partial<DuelPerks>) {
    const prevArmorHp = this.armorMaxHpBonus;
    this.perks = { ...this.perks, ...perks };
    if (perks.armorParts !== undefined) {
      this.equippedParts = [...new Set(perks.armorParts)].filter(isArmorPartId);
    }
    if (this.phase !== 'intro') {
      // 상점에서 흉갑을 새로 장착/해제하면 최대 체력도 그 차이만큼 따라 움직인다.
      // DKR-04: 착탈은 최대 체력만 조정한다 — 장착 시 현재 체력을 함께 올리면
      // 벗었다 입을 때마다 무료 회복이 무한 반복되므로, 해제로 줄어든 새 상한을
      // 넘는 만큼만 깎고 장착 시에는 현재 체력을 그대로 둔다.
      const delta = this.armorMaxHpBonus - prevArmorHp;
      if (delta !== 0) {
        this.maxHp = Math.max(1, this.maxHp + delta);
        this.hp = Math.min(this.hp, this.maxHp);
      }
    }
  }

  /** 장착한 황금갑옷 부위의 합산 스탯 (강화 레벨 반영) */
  get armorStats(): ArmorStats {
    return computeArmorStats(this.equippedParts, this.partLevels);
  }

  get armorMaxHpBonus(): number {
    return computeArmorStats(this.equippedParts, this.partLevels).maxHpBonus;
  }

  get armorCount(): number {
    return this.equippedParts.length;
  }

  /** VIP 상점에서 황금도끼를 구매했으면 황금도끼 러시, 아니면 아이언 피스트 러시 */
  get hasGoldenAxe(): boolean {
    return this.has('golden-axe');
  }

  hasPart(id: ArmorPartId): boolean {
    return this.equippedParts.includes(id);
  }

  setInvincible(on: boolean) {
    this.invincible = on;
  }

  setSettings(settings: Partial<DuelSettings>) {
    this.settings = { ...this.settings, ...settings };
  }

  private emitMeta(ev: MetaEvent) {
    if (this.onMetaEvent) this.onMetaEvent(ev);
  }

  /** 골드 획득 — '도박사의 촉' 보너스를 곱해 메타로 보낸다 */
  private awardGold(base: number, reason: 'defeat' | 'clear' | 'runEnd'): number {
    const amount = Math.max(0, Math.round(base * this.perks.goldBonusMult));
    if (amount <= 0) return 0;
    this.goldEarned += amount;
    this.emitMeta({ type: 'gold', amount, reason });
    return amount;
  }

  get guardBroken() {
    return this.time < this.guardBrokenUntil;
  }

  get staggered() {
    return this.enemyHp > 0 && this.time < this.enemyStaggerUntil;
  }

  get canRush() {
    return this.kimochi >= RULES.maxKimochi && !this.rushing && this.phase === 'fight';
  }

  get canTaunt() {
    return this.phase === 'fight' && !this.rushing && this.time >= this.tauntCooldownUntil && this.enemyHp > 0;
  }

  get rushLeft() {
    return this.rushing ? Math.max(0, this.rushEndsAt - this.time) : 0;
  }

  get rushDuration() {
    return RULES.rushDuration + (this.has('axe-overload') ? 1.5 : 0);
  }

  get kimochiDisplay() {
    if (this.rushing) return Math.round((this.rushLeft / this.rushDuration) * RULES.maxKimochi);
    return Math.round(this.kimochi);
  }

  get hpRatio() {
    return clamp(this.hp / this.maxHp, 0, 1);
  }

  /** 상점·승리 화면 진입 직후 연타 스킵을 막는 입력 락 */
  get inputLocked() {
    return this.clock < this.inputLockUntil;
  }

  get inputLockLeft() {
    return Math.max(0, this.inputLockUntil - this.clock);
  }

  get armored() {
    return this.equippedParts.length > 0;
  }

  has(id: string) {
    return (this.owned[id] ?? 0) > 0;
  }

  /** VIP 상점에 늘어놓을 3개 — 황금갑옷은 전용 탭에서 고정 판매하므로 섞이지 않는다. */
  rollOffers(count = 3): ShopOffer[] {
    const pool = VIP_ITEMS.filter(it => {
      if (it.requires && !this.has(it.requires)) return false;
      if (it.unique && this.has(it.id)) return false;
      return true;
    });
    const picked: ItemDef[] = [];
    // 첫 상점에서 무기 획득 기회를 보장한다.
    const axe = pool.findIndex(item => item.id === 'golden-axe');
    if (axe >= 0 && this.shopsOpened === 1) picked.push(pool.splice(axe, 1)[0]);
    while (picked.length < count && pool.length > 0) {
      const i = Math.floor(this.rng() * pool.length) % pool.length;
      picked.push(pool.splice(i, 1)[0]);
    }
    return picked.slice(0, count).map(it => ({ id: it.id, price: it.price, sold: false }));
  }

  /** [👑 테소로 황금갑옷] 상점에서 부위 한 곳을 골드로 강화한다 (런 한정, 최대 Lv3) */
  upgradePart(id: ArmorPartId): boolean {
    if (this.phase !== 'shop' || this.inputLocked) return false;
    if (!this.hasPart(id)) return false;
    const level = this.partLevels[id] ?? 1;
    if (level >= RULES.armorPartMaxLevel) return false;
    const cost = ARMOR_PART_MAP[id].upgradeCosts[level - 1];
    if (this.gold < cost) {
      this.sound('ui');
      return false;
    }
    const prevHp = this.armorMaxHpBonus;
    this.gold -= cost;
    this.partLevels = { ...this.partLevels, [id]: level + 1 };
    const delta = this.armorMaxHpBonus - prevHp;
    if (delta !== 0) {
      // DKR-04: 강화로 최대 체력만 오른다 — 현재 체력은 상한을 넘지 않게만 맞춘다
      this.maxHp += delta;
      this.hp = Math.min(this.maxHp, this.hp);
    }
    this.sound('armor');
    this.sound('coin');
    this.flash = Math.max(this.flash, 0.3);
    this.flashTone = 'gold';
    this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 96, 'gold', 0, 90);
    this.note(ARMOR_PART_MAP[id].name + ' 강화 Lv.' + (level + 1) + ' (−' + cost + ' G)', 'gold');
    return true;
  }

  isGuarding(): boolean {
    return (
      (this.guardHeld || this.time < this.guardHoldUntil) &&
      this.phase === 'fight' &&
      !this.guardBroken &&
      this.time >= this.hurtUntil
    );
  }

  nextHit(): { at: number; weight: Weight; lead: number } | null {
    const a = this.activeAttack;
    if (!a) return null;
    const hit = a.def.hits[a.hitIndex];
    if (!hit) return null;
    return { at: hit.at, weight: hit.weight, lead: clamp(hit.at - a.elapsed, 0, 1.2) };
  }

  resetRun(stageIndex: number) {
    this.phase = 'intro';
    this.time = 0;
    this.clock = 0;
    this.stageIndex = stageIndex;
    this.mode = 'normal';
    this.cycle = 0;
    this.runDefeats = 0;
    this.goldEarned = 0;
    this.partLevels = {};
    this.invincible = false;
    this.rushStyle = 'axe';
    // 영구 강화: 맷집 단련 + 황금 흉갑 최대 체력
    this.maxHp = RULES.playerHp + this.perks.bonusHp + this.armorMaxHpBonus;
    this.hp = this.maxHp;
    this.kimochi = 0;
    this.haki = 100;
    this.gold = 0;
    this.owned = {};
    this.offers = [];
    this.rerollPrice = RULES.rerollPrice;
    this.shopsOpened = 0;
    this.inputLockUntil = -1;
    this.enemyVulnUntil = -1;
    this.turtleUsed = false;
    this.guardHeld = false;
    this.guardKeys.clear();
    this.guardPressAt = -10;
    this.guardHoldUntil = -1;
    this.guardBrokenUntil = -1;
    this.hurtUntil = -1;
    this.enemyHurtUntil = -1;
    this.enemyStaggerUntil = -1;
    this.nextAttackAt = 0;
    this.tauntCooldownUntil = -1;
    this.tauntAt = -10;
    this.lastTauntHitAt = -10;
    this.rushGuardUntil = -1;
    this.patternIndex = 0;
    this.activeAttack = null;
    this.rushing = false;
    this.rushAt = -1;
    this.rushEndsAt = -1;
    this.lastSwingAt = -10;
    this.lastMashAt = -10;
    this.bufferedSwing = false;
    this.lastPressAt = -10;
    this.swings = 0;
    this.lastRushDamage = 0;
    this.popups = [];
    this.bursts = [];
    this.log = [];
    this.swingsFx = [];
    this.hitstop = 0;
    this.shake = 0;
    this.flash = 0;
    this.flashTone = 'white';
    this.kimochiReadyAt = -10;
    this.enemyDownAt = -1;
    this.lastTellAt = -10;
    this.koClock = -1;
    this.downClock = -1;
    this.nextId = 1;
    this.enemyHp = this.stage.hp;
    this.stats = {
      just: 0,
      guarded: 0,
      naked: 0,
      taunts: 0,
      rushes: 0,
      swings: 0,
      damageDealt: 0,
      damageTaken: 0,
      goldEarned: 0,
      kimochiEarned: 0,
      dodges: 0,
    };
    this.nextAttackAt = this.stage.firstDelay;
  }

  /** 1스테이지부터 새 런 (일반 / 무한 / 외해 원정) */
  start(mode: DuelMode = 'normal') {
    this.resetRun(0);
    this.mode = mode;
    this.enemyHp = this.enemyMaxHp;
    this.phase = 'fight';
    // 영구 강화: VIP 시드머니 — 스테이지 1 시작 골드
    this.gold = Math.max(0, Math.round(this.perks.startGold));
    this.nextAttackAt = this.time + this.stage.firstDelay;
    this.sound('downbeat');
    this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 210, this.stage.name + ' 등장!', 'gold', 20, 1.1);
    this.addPopup(SPOT.dice.x, SPOT.dice.y - 200, '테소로 님, 잘 처맞겠습니다!', 'pink', 14, 1.4);
    this.note(
      (this.mode === 'endless' ? '무한 모드 시작' : this.mode === 'raid' ? '외해 원정 시작' : '런 시작') +
        ' — 맨몸으로 ' + this.stage.name + '와 대결',
      'gold',
    );
    this.emitMeta({ type: 'meet', enemy: this.stage.id, stage: this.stageNumber });
  }

  /** 테스트·디버그용: 지정한 스테이지부터 */
  startAt(index: number, mode: DuelMode = 'normal') {
    this.resetRun(0);
    this.mode = mode;
    this.stageIndex = clamp(index, 0, this.lineup.length - 1);
    this.beginStage(0);
  }

  /** DEV: 지정 스테이지부터 시작하고 바로 상점을 연다 */
  devOpenShop(index = 0) {
    this.startAt(index);
    this.openShop();
    this.inputLockUntil = -1;
  }

  /** DEV: 4스테이지 승리 화면으로 즉시 이동 (정상 격파 경로를 그대로 탄다) */
  devJumpWin() {
    this.startAt(STAGES.length - 1);
    this.enemyHp = 1;
    this.kimochi = RULES.maxKimochi;
    this.startRush();
    this.mash();
  }

  /** DEV: 패배 화면으로 즉시 이동 */
  devJumpLose() {
    this.startAt(0);
    this.hp = 1;
    this.die();
  }

  /** DEV: 보유 골드(런 골드) 설정 */
  devSetGold(amount: number) {
    this.gold = Math.max(0, Math.round(amount));
  }

  /** 상점을 닫고 다음 스테이지로 (입력 락 중에는 무시) */
  nextStage() {
    if (this.phase !== 'shop' || this.inputLocked) return;
    if (this.stageIndex >= this.lineup.length - 1) {
      if (this.mode === 'endless') {
        // 무한 모드: 루피 다음은 다시 프랑키, 한 바퀴마다 단단해진다
        this.cycle++;
        this.stageIndex = 0;
        this.beginStage(RULES.nextStageHeal);
        return;
      }
      this.phase = 'win';
      this.inputLockUntil = this.clock + RULES.shopInputLock;
      return;
    }
    this.stageIndex++;
    this.beginStage(RULES.nextStageHeal);
  }

  private beginStage(heal: number) {
    const def = this.stage;
    this.phase = 'fight';
    this.enemyHp = this.enemyMaxHp;
    this.hp = heal > 0 ? Math.min(this.maxHp, this.hp + heal) : this.maxHp;
    this.kimochi = 0;
    this.haki = 100;
    this.guardHeld = false;
    this.guardKeys.clear();
    this.guardPressAt = -10;
    this.guardHoldUntil = -1;
    this.guardBrokenUntil = -1;
    this.hurtUntil = -1;
    this.enemyHurtUntil = -1;
    this.enemyStaggerUntil = -1;
    this.enemyVulnUntil = -1;
    this.kimochiReadyAt = -10;
    this.activeAttack = null;
    this.patternIndex = 0;
    this.rushing = false;
    this.rushAt = -1;
    this.rushEndsAt = -1;
    this.lastSwingAt = -10;
    this.lastMashAt = -10;
    this.bufferedSwing = false;
    this.lastPressAt = -10;
    this.swings = 0;
    this.tauntCooldownUntil = -1;
    this.tauntAt = -10;
    this.popups = [];
    this.bursts = [];
    this.swingsFx = [];
    this.hitstop = 0;
    this.shake = 0;
    this.flash = 0;
    this.enemyDownAt = -1;
    this.nextAttackAt = this.time + def.firstDelay;
    this.sound('downbeat');
    this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 210, def.name + ' 등장!', 'gold', 20, 1.1);
    this.note('스테이지 ' + (this.stageIndex + 1) + ' — ' + def.name + ' 등장', 'gold');
    this.emitMeta({ type: 'meet', enemy: def.id, stage: this.stageNumber });
  }

  pause() {
    if (this.phase !== 'fight') return;
    this.guardHeld = false;
    this.guardKeys.clear();
    // 일시정지하면 탭 유지(0.26초)도 끝난 것으로 본다 — 다시 시작할 때 방어가 살아나면 안 된다
    this.guardHoldUntil = -1;
    this.phase = 'paused';
  }

  resume() {
    if (this.phase === 'paused') this.phase = 'fight';
  }

  // ─────────────────────────── player actions ───────────────────────────

  /** 패기 누름. 이 순간부터 justWindow 안의 적중은 저스트 패기(피해 0). */
  pressGuard(): boolean {
    if (this.phase !== 'fight' || this.rushing) return false;
    if (this.guardBroken) {
      this.addPopup(SPOT.dice.x - 92, SPOT.dice.y - 128, '패기 봉인!', 'red', 14, 0.6);
      return false;
    }
    if (this.time < this.hurtUntil) return false;
    const cost = this.hakiCost(RULES.guardPressCost);
    if (this.haki < cost) {
      this.breakGuard();
      return false;
    }
    this.haki = Math.max(0, this.haki - cost);
    this.guardHeld = true;
    this.guardPressAt = this.time;
    this.guardHoldUntil = this.time + RULES.guardTapHold;
    this.sound('ui');
    return true;
  }

  /** 방어를 완전히 내린다 (터치 버튼 해제·일시정지·화면 이탈 등) */
  releaseGuard() {
    this.guardKeys.clear();
    this.guardHeld = false;
  }

  /**
   * 방어 키 하나를 눌렀다 — 키를 Set에 넣고 패기를 편다.
   * 이미 다른 방어 키가 눌려 있어도 그대로 방어 자세가 유지된다 (DKR-02).
   */
  pressGuardKey(key: GuardKey): boolean {
    const ok = this.pressGuard();
    if (ok) this.guardKeys.add(key);
    else this.guardKeys.delete(key);
    return ok;
  }

  /**
   * 방어 키 하나를 뗐다 — 아직 다른 방어 키가 눌려 있으면 방어를 유지하고,
   * 마지막 방어 키가 떨어질 때만 내린다 (DKR-02).
   */
  releaseGuardKey(key: GuardKey) {
    this.guardKeys.delete(key);
    if (this.guardKeys.size === 0) this.guardHeld = false;
  }

  setGuard(on: boolean) {
    if (on) this.pressGuard();
    else this.releaseGuard();
  }

  /** 패기 소모 — 타나카 씨(−30%) × 황금 각반(−15%) */
  hakiCost(base: number) {
    const tanaka = this.has('tanaka') ? RULES.tanakaCostScale : 1;
    return base * tanaka * this.armorStats.hakiCostMult;
  }

  /** 도발 — 적을 빡치게 해 즉시 강공격을 끌어낸다. */
  taunt(): boolean {
    if (!this.canTaunt) {
      if (this.phase === 'fight') this.addPopup(SPOT.dice.x - 92, SPOT.dice.y - 124, '도발 쿨다운', 'white', 11, 0.5);
      return false;
    }
    this.tauntCooldownUntil = this.time + RULES.tauntCooldown * this.armorStats.tauntCooldownMult;
    this.tauntAt = this.time;
    this.stats.taunts++;
    this.guardHeld = false;
    this.guardKeys.clear();
    this.activeAttack = null;
    this.enemyStaggerUntil = -1;
    const line = TAUNT_LINES[Math.floor(this.rng() * TAUNT_LINES.length) % TAUNT_LINES.length];
    this.addPopup(SPOT.dice.x - 4, SPOT.dice.y - 232, line, 'pink', 15, 0.9);
    this.addBurst('heart', SPOT.dice.x - 70, SPOT.dice.y - 122, 'pink', 0, 46);
    if (this.has('carina')) {
      this.enemyVulnUntil = this.time + RULES.carinaVulnTime;
      this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 214, '유혹! 받는 피해 +25%', 'pink', 15, 1.0);
      this.note('카리나의 유혹 — ' + this.stage.name + ' 4초간 받는 피해 +25%', 'pink');
    }
    this.note('도발 — ' + this.stage.name + '이(가) 빡쳐서 강공격', 'pink');
    this.flash = Math.max(this.flash, 0.12);
    this.flashTone = 'pink';
    this.sound('taunt');
    // 적이 빡쳐서 즉시 강공격
    this.activeAttack = {
      def: {
        id: 'taunt-' + this.stage.id,
        name: this.stage.name + ' 격노 강타',
        kind: 'punch',
        gap: 0.9,
        hits: [{ at: RULES.tauntWindup, weight: 'heavy' }],
        line: '도발에 빡친 강공격. 맨몸으로 맞으면 기모찌 2배!',
        taunt: true,
      },
      elapsed: 0,
      hitIndex: 0,
      justHits: 0,
      guardedHits: 0,
      nakedHits: 0,
      lastImpact: -1,
    };
    this.lastTellAt = this.time;
    this.sound('tellHeavy');
    return true;
  }

  /** 러시 피해 배율 — 황금도끼(+25%) × 황금 건틀릿(+20%) × 길드 테소로(10G당 +5%) */
  rushDamageMult() {
    const armor = this.armorStats.rushDamageMult;
    const guild = this.has('guild-tesoro') ? 1 + Math.floor(this.gold / 10) * 0.05 : 1;
    return armor * guild * (this.hasGoldenAxe ? 1.25 : 1);
  }

  /**
   * 필살기 러시 발동 — 기모찌 100%에서만.
   * VIP 상점에서 황금도끼를 구매했으면 '황금도끼 러시!', 아니면 '아이언 피스트 러시!'
   * (주사위 박치기 피니시)로 갈린다.
   */
  startRush(): boolean {
    if (!this.canRush) return false;
    const useAxe = this.hasGoldenAxe;
    this.rushStyle = useAxe ? 'axe' : 'fist';
    this.rushing = true;
    this.rushAt = this.time;
    this.rushEndsAt = this.time + this.rushDuration;
    this.activeAttack = null;
    this.guardHeld = false;
    this.guardKeys.clear();
    this.swings = 0;
    this.lastSwingAt = -10;
    this.lastMashAt = -10;
    this.bufferedSwing = false;
    this.lastPressAt = -10;
    this.stats.rushes++;
    this.kimochi = 0;
    this.rushGuardUntil = this.time + (this.has('maso-lung') ? RULES.rushGuardTime : 0);
    this.flash = 0.55;
    this.flashTone = useAxe ? 'gold' : 'teal';
    this.shake = 13;
    this.kimochiReadyAt = -10;
    if (useAxe) {
      this.addPopup(SPOT.dice.x + 4, SPOT.dice.y - 236, '황금도끼 러시!!', 'gold', 26, 1.2);
      this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 96, 'gold', 0, 90);
      this.addBurst('shock', SPOT.dice.x + 20, SPOT.dice.y - 104, 'gold', 0, 90);
      this.addBurst('heart', SPOT.dice.x + 72, SPOT.dice.y - 110, 'pink', 0, 60);
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 258, '테소로 님의 갑옷이 빛난다!', 'gold', 12, 1.1);
      this.sound('rushStart');
    } else {
      this.addPopup(SPOT.dice.x + 4, SPOT.dice.y - 236, '아이언 피스트 러시!!', 'white', 26, 1.2);
      this.addPopup(SPOT.dice.x + 4, SPOT.dice.y - 210, '주사위 박치기 피니시!', 'teal', 14, 1.3);
      this.addBurst('fist', SPOT.dice.x, SPOT.dice.y - 100, 'white', 0, 84);
      this.addBurst('shock', SPOT.dice.x + 20, SPOT.dice.y - 104, 'teal', 0, 84);
      this.sound('fistRushStart');
    }
    this.note(useAxe ? '황금도끼 러시!!' : '맨몸 필살기 — 아이언 피스트 러시!', useAxe ? 'gold' : 'white');
    return true;
  }

  /**
   * 러시 중 연타. 쿨다운(75ms)은 히트스톱에 멈추지 않는 clock 을 기준으로 한다 (DKR-05).
   * 쿨다운 직전에 들어온 입력 1회는 보관했다가 쿨다운이 차는 즉시 타격하고,
   * 같은 시각에 중복으로 들어온 입력은 버린다 — 30/60/120fps 모두에서 입력 손실이 없다.
   */
  mash(): boolean {
    if (!this.rushing || this.phase !== 'fight') return false;
    if (this.clock === this.lastPressAt) return false;
    this.lastPressAt = this.clock;
    const due = this.lastMashAt + RULES.rushSwingGap;
    if (this.clock + 1e-8 < due) {
      this.bufferedSwing = true;
      return false;
    }
    return this.performSwing(this.clock);
  }

  /** 보관된 연타 입력을 쿨다운 도래 시각에 맞춰 소비한다 (clock 기준) */
  private flushBufferedSwing() {
    if (!this.bufferedSwing || !this.rushing) return;
    const due = this.lastMashAt + RULES.rushSwingGap;
    if (this.clock + 1e-8 < due) return;
    // 러시 종료는 게임 시간(time) 기준이므로, 종료 직전 프레임에서 버퍼를 터뜨리지 않는다.
    if (this.time + 1e-8 >= this.rushEndsAt) {
      this.bufferedSwing = false;
      return;
    }
    this.performSwing(due);
  }

  private performSwing(at: number) {
    this.bufferedSwing = false;
    this.lastMashAt = at;
    this.lastSwingAt = this.time;
    this.swings++;
    this.stats.swings++;
    const growth = Math.min(7, Math.floor(this.swings / RULES.rushGrowthEvery));
    const dmg = Math.max(1, Math.round((RULES.rushBaseDamage + growth) * this.perks.rushBaseMult * this.rushDamageMult()));
    this.lastRushDamage = dmg;
    this.swingStrike(dmg);
    return true;
  }

  private swingStrike(dmg: number) {
    const angle = -1.2 + ((this.swings * 2.399963) % 2.4) - 1.2;
    this.swingsFx.push({ at: this.time, index: this.swings, angle, power: dmg });
    this.swingsFx = this.swingsFx.filter(s => this.time - s.at < 0.26).slice(-12);
    const useAxe = this.rushStyle === 'axe';
    this.hitEnemy(dmg, useAxe ? 'axe' : 'fist', angle);
    if (this.phase !== 'fight') return;
    this.hitstop = Math.max(this.hitstop, 0.045);
    // 연타가 이어질수록 카메라가 더 거세게 떨린다
    this.shake = Math.max(this.shake, 5 + Math.min(7, this.swings / 5));
    const e = SPOT.enemy;
    this.addBurst(useAxe ? 'gold' : 'fist', e.x - 10 + Math.sin(this.swings * 1.7) * 14, e.y - 108 + Math.cos(this.swings * 1.3) * 10, useAxe ? 'gold' : 'white', angle, 56 + Math.min(34, this.swings * 2));
    if (this.swings % 3 === 0) {
      this.addBurst(useAxe ? 'axe' : 'fist', e.x, e.y - 104, useAxe ? 'white' : 'teal', angle + 0.9, 88);
    }
    if (this.has('axe-overload')) this.addBurst('heart', SPOT.enemy.x - 62, SPOT.enemy.y - 112, 'pink', 0, 54);
    if (this.has('pain-vamp')) {
      this.hp = Math.min(this.maxHp, this.hp + 1);
      this.addPopup(SPOT.dice.x + 96, SPOT.dice.y - 150, '+1', 'teal', 11, 0.4);
    }
    this.sound(useAxe ? 'axeHit' : 'fistHit');
  }

  // ─────────────────────────── shop ───────────────────────────

  openShop() {
    this.phase = 'shop';
    this.shopsOpened++;
    this.inputLockUntil = this.clock + RULES.shopInputLock;
    this.rerollPrice = RULES.rerollPrice;
    this.offers = this.rollOffers(3);
    this.addGold(RULES.clearGold);
    this.sound('stageClear');
    this.addPopup(SPOT.dice.x + 4, SPOT.dice.y - 236, '그란 테소로 상점 오픈!', 'gold', 18, 1.4);
    this.note('그란 테소로 상점 오픈 — 골드 ' + this.gold, 'gold');
  }

  buyOffer(index: number): boolean {
    if (this.phase !== 'shop' || this.inputLocked) return false;
    const offer = this.offers[index];
    if (!offer || offer.sold) return false;
    if (this.gold < offer.price) {
      this.sound('ui');
      return false;
    }
    this.gold -= offer.price;
    offer.sold = true;
    this.owned[offer.id] = (this.owned[offer.id] ?? 0) + 1;
    const item = ITEM_MAP[offer.id];
    this.sound('buy');
    this.sound('coin');
    this.note(item ? item.name + ' 구매 (−' + offer.price + ' G)' : '구매', 'gold');
    this.emitMeta({ type: 'item', id: offer.id });
    return true;
  }

  reroll(): boolean {
    if (this.phase !== 'shop' || this.inputLocked) return false;
    if (this.gold < this.rerollPrice) {
      this.sound('ui');
      return false;
    }
    this.gold -= this.rerollPrice;
    this.rerollPrice += 2;
    this.offers = this.rollOffers(3);
    this.sound('coin');
    return true;
  }

  leaveShop(): boolean {
    if (this.phase !== 'shop' || this.inputLocked) return false;
    this.sound('ui');
    this.nextStage();
    return true;
  }

  // ─────────────────────────── simulation ───────────────────────────

  step(raw: number) {
    const dt = clamp(raw, 0, 0.05);
    this.clock += dt;
    this.shake = Math.max(0, this.shake - dt * 52);
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.popups = this.popups.filter(p => this.clock - p.at < p.life);
    this.bursts = this.bursts.filter(b => this.clock - b.at < 1.0);
    if (this.phase !== 'fight') return;
    // 히트스톱은 게임 시간(time)만 멈추고 입력 쿨다운(clock)은 계속 흘러간다 (DKR-05).
    // 프레임이 굵어도(30fps) 히트스톱이 과도하게 길어지지 않도록 남은 프레임 시간을 이어서 쓴다.
    let gameDt = dt;
    if (this.hitstop > 0) {
      const frozen = Math.min(this.hitstop, dt);
      this.hitstop = Math.max(0, this.hitstop - frozen);
      gameDt = dt - frozen;
    }
    if (gameDt <= 1e-9) {
      // 이번 프레임은 전부 히트스톱 — 게임 시간은 멈췄지만 입력 쿨다운(clock)은 흘러가므로
      // 보관된 연타가 있으면 쿨다운 도래 시각에 맞춰 터뜨린다.
      if (this.rushing) this.flushBufferedSwing();
      return;
    }
    this.time += gameDt;

    // 패기 게이지 (타나카 씨의 통과통과 열매 — 소모 −30%)
    if (this.isGuarding()) {
      this.haki = Math.max(0, this.haki - this.hakiCost(RULES.guardDrain) * gameDt);
      if (this.haki <= 0) this.breakGuard();
    } else if (!this.guardHeld) {
      // 영구 강화: 무장색 숙련 — 패기 게이지 회복 +12%/레벨
      this.haki = Math.min(100, this.haki + RULES.guardRegen * this.perks.hakiRegenMult * gameDt);
    }

    if (this.rushing) {
      this.flushBufferedSwing();
      if (this.rushing && this.time + 1e-8 >= this.rushEndsAt) this.endRush();
      return;
    }

    if (this.enemyHp <= 0) return;
    if (this.activeAttack) {
      this.updateAttack(gameDt);
      return;
    }
    if (this.time < this.enemyStaggerUntil) return;
    if (this.time >= this.nextAttackAt) this.startAttack();
  }

  private startAttack() {
    const list = this.stage.patterns;
    const def = list[this.patternIndex % list.length];
    this.patternIndex++;
    this.activeAttack = {
      def,
      elapsed: 0,
      hitIndex: 0,
      justHits: 0,
      guardedHits: 0,
      nakedHits: 0,
      lastImpact: -1,
    };
    this.lastTellAt = this.time;
    this.sound(def.hits[0].weight === 'heavy' ? 'tellHeavy' : 'tell');
  }

  private updateAttack(dt: number) {
    const a = this.activeAttack;
    if (!a) return;
    a.elapsed += dt;
    while (a.hitIndex < a.def.hits.length && a.elapsed >= a.def.hits[a.hitIndex].at) {
      const hit = a.def.hits[a.hitIndex];
      a.hitIndex++;
      this.resolveHit(hit.weight, a);
      if (this.phase !== 'fight') return;
      if (this.rushing) {
        this.activeAttack = null;
        return;
      }
    }
    const last = a.def.hits[a.def.hits.length - 1];
    if (a.elapsed >= last.at + a.def.gap) {
      const bonus = a.nakedHits >= 2 ? 0.3 : 0;
      this.activeAttack = null;
      this.nextAttackAt = this.time + a.def.gap + bonus;
    }
  }

  /** 맨몸 피격 기모찌 배수 — HP·무게·도발·아이템 */
  kimochiMultiplier(weight: Weight, taunt: boolean, ratio = this.hpRatio): number {
    let m = 1 + (1 - ratio) * RULES.lowHpBonus;
    if (weight === 'heavy') m *= RULES.heavyBonus;
    if (taunt) m *= RULES.tauntBonus;
    if (this.has('near-death') && ratio <= 0.35) m *= 2;
    if (this.has('glass-blessing')) m *= 1.8;
    // 황금 건틀릿: 기모찌 획득 +15%
    m *= this.armorStats.kimochiGainMult;
    // 영구 강화: 변태 기질 — 기본 기모찌 획득량 +10%/레벨
    m *= this.perks.kimochiGainMult;
    return m;
  }

  /** 받는 피해 — 적 파워·갑옷·유리몸·맷집 */
  incomingDamage(weight: Weight, taunt: boolean): number {
    if (this.invincible) return 0;
    const base = taunt ? RULES.naked.taunt : RULES.naked[weight];
    let dmg = base * this.stagePower;
    if (this.has('glass-blessing')) dmg *= 1.3;
    // 황금 견갑(−10%) · 황금 흉갑(−15%) 합산
    dmg *= this.armorStats.damageTakenMult;
    if (this.has('steel-hide') && this.rng() < 0.3) dmg *= 0.5;
    if (this.guardBroken) dmg *= RULES.guardBrokenDamage;
    return Math.max(1, Math.round(dmg));
  }

  /** 바카라 잭팟 — 피격 시 15% 확률 +10G */
  private rollJackpot() {
    if (!this.has('baraka')) return;
    if (this.rng() >= RULES.barakaJackpot) return;
    this.addGold(RULES.barakaJackpotGold);
    this.addPopup(SPOT.dice.x + 104, SPOT.dice.y - 186, '잭팟! +' + RULES.barakaJackpotGold + 'G', 'gold', 16, 0.9);
    this.addBurst('coin', SPOT.dice.x + 70, SPOT.dice.y - 120, 'gold', 0, 40);
    this.note('바카라 잭팟! +' + RULES.barakaJackpotGold + 'G', 'gold');
  }

  private resolveHit(weight: Weight, a: ActiveAttack) {
    const taunt = !!a.def.taunt;
    const guarding = this.isGuarding();
    const pressedRecently = this.time - this.guardPressAt <= RULES.justWindow;

    // ── 바카라(럭키럭키 열매): 25% 확률로 적 공격이 빗나간다. 빗나가도 기모찌 50%.
    if (this.has('baraka') && this.rng() < RULES.barakaDodge) {
      this.stats.dodges++;
      const ratioBefore = this.hpRatio;
      const base = taunt ? RULES.kimochiBase.taunt : RULES.kimochiBase[weight];
      const gain = Math.round(base * this.kimochiMultiplier(weight, taunt, ratioBefore) * RULES.barakaDodgeKimochi);
      this.gainKimochi(gain, 'naked');
      this.addPopup(SPOT.dice.x - 96, SPOT.dice.y - 136, '럭키럭키! 빗나감', 'gold', 16, 0.85);
      this.addBurst('just', SPOT.dice.x - 74, SPOT.dice.y - 110, 'gold', 0, 44);
      this.note('바카라 회피! 기모찌 +' + gain, 'gold');
      this.sound('ui');
      return;
    }

    if (guarding && pressedRecently) {
      // ── 저스트 패기: 살아남기. 기모찌는 거의 차지 않는다.
      this.stats.just++;
      a.justHits++;
      this.gainHaki(8);
      this.gainKimochi(Math.round((taunt ? 6 : WEIGHTS[weight].kimochi.just) * this.perks.kimochiGainMult), 'just');
      this.hitstop = Math.max(this.hitstop, weight === 'heavy' ? 0.1 : 0.07);
      this.shake = Math.max(this.shake, weight === 'heavy' ? 8 : 5);
      this.flash = Math.max(this.flash, 0.14);
      this.flashTone = 'blue';
      this.addBurst('just', SPOT.dice.x - 44, SPOT.dice.y - 108, 'teal', 0, weight === 'heavy' ? 64 : 48);
      this.addPopup(SPOT.dice.x - 66, SPOT.dice.y - 230, '저스트 패기!', 'gold', 20, 0.85);
      this.sound('guardJust');
      this.addGold(RULES.parryGold);

      // 해루석 수갑: 저스트 패기 성공 시 적 1.2초 기절
      const stun = this.has('seastone-cuffs') ? RULES.seastoneStun : 0.22;
      this.enemyStaggerUntil = Math.max(this.enemyStaggerUntil, this.time + stun);
      if (this.has('seastone-cuffs')) {
        this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 216, '해루석 수갑! 기절', 'blue', 14, 0.9);
        this.addBurst('shock', SPOT.enemy.x, SPOT.enemy.y - 110, 'blue', 0, 70);
      }
      // 타나카 씨(통과통과 열매): 바닥에서 튀어나와 추가타 피해
      if (this.has('tanaka')) {
        this.addPopup(SPOT.enemy.x - 40, SPOT.enemy.y - 176, '통과통과 추가타!', 'teal', 15, 0.9);
        this.addBurst('shock', SPOT.enemy.x, SPOT.enemy.y - 60, 'teal', 0, 80);
        this.hitEnemy(RULES.tanakaBonusHit, 'bonus', 0.4);
      }
      return;
    }

    if (guarding) {
      // ── 일반 가드: 피해 경감, 기모찌 소량
      const dmg = this.invincible ? 0 : Math.max(1, Math.round(this.incomingDamage(weight, taunt) * RULES.guardDamageScale));
      this.hp = Math.max(0, this.hp - dmg);
      this.stats.damageTaken += dmg;
      this.stats.guarded++;
      a.guardedHits++;
      this.gainKimochi(Math.round(WEIGHTS[weight].kimochi.guarded * this.perks.kimochiGainMult), 'guard');
      this.haki = Math.max(0, this.haki - this.hakiCost(8));
      this.hitstop = Math.max(this.hitstop, 0.05);
      this.shake = Math.max(this.shake, 4);
      this.addBurst('guard', SPOT.dice.x - 46, SPOT.dice.y - 104, 'blue', 0, 40);
      this.addPopup(SPOT.dice.x - 92, SPOT.dice.y - 144, '가드', 'blue', 16, 0.65);
      this.sound('guardNormal');
      if (this.haki <= 0) this.breakGuard();
      this.rollJackpot();
      if (this.hp <= 0) this.handleZeroHp();
      return;
    }

    // ── 맨몸 피격: 이 게임의 본체. 아플수록 기모찌가 터진다.
    // 배수는 '이 blow를 맞기 직전'의 HP로 계산한다 — 빈사에서 맞는 한 방이 가장 짜릿하다.
    const ratioBefore = this.hpRatio;
    const dmg = this.incomingDamage(weight, taunt);
    this.hp = Math.max(0, this.hp - dmg);
    this.stats.damageTaken += dmg;
    this.stats.naked++;
    a.nakedHits++;
    this.lastTauntHitAt = taunt ? this.time : this.lastTauntHitAt;
    const base = taunt ? RULES.kimochiBase.taunt : RULES.kimochiBase[weight];
    let gain = Math.round(base * this.kimochiMultiplier(weight, taunt, ratioBefore));
    if (taunt && this.has('taunt-addict')) {
      gain *= 2;
      this.hp = Math.min(this.maxHp, this.hp + 4);
      this.addPopup(SPOT.dice.x + 98, SPOT.dice.y - 180, '중독! +4', 'teal', 12, 0.7);
    }
    this.gainKimochi(gain, 'naked');
    this.note('맨몸 피격 ' + weight + (taunt ? ' · 도발' : '') + ' — 기모찌 +' + gain + ' (피해 ' + dmg + ')', taunt ? 'pink' : 'white');

    this.hurtUntil = this.time + RULES.hurtLock;
    this.guardHeld = false;
    this.hitstop = Math.max(this.hitstop, weight === 'heavy' ? 0.13 : 0.07);
    this.shake = Math.max(this.shake, weight === 'heavy' ? 12 : 8);
    this.flash = Math.max(this.flash, weight === 'heavy' ? 0.3 : 0.18);
    this.flashTone = 'pink';
    // 이펙트는 얼굴을 가리지 않도록 좌우로 분산
    this.addBurst('naked', SPOT.dice.x - 76, SPOT.dice.y - 118, 'pink', 0, weight === 'heavy' ? 58 : 42);
    this.addBurst('heart', SPOT.dice.x + 78, SPOT.dice.y - 118, 'pink', 0, weight === 'heavy' ? 64 : 46);

    // 씹변태 연출 총동원 — 대사 말풍선은 머리 위로
    const moan = MOANS[Math.floor(this.time * 7 + this.stats.naked) % MOANS.length];
    if (this.clock - this.lastMoanAt > 0.28) {
      this.lastMoanAt = this.clock;
      const sway = this.stats.naked % 2 ? 26 : -26;
      this.addPopup(SPOT.dice.x + sway, SPOT.dice.y - 240 - (this.stats.naked % 3) * 14, moan, 'pink', taunt ? 26 : weight === 'heavy' ? 23 : 19, 0.95);
      this.sound('kimochi');
    }
    this.addPopup(SPOT.dice.x + 106, SPOT.dice.y - 156, '기모찌 +' + gain, 'gold', 15, 0.85);
    this.addPopup(SPOT.dice.x - 102, SPOT.dice.y - 148, '−' + dmg, 'red', 18, 0.8);
    this.sound('naked');
    // 황금 각반: 맨몸 피격 골드 +2G
    this.addGold((taunt ? RULES.tauntGold : RULES.nakedGold) + this.armorStats.nakedGoldBonus);
    this.rollJackpot();

    // 적이 경악한다
    if (this.clock - this.lastShockAt > 1.4 && (taunt || this.kimochi > 45 || this.stats.naked % 3 === 0)) {
      this.lastShockAt = this.clock;
      const shock = ENEMY_SHOCK[Math.floor(this.rng() * ENEMY_SHOCK.length) % ENEMY_SHOCK.length];
      this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 212, shock, 'white', 13, 1.1);
    }
    if (this.hp <= 0) this.handleZeroHp();
  }

  /** HP 0 도달 — VIP 거북이 칩이 있으면 1회 부활(HP 40%, 기모찌 100%) */
  private handleZeroHp() {
    if (this.hp <= 0 && this.has('turtle-chip') && !this.turtleUsed) {
      this.turtleUsed = true;
      this.hp = Math.max(1, Math.round(this.maxHp * RULES.reviveHpRatio));
      this.kimochi = RULES.maxKimochi;
      this.kimochiReadyAt = this.time;
      this.guardBrokenUntil = -1;
      this.flash = 0.5;
      this.flashTone = 'teal';
      this.shake = Math.max(this.shake, 11);
      this.addPopup(SPOT.dice.x + 2, SPOT.dice.y - 238, 'VIP 거북이 칩 부활!', 'teal', 20, 1.3);
      this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 100, 'teal', 0, 90);
      this.note('VIP 거북이 칩 발동 — HP ' + this.hp + ', 기모찌 100%', 'teal');
      this.sound('chargeReady');
      return;
    }
    if (this.hp <= 0) this.die();
  }

  private breakGuard() {
    this.guardHeld = false;
    // 패기가 바닥나 방어가 깨지면 눌려 있던 키도 모두 무효 — 다시 눌러야 선다
    this.guardKeys.clear();
    this.guardHoldUntil = -1;
    this.haki = 0;
    if (this.guardBroken) return;
    this.guardBrokenUntil = this.time + RULES.guardBreak;
    this.addPopup(SPOT.dice.x - 92, SPOT.dice.y - 128, '패기 붕괴!', 'red', 18, 0.9);
    this.addBurst('break', SPOT.dice.x - 60, SPOT.dice.y - 100, 'red', 0, 52);
    this.sound('guardBreak');
    this.shake = Math.max(this.shake, 6);
  }

  private gainHaki(n: number) {
    this.haki = Math.min(100, this.haki + n);
  }

  private gainKimochi(n: number, source: 'naked' | 'just' | 'guard') {
    if (n <= 0 || this.rushing) return;
    const before = this.kimochi;
    this.kimochi = Math.min(RULES.maxKimochi, this.kimochi + n);
    if (source === 'naked') this.stats.kimochiEarned += n;
    if (this.kimochi >= RULES.maxKimochi && before < RULES.maxKimochi && this.time > this.kimochiReadyAt) {
      this.kimochiReadyAt = this.time + 1.0;
      this.sound('chargeReady');
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 232, '기모찌 MAX!', 'gold', 22, 1.0);
      this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 100, 'gold', 0, 80);
    }
  }

  private endRush() {
    const bossAlive = this.enemyHp > 0;
    const useAxe = this.rushStyle === 'axe';
    this.rushing = false;
    this.rushAt = -1;
    this.rushEndsAt = this.time;
    this.kimochi = 0;
    const totalSwings = this.swings;
    this.swings = 0;
    this.bufferedSwing = false;
    if (!bossAlive) return;
    const bonus = Math.min(RULES.rushFinisherMaxBonus, totalSwings);
    const dmg = Math.max(1, Math.round((RULES.rushFinisher + bonus) * this.rushDamageMult()));
    this.swingsFx.push({ at: this.time, index: 0, angle: 1.7, power: 2.5 });
    this.hitEnemy(dmg, useAxe ? 'finisher' : 'headbutt', 1.7);
    if (this.phase !== 'fight') return;
    this.hitstop = Math.max(this.hitstop, 0.28);
    this.shake = Math.max(this.shake, 20);
    this.flash = Math.max(this.flash, 0.52);
    this.flashTone = useAxe ? 'gold' : 'teal';
    this.enemyStaggerUntil = this.time + 0.9;
    this.nextAttackAt = this.time + 1.2;
    if (useAxe) {
      this.sound('axeFinisher');
      this.note('황금도끼 마무리 일격 ' + dmg, 'gold');
    } else {
      this.sound('fistFinisher');
      this.note('주사위 박치기 피니시! ' + dmg, 'teal');
    }
  }

  private hitEnemy(dmg: number, kind: 'axe' | 'fist' | 'finisher' | 'headbutt' | 'bonus', angle: number) {
    const e = SPOT.enemy;
    // 카리나의 유혹: 적이 받는 피해 +25%
    const final = this.enemyVulnUntil > this.time ? Math.max(1, Math.round(dmg * (1 + RULES.carinaVulnBonus))) : dmg;
    this.enemyHp = Math.max(0, this.enemyHp - final);
    this.stats.damageDealt += final;
    this.enemyHurtUntil = this.time + 0.16;
    if (kind === 'finisher') {
      this.addPopup(e.x, e.y - 208, '−' + final, 'gold', 32, 1.2);
      this.addBurst('finisher', e.x, e.y - 108, 'gold', angle, 150);
      this.addBurst('gold', e.x, e.y - 108, 'gold', angle, 150);
      this.addBurst('shock', e.x, e.y - 108, 'gold', 0, 150);
      this.addBurst('heart', e.x, e.y - 108, 'pink', 0, 110);
    } else if (kind === 'headbutt') {
      this.addPopup(e.x, e.y - 208, '−' + final, 'teal', 32, 1.2);
      this.addBurst('headbutt', e.x, e.y - 108, 'teal', angle, 150);
      this.addBurst('shock', e.x, e.y - 108, 'white', 0, 140);
      this.addBurst('heart', e.x, e.y - 108, 'pink', 0, 100);
    } else if (kind === 'bonus') {
      this.addPopup(e.x - 20 + Math.sin(this.time * 40) * 14, e.y - 176, '−' + final, 'teal', 18, 0.65);
      this.addBurst('shock', e.x, e.y - 96, 'teal', 0, 70);
      this.addBurst('fist', e.x, e.y - 104, 'teal', angle, 62);
    } else if (kind === 'fist') {
      this.addPopup(e.x + Math.sin(this.time * 44) * 22, e.y - 178, '−' + final, 'white', 15 + Math.min(8, final), 0.55);
      this.addBurst('fist', e.x, e.y - 104, 'white', angle, 66);
    } else {
      this.addPopup(e.x + Math.sin(this.time * 44) * 22, e.y - 178, '−' + final, 'white', 15 + Math.min(8, final), 0.55);
      this.addBurst('axe', e.x, e.y - 104, 'gold', angle, 66);
    }
    if (this.enemyHp <= 0) this.enemyDefeated();
  }

  private die() {
    this.hp = 0;
    this.koClock = this.clock;
    this.phase = 'lose';
    this.guardHeld = false;
    this.activeAttack = null;
    this.rushing = false;
    this.inputLockUntil = this.clock + RULES.shopInputLock;
    this.addBurst('ko', SPOT.dice.x, SPOT.dice.y - 80, 'red', 0, 86);
    this.shake = Math.max(this.shake, 14);
    this.flash = 0.4;
    this.flashTone = 'red';
    this.sound('lose');
    // 런 종료 보상 — 도달한 스테이지가 높을수록 칩을 더 준다
    const runEndGold = runEndLoseGold(this.stageNumber);
    this.awardGold(runEndGold, 'runEnd');
    this.emitMeta({ type: 'runEnd', result: 'lose', stage: this.stageNumber, runDefeats: this.runDefeats });
  }

  private enemyDefeated() {
    this.enemyHp = 0;
    this.activeAttack = null;
    this.rushing = false;
    this.enemyDownAt = this.time;
    this.downClock = this.clock;
    this.hitstop = 0.22;
    this.shake = 16;
    this.flash = 0.46;
    this.flashTone = 'gold';
    this.addBurst('ko', SPOT.enemy.x, SPOT.enemy.y - 100, 'gold', 0, 110);
    this.addBurst('finisher', SPOT.enemy.x, SPOT.enemy.y - 108, 'gold', 1.2, 130);
    this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 212, '격파!', 'gold', 30, 1.5);
    this.sound('bossDown');
    this.addGold(RULES.defeatGold);
    this.note(this.stage.name + ' 격파! +' + RULES.defeatGold + ' G', 'gold');

    // 골드: 적 격파 + 스테이지 클리어
    this.runDefeats++;
    this.awardGold(GOLD_REWARDS.defeat, 'defeat');
    this.awardGold(GOLD_REWARDS.clear, 'clear');
    this.emitMeta({
      type: 'defeat',
      enemy: this.stage.id,
      stage: this.stageNumber,
      runDefeats: this.runDefeats,
    });

    // 그란 테소로 샴페인: 스테이지 클리어 시 HP 40 회복 + 최대 체력 +15
    if (this.has('champagne')) {
      this.maxHp += RULES.champagneMaxHp;
      this.hp = Math.min(this.maxHp, this.hp + RULES.champagneHeal);
      this.addPopup(SPOT.dice.x + 2, SPOT.dice.y - 232, '샴페인! HP +' + RULES.champagneHeal + ' · 최대 HP +' + RULES.champagneMaxHp, 'gold', 14, 1.4);
      this.addBurst('heart', SPOT.dice.x + 70, SPOT.dice.y - 120, 'gold', 0, 50);
      this.note('그란 테소로 샴페인 — HP ' + this.hp + '/' + this.maxHp, 'gold');
    }

    if (this.stageIndex >= this.lineup.length - 1 && this.mode !== 'endless') {
      // 일반 마지막 상대(루피) 또는 외해 원정 마지막 선장(브라인) 격파 → 완전 클리어. 자동 루프하지 않고 승리 화면으로.
      this.phase = 'win';
      this.rushAt = -1;
      this.rushEndsAt = -1;
      this.inputLockUntil = this.clock + RULES.shopInputLock;
      this.sound('win');
      this.awardGold(GOLD_REWARDS.runEndWin, 'runEnd');
      this.emitMeta({
        type: 'runEnd',
        result: 'win',
        stage: this.stageNumber,
        runDefeats: this.runDefeats,
      });
    } else {
      // 무한 모드는 4단계 격파 후에도 상점을 열고 다음 바퀴로 이어진다
      this.openShop();
    }
  }

  private addGold(n: number) {
    const amount = Math.round(n * (this.has('guild-tesoro') ? 1.5 : 1));
    if (amount <= 0) return;
    this.gold += amount;
    this.stats.goldEarned += amount;
    this.sound('coin');
    this.addBurst('coin', SPOT.dice.x + 70, SPOT.dice.y - 124, 'gold', 0, 30);
  }

  // ─────────────────────────── fx helpers ───────────────────────────

  note(text: string, tone: FxTone = 'white') {
    this.log.unshift({ text, tone, at: this.clock });
    if (this.log.length > 30) this.log.pop();
    const max = 40;
    if (this.popups.length > max) this.popups.splice(0, this.popups.length - max);
  }

  addPopup(x: number, y: number, text: string, tone: FxTone, size: number, life = 0.8) {
    this.popups.push({ x, y, text, tone, at: this.clock, size, life });
  }

  addBurst(kind: BurstKind, x: number, y: number, tone: FxTone, angle = 0, radius = 40) {
    this.bursts.push({ kind, x, y, at: this.clock, tone, angle, radius, seed: this.nextId++ * 1.37 });
  }

  /**
   * 전투 중 필요한 순간에만 짧게 뜨는 큐. 설명은 [ 가이드 ] 모달로 옮겼으므로
   * 평소에는 빈 문자열을 돌려줘 화면을 비워 둔다.
   */
  hint(): { text: string; tone: HintTone } {
    if (this.phase !== 'fight') return { text: '', tone: 'idle' };
    if (this.rushing) return this.rushStyle === 'axe' ? { text: '연타!! 황금도끼!', tone: 'gold' } : { text: '연타!! 주사위 박치기!', tone: 'blue' };
    if (this.guardBroken) return { text: '패기 봉인!', tone: 'red' };
    if (this.kimochi >= RULES.maxKimochi) {
      return this.hasGoldenAxe ? { text: '황금도끼 러시!', tone: 'gold' } : { text: '아이언 피스트!', tone: 'blue' };
    }
    if (this.hp <= this.maxHp * 0.25) return { text: '빈사! 패기로 버텨라', tone: 'red' };
    const next = this.nextHit();
    if (next && next.lead <= RULES.justWindow) return { text: '지금!! 패기!', tone: 'gold' };
    if (next && next.lead < 0.45) return { text: '곧 온다!', tone: 'pink' };
    return { text: '', tone: 'idle' };
  }
}

// ─────────────────────────── 상점 단축키 (DKR-01) ───────────────────────────

export type ShopHotkey = 'buy1' | 'buy2' | 'buy3' | 'reroll' | 'leave';

/**
 * 상점 단축키 판정.
 * 구매(1·2·3)와 리롤(R)은 [🎰 VIP 상점] 탭에서만 동작한다 — [👑 황금갑옷] 탭에서는
 * 키를 눌러도 골드·상품·보유 아이템이 그대로다 (DKR-01).
 * 다음 스테이지(Enter)는 두 탭 모두에서 동작한다.
 */
export function shopHotkey(code: string, tab: ShopTab): ShopHotkey | null {
  if (code === 'Enter') return 'leave';
  if (tab !== 'vip') return null;
  if (code === 'Digit1') return 'buy1';
  if (code === 'Digit2') return 'buy2';
  if (code === 'Digit3') return 'buy3';
  if (code === 'KeyR') return 'reroll';
  return null;
}

/** 상점 단축키 실행 — 화면과 테스트가 같은 경로를 지나간다. */
export function runShopHotkey(m: DuelModel, hotkey: ShopHotkey): boolean {
  switch (hotkey) {
    case 'buy1':
      return m.buyOffer(0);
    case 'buy2':
      return m.buyOffer(1);
    case 'buy3':
      return m.buyOffer(2);
    case 'reroll':
      return m.reroll();
    case 'leave':
      return m.leaveShop();
  }
}
