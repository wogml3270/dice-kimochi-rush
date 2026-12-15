/** 피격 연출 파티클 모음 (카지노 칩·스파크·데미지 숫자·말풍선·참격 궤적). */

export interface Chip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface Ring {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface FloatText {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  size: number;
  bold: boolean;
}

export interface Bubble {
  id: number;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  text: string;
  mood: 'tickle' | 'pleasure' | 'parry' | 'ko' | 'fever';
}

export interface SlashTrail {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  life: number;
  maxLife: number;
  color: string;
  inner: string;
}

const CHIP_COLORS = ['#F5C542', '#FF3FA4', '#FFF3C4', '#7B4DFF', '#E8E1D0'];

export class Effects {
  chips: Chip[] = [];
  sparks: Spark[] = [];
  rings: Ring[] = [];
  texts: FloatText[] = [];
  bubbles: Bubble[] = [];
  slashes: SlashTrail[] = [];
  flashColor = '#ffffff';
  flashAlpha = 0;
  private bubbleId = 1;

  chipBurst(x: number, y: number, count: number, power = 260): void {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = power * (0.45 + Math.random() * 0.85);
      this.chips.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 120,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 14,
        size: 5 + Math.random() * 7,
        life: 0.7 + Math.random() * 0.6,
        maxLife: 1.3,
        color: CHIP_COLORS[Math.floor(Math.random() * CHIP_COLORS.length)],
        gravity: 720,
      });
    }
  }

  sparkBurst(x: number, y: number, count: number, color: string, power = 320, width = 3): void {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = power * (0.35 + Math.random());
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.6,
        color,
        width,
      });
    }
  }

  ring(x: number, y: number, maxR: number, color: string, life = 0.45, width = 4): void {
    this.rings.push({ x, y, r: maxR * 0.2, maxR, life, maxLife: life, color, width });
  }

  text(x: number, y: number, text: string, color: string, size = 22, bold = true): void {
    this.texts.push({ x, y, vy: -70, life: 0.85, maxLife: 0.85, text, color, size, bold });
  }

  bubble(x: number, y: number, text: string, mood: Bubble['mood'], life = 1.25): void {
    this.bubbles.push({ id: this.bubbleId++, x, y, life, maxLife: life, text, mood });
    // 말풍선은 최대 2개만 동시 표시 (README 5.1)
    while (this.bubbles.length > 2) this.bubbles.shift();
  }

  slash(x: number, y: number, angle: number, length: number, color = '#FFE9A8', inner = '#FFFDF2', life = 0.3, width = 26): void {
    this.slashes.push({ x, y, angle, length, width, life, maxLife: life, color, inner });
  }

  flash(color: string, alpha: number): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  update(dt: number): void {
    for (const c of this.chips) {
      c.life -= dt;
      c.vy += c.gravity * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;
      if (c.y > 640) c.life = 0;
    }
    this.chips = this.chips.filter((c) => c.life > 0);

    for (const s of this.sparks) {
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.92;
      s.vy *= 0.92;
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);

    for (const r of this.rings) {
      r.life -= dt;
      const t = 1 - r.life / r.maxLife;
      r.r = r.maxR * (0.2 + t * 0.8);
    }
    this.rings = this.rings.filter((r) => r.life > 0);

    for (const t of this.texts) {
      t.life -= dt;
      t.y += t.vy * dt;
      t.vy *= 0.94;
    }
    this.texts = this.texts.filter((t) => t.life > 0);

    for (const b of this.bubbles) b.life -= dt;
    this.bubbles = this.bubbles.filter((b) => b.life > 0);

    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter((s) => s.life > 0);

    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 3.2);
  }

  clear(): void {
    this.chips = [];
    this.sparks = [];
    this.rings = [];
    this.texts = [];
    this.bubbles = [];
    this.slashes = [];
    this.flashAlpha = 0;
  }
}
