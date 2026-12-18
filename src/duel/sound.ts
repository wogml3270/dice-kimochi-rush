import type { Sound } from './model';

/**
 * Web Audio 절차 합성 사운드 + 변태 아저씨 보이스(mp3) 재생.
 *
 *  - tell      : 공격 예고 (짧은 심벌)
 *  - lock      : 예고 링이 저스트 구간에 들어오는 순간
 *  - guardJust : 저스트 패기 — 금속성 배리어 + 상승음
 *  - axeHit    : 황금도끼 타격 — 연타 콤보마다 음이 올라간다
 *  - kimochi   : 피격 — 일본어 원작 보이스 "キモティー！！"(1) / "ォオ！イエス！キモティー！"(2)
 *  - naked     : 맨몸 피격 — 피격과 같은 보이스
 *  - taunt     : 도발 — "もっと！もっと強く来いよ！！"(3)
 *  - rushStart : 황금도끼 러시 발동 — "テゾーロ様ぁ！！黄金の斧だぁ！！"(4)
 *  - armor     : 황금갑옷 착용 — 러시와 같은 보이스(4)
 *
 * 브라우저 speechSynthesis(하이톤 여자 목소리)는 완전히 제거했다.
 */
type VoiceGroup = 'hit' | 'taunt' | 'special';

/** 대사 성격별 보이스 묶음. pool 값은 kimochi-1~4.mp3 의 0-based 인덱스. */
export const VOICE_POOLS: Record<VoiceGroup, { pool: number[]; cooldown: number }> = {
  // 피격: "キモティー！！" 위주, 가끔 "ォオ！イエス！キモティー！"
  hit: { pool: [0, 0, 1], cooldown: 380 },
  // 도발: "もっと！もっと強く来いよ！！"
  taunt: { pool: [2], cooldown: 500 },
  // 러시 발동·황금갑옷: "テゾーロ様ぁ！！黄金の斧だぁ！！"
  special: { pool: [3], cooldown: 700 },
};

export class DuelSound {
  private context: AudioContext | null = null;
  /** 효과음(합성 톤·노이즈) 버스 */
  private gain: GainNode | null = null;
  /** 아저씨 보이스 전용 버스 — 설정에서 효과음과 따로 조절한다 */
  private voiceGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private voice: AudioBuffer | null = null;
  /** public/assets/audio/kimochi-1~4.mp3 를 디코드해 둔 아저씨 보이스 */
  private moanVoices: AudioBuffer[] = [];
  private enabled = true;
  private sfxVolume = 1;
  private voiceVolume = 1;
  private hitPitch = 0;
  private lastVoiceAt: Record<VoiceGroup, number> = { hit: 0, taunt: 0, special: 0 };
  private lastVoiceIndex: Record<VoiceGroup, number> = { hit: -1, taunt: -1, special: -1 };
  /** 재생 중인 보이스 노드 — 시그니처 대사가 나올 때 피격 신음을 끊는다. */
  private activeVoices: AudioBufferSourceNode[] = [];
  /** 설정 슬라이더 미리듣기 — 아직 디코드되지 않은 보이스가 준비되면 한 번 재생한다 */
  private pendingPreviewVoice: number | null = null;

  unlock() {
    const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      if (!this.context) {
        const ctx = (this.context = new Ctor());
        this.gain = ctx.createGain();
        this.voiceGain = ctx.createGain();
        this.gain.gain.value = this.enabled ? 0.6 * this.sfxVolume : 0;
        this.voiceGain.gain.value = this.enabled ? 0.6 * this.voiceVolume : 0;
        this.gain.connect(ctx.destination);
        this.voiceGain.connect(ctx.destination);
        this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        void fetch(import.meta.env.BASE_URL + 'assets/audio/duel-yes.wav')
          .then(r => {
            if (!r.ok) throw new Error('Duel voice unavailable');
            return r.arrayBuffer();
          })
          .then(bytes => ctx.decodeAudioData(bytes))
          .then(audio => {
            this.voice = audio;
          })
          .catch(() => {});
        // 변태 아저씨 보이스 4종 프리로드
        for (let i = 1; i <= 4; i++) {
          void fetch(import.meta.env.BASE_URL + 'assets/audio/kimochi-' + i + '.mp3')
            .then(r => {
              if (!r.ok) throw new Error('Kimochi voice unavailable');
              return r.arrayBuffer();
            })
            .then(bytes => ctx.decodeAudioData(bytes))
            .then(audio => {
              if (this.context === ctx) {
                this.moanVoices[i - 1] = audio;
                if (this.pendingPreviewVoice === i - 1) {
                  this.pendingPreviewVoice = null;
                  this.startVoiceBuffer(audio);
                }
              }
            })
            .catch(() => {});
        }
      }
      if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
    } catch {
      /* 시각 단서만으로도 전투가 가능해야 한다. */
    }
  }

  mute(muted: boolean) {
    this.enabled = !muted;
    this.applyGains(0.015);
  }

  /** 설정 슬라이더: 효과음·아저씨 보이스 음량을 각각 0~1 로 조절한다. */
  setVolumes(sfxVolume: number, voiceVolume: number) {
    this.sfxVolume = Math.max(0, Math.min(1, Number.isFinite(sfxVolume) ? sfxVolume : 1));
    this.voiceVolume = Math.max(0, Math.min(1, Number.isFinite(voiceVolume) ? voiceVolume : 1));
    this.applyGains(0.03);
  }

  /**
   * 설정 음량 슬라이더 미리듣기 — 볼륨을 바꿀 때마다 귀로 바로 확인한다.
   *  - previewVoice / previewVoiceIndex(i): kimochi-1~4.mp3 를 쿨다운 없이 즉시 재생
   *  - previewSfx: 짧은 타격·UI 효과음
   */
  previewVoiceIndex(index = 0) {
    const i = Math.max(0, Math.min(3, Math.round(index)));
    const ctx = this.context;
    if (!ctx || !this.voiceGain || !this.enabled) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    const buf = this.moanVoices[i];
    if (buf) {
      this.startVoiceBuffer(buf);
      return;
    }
    // 아직 로드 전이면 kimochi-1 은 직접 받아서라도 들려준다
    this.pendingPreviewVoice = i;
    if (i === 0) {
      void fetch(import.meta.env.BASE_URL + 'assets/audio/kimochi-1.mp3')
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing'))))
        .then(bytes => ctx.decodeAudioData(bytes))
        .then(audio => {
          if (this.context !== ctx) return;
          this.moanVoices[0] = audio;
          if (this.pendingPreviewVoice === 0) {
            this.pendingPreviewVoice = null;
            this.startVoiceBuffer(audio);
          }
        })
        .catch(() => {});
    }
  }

  previewVoice() {
    this.previewVoiceIndex(0);
  }

  previewSfx() {
    const ctx = this.context;
    if (!ctx || !this.gain || !this.enabled) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    // 짧은 타격음 + UI 톤 — 볼륨 확인용
    this.tone(320, 140, 0.08, 0.26, 'square');
    this.tone(760, 980, 0.06, 0.1, 'triangle', 0.012);
  }

  /** DEV 사운드 테스트 — 큐를 즉시 재생 (AudioContext 가 멈춰 있으면 재개 후) */
  previewCue(cue: Sound) {
    const ctx = this.context;
    if (!ctx || !this.enabled) return;
    if (ctx.state === 'running') {
      this.play(cue);
      return;
    }
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => this.play(cue))
        .catch(() => {});
    }
  }

  private startVoiceBuffer(buf: AudioBuffer, rate = 1) {
    const ctx = this.context;
    const main = this.voiceGain ?? this.gain;
    if (!ctx || !main) return;
    try {
      const node = ctx.createBufferSource();
      node.buffer = buf;
      node.playbackRate.value = rate;
      const level = ctx.createGain();
      level.gain.value = 0.92;
      node.connect(level).connect(main);
      node.onended = () => {
        this.activeVoices = this.activeVoices.filter(n => n !== node);
      };
      this.activeVoices.push(node);
      node.start();
    } catch {
      /* 재생 실패해도 설정은 그대로 저장된다 */
    }
  }

  private applyGains(smoothing: number) {
    const ctx = this.context;
    if (!ctx) return;
    const sfx = this.enabled ? 0.6 * this.sfxVolume : 0;
    const voice = this.enabled ? 0.6 * this.voiceVolume : 0;
    if (this.gain) this.gain.gain.setTargetAtTime(sfx, ctx.currentTime, smoothing);
    if (this.voiceGain) this.voiceGain.gain.setTargetAtTime(voice, ctx.currentTime, smoothing);
  }

  close() {
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.activeVoices = [];
    this.context = null;
    this.gain = null;
    this.voiceGain = null;
    this.noise = null;
    this.moanVoices = [];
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

  /**
   * 상황에 맞는 보이스를 재생한다. 쿨다운·음소거를 그대로 따르고,
   * 같은 묶음에서 직전에 쓴 대사는 바로 반복하지 않는다.
   */
  private moan(group: VoiceGroup = 'hit') {
    const ctx = this.context;
    const main = this.voiceGain ?? this.gain;
    if (!ctx || !main || !this.enabled) return;
    const cfg = VOICE_POOLS[group];
    const now = performance.now();
    if (now - this.lastVoiceAt[group] < cfg.cooldown) return;
    let idx = -1;
    const pool = cfg.pool.filter(i => this.moanVoices[i]);
    if (pool.length > 0) {
      idx = pool[Math.floor(Math.random() * pool.length) % pool.length];
      if (pool.length > 1 && idx === this.lastVoiceIndex[group]) {
        idx = pool[(pool.indexOf(idx) + 1) % pool.length];
      }
    } else {
      // 해당 묶음이 아직 디코드되지 않았으면 준비된 아무 보이스나 쓴다.
      const ready = this.moanVoices.map((b, i) => (b ? i : -1)).filter(i => i >= 0);
      if (ready.length === 0) return;
      idx = ready[Math.floor(Math.random() * ready.length) % ready.length];
    }
    this.lastVoiceAt[group] = now;
    this.lastVoiceIndex[group] = idx;
    try {
      // 시그니처 대사(러시·갑옷)는 겹쳐 들리지 않게 진행 중인 신음을 먼저 끊는다.
      if (group === 'special' && this.activeVoices.length > 0) {
        for (const prev of this.activeVoices) {
          try {
            prev.stop();
          } catch {
            /* 이미 끝난 노드 */
          }
        }
        this.activeVoices = [];
      }
      const node = ctx.createBufferSource();
      node.buffer = this.moanVoices[idx];
      node.playbackRate.value = group === 'hit' ? 0.96 + Math.random() * 0.08 : 1;
      const level = ctx.createGain();
      level.gain.value = group === 'hit' ? 0.82 : group === 'taunt' ? 0.88 : 0.92;
      node.connect(level).connect(main);
      node.onended = () => {
        this.activeVoices = this.activeVoices.filter(n => n !== node);
      };
      this.activeVoices.push(node);
      node.start();
    } catch {
      /* 보이스가 없어도 타격음은 난다 */
    }
  }

  private yell(delay = 0) {
    if (!this.context || !this.gain || !this.voice) return;
    const ctx = this.context;
    const node = ctx.createBufferSource();
    const level = ctx.createGain();
    node.buffer = this.voice;
    level.gain.value = 0.55;
    node.connect(level).connect(this.voiceGain ?? this.gain);
    node.start(ctx.currentTime + delay);
  }

  play = (cue: Sound) => {
    if (!this.enabled || this.context?.state !== 'running') return;
    switch (cue) {
      case 'downbeat':
        this.tone(158, 42, 0.17, 0.32);
        this.tone(110, 55, 0.27, 0.08, 'triangle');
        break;
      case 'ui':
        this.tone(620, 780, 0.06, 0.1, 'triangle');
        break;
      case 'tell':
        this.tone(520, 660, 0.1, 0.13, 'triangle');
        this.grit(2600, 0.08, 0.1, 0, 1.6);
        break;
      case 'tellHeavy':
        this.tone(210, 120, 0.24, 0.24, 'sawtooth');
        this.grit(700, 0.2, 0.16, 0, 0.9);
        break;
      case 'lock':
        this.tone(940, 620, 0.07, 0.14, 'square');
        break;
      case 'impact':
        this.tone(190, 62, 0.12, 0.34);
        this.grit(1200, 0.1, 0.24);
        break;
      case 'guardJust':
        this.tone(1480, 980, 0.18, 0.26, 'triangle');
        this.tone(2220, 1480, 0.12, 0.13, 'triangle', 0.02);
        this.grit(3400, 0.07, 0.22, 0, 2.2);
        this.tone(392, 392, 0.24, 0.12, 'sine', 0.06);
        break;
      case 'guardNormal':
        this.tone(640, 420, 0.12, 0.2, 'triangle');
        this.grit(1500, 0.09, 0.16, 0, 1.2);
        break;
      case 'guardBreak':
        this.tone(430, 85, 0.3, 0.42, 'square');
        this.grit(480, 0.26, 0.42);
        break;
      case 'kimochi':
        this.moan('hit');
        this.tone(320, 720, 0.18, 0.2, 'sawtooth');
        this.tone(720, 480, 0.16, 0.14, 'triangle', 0.08);
        break;
      case 'taunt':
        this.tone(520, 880, 0.1, 0.16, 'square');
        this.tone(880, 660, 0.12, 0.12, 'triangle', 0.09);
        this.grit(2200, 0.12, 0.14, 0, 1.4);
        this.moan('taunt');
        break;
      case 'coin':
        this.tone(1180, 1560, 0.06, 0.08, 'triangle');
        this.tone(1560, 1860, 0.07, 0.06, 'triangle', 0.05);
        break;
      case 'buy':
        [660, 880, 1046].forEach((n, i) => this.tone(n, n, 0.14, 0.13, 'triangle', i * 0.06));
        break;
      case 'armor':
        [196, 294, 392, 588, 784].forEach((n, i) => this.tone(n, n * 1.5, 0.3, 0.18, 'triangle', i * 0.07));
        this.grit(3000, 0.4, 0.2, 0, 1.1);
        this.moan('special');
        break;
      case 'naked':
        this.tone(210, 58, 0.22, 0.44);
        this.grit(320, 0.2, 0.34);
        this.tone(90, 60, 0.18, 0.18, 'sine', 0.02);
        this.moan('hit');
        break;
      case 'rushStart':
        [392, 523, 659, 784].forEach((n, i) => this.tone(n, n, 0.22, 0.15, 'triangle', i * 0.04));
        this.grit(2400, 0.3, 0.22, 0, 1.5);
        this.hitPitch = 0;
        this.moan('special');
        break;
      case 'axeSwing':
        this.grit(1700, 0.06, 0.14, 0, 1.6);
        break;
      case 'fistRushStart':
        // 맨몸 필살기 — 黄金の斧 보이스 없이 주먹·박치기 타격음만
        [196, 262, 330, 392].forEach((n, i) => this.tone(n, n * 1.25, 0.16, 0.16, 'square', i * 0.035));
        this.grit(520, 0.24, 0.24, 0, 1.1);
        this.hitPitch = 0;
        break;
      case 'fistHit':
        this.hitPitch = Math.min(12, this.hitPitch + 1);
        this.tone(170 + this.hitPitch * 10, 55, 0.09, 0.32, 'square');
        this.grit(640 + this.hitPitch * 70, 0.07, 0.24, 0, 0.9);
        if (this.hitPitch % 4 === 0) this.tone(520 + this.hitPitch * 24, 620 + this.hitPitch * 24, 0.07, 0.09, 'triangle');
        break;
      case 'fistFinisher':
        this.tone(96, 28, 0.5, 0.62, 'square');
        this.grit(300, 0.38, 0.46, 0, 0.7);
        [262, 330, 392].forEach((n, i) => this.tone(n, n * 1.2, 0.22, 0.15, 'triangle', 0.04 + i * 0.05));
        break;
      case 'axeHit':
        this.hitPitch = Math.min(12, this.hitPitch + 1);
        this.tone(180 + this.hitPitch * 12, 60, 0.1, 0.3);
        this.grit(1000 + this.hitPitch * 90, 0.08, 0.22);
        if (this.hitPitch % 4 === 0) this.tone(660 + this.hitPitch * 30, 990 + this.hitPitch * 30, 0.08, 0.09, 'triangle');
        break;
      case 'axeFinisher':
        this.tone(110, 32, 0.46, 0.6);
        this.grit(420, 0.34, 0.46);
        [784, 1046, 1318].forEach((n, i) => this.tone(n, n, 0.28, 0.17, 'triangle', 0.03 + i * 0.05));
        this.yell();
        break;
      case 'stagger':
        this.tone(300, 160, 0.16, 0.16, 'triangle');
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
      case 'chargeReady':
        this.tone(880, 880, 0.14, 0.14, 'triangle');
        this.tone(1320, 1320, 0.2, 0.15, 'triangle', 0.1);
        this.tone(1760, 1760, 0.24, 0.12, 'triangle', 0.2);
        break;
    }
  };
}

/** 설정 슬라이더 미리듣기용 디바운스 (기본 150ms) — 테스트·화면이 같은 걸 쓴다 */
export function createSliderPreview(play: () => void, delay = 150) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const trigger = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      play();
    }, delay);
  };
  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
      play();
    }
  };
  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const pending = () => timer !== null;
  return { trigger, flush, cancel, pending };
}
