import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ARMOR_ITEMS, DuelModel, ITEM_MAP, RULES, STAGES, runShopHotkey, shopHotkey, type GuardKey, type ShopOffer, type ShopTab } from './model';
import { drawDuel, drawFrameDebug, loadDuelArt } from './render';
import { DuelSound } from './sound';
import { AxeIcon, ItemIcon } from './icons';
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
  const low = tone === 'hp' && value <= max * 0.3;
  return (
    <div className={'du-bar du-bar--' + tone + (maxed ? ' is-max' : '') + (low ? ' is-low' : '')}>
      <div className="du-bar__cap">
        <span>{label}</span>
        <b>
          {Math.round(value)}
          <small>/{Math.round(max)}</small>
        </b>
      </div>
      <div className="du-bar__track">
        <i style={{ width: pct + '%' }} />
        {note ? <em>{note}</em> : null}
      </div>
    </div>
  );
}

/** 키 코드 → 방어 키. Space·K·J 만 방어이고 E(황금도끼 러시)는 방어 키가 아니다 (DKR-02) */
function guardKeyOf(code: string): GuardKey | null {
  if (code === 'Space') return 'space';
  if (code === 'KeyK') return 'k';
  if (code === 'KeyJ') return 'j';
  return null;
}

function armorLabel(tier: number) {
  return tier === 0 ? '맨몸 (기본 복장)' : tier === 1 ? '황금갑옷 1단계 · 건틀릿 & 각반' : tier === 2 ? '황금갑옷 2단계 · 황금 흉갑' : '황금갑옷 3단계 · 완전체';
}

function statLine(m: DuelModel) {
  return `격파 ${m.phase === 'win' ? STAGES.length : m.stageIndex}/${STAGES.length} · 맨몸 피격 ${m.stats.naked}회 · 저스트 패기 ${m.stats.just}회 · 도발 ${m.stats.taunts}회 · 러시 ${m.stats.rushes}회 · 기모찌 ${m.stats.kimochiEarned}`;
}

export default function Duel() {
  const [sound] = useState(() => new DuelSound());
  const [m] = useState(() => new DuelModel(sound.play));
  const [, frame] = useState(0);
  const [muted, mute] = useState(false);
  const [shopTab, setShopTab] = useState<ShopTab>(() => (new URLSearchParams(location.search).get('tab') === 'vip' ? 'vip' : 'armor'));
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
  /** 터치/마우스로 패기 버튼을 누르고 있는지 (키보드 방어와 별개) */
  const guardHeld = useRef(false);
  /** 키보드 이벤트는 한 번만 등록돼야 해서, 지금 열린 상점 탭은 ref로 넘긴다 (DKR-01) */
  const shopTabRef = useRef(shopTab);
  shopTabRef.current = shopTab;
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
    const vip = params.get('vip');
    if (vip) {
      for (const id of vip.split(',')) if (id && ITEM_MAP[id]) m.owned[id] = 1;
    }
    if (params.has('shop')) {
      m.phase = 'shop';
      m.shopsOpened = Math.max(1, m.shopsOpened);
      m.offers = m.rollOffers(3);
      m.inputLockUntil = -1;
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
    // 키보드 방어 키가 아직 눌려 있으면 그쪽이 방어를 이어 간다 (DKR-02)
    if (m.guardKeys.size > 0) {
      rerender();
      return;
    }
    m.releaseGuard();
    rerender();
  };

  const rushTap = () => {
    sound.unlock();
    if (m.rushing) m.mash();
    else m.startRush();
    guardHeld.current = false;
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
  const buyArmor = () => {
    sound.unlock();
    m.buyArmor();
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
      applyDebug();
      rerender();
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
        if (m.phase === 'shop' && phase !== 'shop') {
          // 상점이 열리면 아직 다음 단계 갑옷이 남아 있으면 [황금갑옷] 탭부터 보여준다
          setShopTab(m.armorTier < 3 ? 'armor' : 'vip');
        }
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
        // 상점에서는 Space 를 완전히 막는다 — 패기 연타가 상점을 스킵하지 못하게.
        if (e.code === 'Space') {
          e.preventDefault();
          return;
        }
        if (m.inputLocked) return;
        // 구매(1·2·3)·리롤(R)은 VIP 탭에서만, Enter 는 두 탭 모두 (DKR-01)
        const hotkey = shopHotkey(e.code, shopTabRef.current);
        if (!hotkey) return;
        e.preventDefault();
        runShopHotkey(m, hotkey);
        rerender();
        return;
      }
      if (m.phase === 'win' || m.phase === 'lose') {
        // 승리·패배 화면은 입력 락(0.9초) 뒤 명시적 클릭 또는 Enter 로만 다시 시작한다.
        if (e.code === 'Enter' && !e.repeat && !m.inputLocked) {
          e.preventDefault();
          startRun();
        }
        return;
      }
      if (e.code === 'KeyT') {
        e.preventDefault();
        sound.unlock();
        if (m.phase === 'fight') tauntDown();
        return;
      }
      const guardKey = guardKeyOf(e.code);
      const action = e.code === 'Space' || e.code === 'KeyK' || e.code === 'KeyE' || e.code === 'KeyJ';
      if (!action) return;
      e.preventDefault();
      sound.unlock();
      if (m.phase !== 'fight') {
        // 인트로에서만 시작 키 허용 (전투 중 연타로 승리 화면이 새 런으로 넘어가지 않게)
        if (m.phase === 'intro' && !e.repeat) startRun();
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
      if (e.repeat) return;
      // Space·K·J 는 각각 따로 추적해, 하나를 떼도 다른 키가 눌려 있으면 방어가 유지된다 (DKR-02)
      if (guardKey) m.pressGuardKey(guardKey);
    };
    const onUp = (e: KeyboardEvent) => {
      // E(황금도끼 러시)는 방어 키가 아니다 — 떼도 방어 자세를 건드리지 않는다 (DKR-02)
      const guardKey = guardKeyOf(e.code);
      if (!guardKey) return;
      m.releaseGuardKey(guardKey);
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
  const owned = Object.keys(m.owned).filter(id => m.owned[id] > 0 && ITEM_MAP[id]);
  const armorTier = m.armorTier;
  const locked = m.phase === 'shop' && m.inputLocked;
  const nextArmor = m.armorOffer();
  const armorNextDef = nextArmor ? ITEM_MAP[nextArmor.id] : null;

  const armorTab = (
    <ul className="du-armorlist">
      {ARMOR_ITEMS.map(item => {
        const tier = item.armor ?? 0;
        const isOwned = m.has(item.id);
        const isNext = !!nextArmor && nextArmor.id === item.id;
        const canBuy = isNext && m.gold >= item.price && !locked;
        const needPrev = !!item.requires && !m.has(item.requires);
        return (
          <li
            key={item.id}
            className={
              'du-tier du-tier--' + item.tone +
              (isOwned ? ' is-owned' : '') +
              (isNext ? ' is-next' : '') +
              (needPrev ? ' is-locked' : '')
            }
          >
            <span className="du-tier__no">{tier}단계</span>
            <ItemIcon id={item.icon} size={62} className="du-tier__icon" />
            <div className="du-tier__body">
              <b className="du-tier__name">{item.name}</b>
              <span className="du-badge">{item.badge}</span>
              <p className="du-tier__desc">{item.desc}</p>
            </div>
            <div className="du-tier__side">
              {isOwned ? (
                <span className="du-tier__owned">착용 중 ✓</span>
              ) : needPrev ? (
                <span className="du-tier__need">이전 단계 필요</span>
              ) : (
                <>
                  <em className="du-tier__price">{item.price} G</em>
                  <button type="button" disabled={!canBuy} onClick={buyArmor}>
                    {locked ? '준비 중…' : m.gold < item.price ? '골드 부족' : tier === 1 ? '구매' : '강화'}
                  </button>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );

  const vipTab = (
    <ul className="du-offers">
      {m.offers.map((offer: ShopOffer, i) => {
        const item = ITEM_MAP[offer.id];
        if (!item) return null;
        const afford = m.gold >= offer.price && !offer.sold && !locked;
        return (
          <li
            key={offer.id + i}
            className={'du-offer du-offer--' + item.tone + (offer.sold ? ' is-sold' : '') + (afford ? '' : ' is-poor')}
          >
            <div className="du-offer__top">
              <ItemIcon id={item.icon} size={54} className="du-offer__icon" />
              <div className="du-offer__title">
                <b>{item.name}</b>
                <em>{offer.price} G</em>
              </div>
            </div>
            <span className="du-badge">{item.badge}</span>
            <p>{item.desc}</p>
            <button type="button" disabled={!afford} onClick={() => buy(i)}>
              {offer.sold ? '구매 완료' : locked ? '준비 중…' : m.gold < offer.price ? '골드 부족' : `구매 (${i + 1})`}
            </button>
          </li>
        );
      })}
    </ul>
  );

  const shopOverlay = m.phase === 'shop' ? (
    <div className="du-shopcover">
      <div className="du-shop" aria-live="polite">
        <div className="du-shop__head">
          <div>
            <p className="du-kicker">GRAN TESORO SHOP · STAGE {m.stageIndex + 1} CLEAR</p>
            <h2>그란 테소로 상점</h2>
            <p className="du-shop__lead">
              테소로 님이 하사품을 내려주신다. <b className="t-gold">골드</b>로 <b className="t-gold">황금갑옷</b>을 단계별로 강화하고,{' '}
              <b className="t-pink">VIP 상점</b>에서 변태 패시브와 원작 간부 아이템을 사라.
            </p>
          </div>
          <div className="du-wallet">
            <span>보유 골드</span>
            <b>{m.gold}</b>
            <em>{armorLabel(armorTier)}</em>
          </div>
        </div>

        <div className="du-tabs" role="tablist" aria-label="상점 탭">
          <button
            type="button"
            role="tab"
            aria-selected={shopTab === 'armor'}
            className={'du-tab' + (shopTab === 'armor' ? ' is-active' : '')}
            onClick={() => setShopTab('armor')}
          >
            👑 테소로 황금갑옷
            <small>{armorTier} / 3 단계</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={shopTab === 'vip'}
            className={'du-tab' + (shopTab === 'vip' ? ' is-active' : '')}
            onClick={() => setShopTab('vip')}
          >
            🎰 VIP 상점
            <small>간부 능력 · 카지노 아이템</small>
          </button>
        </div>

        {shopTab === 'armor' ? armorTab : vipTab}

        {shopTab === 'armor' && armorNextDef && (
          <p className="du-shop__hint">
            다음 단계: <b className="t-gold">{armorNextDef.name}</b> ({armorNextDef.price} G) — {armorNextDef.badge}
          </p>
        )}

        <div className="du-shop__foot">
          {shopTab === 'vip' ? (
            <button type="button" className="du-ghost" onClick={reroll} disabled={locked || m.gold < m.rerollPrice}>
              리롤 ({m.rerollPrice} G) <small>R</small>
            </button>
          ) : (
            <span className="du-shop__tabnote">황금갑옷은 이 탭에서 단계별로 고정 구매 · 강화</span>
          )}
          <button type="button" className="du-primary" onClick={leave} disabled={locked}>
            다음 스테이지로 <small>{locked ? '입력 잠금…' : 'ENTER'}</small>
          </button>
        </div>
        {locked && <p className="du-shop__note">상점 문이 열리는 중… 연타로 상점을 넘기지 못하도록 {m.inputLockLeft.toFixed(1)}초 입력 잠금.</p>}
        {!locked && (
          <p className="du-shop__note">
            보유: {owned.length === 0 ? '아직 아무것도 없다 — [👑 테소로 황금갑옷] 탭에서 1단계부터 사라.' : owned.map(id => ITEM_MAP[id]?.short ?? id).join(' · ')}
          </p>
        )}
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
                <b className="t-gold">도발</b>로 강공격을 끌어내고, 기모찌가 100%가 되면 무대 중앙에 뜨는{' '}
                <b className="t-gold">황금도끼 러시!</b> 버튼(E)을 눌러라. 스테이지마다 열리는{' '}
                <b className="t-gold">그란 테소로 상점</b>에서 <b className="t-gold">테소로 황금갑옷</b>을 단계별로 강화하라.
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
              <p className="du-card__note">전원 극장판 《ONE PIECE FILM GOLD》 최종결전 블랙레더 복장. 적 체력은 전보다 5배 이상 단단해졌다.</p>
              <button type="button" className="du-primary" onClick={startRun}>
                전투 시작 <small>{KEYS.guard} 패기 · {KEYS.taunt} 도발 · {KEYS.rush} 러시</small>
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
              <button type="button" className="du-primary" onClick={startRun} disabled={m.inputLocked}>
                {m.inputLocked ? '잠시만…' : '처음부터 다시'}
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
              <button type="button" className="du-primary" onClick={startRun} disabled={m.inputLocked}>
                {m.inputLocked ? '잠시만…' : '다시 도전'}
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
                  {armorTier > 0 ? <ItemIcon id={'armor' + armorTier} size={30} /> : '♥'}
                </span>
                <div>
                  <b>다이스</b>
                  <em>{armorLabel(armorTier)}</em>
                </div>
              </div>
              <Bar label="내 체력" value={m.hp} max={m.maxHp} tone="hp" />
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
                <p className="du-empty">맨몸이다. 첫 스테이지 클리어 후 상점 [👑 테소로 황금갑옷] 탭에서 황금갑옷을 사라.</p>
              ) : (
                <ul className="du-items du-items--grid">
                  {owned.map(id => {
                    const item = ITEM_MAP[id];
                    if (!item) return null;
                    const used = id === 'turtle-chip' && m.turtleUsed;
                    return (
                      <li
                        key={id}
                        className={'du-item du-item--' + item.tone + (used ? ' is-used' : '')}
                        title={item.name + ' — ' + item.badge}
                      >
                        <ItemIcon id={item.icon} size={30} />
                        <b>{item.short}</b>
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
                  <kbd>{KEYS.rush}</kbd> 황금도끼 러시 (기모찌 100% · 무대 중앙 버튼)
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
              {online && charged && !m.rushing && (
                <button
                  type="button"
                  className="du-rush-fab"
                  aria-label="황금도끼 러시 발동 (E)"
                  onPointerDown={e => {
                    e.preventDefault();
                    rushTap();
                  }}
                  onContextMenu={e => e.preventDefault()}
                >
                  <AxeIcon size={54} className="du-rush-fab__icon" />
                  <span className="du-rush-fab__text">
                    <b>황금도끼 러시!</b>
                    <small>탭 또는 <kbd>E</kbd></small>
                  </span>
                </button>
              )}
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
                  (m.rushing ? ' is-rapid' : '')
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
                {m.rushing ? '연타!!' : '패기'}
                <small>{m.rushing ? '황금도끼를 미친 듯이 눌러라' : m.guardBroken ? '봉인 중' : '맞는 순간이 승부'}</small>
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
            </div>

            <div className="du-legend" aria-label="판정 안내">
              <span className="du-chip du-chip--pink">맨몸 피격 = 기모찌 폭발</span>
              <span className="du-chip du-chip--blue">패기는 생존기</span>
              <span className="du-chip du-chip--gold">도발 강공격 = 기모찌 2배</span>
              <span className="du-chip du-chip--gold">기모찌 100% → 중앙 황금도끼 버튼(E)</span>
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
                <li>기모찌 100%에서 무대 중앙 황금도끼 러시!(E).</li>
                <li>상점 [황금갑옷] 탭에서 1→2→3단계로 강화한다.</li>
              </ul>
            </div>
          </aside>
        </div>

        {overlay}
        {shopOverlay}
        <footer className="du-footer">
          <span>테소로의 VIP룸 · 밀짚모자 해적단 4인</span>
          <span className="du-footer__stat">{statLine(m)}</span>
        </footer>
      </div>
    </main>
  );
}
