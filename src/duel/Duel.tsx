import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ARMOR_PARTS,
  ARMOR_PART_IDS,
  ARMOR_PART_MAP,
  BESTIARY,
  DuelModel,
  ITEM_MAP,
  RAID,
  RULES,
  runShopHotkey,
  shopHotkey,
  type ArmorPartId,
  type DuelMode,
  type DuelSettings,
  type GuardKey,
  type ShopOffer,
  type ShopTab,
} from './model';
import {
  applyMetaEvent,
  armorPartUpgradeCost,
  buyUpgrade as buyUpgradeMeta,
  clearMeta,
  drawArmorPart,
  equipPart,
  isPartEquipped,
  loadMeta,
  perksFromMeta,
  resetUpgrades as resetUpgradesMeta,
  saveMeta,
  toggleEquippedPart,
  type MetaState,
  type UpgradeId,
} from './meta';
import { drawDuel, drawFrameDebug, loadDuelArt } from './render';
import { DuelSound } from './sound';
import { AxeIcon, FistIcon, ItemIcon } from './icons';
import Lobby, { SettingsPanel, type LobbyTab } from './Lobby';
import GuideModal from './GuideModal';
import DevPanel from './DevPanel';
import { canDispatchLobbyStart, hasOpenDialog } from './input';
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

/** 키 코드 → 방어 키. Space·K·J 만 방어이고 E(필살기 러시)는 방어 키가 아니다 (DKR-02) */
function guardKeyOf(code: string): GuardKey | null {
  if (code === 'Space') return 'space';
  if (code === 'KeyK') return 'k';
  if (code === 'KeyJ') return 'j';
  return null;
}

function armorLabel(parts: ArmorPartId[] | readonly ArmorPartId[]): string {
  if (parts.length === 0) return '맨몸 (기본 복장)';
  if (parts.length >= ARMOR_PARTS.length) return '완전한 황금갑옷';
  return '황금갑옷 ' + parts.length + '부위 · ' + parts.map(id => ARMOR_PART_MAP[id]?.name ?? '').join(' + ');
}

function statLine(m: DuelModel) {
  return `격파 ${m.mode === 'endless' ? m.runDefeats : (m.phase === 'win' ? m.lineup.length : m.stageIndex) + '/' + m.lineup.length} · 맨몸 피격 ${m.stats.naked}회 · 저스트 패기 ${m.stats.just}회 · 도발 ${m.stats.taunts}회 · 필살기 ${m.stats.rushes}회 · 기모찌 ${m.stats.kimochiEarned}`;
}

function SettingsModal({
  meta,
  onChange,
  onReset,
  onPreview,
  onClose,
}: {
  meta: MetaState;
  onChange: (patch: Partial<DuelSettings>) => void;
  onReset: () => void;
  onPreview: (kind: 'sfx' | 'voice') => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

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
          <SettingsPanel meta={meta} onChange={onChange} onReset={onReset} onPreview={onPreview} />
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

type GachaState = {
  stage: 'ready' | 'result';
  partId: ArmorPartId | null;
  duplicate: boolean;
  goldReward: number;
};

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
  const [showDev, setShowDev] = useState(() => new URLSearchParams(location.search).has('dev'));
  const [gacha, setGacha] = useState<GachaState | null>(null);
  const [gachaDone, setGachaDone] = useState(false);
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
  const devOpenRef = useRef(false);
  devOpenRef.current = showDev;
  const gachaRef = useRef<GachaState | null>(null);
  gachaRef.current = gacha;
  /** 로비 활성 탭 — '게임 시작' 탭이 아닐 때는 글로벌 Enter 시작을 막는다 (DKR-08) */
  const lobbyTabRef = useRef<LobbyTab>('sortie');
  const reduced = useRef(false);
  const debugSlow = useRef(1);
  const rerender = () => frame(v => v + 1);

  const pushMeta = (next: MetaState) => {
    if (next === metaRef.current) return;
    metaRef.current = next;
    saveMeta(next);
    setMeta(next);
  };

  // ── 모델 → 메타 이벤트 연결 (골드 획득·도감 해금·최고 기록 갱신) ──
  useEffect(() => {
    m.onMetaEvent = ev => {
      pushMeta(applyMetaEvent(metaRef.current, ev));
    };
    return () => {
      m.onMetaEvent = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);

  // ── 메타 변경 → 모델 보너스·장착 갑옷·설정, 사운드 음량에 즉시 반영 ──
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
    const kimochi = Number(params.get('kimochi'));
    if (Number.isFinite(kimochi) && kimochi > 0) m.kimochi = Math.min(RULES.maxKimochi, kimochi);
    const hp = Number(params.get('enemyhp'));
    if (Number.isFinite(hp) && hp > 0) m.enemyHp = Math.min(m.enemyMaxHp, hp);
    const gold = Number(params.get('gold'));
    if (Number.isFinite(gold) && gold > 0) m.gold = gold;
    if (params.has('armor')) {
      // ?armor=1..4 → 앞에서부터 N부위 장착 (검증용)
      const n = Math.max(0, Math.min(4, Number(params.get('armor')) || 0));
      m.setPerks({ armorParts: ARMOR_PART_IDS.slice(0, n) });
      if (n > 0) m.hp = Math.min(m.maxHp, m.hp + 0);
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
    if (params.get('bestiary') === 'all') {
      // 검증용: 도감의 모든 적(해적단 4인 + 외해 선장 6인)을 만남·격파로 채운다
      const all = BESTIARY.map(s => s.id);
      pushMeta({
        ...metaRef.current,
        cleared: true,
        collection: {
          ...metaRef.current.collection,
          metEnemies: all,
          defeatedEnemies: all,
        },
      });
    }
  };

  // 검증용 딥링크(?debug=1&shop=1 / &stage=4 등) — 로드 직후 바로 해당 상태로 들어간다
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('debug')) return;
    const hasStateParam = ['shop', 'stage', 'gold', 'kimochi', 'enemyhp', 'armor', 'vip', 'mode', 'bestiary'].some(k => params.has(k));
    if (!hasStateParam) return;
    // stage 파라미터는 startAt으로 전투를 바로 연다 (?mode=raid면 외해 원정)
    const raid = params.get('mode') === 'raid';
    if (params.has('stage') || raid) {
      const stage = Number(params.get('stage'));
      const max = (raid ? RAID.length : m.lineup.length) - 1;
      m.startAt(Math.min(max, Math.max(0, (Number.isFinite(stage) ? stage : 1) - 1)), raid ? 'raid' : 'normal');
    }
    applyDebug();
    rerender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startRun = () => {
    const requested = lobbyModeRef.current;
    const mode: DuelMode =
      m.phase === 'intro' ? (requested === 'endless' && !metaRef.current.cleared ? 'normal' : requested) : m.mode;
    sound.unlock();
    guardHeld.current = false;
    setGacha(null);
    setGachaDone(false);
    m.setPerks(perksFromMeta(metaRef.current));
    m.setSettings(metaRef.current.settings);
    m.start(mode);
    applyDebug();
    rerender();
  };
  const goLobby = () => {
    sound.unlock();
    guardHeld.current = false;
    setGacha(null);
    setGachaDone(false);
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
  const togglePart = (id: ArmorPartId) => {
    sound.unlock();
    sound.play('ui');
    const next = toggleEquippedPart(metaRef.current, id);
    if (next === metaRef.current) return;
    pushMeta(next);
    m.setPerks(perksFromMeta(next));
    rerender();
  };
  const changeSettings = (patch: Partial<DuelSettings>) => {
    const next = {
      ...metaRef.current,
      settings: { ...metaRef.current.settings, ...patch },
    };
    pushMeta(next);
  };
  const previewSound = (kind: 'sfx' | 'voice') => {
    sound.unlock();
    if (kind === 'voice') sound.previewVoice();
    else sound.previewSfx();
  };
  const resetSaveData = () => {
    const next = clearMeta();
    metaRef.current = next;
    setMeta(next);
    setLobbyMode('normal');
    setGacha(null);
    setGachaDone(false);
    m.setPerks(perksFromMeta(next));
  };

  // ── 골드 뽑기 (일반·외해 완주) ──
  const openGachaModal = () => {
    sound.unlock();
    setGacha({ stage: 'ready', partId: null, duplicate: false, goldReward: 0 });
  };
  const drawGacha = () => {
    sound.unlock();
    sound.play('armor');
    const res = drawArmorPart(metaRef.current, Math.random);
    pushMeta(res.meta);
    setGachaDone(true);
    setGacha({ stage: 'result', partId: res.partId, duplicate: res.duplicate, goldReward: res.goldReward });
  };
  const equipFromGacha = (id: ArmorPartId) => {
    sound.unlock();
    sound.play('armor');
    const next = equipPart(metaRef.current, id);
    pushMeta(next);
    m.setPerks(perksFromMeta(next));
    rerender();
  };

  // ── DEV 핸들러 ──
  const devStage = (index: number) => {
    sound.unlock();
    guardHeld.current = false;
    setGacha(null);
    setGachaDone(false);
    m.startAt(index);
    setShowDev(false);
    rerender();
  };
  const devShop = () => {
    sound.unlock();
    guardHeld.current = false;
    setGacha(null);
    m.devOpenShop(0);
    setShopTab('armor');
    setShowDev(false);
    rerender();
  };
  const devWin = () => {
    sound.unlock();
    guardHeld.current = false;
    m.devJumpWin();
    setGachaDone(false);
    setGacha({ stage: 'ready', partId: null, duplicate: false, goldReward: 0 });
    setShowDev(false);
    rerender();
  };
  const devLose = () => {
    sound.unlock();
    guardHeld.current = false;
    setGacha(null);
    m.devJumpLose();
    setShowDev(false);
    rerender();
  };
  const devGacha = () => {
    sound.unlock();
    if (m.phase !== 'win') {
      m.devJumpWin();
    }
    setGachaDone(false);
    setGacha({ stage: 'ready', partId: null, duplicate: false, goldReward: 0 });
    setShowDev(false);
    rerender();
  };
  const devLobby = () => {
    goLobby();
    setShowDev(false);
  };
  const devMeta = (next: MetaState) => {
    pushMeta(next);
    m.setPerks(perksFromMeta(metaRef.current));
    rerender();
  };
  const devResetSave = () => {
    resetSaveData();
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
  const upgradePart = (id: ArmorPartId) => {
    sound.unlock();
    m.upgradePart(id);
    rerender();
  };
  const togglePartInShop = (id: ArmorPartId) => {
    sound.unlock();
    sound.play('ui');
    const next = toggleEquippedPart(metaRef.current, id);
    if (next === metaRef.current) return;
    pushMeta(next);
    m.setPerks(perksFromMeta(next));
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
    let wide = 860;
    let high = 440;
    const resize = () => {
      const rect = el.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 2);
      high = Math.max(1, Math.round(rect.height * dpr));
      wide = Math.max(1, Math.round(rect.width * dpr));
      el.width = wide;
      el.height = high;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    let prevPhase = m.phase;
    const tick = (ms: number) => {
      m.step((last ? (ms - last) / 1000 : 0) / debugSlow.current);
      last = ms;
      drawDuel(c, m, art, wide, high, reduced.current);
      if (ms - shown > 30 || phase !== m.phase) {
        shown = ms;
        if (m.phase === 'shop' && phase !== 'shop') {
          // 상점이 열리면 [👑 황금갑옷] 탭을 먼저 보여준다
          setShopTab('armor');
        }
        if (m.phase === 'win' && prevPhase !== 'win') {
          // 일반·외해 완주 → 🎁 테소로 황금갑옷 뽑기 모달
          setGacha({ stage: 'ready', partId: null, duplicate: false, goldReward: 0 });
          setGachaDone(false);
        }
        prevPhase = m.phase;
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
    if (new URLSearchParams(location.search).has('debug') || new URLSearchParams(location.search).has('dev')) {
      Object.assign(window, { __duel: m });
    }
    const onKey = (e: KeyboardEvent) => {
      // 가이드 모달이 ESC 를 먼저 잡아 닫은 경우 등 — 이미 처리된 키는 무시한다
      if (e.defaultPrevented) return;
      if (devOpenRef.current) return;
      if (gachaRef.current) {
        if (e.code === 'Escape' && gachaRef.current.stage === 'result') {
          e.preventDefault();
          setGacha(null);
        }
        return;
      }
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
      // DKR-07: 도감 등 어떤 모달이라도 열려 있으면 글로벌 단축키를 막는다 (Esc·닫기로만 빠져나온다)
      if (hasOpenDialog(document)) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (m.phase === 'intro') {
        // DKR-07/08: 모달·버튼 포커스·다른 탭에서는 글로벌 시작 키가 동작하지 않는다.
        // 포커스된 버튼은 브라우저 기본 Enter/Space 동작(클릭)에 맡긴다.
        const canStart = canDispatchLobbyStart({
          phase: m.phase,
          tab: lobbyTabRef.current,
          target: e.target,
          dialogOpen: hasOpenDialog(document),
          repeat: e.repeat,
        });
        if (e.code === 'Enter') {
          if (canStart) {
            e.preventDefault();
            startRun();
          }
          return;
        }
        if (e.code === 'Space' || e.code === 'KeyK' || e.code === 'KeyE' || e.code === 'KeyJ') {
          if (canStart) {
            e.preventDefault();
            sound.unlock();
            startRun();
          }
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
      if (m.phase !== 'fight') return;
      // DKR-06: 키보드 자동 반복(e.repeat)은 직접 연타가 아니므로 러시 연타·필살기·방어 어디에도 인정하지 않는다
      if (e.repeat) return;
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
      // Space·K·J 는 각각 따로 추적해, 하나를 떼도 다른 키가 눌려 있으면 방어가 유지된다 (DKR-02)
      if (guardKey) m.pressGuardKey(guardKey);
    };
    const onUp = (e: KeyboardEvent) => {
      // E(필살기 러시)는 방어 키가 아니다 — 떼도 방어 자세를 건드리지 않는다 (DKR-02)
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

  const devOverlay = showDev ? (
    <DevPanel
      meta={meta}
      model={m}
      sound={sound}
      onMeta={devMeta}
      onRerender={rerender}
      onStage={devStage}
      onShop={devShop}
      onWin={devWin}
      onLose={devLose}
      onGacha={devGacha}
      onLobby={devLobby}
      onResetSave={devResetSave}
      onClose={() => setShowDev(false)}
    />
  ) : null;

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
          onTogglePart={togglePart}
          onTabChange={tab => {
            lobbyTabRef.current = tab;
          }}
          onOpenGuide={openGuide}
          onOpenSettings={openSettingsModal}
          onOpenDev={() => {
            sound.unlock();
            setShowDev(true);
          }}
          onUi={() => {
            sound.unlock();
            sound.play('ui');
          }}
        />
        {showGuide && <GuideModal onClose={() => setShowGuide(false)} />}
        {showSettings && (
          <SettingsModal
            meta={meta}
            onChange={changeSettings}
            onReset={resetSaveData}
            onPreview={previewSound}
            onClose={() => setShowSettings(false)}
          />
        )}
        {devOverlay}
      </>
    );
  }

  const hint = m.hint();
  const online = m.phase === 'fight';
  const charged = m.kimochi >= RULES.maxKimochi;
  const stage = m.stage;
  const enemyMax = m.enemyMaxHp;
  const enemyPct = Math.max(0, Math.min(100, (m.enemyHp / enemyMax) * 100));
  const nextHit = m.nextHit();
  const goldenAxe = m.hasGoldenAxe;
  const attackName = m.activeAttack?.def.name ?? (m.rushing ? (m.rushStyle === 'axe' ? '황금도끼 러시' : '아이언 피스트 러시') : '대기 중');
  const tauntReady = m.time >= m.tauntCooldownUntil;
  const owned = Object.keys(m.owned).filter(id => m.owned[id] > 0 && ITEM_MAP[id]);
  const locked = m.phase === 'shop' && m.inputLocked;
  const stageBadge =
    m.mode === 'endless'
      ? `무한 ${m.cycle + 1}바퀴 · ${m.stageIndex + 1}/${m.lineup.length}`
      : (m.mode === 'raid' ? '외해 ' : 'STAGE ') + `${m.stageIndex + 1}/${m.lineup.length}`;

  const armorTab = (
    <ul className="du-armorlist">
      {ARMOR_PARTS.map(part => {
        const unlocked = meta.collection.armorParts.includes(part.id);
        const equipped = m.hasPart(part.id);
        const level = m.partLevels[part.id] ?? 1;
        const cost = armorPartUpgradeCost(part.id, level);
        const maxed = level >= RULES.armorPartMaxLevel;
        // DKR-09: 미착용 부위는 강화할 수 없다 — 버튼을 비활성화하고 안내 문구를 보여준다
        const canUpgrade = unlocked && equipped && !locked && cost !== null && m.gold >= cost;
        return (
          <li
            key={part.id}
            className={
              'du-tier du-tier--gold' +
              (unlocked ? ' is-owned' : ' is-locked') +
              (equipped ? ' is-equipped' : '')
            }
          >
            <span className="du-tier__no">{part.slot}</span>
            <ItemIcon id={part.icon} size={62} className="du-tier__icon" />
            <div className="du-tier__body">
              <b className="du-tier__name">{unlocked ? part.name : '??? (미해금)'}</b>
              <span className="du-badge">{part.badge}</span>
              <p className="du-tier__desc">
                {unlocked ? part.desc : '일반 또는 외해 모드를 클리어하고 🎁 테소로 황금갑옷 뽑기에서 이 부위를 해금한다.'}
              </p>
            </div>
            <div className="du-tier__side">
              {!unlocked ? (
                <span className="du-tier__need">🔒 뽑기로 해금</span>
              ) : (
                <>
                  <span className="du-tier__owned">{equipped ? '착용 중 ✓' : '미장착'} · Lv.{level}</span>
                  <button type="button" onClick={() => togglePartInShop(part.id)}>
                    {equipped ? '해제' : '착용'}
                  </button>
                  {maxed ? (
                    <span className="du-tier__need">강화 MAX</span>
                  ) : !equipped ? (
                    <button type="button" disabled title="착용 후 강화 가능">
                      착용 후 강화 가능
                    </button>
                  ) : (
                    <button type="button" disabled={!canUpgrade} onClick={() => upgradePart(part.id)}>
                      {locked ? '준비 중…' : m.gold < (cost ?? 0) ? '골드 부족' : `강화 ${cost} G`}
                    </button>
                  )}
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
              골드로 <b className="t-gold">황금갑옷 부위</b>를 강화·착용하고 <b className="t-pink">VIP 아이템</b>을 사라.
            </p>
          </div>
          <div className="du-wallet">
            <span>보유 골드 (GOLD)</span>
            <b>{m.gold} G</b>
            <em>{armorLabel(m.equippedParts)}</em>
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
            <small>{m.equippedParts.length} / 4 부위</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={shopTab === 'vip'}
            className={'du-tab' + (shopTab === 'vip' ? ' is-active' : '')}
            onClick={() => setShopTab('vip')}
          >
            🎰 VIP 상점
            <small>{m.offers.some(o => o.id === 'golden-axe' && !o.sold) ? '황금도끼 · 20G' : '간부 능력 · 카지노 아이템'}</small>
          </button>
        </div>

        {shopTab === 'armor' ? armorTab : vipTab}

        {shopTab === 'armor' && (
          <p className="du-shop__hint">
            해금한 부위는 <b className="t-gold">착용·해제</b>가 로비 인벤토리와 연동된다. 강화는 이번 런에서만 유효(최대 Lv.{RULES.armorPartMaxLevel}).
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
              <p className="du-kicker">ALL CLEAR · {m.lineup.length} / {m.lineup.length}</p>
              <h2>{m.mode === 'raid' ? '외해 원정 완료!' : '해적단 전원 격파!'}</h2>
              <p>
                {m.mode === 'raid' ? '외해의 선장 6명을 격파했다.' : '프랑키 · 상디 · 조로 · 루피를 모두 눕혔다.'} 다이스의 접대는 여기서 끝난다.
                {m.armored ? ' 테소로 님의 황금갑옷도 끝까지 빛났다.' : ' 맨몸으로 전부 받아냈다 — 진성 변태다.'}
              </p>
              <p className="du-card__stat">{statLine(m)}</p>
              <p className="du-card__chips">
                이번 런 획득 🪙 골드 <b>+{m.goldEarned} G</b>
              </p>
              {!gachaDone ? (
                <button type="button" className="du-card__gacha" onClick={openGachaModal} disabled={m.inputLocked}>
                  🎁 테소로 황금갑옷 뽑기
                </button>
              ) : (
                <p className="du-card__gacha-done">🎁 테소로 황금갑옷 뽑기 완료</p>
              )}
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
              <p className="du-kicker">K.O. · STAGE {m.stageNumber}{m.mode !== 'endless' && ' / ' + m.lineup.length}</p>
              <h2>다이스 KO</h2>
              <p>
                {stage.name}({stage.title})에게 쓰러졌다. 죽을 것 같을 때만 패기, 나머지는 맨몸으로 맞아 기모찌를 모아라.
              </p>
              <p className="du-card__stat">{statLine(m)}</p>
              <p className="du-card__chips">
                이번 런 획득 🪙 골드 <b>+{m.goldEarned} G</b>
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

  const gachaOverlay = gacha ? (
    <div
      className="du-gacha"
      role="dialog"
      aria-modal="true"
      aria-label="테소로 황금갑옷 뽑기"
      onClick={() => {
        if (gacha.stage === 'result') setGacha(null);
      }}
    >
      <div className="du-gacha__box" onClick={e => e.stopPropagation()}>
        {gacha.stage === 'ready' ? (
          <>
            <p className="du-kicker">ALL CLEAR REWARD · GRAN TESORO</p>
            <h2>🎁 테소로 황금갑옷 뽑기</h2>
            <p className="du-gacha__lead">모든 상대를 격파했다! 뽑기를 눌러 황금갑옷 4부위 중 하나를 해금하자.</p>
            <ul className="du-gacha__parts">
              {ARMOR_PARTS.map(part => {
                const owned = meta.collection.armorParts.includes(part.id);
                return (
                  <li key={part.id} className={owned ? 'is-owned' : ''}>
                    {owned ? <ItemIcon id={part.icon} size={38} /> : <span aria-hidden="true">?</span>}
                    <b>{part.slot}</b>
                    <em>{owned ? part.name : '미보유'}</em>
                  </li>
                );
              })}
            </ul>
            <button type="button" className="du-gacha__draw" onClick={drawGacha}>
              🎁 뽑기!
            </button>
            <button type="button" className="du-ghost" onClick={() => setGacha(null)}>
              나중에 (승리 화면에서 다시 열기)
            </button>
          </>
        ) : (
          <>
            <p className="du-kicker">{gacha.partId ? 'GET!! · NEW ARMOR PART' : 'DUPLICATE · GOLD BONUS'}</p>
            {gacha.partId ? (
              <div className="du-gacha__result">
                <span className="du-gacha__icon">
                  <ItemIcon id={ARMOR_PART_MAP[gacha.partId].icon} size={96} />
                </span>
                <h2>{ARMOR_PART_MAP[gacha.partId].name} GET!</h2>
                <em>{ARMOR_PART_MAP[gacha.partId].slot} 슬롯</em>
                <p>{ARMOR_PART_MAP[gacha.partId].desc}</p>
                <span className="du-badge">{ARMOR_PART_MAP[gacha.partId].badge}</span>
                {isPartEquipped(meta, gacha.partId) ? (
                  <p className="du-gacha__equipped">장착 중 ✓ — 인벤토리에서 언제든 해제할 수 있다</p>
                ) : (
                  <button type="button" className="du-primary" onClick={() => equipFromGacha(gacha.partId!)}>
                    바로 장착하기
                  </button>
                )}
              </div>
            ) : (
              <div className="du-gacha__result">
                <h2>중복! 골드 보상 +{gacha.goldReward} G</h2>
                <p>이미 4부위를 모두 모았다. 대신 골드가 적립됐다.</p>
              </div>
            )}
            <button type="button" className="du-ghost" onClick={() => setGacha(null)}>
              확인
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
            <b>{m.gold} G</b>
            <i className={m.armored ? 'is-armored' : ''}>{m.armored ? '🛡 ' + armorLabel(m.equippedParts) : '맨몸'}</i>
          </div>
          <div className="du-head__tools">
            <button type="button" onClick={openGuide}>
              가이드
            </button>
            <button type="button" aria-label="설정" onClick={openSettingsModal}>
              ⚙️
            </button>
            <button type="button" onClick={togglePause} disabled={m.phase !== 'fight' && m.phase !== 'paused'}>
              {m.phase === 'paused' ? '계속' : '일시 정지'}
            </button>
          </div>
        </header>

        {/* 전투 HUD — 무대 바로 위 좌: 다이스(체력·패기·기모찌) / 우: 적(이름·체력·다음 공격 예고) */}
        <div className="du-hud" aria-label="전투 HUD">
          <section className="du-hud__card du-hud__card--player">
            <div className="du-hud__name">
              <span className="du-hud__badge">다이스</span>
              <b>DICE</b>
              <em className={m.armored ? 'is-armored' : ''}>
                {goldenAxe ? '🪓 황금도끼' : '👊 아이언 피스트'}
              </em>
            </div>
            <div className="du-hud__bars">
              <Bar label="체력" value={m.hp} max={m.maxHp} tone="hp" />
              <Bar label="무장색 패기" value={m.haki} max={100} tone="guard" note={m.guardBroken ? '봉인!' : undefined} />
              <Bar
                label={
                  charged
                    ? goldenAxe
                      ? '기모찌 MAX! 황금도끼 러시!'
                      : '기모찌 MAX! 아이언 피스트!'
                    : m.rushing
                      ? m.rushStyle === 'axe'
                        ? '황금도끼 러시'
                        : '아이언 피스트 러시'
                      : '기모찌'
                }
                value={m.kimochiDisplay}
                max={RULES.maxKimochi}
                tone="kimochi"
              />
            </div>
            {owned.length > 0 && (
              <ul className="du-items du-items--hud" aria-label="보유 아이템">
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
                      <ItemIcon id={item.icon} size={24} />
                      <b>{item.short}</b>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="du-hud__card du-hud__card--enemy" style={{ '--accent': stage.accent } as Vars}>
            <div className="du-hud__name">
              <span className="du-hud__tag">{stageBadge}</span>
              <b>{stage.name}</b>
              <em>{stage.title}</em>
              <span className="du-hud__hp">
                {m.enemyHp}
                <small>/{enemyMax}</small>
              </span>
            </div>
            <div className="du-bar du-bar--boss">
              <div className="du-bar__track">
                <i style={{ width: enemyPct + '%' }} />
              </div>
            </div>
            <div className="du-hud__next">
              <span className="du-hud__next-label">다음 공격</span>
              <b className={nextHit && nextHit.lead <= RULES.justWindow ? 'is-now' : ''}>{attackName}</b>
              <em className="du-hud__next-time">
                {nextHit
                  ? nextHit.lead <= RULES.justWindow
                    ? '지금!! 패기!'
                    : `${nextHit.lead.toFixed(1)}초 후 · ${nextHit.weight === 'heavy' ? '강' : nextHit.weight === 'mid' ? '중' : '약'}`
                  : m.rushing
                    ? '연타!'
                    : ''}
              </em>
              <span className="du-hud__pips" aria-hidden="true">
                {m.lineup.map((s, i) => (
                  <i key={s.id} className={i < m.stageIndex ? 'is-done' : i === m.stageIndex ? 'is-now' : ''} />
                ))}
              </span>
            </div>
          </section>
        </div>

        <div className={'du-stage' + (m.armored ? ' is-armored' : '')}>
          <canvas ref={canvas} aria-label="와이드 무대 — 다이스와 밀짚모자 해적의 정면 결투" />
          {online && charged && !m.rushing && (
            <button
              type="button"
              className={'du-rush-fab' + (goldenAxe ? '' : ' du-rush-fab--fist')}
              aria-label={goldenAxe ? '황금도끼 러시 발동 (E)' : '아이언 피스트 발동 (E)'}
              onPointerDown={e => {
                e.preventDefault();
                rushTap();
              }}
              onContextMenu={e => e.preventDefault()}
            >
              {goldenAxe ? (
                <AxeIcon size={54} className="du-rush-fab__icon" />
              ) : (
                <FistIcon size={54} className="du-rush-fab__icon" />
              )}
              <span className="du-rush-fab__text">
                <b>{goldenAxe ? '황금도끼 러시!' : '아이언 피스트!'}</b>
                <small>
                  {goldenAxe ? '탭 또는 ' : '주사위 박치기 · '}
                  <kbd>E</kbd>
                </small>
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
            <small>
              {m.rushing
                ? m.rushStyle === 'axe'
                  ? '황금도끼 연타'
                  : '주사위 박치기 연타'
                : m.guardBroken
                  ? '봉인 중'
                  : '맞는 순간이 승부'}
            </small>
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

        {overlay}
        {shopOverlay}
        {gachaOverlay}
      </div>
      {showGuide && <GuideModal onClose={() => setShowGuide(false)} />}
      {showSettings && (
        <SettingsModal
          meta={meta}
          onChange={changeSettings}
          onReset={resetSaveData}
          onPreview={previewSound}
          onClose={() => setShowSettings(false)}
        />
      )}
      {devOverlay}
    </main>
  );
}
