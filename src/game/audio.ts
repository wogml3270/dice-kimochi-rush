/**
 * Web Audio API 절차 합성 (README 6.5).
 * 브라우저 자동재생 정책 때문에 첫 사용자 입력에서 unlock()을 부른다.
 */

export type SoundName =
  | 'jab'
  | 'mid'
  | 'heavy'
  | 'parry'
  | 'fever'
  | 'feverSlash'
  | 'warning'
  | 'ko'
  | 'wave'
  | 'ui'
  | 'chip';

type Ctx = AudioContext;

export class AudioEngine {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private feverNodes: AudioNode[] = [];
  muted = false;

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** 첫 입력에서 호출: AudioContext 생성/재개 */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoise(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }

  private createNoise(ctx: Ctx): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private tone(
    freq: number,
    type: OscillatorType,
    dur: number,
    gain: number,
    opts: { when?: number; slideTo?: number; attack?: number } = {},
  ): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (opts.when ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t0 + dur);
    const attack = opts.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, filterFreq: number, gain: number, opts: { when?: number; q?: number } = {}): void {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (opts.when ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(name: SoundName): void {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'jab':
        this.tone(2000, 'square', 0.04, 0.09);
        this.tone(1500, 'square', 0.05, 0.05, { when: 0.03 });
        break;
      case 'mid':
        this.tone(420, 'sine', 0.09, 0.24);
        this.noise(0.12, 600, 0.28);
        break;
      case 'heavy':
        this.tone(120, 'square', 0.16, 0.3, { slideTo: 60 });
        this.tone(300, 'triangle', 0.12, 0.16);
        this.noise(0.2, 900, 0.36);
        break;
      case 'parry':
        this.tone(1200, 'sine', 0.28, 0.26);
        this.tone(2400, 'sine', 0.22, 0.2, { when: 0.03 });
        this.tone(3600, 'sine', 0.16, 0.1, { when: 0.05 });
        this.noise(0.1, 5200, 0.2);
        break;
      case 'fever': {
        this.tone(200, 'sawtooth', 0.9, 0.22, { slideTo: 1200, attack: 0.02 });
        this.tone(400, 'triangle', 0.9, 0.14, { slideTo: 1600, when: 0.05 });
        for (let i = 0; i < 14; i += 1) {
          this.tone(1600 + i * 40, 'square', 0.03, 0.05, { when: i * 0.06 });
        }
        break;
      }
      case 'feverSlash':
        this.tone(1800, 'sawtooth', 0.18, 0.2, { slideTo: 400 });
        this.noise(0.24, 3200, 0.3);
        break;
      case 'warning':
        this.tone(880, 'square', 0.08, 0.1);
        this.tone(880, 'square', 0.08, 0.1, { when: 0.13 });
        break;
      case 'ko':
        this.tone(523.25, 'sine', 0.6, 0.2);
        this.tone(659.25, 'sine', 0.6, 0.18, { when: 0.08 });
        this.tone(783.99, 'sine', 0.9, 0.2, { when: 0.16 });
        this.tone(1046.5, 'sine', 1.2, 0.14, { when: 0.3 });
        break;
      case 'wave':
        this.tone(392, 'triangle', 0.18, 0.2);
        this.tone(523.25, 'triangle', 0.18, 0.2, { when: 0.12 });
        this.tone(783.99, 'triangle', 0.34, 0.22, { when: 0.24 });
        break;
      case 'ui':
        this.tone(660, 'sine', 0.06, 0.12);
        break;
      case 'chip':
        this.tone(2400, 'triangle', 0.05, 0.06);
        break;
      default:
        break;
    }
  }

  /** 4초짜리 피버 지속음 (피버 발동 시) */
  startFeverDrone(): void {
    if (!this.ctx || !this.master || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, t0);
    osc.frequency.linearRampToValueAtTime(220, t0 + 4);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.07, t0 + 0.25);
    gain.gain.linearRampToValueAtTime(0.0001, t0 + 4);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 4.1);
    this.feverNodes.push(osc, gain);
    window.setTimeout(() => {
      this.feverNodes = [];
    }, 4300);
  }

  stopAll(): void {
    for (const n of this.feverNodes) {
      try {
        (n as OscillatorNode).stop?.();
      } catch {
        /* already stopped */
      }
    }
    this.feverNodes = [];
  }
}

export const audio = new AudioEngine();
