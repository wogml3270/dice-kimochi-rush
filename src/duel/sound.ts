import type { Sound } from './model';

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
        const ctx = this.context = new Ctor();
        this.gain = ctx.createGain();
        this.gain.gain.value = this.enabled ? 0.6 : 0;
        this.gain.connect(ctx.destination);
        this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        void fetch(import.meta.env.BASE_URL + 'assets/audio/duel-yes.wav')
          .then(r => { if (!r.ok) throw new Error('Duel voice unavailable'); return r.arrayBuffer(); })
          .then(bytes => ctx.decodeAudioData(bytes)).then(audio => { this.voice = audio; }).catch(() => {});
      }
      if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
    } catch { /* The visual timing cues remain usable without audio. */ }
  }

  mute(muted: boolean) {
    this.enabled = !muted;
    if (this.context && this.gain) this.gain.gain.setTargetAtTime(muted ? 0 : 0.6, this.context.currentTime, 0.015);
  }

  close() {
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.context = null; this.gain = null; this.noise = null;
  }

  private tone(freq: number, to: number, length: number, vol: number, kind: OscillatorType = 'sine', delay = 0) {
    const ctx = this.context, main = this.gain;
    if (!ctx || !main) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), env = ctx.createGain();
    osc.type = kind;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(vol, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(env).connect(main);
    osc.start(start); osc.stop(start + length + 0.012);
  }

  private grit(freq: number, time: number, vol: number) {
    const ctx = this.context, main = this.gain;
    if (!ctx || !main || !this.noise) return;
    const start = ctx.currentTime;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), e = ctx.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    e.gain.setValueAtTime(vol, start); e.gain.exponentialRampToValueAtTime(0.0001, start + time);
    s.connect(f).connect(e).connect(main); s.start(start); s.stop(start + time);
  }

  private yell() {
    if (!this.context || !this.gain || !this.voice) return;
    const ctx = this.context, node = ctx.createBufferSource(), level = ctx.createGain();
    node.buffer = this.voice;
    level.gain.value = 0.55;
    node.connect(level).connect(this.gain); node.start(ctx.currentTime + 0.018);
  }

  play = (cue: Sound) => {
    if (!this.enabled || this.context?.state !== 'running') return;
    switch (cue) {
      case 'beat': this.tone(125, 55, 0.11, 0.12); this.grit(4140, 0.04, 0.12); break;
      case 'downbeat': this.tone(158, 42, 0.17, 0.34); this.tone(110, 55, 0.27, 0.08, 'triangle'); break;
      case 'tell': this.tone(175, 250, 0.22, 0.17, 'triangle'); this.tone(262, 390, 0.24, 0.16, 'triangle', 0.24); break;
      case 'lock': this.tone(510, 210, 0.15, 0.19, 'square'); break;
      case 'windup': this.grit(560, 0.08, 0.17); break;
      case 'take': this.tone(155, 42, 0.21, 0.53); this.grit(705, 0.21, 0.42); this.tone(312, 447, 0.18, 0.16, 'triangle', 0.055); break;
      case 'dodge': this.grit(365, 0.19, 0.34); this.tone(92, 33, 0.22, 0.22); break;
      case 'strike':
      case 'charged':
      case 'beat-strike': {
        const strong = cue !== 'strike';
        this.tone(strong ? 182 : 132, 47, 0.19, strong ? 0.49 : 0.27);
        this.grit(1530, 0.18, strong ? 0.28 : 0.17);
        this.tone(cue === 'beat-strike' ? 784 : 590, 420, 0.16, 0.2, 'triangle');
        this.yell(); break;
      }
      case 'blocked': this.tone(377, 240, 0.10, 0.12, 'triangle'); this.grit(2320, 0.08, 0.21); break;
      case 'whiff': this.grit(1310, 0.11, 0.16); break;
      case 'win': [392, 523, 659].forEach((n, i) => this.tone(n,n,0.18,0.18,'triangle',0.13 + i*0.1)); break;
      case 'lose': this.tone(162, 66, 0.52, 0.29, 'triangle'); break;
    }
  };
}
