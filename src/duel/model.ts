export const SIZE = 480;
export const BEAT = 0.5;
export const RULES = { bossHp: 90, cost: 22, charge: 40, firstPunch: 3.5, cycle: 4, tell: 1.25, lock: 0.36, winded: 1.5, reach: 110, swing: 0.16, swingEnd: 0.43, perfect: 0.095 } as const;
type Point = { x: number; y: number };
export type Phase = 'intro' | 'fight' | 'paused' | 'win' | 'lose';
export type Cue = 'take' | 'dodge' | 'strike' | 'charged' | 'beat-strike' | 'whiff' | 'blocked';
export type Sound = 'beat' | 'downbeat' | 'tell' | 'lock' | 'windup' | 'take' | 'dodge' | 'strike' | 'charged' | 'beat-strike' | 'whiff' | 'blocked' | 'win' | 'lose';
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const HOME = { x: 240, y: 200 };
const START = { x: 240, y: 302 };
const box = { left: 34, right: 446, top: 139, bottom: 434 };
const push = (p: Point, x: number, y: number) => {
  p.x = clamp(p.x + x, box.left, box.right);
  p.y = clamp(p.y + y, box.top, box.bottom);
};
export class DuelModel {
  phase: Phase = 'intro';
  time = 0;
  previousBeat = 0;
  hp = 100;
  bossHp: number = RULES.bossHp;
  charge = 0;
  player = { ...START };
  boss = { ...HOME };
  target = { ...START };
  move = { x: 0, y: 0 };
  aim = -Math.PI / 2;
  axeAim = -Math.PI / 2;
  punchAt: number = RULES.firstPunch;
  swingAt = -1;
  swingResolved = true;
  punched = false;
  told = false;
  locked = false;
  hurtUntil = -1;
  impactUntil = -1;
  hitstop = 0;
  last: { cue: Cue; x: number; y: number; at: number; amount: number } | null = null;
  punchesTaken = 0;
  poweredHits = 0;
  onBeatHits = 0;
  constructor(private sound: (cue: Sound) => void = () => {}) {}

  start() {
    Object.assign(this, new DuelModel(this.sound));
    this.phase = 'fight';
    this.sound('downbeat');
  }

  pause() {
    if (this.phase !== 'fight') return;
    this.move = { x: 0, y: 0 };
    this.phase = 'paused';
  }

  resume() { if (this.phase === 'paused') this.phase = 'fight'; }

  get untilPunch() { return this.punchAt - this.time; }
  get telling() { return this.untilPunch > 0 && this.untilPunch <= RULES.tell; }
  get winded() { return this.punched && this.untilPunch >= -RULES.winded; }
  get swinging() { return this.swingAt >= 0 && this.time - this.swingAt < RULES.swingEnd; }

  swing() {
    if (this.phase !== 'fight' || this.swinging) return;
    // A forgiving auto-face inside the strike radius, but a whiff never consumes charge.
    this.axeAim = distance(this.boss, this.player) <= RULES.reach + 18
      ? Math.atan2(this.boss.y - this.player.y, this.boss.x - this.player.x)
      : this.aim;
    this.swingAt = this.time;
    this.swingResolved = false;
    this.sound('windup');
  }

  step(raw: number) {
    if (this.phase !== 'fight') return;
    const dt = clamp(raw, 0, 0.05);
    this.time += dt;
    this.hitstop = Math.max(0, this.hitstop - dt);
    const beat = Math.floor((this.time + 1e-7) / BEAT);
    if (beat !== this.previousBeat) {
      this.previousBeat = beat;
      this.sound(beat % 4 === 0 ? 'downbeat' : 'beat');
    }

    if (this.untilPunch < -RULES.winded - 0.38) {
      this.punchAt += RULES.cycle;
      this.punched = this.told = this.locked = false;
    }

    const length = Math.hypot(this.move.x, this.move.y);
    if (length > 0 && this.hitstop === 0) {
      this.aim = Math.atan2(this.move.y, this.move.x);
      const speed = this.swinging ? 83 : 172;
      push(this.player, this.move.x / Math.max(1, length) * speed * dt, this.move.y / Math.max(1, length) * speed * dt);
    }

    if (!this.locked && !this.punched) this.target = { ...this.player };
    if (this.telling && !this.told) {
      this.told = true;
      this.sound('tell');
    }
    if (this.telling && this.untilPunch <= RULES.lock && !this.locked) {
      this.locked = true;
      this.sound('lock');
    }

    const dx = this.target.x - HOME.x;
    const dy = this.target.y - HOME.y;
    const len = Math.hypot(dx, dy);
    const advance = Math.min(129, Math.max(0, len - 45));
    const ux = len > 0 ? dx / len : 0;
    const uy = len > 0 ? dy / len : 1;
    const progress = clamp((RULES.lock - this.untilPunch) / RULES.lock, 0, 1);
    const follow = this.punched ? 1 - clamp((-this.untilPunch - RULES.winded) / 0.36, 0, 1) : progress ** 3;
    this.boss.x = HOME.x + ux * advance * follow;
    this.boss.y = HOME.y + uy * advance * follow;

    if (!this.punched && this.untilPunch <= 0) {
      this.punched = true;
      this.impactUntil = this.time + 0.35;
      const end = punchCenter(this.target);
      if (distance(this.player, end) <= 37) {
        this.punchesTaken++;
        this.hp = Math.max(0, this.hp - RULES.cost);
        this.charge = Math.min(100, this.charge + RULES.charge);
        this.hurtUntil = this.time + 0.27;
        this.hitstop = 0.068;
        this.report('take', this.player, RULES.charge);
        push(this.player, ux * 17, uy * 17);
        if (this.hp === 0) {
          this.phase = 'lose';
          this.sound('lose');
          return;
        }
      } else {
        this.report('dodge', end, 0);
      }
    }

    if (!this.swingResolved && this.time >= this.swingAt + RULES.swing) {
      this.swingResolved = true;
      this.resolveSwing();
    }
  }

  private resolveSwing() {
    const dx = this.boss.x - this.player.x;
    const dy = this.boss.y - this.player.y;
    const dist = Math.hypot(dx, dy);
    const front = dx * Math.cos(this.axeAim) + dy * Math.sin(this.axeAim) >= dist * 0.43;
    if (dist > RULES.reach || !front) {
      this.report('whiff', this.player, 0);
      return;
    }
    const hitTime = this.swingAt + RULES.swing;
    const perfect = Math.abs(hitTime - Math.round(hitTime / BEAT) * BEAT) <= RULES.perfect;
    // Outside the opening, Franky guards. No payout or lost charge.
    if (!this.winded) {
      this.hitstop = 0.032;
      this.report('blocked', this.boss, 0);
      return;
    }
    const powered = this.charge >= RULES.charge;
    if (powered) {
      this.charge -= RULES.charge;
      this.poweredHits++;
    }
    if (perfect) this.onBeatHits++;
    const damage = (powered ? 30 : 7) + (perfect ? (powered ? 8 : 3) : 0);
    this.bossHp = Math.max(0, this.bossHp - damage);
    this.hitstop = powered ? 0.085 : 0.045;
    this.report(perfect && powered ? 'beat-strike' : powered ? 'charged' : 'strike', this.boss, damage);
    if (this.bossHp === 0) {
      this.phase = 'win';
      this.sound('win');
    }
  }

  private report(cue: Cue, p: Point, amount: number) {
    this.last = { cue, ...p, at: this.time, amount };
    this.sound(cue);
  }
}

export function punchCenter(target: Point): Point {
  const x = target.x - HOME.x;
  const y = target.y - HOME.y;
  const d = Math.hypot(x, y);
  const traveled = Math.min(174, d);
  return d ? { x: HOME.x + x / d * traveled, y: HOME.y + y / d * traveled } : { ...HOME };
}
