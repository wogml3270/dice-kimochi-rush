import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { audio } from './game/audio';
import { renderArena, type SpriteSet } from './game/arena';
import { GameModel } from './game/engine';
import { attachKeyboard } from './game/input';
import { GameLoop } from './game/loop';
import { HUD } from './ui/HUD';
import { PauseScreen } from './ui/PauseScreen';
import { ResultScreen } from './ui/ResultScreen';
import { StartScreen } from './ui/StartScreen';
import { TouchControls } from './ui/TouchControls';

const BASE = import.meta.env.BASE_URL;
const POSES = ['idle', 'hit', 'parry', 'headbutt', 'fever', 'ko'] as const;
const spriteUrl = (pose: string): string => `${BASE}assets/sprites/dice-${pose}.png`;

function emptySprites(): SpriteSet {
  return { idle: null, hit: null, parry: null, headbutt: null, fever: null, ko: null };
}

export default function App() {
  const model = useMemo(() => new GameModel(), []);
  const snap = useSyncExternalStore(model.subscribe, model.getSnapshot);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<SpriteSet>(emptySprites());
  const [isTouch] = useState(() => {
    if (typeof window === 'undefined') return false;
    const forceTouch = new URLSearchParams(window.location.search).has('touch');
    return forceTouch || window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  });
  const [bestScore, setBestScore] = useState<number>(() => {
    if (typeof localStorage === 'undefined') return 0;
    return Number(localStorage.getItem('dice-kimochi-best') ?? 0) || 0;
  });

  // 디버그 쿼리(?debug)에서만 상태 노출 — 검증용
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    (window as unknown as { __dice: GameModel }).__dice = model;
  }, [model]);

  // 스프라이트 프리로드
  useEffect(() => {
    for (const pose of POSES) {
      const img = new Image();
      img.src = spriteUrl(pose);
      img.decoding = 'sync';
      spritesRef.current[pose] = img;
    }
  }, []);

  // 캔버스 크키/DPR + 게임 루프
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(2, window.devicePixelRatio || 1);
    let cssW = 1;
    let cssH = 1;

    const render = () => {
      renderArena(ctx, model, spritesRef.current, cssW, cssH, dpr);
    };

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      cssW = Math.max(1, rect.width);
      cssH = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      model.setViewport(cssW / cssH);
      render();
    };

    const loop = new GameLoop(
      (dt) => model.update(dt),
      () => render(),
    );
    resize();
    loop.start();

    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    window.addEventListener('orientationchange', resize);

    return () => {
      loop.stop();
      observer.disconnect();
      window.removeEventListener('orientationchange', resize);
    };
  }, [model]);

  // 키보드
  useEffect(() => attachKeyboard(model), [model]);

  // 탭 전환 시 자동 일시정지
  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) model.pause();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, [model]);

  // 최고 점수 저장
  useEffect(() => {
    if (snap.phase !== 'result') return;
    const stored = Number(localStorage.getItem('dice-kimochi-best') ?? 0) || 0;
    const best = Math.max(stored, snap.score);
    if (best !== stored) localStorage.setItem('dice-kimochi-best', String(best));
    setBestScore(best);
  }, [snap.phase, snap.score]);

  const start = () => {
    audio.unlock();
    audio.play('ui');
    model.start();
  };

  const backToTitle = () => {
    model.resetRun();
    model.phase = 'title';
    model.publish();
  };

  return (
    <div className="app" ref={wrapRef}>
      <canvas ref={canvasRef} className="app__canvas" />
      {snap.phase !== 'title' ? (
        <HUD
          snap={snap}
          sprite={spriteUrl}
          isTouch={isTouch}
          onMute={() => model.toggleMute()}
          onPause={() => model.togglePause()}
        />
      ) : null}
      {isTouch && (snap.phase === 'playing' || snap.phase === 'waveClear') ? (
        <TouchControls model={model} snap={snap} />
      ) : null}
      {snap.phase === 'title' ? (
        <StartScreen isTouch={isTouch} bestScore={bestScore} onStart={start} />
      ) : null}
      {snap.phase === 'paused' ? (
        <PauseScreen onResume={() => model.togglePause()} onRestart={start} />
      ) : null}
      {snap.phase === 'result' ? (
        <ResultScreen
          snap={snap}
          bestScore={bestScore}
          onRestart={start}
          onTitle={backToTitle}
        />
      ) : null}
    </div>
  );
}
