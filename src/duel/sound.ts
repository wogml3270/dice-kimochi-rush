import type { Sound } from './model';

/**
 * Web Audio 절차 합성 사운드. 외부 음원은 짧은 합성 음성('Yes!') 한 개만 사용한다.
 */
export class DuelSound {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private voice: AudioBuffer | null = null;
  private enabled = true;

  unlock() {
    const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      if (!this.context) {
        const ctx = (this.context = new Ctor());
        this.gain = ctx.createGain();
        this.gain.gain.value = this.enabled ? 0.6 : 0;
        this.gain.connect(ctx.destination);
        this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        void fetch(import.meta.env.BASE_URL + 'assets/audio/duel-yes.wav')
          .then(r => { if (!r.ok) throw new Error('Duel voice unavailable'); return r.arrayBuffer(); })
          .then(bytes => ctx.decodeAudioData(bytes))
          .then(audio => { this.voice = audio; })
          .catch(() => {});
      }
      if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
    } catch {
      /* 시각 단서만으로도 전투가 가능해야 한다. */
    }
  }

  mute(muted: boolean) {
    this.enabled = !muted;
    if (this.context && this.gain) {
      this.gain.gain.setTargetAtTime(muted ? 0 : 0.6, this.context.currentTime, 0.015);
    }
  }

  close() {
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.context = null;
    this.gain = null;
    this.noise = null;
  }

  private tone(freq: number, to: number, length: number, vol: number, kind: OscillatorType = 'sine', delay = 0) {
    const ctx = this.context;
    const main = this.gain;
    if (!ctx || !main) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = kind;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + length);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(vol, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(env).connect(main);
    osc.start(start);
    osc.stop(start + length + 0.012);
  }

  private grit(freq: number, time: number, vol: number, delay = 0, q = 0.8) {
    const ctx = this.context;
    const main = this.gain;
    if (!ctx || !main || !this.noise) return;
    const start = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const e = ctx.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, start);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.45), start + time);
    f.Q.value = q;
    e.gain.setValueAtTime(vol, start);
    e.gain.exponentialRampToValueAtTime(0.0001, start + time);
    s.connect(f).connect(e).connect(main);
    s.start(start);
    s.stop(start + time + 0.01);
  }

  private yell(delay = 0) {
    if (!this.context || !this.gain || !this.voice) return;
    const ctx = this.context;
    const node = ctx.createBufferSource();
    const level = ctx.createGain();
    node.buffer = this.voice;
    level.gain.value = 0.55;
    node.connect(level).connect(this.gain);
    node.start(ctx.currentTime + delay);
  }

  play = (cue: Sound) => {
    if (!this.enabled || this.context?.state !== 'running') return;
    switch (cue) {
      case 'downbeat':
        this.tone(158, 42, 0.17, 0.32);
        this.tone(110, 55, 0.27, 0.08, 'triangle');
        break;
      case 'tellBlue':
        this.tone(494, 698, 0.12, 0.17, 'triangle');
        this.tone(698, 988, 0.14, 0.16, 'triangle', 0.11);
        break;
      case 'tellRed':
        this.tone(880, 740, 0.1, 0.16, 'square');
        this.tone(880, 740, 0.1, 0.16, 'square', 0.16);
        this.tone(880, 620, 0.14, 0.17, 'square', 0.32);
        break;
      case 'lock':
        this.tone(620, 260, 0.1, 0.18, 'square');
        break;
      case 'swing':
        this.grit(1500, 0.07, 0.18, 0, 1.4);
        break;
      case 'swingHit':
        this.tone(190, 62, 0.12, 0.36);
        this.grit(1200, 0.1, 0.26);
        break;
      case 'swingHeavy':
        this.tone(150, 40, 0.2, 0.5);
        this.grit(900, 0.17, 0.34);
        this.tone(520, 240, 0.14, 0.16, 'triangle');
        break;
      case 'guard':
        this.tone(1320, 880, 0.2, 0.26, 'triangle');
        this.tone(1980, 1320, 0.14, 0.13, 'triangle', 0.02);
        this.grit(3200, 0.08, 0.22, 0, 2);
        break;
      case 'guardBreak':
        this.tone(430, 85, 0.3, 0.42, 'square');
        this.grit(480, 0.26, 0.42);
        break;
      case 'hurt':
        this.tone(210, 58, 0.22, 0.44);
        this.grit(320, 0.2, 0.34);
        break;
      case 'dash':
        this.grit(760, 0.13, 0.3, 0, 1.2);
        this.tone(300, 760, 0.11, 0.1, 'triangle');
        break;
      case 'evade':
        this.tone(880, 1420, 0.1, 0.16, 'triangle');
        break;
      case 'special':
        [392, 523, 659, 784].forEach((n, i) => this.tone(n, n, 0.22, 0.14, 'triangle', i * 0.035));
        this.grit(2200, 0.28, 0.2, 0, 1.6);
        break;
      case 'specialHit':
        this.tone(110, 32, 0.42, 0.58);
        this.grit(420, 0.32, 0.45);
        [784, 1046, 1318].forEach((n, i) => this.tone(n, n, 0.26, 0.16, 'triangle', 0.03 + i * 0.05));
        this.yell();
        break;
      case 'bossDown':
        this.tone(140, 36, 0.6, 0.55);
        this.grit(260, 0.6, 0.48, 0, 0.7);
        this.tone(90, 30, 0.5, 0.3, 'sawtooth', 0.12);
        break;
      case 'stageClear':
        [523, 659, 784, 1046].forEach((n, i) => this.tone(n, n, 0.2, 0.16, 'triangle', 0.12 + i * 0.1));
        break;
      case 'win':
        [392, 523, 659, 784, 1046, 1318].forEach((n, i) => this.tone(n, n, 0.24, 0.16, 'triangle', 0.15 + i * 0.11));
        break;
      case 'lose':
        [330, 262, 196, 131].forEach((n, i) => this.tone(n, n * 0.7, 0.42, 0.24, 'triangle', i * 0.17));
        break;
      case 'feint':
        this.tone(740, 520, 0.1, 0.15, 'triangle');
        this.tone(520, 760, 0.12, 0.15, 'triangle', 0.1);
        break;
      case 'shot':
        this.tone(380, 190, 0.09, 0.12, 'square');
        break;
      case 'explode':
        this.tone(125, 38, 0.32, 0.5);
        this.grit(240, 0.3, 0.42, 0, 0.7);
        break;
      case 'chargeReady':
        this.tone(880, 880, 0.14, 0.14, 'triangle');
        this.tone(1320, 1320, 0.2, 0.15, 'triangle', 0.1);
        break;
    }
  };
}
