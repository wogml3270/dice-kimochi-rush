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
 * 모든 판정은 480×480 논리 좌표계에서 계산한다.
 */

export const SIZE = 480;

/** 무대 위 두 사람의 발 위치. 화면 비율과 관계없이 항상 같다. */
export const SPOT = {
  dice: { x: 168, y: 400 },
  enemy: { x: 328, y: 398 },
} as const;

export type Phase = 'intro' | 'fight' | 'shop' | 'win' | 'lose' | 'paused';
export type Weight = 'light' | 'mid' | 'heavy';
export type AttackKind = 'punch' | 'kick' | 'slash' | 'gatling' | 'giant';
export type FxTone = 'gold' | 'blue' | 'red' | 'white' | 'teal' | 'pink';
export type HintTone = 'idle' | 'blue' | 'red' | 'gold' | 'pink';
export type GuardResult = 'just' | 'normal' | 'none';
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
  clearGold: 12,
  /** 적 격파 골드 */
  defeatGold: 18,
  /** 맨몸 피격 골드 */
  nakedGold: 3,
  /** 저스트 패기 골드 */
  parryGold: 2,
  /** 도발 강공격 피격 골드 */
  tauntGold: 6,
  /** 리롤 기본 가격 */
  rerollPrice: 4,
} as const;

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
  price: number;
  tone: ItemTone;
  /** 이 아이템이 상점에 나오려면 먼저 보유해야 하는 아이템 */
  requires?: string;
  /** 한 번만 살 수 있다 */
  unique?: boolean;
  /** 황금갑옷 티어 */
  armor?: 1 | 2 | 3;
}

/**
 * 그란 테소로 상점의 변태 로그라이크 아이템.
 * `tesoro-armor`가 이 게임의 핵심: 테소로가 하사하는 황금갑옷.
 */
export const ITEMS: ItemDef[] = [
  {
    id: 'tesoro-armor',
    name: '테소로님의 황금갑옷',
    short: '황금갑옷 I',
    desc: '테소로 님이 하사한 황금갑옷. 받는 피해 −20%, 착용하는 순간 다이스의 몸이 금빛으로 변한다.',
    price: 24,
    tone: 'gold',
    unique: true,
    armor: 1,
  },
  {
    id: 'tesoro-armor-2',
    name: '테소로님의 황금갑옷 · 흉갑',
    short: '황금갑옷 II',
    desc: '흉갑 강화. 받는 피해 −35%, 기모찌 획득 +10%. 테소로 님의 투자가 깊어진다.',
    price: 30,
    tone: 'gold',
    requires: 'tesoro-armor',
    unique: true,
    armor: 2,
  },
  {
    id: 'tesoro-armor-3',
    name: '테소로님의 황금갑옷 · 완전체',
    short: '황금갑옷 III',
    desc: '완전한 황금갑옷. 받는 피해 −50%, 황금도끼 러시 피해 +25%.',
    price: 36,
    tone: 'gold',
    requires: 'tesoro-armor-2',
    unique: true,
    armor: 3,
  },
  {
    id: 'glass-blessing',
    name: '유리몸의 축복',
    short: '유리몸',
    desc: '받는 피해 +30%, 대신 맨몸 기모찌 획득 +80%. 아프면 아플수록 좋다.',
    price: 18,
    tone: 'pink',
    unique: true,
  },
  {
    id: 'near-death',
    name: '빈사 쾌감',
    short: '빈사',
    desc: 'HP 35% 이하에서 맨몸 기모찌 2배. 죽기 직전이 가장 기분 좋다.',
    price: 20,
    tone: 'pink',
    unique: true,
  },
  {
    id: 'taunt-addict',
    name: '도발 중독',
    short: '도발 중독',
    desc: '도발로 유도한 강공격을 맞으면 기모찌 2배 추가, 체력 4 회복.',
    price: 18,
    tone: 'pink',
    unique: true,
  },
  {
    id: 'axe-overload',
    name: '황금도끼 과부하',
    short: '도끼 과부하',
    desc: '황금도끼 러시 지속 +1.5초. 타격마다 하트가 터진다.',
    price: 22,
    tone: 'gold',
    unique: true,
  },
  {
    id: 'pain-vamp',
    name: '고통 흡혈',
    short: '흡혈',
    desc: '러시 연타가 적중할 때마다 체력 +1. 맞은 만큼 돌려받는다.',
    price: 20,
    tone: 'red',
    unique: true,
  },
  {
    id: 'steel-hide',
    name: '강철 맷집',
    short: '맷집',
    desc: '맨몸 피격 피해가 30% 확률로 절반이 되고 기모찌는 그대로 들어온다.',
    price: 18,
    tone: 'blue',
    unique: true,
  },
  {
    id: 'maso-lung',
    name: '마조 폐활량',
    short: '폐활량',
    desc: '황금도끼 러시 발동 직후 0.8초 무적. 숨을 크게 들이쉰다.',
    price: 16,
    tone: 'blue',
    unique: true,
  },
  {
    id: 'golden-tip',
    name: '황금 팁',
    short: '황금 팁',
    desc: '골드 획득 +50%. 테소로 님은 팁을 후하게 주신다.',
    price: 16,
    tone: 'gold',
    unique: true,
  },
  {
    id: 'tesoro-insurance',
    name: '테소로의 보험',
    short: '보험',
    desc: '스테이지 시작 시 체력 +20 추가 회복.',
    price: 20,
    tone: 'blue',
    unique: true,
  },
  {
    id: 'pain-hormone',
    name: '고통 호르몬',
    short: '호르몬',
    desc: '패기 게이지 회복 +40%. 맞지 않을 때 더 빨리 회복한다.',
    price: 16,
    tone: 'teal',
    unique: true,
  },
];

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
  id: 'franky' | 'sanji' | 'zoro' | 'luffy';
  name: string;
  title: string;
  subtitle: string;
  accent: string;
  hp: number;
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
    hp: 140,
    firstDelay: 1.6,
    sprite: 'franky',
    idleLines: ['저 미친 변태 뭐야..!', '때리기가 싫어지네...', '으악 웃지 마!'],
    patterns: [
      {
        id: 'strong',
        name: '스트롱 펀치',
        kind: 'punch',
        gap: 0.95,
        hits: [{ at: 1.25, weight: 'heavy' }],
        line: '한 방이 묵직하다. 맨몸으로 받아 기모찌를 챙겨라.',
      },
      {
        id: 'double',
        name: '더블 스매시',
        kind: 'punch',
        gap: 1.0,
        hits: [
          { at: 1.05, weight: 'mid' },
          { at: 1.5, weight: 'heavy' },
        ],
        line: '두 번 온다. 두 번째가 진짜다.',
      },
      {
        id: 'coup',
        name: '쿠 드 방',
        kind: 'giant',
        gap: 1.1,
        hits: [{ at: 1.6, weight: 'heavy' }],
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
    hp: 165,
    firstDelay: 1.35,
    sprite: 'sanji',
    idleLines: ['이 변태...!', '발차기가 부담스럽다', '제발 그 표정 좀 하지 마'],
    patterns: [
      {
        id: 'kick3',
        name: '콜리어 3연각',
        kind: 'kick',
        gap: 0.8,
        hits: [
          { at: 1.0, weight: 'light' },
          { at: 1.37, weight: 'light' },
          { at: 1.76, weight: 'heavy' },
        ],
        line: '짧은 박자 세 번. 마지막 발차기가 제일 아프다.',
      },
      {
        id: 'kick4',
        name: '파티나주 4연각',
        kind: 'kick',
        gap: 0.85,
        hits: [
          { at: 0.95, weight: 'light' },
          { at: 1.28, weight: 'light' },
          { at: 1.6, weight: 'light' },
          { at: 1.96, weight: 'mid' },
        ],
        line: '네 번. 리듬을 세면서 맞아라.',
      },
      {
        id: 'heel',
        name: '디아블 잼베',
        kind: 'kick',
        gap: 0.9,
        hits: [{ at: 1.3, weight: 'heavy' }],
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
    hp: 195,
    firstDelay: 1.4,
    sprite: 'zoro',
    idleLines: ['기분 나쁜 검기다', '검을 휘두르기가 민망하네', '웃으면서 맞지 마라'],
    patterns: [
      {
        id: 'offbeat',
        name: '엇박 삼도류',
        kind: 'slash',
        gap: 0.85,
        hits: [
          { at: 1.15, weight: 'mid' },
          { at: 1.92, weight: 'light' },
          { at: 2.12, weight: 'heavy' },
        ],
        line: '두 번째 앞에서 멈칫한다. 그 침묵이 함정이다.',
      },
      {
        id: 'iai',
        name: '일도 이아이',
        kind: 'slash',
        gap: 0.95,
        hits: [{ at: 1.5, weight: 'heavy' }],
        line: '아주 긴 예고, 단 한 번의 참격.',
      },
      {
        id: 'shishi',
        name: '사자의 노래',
        kind: 'slash',
        gap: 0.9,
        hits: [
          { at: 1.05, weight: 'light' },
          { at: 1.38, weight: 'light' },
          { at: 2.25, weight: 'heavy' },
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
    hp: 230,
    firstDelay: 1.3,
    sprite: 'luffy',
    idleLines: ['기모찌가 뭐야?!', '때리는 게 무섭다...', '너 진짜 이상해!'],
    patterns: [
      {
        id: 'gatling',
        name: '고무고무 개틀링',
        kind: 'gatling',
        gap: 0.95,
        hits: [
          { at: 1.15, weight: 'light' },
          { at: 1.31, weight: 'light' },
          { at: 1.47, weight: 'light' },
          { at: 1.63, weight: 'light' },
          { at: 1.79, weight: 'light' },
          { at: 1.95, weight: 'mid' },
        ],
        line: '여섯 방. 손가락으로 박자를 튕기듯 맞아라.',
      },
      {
        id: 'bazooka',
        name: '고무고무 바주카',
        kind: 'punch',
        gap: 0.9,
        hits: [
          { at: 1.15, weight: 'mid' },
          { at: 1.5, weight: 'heavy' },
        ],
        line: '두 주먹이 겹쳐 온다.',
      },
      {
        id: 'giant',
        name: '기어 거대 주먹',
        kind: 'giant',
        gap: 1.05,
        hits: [{ at: 1.8, weight: 'heavy' }],
        line: '화면을 덮는 주먹. 안 죽을 만큼만 맞아라.',
      },
    ],
  },
];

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
  | 'coin';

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

  hp: number = RULES.playerHp;
  kimochi = 0;
  haki = 100;
  gold = 0;
  enemyHp = STAGES[0].hp;

  owned: Record<string, number> = {};
  offers: ShopOffer[] = [];
  rerollPrice = RULES.rerollPrice;
  shopsOpened = 0;

  guardHeld = false;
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
  };

  constructor(
    readonly sound: (cue: Sound) => void = () => {},
    private readonly rng: () => number = Math.random,
  ) {
    this.resetRun(0);
  }

  get stage(): StageDef {
    return STAGES[this.stageIndex];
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
    return clamp(this.hp / RULES.playerHp, 0, 1);
  }

  get armorTier() {
    if (this.has('tesoro-armor-3')) return 3;
    if (this.has('tesoro-armor-2')) return 2;
    if (this.has('tesoro-armor')) return 1;
    return 0;
  }

  get armored() {
    return this.armorTier > 0;
  }

  has(id: string) {
    return (this.owned[id] ?? 0) > 0;
  }

  /** 상점에 늘어놓을 3개. 첫 상점은 황금갑옷을 확정으로 보여준다. */
  rollOffers(count = 3): ShopOffer[] {
    const pool = ITEMS.filter(it => {
      if (it.requires && !this.has(it.requires)) return false;
      if (it.unique && this.has(it.id)) return false;
      return true;
    });
    const picked: ItemDef[] = [];
    if (this.shopsOpened === 1 && this.armorTier === 0) {
      const armor = pool.find(it => it.id === 'tesoro-armor');
      if (armor) picked.push(armor);
    } else if (this.armorTier > 0 && this.armorTier < 3) {
      const next = pool.find(it => it.armor === this.armorTier + 1);
      if (next) picked.push(next);
    }
    const rest = pool.filter(it => !picked.includes(it));
    while (picked.length < count && rest.length > 0) {
      const i = Math.floor(this.rng() * rest.length) % rest.length;
      picked.push(rest.splice(i, 1)[0]);
    }
    return picked.slice(0, count).map(it => ({ id: it.id, price: it.price, sold: false }));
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
    this.hp = RULES.playerHp;
    this.kimochi = 0;
    this.haki = 100;
    this.gold = 0;
    this.owned = {};
    this.offers = [];
    this.rerollPrice = RULES.rerollPrice;
    this.shopsOpened = 0;
    this.guardHeld = false;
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
    };
    this.nextAttackAt = this.stage.firstDelay;
  }

  /** 1스테이지부터 새 런 */
  start() {
    this.resetRun(0);
    this.phase = 'fight';
    this.nextAttackAt = this.time + this.stage.firstDelay;
    this.sound('downbeat');
    this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 210, this.stage.name + ' 등장!', 'gold', 20, 1.1);
    this.addPopup(SPOT.dice.x, SPOT.dice.y - 200, '테소로 님, 잘 처맞겠습니다!', 'pink', 14, 1.4);
    this.note('런 시작 — 맨몸으로 ' + this.stage.name + '와 대결', 'gold');
  }

  /** 테스트·디버그용: 지정한 스테이지부터 */
  startAt(index: number) {
    this.resetRun(clamp(index, 0, STAGES.length - 1));
    this.beginStage(0);
  }

  /** 상점을 닫고 다음 스테이지로 */
  nextStage() {
    if (this.phase !== 'shop') return;
    if (this.stageIndex >= STAGES.length - 1) {
      this.phase = 'win';
      return;
    }
    this.stageIndex++;
    const bonus = this.has('tesoro-insurance') ? 20 : 0;
    this.beginStage(RULES.nextStageHeal + bonus);
  }

  private beginStage(heal: number) {
    const def = this.stage;
    this.phase = 'fight';
    this.enemyHp = def.hp;
    this.hp = heal > 0 ? Math.min(RULES.playerHp, this.hp + heal) : RULES.playerHp;
    this.kimochi = 0;
    this.haki = 100;
    this.guardHeld = false;
    this.guardPressAt = -10;
    this.guardHoldUntil = -1;
    this.guardBrokenUntil = -1;
    this.hurtUntil = -1;
    this.enemyHurtUntil = -1;
    this.enemyStaggerUntil = -1;
    this.activeAttack = null;
    this.patternIndex = 0;
    this.rushing = false;
    this.rushAt = -1;
    this.rushEndsAt = -1;
    this.lastSwingAt = -10;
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
  }

  pause() {
    if (this.phase !== 'fight') return;
    this.guardHeld = false;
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
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 150, '패기 봉인!', 'red', 14, 0.6);
      return false;
    }
    if (this.time < this.hurtUntil) return false;
    if (this.haki < RULES.guardPressCost) {
      this.breakGuard();
      return false;
    }
    this.haki = Math.max(0, this.haki - RULES.guardPressCost);
    this.guardHeld = true;
    this.guardPressAt = this.time;
    this.guardHoldUntil = this.time + RULES.guardTapHold;
    this.sound('ui');
    return true;
  }

  releaseGuard() {
    this.guardHeld = false;
  }

  setGuard(on: boolean) {
    if (on) this.pressGuard();
    else this.releaseGuard();
  }

  /** 도발 — 적을 빡치게 해 즉시 강공격을 끌어낸다. */
  taunt(): boolean {
    if (!this.canTaunt) {
      if (this.phase === 'fight') this.addPopup(SPOT.dice.x, SPOT.dice.y - 150, '도발 쿨다운', 'white', 11, 0.5);
      return false;
    }
    this.tauntCooldownUntil = this.time + RULES.tauntCooldown;
    this.tauntAt = this.time;
    this.stats.taunts++;
    this.guardHeld = false;
    this.activeAttack = null;
    this.enemyStaggerUntil = -1;
    const line = TAUNT_LINES[Math.floor(this.rng() * TAUNT_LINES.length) % TAUNT_LINES.length];
    this.addPopup(SPOT.dice.x + 4, SPOT.dice.y - 176, line, 'pink', 15, 0.9);
    this.addBurst('heart', SPOT.dice.x, SPOT.dice.y - 110, 'pink', 0, 46);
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

  /** 황금도끼 러시 발동 — 기모찌 100%에서만 */
  startRush(): boolean {
    if (!this.canRush) return false;
    this.rushing = true;
    this.rushAt = this.time;
    this.rushEndsAt = this.time + this.rushDuration;
    this.activeAttack = null;
    this.guardHeld = false;
    this.swings = 0;
    this.lastSwingAt = -10;
    this.stats.rushes++;
    this.kimochi = 0;
    this.rushGuardUntil = this.time + (this.has('maso-lung') ? RULES.rushGuardTime : 0);
    this.flash = 0.5;
    this.flashTone = 'gold';
    this.shake = 10;
    this.addPopup(SPOT.dice.x + 30, SPOT.dice.y - 190, '황금도끼 러시!!', 'gold', 26, 1.2);
    this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 96, 'gold', 0, 70);
    this.addBurst('heart', SPOT.dice.x, SPOT.dice.y - 96, 'pink', 0, 60);
    if (this.armored) this.addPopup(SPOT.dice.x, SPOT.dice.y - 214, '테소로 님의 갑옷이 빛난다!', 'gold', 13, 1.1);
    this.sound('rushStart');
    return true;
  }

  /** 러시 중 연타. 쿨다운 안의 입력은 무시된다. */
  mash(): boolean {
    if (!this.rushing || this.phase !== 'fight') return false;
    if (this.time - this.lastSwingAt < RULES.rushSwingGap) return false;
    this.lastSwingAt = this.time;
    this.swings++;
    this.stats.swings++;
    const growth = Math.min(7, Math.floor(this.swings / RULES.rushGrowthEvery));
    const armorBonus = this.armorTier >= 3 ? 1.25 : 1;
    const dmg = Math.max(1, Math.round((RULES.rushBaseDamage + growth) * armorBonus));
    this.lastRushDamage = dmg;
    this.swingAxe(dmg);
    return true;
  }

  private swingAxe(dmg: number) {
    const angle = -1.2 + ((this.swings * 2.399963) % 2.4) - 1.2;
    this.swingsFx.push({ at: this.time, index: this.swings, angle, power: dmg });
    this.swingsFx = this.swingsFx.filter(s => this.time - s.at < 0.22).slice(-10);
    this.hitEnemy(dmg, 'axe', angle);
    if (this.phase !== 'fight') return;
    this.hitstop = Math.max(this.hitstop, 0.035);
    this.shake = Math.max(this.shake, 3.2 + Math.min(4, this.swings / 8));
    if (this.has('axe-overload')) this.addBurst('heart', SPOT.enemy.x - 16, SPOT.enemy.y - 108, 'pink', 0, 54);
    if (this.has('pain-vamp')) {
      this.hp = Math.min(RULES.playerHp, this.hp + 1);
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 132, '+1', 'teal', 11, 0.4);
    }
    this.sound('axeHit');
  }

  // ─────────────────────────── shop ───────────────────────────

  private openShop() {
    this.phase = 'shop';
    this.shopsOpened++;
    this.rerollPrice = RULES.rerollPrice;
    this.offers = this.rollOffers(3);
    const bonus = Math.round(RULES.clearGold * (this.has('golden-tip') ? 1.5 : 1));
    this.addGold(bonus);
    this.sound('stageClear');
    this.addPopup(SPOT.dice.x, SPOT.dice.y - 170, '그란 테소로 상점 오픈!', 'gold', 18, 1.4);
    this.note('그란 테소로 상점 오픈 — 골드 ' + this.gold, 'gold');
  }

  buyOffer(index: number): boolean {
    if (this.phase !== 'shop') return false;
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
    if (item?.armor) {
      this.sound('armor');
      this.flash = 0.4;
      this.flashTone = 'gold';
      this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 96, 'gold', 0, 80);
    } else {
      this.sound('buy');
    }
    this.sound('coin');
    this.note(item ? item.name + ' 구매 (−' + offer.price + ' G)' : '구매', 'gold');
    return true;
  }

  reroll(): boolean {
    if (this.phase !== 'shop') return false;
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
    if (this.phase !== 'shop') return false;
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
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      return;
    }
    this.time += dt;

    // 패기 게이지 (마조 폐활량이면 회복이 빠르다)
    if (this.isGuarding()) {
      this.haki = Math.max(0, this.haki - RULES.guardDrain * dt);
      if (this.haki <= 0) this.breakGuard();
    } else if (!this.guardHeld) {
      const regen = RULES.guardRegen * (this.has('pain-hormone') ? 1.4 : 1);
      this.haki = Math.min(100, this.haki + regen * dt);
    }

    if (this.rushing) {
      if (this.time >= this.rushEndsAt) this.endRush();
      return;
    }

    if (this.enemyHp <= 0) return;
    if (this.activeAttack) {
      this.updateAttack(dt);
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
    if (this.armorTier >= 2) m *= 1.1;
    return m;
  }

  /** 받는 피해 — 갑옷·유리몸·맷집 */
  incomingDamage(weight: Weight, taunt: boolean): number {
    const base = taunt ? RULES.naked.taunt : RULES.naked[weight];
    let dmg = base;
    if (this.has('glass-blessing')) dmg *= 1.3;
    const armor = [1, 0.8, 0.65, 0.5][this.armorTier];
    dmg *= armor;
    if (this.has('steel-hide') && this.rng() < 0.3) dmg *= 0.5;
    if (this.guardBroken) dmg *= RULES.guardBrokenDamage;
    return Math.max(1, Math.round(dmg));
  }

  private resolveHit(weight: Weight, a: ActiveAttack) {
    const taunt = !!a.def.taunt;
    const guarding = this.isGuarding();
    const pressedRecently = this.time - this.guardPressAt <= RULES.justWindow;

    if (guarding && pressedRecently) {
      // ── 저스트 패기: 살아남기. 기모찌는 거의 차지 않는다.
      this.stats.just++;
      a.justHits++;
      this.gainHaki(8);
      this.gainKimochi(taunt ? 6 : WEIGHTS[weight].kimochi.just, 'just');
      this.hitstop = Math.max(this.hitstop, weight === 'heavy' ? 0.1 : 0.07);
      this.shake = Math.max(this.shake, weight === 'heavy' ? 8 : 5);
      this.flash = Math.max(this.flash, 0.14);
      this.flashTone = 'blue';
      this.addBurst('just', SPOT.dice.x + 6, SPOT.dice.y - 96, 'teal', 0, weight === 'heavy' ? 64 : 48);
      this.addPopup(SPOT.dice.x - 6, SPOT.dice.y - 154, '저스트 패기!', 'gold', 20, 0.85);
      this.sound('guardJust');
      this.addGold(RULES.parryGold);
      this.enemyStaggerUntil = Math.max(this.enemyStaggerUntil, this.time + 0.22);
      return;
    }

    if (guarding) {
      // ── 일반 가드: 피해 경감, 기모찌 소량
      const dmg = Math.max(1, Math.round(this.incomingDamage(weight, taunt) * RULES.guardDamageScale));
      this.hp = Math.max(0, this.hp - dmg);
      this.stats.damageTaken += dmg;
      this.stats.guarded++;
      a.guardedHits++;
      this.gainKimochi(WEIGHTS[weight].kimochi.guarded, 'guard');
      this.haki = Math.max(0, this.haki - 8);
      this.hitstop = Math.max(this.hitstop, 0.05);
      this.shake = Math.max(this.shake, 4);
      this.addBurst('guard', SPOT.dice.x + 6, SPOT.dice.y - 92, 'blue', 0, 40);
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 146, '가드', 'blue', 16, 0.65);
      this.sound('guardNormal');
      if (this.haki <= 0) this.breakGuard();
      if (this.hp <= 0) this.die();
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
      this.hp = Math.min(RULES.playerHp, this.hp + 4);
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 132, '중독! +4', 'teal', 12, 0.7);
    }
    this.gainKimochi(gain, 'naked');
    this.note('맨몸 피격 ' + weight + (taunt ? ' · 도발' : '') + ' — 기모찌 +' + gain + ' (피해 ' + dmg + ')', taunt ? 'pink' : 'white');

    this.hurtUntil = this.time + RULES.hurtLock;
    this.guardHeld = false;
    this.hitstop = Math.max(this.hitstop, weight === 'heavy' ? 0.13 : 0.07);
    this.shake = Math.max(this.shake, weight === 'heavy' ? 12 : 8);
    this.flash = Math.max(this.flash, weight === 'heavy' ? 0.3 : 0.18);
    this.flashTone = 'pink';
    this.addBurst('naked', SPOT.dice.x + 8, SPOT.dice.y - 92, 'pink', 0, weight === 'heavy' ? 66 : 46);
    this.addBurst('heart', SPOT.dice.x + 4, SPOT.dice.y - 112, 'pink', 0, weight === 'heavy' ? 74 : 52);

    // 씹변태 연출 총동원
    const moan = MOANS[Math.floor(this.time * 7 + this.stats.naked) % MOANS.length];
    if (this.clock - this.lastMoanAt > 0.28) {
      this.lastMoanAt = this.clock;
      this.addPopup(SPOT.dice.x - 4, SPOT.dice.y - 182, moan, 'pink', taunt ? 26 : weight === 'heavy' ? 23 : 19, 0.95);
      this.sound('kimochi');
    }
    this.addPopup(SPOT.dice.x + 46, SPOT.dice.y - 128, '기모찌 +' + gain, 'gold', 15, 0.85);
    this.addPopup(SPOT.dice.x - 40, SPOT.dice.y - 150, '−' + dmg, 'red', 18, 0.8);
    this.sound('naked');
    this.addGold(taunt ? RULES.tauntGold : RULES.nakedGold);

    // 적이 경악한다
    if (this.clock - this.lastShockAt > 1.4 && (taunt || this.kimochi > 45 || this.stats.naked % 3 === 0)) {
      this.lastShockAt = this.clock;
      const shock = ENEMY_SHOCK[Math.floor(this.rng() * ENEMY_SHOCK.length) % ENEMY_SHOCK.length];
      this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 196, shock, 'white', 13, 1.1);
    }
    if (this.hp <= 0) this.die();
  }

  private breakGuard() {
    this.guardHeld = false;
    this.guardHoldUntil = -1;
    this.haki = 0;
    if (this.guardBroken) return;
    this.guardBrokenUntil = this.time + RULES.guardBreak;
    this.addPopup(SPOT.dice.x, SPOT.dice.y - 150, '패기 붕괴!', 'red', 18, 0.9);
    this.addBurst('break', SPOT.dice.x, SPOT.dice.y - 96, 'red', 0, 52);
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
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 200, '기모찌 MAX!', 'gold', 22, 1.0);
      this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 96, 'gold', 0, 70);
    }
  }

  private endRush() {
    const bossAlive = this.enemyHp > 0;
    this.rushing = false;
    this.rushAt = -1;
    this.rushEndsAt = -1;
    this.kimochi = 0;
    this.swings = 0;
    if (!bossAlive) return;
    const bonus = Math.min(RULES.rushFinisherMaxBonus, this.stats.swings);
    const dmg = RULES.rushFinisher + bonus;
    this.swingsFx.push({ at: this.time, index: 0, angle: 1.7, power: 2.5 });
    this.hitEnemy(dmg, 'finisher', 1.7);
    if (this.phase !== 'fight') return;
    this.hitstop = Math.max(this.hitstop, 0.2);
    this.shake = Math.max(this.shake, 13);
    this.flash = Math.max(this.flash, 0.34);
    this.flashTone = 'gold';
    this.enemyStaggerUntil = this.time + 0.8;
    this.nextAttackAt = this.time + 1.1;
    this.sound('axeFinisher');
    this.note('황금도끼 마무리 일격 ' + dmg, 'gold');
  }

  private hitEnemy(dmg: number, kind: 'axe' | 'finisher', angle: number) {
    const e = SPOT.enemy;
    this.enemyHp = Math.max(0, this.enemyHp - dmg);
    this.stats.damageDealt += dmg;
    this.enemyHurtUntil = this.time + 0.16;
    if (kind === 'finisher') {
      this.addPopup(e.x, e.y - 196, '−' + dmg, 'gold', 30, 1.1);
      this.addBurst('gold', e.x, e.y - 110, 'gold', angle, 120);
      this.addBurst('shock', e.x, e.y - 110, 'gold', 0, 120);
      this.addBurst('heart', e.x, e.y - 110, 'pink', 0, 90);
    } else {
      this.addPopup(e.x + Math.sin(this.time * 44) * 22, e.y - 168, '−' + dmg, 'white', 15 + Math.min(8, dmg), 0.55);
      this.addBurst('axe', e.x, e.y - 104, 'gold', angle, 56);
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
    this.addBurst('ko', SPOT.dice.x, SPOT.dice.y - 80, 'red', 0, 86);
    this.shake = Math.max(this.shake, 14);
    this.flash = 0.4;
    this.flashTone = 'red';
    this.sound('lose');
  }

  private enemyDefeated() {
    this.enemyHp = 0;
    this.activeAttack = null;
    this.rushing = false;
    this.enemyDownAt = this.time;
    this.downClock = this.clock;
    this.hitstop = 0.22;
    this.shake = 14;
    this.flash = 0.42;
    this.flashTone = 'gold';
    this.addBurst('ko', SPOT.enemy.x, SPOT.enemy.y - 100, 'gold', 0, 96);
    this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 200, '격파!', 'gold', 30, 1.5);
    this.sound('bossDown');
    this.addGold(RULES.defeatGold);
    this.note(this.stage.name + ' 격파! +' + RULES.defeatGold + ' G', 'gold');
    if (this.stageIndex >= STAGES.length - 1) {
      this.phase = 'win';
      this.sound('win');
    } else {
      this.openShop();
    }
  }

  private addGold(n: number) {
    const amount = Math.round(n * (this.has('golden-tip') ? 1.5 : 1));
    if (amount <= 0) return;
    this.gold += amount;
    this.stats.goldEarned += amount;
    this.sound('coin');
    this.addBurst('coin', SPOT.dice.x + 30, SPOT.dice.y - 120, 'gold', 0, 30);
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

  hint(): { text: string; tone: HintTone } {
    if (this.phase === 'intro') {
      return { text: '맨몸으로 처맞을수록 기모찌가 터진다. 죽을 것 같을 때만 패기! 도발로 강공격을 끌어내라.', tone: 'pink' };
    }
    if (this.phase === 'paused') return { text: '일시 정지', tone: 'idle' };
    if (this.phase === 'shop') return { text: '그란 테소로 상점 — 골드로 황금갑옷과 변태 패시브를 사라.', tone: 'gold' };
    if (this.phase === 'win') return { text: '밀짚모자 해적단 전원 격파!', tone: 'gold' };
    if (this.phase === 'lose') return { text: '다이스 KO — 다시 도전!', tone: 'red' };
    if (this.rushing) return { text: '연타!! 황금도끼를 계속 휘둘러라!', tone: 'gold' };
    if (this.guardBroken) return { text: '패기 붕괴 — 잠시 막을 수 없다!', tone: 'red' };
    if (this.kimochi >= RULES.maxKimochi) return { text: '기모찌 MAX — 지금 황금도끼 러시!', tone: 'gold' };
    if (this.hp <= 25) return { text: '빈사! 여기서 맞으면 죽는다 — 패기로 살아남아라', tone: 'red' };
    const next = this.nextHit();
    if (next) {
      if (next.lead <= RULES.justWindow) return { text: '지금!! 패기!', tone: 'gold' };
      if (next.lead < 0.6) return { text: '곧 온다 — 맞을까, 막을까?', tone: 'pink' };
      return { text: (this.activeAttack?.def.name ?? '공격') + ' 예고!', tone: 'red' };
    }
    if (this.canTaunt) return { text: '도발로 강공격을 끌어내 기모찌를 두 배로!', tone: 'pink' };
    return { text: '맨몸 피격 = 기모찌 폭발. 예고 링이 끝나면 그냥 맞아라.', tone: 'idle' };
  }
}
