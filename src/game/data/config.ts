/** Balance numbers for the test prototype (mirrors README 3~6 sections). */

export const WORLD = { w: 980, h: 620 };

export const CFG = {
  maxHp: 100,
  maxKimochi: 100,

  playerSpeed: 268,
  playerRadius: 26,

  /** 무장색 패기: 0.25s 판정, 0.9s 쿨타임 (brief) */
  parryWindow: 0.25,
  parryCooldown: 0.9,

  /** 박치기 돌진 */
  headbuttCooldown: 2.0,
  headbuttDuration: 0.2,
  headbuttSpeed: 720,
  headbuttDamage: 14,

  /** 황금 도끼 피버 */
  feverDuration: 4,
  feverSlashTimes: [0, 1.15, 2.3],
  feverSlashDamage: 44,
  feverScoreMult: 2,

  /** 피격 등급별 수치 */
  jab: { hp: 1, kimochi: -5, hitstop: 0.03, shake: 2, score: 12, bubbleChance: 0.85 },
  heavy: { hp: 14, kimochi: 18, hitstop: 0.075, shake: 11, score: 140, bubbleChance: 1 },
  death: { hp: 40, kimochi: 0, hitstop: 0.14, shake: 18, score: 0 },

  parryKimochi: 25,
  parryScore: 500,

  /** HP 30% 이하에서 기모찌 획득 ×1.5 (벼랑 끝 쾌감) */
  lowHpThreshold: 0.3,
  lowHpKimochiMult: 1.5,

  /** 짤짤이 3연속 피격 시 추가 -5% */
  jabStreakPenalty: 5,
  jabStreakEvery: 3,

  waveDuration: 32,
  waveClearPause: 2.6,

  /** 기모찌 1% 초과분 = 100점 */
  overflowScorePerPercent: 100,
} as const;

export const WAVES = [
  {
    key: 'usopp' as const,
    name: '우솝',
    subtitle: '짤짤이 탄막',
    hint: '약한 탄은 흘려라 · 게이지가 깎인다',
    hp: 120,
    jabInterval: 1.15,
    jabBurst: 1,
    heavyInterval: 7.2,
    deathInterval: 0,
  },
  {
    key: 'franky' as const,
    name: '프랑키',
    subtitle: '강타 런처',
    hint: '금색 예고선은 몸으로 받아라 · 기모찌 +18%',
    hp: 130,
    jabInterval: 2.6,
    jabBurst: 3,
    heavyInterval: 3.8,
    deathInterval: 0,
  },
  {
    key: 'zoro' as const,
    name: '조로',
    subtitle: "'사자의 노래'",
    hint: '붉은 경고선만 패링하라 · 맞으면 -40 HP',
    hp: 150,
    jabInterval: 3.4,
    jabBurst: 2,
    heavyInterval: 4.6,
    deathInterval: 5.2,
  },
];
