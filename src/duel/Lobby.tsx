import { drawRaider } from './raiders';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ARMOR_PARTS,
  BESTIARY,
  VIP_ITEMS,
  computeArmorStats,
  reductionPct,
  type ArmorPartId,
  type DuelMode,
  type DuelSettings,
} from './model';
import {
  MAX_UPGRADE_LEVEL,
  UPGRADES,
  isPartEquipped,
  isPartUnlocked,
  totalUpgradeSpent,
  upgradeCost,
  type MetaState,
  type UpgradeId,
} from './meta';
import { drawLobby, type Art } from './render';
import { ItemIcon } from './icons';
import { createSliderPreview } from './sound';

const BASE = import.meta.env.BASE_URL;

export type LobbyTab = 'sortie' | 'upgrade' | 'inventory';

export interface LobbyProps {
  meta: MetaState;
  art: Art;
  mode: DuelMode;
  onSelectMode: (mode: DuelMode) => void;
  onStart: () => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onResetUpgrades: () => void;
  onTogglePart: (id: ArmorPartId) => void;
  onOpenGuide: () => void;
  onOpenSettings: () => void;
  onOpenDev: () => void;
  onUi?: () => void;
  /** 활성 탭 변경 알림 — Duel 의 글로벌 Enter 시작 판정에 쓴다 (DKR-08) */
  onTabChange?: (tab: LobbyTab) => void;
}

const equippedPartsOf = (meta: MetaState): ArmorPartId[] =>
  meta.equippedParts.filter(id => meta.collection.armorParts.includes(id));

function armorSummary(parts: ArmorPartId[]): string {
  if (parts.length === 0) return '맨몸 (기본 복장)';
  if (parts.length >= ARMOR_PARTS.length) return '완전한 황금갑옷';
  return '황금갑옷 ' + parts.length + '부위 · ' + parts.map(id => ARMOR_PARTS.find(p => p.id === id)?.name ?? '').join(' + ');
}

/** 로비·인벤토리 중앙 쇼케이스 — VIP룸 위에 다이스가 숨 쉬며 서 있는 캔버스 */
function Showcase({ art, parts, label }: { art: Art; parts: ArmorPartId[]; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = parts.join(',');

  useEffect(() => {
    const el = ref.current;
    const c = el?.getContext('2d');
    if (!el || !c) return;
    let raf = 0;
    let wide = 1;
    let high = 1;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = media.matches;
    const onReduced = () => {
      reduced = media.matches;
    };
    media.addEventListener('change', onReduced);

    const resize = () => {
      const rect = el.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 2);
      wide = Math.max(1, Math.round(rect.width * dpr));
      high = Math.max(1, Math.round(rect.height * dpr));
      el.width = wide;
      el.height = high;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();

    const started = performance.now();
    const tick = (ms: number) => {
      const clock = (ms - started) / 1000;
      drawLobby(c, art, { parts, clock, reduced }, wide, high);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      media.removeEventListener('change', onReduced);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, key]);

  return <canvas ref={ref} className="lobby__canvas" aria-label={label} />;
}

/** 설정 패널 — 로비 ⚙️ 설정 모달과 전투 중 설정 모달이 같이 쓴다. */
export function SettingsPanel({
  meta,
  onChange,
  onReset,
  onPreview,
}: {
  meta: MetaState;
  onChange: (patch: Partial<DuelSettings>) => void;
  onReset: () => void;
  /** 슬라이더를 움직일 때마다 볼륨을 귀로 확인하는 미리듣기 */
  onPreview?: (kind: 'sfx' | 'voice') => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const s = meta.settings;
  const sfxPct = Math.round(s.sfxVolume * 100);
  const voicePct = Math.round(s.voiceVolume * 100);

  const previewRef = useRef(onPreview);
  previewRef.current = onPreview;
  const previews = useRef<{
    sfx: ReturnType<typeof createSliderPreview>;
    voice: ReturnType<typeof createSliderPreview>;
  } | null>(null);
  if (!previews.current) {
    previews.current = {
      sfx: createSliderPreview(() => previewRef.current?.('sfx'), 150),
      voice: createSliderPreview(() => previewRef.current?.('voice'), 150),
    };
  }
  useEffect(() => {
    const p = previews.current;
    return () => {
      p?.sfx.cancel();
      p?.voice.cancel();
    };
  }, []);

  return (
    <div className="lobby-settings">
      <div className="lobby-settings__row">
        <div className="lobby-settings__label">
          <b>🔊 효과음</b>
          <span>패기 · 황금도끼 · UI 사운드 — 움직이면 바로 재생</span>
        </div>
        <div className="lobby-settings__slider">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={sfxPct}
            aria-label="효과음 음량"
            onChange={e => {
              onChange({ sfxVolume: Number(e.target.value) / 100 });
              previews.current?.sfx.trigger();
            }}
          />
          <em>{sfxPct}%</em>
        </div>
      </div>

      <div className="lobby-settings__row">
        <div className="lobby-settings__label">
          <b>🗣️ 아저씨 보이스</b>
          <span>기모찌!! 보이스 — 움직이면 바로 「キモティー！！」 재생</span>
        </div>
        <div className="lobby-settings__slider">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={voicePct}
            aria-label="아저씨 보이스 음량"
            onChange={e => {
              onChange({ voiceVolume: Number(e.target.value) / 100 });
              previews.current?.voice.trigger();
            }}
          />
          <em>{voicePct}%</em>
        </div>
      </div>

      <div className="lobby-settings__row">
        <div className="lobby-settings__label">
          <b>📳 화면 흔들림</b>
          <span>피격 · 필살기 러시 카메라 셰이크</span>
        </div>
        <button
          type="button"
          className={'lobby-toggle' + (s.screenShake ? ' is-on' : '')}
          aria-pressed={s.screenShake}
          onClick={() => onChange({ screenShake: !s.screenShake })}
        >
          {s.screenShake ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="lobby-settings__row">
        <div className="lobby-settings__label">
          <b>🔢 데미지 숫자 팝업</b>
          <span>−피해 · +기모찌 수치 표시</span>
        </div>
        <button
          type="button"
          className={'lobby-toggle' + (s.damageNumbers ? ' is-on' : '')}
          aria-pressed={s.damageNumbers}
          onClick={() => onChange({ damageNumbers: !s.damageNumbers })}
        >
          {s.damageNumbers ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="lobby-settings__danger">
        <div>
          <b>세이브 데이터 초기화</b>
          <span>골드 · 영구 강화 · 황금갑옷 · 도감 · 최고 기록 · 설정이 모두 지워진다.</span>
        </div>
        {confirmReset ? (
          <div className="lobby-settings__confirm">
            <button
              type="button"
              className="lobby-danger"
              onClick={() => {
                onReset();
                setConfirmReset(false);
              }}
            >
              정말 초기화
            </button>
            <button type="button" className="lobby-ghost" onClick={() => setConfirmReset(false)}>
              취소
            </button>
          </div>
        ) : (
          <button type="button" className="lobby-ghost lobby-ghost--danger" onClick={() => setConfirmReset(true)}>
            초기화
          </button>
        )}
      </div>
    </div>
  );
}

function UpgradeTab({
  meta,
  onBuyUpgrade,
  onResetUpgrades,
}: {
  meta: MetaState;
  onBuyUpgrade: (id: UpgradeId) => void;
  onResetUpgrades: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const spent = totalUpgradeSpent(meta);

  return (
    <div className="lobby-tab lobby-tab--upgrade">
      <div className="lobby-tab__head">
        <div>
          <p className="du-kicker">PERMANENT UPGRADE</p>
          <h2>영구 강화</h2>
          <p className="lobby-tab__lead">
            골드(G)로 스탯 6종을 최대 5레벨까지 영구 강화한다. <b>무료 초기화</b>는 쓴 골드를 전액 환불한다.
          </p>
        </div>
        <div className="lobby-tab__wallet">
          <span>🪙 골드 (GOLD)</span>
          <b>{meta.gold} G</b>
        </div>
      </div>

      <div className="lobby-upgrade__bar">
        <span>
          투자한 골드 <b>{spent} G</b> · 환불 예정 <b>{spent} G</b>
        </span>
        {confirmReset ? (
          <div className="lobby-upgrade__confirm">
            <button
              type="button"
              className="lobby-danger"
              onClick={() => {
                onResetUpgrades();
                setConfirmReset(false);
              }}
            >
              {spent} G 전액 환불하고 초기화
            </button>
            <button type="button" className="lobby-ghost" onClick={() => setConfirmReset(false)}>
              취소
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="lobby-ghost"
            disabled={spent <= 0}
            onClick={() => setConfirmReset(true)}
          >
            ♻️ 무료 초기화 (전액 환불)
          </button>
        )}
      </div>

      <ul className="lobby-upgrades">
        {UPGRADES.map(def => {
          const level = meta.upgrades[def.id];
          const maxed = level >= MAX_UPGRADE_LEVEL;
          const cost = upgradeCost(def.id, level);
          const canBuy = cost !== null && meta.gold >= cost;
          return (
            <li key={def.id} className={'lobby-upgrade' + (level > 0 ? ' is-owned' : '') + (maxed ? ' is-max' : '')}>
              <span className="lobby-upgrade__emoji" aria-hidden="true">
                {def.emoji}
              </span>
              <div className="lobby-upgrade__body">
                <div className="lobby-upgrade__title">
                  <b>{def.name}</b>
                  <em>
                    Lv.{level}/{MAX_UPGRADE_LEVEL}
                  </em>
                </div>
                <p>{def.desc}</p>
                <div className="lobby-upgrade__pips" aria-hidden="true">
                  {Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) => (
                    <i key={i} className={i < level ? 'is-on' : ''} />
                  ))}
                </div>
              </div>
              <div className="lobby-upgrade__side">
                {maxed ? (
                  <span className="lobby-upgrade__max">MAX</span>
                ) : (
                  <>
                    <em className="lobby-upgrade__cost">{cost} G</em>
                    <button type="button" disabled={!canBuy} onClick={() => onBuyUpgrade(def.id)}>
                      {canBuy ? '강화' : '골드 부족'}
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 인벤토리 — 가운데 다이스 캐릭터, 좌우에 부위별 장비 슬롯, 아래 합산 스탯 */
function InventoryTab({
  meta,
  art,
  onTogglePart,
  onUi,
}: {
  meta: MetaState;
  art: Art;
  onTogglePart: (id: ArmorPartId) => void;
  onUi?: () => void;
}) {
  const equipped = equippedPartsOf(meta);
  const stats = computeArmorStats(equipped);
  const left = ARMOR_PARTS.filter(p => p.id === 'pauldron' || p.id === 'cuirass');
  const right = ARMOR_PARTS.filter(p => p.id === 'gauntlet' || p.id === 'greaves');

  const statRows: Array<{ label: string; value: string; on: boolean }> = [
    { label: '받는 피해', value: stats.damageTakenMult < 1 ? `−${reductionPct(stats.damageTakenMult)}%` : '—', on: stats.damageTakenMult < 1 },
    { label: '최대 체력', value: stats.maxHpBonus > 0 ? `+${stats.maxHpBonus}` : '—', on: stats.maxHpBonus > 0 },
    { label: '도발 쿨타임', value: stats.tauntCooldownMult < 1 ? `−${reductionPct(stats.tauntCooldownMult)}%` : '—', on: stats.tauntCooldownMult < 1 },
    { label: '기모찌 획득', value: stats.kimochiGainMult > 1 ? `+${Math.round((stats.kimochiGainMult - 1) * 100)}%` : '—', on: stats.kimochiGainMult > 1 },
    { label: '러시 피해', value: stats.rushDamageMult > 1 ? `+${Math.round((stats.rushDamageMult - 1) * 100)}%` : '—', on: stats.rushDamageMult > 1 },
    { label: '패기 소모', value: stats.hakiCostMult < 1 ? `−${reductionPct(stats.hakiCostMult)}%` : '—', on: stats.hakiCostMult < 1 },
    { label: '맨몸 피격 골드', value: stats.nakedGoldBonus > 0 ? `+${stats.nakedGoldBonus}G` : '—', on: stats.nakedGoldBonus > 0 },
  ];

  const slot = (part: (typeof ARMOR_PARTS)[number]) => {
    const unlocked = isPartUnlocked(meta, part.id);
    const on = isPartEquipped(meta, part.id);
    return (
      <button
        key={part.id}
        type="button"
        className={'inv-slot' + (on ? ' is-equipped' : '') + (unlocked ? '' : ' is-locked')}
        disabled={!unlocked}
        aria-pressed={on}
        aria-label={`${part.slot} 슬롯 ${part.name} ${unlocked ? (on ? '해제' : '장착') : '미보유'}`}
        onClick={() => {
          onUi?.();
          onTogglePart(part.id);
        }}
      >
        <span className="inv-slot__icon" aria-hidden="true">
          {unlocked ? <ItemIcon id={part.icon} size={42} /> : '🔒'}
        </span>
        <span className="inv-slot__body">
          <em>{part.slot} 슬롯</em>
          <b>{unlocked ? part.name : '???'}</b>
          <small>{unlocked ? part.badge : '전 스테이지 클리어 뽑기로 해금'}</small>
        </span>
        <i className="inv-slot__state">{!unlocked ? '미보유' : on ? '장착 중 ✓' : '장착'}</i>
      </button>
    );
  };

  return (
    <div className="lobby-tab lobby-tab--inventory">
      <div className="lobby-tab__head">
        <div>
          <p className="du-kicker">EQUIPMENT</p>
          <h2>🎒 인벤토리</h2>
          <p className="lobby-tab__lead">
            슬롯을 눌러 황금갑옷을 장착·해제한다. 황금도끼는 첫 상점 VIP 탭에서 20G로 구매할 수 있다.
          </p>
        </div>
        <div className="lobby-tab__wallet">
          <span>🪙 골드 (GOLD)</span>
          <b>{meta.gold} G</b>
        </div>
      </div>

      <div className="inv">
        <div className="inv__col inv__col--left">{left.map(slot)}</div>

        <div className="inv__center">
          <div className="inv__showcase">
            <Showcase art={art} parts={equipped} label="장착한 황금갑옷을 입은 다이스" />
            <div className="inv__showcase-tag">
              <span>GRAN TESORO · VIP ROOM</span>
              <b>{armorSummary(equipped)}</b>
            </div>
          </div>
          <div className="inv__power">
            <span className="inv__power-badge">기본 아이언 피스트 · VIP 무기 황금도끼</span>
            <span className="inv__count">
              장착 {equipped.length}/4 · 해금 {meta.collection.armorParts.length}/4
            </span>
          </div>
        </div>

        <div className="inv__col inv__col--right">{right.map(slot)}</div>
      </div>

      <section className="inv__stats" aria-label="합산 스탯">
        <div className="inv__stats-title">
          <h3>📊 합산 스탯</h3>
          <span>장착한 부위가 바뀌면 실시간으로 반영된다</span>
        </div>
        <ul className="inv__stat-grid">
          {statRows.map(row => (
            <li key={row.label} className={row.on ? 'is-on' : ''}>
              <span>{row.label}</span>
              <b>{row.value}</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** 상단 헤더 [ 📖 도감 ] — 도감 모달 */
function CodexModal({ meta, onClose }: { meta: MetaState; onClose: () => void }) {
  const unlockedItems = meta.collection.unlockedItems;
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
    <div className="du-modal" role="dialog" aria-modal="true" aria-labelledby="du-codex-title" onClick={onClose}>
      <div className="du-modal__box du-modal__box--codex" onClick={e => e.stopPropagation()}>
        <header className="du-modal__head">
          <div>
            <p className="du-kicker">CODEX · COLLECTION</p>
            <h2 id="du-codex-title">📖 도감</h2>
          </div>
          <button type="button" className="du-modal__close" onClick={onClose} aria-label="도감 닫기">
            ✕
          </button>
        </header>

        <div className="du-modal__scroll">
          <section className="lobby-sec">
            <div className="lobby-sec__title">
              <h3>👑 테소로 황금갑옷 4부위</h3>
              <span>
                해금 {meta.collection.armorParts.length} / {ARMOR_PARTS.length} · 일반·외해 클리어 뽑기로 해금
              </span>
            </div>
            <ul className="lobby-parts">
              {ARMOR_PARTS.map(part => {
                const owned = meta.collection.armorParts.includes(part.id);
                return (
                  <li key={part.id} className={'lobby-part' + (owned ? ' is-owned' : ' is-locked')}>
                    <span className="lobby-part__icon">{owned ? <ItemIcon id={part.icon} size={44} /> : '🔒'}</span>
                    <div>
                      <em>{part.slot}</em>
                      <b>{owned ? part.name : '???'}</b>
                      <small>{owned ? part.badge : '아직 뽑지 못한 부위'}</small>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="lobby-sec">
            <div className="lobby-sec__title">
              <h3>🎰 VIP 상점 아이템 도감</h3>
              <span>
                {VIP_ITEMS.filter(i => unlockedItems.includes(i.id)).length} / {VIP_ITEMS.length} 해금
              </span>
            </div>
            <ul className="lobby-items">
              {VIP_ITEMS.map(item => {
                const owned = unlockedItems.includes(item.id);
                return (
                  <li
                    key={item.id}
                    className={'lobby-item lobby-item--' + item.tone + (owned ? ' is-owned' : ' is-locked')}
                    title={owned ? item.name + ' — ' + item.badge : '아직 만나지 못한 아이템'}
                  >
                    {owned ? (
                      <ItemIcon id={item.icon} size={34} />
                    ) : (
                      <span className="lobby-item__secret" aria-hidden="true">
                        ?
                      </span>
                    )}
                    <b>{owned ? item.name : '???'}</b>
                    <em>{owned ? item.badge : '🔒 미발견'}</em>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="lobby-sec">
            <div className="lobby-sec__title">
              <h3>🏴‍☠️ 해적 도감</h3>
              <span>
                만남 {BESTIARY.filter(s => meta.collection.metEnemies.includes(s.id)).length} / {BESTIARY.length} · 격파{' '}
                {BESTIARY.filter(s => meta.collection.defeatedEnemies.includes(s.id)).length} / {BESTIARY.length}
              </span>
            </div>
            <ul className="lobby-enemies">
              {BESTIARY.map(stage => {
                const met = meta.collection.metEnemies.includes(stage.id);
                const defeated = meta.collection.defeatedEnemies.includes(stage.id);
                return (
                  <li
                    key={stage.id}
                    className={'lobby-enemy' + (met ? ' is-met' : ' is-locked') + (defeated ? ' is-defeated' : '')}
                    style={{ '--enemy-accent': stage.accent } as CSSProperties}
                  >
                    {met && !stage.sprite ? (
                      <canvas
                        className="lobby-enemy__sprite"
                        aria-hidden="true"
                        width={270}
                        height={270}
                        ref={canvas => {
                          const c = canvas?.getContext('2d');
                          if (!c) return;
                          c.clearRect(0, 0, 270, 270);
                          drawRaider(c, stage, 158, 266, 0, 0, false, false, false);
                        }}
                      />
                    ) : (
                      <div
                        className="lobby-enemy__sprite"
                        aria-hidden="true"
                        style={{ backgroundImage: met ? `url(${BASE}assets/sprites/${stage.sprite}-idle.png)` : undefined }}
                      />
                    )}
                    <b>{met ? stage.name : '???'}</b>
                    <em>{met ? stage.title : '미발견'}</em>
                    <span className={'lobby-enemy__stamp' + (defeated ? ' is-beaten' : '')}>
                      {defeated ? '격파 ✓' : met ? '만남' : '🔒 잠김'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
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

export default function Lobby({
  meta,
  art,
  mode,
  onSelectMode,
  onStart,
  onBuyUpgrade,
  onResetUpgrades,
  onTogglePart,
  onOpenGuide,
  onOpenSettings,
  onOpenDev,
  onUi,
  onTabChange,
}: LobbyProps) {
  const [tab, setTab] = useState<LobbyTab>('sortie');
  const [showCodex, setShowCodex] = useState(false);
  const switchTab = (next: LobbyTab) => {
    if (next !== tab) onUi?.();
    setTab(next);
  };
  useEffect(() => {
    onTabChange?.(tab);
  }, [tab, onTabChange]);

  const equipped = equippedPartsOf(meta);
  const bestStage = meta.best.stage > 0 ? meta.best.stage : '-';
  const totalUpgradeLevel = UPGRADES.reduce((sum, def) => sum + meta.upgrades[def.id], 0);

  return (
    <main className="duel duel--lobby">
      <div className="lobby">
        <header className="lobby__head">
          <div className="lobby__brand">
            <p className="du-kicker">GRAN TESORO</p>
            <h1>기모찌 다이스</h1>
          </div>

          <div className="lobby__stats">
            <div className="lobby__chip" aria-label="보유 골드">
              <span aria-hidden="true">🪙</span>
              <b>{meta.gold} G</b>
              <em>골드 (GOLD)</em>
            </div>
            <div className="lobby__best" aria-label="최고 기록">
              <span>최고 기록</span>
              <b>스테이지 {bestStage}</b>
              <em>격파 {meta.best.defeats}</em>
            </div>
          </div>

          <div className="lobby__tools">
            <button type="button" className="lobby__tool lobby__tool--codex" onClick={() => setShowCodex(true)}>
              📖 도감
            </button>
            <button type="button" className="lobby__tool" onClick={onOpenGuide}>
              가이드
            </button>
            <button type="button" className="lobby__tool lobby__tool--dev" onClick={onOpenDev}>
              🛠️ DEV
            </button>
            <button
              type="button"
              className="lobby__tool lobby__tool--gear"
              aria-label="설정"
              onClick={onOpenSettings}
            >
              ⚙️
            </button>
          </div>
        </header>

        <div className="lobby__body">
          {tab === 'sortie' && (
            <div className="lobby-tab lobby-tab--sortie">
              <div className="lobby__showcase">
                <Showcase art={art} parts={equipped} label="그란 테소로 VIP룸 — 다이스 대기 모습" />
                <div className="lobby__showcase-tag">
                  <span>GRAN TESORO · VIP ROOM</span>
                  <b>{armorSummary(equipped)}</b>
                </div>
                <button
                  type="button"
                  className="lobby__showcase-change"
                  onClick={() => switchTab('inventory')}
                >
                  장비창 →
                </button>
              </div>

              <div className="lobby-sortie__side">
                <div className="lobby-sortie__intro">
                  <p className="du-kicker">MODE SELECT</p>
                  <h2>그란 테소로 VIP룸</h2>
                  <p>맨몸으로 처맞아 기모찌를 모으고, 100%에서 필살기로 되갚는다.</p>
                </div>

                <div className="lobby-modes" role="radiogroup" aria-label="도전 모드">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'normal'}
                    className={'lobby-mode' + (mode === 'normal' ? ' is-active' : '')}
                    onClick={() => {
                      onUi?.();
                      onSelectMode('normal');
                    }}
                  >
                    <b>⚔️ 일반 모드</b>
                    <small>해적단 4인</small>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'endless'}
                    className={
                      'lobby-mode' +
                      (mode === 'endless' ? ' is-active' : '') +
                      (meta.cleared ? '' : ' is-locked')
                    }
                    disabled={!meta.cleared}
                    onClick={() => {
                      onUi?.();
                      onSelectMode('endless');
                    }}
                  >
                    <b>{meta.cleared ? '♾️ 무한 모드' : '🔒 무한 모드'}</b>
                    <small>{meta.cleared ? '4인 순환 · 바퀴마다 강화' : '완주 후 해금'}</small>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'raid'}
                    className={'lobby-mode' + (mode === 'raid' ? ' is-active' : '')}
                    onClick={() => {
                      onUi?.();
                      onSelectMode('raid');
                    }}
                  >
                    <b>⚓ 외해 원정</b>
                    <small>신규 선장 6인</small>
                  </button>
                </div>

                <div className="lobby-sortie__board" aria-label="진행 현황">
                  <div>
                    <span>최고 스테이지</span>
                    <b>{bestStage}</b>
                  </div>
                  <div>
                    <span>최다 격파</span>
                    <b>{meta.best.defeats}</b>
                  </div>
                  <div>
                    <span>보유 골드</span>
                    <b>{meta.gold} G</b>
                  </div>
                  <div>
                    <span>황금갑옷 장착</span>
                    <b>{equipped.length} / {ARMOR_PARTS.length}</b>
                  </div>
                  <div>
                    <span>해금 부위</span>
                    <b>{meta.collection.armorParts.length} / {ARMOR_PARTS.length}</b>
                  </div>
                  <div>
                    <span>영구 강화</span>
                    <b>Lv.{totalUpgradeLevel} / {UPGRADES.length * MAX_UPGRADE_LEVEL}</b>
                  </div>
                </div>

                <div className="lobby-sortie__loadout" aria-label="현재 장비와 필살기">
                  <div className="lobby-sortie__loadout-head">
                    <span>현재 장비</span>
                    <b>{armorSummary(equipped)}</b>
                  </div>
                  <div className={'lobby-sortie__skill' + (equipped.length > 0 ? ' is-axe' : '')}>
                    👊 아이언 피스트 · 🪓 VIP 상점 20G
                  </div>
                  <div className="lobby-sortie__parts">
                    {ARMOR_PARTS.map(part => (
                      <span key={part.id} className={equipped.includes(part.id) ? 'is-on' : ''}>
                        {part.slot} · {equipped.includes(part.id) ? part.name : '—'}
                      </span>
                    ))}
                  </div>
                </div>

                <button type="button" className="lobby-start" onClick={onStart}>
                  <span className="lobby-start__main">게임 시작</span>
                  <span className="lobby-start__sub">
                    {mode === 'raid' ? '외해 원정 · 리프' : mode === 'endless' ? '무한 모드 출격' : '일반 모드 · 1스테이지 프랑키'} <kbd>ENTER</kbd>
                  </span>
                </button>
              </div>
            </div>
          )}

          {tab === 'upgrade' && (
            <UpgradeTab meta={meta} onBuyUpgrade={onBuyUpgrade} onResetUpgrades={onResetUpgrades} />
          )}

          {tab === 'inventory' && (
            <InventoryTab meta={meta} art={art} onTogglePart={onTogglePart} onUi={onUi} />
          )}
        </div>

        <nav className="lobby__nav" aria-label="로비 메뉴">
          <button
            type="button"
            className={tab === 'sortie' ? 'is-active' : ''}
            aria-current={tab === 'sortie' ? 'page' : undefined}
            onClick={() => switchTab('sortie')}
          >
            <span aria-hidden="true">⚔️</span>
            게임 시작
          </button>
          <button
            type="button"
            className={tab === 'upgrade' ? 'is-active' : ''}
            aria-current={tab === 'upgrade' ? 'page' : undefined}
            onClick={() => switchTab('upgrade')}
          >
            <span aria-hidden="true">💪</span>
            영구 강화
          </button>
          <button
            type="button"
            className={tab === 'inventory' ? 'is-active' : ''}
            aria-current={tab === 'inventory' ? 'page' : undefined}
            onClick={() => switchTab('inventory')}
          >
            <span aria-hidden="true">🎒</span>
            인벤토리
          </button>
        </nav>
      </div>
      {showCodex && <CodexModal meta={meta} onClose={() => setShowCodex(false)} />}
    </main>
  );
}
