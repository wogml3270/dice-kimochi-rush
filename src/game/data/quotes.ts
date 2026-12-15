/** 다이스의 피격 말풍선 대사 풀 (README 5.4). */

export const QUOTES = {
  jab: ['간지럽잖아!', '지금 간지러운데?', '하… 간지러.'],
  heavy: ['기모찌~!', '더 센 걸로!', '하하! 시원하네!'],
  finisher: ['아아—— 좋아…!'],
  death: ['아파… 이건 좀 아프네'],
  parry: ['읏—!'],
  fever: ['접대해 드리죠, 황금으로.'],
  ko: ['아파… 이건 좀 아프네'],
  waveClear: ['접대, 만족하셨습니까?'],
} as const;

export function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}
