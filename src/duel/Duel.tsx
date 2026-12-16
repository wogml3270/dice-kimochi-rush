import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { DuelModel, ITEM_MAP, RULES, STAGES, type ShopOffer } from './model';
import { drawDuel, drawFrameDebug, loadDuelArt } from './render';
import { DuelSound } from './sound';
import './duel.css';

type Vars = CSSProperties & Record<`--${string}`, string>;

const KEYS = {
  guard: 'SPACE / K',
  taunt: 'T',
  rush: 'E',
};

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
  tone: 'hp' | 'guard' | 'kimochi' | 'gold';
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

function armorLabel(tier: number) {
  return tier === 0 ? '맨몸 (기본 복장)' : tier === 1 ? '테소로님의 황금갑옷 I' : tier === 2 ? '황금갑옷 II · 흉갑' : '황금갑옷 III · 완전체';
}

function statLine(m: DuelModel) {
  return `격파 ${m.phase === 'win' ? STAGES.length : m.stageIndex}/${STAGES.length} · 맨몸 피격 ${m.stats.naked}회 · 저스트 패기 ${m.stats.just}회 · 도발 ${m.stats.taunts}회 · 러시 ${m.stats.rushes}회 · 기모찌 ${m.stats.kimochiEarned}`;
}

export default function Duel() {
  const [sound] = useState(() => new DuelSound());
  const [m] = useState(() => new DuelModel(sound.play));
  const [, frame] = useState(0);
  const [muted, mute] = useState(false);
  const [phone] = useState(() => new URLSearchParams(location.search).has('phone'));
  const [framesMode] = useState(() => new URLSearchParams(location.search).has('frames'));
  const [touch] = useState(
    () =>
      new URLSearchParams(location.search).has('phone') ||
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
    if (Number.isFinite(kimochi) && kimochi > 0) m.kimochi = Math.min(RULES.maxKimochi, kimochi);
    const hp = Number(params.get('enemyhp'));
    if (Number.isFinite(hp) && hp > 0) m.enemyHp = Math.min(m.stage.hp, hp);
    const gold = Number(params.get('gold'));
    if (Number.isFinite(gold) && gold > 0) m.gold = gold;
    if (params.has('armor')) {
      m.owned['tesoro-armor'] = 1;
      const tier = Number(params.get('armor'));
      if (tier >= 2) m.owned['tesoro-armor-2'] = 1;
      if (tier >= 3) m.owned['tesoro-armor-3'] = 1;
    }
    if (params.has('shop')) {
      m.phase = 'shop';
      m.shopsOpened = Math.max(1, m.shopsOpened);
      m.offers = m.rollOffers(3);
    }
  };

  const startRun = () => {
    sound.unlock();
    guardHeld.current = false;
    m.start();
    applyDebug();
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
  const tauntDown = () => {
    sound.unlock();
    m.taunt();
    rerender();
  };
  const buy = (i: number) => {
    sound.unlock();
    m.buyOffer(i);
    rerender();
  };
  const reroll = () => {
    sound.unlock();
    m.reroll();
    rerender();
  };
  const leave = () => {
    sound.unlock();
    guardHeld.current = false;
    m.leaveShop();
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
    let raf = 0;
    const params = new URLSearchParams(location.search);
    if (params.has('frames')) {
      const sheet = params.get('frames') || 'dice-base-idle';
      const once = () => {
        const rect = el.getBoundingClientRect();
        const dpr = Math.min(devicePixelRatio || 1, 2);
        el.width = Math.max(1, Math.round(rect.width * dpr));
        el.height = Math.max(1, Math.round(rect.height * dpr));
        drawFrameDebug(c, art, sheet, el.width, el.height);
      };
      const obs = new ResizeObserver(once);
      obs.observe(el);
      once();
      const wait = () => {
        once();
        raf = requestAnimationFrame(wait);
      };
      raf = requestAnimationFrame(wait);
      return () => {
        obs.disconnect();
        cancelAnimationFrame(raf);
        sound.close();
      };
    }
    const dbg = params;
    if (dbg.has('debug')) {
      const s = Number(dbg.get('slow'));
      if (Number.isFinite(s) && s > 0) debugSlow.current = Math.min(20, s);
    }
    let last = 0;
    let shown = 0;
    let phase = m.phase;
    let side = 480;
    let wide = 480;
    const resize = () => {
      const rect = el.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 2);
      side = Math.max(1, Math.round(rect.height * dpr));
      wide = Math.max(1, Math.round(rect.width * dpr));
      el.width = wide;
      el.height = side;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    const tick = (ms: number) => {
      m.step((last ? (ms - last) / 1000 : 0) / debugSlow.current);
      last = ms;
      drawDuel(c, m, art, wide, side, reduced.current);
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
      if (m.phase === 'shop') {
        if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
          e.preventDefault();
          buy(Number(e.code.slice(-1)) - 1);
          return;
        }
        if (e.code === 'KeyR') {
          e.preventDefault();
          reroll();
          return;
        }
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          leave();
        }
        return;
      }
      if (e.code === 'KeyT') {
        e.preventDefault();
        sound.unlock();
        if (m.phase === 'fight') tauntDown();
        return;
      }
      const action = e.code === 'Space' || e.code === 'KeyK' || e.code === 'KeyE' || e.code === 'KeyJ';
      if (!action) return;
      e.preventDefault();
      sound.unlock();
      if (m.phase !== 'fight') {
        if (!e.repeat && (m.phase === 'intro' || m.phase === 'lose' || m.phase === 'win')) startRun();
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
  const enemyPct = Math.max(0, Math.min(100, (m.enemyHp / stage.hp) * 100));
  const attackName = m.activeAttack?.def.name ?? (m.rushing ? '황금도끼 러시' : '다음 공격 대기');
  const tauntReady = m.time >= m.tauntCooldownUntil;
  const owned = Object.keys(m.owned).filter(id => m.owned[id] > 0);
  const armorTier = m.armorTier;

  const shopOverlay = m.phase === 'shop' ? (
    <div className="du-shopcover">
      <div className="du-shop" aria-live="polite">
        <div className="du-shop__head">
          <div>
            <p className="du-kicker">GRAN TESORO SHOP · STAGE {m.stageIndex + 1} CLEAR</p>
            <h2>그란 테소로 상점</h2>
            <p className="du-shop__lead">
              테소로 님이 하사품을 내려주신다. <b className="t-gold">골드</b>로 황금갑옷과 변태 패시브를 사고 다음 해적에게
              걸어 들어가라.
            </p>
          </div>
          <div className="du-wallet">
            <span>보유 골드</span>
            <b>{m.gold}</b>
            <em>{armorLabel(armorTier)}</em>
          </div>
        </div>

        <ul className="du-offers">
          {m.offers.map((offer: ShopOffer, i) => {
            const item = ITEM_MAP[offer.id];
            if (!item) return null;
            const afford = m.gold >= offer.price && !offer.sold;
            return (
              <li
                key={offer.id + i}
                className={'du-offer du-offer--' + item.tone + (offer.sold ? ' is-sold' : '') + (afford ? '' : ' is-poor')}
              >
                <div className="du-offer__top">
                  <span className="du-offer__icon" aria-hidden="true">
                    {item.armor ? '🛡' : item.tone === 'pink' ? '♥' : item.tone === 'red' ? '✖' : '✦'}
                  </span>
                  <b>{item.name}</b>
                  <em>{offer.price} G</em>
                </div>
                <p>{item.desc}</p>
                <button type="button" disabled={!afford} onClick={() => buy(i)}>
                  {offer.sold ? '구매 완료' : afford ? `구매 (${i + 1})` : '골드 부족'}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="du-shop__foot">
          <button type="button" className="du-ghost" onClick={reroll} disabled={m.gold < m.rerollPrice}>
            리롤 ({m.rerollPrice} G) <small>R</small>
          </button>
          <button type="button" className="du-primary" onClick={leave}>
            다음 스테이지로 <small>ENTER</small>
          </button>
        </div>
        <p className="du-shop__note">
          보유: {owned.length === 0 ? '아직 아무것도 없다 — 첫 상점에는 황금갑옷이 반드시 진열된다.' : owned.map(id => ITEM_MAP[id]?.short ?? id).join(' · ')}
        </p>
      </div>
    </div>
  ) : null;

  const overlay =
    m.phase !== 'fight' && m.phase !== 'shop' ? (
      <div className="du-cover">
        <div className="du-card" aria-live="polite">
          {m.phase === 'intro' && (
            <>
              <p className="du-kicker">STRAW HAT DUEL · FILM GOLD · STAGE 1 / {STAGES.length}</p>
              <h2>
                기모찌 다이스 <small>처맞기 로그라이크</small>
              </h2>
              <p className="du-card__lead">
                다이스는 <b className="t-pink">맨몸</b>으로 시작한다. 해적의 공격을 <b className="t-pink">일부러 맞으면</b>{' '}
                기모찌가 폭발적으로 차오르고, <b className="t-blue">무장색 패기</b>는 죽지 않을 때만 쓰는 생존기다.{' '}
                <b className="t-gold">도발</b>로 강공격을 끌어내고, 스테이지마다 열리는{' '}
                <b className="t-gold">그란 테소로 상점</b>에서 <b className="t-gold">테소로님의 황금갑옷</b>을 사 입어라.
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
              <p className="du-card__note">전원 극장판 《ONE PIECE FILM GOLD》 최종결전 블랙레더 복장.</p>
              <button type="button" className="du-primary" onClick={startRun}>
                전투 시작 <small>{KEYS.guard} 패기 · {KEYS.taunt} 도발</small>
              </button>
            </>
          )}
          {m.phase === 'win' && (
            <>
              <p className="du-kicker">ALL CLEAR · {STAGES.length} / {STAGES.length}</p>
              <h2>해적단 전원 격파!</h2>
              <p>
                프랑키 · 상디 · 조로 · 루피를 모두 눕혔다. 다이스의 접대는 여기서 끝난다.
                {armorTier > 0 ? ' 테소로 님의 황금갑옷도 끝까지 빛났다.' : ' 맨몸으로 전부 받아냈다 — 진성 변태다.'}
              </p>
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
                {stage.name}({stage.title})에게 쓰러졌다. 죽을 것 같을 때만 패기, 나머지는 맨몸으로 맞아 기모찌를 모아라.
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

  if (framesMode) {
    return (
      <main className="duel duel--frames">
        <canvas ref={canvas} className="du-frames" aria-label="스프라이트 시트 프레임 검증" />
      </main>
    );
  }

  return (
    <main className={'duel' + (touch ? ' duel--touch' : '') + (phone ? ' duel--phone' : '')}>
      <div className="duel__shell">
        <header className="du-head">
          <div className="du-head__brand">
            <div className="du-kicker">GRAN TESORO VIP ROOM · FILM GOLD</div>
            <h1>
              기모찌 다이스
              <small className="du-stage-no">
                STAGE {m.stageIndex + 1}/{STAGES.length}
              </small>
            </h1>
          </div>
          <div className="du-head__wallet" aria-label="보유 골드">
            <span>GOLD</span>
            <b>{m.gold}</b>
            <i className={armorTier > 0 ? 'is-armored' : ''}>{armorTier > 0 ? '🛡 ' + armorLabel(armorTier) : '맨몸'}</i>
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
              {muted ? '소리 켜기' : '음소거'}
            </button>
            <button type="button" onClick={togglePause} disabled={m.phase !== 'fight' && m.phase !== 'paused'}>
              {m.phase === 'paused' ? '계속' : '일시 정지'}
            </button>
          </div>
        </header>

        <div className="du-body">
          <aside className="du-rail du-rail--player" aria-label="다이스 상태">
            <div className="du-panel">
              <div className="du-panel__head">
                <span className={'du-armor' + (armorTier > 0 ? ' is-on' : '')} aria-hidden="true">
                  {armorTier > 0 ? '🛡' : '♥'}
                </span>
                <div>
                  <b>다이스</b>
                  <em>{armorLabel(armorTier)}</em>
                </div>
              </div>
              <Bar label="내 체력" value={m.hp} max={RULES.playerHp} tone="hp" />
              <Bar label="무장색 패기" value={m.haki} max={100} tone="guard" note={m.guardBroken ? '봉인!' : undefined} />
              <Bar
                label={charged ? '기모찌 MAX!' : m.rushing ? '황금도끼 러시' : '기모찌'}
                value={m.kimochiDisplay}
                max={RULES.maxKimochi}
                tone="kimochi"
              />
            </div>

            <div className="du-panel du-panel--items">
              <p className="du-panel__title">장착 아이템</p>
              {owned.length === 0 ? (
                <p className="du-empty">맨몸이다. 첫 스테이지 클리어 후 상점에서 황금갑옷을 사라.</p>
              ) : (
                <ul className="du-items">
                  {owned.map(id => {
                    const item = ITEM_MAP[id];
                    if (!item) return null;
                    return (
                      <li key={id} className={'du-item du-item--' + item.tone}>
                        <b>{item.short}</b>
                        <span>{item.name}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="du-panel du-panel--keys">
              <p className="du-panel__title">단축키</p>
              <ul className="du-keys">
                <li>
                  <kbd>{KEYS.guard}</kbd> 패기 (맞는 순간 = 저스트)
                </li>
                <li>
                  <kbd>{KEYS.taunt}</kbd> 도발 → 즉시 강공격 유도
                </li>
                <li>
                  <kbd>{KEYS.rush}</kbd> 황금도끼 러시 (기모찌 100%)
                </li>
                <li>
                  <kbd>ESC</kbd> 일시 정지
                </li>
                <li>
                  <kbd>1·2·3</kbd> 상점 구매 · <kbd>R</kbd> 리롤
                </li>
              </ul>
            </div>
          </aside>

          <section className="du-main">
            <div className="du-boss" aria-label="상대 상태" style={{ '--accent': stage.accent } as Vars}>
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
            </div>

            <div className={'du-stage' + (m.armored ? ' is-armored' : '')}>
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
                <small>{m.guardBroken ? '봉인 중' : '맞는 순간이 승부'}</small>
              </button>
              <button
                type="button"
                className={'du-btn du-btn--taunt' + (m.canTaunt ? ' is-ready' : '') + (m.rushing ? ' is-dim' : '')}
                disabled={!online || m.rushing}
                onPointerDown={e => {
                  e.preventDefault();
                  tauntDown();
                }}
                onContextMenu={e => e.preventDefault()}
              >
                도발
                <small>{tauntReady ? '강공격 유도 · 기모찌 2배' : '쿨다운 ' + Math.max(0, m.tauntCooldownUntil - m.time).toFixed(1) + 's'}</small>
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
                <small>{m.rushing ? '미친 듯이 눌러라' : charged ? '러시 발동' : '기모찌 100%에서 해금'}</small>
              </button>
            </div>

            <div className="du-legend" aria-label="판정 안내">
              <span className="du-chip du-chip--pink">맨몸 피격 = 기모찌 폭발</span>
              <span className="du-chip du-chip--blue">패기는 생존기</span>
              <span className="du-chip du-chip--gold">도발 강공격 = 기모찌 2배</span>
            </div>
          </section>

          <aside className="du-rail du-rail--enemy" aria-label="상대 정보">
            <div className="du-panel">
              <p className="du-panel__title">밀짚모자 해적단 · FILM GOLD</p>
              <ul className="du-intel">
                {STAGES.map((s, i) => (
                  <li key={s.id} className={i === m.stageIndex ? 'is-now' : i < m.stageIndex ? 'is-done' : ''}>
                    <span>{i + 1}</span>
                    <b>{s.name}</b>
                    <em>{s.subtitle}</em>
                  </li>
                ))}
              </ul>
              <p className="du-reaction">“{stage.idleLines[0]}”</p>
            </div>

            <div className="du-panel du-panel--log">
              <p className="du-panel__title">전투 로그</p>
              <ul className="du-log">
                {m.log.slice(0, 9).map((line, i) => (
                  <li key={line.at + '-' + i} className={'du-log__' + line.tone}>
                    {line.text}
                  </li>
                ))}
              </ul>
            </div>

            <div className="du-panel du-panel--rules">
              <p className="du-panel__title">이 게임의 규칙</p>
              <ul className="du-rules">
                <li>맨몸으로 맞을수록 기모찌가 크게 찬다.</li>
                <li>HP가 낮을수록 기모찌 배수가 오른다.</li>
                <li>패기로 막으면 살지만 기모찌는 거의 없다.</li>
                <li>도발 강공격은 맨몸으로 맞으면 2배.</li>
                <li>상점에서 황금갑옷 티어를 올린다.</li>
              </ul>
            </div>
          </aside>
        </div>

        {shopOverlay}
        <footer className="du-footer">
          <span>테소로의 VIP룸 · 밀짚모자 해적단 4인</span>
          <span className="du-footer__stat">{statLine(m)}</span>
        </footer>
      </div>
    </main>
  );
}
