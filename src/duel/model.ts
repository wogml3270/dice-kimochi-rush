/**
 * DICE: 기모찌 러시 — 밀짚모자 해적단 정면 처맞기 결투 모델
 *
 * 이동·회피·평타는 없다. 다이스는 갑판 위에 서서 밀짚모자 해적단의 공격을
 * 정면으로 받아내고, 기모찌 100%에서만 황금도끼 러시로 반격한다.
 *
 *  - 무장색 패기(가드): 누른 순간부터 justWindow 안에 적중하면 '저스트 패기'
 *    (피해 0~1, 기모찌 대폭 충전). 미리 누르고 있으면 '일반 가드'
 *    (피해 경감, 기모찌 소폭). 패기 게이지가 있어 계속 켜둘 수는 없다.
 *  - 맨몸 피격: 큰 피해, 기모찌는 조금만 찬다.
 *  - 황금도끼 러시: 기모찌 100%에서 해금. 발동하면 러시 시간 동안 연타로
 *    황금도끼를 휘둘러 적 HP를 깎는다. 러시가 끝나면 기모찌는 0.
 *
 * 모든 판정은 480×480 논리 좌표계에서 계산한다.
 */

export const SIZE = 480;

/** 무대 위 두 사람의 발 위치. 화면 비율과 관계없이 항상 같다. */
export const SPOT = {
  dice: { x: 168, y: 400 },
  enemy: { x: 328, y: 398 },
} as const;

export type Phase = 'intro' | 'fight' | 'stageClear' | 'paused' | 'win' | 'lose';
export type Weight = 'light' | 'mid' | 'heavy';
export type AttackKind = 'punch' | 'kick' | 'slash' | 'gatling' | 'giant';
export type FxTone = 'gold' | 'blue' | 'red' | 'white' | 'teal';
export type HintTone = 'idle' | 'blue' | 'red' | 'gold';
export type GuardResult = 'just' | 'normal' | 'none';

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
  /** 가드 입력 1회 소모 */
  guardPressCost: 11,
  /** 누르고 있는 동안 초당 소모 */
  guardDrain: 26,
  /** 놓고 있을 때 초당 회복 */
  guardRegen: 54,
  /** 가드가 깨진 뒤 봉인 시간 */
  guardBreak: 1.0,
  /** 탭 입력의 최소 가드 유지 시간 */
  guardTapHold: 0.24,
  /** 가드 불가 상태에서 맞았을 때 추가 피해 */
  guardBrokenDamage: 1.25,

  /** 황금도끼 러시 */
  rushDuration: 4.4,
  rushSwingGap: 0.075,
  rushBaseDamage: 3,
  rushGrowthEvery: 5,
  rushFinisher: 24,
  rushFinisherMaxBonus: 14,

  /** 스테이지 클리어 회복 */
  nextStageHeal: 30,
  /** 피격 경직 */
  hurtLock: 0.26,
} as const;

type HitProfile = {
  naked: number;
  guarded: number;
  just: number;
  kimochi: { naked: number; guarded: number; just: number };
};

/** 공격 무게별 피해·기모찌 */
export const WEIGHTS: Record<Weight, HitProfile> = {
  light: {
    naked: 8,
    guarded: 3,
    just: 0,
    kimochi: { naked: 2, guarded: 5, just: 14 },
  },
  mid: {
    naked: 11,
    guarded: 4,
    just: 1,
    kimochi: { naked: 3, guarded: 6, just: 17 },
  },
  heavy: {
    naked: 17,
    guarded: 7,
    just: 1,
    kimochi: { naked: 4, guarded: 8, just: 22 },
  },
};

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
}

export interface StageDef {
  id: 'franky' | 'sanji' | 'zoro' | 'luffy';
  name: string;
  title: string;
  subtitle: string;
  accent: string;
  hp: number;
  firstDelay: number;
  sprite: string;
  chargeSprite: string;
  patterns: PatternDef[];
}

/**
 * 밀짚모자 해적단 4단계.
 * 멤버마다 타격 박자(minGap/최대 히트 수)와 무게가 다르다.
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
    sprite: 'enemy-franky',
    chargeSprite: 'enemy-franky-charge',
    patterns: [
      {
        id: 'strong',
        name: '스트롱 펀치',
        kind: 'punch',
        gap: 0.95,
        hits: [{ at: 1.25, weight: 'heavy' }],
        line: '한 방이 묵직하다. 예고를 끝까지 보고 눌러라.',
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
        line: '두 번 온다. 첫 타 뒤 손을 뗐다가 다시 눌러라.',
      },
      {
        id: 'coup',
        name: '쿠 드 방',
        kind: 'giant',
        gap: 1.1,
        hits: [{ at: 1.6, weight: 'heavy' }],
        line: '긴 예고. 성급하면 헛가드다.',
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
    sprite: 'enemy-sanji',
    chargeSprite: 'enemy-sanji-kick',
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
        line: '짧은 박자 세 번. 매 타마다 새로 눌러야 저스트다.',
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
        line: '네 번. 리듬을 세면서 따라가라.',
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
    sprite: 'enemy-zoro',
    chargeSprite: 'enemy-zoro-charge',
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
    sprite: 'enemy-luffy',
    chargeSprite: 'enemy-luffy-punch',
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
        line: '여섯 방. 손가락으로 박자를 튕기듯 연타해라.',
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
        line: '화면을 덮는 주먹. 끝까지 세고 눌러라.',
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
  | 'ko';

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

export interface RunStats {
  just: number;
  guarded: number;
  naked: number;
  rushes: number;
  swings: number;
  damageDealt: number;
  damageTaken: number;
}

export interface SwingFx {
  at: number;
  index: number;
  angle: number;
  power: number;
}

export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class DuelModel {
  phase: Phase = 'intro';
  time = 0;
  clock = 0;
  stageIndex = 0;

  hp: number = RULES.playerHp;
  kimochi = 0;
  guardMeter = 100;
  enemyHp = STAGES[0].hp;
  charge = 0; // 호환용(=kimochi)

  guardHeld = false;
  guardPressAt = -10;
  /** 탭 입력도 최소 0.24초는 자세가 유지된다(모바일 탭 대응) */
  guardHoldUntil = -1;
  guardBrokenUntil = -1;
  hurtUntil = -1;
  enemyHurtUntil = -1;
  enemyStaggerUntil = -1;
  nextAttackAt = 0;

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
  swingsFx: SwingFx[] = [];
  hitstop = 0;
  shake = 0;
  flash = 0;
  flashTone: FxTone = 'white';
  kimochiReadyAt = -10;
  enemyDownAt = -1;
  lastTellAt = -10;
  nextId = 1;

  stats: RunStats = {
    just: 0,
    guarded: 0,
    naked: 0,
    rushes: 0,
    swings: 0,
    damageDealt: 0,
    damageTaken: 0,
  };

  constructor(readonly sound: (cue: Sound) => void = () => {}) {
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

  /** 남은 러시 시간 */
  get rushLeft() {
    return this.rushing ? Math.max(0, this.rushEndsAt - this.time) : 0;
  }

  /** 기모찌 게이지 표시값 — 러시 중엔 남은 러시 시간이 곧 게이지 */
  get kimochiDisplay() {
    if (this.rushing) return Math.round((this.rushLeft / RULES.rushDuration) * RULES.maxKimochi);
    return Math.round(this.kimochi);
  }

  isGuarding(): boolean {
    return (
      (this.guardHeld || this.time < this.guardHoldUntil) &&
      this.phase === 'fight' &&
      !this.guardBroken &&
      this.time >= this.hurtUntil
    );
  }

  /** 다음에 맞을 타격 (예고 링·게이지용) */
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
    this.charge = 0;
    this.guardMeter = 100;
    this.guardHeld = false;
    this.guardPressAt = -10;
    this.guardHoldUntil = -1;
    this.guardBrokenUntil = -1;
    this.hurtUntil = -1;
    this.enemyHurtUntil = -1;
    this.enemyStaggerUntil = -1;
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
    this.swingsFx = [];
    this.hitstop = 0;
    this.shake = 0;
    this.flash = 0;
    this.flashTone = 'white';
    this.kimochiReadyAt = -10;
    this.enemyDownAt = -1;
    this.lastTellAt = -10;
    this.nextId = 1;
    this.enemyHp = this.stage.hp;
    this.nextAttackAt = this.stage.firstDelay;
    this.stats = { just: 0, guarded: 0, naked: 0, rushes: 0, swings: 0, damageDealt: 0, damageTaken: 0 };
  }

  /** 1스테이지부터 새 런 */
  start() {
    this.resetRun(0);
    this.phase = 'fight';
    this.nextAttackAt = this.time + this.stage.firstDelay;
    this.sound('downbeat');
    this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 210, this.stage.name + ' 등장!', 'gold', 20, 1.1);
  }

  /** 테스트·디버그용: 지정한 스테이지부터 */
  startAt(index: number) {
    this.resetRun(clamp(index, 0, STAGES.length - 1));
    this.beginStage(0);
  }

  nextStage() {
    if (this.phase !== 'stageClear') return;
    if (this.stageIndex >= STAGES.length - 1) return;
    this.stageIndex++;
    this.beginStage(RULES.nextStageHeal);
  }

  private beginStage(heal: number) {
    const def = this.stage;
    this.phase = 'fight';
    this.enemyHp = def.hp;
    this.hp = heal > 0 ? Math.min(RULES.playerHp, this.hp + heal) : RULES.playerHp;
    this.kimochi = 0;
    this.charge = 0;
    this.guardMeter = 100;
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

  /** 패기 누름. 이 순간부터 justWindow 안의 적중은 저스트 패기가 된다. */
  pressGuard(): boolean {
    if (this.phase !== 'fight' || this.rushing) return false;
    if (this.guardBroken) {
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 150, '패기 봉인!', 'red', 14, 0.6);
      return false;
    }
    if (this.time < this.hurtUntil) return false;
    if (this.guardMeter < RULES.guardPressCost) {
      this.breakGuard();
      return false;
    }
    this.guardMeter = Math.max(0, this.guardMeter - RULES.guardPressCost);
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

  /** 황금도끼 러시 발동 — 기모찌 100%에서만 */
  startRush(): boolean {
    if (!this.canRush) return false;
    this.rushing = true;
    this.rushAt = this.time;
    this.rushEndsAt = this.time + RULES.rushDuration;
    this.activeAttack = null;
    this.guardHeld = false;
    this.swings = 0;
    this.lastSwingAt = -10;
    this.stats.rushes++;
    // 기모찌는 러시 시작과 동시에 소모된다. 게이지 표시는 러시 남은 시간을 쓴다.
    this.kimochi = 0;
    this.charge = 0;
    this.flash = 0.5;
    this.flashTone = 'gold';
    this.shake = 10;
    this.addPopup(SPOT.dice.x + 30, SPOT.dice.y - 190, '황금도끼 러시!!', 'gold', 26, 1.2);
    this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 96, 'gold', 0, 96);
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
    const dmg = RULES.rushBaseDamage + growth;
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
    this.sound('axeHit');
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

    // 패기 게이지
    if (this.isGuarding()) {
      this.guardMeter = Math.max(0, this.guardMeter - RULES.guardDrain * dt);
      if (this.guardMeter <= 0) this.breakGuard();
    } else if (!this.guardHeld) {
      this.guardMeter = Math.min(100, this.guardMeter + RULES.guardRegen * dt);
    }

    // 황금도끼 러시
    if (this.rushing) {
      if (this.time >= this.rushEndsAt) this.endRush();
      return;
    }

    // 적 AI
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
    this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 208, def.name, 'red', 16, 1.0);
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
      const bonus = a.justHits >= 2 ? 0.45 : 0;
      this.activeAttack = null;
      this.nextAttackAt = this.time + a.def.gap + bonus;
    }
  }

  private resolveHit(weight: Weight, a: ActiveAttack) {
    const profile = WEIGHTS[weight];
    const justWindow = RULES.justWindow;
    const guarding = this.isGuarding();
    const pressedRecently = this.time - this.guardPressAt <= justWindow;

    if (guarding && pressedRecently) {
      // ── 저스트 패기
      const dmg = profile.just;
      this.applyDamage(dmg);
      this.stats.just++;
      a.justHits++;
      this.gainKimochi(profile.kimochi.just);
      this.guardMeter = Math.min(100, this.guardMeter + 8);
      this.hitstop = Math.max(this.hitstop, weight === 'heavy' ? 0.11 : 0.075);
      this.shake = Math.max(this.shake, weight === 'heavy' ? 8 : 5);
      this.flash = Math.max(this.flash, 0.14);
      this.flashTone = 'blue';
      this.addBurst('just', SPOT.dice.x + 6, SPOT.dice.y - 96, 'teal', 0, weight === 'heavy' ? 64 : 48);
      this.addPopup(SPOT.dice.x - 6, SPOT.dice.y - 154, '저스트 패기!', 'gold', 20, 0.85);
      this.addPopup(SPOT.dice.x + 34, SPOT.dice.y - 120, '+' + profile.kimochi.just, 'blue', 16, 0.8);
      this.sound('guardJust');
      if (dmg > 0) this.addPopup(SPOT.dice.x - 46, SPOT.dice.y - 122, '−' + dmg, 'white', 13, 0.6);
      this.enemyStaggerUntil = Math.max(this.enemyStaggerUntil, this.time + 0.22);
      if (this.hp <= 0) this.die();
      return;
    }

    if (guarding) {
      // ── 일반 가드 (미리 누르고 있던 경우)
      const dmg = profile.guarded;
      this.applyDamage(dmg);
      this.stats.guarded++;
      a.guardedHits++;
      this.gainKimochi(profile.kimochi.guarded);
      this.guardMeter = Math.max(0, this.guardMeter - 8);
      this.hitstop = Math.max(this.hitstop, 0.05);
      this.shake = Math.max(this.shake, 4);
      this.addBurst('guard', SPOT.dice.x + 6, SPOT.dice.y - 92, 'blue', 0, 40);
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 146, '가드', 'blue', 16, 0.65);
      this.addPopup(SPOT.dice.x + 34, SPOT.dice.y - 116, '+' + profile.kimochi.guarded, 'blue', 13, 0.65);
      this.sound('guardNormal');
      if (this.guardMeter <= 0) this.breakGuard();
      if (this.hp <= 0) this.die();
      return;
    }

    // ── 맨몸 피격
    const broken = this.guardBroken;
    const dmg = Math.round(profile.naked * (broken ? RULES.guardBrokenDamage : 1));
    this.applyDamage(dmg);
    this.stats.naked++;
    a.nakedHits++;
    this.gainKimochi(profile.kimochi.naked);
    this.hurtUntil = this.time + RULES.hurtLock;
    this.guardHeld = false;
    this.hitstop = Math.max(this.hitstop, weight === 'heavy' ? 0.13 : 0.075);
    this.shake = Math.max(this.shake, weight === 'heavy' ? 12 : 8);
    this.flash = Math.max(this.flash, weight === 'heavy' ? 0.3 : 0.18);
    this.flashTone = 'red';
    this.addBurst('naked', SPOT.dice.x + 8, SPOT.dice.y - 92, 'red', 0, weight === 'heavy' ? 62 : 44);
    this.addPopup(SPOT.dice.x, SPOT.dice.y - 152, '−' + dmg, 'red', weight === 'heavy' ? 25 : 20, 0.9);
    this.addPopup(SPOT.dice.x + 44, SPOT.dice.y - 118, '기모찌 +' + profile.kimochi.naked, 'white', 12, 0.7);
    this.sound('naked');
    if (this.hp <= 0) this.die();
  }

  private applyDamage(dmg: number) {
    if (dmg <= 0) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.stats.damageTaken += dmg;
  }

  private breakGuard() {
    this.guardHeld = false;
    this.guardHoldUntil = -1;
    this.guardMeter = 0;
    if (this.guardBroken) return;
    this.guardBrokenUntil = this.time + RULES.guardBreak;
    this.addPopup(SPOT.dice.x, SPOT.dice.y - 150, '패기 붕괴!', 'red', 18, 0.9);
    this.addBurst('break', SPOT.dice.x, SPOT.dice.y - 96, 'red', 0, 52);
    this.sound('guardBreak');
    this.shake = Math.max(this.shake, 6);
  }

  private gainKimochi(n: number) {
    if (n <= 0 || this.rushing) return;
    const before = this.kimochi;
    this.kimochi = Math.min(RULES.maxKimochi, this.kimochi + n);
    this.charge = this.kimochi;
    if (this.kimochi >= RULES.maxKimochi && before < RULES.maxKimochi && this.time > this.kimochiReadyAt) {
      this.kimochiReadyAt = this.time + 1.0;
      this.sound('chargeReady');
      this.addPopup(SPOT.dice.x, SPOT.dice.y - 186, '기모찌 MAX!', 'gold', 22, 1.0);
      this.addBurst('gold', SPOT.dice.x, SPOT.dice.y - 96, 'gold', 0, 70);
    }
  }

  private endRush() {
    const bossAlive = this.enemyHp > 0;
    this.rushing = false;
    this.rushAt = -1;
    this.rushEndsAt = -1;
    this.kimochi = 0;
    this.charge = 0;
    this.swings = 0;
    if (!bossAlive) return;
    // 마무리 일격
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
    } else {
      this.addPopup(e.x + Math.sin(this.time * 44) * 22, e.y - 168, '−' + dmg, 'white', 15 + Math.min(8, dmg), 0.55);
      this.addBurst('axe', e.x, e.y - 104, 'gold', angle, 56);
    }
    if (this.enemyHp <= 0) this.enemyDefeated();
  }

  private die() {
    this.hp = 0;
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
    this.hitstop = 0.22;
    this.shake = 14;
    this.flash = 0.42;
    this.flashTone = 'gold';
    this.addBurst('ko', SPOT.enemy.x, SPOT.enemy.y - 100, 'gold', 0, 96);
    this.addPopup(SPOT.enemy.x, SPOT.enemy.y - 200, '격파!', 'gold', 30, 1.5);
    this.sound('bossDown');
    if (this.stageIndex >= STAGES.length - 1) {
      this.phase = 'win';
      this.sound('win');
    } else {
      this.phase = 'stageClear';
      this.sound('stageClear');
    }
  }

  // ─────────────────────────── fx helpers ───────────────────────────

  addPopup(x: number, y: number, text: string, tone: FxTone, size: number, life = 0.8) {
    this.popups.push({ x, y, text, tone, at: this.clock, size, life });
  }

  addBurst(kind: BurstKind, x: number, y: number, tone: FxTone, angle = 0, radius = 40) {
    this.bursts.push({ kind, x, y, at: this.clock, tone, angle, radius, seed: this.nextId++ * 1.37 });
  }

  hint(): { text: string; tone: HintTone } {
    if (this.phase === 'intro') {
      return { text: '공격이 닿는 순간 패기! 미리 켜두면 일반 가드, 안 막으면 맨몸 피격이다.', tone: 'idle' };
    }
    if (this.phase === 'paused') return { text: '일시 정지', tone: 'idle' };
    if (this.phase === 'stageClear') return { text: '격파! 다음 밀짚모자 멤버가 기다린다.', tone: 'gold' };
    if (this.phase === 'win') return { text: '밀짚모자 해적단 전원 격파!', tone: 'gold' };
    if (this.phase === 'lose') return { text: '다이스 KO — 다시 도전!', tone: 'red' };
    if (this.rushing) return { text: '연타!! 황금도끼를 계속 휘둘러라!', tone: 'gold' };
    if (this.guardBroken) return { text: '패기 붕괴 — 잠시 막을 수 없다!', tone: 'red' };
    if (this.kimochi >= RULES.maxKimochi) return { text: '기모찌 MAX — 지금 황금도끼 러시!', tone: 'gold' };
    const next = this.nextHit();
    if (next) {
      if (next.lead <= RULES.justWindow) return { text: '지금!! 패기!', tone: 'gold' };
      if (next.lead < 0.6) return { text: '곧 온다 — 숨 참고…', tone: 'red' };
      return { text: this.activeAttack?.def.name + ' 예고!', tone: 'red' };
    }
    if (this.enemyStaggerUntil > this.time) return { text: '적이 흔들린다. 다음 공격을 준비하자.', tone: 'gold' };
    return { text: '예고 링이 줄어드는 순간 눌러라. 기모찌 100%면 황금도끼!', tone: 'idle' };
  }
}
