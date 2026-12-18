import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ARMOR_ITEMS,
  DuelModel,
  ITEM_MAP,
  RULES,
  STAGES,
  runShopHotkey,
  shopHotkey,
  type DuelMode,
  type DuelSettings,
  type GuardKey,
  type ShopOffer,
  type ShopTab,
} from './model';
import {
  applyMetaEvent,
  buyUpgrade as buyUpgradeMeta,
  clearMeta,
  loadMeta,
  perksFromMeta,
  resetUpgrades as resetUpgradesMeta,
  saveMeta,
  selectPreviewArmor,
  type MetaState,
  type UpgradeId,
} from './meta';
import { drawDuel, drawFrameDebug, loadDuelArt } from './render';
import { DuelSound } from './sound';
import { AxeIcon, ItemIcon } from './icons';
import Lobby, { SettingsPanel } from './Lobby';
import GuideModal from './GuideModal';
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

function SettingsModal({
  meta,
  onChange,
  onReset,
  onClose,
}: {
  meta: MetaState;
  onChange: (patch: Partial<DuelSettings>) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  return (
    <div className="du-modal" role="dialog" aria-modal="true" aria-label="설정" onClick={onClose}>
      <div className="du-modal__box du-modal__box--settings" onClick={e => e.stopPropagation()}>
        <header className="du-modal__head">
          <div>
            <p className="du-kicker">SETTINGS</p>
            <h2>⚙️ 설정</h2>
          </div>
          <button type="button" className="du-modal__close" onClick={onClose} aria-label="설정 닫기">
            ✕
          </button>
        </header>
        <div className="du-modal__scroll">
          <SettingsPanel meta={meta} onChange={onChange} onReset={onReset} />
        </div>
        <footer className="du-modal__foot">
          <button type="button" className="du-primary" onClick={onClose}>
            닫기
          </button>
        </footer>
      </div>
    </div>
  );
}

export default function Duel() {
  const [sound] = useState(() => new DuelSound());
  const [m] = useState(() => new DuelModel(sound.play));
  const [art] = useState(() => loadDuelArt());
  const [, frame] = useState(0);
  const [meta, setMeta] = useState<MetaState>(() => loadMeta());
  const metaRef = useRef(meta);
  metaRef.current = meta;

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
  const [showGuide, setShowGuide] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [lobbyMode, setLobbyMode] = useState<DuelMode>('normal');
  const lobbyModeRef = useRef(lobbyMode);
  lobbyModeRef.current = lobbyMode;

  const canvas = useRef<HTMLCanvasElement>(null);
  /** 터치/마우스로 패기 버튼을 누르고 있는지 (키보드 방어와 별개) */
  const guardHeld = useRef(false);
  /** 키보드 이벤트는 한 번만 등록돼야 해서, 지금 열린 상점 탭은 ref로 넘긴다 (DKR-01) */
  const shopTabRef = useRef(shopTab);
  shopTabRef.current = shopTab;
  const guideOpenRef = useRef(false);
  guideOpenRef.current = showGuide;
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = showSettings;
  const reduced = useRef(false);
  const debugSlow = useRef(1);
  const rerender = () => frame(v => v + 1);

  const pushMeta = (next: MetaState) => {
    if (next === metaRef.current) return;
    metaRef.current = next;
    saveMeta(next);
    setMeta(next);
  };

  // ── 모델 → 메타 이벤트 연결 (칩 획득·도감 해금·최고 기록 갱신) ──
  useEffect(() => {
    m.onMetaEvent = ev => {
      pushMeta(applyMetaEvent(metaRef.current, ev));
    };
    return () => {
      m.onMetaEvent = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);

  // ── 메타 변경 → 모델 보너스·설정, 사운드 음량에 즉시 반영 ──
  useEffect(() => {
    m.setPerks(perksFromMeta(meta));
    m.setSettings(meta.settings);
    sound.setVolumes(meta.settings.sfxVolume, meta.settings.voiceVolume);
  }, [meta, m, sound]);

  // 언마운트 때만 오디오 정리
  useEffect(() => () => sound.close(), [sound]);

  const applyDebug = () => {
    const params = new URLSearchParams(location.search);
    if (!params.has('debug')) return;
    const stage = Number(params.get('stage'));
    if (Number.isFinite(stage) && stage > 1) m.startAt(Math.min(STAGES.length - 1, stage - 1));
    const kimochi = Number(params.get('kimochi'));
    if (Number.isFinite(kimochi) && kimochi > 0) m.kimochi = Math.min(RULES.maxKimochi, kimochi);
    const hp = Number(params.get('enemyhp'));
    if (Number.isFinite(hp) && hp > 0) m.enemyHp = Math.min(m.enemyMaxHp, hp);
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

  // 검증용 딥링크(?debug=1&shop=1 / &stage=4 등) — 로드 직후 바로 해당 상태로 들어간다
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('debug')) return;
    const hasStateParam = ['shop', 'stage', 'gold', 'kimochi', 'enemyhp', 'armor', 'vip'].some(k => params.has(k));
    if (!hasStateParam) return;
    // stage 파라미터는 startAt 으로 전투를 바로 연다
    if (params.has('stage')) {
      const stage = Number(params.get('stage'));
      m.startAt(Math.min(STAGES.length - 1, Math.max(0, (Number.isFinite(stage) ? stage : 1) - 1)));
    }
    applyDebug();
    rerender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRun = () => {
    const mode: DuelMode =
      m.phase === 'intro' ? (lobbyModeRef.current === 'endless' && metaRef.current.cleared ? 'endless' : 'normal') : m.mode;
    sound.unlock();
    guardHeld.current = false;
    m.setPerks(perksFromMeta(metaRef.current));
    m.setSettings(metaRef.current.settings);
    m.start(mode);
    applyDebug();
    rerender();
  };
  const goLobby = () => {
    sound.unlock();
    guardHeld.current = false;
    m.resetRun(0);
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

  const openGuide = () => {
    if (m.phase === 'fight') {
      m.pause();
      rerender();
    }
    setShowGuide(true);
  };
  const openSettingsModal = () => {
    if (m.phase === 'fight') {
      m.pause();
      rerender();
    }
    setShowSettings(true);
  };

  const buyUpgrade = (id: UpgradeId) => {
    sound.unlock();
    sound.play('ui');
    pushMeta(buyUpgradeMeta(metaRef.current, id));
  };
  const resetUpgrades = () => {
    sound.unlock();
    sound.play('ui');
    pushMeta(resetUpgradesMeta(metaRef.current));
  };
  const chooseArmor = (tier: number) => {
    sound.unlock();
    sound.play('ui');
    pushMeta(selectPreviewArmor(metaRef.current, tier));
  };
  const changeSettings = (patch: Partial<DuelSettings>) => {
    pushMeta({
      ...metaRef.current,
      settings: { ...metaRef.current.settings, ...patch },
    });
  };
  const resetSaveData = () => {
    const next = clearMeta();
    metaRef.current = next;
    setMeta(next);
    setLobbyMode('normal');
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

  const inLobby = m.phase === 'intro';

  // 전투 캔버스 루프 (로비에서는 로비 쇼케이스 캔버스가 따로 돈다)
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
        media.removeEventListener('change', setReduced);
      };
    }
    if (inLobby) {
      media.removeEventListener('change', setReduced);
      return;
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, art, inLobby]);

  useEffect(() => {
    if (new URLSearchParams(location.search).has('debug')) {
      Object.assign(window, { __duel: m });
    }
    const onKey = (e: KeyboardEvent) => {
      // 가이드 모달이 ESC 를 먼저 잡아 닫은 경우 등 — 이미 처리된 키는 무시한다
      if (e.defaultPrevented) return;
      if (e.code === 'Escape' && !e.repeat) {
        if (guideOpenRef.current) {
          e.preventDefault();
          setShowGuide(false);
          return;
        }
        if (settingsOpenRef.current) {
          e.preventDefault();
          setShowSettings(false);
          return;
        }
        if (m.phase === 'fight' || m.phase === 'paused') togglePause();
        return;
      }
      if (guideOpenRef.current || settingsOpenRef.current) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (m.phase === 'intro') {
        if (e.code === 'Enter' && !e.repeat) {
          e.preventDefault();
          startRun();
          return;
        }
      }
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

  if (framesMode) {
    return (
      <main className="duel duel--frames">
        <canvas ref={canvas} className="du-frames" aria-label="스프라이트 시트 프레임 검증" />
      </main>
    );
  }

  // ── 풀스크린 로비 (phase === 'intro') ──
  if (inLobby) {
    return (
      <>
        <Lobby
          meta={meta}
          art={art}
          mode={lobbyMode}
          onSelectMode={setLobbyMode}
          onStart={startRun}
          onBuyUpgrade={buyUpgrade}
          onResetUpgrades={resetUpgrades}
          onSelectPreviewArmor={chooseArmor}
          onSettingsChange={changeSettings}
          onResetMeta={resetSaveData}
          onOpenGuide={openGuide}
          onUi={() => {
            sound.unlock();
            sound.play('ui');
          }}
        />
        {showGuide && <GuideModal onClose={() => setShowGuide(false)} />}
      </>
    );
  }

  const hint = m.hint();
  const online = m.phase === 'fight';
  const charged = m.kimochi >= RULES.maxKimochi;
  const stage = m.stage;
  const enemyMax = m.enemyMaxHp;
  const enemyPct = Math.max(0, Math.min(100, (m.enemyHp / enemyMax) * 100));
  const attackName = m.activeAttack?.def.name ?? (m.rushing ? '황금도끼 러시' : '다음 공격 대기');
  const tauntReady = m.time >= m.tauntCooldownUntil;
  const owned = Object.keys(m.owned).filter(id => m.owned[id] > 0 && ITEM_MAP[id]);
  const armorTier = m.armorTier;
  const locked = m.phase === 'shop' && m.inputLocked;
  const nextArmor = m.armorOffer();
  const armorNextDef = nextArmor ? ITEM_MAP[nextArmor.id] : null;
  const stageBadge =
    m.mode === 'endless' ? `무한 ${m.cycle + 1}바퀴 · ${m.stageIndex + 1}/${STAGES.length}` : `STAGE ${m.stageIndex + 1}/${STAGES.length}`;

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
            <p className="du-kicker">GRAN TESORO SHOP · STAGE {m.stageNumber} CLEAR</p>
            <h2>그란 테소로 상점</h2>
            <p className="du-shop__lead">
              골드로 <b className="t-gold">황금갑옷</b>을 강화하고 <b className="t-pink">VIP 아이템</b>을 사라.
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
          ) : null}
          <button type="button" className="du-primary" onClick={leave} disabled={locked}>
            다음 스테이지로 <small>{locked ? '입력 잠금…' : 'ENTER'}</small>
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const overlay =
    m.phase !== 'fight' && m.phase !== 'shop' ? (
      <div className="du-cover">
        <div className="du-card" aria-live="polite">
          {m.phase === 'win' && (
            <>
              <p className="du-kicker">ALL CLEAR · {STAGES.length} / {STAGES.length}</p>
              <h2>해적단 전원 격파!</h2>
              <p>
                프랑키 · 상디 · 조로 · 루피를 모두 눕혔다. 다이스의 접대는 여기서 끝난다.
                {armorTier > 0 ? ' 테소로 님의 황금갑옷도 끝까지 빛났다.' : ' 맨몸으로 전부 받아냈다 — 진성 변태다.'}
              </p>
              <p className="du-card__stat">{statLine(m)}</p>
              <p className="du-card__chips">
                이번 런 획득 🪙 테소로 칩 <b>+{m.chipsEarned}</b>
              </p>
              <div className="du-card__actions">
                <button type="button" className="du-primary" onClick={startRun} disabled={m.inputLocked}>
                  {m.inputLocked ? '잠시만…' : '다시 도전'}
                </button>
                <button type="button" className="du-ghost" onClick={goLobby} disabled={m.inputLocked}>
                  로비로
                </button>
              </div>
            </>
          )}
          {m.phase === 'lose' && (
            <>
              <p className="du-kicker">K.O. · STAGE {m.stageNumber} / {STAGES.length}</p>
              <h2>다이스 KO</h2>
              <p>
                {stage.name}({stage.title})에게 쓰러졌다. 죽을 것 같을 때만 패기, 나머지는 맨몸으로 맞아 기모찌를 모아라.
              </p>
              <p className="du-card__stat">{statLine(m)}</p>
              <p className="du-card__chips">
                이번 런 획득 🪙 테소로 칩 <b>+{m.chipsEarned}</b>
              </p>
              <div className="du-card__actions">
                <button type="button" className="du-primary" onClick={startRun} disabled={m.inputLocked}>
                  {m.inputLocked ? '잠시만…' : '다시 도전'}
                </button>
                <button type="button" className="du-ghost" onClick={goLobby} disabled={m.inputLocked}>
                  로비로
                </button>
              </div>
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
    <main className={'duel duel--battle' + (touch ? ' duel--touch' : '') + (phone ? ' duel--phone' : '')}>
      <div className="duel__shell">
        <header className="du-head">
          <div className="du-head__brand">
            <h1>
              기모찌 다이스
              <small className="du-stage-no">{stageBadge}</small>
            </h1>
          </div>
          <div className="du-head__wallet" aria-label="보유 골드">
            <span>GOLD</span>
            <b>{m.gold}</b>
            <i className={armorTier > 0 ? 'is-armored' : ''}>{armorTier > 0 ? '🛡 ' + armorLabel(armorTier) : '맨몸'}</i>
          </div>
          <div className="du-head__tools">
            <button type="button" onClick={openGuide}>
              ? 가이드
            </button>
            <button type="button" aria-label="설정" onClick={openSettingsModal}>
              ⚙️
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

            {owned.length > 0 && (
              <div className="du-panel du-panel--items" aria-label="보유 아이템">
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
              </div>
            )}
          </aside>

          <section className="du-main">
            <div className="du-boss" aria-label="상대 상태" style={{ '--accent': stage.accent } as Vars}>
              <div className="du-boss__name">
                <span className="du-boss__tag">밀짚모자 {m.stageNumber}</span>
                <b>{stage.name}</b>
                <em>{stage.title}</em>
                <span className="du-boss__hp">
                  {m.enemyHp}
                  <small>/{enemyMax}</small>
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

            <div className={'du-call du-call--' + hint.tone + (hint.text ? '' : ' is-empty')} aria-live="polite">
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
                <small>{m.rushing ? '황금도끼 연타' : m.guardBroken ? '봉인 중' : '맞는 순간이 승부'}</small>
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
                <small>{tauntReady ? '강공격 유도' : '쿨다운 ' + Math.max(0, m.tauntCooldownUntil - m.time).toFixed(1) + 's'}</small>
              </button>
            </div>
          </section>
        </div>

        {overlay}
        {shopOverlay}
      </div>
      {showGuide && <GuideModal onClose={() => setShowGuide(false)} />}
      {showSettings && (
        <SettingsModal
          meta={meta}
          onChange={changeSettings}
          onReset={resetSaveData}
          onClose={() => setShowSettings(false)}
        />
      )}
    </main>
  );
}
