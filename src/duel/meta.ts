/**
 * 기모찌 다이스 — 로비 영구 진행(메타) 데이터와 로컬 저장.
 *
 *  - 테소로 칩: 적 격파 · 스테이지 클리어 · 런 종료 시 얻는 영구 재화
 *  - 영구 강화 6종 (각 1~5레벨): 무료 초기화 시 전액 환불
 *  - 최고 기록 · 도감(만난 적 / 격파한 적 / 해금한 VIP 아이템 / 최고 황금갑옷 티어)
 *  - 설정(효과음·보이스 음량, 화면 흔들림, 데미지 숫자 팝업)
 *
 * 모든 상태는 localStorage 한 키에 JSON 으로 저장된다.
 */
import type { DuelPerks, DuelSettings, MetaEvent } from './model';

export const META_KEY = 'dice-kimochi-rush-meta-v1';
export const MAX_UPGRADE_LEVEL = 5;

export type UpgradeId = 'vitality' | 'pervert' | 'haki' | 'seed' | 'axe' | 'gambler';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  emoji: string;
  /** 한 줄 설명 (레벨당 효과) */
  desc: string;
  /** 현재 효과를 보여 줄 짧은 단위 */
  perLevel: string;
  /** 레벨 1→2→3→4→5 로 올릴 때 드는 테소로 칩 */
  costs: readonly [number, number, number, number, number];
}

export const UPGRADES: readonly UpgradeDef[] = [
  {
    id: 'vitality',
    name: '맷집 단련',
    emoji: '❤️',
    desc: '시작 최대 체력 +15 / 레벨',
    perLevel: '+15 HP',
    costs: [4, 7, 11, 16, 22],
  },
  {
    id: 'pervert',
    name: '변태 기질',
    emoji: '😍',
    desc: '기본 기모찌 획득량 +10% / 레벨',
    perLevel: '+10%',
    costs: [4, 7, 11, 16, 22],
  },
  {
    id: 'haki',
    name: '무장색 숙련',
    emoji: '🛡️',
    desc: '패기 게이지 회복 +12% / 레벨',
    perLevel: '+12%',
    costs: [4, 7, 11, 16, 22],
  },
  {
    id: 'seed',
    name: 'VIP 시드머니',
    emoji: '💰',
    desc: '스테이지 1 시작 골드 +8G / 레벨',
    perLevel: '+8 G',
    costs: [4, 7, 11, 16, 22],
  },
  {
    id: 'axe',
    name: '황금도끼 연마',
    emoji: '🪓',
    desc: '러시 기본 피해 +10% / 레벨',
    perLevel: '+10%',
    costs: [4, 7, 11, 16, 22],
  },
  {
    id: 'gambler',
    name: '도박사의 촉',
    emoji: '🎲',
    desc: '획득 테소로 칩 보너스 +15% / 레벨',
    perLevel: '+15%',
    costs: [4, 7, 11, 16, 22],
  },
] as const;

export const UPGRADE_MAP: Record<UpgradeId, UpgradeDef> = Object.fromEntries(
  UPGRADES.map(u => [u.id, u]),
) as Record<UpgradeId, UpgradeDef>;

export interface MetaCollection {
  /** 한 번이라도 마주친 밀짚모자 해적단 */
  metEnemies: string[];
  /** 한 번이라도 격파한 밀짚모자 해적단 */
  defeatedEnemies: string[];
  /** 한 번이라도 보유했던 VIP 상점 아이템 (14종) */
  unlockedItems: string[];
  /** 지금까지 해금한 가장 높은 황금갑옷 티어 (0~3) */
  unlockedArmor: number;
}

export interface MetaBest {
  /** 도달한 가장 높은 스테이지 (1부터) */
  stage: number;
  /** 한 런에서 격파한 최다 해적 수 */
  defeats: number;
}

export interface MetaState {
  chips: number;
  chipsEarnedTotal: number;
  upgrades: Record<UpgradeId, number>;
  best: MetaBest;
  collection: MetaCollection;
  /** 4스테이지 완전 클리어 여부 — 무한 모드 해금 조건 */
  cleared: boolean;
  /** 로비 쇼케이스에서 미리 입어 볼 황금갑옷 티어 (0~unlockedArmor) */
  previewArmor: number;
  settings: DuelSettings;
}

export function defaultSettings(): DuelSettings {
  return {
    sfxVolume: 1,
    voiceVolume: 1,
    screenShake: true,
    damageNumbers: true,
  };
}

export function defaultMeta(): MetaState {
  return {
    chips: 0,
    chipsEarnedTotal: 0,
    upgrades: { vitality: 0, pervert: 0, haki: 0, seed: 0, axe: 0, gambler: 0 },
    best: { stage: 0, defeats: 0 },
    collection: { metEnemies: [], defeatedEnemies: [], unlockedItems: [], unlockedArmor: 0 },
    cleared: false,
    previewArmor: 0,
    settings: defaultSettings(),
  };
}

const clampInt = (n: unknown, low: number, high: number, fallback = 0): number => {
  const value = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.max(low, Math.min(high, value));
};

const clampNum = (n: unknown, low: number, high: number, fallback: number): number => {
  const value = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  return Math.max(low, Math.min(high, value));
};

const uniqueStrings = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    if (typeof v === 'string' && v.length > 0 && !out.includes(v)) out.push(v);
  }
  return out;
};

/** 저장된 원시 JSON(또는 아무 값)을 안전한 MetaState 로 정규화한다. */
export function normalizeMeta(raw: unknown): MetaState {
  const base = defaultMeta();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Record<string, unknown>;

  const upgrades: Record<UpgradeId, number> = { ...base.upgrades };
  const rawUpgrades = (src.upgrades && typeof src.upgrades === 'object' ? src.upgrades : {}) as Record<string, unknown>;
  for (const def of UPGRADES) {
    upgrades[def.id] = clampInt(rawUpgrades[def.id], 0, MAX_UPGRADE_LEVEL, 0);
  }

  const rawBest = (src.best && typeof src.best === 'object' ? src.best : {}) as Record<string, unknown>;
  const rawCollection = (
    src.collection && typeof src.collection === 'object' ? src.collection : {}
  ) as Record<string, unknown>;
  const rawSettings = (
    src.settings && typeof src.settings === 'object' ? src.settings : {}
  ) as Record<string, unknown>;

  const unlockedArmor = clampInt(rawCollection.unlockedArmor, 0, 3, 0);

  return {
    chips: clampInt(src.chips, 0, Number.MAX_SAFE_INTEGER, 0),
    chipsEarnedTotal: clampInt(src.chipsEarnedTotal, 0, Number.MAX_SAFE_INTEGER, 0),
    upgrades,
    best: {
      stage: clampInt(rawBest.stage, 0, 9999, 0),
      defeats: clampInt(rawBest.defeats, 0, 4, 0),
    },
    collection: {
      metEnemies: uniqueStrings(rawCollection.metEnemies),
      defeatedEnemies: uniqueStrings(rawCollection.defeatedEnemies),
      unlockedItems: uniqueStrings(rawCollection.unlockedItems),
      unlockedArmor,
    },
    cleared: src.cleared === true,
    previewArmor: clampInt(src.previewArmor, 0, unlockedArmor, 0),
    settings: {
      sfxVolume: clampNum(rawSettings.sfxVolume, 0, 1, 1),
      voiceVolume: clampNum(rawSettings.voiceVolume, 0, 1, 1),
      screenShake: rawSettings.screenShake !== false,
      damageNumbers: rawSettings.damageNumbers !== false,
    },
  };
}

export interface MetaReadStorage {
  getItem(key: string): string | null;
}
export interface MetaWriteStorage {
  setItem(key: string, value: string): void;
}
export interface MetaRemoveStorage {
  removeItem(key: string): void;
}

function defaultStorage(): (MetaReadStorage & MetaWriteStorage & MetaRemoveStorage) | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* 샌드박스·프라이버시 모드 */
  }
  return null;
}

export function loadMeta(storage: MetaReadStorage | null = defaultStorage()): MetaState {
  if (!storage) return defaultMeta();
  try {
    const raw = storage.getItem(META_KEY);
    if (!raw) return defaultMeta();
    return normalizeMeta(JSON.parse(raw));
  } catch {
    return defaultMeta();
  }
}

export function saveMeta(meta: MetaState, storage: MetaWriteStorage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* 저장 공간이 막혀도 이번 런은 진행한다 */
  }
}

/** 세이브 데이터 초기화 — 저장 키를 지우고 기본값을 돌려준다. */
export function clearMeta(storage: MetaRemoveStorage | null = defaultStorage()): MetaState {
  if (storage) {
    try {
      storage.removeItem(META_KEY);
    } catch {
      /* 무시 */
    }
  }
  return defaultMeta();
}

// ───────────────────────────── 영구 강화 계산 ─────────────────────────────

/** 현재 레벨에서 다음 레벨로 올리는 비용 (최고 레벨이면 null) */
export function upgradeCost(id: UpgradeId, level: number): number | null {
  if (level >= MAX_UPGRADE_LEVEL) return null;
  return UPGRADE_MAP[id].costs[Math.max(0, Math.floor(level))] ?? null;
}

/** 지금까지 영구 강화에 쓴 칩 총액 — 무료 초기화 시 그대로 환불된다. */
export function totalUpgradeSpent(meta: MetaState): number {
  let sum = 0;
  for (const def of UPGRADES) {
    const lv = meta.upgrades[def.id];
    for (let i = 0; i < lv && i < def.costs.length; i++) sum += def.costs[i];
  }
  return sum;
}

/** 영구 강화 1레벨 구매. 성공하면 새 상태, 실패하면 원래 상태를 그대로 돌려준다. */
export function buyUpgrade(meta: MetaState, id: UpgradeId): MetaState {
  const level = meta.upgrades[id];
  const cost = upgradeCost(id, level);
  if (cost === null || meta.chips < cost) return meta;
  return {
    ...meta,
    chips: meta.chips - cost,
    upgrades: { ...meta.upgrades, [id]: level + 1 },
  };
}

/** 무료 초기화 — 모든 영구 강화를 0으로 되돌리고 쓴 칩을 전액 환불한다. */
export function resetUpgrades(meta: MetaState): MetaState {
  const refund = totalUpgradeSpent(meta);
  if (refund <= 0) return meta;
  const upgrades = { ...meta.upgrades };
  for (const def of UPGRADES) upgrades[def.id] = 0;
  return { ...meta, chips: meta.chips + refund, upgrades };
}

/** 해금한 범위 안에서만 미리 입어 볼 황금갑옷 티어를 고른다. */
export function selectPreviewArmor(meta: MetaState, tier: number): MetaState {
  const next = clampInt(tier, 0, meta.collection.unlockedArmor, 0);
  if (next === meta.previewArmor) return meta;
  return { ...meta, previewArmor: next };
}

/** 영구 강화 레벨 → DuelModel 이 읽는 실제 보너스 수치 */
export function perksFromMeta(meta: MetaState): DuelPerks {
  const lv = meta.upgrades;
  return {
    bonusHp: lv.vitality * 15,
    kimochiGainMult: 1 + lv.pervert * 0.1,
    hakiRegenMult: 1 + lv.haki * 0.12,
    startGold: lv.seed * 8,
    rushBaseMult: 1 + lv.axe * 0.1,
    chipBonusMult: 1 + lv.gambler * 0.15,
  };
}

// ───────────────────────────── 런 이벤트 → 메타 반영 ─────────────────────────────

function addUnique(list: string[], value: string): string[] {
  return list.includes(value) ? list : [...list, value];
}

/** DuelModel 이 보내는 이벤트를 메타 상태에 반영해 새 상태를 돌려준다. */
export function applyMetaEvent(meta: MetaState, ev: MetaEvent): MetaState {
  switch (ev.type) {
    case 'chips': {
      const amount = Math.max(0, Math.round(ev.amount));
      if (amount <= 0) return meta;
      return {
        ...meta,
        chips: meta.chips + amount,
        chipsEarnedTotal: meta.chipsEarnedTotal + amount,
      };
    }
    case 'meet': {
      const stage = Math.max(meta.best.stage, ev.stage);
      const metEnemies = addUnique(meta.collection.metEnemies, ev.enemy);
      if (stage === meta.best.stage && metEnemies === meta.collection.metEnemies) return meta;
      return {
        ...meta,
        best: { ...meta.best, stage },
        collection: { ...meta.collection, metEnemies },
      };
    }
    case 'defeat': {
      const stage = Math.max(meta.best.stage, ev.stage);
      const defeats = Math.max(meta.best.defeats, ev.runDefeats);
      const metEnemies = addUnique(meta.collection.metEnemies, ev.enemy);
      const defeatedEnemies = addUnique(meta.collection.defeatedEnemies, ev.enemy);
      return {
        ...meta,
        best: { stage, defeats },
        collection: { ...meta.collection, metEnemies, defeatedEnemies },
      };
    }
    case 'item': {
      const unlockedItems = addUnique(meta.collection.unlockedItems, ev.id);
      if (unlockedItems === meta.collection.unlockedItems) return meta;
      return { ...meta, collection: { ...meta.collection, unlockedItems } };
    }
    case 'armor': {
      const unlockedArmor = Math.max(meta.collection.unlockedArmor, clampInt(ev.tier, 0, 3, 0));
      if (unlockedArmor === meta.collection.unlockedArmor) return meta;
      return { ...meta, collection: { ...meta.collection, unlockedArmor } };
    }
    case 'runEnd': {
      const stage = Math.max(meta.best.stage, ev.stage, ev.result === 'win' ? 4 : 0);
      const defeats = Math.max(meta.best.defeats, ev.runDefeats);
      const cleared = meta.cleared || ev.result === 'win';
      return {
        ...meta,
        best: { ...meta.best, stage, defeats },
        cleared,
      };
    }
  }
}
