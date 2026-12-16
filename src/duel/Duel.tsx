import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { DuelModel, RULES, STAGES } from './model';
import { drawDuel, loadDuelArt } from './render';
import { DuelSound } from './sound';
import './duel.css';

type Vars = CSSProperties & Record<`--${string}`, string>;

function Bar({
  label,
  value,
  max,
  tone,
  note,
}: {
  label: string;
  value: number;
  max: number;
  tone: 'hp' | 'guard' | 'kimochi';
  note?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const maxed = tone === 'kimochi' && value >= max;
  const low = tone === 'hp' && value <= 30;
  return (
    <div className={'du-bar du-bar--' + tone + (maxed ? ' is-max' : '') + (low ? ' is-low' : '')}>
      <div className="du-bar__cap">
        <span>{label}</span>
        <b>
          {Math.round(value)}
          <small>/{max}</small>
        </b>
      </div>
      <div className="du-bar__track">
        <i style={{ width: pct + '%' }} />
        {note ? <em>{note}</em> : null}
      </div>
    </div>
  );
}

function statLine(m: DuelModel) {
  const cleared = m.phase === 'win' ? STAGES.length : m.phase === 'stageClear' ? m.stageIndex + 1 : m.stageIndex;
  return `격파 ${cleared}/${STAGES.length} · 저스트 ${m.stats.just}회 · 가드 ${m.stats.guarded}회 · 맨몸 피격 ${m.stats.naked}회 · 러시 ${m.stats.rushes}회 · 도끼 ${m.stats.swings}타 · 받은 피해 ${m.stats.damageTaken}`;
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
  const guardHeld = useRef(false);
  const reduced = useRef(false);
  const debugSlow = useRef(1);
  const rerender = () => frame(v => v + 1);

  const applyDebug = () => {
    const params = new URLSearchParams(location.search);
    if (!params.has('debug')) return;
    const stage = Number(params.get('stage'));
    if (Number.isFinite(stage) && stage > 1) m.startAt(Math.min(STAGES.length - 1, stage - 1));
    const kimochi = Number(params.get('kimochi'));
    if (Number.isFinite(kimochi) && kimochi > 0) {
      m.kimochi = Math.min(RULES.maxKimochi, kimochi);
      m.charge = m.kimochi;
    }
    const hp = Number(params.get('enemyhp'));
    if (Number.isFinite(hp) && hp > 0) m.enemyHp = Math.min(m.stage.hp, hp);
  };

  const startRun = () => {
    sound.unlock();
    guardHeld.current = false;
    m.start();
    applyDebug();
    rerender();
  };
  const nextStage = () => {
    sound.unlock();
    guardHeld.current = false;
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
    guardHeld.current = false;
    rerender();
  };

  const guardDown = () => {
    sound.unlock();
    if (m.rushing) {
      m.mash();
      return;
    }
    if (m.canRush) m.startRush();
    else m.pressGuard();
    guardHeld.current = true;
    rerender();
  };
  const guardUp = () => {
    guardHeld.current = false;
    m.releaseGuard();
    rerender();
  };
  const rushDown = () => {
    sound.unlock();
    if (m.rushing) m.mash();
    else m.startRush();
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
      last = ms;
      drawDuel(c, m, art, side, reduced.current);
      if (ms - shown > 30 || phase !== m.phase) {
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
        if (m.phase === 'fight' || m.phase === 'paused') togglePause();
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const action = e.code === 'Space' || e.code === 'KeyK' || e.code === 'KeyE' || e.code === 'KeyJ';
      if (!action) return;
      e.preventDefault();
      sound.unlock();
      if (m.phase !== 'fight') {
        if (!e.repeat && (m.phase === 'intro' || m.phase === 'stageClear' || m.phase === 'lose' || m.phase === 'win')) {
          if (m.phase === 'intro' || m.phase === 'lose' || m.phase === 'win') startRun();
          else nextStage();
        }
        return;
      }
      if (m.rushing) {
        m.mash();
        return;
      }
      if (e.code === 'KeyE' || e.code === 'Space') {
        if (m.canRush) {
          m.startRush();
          return;
        }
      }
      if (e.code === 'KeyE') return;
      if (!e.repeat) m.pressGuard();
      guardHeld.current = true;
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'KeyK' || e.code === 'KeyE' || e.code === 'KeyJ') {
        guardHeld.current = false;
        m.releaseGuard();
      }
    };
    const hide = () => {
      if (m.phase === 'fight') {
        guardHeld.current = false;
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
  const charged = m.kimochi >= RULES.maxKimochi;
  const stage = m.stage;
  const next = STAGES[Math.min(STAGES.length - 1, m.stageIndex + 1)];
  const enemyPct = Math.max(0, Math.min(100, (m.enemyHp / stage.hp) * 100));
  const attackName = m.activeAttack?.def.name ?? (m.rushing ? '황금도끼 러시' : '다음 공격 대기');

  const overlay =
    m.phase !== 'fight' ? (
      <div className="du-cover">
        <div className="du-card" aria-live="polite">
          {m.phase === 'intro' && (
            <>
              <p className="du-kicker">STRAW HAT DUEL · STAGE 1 / {STAGES.length}</p>
              <h2>
                {stage.name} <small>{stage.title}</small>
              </h2>
              <p className="du-card__lead">
                이동도 회피도 없다. 해적의 공격이 <b className="t-gold">닿는 순간</b> 패기를 눌러{' '}
                <b className="t-blue">저스트 패기</b>로 받아내고, <b className="t-gold">기모찌 100%</b>가 차면{' '}
                <b className="t-gold">황금도끼 러시</b>로 연타해 격파한다.
              </p>
              <ol className="du-roster">
                {STAGES.map((s, i) => (
                  <li key={s.id} className={i === 0 ? 'is-now' : ''}>
                    <span>{i + 1}</span>
                    <b>{s.name}</b>
                    <em>{s.subtitle}</em>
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
                다음은 <b>{next.name}</b> — {next.subtitle}. 체력 +{RULES.nextStageHeal} 회복하고 이어서 싸운다.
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
              <h2>해적단 전원 격파!</h2>
              <p>프랑키 · 상디 · 조로 · 루피를 모두 눕혔다. 다이스의 접대는 여기서 끝난다.</p>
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
                {stage.name}({stage.title})에게 쓰러졌다. 링이 줄어드는 끝에서 누르면 저스트, 미리 누르면 일반 가드다.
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
            <div className="du-kicker">DICE / STRAW HAT DUEL</div>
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

        <section className="du-boss" aria-label="상대 상태" style={{ '--accent': stage.accent } as Vars}>
          <div className="du-boss__name">
            <span className="du-boss__tag">밀짚모자 {m.stageIndex + 1}</span>
            <b>{stage.name}</b>
            <em>{stage.title}</em>
            <span className="du-boss__hp">
              {m.enemyHp}
              <small>/{stage.hp}</small>
            </span>
          </div>
          <div className="du-bar du-bar--boss">
            <div className="du-bar__track">
              <i style={{ width: enemyPct + '%' }} />
            </div>
          </div>
          <div className="du-boss__foot">
            <span className={'du-next' + (m.rushing ? ' is-rush' : '')}>{attackName}</span>
            <span className="du-boss__pips" aria-hidden="true">
              {STAGES.map((s, i) => (
                <i key={s.id} className={i < m.stageIndex ? 'is-done' : i === m.stageIndex ? 'is-now' : ''} />
              ))}
            </span>
          </div>
        </section>

        <section className="du-meters" aria-label="전투 상태">
          <Bar label="내 체력" value={m.hp} max={RULES.playerHp} tone="hp" />
          <Bar label="패기" value={m.guardMeter} max={100} tone="guard" note={m.guardBroken ? '봉인!' : undefined} />
          <Bar
            label={charged ? '기모찌 MAX!' : m.rushing ? '황금도끼 러시' : '기모찌'}
            value={m.kimochiDisplay}
            max={RULES.maxKimochi}
            tone="kimochi"
          />
        </section>

        <div className="du-stage">
          <canvas ref={canvas} aria-label="다이스와 밀짚모자 해적의 정면 결투" />
          {overlay}
        </div>

        <div className={'du-call du-call--' + hint.tone} aria-live="polite">
          <span className="du-call__dot" aria-hidden="true" />
          <span>{hint.text}</span>
        </div>

        <div className="du-controls" aria-label="조작">
          <button
            type="button"
            className={
              'du-btn du-btn--guard' +
              (m.isGuarding() ? ' is-on' : '') +
              (m.guardBroken ? ' is-broken' : '') +
              (m.rushing ? ' is-dim' : '')
            }
            disabled={!online}
            aria-pressed={m.isGuarding()}
            onPointerDown={e => {
              e.preventDefault();
              guardDown();
            }}
            onPointerUp={e => {
              e.preventDefault();
              guardUp();
            }}
            onPointerCancel={guardUp}
            onPointerLeave={() => {
              if (guardHeld.current) guardUp();
            }}
            onContextMenu={e => e.preventDefault()}
          >
            패기
            <small>{m.guardBroken ? '봉인 중' : '누른 순간이 승부 · SPACE/K'}</small>
          </button>
          <button
            type="button"
            className={'du-btn du-btn--rush' + (charged ? ' is-ready' : '') + (m.rushing ? ' is-on' : '')}
            disabled={!online || (!charged && !m.rushing)}
            onPointerDown={e => {
              e.preventDefault();
              rushDown();
            }}
            onContextMenu={e => e.preventDefault()}
          >
            {m.rushing ? '연타!!' : '황금도끼'}
            <small>{m.rushing ? '미친 듯이 눌러라' : charged ? '러시 발동 · E/SPACE' : '기모찌 100%에서 해금'}</small>
          </button>
        </div>

        <div className="du-legend" aria-label="판정 안내">
          <span className="du-chip du-chip--gold">저스트 패기 = 피해 0 · 기모찌 대폭</span>
          <span className="du-chip du-chip--blue">미리 누르면 일반 가드</span>
          <span className="du-chip du-chip--red">안 막으면 맨몸 피격</span>
        </div>

        <footer className="du-footer">
          <span>밀짚모자 해적단 · 해적선 갑판</span>
          <a href="?classic">이전 아레나 버전</a>
        </footer>
      </div>
    </main>
  );
}
