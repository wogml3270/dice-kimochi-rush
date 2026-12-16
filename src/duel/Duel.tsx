import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { DuelModel, RULES, STAGES } from './model';
import { drawDuel, loadDuelArt } from './render';
import { DuelSound } from './sound';
import './duel.css';

const moveKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];

function Bar({ label, value, max, tone }: { label: string; value: number; max: number; tone: 'hp' | 'charge' }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const maxed = tone === 'charge' && value >= max;
  return (
    <div className={'du-bar du-bar--' + tone + (maxed ? ' is-max' : '')}>
      <div className="du-bar__cap">
        <span>{label}</span>
        <b>
          {Math.round(value)}
          <small>/{max}</small>
        </b>
      </div>
      <div className="du-bar__track">
        <i style={{ width: pct + '%' }} />
      </div>
    </div>
  );
}

function statLine(m: DuelModel) {
  const cleared = m.phase === 'win' ? STAGES.length : m.stageIndex;
  return `격파 ${cleared}/3 · 패기 ${m.stats.guarded}회 · 회피 ${m.stats.dodged}회 · 피격 ${m.stats.hurt}회 · 누적 피해 ${m.stats.damageTaken}`;
}

export default function Duel() {
  const [sound] = useState(() => new DuelSound());
  const [m] = useState(() => new DuelModel(sound.play));
  const [, frame] = useState(0);
  const [muted, mute] = useState(false);
  const [touch] = useState(
    () =>
      new URLSearchParams(location.search).has('touch') ||
      matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0,
  );
  const canvas = useRef<HTMLCanvasElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const stickId = useRef<number | null>(null);
  const held = useRef(new Set<string>());
  const attackHeld = useRef(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const reduced = useRef(false);
  const debugSlow = useRef(1);
  const rerender = () => frame(v => v + 1);

  const stopStick = () => {
    stickId.current = null;
    setKnob({ x: 0, y: 0 });
    if (!held.current.size) m.move = { x: 0, y: 0 };
    else updateDirection();
  };
  const updateStick = (x: number, y: number) => {
    const bounds = stick.current?.getBoundingClientRect();
    if (!bounds) return;
    const dx = x - bounds.left - bounds.width / 2;
    const dy = y - bounds.top - bounds.height / 2;
    const max = bounds.width * 0.34;
    const d = Math.hypot(dx, dy);
    const dead = 5;
    if (d < dead) {
      m.move = { x: 0, y: 0 };
      setKnob({ x: 0, y: 0 });
      return;
    }
    const k = Math.min(max, d);
    m.move = { x: (dx / d) * Math.min(1, d / (max * 0.72)), y: (dy / d) * Math.min(1, d / (max * 0.72)) };
    setKnob({ x: (dx / d) * k, y: (dy / d) * k });
  };
  const updateDirection = () => {
    if (stickId.current !== null) return;
    const has = (a: string, b: string) => Number(held.current.has(a) || held.current.has(b));
    m.move = {
      x: has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'),
      y: has('KeyS', 'ArrowDown') - has('KeyW', 'ArrowUp'),
    };
  };
  const clearInput = () => {
    held.current.clear();
    stickId.current = null;
    attackHeld.current = false;
    m.move = { x: 0, y: 0 };
    m.setGuard(false);
    setKnob({ x: 0, y: 0 });
  };
  const applyDebug = () => {
    // 검증용 ?debug 쿼리에서만 동작한다.
    const params = new URLSearchParams(location.search);
    if (!params.has('debug')) return;
    const stage = Number(params.get('stage'));
    if (Number.isFinite(stage) && stage > 1) m.startAt(Math.min(STAGES.length - 1, stage - 1));
    const charge = Number(params.get('charge'));
    if (Number.isFinite(charge) && charge > 0) m.charge = Math.min(RULES.maxCharge, charge);
    const hp = Number(params.get('bosshp'));
    if (Number.isFinite(hp) && hp > 0) m.bossHp = Math.min(m.stage.hp, hp);
  };
  const startRun = () => {
    sound.unlock();
    clearInput();
    m.start();
    applyDebug();
    rerender();
  };
  const nextStage = () => {
    sound.unlock();
    clearInput();
    m.nextStage();
    rerender();
  };
  const togglePause = () => {
    if (m.phase === 'paused') {
      sound.unlock();
      m.resume();
    } else if (m.phase === 'fight') {
      m.pause();
    }
    clearInput();
    rerender();
  };

  useEffect(() => {
    const el = canvas.current;
    const c = el?.getContext('2d');
    if (!el || !c) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const setReduced = () => {
      reduced.current = media.matches;
    };
    setReduced();
    media.addEventListener('change', setReduced);
    const art = loadDuelArt();
    // 검증용 ?debug&slow=N 에서만 시뮬레이션을 느리게 돌린다.
    const dbg = new URLSearchParams(location.search);
    if (dbg.has('debug')) {
      const s = Number(dbg.get('slow'));
      if (Number.isFinite(s) && s > 0) debugSlow.current = Math.min(20, s);
    }
    let last = 0;
    let shown = 0;
    let raf = 0;
    let phase = m.phase;
    let side = 480;
    const resize = () => {
      const rect = el.getBoundingClientRect();
      side = Math.max(1, Math.round(rect.width * Math.min(devicePixelRatio || 1, 2)));
      el.width = el.height = side;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    const tick = (ms: number) => {
      m.step((last ? (ms - last) / 1000 : 0) / debugSlow.current);
      if (attackHeld.current && m.phase === 'fight') m.attack();
      last = ms;
      drawDuel(c, m, art, side, reduced.current);
      if (ms - shown > 32 || phase !== m.phase) {
        shown = ms;
        phase = m.phase;
        frame(v => v + 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      media.removeEventListener('change', setReduced);
      sound.close();
    };
  }, [m, sound]);

  useEffect(() => {
    if (new URLSearchParams(location.search).has('debug')) {
      Object.assign(window, { __duel: m });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.repeat) {
        if (m.phase === 'fight' || m.phase === 'paused') {
          togglePause();
        }
        return;
      }
      if (m.phase !== 'fight' || e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLInputElement) return;
      if (moveKeys.includes(e.code)) {
        e.preventDefault();
        held.current.add(e.code);
        updateDirection();
        return;
      }
      if (e.code === 'Space' || e.code === 'KeyJ') {
        e.preventDefault();
        sound.unlock();
        attackHeld.current = true;
        if (!e.repeat) m.attack();
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyL') {
        e.preventDefault();
        sound.unlock();
        if (!e.repeat) m.dash();
        return;
      }
      if (e.code === 'KeyK') {
        e.preventDefault();
        sound.unlock();
        m.setGuard(true);
        return;
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        sound.unlock();
        if (!e.repeat) m.special();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (held.current.delete(e.code)) updateDirection();
      if (e.code === 'Space' || e.code === 'KeyJ') attackHeld.current = false;
      if (e.code === 'KeyK') m.setGuard(false);
    };
    const hide = () => {
      if (m.phase === 'fight') {
        clearInput();
        m.pause();
        rerender();
      }
    };
    const visibility = () => {
      if (document.hidden) hide();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', visibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, sound]);

  const hint = m.hint();
  const online = m.phase === 'fight';
  const charged = m.charge >= RULES.maxCharge;
  const dashCd = m.dashCooldown();
  const stage = m.stage;
  const next = STAGES[Math.min(STAGES.length - 1, m.stageIndex + 1)];
  const bossPct = Math.max(0, Math.min(100, (m.bossHp / stage.hp) * 100));

  const attackDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    sound.unlock();
    attackHeld.current = true;
    m.attack();
  };
  const attackUp = () => {
    attackHeld.current = false;
  };

  const overlay = m.phase !== 'fight' ? (
    <div className="du-cover">
      <div className="du-card" aria-live="polite">
        {m.phase === 'intro' && (
          <>
            <p className="du-kicker">BOSS RUSH · STAGE 1 / {STAGES.length}</p>
            <h2>
              {stage.name} <small>{stage.title}</small>
            </h2>
            <p className="du-card__lead">
              해적선 갑판에 올랐다. <b className="t-blue">청록 오라</b> 공격은 <b>패기</b>로 받아 기모찌를 채우고,
              <b className="t-red"> 빨간 경고(!)</b> 공격은 <b>대시</b>로 피해야 한다. 적 HP를 0으로 만들면 격파다.
            </p>
            <ol className="du-roster">
              {STAGES.map((s, i) => (
                <li key={s.id} className={i === 0 ? 'is-now' : ''}>
                  <span>{i + 1}</span>
                  <b>{s.name}</b>
                  <em>{s.title}</em>
                </li>
              ))}
            </ol>
            <button type="button" className="du-primary" onClick={startRun}>
              전투 시작
            </button>
          </>
        )}
        {m.phase === 'stageClear' && (
          <>
            <p className="du-kicker">STAGE {m.stageIndex + 1} CLEAR</p>
            <h2>{stage.name} 격파!</h2>
            <p>
              다음 상대는 <b>{next.name}</b> — {next.title}. 체력 +{RULES.nextStageHeal} 회복하고 이어서 싸운다.
            </p>
            <p className="du-card__stat">{statLine(m)}</p>
            <button type="button" className="du-primary" onClick={nextStage}>
              다음 스테이지: {next.name}
            </button>
          </>
        )}
        {m.phase === 'win' && (
          <>
            <p className="du-kicker">ALL CLEAR · {STAGES.length} / {STAGES.length}</p>
            <h2>해적선 제압 완료!</h2>
            <p>기어로우 · 보일러 K · 크로우건을 모두 격파했다.</p>
            <p className="du-card__stat">{statLine(m)}</p>
            <button type="button" className="du-primary" onClick={startRun}>
              처음부터 다시
            </button>
          </>
        )}
        {m.phase === 'lose' && (
          <>
            <p className="du-kicker">K.O. · STAGE {m.stageIndex + 1} / {STAGES.length}</p>
            <h2>다이스 KO</h2>
            <p>
              {stage.name}({stage.title})에게 쓰러졌다. 청록은 패기, 빨강은 대시. 빈틈에 도끼를 쏟아부어라.
            </p>
            <p className="du-card__stat">{statLine(m)}</p>
            <button type="button" className="du-primary" onClick={startRun}>
              다시 도전
            </button>
          </>
        )}
        {m.phase === 'paused' && (
          <>
            <p className="du-kicker">PAUSE</p>
            <h2>일시 정지</h2>
            <p>숨을 고르고 다시 들어가자.</p>
            <button type="button" className="du-primary" onClick={togglePause}>
              계속하기
            </button>
          </>
        )}
      </div>
    </div>
  ) : null;

  return (
    <main className={'duel' + (touch ? ' duel--touch' : '')}>
      <div className="duel__shell">
        <header className="du-head">
          <div>
            <div className="du-kicker">DICE / BOSS RUSH</div>
            <h1>
              기모찌 러시
              <small className="du-stage-no">
                STAGE {m.stageIndex + 1}/{STAGES.length}
              </small>
            </h1>
          </div>
          <div className="du-head__tools">
            <button
              type="button"
              aria-pressed={muted}
              onClick={() => {
                sound.unlock();
                mute(!muted);
                sound.mute(!muted);
              }}
            >
              {muted ? '음소거 해제' : '음소거'}
            </button>
            <button type="button" onClick={togglePause} disabled={m.phase !== 'fight' && m.phase !== 'paused'}>
              {m.phase === 'paused' ? '계속' : '일시 정지'}
            </button>
          </div>
        </header>

        <section className="du-boss" aria-label="보스 상태" style={{ '--accent': stage.accent } as CSSProperties}>
          <div className="du-boss__name">
            <span className="du-boss__tag">BOSS {m.stageIndex + 1}</span>
            <b>{stage.name}</b>
            <em>{stage.title}</em>
            <span className="du-boss__hp">
              {m.bossHp}
              <small>/{stage.hp}</small>
            </span>
          </div>
          <div className="du-bar du-bar--boss">
            <div className="du-bar__track">
              <i style={{ width: bossPct + '%' }} />
            </div>
          </div>
          <div className="du-boss__pips" aria-hidden="true">
            {STAGES.map((s, i) => (
              <i key={s.id} className={i < m.stageIndex ? 'is-done' : i === m.stageIndex ? 'is-now' : ''} />
            ))}
          </div>
        </section>

        <section className="du-meters" aria-label="전투 상태">
          <Bar label="내 체력" value={m.hp} max={RULES.playerHp} tone="hp" />
          <Bar label={charged ? '기모찌 MAX!' : '기모찌'} value={m.charge} max={RULES.maxCharge} tone="charge" />
        </section>

        <div className="du-stage">
          <canvas ref={canvas} aria-label="다이스와 해적 보스의 전투장" />
          {overlay}
        </div>

        <div className="du-legend" aria-label="공격 구분">
          <span className="du-chip du-chip--blue">청록 = 패기로 받기 +38</span>
          <span className="du-chip du-chip--red">빨강 ! = 대시로 회피</span>
        </div>

        <div className={'du-call du-call--' + hint.tone} aria-live="polite">
          <span className="du-call__dot" aria-hidden="true" />
          <span>{hint.text}</span>
        </div>

        <div className="du-controls" aria-label="조작">
          {touch ? (
            <>
              <div
                className={'du-stick' + (stickId.current !== null ? ' is-active' : '')}
                ref={stick}
                aria-label="이동 조이스틱"
                onPointerDown={e => {
                  if (!online || stickId.current !== null) return;
                  e.preventDefault();
                  sound.unlock();
                  stickId.current = e.pointerId;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateStick(e.clientX, e.clientY);
                }}
                onPointerMove={e => {
                  if (stickId.current === e.pointerId) updateStick(e.clientX, e.clientY);
                }}
                onPointerUp={e => {
                  if (stickId.current === e.pointerId) stopStick();
                }}
                onPointerCancel={e => {
                  if (stickId.current === e.pointerId) stopStick();
                }}
                onLostPointerCapture={e => {
                  if (stickId.current === e.pointerId) stopStick();
                }}
              >
                <div className="du-stick__knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
                <span>이동</span>
              </div>
              <div className="du-pad">
                <button
                  type="button"
                  className={'du-btn du-btn--guard' + (m.guardHeld ? ' is-on' : '') + (m.guardBroken ? ' is-broken' : '')}
                  disabled={!online}
                  aria-pressed={m.guardHeld}
                  onClick={() => {
                    sound.unlock();
                    m.setGuard(!m.guardHeld);
                    rerender();
                  }}
                  onContextMenu={e => e.preventDefault()}
                >
                  패기
                  <small>{m.guardBroken ? '봉인!' : m.guardHeld ? 'ON · 다시 탭' : '탭해서 가드'}</small>
                </button>
                <button
                  type="button"
                  className="du-btn du-btn--dash"
                  disabled={!online || dashCd > 0}
                  onPointerDown={e => {
                    e.preventDefault();
                    sound.unlock();
                    m.dash();
                  }}
                  onContextMenu={e => e.preventDefault()}
                >
                  대시
                  <small>{dashCd > 0 ? (dashCd * RULES.dashCooldown).toFixed(1) + '초' : '무적 회피'}</small>
                </button>
                <button
                  type="button"
                  className="du-btn du-btn--attack"
                  disabled={!online}
                  onPointerDown={attackDown}
                  onPointerUp={attackUp}
                  onPointerCancel={attackUp}
                  onLostPointerCapture={attackUp}
                  onContextMenu={e => e.preventDefault()}
                >
                  공격
                  <small>3연타</small>
                </button>
                <button
                  type="button"
                  className={'du-btn du-btn--special' + (charged ? ' is-ready' : '')}
                  disabled={!online || !charged}
                  onPointerDown={e => {
                    e.preventDefault();
                    sound.unlock();
                    m.special();
                  }}
                  onContextMenu={e => e.preventDefault()}
                >
                  황금 도끼
                  <small>{charged ? '필살!' : '기모찌 100'}</small>
                </button>
              </div>
            </>
          ) : (
            <span className="du-keys">
              <kbd>WASD</kbd> 이동 <i />
              <kbd>SPACE</kbd>/<kbd>J</kbd> 공격 <i />
              <kbd>SHIFT</kbd>/<kbd>L</kbd> 대시 <i />
              <kbd>K</kbd> 패기(꾹) <i />
              <kbd>E</kbd> 황금 도끼 <i />
              <kbd>ESC</kbd> 정지
            </span>
          )}
        </div>

        <footer className="du-footer">
          <span>BOSS RUSH · 해적선 갑판</span>
          <a href="?classic">이전 아레나 버전</a>
        </footer>
      </div>
    </main>
  );
}
