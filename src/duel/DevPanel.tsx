import { useEffect } from 'react';
import {
  ARMOR_PARTS,
  ARMOR_PART_IDS,
  RULES,
  STAGES,
  reductionPct,
  type ArmorPartId,
  type DuelModel,
  type Sound,
} from './model';
import {
  armorPartUpgradeCost,
  isPartEquipped,
  isPartUnlocked,
  lockPart,
  maxAllUpgrades,
  setMetaGold,
  toggleEquippedPart,
  unlockAllArmorParts,
  unlockEndless,
  unlockPart,
  type MetaState,
} from './meta';
import type { DuelSound } from './sound';

export interface DevPanelProps {
  meta: MetaState;
  model: DuelModel;
  sound: DuelSound;
  onMeta: (next: MetaState) => void;
  onRerender: () => void;
  onStage: (index: number) => void;
  onShop: () => void;
  onWin: () => void;
  onLose: () => void;
  onGacha: () => void;
  onLobby: () => void;
  onResetSave: () => void;
  onClose: () => void;
}

const SFX_CUES: Array<{ cue: Sound; label: string }> = [
  { cue: 'ui', label: 'UI' },
  { cue: 'downbeat', label: '등장' },
  { cue: 'tell', label: '예고' },
  { cue: 'tellHeavy', label: '강공격 예고' },
  { cue: 'guardJust', label: '저스트 패기' },
  { cue: 'guardNormal', label: '가드' },
  { cue: 'guardBreak', label: '패기 붕괴' },
  { cue: 'naked', label: '맨몸 피격' },
  { cue: 'kimochi', label: '기모찌' },
  { cue: 'taunt', label: '도발' },
  { cue: 'rushStart', label: '황금도끼 러시' },
  { cue: 'axeHit', label: '도끼 타격' },
  { cue: 'axeFinisher', label: '도끼 피니시' },
  { cue: 'fistRushStart', label: '아이언 피스트' },
  { cue: 'fistHit', label: '주먹 타격' },
  { cue: 'fistFinisher', label: '박치기 피니시' },
  { cue: 'chargeReady', label: 'MAX 충전' },
  { cue: 'coin', label: '코인' },
  { cue: 'buy', label: '구매' },
  { cue: 'armor', label: '갑옷 강화' },
  { cue: 'bossDown', label: '격파' },
  { cue: 'stageClear', label: '스테이지 클리어' },
  { cue: 'win', label: '승리' },
  { cue: 'lose', label: '패배' },
];

/**
 * 🛠️ 개발자 테스트 전용 화면 (?dev=1 또는 로비 헤더 [ 🛠️ DEV ]).
 * 재화·황금갑옷·스테이지 점프·전투 치트·사운드·메타를 즉시 만질 수 있다.
 */
export default function DevPanel({
  meta,
  model,
  sound,
  onMeta,
  onRerender,
  onStage,
  onShop,
  onWin,
  onLose,
  onGacha,
  onLobby,
  onResetSave,
  onClose,
}: DevPanelProps) {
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

  const giveGold = (amount: number) => {
    onMeta(setMetaGold(meta, meta.gold + amount));
    if (model.phase !== 'intro') model.gold = Math.max(0, model.gold + amount);
    onRerender();
  };
  const zeroGold = () => {
    onMeta(setMetaGold(meta, 0));
    model.devSetGold(0);
    onRerender();
  };
  const toggleUnlock = (id: ArmorPartId) => {
    onMeta(isPartUnlocked(meta, id) ? lockPart(meta, id) : unlockPart(meta, id));
    onRerender();
  };
  const toggleEquip = (id: ArmorPartId) => {
    let next = meta;
    if (!isPartUnlocked(next, id)) next = unlockPart(next, id);
    next = toggleEquippedPart(next, id);
    onMeta(next);
    onRerender();
  };
  const unlockAllAndEquip = () => {
    const unlocked = unlockAllArmorParts(meta);
    onMeta({ ...unlocked, equippedParts: [...ARMOR_PART_IDS] });
    onRerender();
  };
  const toggleInvincible = () => {
    model.setInvincible(!model.invincible);
    onRerender();
  };

  return (
    <div className="du-dev" role="dialog" aria-modal="true" aria-label="개발자 테스트">
      <div className="du-dev__box">
        <header className="du-dev__head">
          <div>
            <p className="du-kicker">DEVELOPER TEST CONSOLE · ?dev=1</p>
            <h2>🛠️ 개발자 테스트</h2>
          </div>
          <button type="button" className="du-modal__close" onClick={onClose} aria-label="개발자 테스트 닫기">
            ✕
          </button>
        </header>

        <div className="du-dev__scroll">
          <div className="du-dev__status">
            <span>
              화면 <b>{model.phase === 'intro' ? '로비' : model.phase}</b>
            </span>
            <span>
              보유 골드(메타) <b>{meta.gold} G</b>
            </span>
            <span>
              런 골드 <b>{model.gold} G</b>
            </span>
            <span>
              골든 갑옷 <b>{meta.equippedParts.length}/4 장착</b>
            </span>
          </div>

          <section className="du-dev__sec">
            <h3>💰 재화</h3>
            <div className="du-dev__row">
              <button type="button" onClick={() => giveGold(10000)}>
                골드 +10,000G
              </button>
              <button type="button" onClick={zeroGold}>
                골드 0으로
              </button>
            </div>
          </section>

          <section className="du-dev__sec">
            <h3>👑 황금갑옷 (4부위)</h3>
            <ul className="du-dev__parts">
              {ARMOR_PARTS.map(part => {
                const unlocked = isPartUnlocked(meta, part.id);
                const equipped = isPartEquipped(meta, part.id);
                const cost = armorPartUpgradeCost(part.id, 1);
                return (
                  <li key={part.id}>
                    <div className="du-dev__part-name">
                      <b>{part.name}</b>
                      <em>{part.slot}</em>
                      <span>
                        {unlocked ? '해금' : '미해금'} · {equipped ? '장착' : '해제'} · 상점 강화 {cost}G~
                      </span>
                    </div>
                    <div className="du-dev__row du-dev__row--tight">
                      <button type="button" onClick={() => toggleUnlock(part.id)}>
                        {unlocked ? '해금 해제' : '개별 해금'}
                      </button>
                      <button type="button" className={equipped ? 'is-on' : ''} onClick={() => toggleEquip(part.id)}>
                        {equipped ? '장착 해제' : '장착'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="du-dev__row">
              <button type="button" onClick={() => onMeta(unlockAllArmorParts(meta))}>
                전 부위 해금
              </button>
              <button type="button" onClick={unlockAllAndEquip}>
                전 부위 해금 + 장착
              </button>
              <button type="button" className="is-hot" onClick={onGacha}>
                🎁 클리어 뽑기 모달 즉시 테스트
              </button>
            </div>
          </section>

          <section className="du-dev__sec">
            <h3>🗺️ 스테이지 / 전투 점프</h3>
            <div className="du-dev__row">
              {STAGES.map((s, i) => (
                <button key={s.id} type="button" onClick={() => onStage(i)}>
                  {i + 1} {s.name}
                </button>
              ))}
              <button type="button" onClick={onShop}>
                상점
              </button>
              <button type="button" onClick={onWin}>
                승리 화면
              </button>
              <button type="button" onClick={onLose}>
                패배 화면
              </button>
            </div>
          </section>

          <section className="du-dev__sec">
            <h3>⚡ 전투 치트</h3>
            <div className="du-dev__row">
              <button
                type="button"
                onClick={() => {
                  model.kimochi = RULES.maxKimochi;
                  onRerender();
                }}
              >
                기모찌 100%
              </button>
              <button
                type="button"
                onClick={() => {
                  model.hp = 1;
                  onRerender();
                }}
              >
                HP 1
              </button>
              <button
                type="button"
                onClick={() => {
                  model.enemyHp = 1;
                  onRerender();
                }}
              >
                적 HP 1 (원탭 클리어)
              </button>
              <button type="button" className={model.invincible ? 'is-on' : ''} onClick={toggleInvincible}>
                무적 토글: {model.invincible ? 'ON' : 'OFF'}
              </button>
            </div>
          </section>

          <section className="du-dev__sec">
            <h3>🔊 사운드 테스트</h3>
            <div className="du-dev__sub">아저씨 보이스 1~4</div>
            <div className="du-dev__row">
              {[0, 1, 2, 3].map(i => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    sound.unlock();
                    sound.previewVoiceIndex(i);
                  }}
                >
                  보이스 {i + 1}
                </button>
              ))}
            </div>
            <div className="du-dev__sub">주요 효과음</div>
            <div className="du-dev__row du-dev__row--wrap">
              {SFX_CUES.map(({ cue, label }) => (
                <button
                  key={cue}
                  type="button"
                  onClick={() => {
                    sound.unlock();
                    sound.previewCue(cue);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="du-dev__sec">
            <h3>🧬 메타</h3>
            <div className="du-dev__row">
              <button type="button" onClick={() => onMeta(maxAllUpgrades(meta))}>
                영구 강화 풀업
              </button>
              <button type="button" onClick={() => onMeta(unlockEndless(meta))}>
                무한 모드 해금
              </button>
              <button type="button" className="is-danger" onClick={onResetSave}>
                세이브 초기화
              </button>
            </div>
          </section>

          <p className="du-dev__note">
            현재 부위 효과: {ARMOR_PARTS.filter(p => isPartEquipped(meta, p.id)).length === 0
              ? `맨몸 — 필살기 「아이언 피스트 러시」 · 받는 피해 −${reductionPct(1)}%`
              : `${ARMOR_PARTS.filter(p => isPartEquipped(meta, p.id)).map(p => p.name).join(', ')} — 필살기 「황금도끼 러시」`}
          </p>
        </div>

        <footer className="du-dev__foot">
          <button type="button" className="du-ghost" onClick={onLobby}>
            🏠 로비로
          </button>
          <button type="button" className="du-primary" onClick={onClose}>
            닫고 계속
          </button>
        </footer>
      </div>
    </div>
  );
}
