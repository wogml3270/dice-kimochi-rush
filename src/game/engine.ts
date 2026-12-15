/**
 * 게임 모델: 웨이브·판정·연출 상태를 한 곳에서 갱신한다.
 * React(HUD)는 publish된 스냅샷만 구독하고, Canvas는 이 모델을 읽어 그린다.
 */
import { audio } from './audio';
import { CFG, WAVES, WORLD } from './data/config';
import { QUOTES, pick } from './data/quotes';
import { createPlayer, isDashing, startDash, updatePlayer, type Player } from './entities/dice';
import { Effects } from './entities/effects';
import { createEnemy, damageEnemy, knockEnemy, updateEnemy, type Enemy } from './entities/enemies';
import {
  distanceToLine,
  spawnDeath,
  spawnHeavy,
  spawnJab,
  updateProjectile,
  type Projectile,
} from './entities/projectiles';
import { scoreFor } from './systems/combo';
import { consumeSlash, createFeverState, isFeverActive, startFever, tickFever } from './systems/fever';
import { applyGauge, canStartFever, clamp, expressionFor, resolveHit } from './systems/gauge';
import { createParryState, isParryActive, parryReadyRatio, tickParry, tryParry } from './systems/parry';
import { isLastWave, isWaveFinished, waveClearBonus, waveTimeLeft } from './systems/waves';
import type { AttackGrade, Expression, Phase, Rect } from './types';

export interface HudSnapshot {
  phase: Phase;
  hp: number;
  maxHp: number;
  kimochi: number;
  score: number;
  combo: number;
  maxCombo: number;
  wave: number;
  waveTotal: number;
  waveTime: number;
  waveDuration: number;
  waveHint: string;
  enemyName: string;
  enemySubtitle: string;
  enemyHp: number;
  enemyMaxHp: number;
  expression: Expression;
  statusLabel: string;
  feverTime: number;
  feverActive: boolean;
  parryReady: number;
  headbuttReady: number;
  feverReady: boolean;
  muted: boolean;
  resultWin: boolean;
}

const STATUS_LABEL: Record<Expression, string> = {
  calm: '평온',
  smile: '미소',
  joy: '희열',
  fever: '피버 MAX',
  ko: '황홀한 KO',
};

export class GameModel {
  phase: Phase = 'title';
  world = { ...WORLD };
  arena: Rect = { x: 44, y: 176, w: WORLD.w - 88, h: WORLD.h - 268 };

  player: Player = createPlayer(WORLD.w / 2, (WORLD.h + 120) / 2);
  enemy: Enemy | null = null;
  projectiles: Projectile[] = [];
  effects = new Effects();

  parry = createParryState();
  fever = createFeverState();

  hp: number = CFG.maxHp;
  kimochi: number = 0;
  score = 0;
  combo = 0;
  maxCombo = 0;
  waveIndex = 0;
  waveTime = 0;
  waveClearTimer: number = 0;
  resultWin = false;

  /** 연출 상태 (렌더러가 읽는다) */
  hitstop = 0;
  slowmo = 0;
  shake = 0;
  time = 0;
  koFlash = 0;

  muted = false;
  moveX = 0;
  moveY = 0;
  headbuttCooldown = 0;

  /** 최근 입력/판정 기록 (검증·디버깅용 링 버퍼) */
  trace: Array<{ at: number; kind: string; detail?: string }> = [];

  private jabStreak = 0;
  private dashHitDone = false;
  private jabTimer = 0;
  private heavyTimer = 0;
  private deathTimer = 0;
  private publishTimer = 0;
  private listeners = new Set<() => void>();
  private snapshot: HudSnapshot = this.buildSnapshot();

  // ---------------------------------------------------------------- lifecycle

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): HudSnapshot => this.snapshot;

  /** 컨테이너 비율에 맞춰 논리 월드/아레나 크기 조정 (세로 화면은 아레나가 길어진다) */
  setViewport(aspect: number): void {
    const baseH = WORLD.h;
    let w = Math.round(baseH * aspect);
    let h = baseH;
    if (w < 560) {
      w = 560;
      h = Math.round(w / aspect);
    } else if (w > 1360) {
      w = 1360;
      h = Math.round(w / aspect);
    }
    this.world = { w, h };
    const bottom = h > 760 ? 150 : 92;
    this.arena = { x: 44, y: 176, w: w - 88, h: h - 176 - bottom };
    this.player.x = clamp(this.player.x, this.arena.x + 30, this.arena.x + this.arena.w - 30);
    this.player.y = clamp(this.player.y, this.arena.y + 30, this.arena.y + this.arena.h - 30);
    if (this.enemy) {
      this.enemy.homeX = this.arena.x + this.arena.w / 2;
      this.enemy.homeY = this.arena.y + 72;
    }
  }

  start(): void {
    audio.unlock();
    this.resetRun();
    this.startWave(0);
    audio.play('wave');
  }

  restart(): void {
    this.start();
  }

  resetRun(): void {
    this.hp = CFG.maxHp;
    this.kimochi = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.koFlash = 0;
    this.slowmo = 0;
    this.hitstop = 0;
    this.shake = 0;
    this.resultWin = false;
    this.waveClearTimer = 0;
    this.player = createPlayer(
      this.arena.x + this.arena.w / 2,
      this.arena.y + Math.max(this.arena.h * 0.72, 210),
    );
    this.parry = createParryState();
    this.fever = createFeverState();
    this.projectiles = [];
    this.effects.clear();
    this.headbuttCooldown = 0;
    this.jabStreak = 0;
  }

  togglePause(): void {
    if (this.phase === 'playing' || this.phase === 'waveClear') {
      this.phase = 'paused';
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
    this.publish();
    audio.play('ui');
  }

  pause(): void {
    if (this.phase === 'playing' || this.phase === 'waveClear') {
      this.phase = 'paused';
      this.publish();
    }
  }

  toggleMute(): void {
    this.muted = !this.muted;
    audio.setMuted(this.muted);
    this.publish();
  }

  private log(kind: string, detail?: string): void {
    this.trace.push({ at: Number(this.time.toFixed(2)), kind, ...(detail ? { detail } : {}) });
    if (this.trace.length > 30) this.trace.shift();
  }

  setMove(x: number, y: number): void {
    this.moveX = clamp(x, -1, 1);
    this.moveY = clamp(y, -1, 1);
  }

  // ------------------------------------------------------------------ actions

  requestParry(): void {
    if (this.phase !== 'playing') return;
    audio.unlock();
    if (tryParry(this.parry)) {
      this.log('parry', `window=${CFG.parryWindow}s`);
      audio.play('mid');
      this.effects.ring(this.player.x, this.player.y, 62, '#FF2D2D', 0.35, 3);
      this.effects.sparkBurst(this.player.x, this.player.y, 10, '#FF2D2D', 180, 2);
      this.publish();
    }
  }

  requestHeadbutt(): void {
    if (this.phase !== 'playing' || this.headbuttCooldown > 0) return;
    audio.unlock();
    const mx = this.moveX;
    const my = this.moveY;
    const dirX = Math.abs(mx) + Math.abs(my) > 0.2 ? mx : this.player.facing;
    const dirY = Math.abs(mx) + Math.abs(my) > 0.2 ? my : 0;
    startDash(this.player, dirX, dirY);
    this.log('headbutt');
    this.headbuttCooldown = CFG.headbuttCooldown;
    this.dashHitDone = false;
    this.effects.ring(this.player.x, this.player.y, 54, '#F5C542', 0.3, 3);
    audio.play('mid');
    this.publish();
  }

  requestFever(): void {
    if (this.phase !== 'playing' || isFeverActive(this.fever)) return;
    if (!canStartFever(this.kimochi)) {
      audio.play('ui');
      return;
    }
    audio.unlock();
    this.kimochi = 0;
    this.log('fever');
    startFever(this.fever);
    audio.play('fever');
    audio.startFeverDrone();
    this.effects.flash('#F5C542', 0.45);
    this.effects.ring(this.player.x, this.player.y, 220, '#F5C542', 0.7, 8);
    this.effects.chipBurst(this.player.x, this.player.y, 40, 340);
    this.effects.bubble(this.player.x, this.player.y - 104, QUOTES.fever[0], 'fever', 1.6);
    this.shake = 12;
    this.publish();
  }

  // ------------------------------------------------------------------- update

  update(rawDt: number): void {
    const dt = clamp(rawDt, 0, 0.05);
    this.time += dt;
    this.publishTimer += dt;

    if (this.phase !== 'paused') {
      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - dt);
        this.effects.update(dt * 0.25);
      } else {
        const scale = this.slowmo > 0 ? 0.32 : 1;
        this.slowmo = Math.max(0, this.slowmo - dt);
        const wdt = dt * scale;
        this.shake = Math.max(0, this.shake - dt * 45);
        this.koFlash = Math.max(0, this.koFlash - dt);

        if (this.phase === 'playing') this.updatePlaying(wdt);
        else if (this.phase === 'waveClear') this.updateWaveClear(wdt);

        this.effects.update(wdt);
      }
    }

    if (this.publishTimer >= 0.05) {
      this.publishTimer = 0;
      this.publish();
    }
  }

  private updatePlaying(dt: number): void {
    this.waveTime += dt;
    tickParry(this.parry, dt);
    this.headbuttCooldown = Math.max(0, this.headbuttCooldown - dt);
    updatePlayer(this.player, this.moveX, this.moveY, dt, this.arena);

    if (isFeverActive(this.fever)) {
      tickFever(this.fever, dt);
      if (consumeSlash(this.fever)) this.doFeverSlash();
      if (Math.random() < 0.55) {
        const a = Math.random() * Math.PI * 2;
        const r = 40 + Math.random() * 50;
        this.effects.sparkBurst(
          this.player.x + Math.cos(a) * r,
          this.player.y + Math.sin(a) * r * 0.6,
          2,
          Math.random() < 0.5 ? '#F5C542' : '#FFF3C4',
          90,
          2,
        );
      }
    }

    if (this.enemy) updateEnemy(this.enemy, dt);
    this.updateSpawner(dt);
    this.updateProjectiles(dt);
    this.updateHeadbutt();

    if (this.enemy && isWaveFinished(this.waveTime, this.enemy.hp)) {
      this.endWave();
    }
  }

  private updateWaveClear(dt: number): void {
    this.waveClearTimer -= dt;
    if (this.waveClearTimer > 0) return;
    if (isLastWave(this.waveIndex)) {
      this.finishRun(true);
    } else {
      this.startWave(this.waveIndex + 1);
    }
  }

  // ------------------------------------------------------------------- waves

  private startWave(index: number): void {
    const wave = WAVES[index];
    this.waveIndex = index;
    this.waveTime = 0;
    this.jabStreak = 0;
    this.enemy = createEnemy(
      wave.key,
      wave.name,
      wave.subtitle,
      wave.hp,
      this.arena.x + this.arena.w / 2,
      this.arena.y + 72,
    );
    for (const p of this.projectiles) {
      this.effects.sparkBurst(p.x, p.y, 6, '#C9C3B8', 140, 2);
    }
    this.projectiles = [];
    this.log('wave-start', `${wave.name}`);
    this.jabTimer = 1.7;
    this.heavyTimer = wave.heavyInterval * 0.8;
    this.deathTimer = Math.max(2.4, wave.deathInterval * 0.75);
    this.phase = 'playing';
    this.effects.ring(this.enemy.x, this.enemy.y, 170, '#FF3FA4', 0.6, 4);
    this.publish();
  }

  private endWave(): void {
    const bonus = waveClearBonus(this.waveTime, this.enemy?.hp ?? 0, this.enemy?.maxHp ?? 1);
    this.score += bonus;
    // 프로토타입 배려: 웨이브 클리어 시 소량 회복 (기본 회복 없음 원칙의 예외)
    if (this.hp < CFG.maxHp) {
      const healed = Math.min(25, CFG.maxHp - this.hp);
      this.hp += healed;
      this.effects.text(this.player.x, this.player.y - 70, `+${Math.round(healed)} HP`, '#7BE58A', 22);
    }
    this.log('wave-clear', `wave=${this.waveIndex + 1}`);
    this.phase = 'waveClear';
    this.waveClearTimer = CFG.waveClearPause;
    this.projectiles = [];
    this.effects.ring(this.player.x, this.player.y, 160, '#F5C542', 0.6, 5);
    this.effects.chipBurst(this.player.x, this.player.y, 18, 260);
    this.effects.bubble(this.player.x, this.player.y - 104, QUOTES.waveClear[0], 'pleasure', 1.6);
    audio.play('wave');
    this.publish();
  }

  private finishRun(win: boolean): void {
    this.phase = 'result';
    this.resultWin = win;
    if (win) {
      this.effects.chipBurst(this.player.x, this.player.y, 40, 320);
      this.effects.flash('#F5C542', 0.4);
      audio.play('wave');
    } else {
      this.koFlash = 1;
      audio.play('ko');
    }
    this.publish();
  }

  // ----------------------------------------------------------------- spawner

  private updateSpawner(dt: number): void {
    const wave = WAVES[this.waveIndex];
    const enemy = this.enemy;
    if (!enemy || enemy.hp <= 0) return;
    if (enemy.stagger > 0) return;

    const from = { x: enemy.x, y: enemy.y + 40 };

    this.jabTimer -= dt;
    if (wave.jabInterval > 0 && this.jabTimer <= 0) {
      this.jabTimer = wave.jabInterval;
      for (let i = 0; i < wave.jabBurst; i += 1) {
        const jitter = (i - (wave.jabBurst - 1) / 2) * 46;
        const target = { x: this.player.x + jitter + (Math.random() - 0.5) * 40, y: this.player.y + (Math.random() - 0.5) * 30 };
        this.projectiles.push(spawnJab(from, target));
      }
      audio.play('jab');
    }

    this.heavyTimer -= dt;
    if (wave.heavyInterval > 0 && this.heavyTimer <= 0) {
      this.heavyTimer = wave.heavyInterval;
      this.projectiles.push(spawnHeavy(from, { x: this.player.x, y: this.player.y }));
      audio.play('warning');
    }

    if (wave.deathInterval > 0) {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.deathTimer = wave.deathInterval;
        this.projectiles.push(spawnDeath(from, { x: this.player.x, y: this.player.y }));
        this.effects.slash(enemy.x, enemy.y + 20, Math.PI / 2, 220, '#FF2D2D', '#FFD9D9', 0.2, 18);
        audio.play('warning');
        this.effects.text(enemy.x, enemy.y + 70, '사자의 노래', '#FF6B6B', 18);
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (p.dead) continue;
      const wasFired = p.fired;
      updateProjectile(p, dt, this.arena);

      if (!wasFired && p.fired && p.kind === 'death') {
        this.resolveDeathSlash(p);
      }
      if (p.dead || !p.fired) continue;

      if (p.kind === 'death') continue;

      const dx = p.x - this.player.x;
      const dy = p.y - this.player.y;
      const hitR = p.r + this.player.radius * 0.82;
      if (dx * dx + dy * dy > hitR * hitR) continue;

      p.dead = true;
      if (isFeverActive(this.fever)) {
        this.effects.sparkBurst(p.x, p.y, 8, '#F5C542', 200, 2);
        continue;
      }
      if (isParryActive(this.parry)) {
        this.resolveParry(p.kind === 'heavy' ? 'heavy' : 'jab', p.x, p.y);
      } else {
        this.applyHit(p.kind === 'heavy' ? 'heavy' : 'jab', p.x, p.y);
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  private resolveDeathSlash(p: Projectile): void {
    const onLine = distanceToLine(this.player, p.origin, p.angle) < 42;
    if (isFeverActive(this.fever)) {
      this.effects.sparkBurst(this.player.x, this.player.y, 12, '#F5C542', 220, 2);
      return;
    }
    if (isParryActive(this.parry)) {
      this.resolveParry('death', this.player.x, this.player.y);
      p.hit = true;
      return;
    }
    if (onLine) {
      p.hit = true;
      this.applyHit('death', this.player.x, this.player.y);
    }
  }

  // ------------------------------------------------------------------ combat

  private resolveParry(grade: AttackGrade, x: number, y: number): void {
    this.log('parry-success', grade);
    const outcome = resolveHit(grade, { parried: true, hpRatio: this.hp / CFG.maxHp });
    this.combo = 0;
    this.jabStreak = 0;
    this.score += scoreFor(outcome.score, this.combo, isFeverActive(this.fever));
    this.hitstop = Math.max(this.hitstop, outcome.hitstop);

    if (grade === 'death') {
      this.slowmo = 0.6;
      this.shake = outcome.shake;
      this.effects.slash(x, y, -Math.PI / 4, 300, '#FF2D2D', '#FFE1E1', 0.4, 30);
      this.effects.sparkBurst(x, y, 46, '#FF2D2D', 420, 3);
      this.effects.sparkBurst(x, y, 26, '#1A0000', 300, 4);
      this.effects.ring(x, y, 150, '#FF2D2D', 0.5, 5);
      this.effects.text(x, y - 40, 'PARRY!', '#FF2D2D', 30);
      this.effects.text(x, y - 4, `+${outcome.kimochiDelta}%`, '#F5C542', 26);
      this.effects.bubble(x, y - 100, QUOTES.parry[0], 'parry', 1.3);
      this.effects.flash('#FF2D2D', 0.28);
      if (this.enemy) this.enemy.stagger = 2;
      audio.play('parry');
    } else {
      this.shake = outcome.shake;
      this.effects.sparkBurst(x, y, 14, '#FF2D2D', 240, 2);
      this.effects.ring(x, y, 60, '#FF2D2D', 0.3, 3);
      this.effects.text(x, y - 30, '패기!', '#FF8A8A', 18);
      audio.play('parry');
    }

    const gauge = applyGauge(this.kimochi, outcome.kimochiDelta);
    this.kimochi = gauge.gauge;
    this.score += gauge.overflowScore;
  }

  private applyHit(grade: AttackGrade, x: number, y: number): void {
    if (grade === 'jab') this.jabStreak += 1;
    else this.jabStreak = 0;

    const outcome = resolveHit(grade, {
      parried: false,
      hpRatio: this.hp / CFG.maxHp,
      jabStreak: this.jabStreak,
    });

    this.hp = clamp(this.hp + outcome.hpDelta, 0, CFG.maxHp);
    this.log('hit', `${grade} hp=${Math.round(this.hp)}`);
    const gauge = applyGauge(this.kimochi, outcome.kimochiDelta);
    this.kimochi = gauge.gauge;

    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.score += gauge.overflowScore + scoreFor(outcome.score, this.combo, isFeverActive(this.fever));
    this.hitstop = Math.max(this.hitstop, outcome.hitstop);
    this.shake = Math.max(this.shake, outcome.shake);
    this.player.hurtFlash = 0.3;

    if (grade === 'jab') {
      this.effects.sparkBurst(x, y, 8, '#BFBFBF', 170, 2);
      this.effects.text(this.player.x, this.player.y - 50, `${outcome.kimochiDelta}%`, '#FF8A8A', 18);
      if (Math.random() < CFG.jab.bubbleChance) {
        this.effects.bubble(this.player.x, this.player.y - 106, pick(QUOTES.jab), 'tickle', 1.1);
      }
      audio.play('jab');
    } else if (grade === 'heavy') {
      this.effects.chipBurst(x, y, 20, 280);
      this.effects.sparkBurst(x, y, 24, '#F5C542', 340, 3);
      this.effects.ring(x, y, 110, '#F5C542', 0.45, 4);
      this.effects.text(this.player.x, this.player.y - 56, `+${outcome.kimochiDelta}%`, '#F5C542', 26);
      this.effects.bubble(this.player.x, this.player.y - 112, pick(QUOTES.heavy), 'pleasure', 1.3);
      this.effects.flash('#F5C542', 0.16);
      audio.play('heavy');
    } else {
      this.effects.chipBurst(x, y, 16, 300);
      this.effects.sparkBurst(x, y, 30, '#FF2D2D', 360, 3);
      this.effects.text(this.player.x, this.player.y - 56, `${outcome.hpDelta}`, '#FF5555', 30);
      this.effects.bubble(this.player.x, this.player.y - 112, QUOTES.death[0], 'ko', 1.5);
      this.effects.flash('#FF2D2D', 0.3);
      audio.play('heavy');
    }

    if (this.hp <= 0) this.ko();
  }

  private ko(): void {
    this.phase = 'result';
    this.resultWin = false;
    this.slowmo = 1.4;
    this.koFlash = 1;
    this.projectiles = [];
    this.effects.flash('#F5C542', 0.5);
    this.effects.chipBurst(this.player.x, this.player.y, 30, 300);
    this.effects.bubble(this.player.x, this.player.y - 104, QUOTES.ko[0], 'ko', 2.2);
    audio.play('ko');
    this.publish();
  }

  private updateHeadbutt(): void {
    if (!isDashing(this.player)) {
      this.dashHitDone = false;
      return;
    }
    for (const p of this.projectiles) {
      if (p.dead || p.kind !== 'jab' || !p.fired) continue;
      const dx = p.x - this.player.x;
      const dy = p.y - this.player.y;
      if (dx * dx + dy * dy < 72 * 72) {
        p.dead = true;
        this.score += scoreFor(30, this.combo, isFeverActive(this.fever));
        this.effects.sparkBurst(p.x, p.y, 8, '#D9D9D9', 160, 2);
        audio.play('chip');
      }
    }

    const enemy = this.enemy;
    if (enemy && !this.dashHitDone) {
      const dx = enemy.x - this.player.x;
      const dy = enemy.y - this.player.y;
      if (dx * dx + dy * dy < 130 * 130) {
        this.dashHitDone = true;
        damageEnemy(enemy, CFG.headbuttDamage);
        knockEnemy(enemy, this.player.dashDirX, Math.max(0.1, this.player.dashDirY), 360);
        this.score += scoreFor(80, this.combo, isFeverActive(this.fever));
        this.shake = Math.max(this.shake, 7);
        this.hitstop = Math.max(this.hitstop, 0.05);
        this.effects.sparkBurst(enemy.x, enemy.y, 20, '#FFF3C4', 260, 3);
        this.effects.text(enemy.x, enemy.y - 90, `-${CFG.headbuttDamage}`, '#F5C542', 22);
        audio.play('heavy');
      }
    }
  }

  private doFeverSlash(): void {
    const angle = -Math.PI / 3 + Math.random() * 0.6;
    this.effects.slash(this.player.x, this.player.y - 10, angle, 520, '#FFE9A8', '#FFFFF2', 0.42, 54);
    this.effects.slash(this.player.x, this.player.y - 10, angle + Math.PI * 0.75, 470, '#F5C542', '#FFF3C4', 0.5, 38);
    this.effects.flash('#F5C542', 0.26);
    this.effects.chipBurst(this.player.x, this.player.y, 26, 340);
    this.shake = 16;
    this.hitstop = Math.max(this.hitstop, 0.05);

    for (const p of this.projectiles) {
      this.effects.sparkBurst(p.x, p.y, 4, '#FFE9A8', 180, 2);
    }
    this.projectiles = [];

    const enemy = this.enemy;
    if (enemy) {
      damageEnemy(enemy, CFG.feverSlashDamage);
      knockEnemy(enemy, -0.2, 0.6, 220);
      this.effects.chipBurst(enemy.x, enemy.y, 30, 320);
      this.effects.sparkBurst(enemy.x, enemy.y, 24, '#F5C542', 320, 3);
      this.effects.text(enemy.x, enemy.y - 96, `-${CFG.feverSlashDamage}`, '#FFF3C4', 26);
    }
    this.score += scoreFor(800, this.combo, true);
    audio.play('feverSlash');

    if (enemy && enemy.hp <= 0) this.endWave();
  }

  // ----------------------------------------------------------------- publish

  private statusLabel(): string {
    if (this.phase === 'result' && !this.resultWin) return STATUS_LABEL.ko;
    if (isFeverActive(this.fever)) return '피버 MAX';
    if (isParryActive(this.parry)) return '무장색 패기';
    if (isDashing(this.player)) return '박치기';
    return STATUS_LABEL[this.expression()];
  }

  expression(): Expression {
    if (this.phase === 'result' && !this.resultWin) return 'ko';
    return expressionFor(this.kimochi);
  }

  private buildSnapshot(): HudSnapshot {
    const wave = WAVES[this.waveIndex];
    return {
      phase: this.phase,
      hp: this.hp,
      maxHp: CFG.maxHp,
      kimochi: this.kimochi,
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      wave: this.waveIndex + 1,
      waveTotal: WAVES.length,
      waveTime: waveTimeLeft(this.waveTime),
      waveDuration: CFG.waveDuration,
      waveHint: wave.hint,
      enemyName: this.enemy?.name ?? '',
      enemySubtitle: this.enemy?.subtitle ?? '',
      enemyHp: this.enemy?.hp ?? 0,
      enemyMaxHp: this.enemy?.maxHp ?? 1,
      expression: this.expression(),
      statusLabel: this.statusLabel(),
      feverTime: this.fever.time,
      feverActive: isFeverActive(this.fever),
      parryReady: parryReadyRatio(this.parry),
      headbuttReady: this.headbuttCooldown <= 0 ? 1 : 1 - this.headbuttCooldown / CFG.headbuttCooldown,
      feverReady: canStartFever(this.kimochi),
      muted: this.muted,
      resultWin: this.resultWin,
    };
  }

  publish(): void {
    this.snapshot = this.buildSnapshot();
    for (const fn of this.listeners) fn();
  }
}
