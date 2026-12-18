/**
 * 글로벌 키보드 단축키 판정 도우미 (DKR-06 / DKR-07 / DKR-08).
 * DOM 과 분리해 두어 단위 테스트에서 그대로 검증한다.
 */

/** 지금 화면에 열려 있는 모달(role="dialog" + aria-modal)이 하나라도 있는지 (DKR-07) */
export function hasOpenDialog(doc: Pick<Document, 'querySelector'> | null | undefined): boolean {
  if (!doc) return false;
  return !!doc.querySelector('[role="dialog"][aria-modal="true"]');
}

/** 키 이벤트의 대상이 버튼·입력 같은 포커스 조작 요소인지 (DKR-08) */
export function isInteractiveTarget(target: EventTarget | null): boolean {
  const el = target as { closest?: (selector: string) => unknown } | null;
  if (!el || typeof el.closest !== 'function') return false;
  return !!el.closest(
    'button, a[href], input, select, textarea, summary, label, [role="button"], [role="tab"], [role="radio"], [contenteditable="true"]',
  );
}

export interface LobbyStartContext {
  /** 현재 게임 페이즈 — 로비('intro')일 때만 시작 키를 허용한다 */
  phase: string;
  /** 로비의 활성 탭 — 'sortie'(게임 시작) 탭일 때만 허용한다 */
  tab: string;
  /** keydown 이벤트의 target */
  target: EventTarget | null;
  /** 모달이 열려 있는지 */
  dialogOpen: boolean;
  /** 키 자동 반복(e.repeat) 여부 */
  repeat: boolean;
}

/**
 * 로비에서 글로벌 시작 키(Enter / Space 등)로 전투를 시작해도 되는지.
 * - DKR-07: 어떤 모달이라도 열려 있으면 차단
 * - DKR-08: 버튼·입력 요소에 포커스가 있으면 그 버튼의 기본 동작에 맡기고,
 *           '게임 시작' 탭이 아닐 때는 글로벌 시작 키를 쓰지 않는다
 */
export function canDispatchLobbyStart(ctx: LobbyStartContext): boolean {
  if (ctx.phase !== 'intro') return false;
  if (ctx.repeat) return false;
  if (ctx.dialogOpen) return false;
  if (ctx.tab !== 'sortie') return false;
  if (isInteractiveTarget(ctx.target)) return false;
  return true;
}
