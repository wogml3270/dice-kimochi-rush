import { useEffect, useRef, useState } from 'react';
import type { HudSnapshot } from '../game/engine';
import { comboColor } from '../game/systems/combo';
import type { Expression } from '../game/types';

interface HudProps {
  snap: HudSnapshot;
  sprite: (pose: string) => string;
  onMute: () => void;
  onPause: () => void;
  isTouch?: boolean;
}

const PORTRAIT: Record<Expression, string> = {
  calm: 'idle',
  smile: 'idle',
  joy: 'hit',
  fever: 'fever',
  ko: 'ko',
};

const ratio = (value: number): number => Math.max(0, Math.min(1, value));

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

function useSmoothNumber(target: number, reduced: boolean): number {
  const [display, setDisplay] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    if (reduced) {
      current.current = target;
      setDisplay(target);
      return;
    }
    const from = current.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 200);
      current.current = from + (target - from) * (1 - Math.pow(1 - t, 3));
      setDisplay(Math.round(current.current));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduced]);

  return reduced ? target : display;
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function Meter({ label, value, max, variant, ready }: {
  label: string; value: number; max: number; variant: 'hp' | 'kimochi'; ready?: boolean;
}) {
  return (
    <div className={`bar bar--${variant}${ready ? ' is-full' : ''}`}
      role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max}
      aria-valuenow={Math.max(0, Math.min(max, value))}>
      <div className="bar__fill" style={{ width: `${ratio(value / max) * 100}%` }} />
      <div className="bar__label" aria-hidden="true">
        <span>{label}</span>
        <span>{variant === 'hp' ? `${Math.ceil(value)} / ${max}` : `${ready ? 100 : Math.min(99, Math.round(value))}%`}</span>
      </div>
    </div>
  );
}

function Skill({ id, keycap, name, progress, state, ready }: {
  id: string; keycap: string; name: string; progress: number; state: string; ready: boolean;
}) {
  return (
    <div className={`skill skill--${id}${ready ? ' skill--ready' : ''}`}>
      <span className="skill__key">{keycap}</span>
      <span className="skill__body">
        <span className="skill__name">{name}</span>
        <span className="skill__state">{state}</span>
      </span>
      <span className="skill__track" aria-hidden="true">
        <span className="skill__fill" style={{ width: `${ratio(progress) * 100}%` }} />
      </span>
    </div>
  );
}

export function HUD({ snap, sprite, onMute, onPause, isTouch = false }: HudProps) {
  const reduced = useReducedMotion();
  const score = useSmoothNumber(snap.score, reduced);
  const ready = snap.feverReady && !snap.feverActive;
  const pct = Math.min(99, Math.round(snap.kimochi));
  const interactive = snap.phase === 'playing' || snap.phase === 'waveClear';

  return (
    <div className={`hud${isTouch ? ' hud--touch' : ''}${snap.feverActive ? ' hud--fever' : ''}`}>
      {snap.feverActive && <div className="hud__fever-bloom" aria-hidden="true" />}
      <div className="hud__top">
        <div className="hud__topleft hud-frame">
          <div className={`portrait portrait--${snap.expression}`}>
            <img src={sprite(PORTRAIT[snap.expression])} alt="" draggable={false} />
          </div>
          <div className="bars">
            <div className="bars__head">
              <b>DICE</b>
              {!ready && !snap.feverActive && <span className="bars__status">{snap.statusLabel}</span>}
              <span className="hud__fever-state" aria-live="polite" aria-atomic="true">
                {snap.feverActive && <span className="fever-badge fever-badge--active">◆ 피버 발동</span>}
                {ready && <span className="fever-badge">◆ 피버 준비{!isTouch && <small>E</small>}</span>}
              </span>
            </div>
            <Meter label="HP" value={snap.hp} max={snap.maxHp} variant="hp" />
            <Meter label="기모찌" value={snap.kimochi} max={100} variant="kimochi" ready={ready} />
          </div>
        </div>

        <div className="hud__topcenter hud-frame">
          <div className="hud__wave-heading">
            <div className="wave">WAVE <b>{snap.wave}</b> <span>/ {snap.waveTotal}</span></div>
            <div className="timer">{formatClock(snap.waveTime)}</div>
          </div>
          <div className="wavebar" aria-hidden="true">
            <div className="wavebar__fill" style={{ width: `${ratio(snap.waveTime / snap.waveDuration) * 100}%` }} />
          </div>
          <div className="wavehint">{snap.waveHint}</div>
        </div>

        <div className="hud__topright hud-frame">
          <div className="score">SCORE <b>{score.toLocaleString('ko-KR')}</b></div>
          <div className="combo">
            <span>COMBO</span>
            <b key={snap.combo} className={snap.combo > 0 ? 'combo__pop' : undefined} style={{ color: comboColor(snap.combo) }}>
              ×{snap.combo}
            </b>
          </div>
        </div>
        <div className="hud__actions" onKeyDown={(event) => { if (event.code === 'Space') event.stopPropagation(); }}>
          <button type="button" className="icon-btn" tabIndex={interactive ? 0 : -1} onClick={onMute} aria-label="음소거"
            aria-pressed={snap.muted} title="음소거 (M)">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9v6h4l5 4V5L8 9H4Z" />
              {snap.muted ? <path d="m16 9 5 6m0-6-5 6" /> : <path d="M16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10" />}
            </svg>
          </button>
          <button type="button" className="icon-btn" tabIndex={interactive ? 0 : -1} onClick={onPause}
            aria-label={snap.phase === 'paused' ? '계속하기' : '일시정지'} title="일시정지 (Esc)">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              {snap.phase === 'paused' ? <path d="m9 5 11 7-11 7z" /> : <path d="M9 5v14m6-14v14" />}
            </svg>
          </button>
        </div>
      </div>

      {!isTouch && <div className="hud__bottom">
        <Skill id="parry" keycap="SPACE" name="무장색 패기" progress={snap.parryReady}
          ready={snap.parryReady >= 1} state={snap.parryReady >= 1 ? 'READY' : 'COOLDOWN'} />
        <Skill id="headbutt" keycap="SHIFT" name="박치기" progress={snap.headbuttReady}
          ready={snap.headbuttReady >= 1} state={snap.headbuttReady >= 1 ? 'READY' : 'COOLDOWN'} />
        <Skill id="fever" keycap="E" name="황금 도끼" progress={snap.kimochi / 100}
          ready={ready || snap.feverActive} state={snap.feverActive ? 'FEVER!' : ready ? 'READY' : `${pct}%`} />
      </div>}
    </div>
  );
}
