import { useEffect, useRef, useState } from 'react';
import { BEAT, DuelModel, RULES } from './model';
import { drawDuel, loadDuelArt } from './render';
import { DuelSound } from './sound';
import './duel.css';

const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];
const swingKeys = ['Space', 'KeyJ'];
function Meter({ label, value, max, tone }: { label: string; value: number; max: number; tone: string }) {
  return <div className={'du-meter du-meter--' + tone}>
    <div className="du-meter__cap"><span>{label}</span><b>{value}<small>/{max}</small></b></div>
    <meter min={0} max={max} value={value} aria-label={label} />
  </div>;
}

function status(m: DuelModel) {
  if (m.phase === 'intro') return 'HP를 걸고, 주먹을 받아 도끼를 충전해.';
  if (m.phase === 'paused') return '일시 정지';
  if (m.phase === 'win') return '프랑키 격파';
  if (m.phase === 'lose') return '다이스 KO';
  if (m.last && m.time - m.last.at < 0.86) {
    switch (m.last.cue) {
      case 'take': return 'HP −22 · 기모찌 +40  |  지금 도끼!';
      case 'beat-strike': return '예쓰! · 정박 강화 도끼';
      case 'charged': return '예쓰! · 강화 도끼 적중';
      case 'strike': return '예쓰! · 기본 도끼 적중';
      case 'blocked': return '가드에 막혔어. 프랑키가 주먹을 뻗은 다음!';
      case 'whiff': return '헛스윙. 조금 더 가까이!';
      case 'dodge': return '주먹을 피했어. 기모찌는 그대로.';
    }
  }
  if (m.winded) return '빈틈! 가까이서 도끼를 휘둘러.';
  if (m.telling) return m.locked ? '충돌 직전 · 맞으면 기모찌 +40' : '강타 예고 · 원 안에서 받아!';
  if (m.charge >= RULES.charge) return '강화 도끼 장전 · 다음 빈틈까지 버텨.';
  return '프랑키 주먹을 받으면 도끼가 강해져.';
}

export default function Duel() {
  const [sound] = useState(() => new DuelSound());
  const [m] = useState(() => new DuelModel(sound.play));
  const [, frame] = useState(0);
  const [muted, mute] = useState(false);
  const [touch] = useState(() => new URLSearchParams(location.search).has('touch')
    || matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const stickId = useRef<number | null>(null);
  const held = useRef(new Set<string>());
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const reduced = useRef(false);

  const stopStick = () => {
    stickId.current = null;
    setKnob({ x: 0, y: 0 });
    m.move = { x: 0, y: 0 };
  };
  const updateStick = (x: number, y: number) => {
    const bounds = stick.current?.getBoundingClientRect();
    if (!bounds) return;
    const dx = x - bounds.left - bounds.width / 2;
    const dy = y - bounds.top - bounds.height / 2;
    const r = bounds.width * 0.32;
    const d = Math.max(r, Math.hypot(dx, dy));
    m.move = { x: dx / d, y: dy / d };
    setKnob({ x: dx / d * r, y: dy / d * r });
  };
  const start = () => {
    sound.unlock();
    held.current.clear();
    stopStick();
    m.start();
    frame(v => v + 1);
  };
  const togglePause = () => {
    if (m.phase === 'paused') { sound.unlock(); m.resume(); }
    else m.pause();
    held.current.clear();
    stopStick();
    frame(v => v + 1);
  };

  useEffect(() => {
    const el = canvas.current;
    const c = el?.getContext('2d');
    if (!el || !c) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const setReduced = () => { reduced.current = media.matches; };
    setReduced();
    media.addEventListener('change', setReduced);
    const art = loadDuelArt();
    let last = 0, shown = 0, raf = 0, phase = m.phase;
    let side = 480;
    const resize = () => {
      side = Math.max(1, Math.round(el.getBoundingClientRect().width * Math.min(devicePixelRatio || 1, 2)));
      el.width = el.height = side;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el); resize();
    const tick = (ms: number) => {
      m.step(last ? (ms - last) / 1000 : 0);
      last = ms;
      drawDuel(c, m, art, side, reduced.current);
      if (ms - shown > 32 || phase !== m.phase) {
        shown = ms; phase = m.phase; frame(v => v + 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      observer.disconnect(); cancelAnimationFrame(raf);
      media.removeEventListener('change', setReduced);
      sound.close();
    };
  }, [m, sound]);

  useEffect(() => {
    if (new URLSearchParams(location.search).has('debug')) {
      Object.assign(window, { __duel: m });
    }
    const pressed = held.current;
    const direction = () => {
      if (stickId.current !== null) return;
      const has = (a: string, b: string) => Number(pressed.has(a) || pressed.has(b));
      m.move = { x: has('KeyD','ArrowRight') - has('KeyA','ArrowLeft'), y: has('KeyS','ArrowDown') - has('KeyW','ArrowUp') };
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.repeat) {
        if (m.phase === 'fight') m.pause();
        else if (m.phase === 'paused') { sound.unlock(); m.resume(); }
        pressed.clear(); stickId.current = null; setKnob({ x: 0, y: 0 });
      }
      if (m.phase !== 'fight' || e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLInputElement) return;
      if (keys.includes(e.code)) { e.preventDefault(); pressed.add(e.code); direction(); }
      if (swingKeys.includes(e.code)) { e.preventDefault(); if (!e.repeat) m.swing(); }
    };
    const onUp = (e: KeyboardEvent) => { if (pressed.delete(e.code)) direction(); };
    const hide = () => { pressed.clear(); stickId.current = null; setKnob({ x: 0, y: 0 }); m.pause(); };
    const visibility = () => { if (document.hidden) hide(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', hide); document.removeEventListener('visibilitychange', visibility);
    };
  }, [m, sound]);

  const beat = Math.floor(m.time / BEAT) % 4;
  const online = m.phase === 'fight';
  const charged = m.charge >= RULES.charge;
  const message = status(m);
  const swing = () => { sound.unlock(); m.swing(); };

  return <main className={'duel' + (touch ? ' duel--touch' : '')}>
    <div className="duel__shell">
      <header className="du-head">
        <div><div className="du-kicker">DICE / GRAND TESORO</div><h1>기모찌 러시</h1></div>
        <div className="du-head__tools">
          <button type="button" aria-pressed={muted} onClick={() => { sound.unlock(); mute(!muted); sound.mute(!muted); }}>{muted ? '음소거 해제' : '음소거'}</button>
          <button type="button" onClick={togglePause} disabled={m.phase !== 'fight' && m.phase !== 'paused'}>{m.phase === 'paused' ? '계속' : '일시 정지'}</button>
        </div>
      </header>
      <section className="du-meters" aria-label="전투 상태">
        <Meter label="내 체력" value={m.hp} max={100} tone="hp" />
        <Meter label="기모찌" value={m.charge} max={100} tone={charged ? 'charged' : 'meter'} />
        <Meter label="프랑키" value={m.bossHp} max={RULES.bossHp} tone="boss" />
      </section>
      <div className="du-stage">
        <canvas ref={canvas} aria-label="다이스와 프랑키의 전투장" />
        {m.phase !== 'fight' && <div className="du-cover">
          <div className="du-card" aria-live="polite">
            <p className="du-kicker">{m.phase === 'intro' ? '한 판 승부 / 120 BPM' : m.phase === 'win' ? 'CLEAR / FRANKY' : m.phase === 'lose' ? 'K.O. / DICE' : 'PAUSE'}</p>
            <h2>{m.phase === 'intro' ? '프랑키의 접대' : m.phase === 'win' ? '프랑키 격파' : m.phase === 'lose' ? '다이스 KO' : '일시 정지'}</h2>
            <p>{m.phase === 'intro'
              ? '주먹을 받으면 HP −22, 기모찌 +40. 프랑키가 빈틈을 보이면 직접 도끼를 맞혀 쓰러뜨려.'
              : m.phase === 'paused' ? '박자에 맞춰 다시 들어가.'
              : '받은 주먹 ' + m.punchesTaken + '회 · 강화 도끼 ' + m.poweredHits + '회 · 정박 적중 ' + m.onBeatHits + '회'}</p>
            <button type="button" className="du-primary" onClick={m.phase === 'paused' ? togglePause : start}>{m.phase === 'intro' ? '전투 시작' : m.phase === 'paused' ? '계속하기' : '다시 붙기'}</button>
          </div>
        </div>}
      </div>
      <div className={'du-call' + (m.telling ? ' du-call--tell' : m.winded ? ' du-call--open' : '')} aria-live="polite">
        <div className="du-beats" aria-hidden="true">{[0,1,2,3].map(i => <span className={online && i === beat ? 'is-now' : ''} key={i} />)}</div>
        <span>{message}</span>
      </div>
      <div className="du-controls" aria-label="조작">
        {touch ? <>
          <div className="du-stick" ref={stick} aria-label="이동 조이스틱"
            onPointerDown={e => {
              if (!online || stickId.current !== null) return;
              e.preventDefault(); stickId.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId);
              updateStick(e.clientX, e.clientY);
            }}
            onPointerMove={e => { if (stickId.current === e.pointerId) updateStick(e.clientX, e.clientY); }}
            onPointerUp={e => { if (stickId.current === e.pointerId) stopStick(); }}
            onPointerCancel={e => { if (stickId.current === e.pointerId) stopStick(); }}
            onLostPointerCapture={e => { if (stickId.current === e.pointerId) stopStick(); }}>
            <div style={{ transform: 'translate(' + knob.x + 'px,' + knob.y + 'px)' }} /><span>이동</span>
          </div>
          <button type="button" className={'du-axe' + (charged ? ' du-axe--charged' : '')}
            disabled={!online} onPointerDown={e => { if (e.button === 0) { e.preventDefault(); swing(); } }}
            onClick={e => { if (e.detail === 0) swing(); }}>도끼 <small>{charged ? '강화 장전' : '휘두르기'}</small></button>
        </> : <span><kbd>WASD</kbd> 이동 <i /> <kbd>SPACE</kbd> 도끼 <i /> <kbd>ESC</kbd> 일시 정지</span>}
      </div>
      <footer className="du-footer"><span>FRANKY DUEL · 전투 검수판</span><a href="?classic">이전 아레나 버전</a></footer>
    </div>
  </main>;
}
