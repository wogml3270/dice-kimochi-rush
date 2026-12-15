import { useRef, useState } from 'react';
import type { GameModel, HudSnapshot } from '../game/engine';

interface Props {
  model: GameModel;
  snap: HudSnapshot;
}

/** 모바일: 좌측 가상 조이스틱 + 우측 3버튼(패기·박치기·피버) */
export function TouchControls({ model, snap }: Props) {
  const stickRef = useRef<HTMLDivElement>(null);
  const activeId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [pressed, setPressed] = useState<string | null>(null);

  const moveKnob = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const max = rect.width / 2 - 16;
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    setKnob({ x: dx, y: dy });
    model.setMove(dx / max, dy / max);
  };

  const resetStick = () => {
    activeId.current = null;
    setKnob({ x: 0, y: 0 });
    model.setMove(0, 0);
  };

  const flash = (name: string) => {
    setPressed(name);
    window.setTimeout(() => setPressed((cur) => (cur === name ? null : cur)), 110);
  };

  return (
    <div className="touch">
      <div
        className="joystick"
        ref={stickRef}
        onPointerDown={(e) => {
          e.preventDefault();
          activeId.current = e.pointerId;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          moveKnob(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activeId.current !== e.pointerId) return;
          moveKnob(e.clientX, e.clientY);
        }}
        onPointerUp={resetStick}
        onPointerCancel={resetStick}
        onPointerLeave={(e) => {
          if (activeId.current === e.pointerId) resetStick();
        }}
      >
        <div className="joystick__knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>

      <div className="touch__actions">
        <button
          type="button"
          className={`tbtn tbtn--parry${pressed === 'parry' ? ' is-pressed' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            flash('parry');
            model.requestParry();
          }}
        >
          패기
          <span className="tbtn__sub">{snap.parryReady >= 1 ? 'READY' : '쿨'}</span>
        </button>
        <button
          type="button"
          className={`tbtn tbtn--fever${snap.feverReady ? ' is-ready' : ''}${pressed === 'fever' ? ' is-pressed' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            flash('fever');
            model.requestFever();
          }}
        >
          피버
          <span className="tbtn__sub">{snap.feverActive ? '발동 중' : snap.feverReady ? '준비 완료' : `${Math.min(99, Math.round(snap.kimochi))}%`}</span>
        </button>
        <button
          type="button"
          className={`tbtn tbtn--head${pressed === 'head' ? ' is-pressed' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            flash('head');
            model.requestHeadbutt();
          }}
        >
          박치기
          <span className="tbtn__sub">{snap.headbuttReady >= 1 ? 'READY' : '쿨'}</span>
        </button>
      </div>
    </div>
  );
}
