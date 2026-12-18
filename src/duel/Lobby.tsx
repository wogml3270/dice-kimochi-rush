import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { STAGES, VIP_ITEMS, type DuelMode, type DuelSettings } from './model';
import {
  MAX_UPGRADE_LEVEL,
  UPGRADES,
  totalUpgradeSpent,
  upgradeCost,
  type MetaState,
  type UpgradeId,
} from './meta';
import { drawLobby, type Art } from './render';
import { ItemIcon } from './icons';

const BASE = import.meta.env.BASE_URL;

type Tab = 'sortie' | 'upgrade' | 'inventory' | 'settings';

const ARMOR_PREVIEW = [
  { tier: 0, name: '맨몸', sub: '기본 복장', icon: '' },
  { tier: 1, name: '황금갑옷 1단계', sub: '건틀릿 & 각반', icon: 'armor1' },
  { tier: 2, name: '황금갑옷 2단계', sub: '황금 흉갑', icon: 'armor2' },
  { tier: 3, name: '황금갑옷 3단계', sub: '완전체', icon: 'armor3' },
] as const;

function armorName(tier: number) {
  return ARMOR_PREVIEW[Math.max(0, Math.min(3, tier))]?.name ?? '맨몸';
}

export interface LobbyProps {
  meta: MetaState;
  art: Art;
  mode: DuelMode;
  onSelectMode: (mode: DuelMode) => void;
  onStart: () => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onResetUpgrades: () => void;
  onSelectPreviewArmor: (tier: number) => void;
  onSettingsChange: (patch: Partial<DuelSettings>) => void;
  onResetMeta: () => void;
  onOpenGuide: () => void;
  onUi?: () => void;
}

/** 로비 쇼케이스 — VIP룸 위에 다이스가 숨 쉬며 서 있는 캔버스 (아이들 애니메이션) */
function LobbyShowcase({ art, tier }: { art: Art; tier: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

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
      drawLobby(c, art, { tier, clock, reduced }, wide, high);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      media.removeEventListener('change', onReduced);
    };
  }, [art, tier]);

  return <canvas ref={ref} className="lobby__canvas" aria-label="그란 테소로 VIP룸 — 다이스 대기 모습" />;
}

/** 설정 패널 — 로비 ⚙️ 설정 탭과 전투 중 설정 모달이 같이 쓴다. */
export function SettingsPanel({
  meta,
  onChange,
  onReset,
}: {
  meta: MetaState;
  onChange: (patch: Partial<DuelSettings>) => void;
  onReset: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const s = meta.settings;
  const sfxPct = Math.round(s.sfxVolume * 100);
  const voicePct = Math.round(s.voiceVolume * 100);

  return (
    <div className="lobby-settings">
      <div className="lobby-settings__row">
        <div className="lobby-settings__label">
          <b>🔊 효과음</b>
          <span>패기 · 황금도끼 · UI 사운드</span>
        </div>
        <div className="lobby-settings__slider">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={sfxPct}
            aria-label="효과음 음량"
            onChange={e => onChange({ sfxVolume: Number(e.target.value) / 100 })}
          />
          <em>{sfxPct}%</em>
        </div>
      </div>

      <div className="lobby-settings__row">
        <div className="lobby-settings__label">
          <b>🗣️ 아저씨 보이스</b>
          <span>기모찌!! · 도발 · 황금도끼 대사</span>
        </div>
        <div className="lobby-settings__slider">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={voicePct}
            aria-label="아저씨 보이스 음량"
            onChange={e => onChange({ voiceVolume: Number(e.target.value) / 100 })}
          />
          <em>{voicePct}%</em>
        </div>
      </div>

      <div className="lobby-settings__row">
        <div className="lobby-settings__label">
          <b>📳 화면 흔들림</b>
          <span>피격 · 황금도끼 러시 카메라 셰이크</span>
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
          <span>칩 · 영구 강화 · 도감 · 최고 기록 · 설정이 모두 지워진다.</span>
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
            테소로 칩으로 스탯 6종을 최대 5레벨까지 영구 강화한다. <b>무료 초기화</b>는 쓴 칩을 전액 환불한다.
          </p>
        </div>
        <div className="lobby-tab__wallet">
          <span>🪙 테소로 칩</span>
          <b>{meta.chips}</b>
        </div>
      </div>

      <div className="lobby-upgrade__bar">
        <span>
          투자한 칩 <b>{spent}</b> · 환불 예정 <b>{spent}</b>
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
              {spent} 칩 전액 환불하고 초기화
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
          const canBuy = cost !== null && meta.chips >= cost;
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
                    <em className="lobby-upgrade__cost">{cost} 칩</em>
                    <button type="button" disabled={!canBuy} onClick={() => onBuyUpgrade(def.id)}>
                      {canBuy ? '강화' : '칩 부족'}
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

function CollectionTab({
  meta,
  onSelectPreviewArmor,
}: {
  meta: MetaState;
  onSelectPreviewArmor: (tier: number) => void;
}) {
  const unlockedItems = meta.collection.unlockedItems;
  const unlockedArmor = meta.collection.unlockedArmor;

  return (
    <div className="lobby-tab lobby-tab--inventory">
      <div className="lobby-tab__head">
        <div>
          <p className="du-kicker">INVENTORY · CODEX</p>
          <h2>인벤 · 도감</h2>
          <p className="lobby-tab__lead">해금한 황금갑옷을 미리 입어 보고, 만난 해적과 모은 아이템을 확인한다.</p>
        </div>
      </div>

      <section className="lobby-sec">
        <div className="lobby-sec__title">
          <h3>👑 황금갑옷 미리 입기</h3>
          <span>
            해금 {unlockedArmor}/3 · 출격 쇼케이스에 반영
          </span>
        </div>
        <div className="lobby-armors">
          {ARMOR_PREVIEW.map(a => {
            const unlocked = a.tier <= unlockedArmor;
            const selected = meta.previewArmor === a.tier;
            return (
              <button
                key={a.tier}
                type="button"
                className={
                  'lobby-armor' +
                  (selected ? ' is-selected' : '') +
                  (unlocked ? '' : ' is-locked')
                }
                disabled={!unlocked}
                aria-pressed={selected}
                onClick={() => onSelectPreviewArmor(a.tier)}
              >
                <span className="lobby-armor__icon" aria-hidden="true">
                  {a.tier === 0 ? '🥋' : unlocked ? <ItemIcon id={a.icon} size={40} /> : '🔒'}
                </span>
                <b>{a.tier === 0 ? a.name : unlocked ? a.name : `??? (${a.tier}단계)`}</b>
                <em>{unlocked ? a.sub : '상점에서 해금'}</em>
                {selected && <i className="lobby-armor__pick">착용 중</i>}
              </button>
            );
          })}
        </div>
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
          <h3>🏴‍☠️ 밀짚모자 해적단 도감</h3>
          <span>
            만남 {STAGES.filter(s => meta.collection.metEnemies.includes(s.id)).length} / {STAGES.length} · 격파{' '}
            {STAGES.filter(s => meta.collection.defeatedEnemies.includes(s.id)).length} / {STAGES.length}
          </span>
        </div>
        <ul className="lobby-enemies">
          {STAGES.map(stage => {
            const met = meta.collection.metEnemies.includes(stage.id);
            const defeated = meta.collection.defeatedEnemies.includes(stage.id);
            return (
              <li
                key={stage.id}
                className={'lobby-enemy' + (met ? ' is-met' : ' is-locked') + (defeated ? ' is-defeated' : '')}
                style={{ '--enemy-accent': stage.accent } as CSSProperties}
              >
                <div
                  className="lobby-enemy__sprite"
                  aria-hidden="true"
                  style={{
                    backgroundImage: met ? `url(${BASE}assets/sprites/${stage.sprite}-idle.png)` : undefined,
                  }}
                />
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
  onSelectPreviewArmor,
  onSettingsChange,
  onResetMeta,
  onOpenGuide,
  onUi,
}: LobbyProps) {
  const [tab, setTab] = useState<Tab>('sortie');
  const switchTab = (next: Tab) => {
    if (next !== tab) onUi?.();
    setTab(next);
  };

  const previewArmor = Math.min(meta.previewArmor, meta.collection.unlockedArmor);
  const bestStage = meta.best.stage > 0 ? meta.best.stage : '-';

  return (
    <main className="duel duel--lobby">
      <div className="lobby">
        <header className="lobby__head">
          <div className="lobby__brand">
            <p className="du-kicker">GRAN TESORO</p>
            <h1>기모찌 다이스</h1>
          </div>

          <div className="lobby__stats">
            <div className="lobby__chip" aria-label="보유 테소로 칩">
              <span aria-hidden="true">🪙</span>
              <b>{meta.chips}</b>
              <em>테소로 칩</em>
            </div>
            <div className="lobby__best" aria-label="최고 기록">
              <span>최고 기록</span>
              <b>스테이지 {bestStage}</b>
              <em>격파 {meta.best.defeats}</em>
            </div>
          </div>

          <div className="lobby__tools">
            <button type="button" className="lobby__tool" onClick={onOpenGuide}>
              ? 가이드
            </button>
            <button
              type="button"
              className="lobby__tool lobby__tool--gear"
              aria-label="설정"
              onClick={() => switchTab('settings')}
            >
              ⚙️
            </button>
          </div>
        </header>

        <div className="lobby__body">
          {tab === 'sortie' && (
            <div className="lobby-tab lobby-tab--sortie">
              <div className="lobby__showcase">
                <LobbyShowcase art={art} tier={previewArmor} />
                <div className="lobby__showcase-tag">
                  <span>GRAN TESORO · VIP ROOM</span>
                  <b>{armorName(previewArmor)}</b>
                </div>
                <button
                  type="button"
                  className="lobby__showcase-change"
                  onClick={() => switchTab('inventory')}
                >
                  갑옷 미리 입기 →
                </button>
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
                  <small>1 ~ 4스테이지 · 밀짚모자 해적단 4인</small>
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
                  <small>{meta.cleared ? '4인 순환 · 바퀴마다 강화' : '4스테이지 클리어 후 해금'}</small>
                </button>
              </div>

              <button type="button" className="lobby-start" onClick={onStart}>
                <span className="lobby-start__main">게임 시작</span>
                <span className="lobby-start__sub">
                  {mode === 'endless' ? '무한 모드 출격' : '일반 모드 · 1스테이지 프랑키'} <kbd>ENTER</kbd>
                </span>
              </button>
            </div>
          )}

          {tab === 'upgrade' && (
            <UpgradeTab meta={meta} onBuyUpgrade={onBuyUpgrade} onResetUpgrades={onResetUpgrades} />
          )}

          {tab === 'inventory' && (
            <CollectionTab meta={meta} onSelectPreviewArmor={onSelectPreviewArmor} />
          )}

          {tab === 'settings' && (
            <div className="lobby-tab lobby-tab--settings">
              <div className="lobby-tab__head">
                <div>
                  <p className="du-kicker">SETTINGS</p>
                  <h2>⚙️ 설정</h2>
                </div>
              </div>
              <SettingsPanel meta={meta} onChange={onSettingsChange} onReset={onResetMeta} />
            </div>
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
            출격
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
            인벤·도감
          </button>
          <button
            type="button"
            className={tab === 'settings' ? 'is-active' : ''}
            aria-current={tab === 'settings' ? 'page' : undefined}
            onClick={() => switchTab('settings')}
          >
            <span aria-hidden="true">⚙️</span>
            설정
          </button>
        </nav>
      </div>
    </main>
  );
}
