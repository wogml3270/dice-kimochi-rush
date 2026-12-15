import { useEffect, useRef, useState } from 'react';
import type { HudSnapshot } from '../game/engine';
import { comboColor } from '../game/systems/combo';
import type { Expression } from '../game/types';

interface HudProps {
  snap: HudSnapshot;
  /** public/assets/sprites/ 기준 URL */
  sprite: (pose: string) => string;
  onMute: () => void;
  onPause: () => void;
}

const PORTRAIT: Record<Expression, string> = {
  calm: 'idle',
  smile: 'idle',
  joy: 'hit',
  fever: 'fever',
  ko: 'ko',
};

function useSmoothNumber(target: number): number {
  const [display, setDisplay] = useState(target);
  const current = useRef(target);
  const raf = useRef(0);

  useEffect(() => {
    const from = current.current;
    const start = performance.now();
    const duration = 200;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = from + (target - from) * eased;
      current.current = value;
      setDisplay(Math.round(value));
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target]);

  return display;
}

function formatScore(value: number): string {
  return value.toLocaleString('ko-KR');
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function HUD({ snap, sprite, onMute, onPause }: HudProps) {
  const score = useSmoothNumber(snap.score);
  const hpRatio = Math.max(0, Math.min(1, snap.hp / snap.maxHp));
  const kimochiRatio = Math.max(0, Math.min(1, snap.kimochi / 100));
  const feverFull = snap.kimochi >= 100;
  const waveRatio = Math.max(0, Math.min(1, snap.waveTime / snap.waveDuration));
  const portrait = PORTRAIT[snap.expression];

  return (
    <div className="hud">
      <div className="hud__topleft">
        <div className={`portrait portrait--${snap.expression}`}>
          <img src={sprite(portrait)} alt="다이스 표정" draggable={false} />
        </div>
        <div className="bars">
          <div className="bars__head">
            <b>DICE</b>
            <span className="bars__status">{snap.statusLabel}</span>
          </div>
          <div className="bar bar--hp">
            <div className="bar__fill" style={{ width: `${hpRatio * 100}%` }} />
            <div className="bar__label">
              <span>HP</span>
              <span>
                {Math.ceil(snap.hp)} / {snap.maxHp}
              </span>
            </div>
          </div>
          <div className={`bar bar--kimochi${feverFull ? ' is-full' : ''}`}>
            <div className="bar__fill" style={{ width: `${kimochiRatio * 100}%` }} />
            <div className="bar__label">
              <span>기모찌</span>
              <span>{Math.round(snap.kimochi)}%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="hud__topcenter">
        <div className="wave">
          WAVE {snap.wave} <span>/ {snap.waveTotal}</span>
        </div>
        <div className="timer">{formatClock(snap.waveTime)}</div>
        <div className="wavebar">
          <div className="wavebar__fill" style={{ width: `${waveRatio * 100}%` }} />
        </div>
        <div className="wavehint">{snap.waveHint}</div>
      </div>

      <div className="hud__topright">
        <div className="score">
          SCORE
          <b>{formatScore(score)}</b>
        </div>
        <div className="combo" style={{ color: comboColor(snap.combo) }}>
          COMBO ×{snap.combo}
        </div>
      </div>

      <div className="hud__bottom">
        <div className={`skill${snap.parryReady >= 1 ? ' skill--ready' : ''}`}>
          <div className="skill__fill" style={{ width: `${snap.parryReady * 100}%` }} />
          <span className="skill__key">SPACE</span>
          <span className="skill__body">
            <span className="skill__name">무장색 패기</span>
            <span className="skill__state">{snap.parryReady >= 1 ? 'READY' : 'COOLDOWN'}</span>
          </span>
        </div>
        <div className={`skill${snap.headbuttReady >= 1 ? ' skill--ready' : ''}`}>
          <div className="skill__fill" style={{ width: `${snap.headbuttReady * 100}%` }} />
          <span className="skill__key">SHIFT</span>
          <span className="skill__body">
            <span className="skill__name">박치기</span>
            <span className="skill__state">{snap.headbuttReady >= 1 ? 'READY' : 'COOLDOWN'}</span>
          </span>
        </div>
        <div className={`skill${snap.feverReady ? ' skill--ready skill--fever' : ''}`}>
          <div className="skill__fill" style={{ width: `${kimochiRatio * 100}%` }} />
          <span className="skill__key">E</span>
          <span className="skill__body">
            <span className="skill__name">황금 도끼</span>
            <span className="skill__state">{snap.feverActive ? 'FEVER!' : snap.feverReady ? 'READY' : `${Math.round(snap.kimochi)}%`}</span>
          </span>
        </div>
        <button className="icon-btn" onClick={onMute} aria-label="사운드 음소거 토글" title="사운드 (M)">
          {snap.muted ? '🔇' : '🔊'}
        </button>
        <button className="icon-btn" onClick={onPause} aria-label="일시정지" title="일시정지 (ESC)">
          {snap.phase === 'paused' ? '▶' : '⏸'}
        </button>
      </div>
    </div>
  );
}
