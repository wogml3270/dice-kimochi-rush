/**
 * DICE: 기모찌 러시 — 해적선 보스 러시 모델
 *
 * 3단계 보스 러시. 모든 판정은 480×480 논리 좌표계에서 계산한다.
 *  - 청록(guard) 공격: 무장색 패기(가드)로 받아내면 피해가 크게 줄고 기모찌가 대폭 찬다.
 *    → 적이 잠시 빈틈(그로기)에 빠진다.
 *  - 빨강(danger) 공격: 패기로 막을 수 없다. 대시(무적)나 이동으로 피해야 한다.
 */
export const SIZE = 480;
export const ARENA = { left: 44, right: 436, top: 158, bottom: 438 } as const;

export type Phase = 'intro' | 'fight' | 'stageClear' | 'paused' | 'win' | 'lose';
export type Tone = 'guard' | 'danger';
export type FxTone = 'gold' | 'blue' | 'red' | 'white' | 'teal';
export type HintTone = 'idle' | 'blue' | 'red' | 'gold';

export type Sound =
  | 'downbeat'
  | 'tellBlue'
  | 'tellRed'
  | 'lock'
  | 'swing'
  | 'swingHit'
  | 'swingHeavy'
  | 'guard'
  | 'guardBreak'
  | 'hurt'
  | 'dash'
  | 'evade'
  | 'special'
  | 'specialHit'
  | 'bossDown'
  | 'stageClear'
  | 'win'
  | 'lose'
  | 'feint'
  | 'shot'
  | 'explode'
  | 'chargeReady';

export interface Point {
  x: number;
  y: number;
}

export const RULES = {
  playerHp: 100,
  maxCharge: 100,
  moveSpeed: 174,
  guardSpeed: 60,
  swingSlow: 44,
  dashSpeed: 680,
  dashTime: 0.16,
  dashInvuln: 0.27,
  dashCooldown: 0.8,
  swingTime: 0.14,
  swingRecover: 0.17,
  comboWindow: 0.62,
  reach: 108,
  arc: 1.2,
  basicDamage: [7, 8, 13],
  specialCost: 100,
  specialDamage: 58,
  specialReach: 148,
  specialStartup: 0.2,
  specialRecover: 0.4,
  staggerBonus: 1.5,
  guardStagger: 1.5,
  comboGuardStagger: 1.6,
  zoneGuardStagger: 1.2,
  guardBreak: 0.95,
  comboGuardCharge: 13,
  guardCharge: 38,
  shotGuardCharge: 10,
  evadeCharge: 4,
  nextStageHeal: 35,
} as const;

export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function angleDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Clamp a dash endpoint so the boss never leaves the deck. */
export function dashEnd(from: Point, dir: number, dist: number): Point {
  const tx = from.x + Math.cos(dir) * dist;
  const ty = from.y + Math.sin(dir) * dist;
  return {
    x: clamp(tx, ARENA.left + 26, ARENA.right - 26),
    y: clamp(ty, ARENA.top + 30, ARENA.bottom - 16),
  };
}

export type PatternKind = 'dash' | 'fan' | 'zones' | 'combo' | 'feint';

export interface PatternDef {
  id: string;
  kind: PatternKind;
  label: string;
  tone: Tone;
  tell: number;
  distance?: number;
  travel?: number;
  count?: number;
  spread?: number;
  shotSpeed?: number;
  shotTone?: Tone;
  zoneCount?: number;
  zoneRadius?: number;
  hits?: number;
  hitInterval?: number;
  cone?: number;
  range?: number;
  feintAt?: number;
  real?: PatternDef;
}

export interface StageDef {
  id: string;
  name: string;
  title: string;
  subtitle: string;
  accent: string;
  hp: number;
  speed: number;
  gap: number;
  firstDelay: number;
  patterns: PatternDef[];
}

export const STAGES: StageDef[] = [
  {
    id: 'gearjaw',
    name: '기어로우',
    title: '톱니 상어',
    subtitle: '갑판을 가르는 기계 포식자',
    accent: '#5fe0e6',
    hp: 130,
    speed: 42,
    gap: 0.85,
    firstDelay: 1.5,
    patterns: [
      { id: 'ram', kind: 'dash', label: '톱니 돌진', tone: 'guard', tell: 1.15, distance: 340, travel: 0.3 },
      { id: 'fan', kind: 'fan', label: '가시 탄막', tone: 'danger', tell: 1.05, count: 5, spread: 0.95, shotSpeed: 210, shotTone: 'danger' },
      { id: 'mines', kind: 'zones', label: '갑판 폭뢰', tone: 'danger', tell: 1.15, zoneCount: 3, zoneRadius: 54 },
      { id: 'ram2', kind: 'dash', label: '톱니 돌진', tone: 'guard', tell: 0.95, distance: 360, travel: 0.26 },
    ],
  },
  {
    id: 'boiler',
    name: '보일러 K',
    title: '증기 메카',
    subtitle: '쇠폐를 두른 거신',
    accent: '#ffae5c',
    hp: 175,
    speed: 30,
    gap: 0.8,
    firstDelay: 1.4,
    patterns: [
      { id: 'combo', kind: 'combo', label: '증기 3연격', tone: 'guard', tell: 1.05, hits: 3, hitInterval: 0.42, range: 118, cone: 1.0 },
      { id: 'mortar', kind: 'zones', label: '포격 세례', tone: 'danger', tell: 1.2, zoneCount: 4, zoneRadius: 56 },
      { id: 'ring', kind: 'fan', label: '증기 파열', tone: 'guard', tell: 1.0, count: 8, spread: 6.3, shotSpeed: 150, shotTone: 'guard' },
      {
        id: 'feint', kind: 'feint', label: '기습 돌진', tone: 'danger', tell: 1.0, feintAt: 0.52,
        real: { id: 'feint-real', kind: 'dash', label: '진짜 돌진!', tone: 'guard', tell: 0.5, distance: 350, travel: 0.26 },
      },
    ],
  },
  {
    id: 'crowgun',
    name: '크로우건',
    title: '기관 해적 선장',
    subtitle: '폭풍을 부르는 선상의 지배자',
    accent: '#c59bff',
    hp: 225,
    speed: 44,
    gap: 0.7,
    firstDelay: 1.3,
    patterns: [
      { id: 'fan', kind: 'fan', label: '해적 포탄 세례', tone: 'danger', tell: 1.0, count: 7, spread: 1.45, shotSpeed: 235, shotTone: 'danger' },
      { id: 'hook', kind: 'dash', label: '갈고리 돌진', tone: 'guard', tell: 0.95, distance: 360, travel: 0.24 },
      {
        id: 'falsecut', kind: 'feint', label: '훼이크 일섬', tone: 'danger', tell: 0.95, feintAt: 0.48,
        real: { id: 'falsecut-real', kind: 'combo', label: '진짜 3연격!', tone: 'guard', tell: 0.5, hits: 3, hitInterval: 0.36, range: 122, cone: 1.05 },
      },
      { id: 'depth', kind: 'zones', label: '심해 폭뢰', tone: 'danger', tell: 1.15, zoneCount: 5, zoneRadius: 52 },
      { id: 'storm', kind: 'combo', label: '폭풍 3연격', tone: 'guard', tell: 1.0, hits: 3, hitInterval: 0.36, range: 122, cone: 1.05 },
    ],
  },
];

export interface ActiveAttack {
  id: string;
  kind: PatternKind;
  label: string;
  tone: Tone;
  t: number;
  tell: number;
  fired: boolean;
  locked: boolean;
  dir: number;
  from: Point;
  to: Point;
  distance: number;
  travel: number;
  count: number;
  spread: number;
  shotSpeed: number;
  shotTone: Tone;
  zoneCount: number;
  zoneRadius: number;
  hits: number;
  hitInterval: number;
  range: number;
  cone: number;
  hitsDone: number;
  guardedHits: number;
  resolved: boolean;
  feintAt: number;
  feintDone: boolean;
  real: PatternDef | null;
  endAt: number;
  startedAt: number;
  nextHitDir: number;
  hitLocked: boolean[];
}

export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  tone: Tone;
  born: number;
  life: number;
  dead: boolean;
}

export interface Zone {
  x: number;
  y: number;
  r: number;
  tone: Tone;
  born: number;
  armAt: number;
  exploded: boolean;
  explodedAt: number;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  tone: FxTone;
  at: number;
  size: number;
  life: number;
}

export type BurstKind =
  | 'hit'
  | 'heavy'
  | 'slash'
  | 'guard'
  | 'break'
  | 'evade'
  | 'explode'
  | 'special'
  | 'dash'
  | 'die';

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

export interface Trail {
  x: number;
  y: number;
  at: number;
}

export interface RunStats {
  guarded: number;
  dodged: number;
  hurt: number;
  attacks: number;
  specials: number;
  damageTaken: number;
}

interface PendingSwing {
  at: number;
  kind: 'basic' | 'special';
  index: number;
}

export interface HitOpts {
  guardedDamage: number;
  unguardedDamage: number;
  chargeGain: number;
  breakDamage: number;
  source: Point;
  kb: number;
  hitstop: number;
  shake: number;
  quietEvade?: boolean;
}

export type HitResult = 'evaded' | 'guarded' | 'broken' | 'hit';

export class DuelModel {
  phase: Phase = 'intro';
  time = 0;
  clock = 0;
  stageIndex = 0;
  hp: number = RULES.playerHp;
  charge = 0;
  bossHp = STAGES[0].hp;

  player: Point = { x: 240, y: 372 };
  boss: Point = { x: 240, y: 228 };
  move: Point = { x: 0, y: 0 };
  aim = -Math.PI / 2;
  axeAim = -Math.PI / 2;
  dashDir: Point = { x: 0, y: -1 };

  guardHeld = false;
  guardBreakUntil = -1;
  hurtUntil = -1;
  dashAt = -1;
  dashUntil = -1;
  dashInvulnUntil = -1;
  dashReadyAt = -1;

  swingAt = -1;
  swingKind: 'basic' | 'special' | null = null;
  swingIndex = 0;
  swingUntil = -1;
  comboIndex = 0;
  comboExpireAt = -1;
  pendingSwing: PendingSwing | null = null;

  idleTimer = STAGES[0].firstDelay;
  patternIndex = 0;
  staggerUntil = -1;
  activeAttack: ActiveAttack | null = null;
  shots: Shot[] = [];
  zones: Zone[] = [];

  popups: Popup[] = [];
  bursts: Burst[] = [];
  playerTrail: Trail[] = [];
  bossTrail: Trail[] = [];
  hitstop = 0;
  shake = 0;
  flash = 0;
  bossHurtUntil = -1;
  bossWalkAt = -10;
  bossDownAt = -1;
  bossDownClock = -1;
  lastGuardAt = -1;
  lastEvadePopupAt = -10;
  chargeReadyAt = -10;
  nextId = 1;

  stats: RunStats = { guarded: 0, dodged: 0, hurt: 0, attacks: 0, specials: 0, damageTaken: 0 };

  constructor(readonly sound: (cue: Sound) => void = () => {}) {
    this.resetRun(0);
  }

  get stage(): StageDef {
    return STAGES[this.stageIndex];
  }

  get staggered() {
    return this.bossHp > 0 && this.time < this.staggerUntil;
  }

  get guardBroken() {
    return this.time < this.guardBreakUntil;
  }

  get invulnerable() {
    return this.time < this.dashInvulnUntil;
  }

  dashCooldown(): number {
    return clamp((this.dashReadyAt - this.time) / RULES.dashCooldown, 0, 1);
  }

  isGuarding(): boolean {
    return (
      this.guardHeld &&
      this.phase === 'fight' &&
      this.time >= this.guardBreakUntil &&
      this.time >= this.hurtUntil &&
      !this.swinging() &&
      this.time >= this.dashUntil
    );
  }

  swinging(): boolean {
    return this.pendingSwing !== null || this.time < this.swingUntil;
  }

  private get stunned() {
    return this.time < this.hurtUntil || this.time < this.guardBreakUntil;
  }

  resetRun(stageIndex: number) {
    this.phase = 'intro';
    this.time = 0;
    this.clock = 0;
    this.stageIndex = stageIndex;
    this.hp = RULES.playerHp;
    this.charge = 0;
    this.player = { x: 240, y: 372 };
    this.boss = { x: 240, y: 228 };
    this.move = { x: 0, y: 0 };
    this.aim = -Math.PI / 2;
    this.axeAim = -Math.PI / 2;
    this.dashDir = { x: 0, y: -1 };
    this.guardHeld = false;
    this.guardBreakUntil = -1;
    this.hurtUntil = -1;
    this.dashAt = -1;
    this.dashUntil = -1;
    this.dashInvulnUntil = -1;
    this.dashReadyAt = -1;
    this.swingAt = -1;
    this.swingKind = null;
    this.swingIndex = 0;
    this.swingUntil = -1;
    this.comboIndex = 0;
    this.comboExpireAt = -1;
    this.pendingSwing = null;
    this.idleTimer = this.stage.firstDelay;
    this.patternIndex = 0;
    this.staggerUntil = -1;
    this.activeAttack = null;
    this.shots = [];
    this.zones = [];
    this.popups = [];
    this.bursts = [];
    this.playerTrail = [];
    this.bossTrail = [];
    this.hitstop = 0;
    this.shake = 0;
    this.flash = 0;
    this.bossHurtUntil = -1;
    this.bossWalkAt = -10;
    this.bossDownAt = -1;
    this.bossDownClock = -1;
    this.lastGuardAt = -1;
    this.lastEvadePopupAt = -10;
    this.chargeReadyAt = -10;
    this.nextId = 1;
    this.stats = { guarded: 0, dodged: 0, hurt: 0, attacks: 0, specials: 0, damageTaken: 0 };
    this.bossHp = this.stage.hp;
  }

  /** 시작: 1스테이지부터 새 런. */
  start() {
    this.resetRun(0);
    this.phase = 'fight';
    this.sound('downbeat');
  }

  /** 테스트·디버그용: 지정한 스테이지부터 바로 시작. */
  startAt(index: number) {
    this.resetRun(clamp(index, 0, STAGES.length - 1));
    this.beginStage(0);
  }

  /** 스테이지 클리어 후 다음 보스로. */
  nextStage() {
    if (this.phase !== 'stageClear') return;
    if (this.stageIndex >= STAGES.length - 1) return;
    this.stageIndex++;
    this.beginStage(RULES.nextStageHeal);
  }

  private beginStage(heal: number) {
    const def = this.stage;
    this.phase = 'fight';
    this.bossHp = def.hp;
    this.player = { x: 240, y: 372 };
    this.boss = { x: 240, y: 228 };
    this.move = { x: 0, y: 0 };
    this.aim = -Math.PI / 2;
    this.axeAim = -Math.PI / 2;
    this.hp = heal > 0 ? Math.min(RULES.playerHp, this.hp + heal) : RULES.playerHp;
    this.guardHeld = false;
    this.guardBreakUntil = -1;
    this.hurtUntil = -1;
    this.dashAt = -1;
    this.dashUntil = -1;
    this.dashInvulnUntil = -1;
    this.dashReadyAt = -1;
    this.swingAt = -1;
    this.swingKind = null;
    this.swingUntil = -1;
    this.pendingSwing = null;
    this.comboIndex = 0;
    this.comboExpireAt = -1;
    this.idleTimer = def.firstDelay;
    this.patternIndex = 0;
    this.staggerUntil = -1;
    this.activeAttack = null;
    this.shots = [];
    this.zones = [];
    this.popups = [];
    this.bursts = [];
    this.playerTrail = [];
    this.bossTrail = [];
    this.hitstop = 0;
    this.shake = 0;
    this.flash = 0;
    this.bossHurtUntil = -1;
    this.bossWalkAt = -10;
    this.bossDownAt = -1;
    this.bossDownClock = -1;
    this.lastEvadePopupAt = -10;
    this.sound('downbeat');
  }

  pause() {
    if (this.phase !== 'fight') return;
    this.move = { x: 0, y: 0 };
    this.guardHeld = false;
    this.phase = 'paused';
  }

  resume() {
    if (this.phase === 'paused') this.phase = 'fight';
  }

  setGuard(on: boolean) {
    this.guardHeld = on && this.phase === 'fight' && !this.stunned;
  }

  // ─────────────────────────── player actions ───────────────────────────

  private faceTarget(): number {
    const d = distance(this.player, this.boss);
    if (d <= 190) return Math.atan2(this.boss.y - this.player.y, this.boss.x - this.player.x);
    const len = Math.hypot(this.move.x, this.move.y);
    return len > 0.15 ? Math.atan2(this.move.y, this.move.x) : this.aim;
  }

  attack(): boolean {
    if (this.phase !== 'fight' || this.stunned) return false;
    if (this.pendingSwing || this.time < this.swingUntil || this.time < this.dashUntil) return false;
    // 공격을 시작하면 켜져 있던 패기는 풀린다 (패기 → 반격 캔슬).
    this.guardHeld = false;
    const next = this.time <= this.comboExpireAt ? (this.comboIndex + 1) % 3 : 0;
    this.comboIndex = next;
    this.aim = this.faceTarget();
    this.axeAim = this.aim;
    this.swingAt = this.time;
    this.swingKind = 'basic';
    this.swingIndex = next;
    this.swingUntil = this.time + RULES.swingRecover + (next === 2 ? 0.05 : 0);
    this.comboExpireAt = this.swingUntil + RULES.comboWindow;
    this.pendingSwing = { at: this.time + RULES.swingTime, kind: 'basic', index: next };
    this.stats.attacks++;
    this.sound('swing');
    return true;
  }

  special(): boolean {
    if (this.phase !== 'fight' || this.charge < RULES.specialCost || this.stunned) return false;
    if (this.pendingSwing || this.time < this.swingUntil || this.time < this.dashUntil) return false;
    this.charge -= RULES.specialCost;
    this.guardHeld = false;
    this.stats.specials++;
    this.comboIndex = 2;
    this.comboExpireAt = this.time + RULES.specialRecover + 0.25;
    this.aim = this.faceTarget();
    this.axeAim = this.aim;
    this.swingAt = this.time;
    this.swingKind = 'special';
    this.swingIndex = 0;
    this.swingUntil = this.time + RULES.specialRecover;
    this.pendingSwing = { at: this.time + RULES.specialStartup, kind: 'special', index: 0 };
    this.addPopup(this.player.x, this.player.y - 84, '황금 도끼!!', 'gold', 24, 1.0);
    this.addBurst('special', this.player.x, this.player.y - 26, 'gold', this.aim, 30);
    this.sound('special');
    return true;
  }

  dash(): boolean {
    if (this.phase !== 'fight' || this.time < this.dashReadyAt || this.stunned) return false;
    const len = Math.hypot(this.move.x, this.move.y);
    const dir = len > 0.2
      ? { x: this.move.x / len, y: this.move.y / len }
      : { x: Math.cos(this.aim), y: Math.sin(this.aim) };
    this.dashDir = dir;
    this.dashAt = this.time;
    this.dashUntil = this.time + RULES.dashTime;
    this.dashInvulnUntil = this.time + RULES.dashInvuln;
    this.dashReadyAt = this.time + RULES.dashCooldown;
    this.pendingSwing = null;
    this.swingUntil = Math.min(this.swingUntil, this.time);
    this.addBurst('dash', this.player.x, this.player.y - 4, 'teal');
    this.addPopup(this.player.x, this.player.y - 60, '대시!', 'teal', 15, 0.45);
    this.sound('dash');
    return true;
  }

  // ─────────────────────────── simulation ───────────────────────────

  step(raw: number) {
    const dt = clamp(raw, 0, 0.05);
    this.clock += dt;
    this.shake = Math.max(0, this.shake - dt * 46);
    this.flash = Math.max(0, this.flash - dt * 1.9);
    if (this.phase !== 'fight') return;
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      return;
    }
    this.time += dt;

    // Player locomotion / dash
    const p = this.player;
    const len = Math.hypot(this.move.x, this.move.y);
    if (this.time < this.dashUntil) {
      const stepLen = RULES.dashSpeed * dt;
      this.pushInto(this.player, this.dashDir.x * stepLen, this.dashDir.y * stepLen, 18, 22);
      this.playerTrail.push({ x: p.x, y: p.y, at: this.time });
    } else if (len > 0.05) {
      const nx = this.move.x / Math.max(1, len);
      const ny = this.move.y / Math.max(1, len);
      const speed = this.isGuarding() ? RULES.guardSpeed : this.swinging() ? RULES.swingSlow : RULES.moveSpeed;
      this.pushInto(this.player, nx * speed * dt, ny * speed * dt, 18, 20);
      if (!this.swinging() && !this.isGuarding()) this.aim = Math.atan2(this.move.y, this.move.x);
    }
    this.playerTrail = this.playerTrail.filter(t => this.time - t.at < 0.26);
    this.bossTrail = this.bossTrail.filter(t => this.time - t.at < 0.3);

    // Resolve pending swing
    if (this.pendingSwing && this.time >= this.pendingSwing.at) {
      const s = this.pendingSwing;
      this.pendingSwing = null;
      if (s.kind === 'special') this.resolveSpecial();
      else this.resolveBasic(s.index);
      if (this.phase !== 'fight') return;
    }

    // Boss AI
    this.updateBoss(dt);
    if (this.phase !== 'fight') return;

    // Hazards
    this.updateShots(dt);
    if (this.phase !== 'fight') return;
    this.updateZones();
    if (this.phase !== 'fight') return;

    // Prune fx
    this.popups = this.popups.filter(x => this.clock - x.at < x.life);
    this.bursts = this.bursts.filter(x => this.clock - x.at < 0.9);
  }

  private pushInto(point: Point, dx: number, dy: number, padX: number, padY: number) {
    point.x = clamp(point.x + dx, ARENA.left + padX, ARENA.right - padX);
    point.y = clamp(point.y + dy, ARENA.top + padY, ARENA.bottom - padY);
  }

  private resolveBasic(index: number) {
    const b = this.boss;
    const p = this.player;
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const dist = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const inReach = dist <= RULES.reach && Math.abs(angleDiff(ang, this.aim)) <= RULES.arc;
    if (this.bossHp <= 0 || !inReach) {
      this.addPopup(p.x + Math.cos(this.aim) * 42, p.y - 58 + Math.sin(this.aim) * 28, '헛스윙', 'white', 15, 0.6);
      this.sound('swing');
      return;
    }
    const base = RULES.basicDamage[index];
    const dmg = Math.round(base * (this.staggered ? RULES.staggerBonus : 1));
    this.hitBoss(dmg, index === 2 ? 'heavy' : 'hit', this.aim);
    if (this.phase !== 'fight') return;
    this.hitstop = Math.max(this.hitstop, index === 2 ? 0.075 : 0.045);
    this.shake = Math.max(this.shake, index === 2 ? 6 : 3.5);
    this.sound(index === 2 ? 'swingHeavy' : 'swingHit');
  }

  private resolveSpecial() {
    const p = this.player;
    this.addBurst('special', p.x, p.y - 26, 'gold', this.aim, RULES.specialReach);
    this.flash = Math.max(this.flash, 0.42);
    this.shake = Math.max(this.shake, 11);
    if (this.bossHp <= 0 || distance(this.boss, p) > RULES.specialReach + 18) {
      this.addPopup(p.x, p.y - 70, '필살 헛방…', 'white', 16, 0.8);
      this.sound('swingHeavy');
      return;
    }
    const dmg = Math.round(RULES.specialDamage * (this.staggered ? RULES.staggerBonus : 1));
    this.hitBoss(dmg, 'special', this.aim);
    if (this.phase !== 'fight') return;
    this.hitstop = Math.max(this.hitstop, 0.16);
    this.sound('specialHit');
  }

  private hitBoss(dmg: number, kind: 'hit' | 'heavy' | 'special', angle: number) {
    const b = this.boss;
    this.bossHp = Math.max(0, this.bossHp - dmg);
    this.bossHurtUntil = this.time + 0.18;
    this.addPopup(
      b.x + Math.sin(this.time * 31 + dmg) * 10,
      b.y - 74,
      '−' + dmg,
      kind === 'special' ? 'gold' : 'white',
      kind === 'hit' ? 19 : 26,
      0.8,
    );
    this.addBurst('slash', b.x, b.y - 34, kind === 'special' ? 'gold' : 'white', angle, kind === 'hit' ? 52 : 90);
    if (kind === 'heavy') this.addBurst('hit', b.x, b.y - 34, 'white', angle, 42);
    if (kind === 'special') {
      this.addBurst('heavy', b.x, b.y - 34, 'gold', angle, 64);
      this.addBurst('special', b.x, b.y - 34, 'gold', angle, 112);
    }
    if (this.bossHp <= 0) this.bossDefeated();
  }

  // ─────────────────────────── boss brain ───────────────────────────

  private updateBoss(dt: number) {
    const b = this.boss;
    const p = this.player;
    if (this.bossHp <= 0) return;
    if (this.activeAttack) {
      this.updateAttack(dt);
      return;
    }
    if (this.time < this.staggerUntil) return;
    this.idleTimer -= dt;
    const def = this.stage;
    const d = distance(b, p);
    if (d > 98) {
      const ang = Math.atan2(p.y - b.y, p.x - b.x);
      this.pushBoss(Math.cos(ang) * def.speed * dt, Math.sin(ang) * def.speed * dt);
      this.bossWalkAt = this.time;
    } else if (d < 66) {
      const ang = Math.atan2(b.y - p.y, b.x - p.x);
      this.pushBoss(Math.cos(ang) * def.speed * 0.5 * dt, Math.sin(ang) * def.speed * 0.5 * dt);
      this.bossWalkAt = this.time;
    }
    if (this.idleTimer <= 0) {
      const list = def.patterns;
      const pat = list[this.patternIndex % list.length];
      this.patternIndex++;
      this.startAttack(pat);
    }
  }

  private pushBoss(dx: number, dy: number) {
    this.boss.x = clamp(this.boss.x + dx, ARENA.left + 26, ARENA.right - 26);
    this.boss.y = clamp(this.boss.y + dy, ARENA.top + 32, ARENA.bottom - 18);
  }

  private startAttack(pattern: PatternDef) {
    const dir = Math.atan2(this.player.y - this.boss.y, this.player.x - this.boss.x);
    const a: ActiveAttack = {
      id: pattern.id,
      kind: pattern.kind,
      label: pattern.label,
      tone: pattern.tone,
      t: 0,
      tell: pattern.tell,
      fired: false,
      locked: false,
      dir,
      from: { ...this.boss },
      to: { ...this.boss },
      distance: pattern.distance ?? 340,
      travel: pattern.travel ?? 0.28,
      count: pattern.count ?? 5,
      spread: pattern.spread ?? 0.9,
      shotSpeed: pattern.shotSpeed ?? 200,
      shotTone: pattern.shotTone ?? pattern.tone,
      zoneCount: pattern.zoneCount ?? 3,
      zoneRadius: pattern.zoneRadius ?? 52,
      hits: pattern.hits ?? 3,
      hitInterval: pattern.hitInterval ?? 0.4,
      range: pattern.range ?? 112,
      cone: pattern.cone ?? 0.95,
      hitsDone: 0,
      guardedHits: 0,
      resolved: false,
      feintAt: pattern.feintAt ?? 0.5,
      feintDone: false,
      real: pattern.real ?? null,
      endAt: 0,
      startedAt: this.time,
      nextHitDir: dir,
      hitLocked: [],
    };
    if (a.kind === 'feint') {
      a.endAt = a.feintAt + 0.16;
    } else if (a.kind === 'dash') {
      a.to = dashEnd(this.boss, a.dir, a.distance);
      a.endAt = a.tell + a.travel + 0.3;
    } else if (a.kind === 'fan') {
      a.endAt = a.tell + 0.55;
    } else if (a.kind === 'zones') {
      a.endAt = a.tell + 0.6;
      this.spawnZones(a);
    } else {
      a.endAt = a.tell + a.hits * a.hitInterval + 0.3;
    }
    a.hitLocked = Array.from({ length: a.hits }, () => false);
    this.activeAttack = a;
    this.sound(a.tone === 'guard' ? 'tellBlue' : 'tellRed');
    this.addPopup(this.boss.x, this.boss.y - 98, pattern.label, a.tone === 'danger' ? 'red' : 'blue', 15, 0.9);
  }

  private spawnZones(a: ActiveAttack) {
    const px = clamp(this.player.x, ARENA.left + 30, ARENA.right - 30);
    const py = clamp(this.player.y, ARENA.top + 30, ARENA.bottom - 30);
    for (let i = 0; i < a.zoneCount; i++) {
      let x = px;
      let y = py;
      if (i > 0) {
        const ang = -Math.PI / 2 + (i - 1) * 2.399963 + this.patternIndex * 0.7;
        const r = 74 + (i % 2) * 16;
        x = clamp(px + Math.cos(ang) * r, ARENA.left + 24, ARENA.right - 24);
        y = clamp(py + Math.sin(ang) * r, ARENA.top + 24, ARENA.bottom - 22);
      }
      this.zones.push({
        x,
        y,
        r: a.zoneRadius,
        tone: a.tone,
        born: this.time,
        armAt: this.time + a.tell + i * 0.07,
        exploded: false,
        explodedAt: 0,
      });
    }
  }

  private updateAttack(dt: number) {
    const a = this.activeAttack;
    if (!a) return;
    a.t += dt;
    const b = this.boss;
    const p = this.player;

    if (a.kind === 'feint') {
      if (a.t < a.feintAt) {
        a.dir = Math.atan2(p.y - b.y, p.x - b.x);
        a.to = dashEnd(b, a.dir, 320);
        a.from = { ...b };
      } else if (!a.feintDone) {
        a.feintDone = true;
        a.fired = true;
        this.sound('feint');
        this.addPopup(b.x, b.y - 92, '훼이크!', 'white', 20, 0.8);
        this.addBurst('evade', b.x, b.y - 30, 'white');
      } else if (a.t >= a.endAt) {
        if (a.real) this.startAttack(a.real);
        else this.finishAttack();
      }
      return;
    }

    if (a.kind === 'dash') {
      if (a.t < a.tell - 0.24) {
        a.dir = Math.atan2(p.y - b.y, p.x - b.x);
        a.from = { ...b };
        a.to = dashEnd(b, a.dir, a.distance);
      } else if (!a.locked) {
        a.locked = true;
        this.sound('lock');
      }
      if (a.t >= a.tell) {
        if (!a.fired) {
          a.fired = true;
          this.sound('dash');
        }
        const u = clamp((a.t - a.tell) / a.travel, 0, 1);
        b.x = mix(a.from.x, a.to.x, u);
        b.y = mix(a.from.y, a.to.y, u);
        if (u < 1) this.bossTrail.push({ x: b.x, y: b.y, at: this.time });
        if (!a.resolved && u < 1 && distance(b, p) <= 46) {
          a.resolved = true;
          const res = this.hitPlayer(a.tone, {
            guardedDamage: 4,
            unguardedDamage: a.tone === 'guard' ? 15 : 20,
            chargeGain: RULES.guardCharge,
            breakDamage: 24,
            source: { ...b },
            kb: 26,
            hitstop: 0.08,
            shake: 7,
          });
          if (this.phase !== 'fight') return;
          if (res === 'guarded') {
            // 패기로 받아낸 충격으로 보스를 뒤로 밀어내 빈틈을 벌어준다.
            const back = 58;
            b.x = clamp(b.x - Math.cos(a.dir) * back, ARENA.left + 26, ARENA.right - 26);
            b.y = clamp(b.y - Math.sin(a.dir) * back, ARENA.top + 32, ARENA.bottom - 18);
            this.staggerBoss(RULES.guardStagger);
            return;
          }
        }
        if (u >= 1 && a.t >= a.endAt) this.finishAttack();
      }
      return;
    }

    if (a.kind === 'fan') {
      if (!a.fired && a.t < a.tell - 0.2) {
        a.dir = Math.atan2(p.y - b.y, p.x - b.x);
      }
      if (a.t >= a.tell && !a.fired) {
        a.fired = true;
        this.fireFan(a);
        this.sound('shot');
      }
      if (a.t >= a.endAt) this.finishAttack();
      return;
    }

    if (a.kind === 'zones') {
      if (a.t >= a.endAt) this.finishAttack();
      return;
    }

    // combo
    if (a.hitsDone < a.hits) {
      const idx = a.hitsDone;
      const hitAt = a.tell + idx * a.hitInterval;
      if (a.t < hitAt - 0.34) {
        a.nextHitDir = Math.atan2(p.y - b.y, p.x - b.x);
        a.hitLocked[idx] = false;
      } else if (!a.hitLocked[idx]) {
        a.hitLocked[idx] = true;
        this.sound('lock');
      }
      if (a.t >= hitAt) {
        this.resolveComboHit(a, idx);
        if (this.phase !== 'fight') return;
        a.hitsDone++;
      }
    }
    if (a.t >= a.endAt) {
      const staggered = a.guardedHits >= 2;
      this.activeAttack = null;
      if (staggered) this.staggerBoss(RULES.comboGuardStagger);
      else this.idleTimer = this.stage.gap;
    }
  }

  private resolveComboHit(a: ActiveAttack, _idx: number) {
    const b = this.boss;
    const p = this.player;
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const dist = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const inCone = dist <= a.range + 14 && Math.abs(angleDiff(ang, a.nextHitDir)) <= a.cone;
    this.addBurst(
      'slash',
      b.x + Math.cos(a.nextHitDir) * 54,
      b.y - 24 + Math.sin(a.nextHitDir) * 54,
      a.tone === 'guard' ? 'blue' : 'red',
      a.nextHitDir,
      a.range,
    );
    this.sound('swingHeavy');
    if (!inCone) return;
    const res = this.hitPlayer(a.tone, {
      guardedDamage: 3,
      unguardedDamage: 9,
      chargeGain: RULES.comboGuardCharge,
      breakDamage: 22,
      source: { ...b },
      kb: 14,
      hitstop: 0.035,
      shake: 3,
    });
    if (res === 'guarded') a.guardedHits++;
  }

  private fireFan(a: ActiveAttack) {
    const b = this.boss;
    const ox = b.x;
    const oy = b.y - 34;
    const ring = a.spread >= Math.PI * 2 - 0.05;
    for (let i = 0; i < a.count; i++) {
      let ang: number;
      if (ring) ang = a.dir + (Math.PI * 2 * i) / a.count;
      else if (a.count === 1) ang = a.dir;
      else ang = a.dir - a.spread / 2 + (a.spread * i) / (a.count - 1);
      this.shots.push({
        x: ox,
        y: oy,
        vx: Math.cos(ang) * a.shotSpeed,
        vy: Math.sin(ang) * a.shotSpeed,
        r: 10,
        tone: a.shotTone,
        born: this.time,
        life: 3.6,
        dead: false,
      });
    }
  }

  private updateShots(dt: number) {
    const p = this.player;
    for (const s of this.shots) {
      if (s.dead) continue;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (
        this.time - s.born > s.life ||
        s.x < -30 || s.x > SIZE + 30 || s.y < -30 || s.y > SIZE + 30
      ) {
        s.dead = true;
        continue;
      }
      if (distance(s, p) <= s.r + 13) {
        s.dead = true;
        this.hitPlayer(s.tone, {
          guardedDamage: 1,
          unguardedDamage: s.tone === 'guard' ? 7 : 14,
          chargeGain: RULES.shotGuardCharge,
          breakDamage: 18,
          source: { x: s.x, y: s.y },
          kb: 8,
          hitstop: s.tone === 'guard' ? 0.018 : 0.06,
          shake: s.tone === 'guard' ? 2 : 5,
          quietEvade: true,
        });
        if (this.phase !== 'fight') return;
      }
    }
    this.shots = this.shots.filter(s => !s.dead);
  }

  private updateZones() {
    const p = this.player;
    for (const z of this.zones) {
      if (z.exploded || this.time < z.armAt) continue;
      z.exploded = true;
      z.explodedAt = this.time;
      this.addBurst('explode', z.x, z.y, z.tone === 'danger' ? 'red' : 'blue', 0, z.r);
      this.sound('explode');
      this.shake = Math.max(this.shake, 6);
      if (distance(z, p) <= z.r + 4) {
        const res = this.hitPlayer(z.tone, {
          guardedDamage: 5,
          unguardedDamage: z.tone === 'guard' ? 14 : 19,
          chargeGain: RULES.guardCharge,
          breakDamage: 24,
          source: z,
          kb: 22,
          hitstop: 0.08,
          shake: 8,
        });
        if (this.phase !== 'fight') return;
        if (res === 'guarded') this.staggerBoss(RULES.zoneGuardStagger);
      }
    }
    this.zones = this.zones.filter(z => !z.exploded || this.time - z.explodedAt < 0.55);
  }

  private finishAttack() {
    this.activeAttack = null;
    this.idleTimer = this.stage.gap;
  }

  private staggerBoss(dur: number) {
    if (this.bossHp <= 0) return;
    this.staggerUntil = Math.max(this.staggerUntil, this.time + dur);
    this.activeAttack = null;
    // 그로기 동안에는 idleTimer가 줄지 않으므로, 그로기 종료 뒤 짧은 간격만 둔다.
    this.idleTimer = 0.35;
    this.addPopup(this.boss.x, this.boss.y - 88, '빈틈!', 'gold', 23, 0.95);
    this.addBurst('guard', this.boss.x, this.boss.y - 32, 'blue', 0, 62);
  }

  // ─────────────────────────── damage ───────────────────────────

  private hitPlayer(tone: Tone, o: HitOpts): HitResult {
    const p = this.player;
    if (this.time < this.dashInvulnUntil) {
      if (!o.quietEvade || this.time > this.lastEvadePopupAt + 0.25) {
        this.lastEvadePopupAt = this.time;
        this.stats.dodged++;
        this.addPopup(p.x, p.y - 66, '회피!', 'teal', 19, 0.7);
        this.addBurst('evade', p.x, p.y - 26, 'teal', 0, 30);
        this.sound('evade');
        this.gainCharge(RULES.evadeCharge);
      }
      return 'evaded';
    }

    const guarding = this.isGuarding();
    if (guarding && tone === 'guard') {
      this.hp = Math.max(0, this.hp - o.guardedDamage);
      this.stats.guarded++;
      this.stats.damageTaken += o.guardedDamage;
      this.lastGuardAt = this.time;
      this.hitstop = Math.max(this.hitstop, o.hitstop);
      this.shake = Math.max(this.shake, o.shake);
      this.addBurst('guard', p.x, p.y - 26, 'blue', 0, 40);
      this.addPopup(p.x, p.y - 74, '패기! +' + o.chargeGain, 'blue', 21, 0.85);
      this.gainCharge(o.chargeGain);
      this.sound('guard');
      if (this.hp <= 0) this.die();
      return 'guarded';
    }

    if (guarding && tone === 'danger') {
      const dmg = o.breakDamage;
      this.hp = Math.max(0, this.hp - dmg);
      this.stats.damageTaken += dmg;
      this.guardBreakUntil = this.time + RULES.guardBreak;
      this.hurtUntil = this.time + 0.34;
      this.hitstop = Math.max(this.hitstop, 0.09);
      this.shake = Math.max(this.shake, 9);
      this.flash = Math.max(this.flash, 0.16);
      this.addBurst('break', p.x, p.y - 26, 'red', 0, 42);
      this.addPopup(p.x, p.y - 74, '가드 불가! −' + dmg, 'red', 21, 0.95);
      this.sound('guardBreak');
      this.knockBack(o.source, o.kb * 1.3);
      if (this.hp <= 0) this.die();
      return 'broken';
    }

    const dmg = o.unguardedDamage;
    this.hp = Math.max(0, this.hp - dmg);
    this.stats.hurt++;
    this.stats.damageTaken += dmg;
    this.hurtUntil = this.time + 0.28;
    this.hitstop = Math.max(this.hitstop, o.hitstop + 0.02);
    this.shake = Math.max(this.shake, o.shake + 3);
    this.flash = Math.max(this.flash, 0.12);
    this.addBurst('break', p.x, p.y - 26, tone === 'danger' ? 'red' : 'blue', 0, 36);
    this.addPopup(p.x, p.y - 74, '−' + dmg, tone === 'danger' ? 'red' : 'white', 20, 0.8);
    this.sound('hurt');
    this.knockBack(o.source, o.kb);
    if (this.hp <= 0) this.die();
    return 'hit';
  }

  private gainCharge(n: number) {
    if (n <= 0) return;
    const before = this.charge;
    this.charge = Math.min(RULES.maxCharge, this.charge + n);
    if (this.charge >= RULES.maxCharge && before < RULES.maxCharge && this.time > this.chargeReadyAt) {
      this.chargeReadyAt = this.time + 1.5;
      this.sound('chargeReady');
      this.addPopup(this.player.x, this.player.y - 92, '기모찌 MAX!', 'gold', 20, 0.9);
    }
  }

  private knockBack(source: Point, amount: number) {
    const dx = this.player.x - source.x;
    const dy = this.player.y - source.y;
    const d = Math.hypot(dx, dy) || 1;
    this.pushInto(this.player, (dx / d) * amount, (dy / d) * amount, 18, 20);
  }

  private die() {
    this.hp = 0;
    this.phase = 'lose';
    this.activeAttack = null;
    this.pendingSwing = null;
    this.guardHeld = false;
    this.addBurst('die', this.player.x, this.player.y - 30, 'red', 0, 70);
    this.sound('lose');
  }

  private bossDefeated() {
    this.bossHp = 0;
    this.activeAttack = null;
    this.pendingSwing = null;
    this.shots = [];
    this.zones = [];
    this.hitstop = 0.2;
    this.shake = 12;
    this.flash = 0.45;
    this.bossDownAt = this.time;
    this.bossDownClock = this.clock;
    this.addBurst('die', this.boss.x, this.boss.y - 36, 'gold', 0, 86);
    this.addPopup(this.boss.x, this.boss.y - 88, '격파!', 'gold', 28, 1.4);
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
      return { text: '청록 공격은 패기로 받아 기모찌를 채우고, 빨간 경고는 대시로 피해!', tone: 'idle' };
    }
    if (this.phase === 'paused') return { text: '일시 정지', tone: 'idle' };
    if (this.phase === 'stageClear') return { text: '격파! 다음 상대가 기다린다.', tone: 'gold' };
    if (this.phase === 'win') return { text: '해적선 제압 완료!', tone: 'gold' };
    if (this.phase === 'lose') return { text: '다이스 KO — 다시 도전!', tone: 'red' };
    const a = this.activeAttack;
    if (a) {
      if (a.kind === 'feint') {
        if (a.feintDone) return { text: '훼이크였다! 지금 진짜 공격이 온다!', tone: 'red' };
        return { text: '경고가 번쩍인다… 훼이크일 수도 있다!', tone: a.tone === 'danger' ? 'red' : 'blue' };
      }
      if (a.tone === 'danger') return { text: '빨간 경고! 대시로 피해 — ' + a.label, tone: 'red' };
      return { text: '청록 공격! 패기로 받아내 — ' + a.label, tone: 'blue' };
    }
    if (this.time < this.staggerUntil) return { text: '빈틈! 지금 도끼를 쏟아부어라!', tone: 'gold' };
    if (this.charge >= RULES.maxCharge) return { text: '기모찌 MAX — 황금 도끼로 한 방!', tone: 'gold' };
    return { text: '청록은 패기, 빨강은 대시로! 틈을 봐서 공격하자.', tone: 'idle' };
  }
}
