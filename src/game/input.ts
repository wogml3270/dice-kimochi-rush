/** 키보드 입력 → 게임 모델 (WASD/방향키, SPACE, SHIFT, E, ESC/P, M). */
import type { GameModel } from './engine';

const MOVE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

export function attachKeyboard(model: GameModel, target: Window = window): () => void {
  const pressed = new Set<string>();

  const syncMove = () => {
    let x = 0;
    let y = 0;
    if (pressed.has('KeyA') || pressed.has('ArrowLeft')) x -= 1;
    if (pressed.has('KeyD') || pressed.has('ArrowRight')) x += 1;
    if (pressed.has('KeyW') || pressed.has('ArrowUp')) y -= 1;
    if (pressed.has('KeyS') || pressed.has('ArrowDown')) y += 1;
    model.setMove(x, y);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (MOVE_KEYS.has(e.code)) {
      e.preventDefault();
      pressed.add(e.code);
      syncMove();
      return;
    }
    if (e.repeat) return;
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        model.requestParry();
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        e.preventDefault();
        model.requestHeadbutt();
        break;
      case 'KeyE':
        e.preventDefault();
        model.requestFever();
        break;
      case 'Escape':
      case 'KeyP':
        e.preventDefault();
        model.togglePause();
        break;
      case 'KeyM':
        e.preventDefault();
        model.toggleMute();
        break;
      case 'Enter':
        if (model.phase === 'title' || model.phase === 'result') {
          e.preventDefault();
          model.start();
        }
        break;
      default:
        break;
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (!MOVE_KEYS.has(e.code)) return;
    pressed.delete(e.code);
    syncMove();
  };

  const onBlur = () => {
    pressed.clear();
    model.setMove(0, 0);
  };

  target.addEventListener('keydown', onKeyDown as EventListener);
  target.addEventListener('keyup', onKeyUp as EventListener);
  target.addEventListener('blur', onBlur);

  return () => {
    target.removeEventListener('keydown', onKeyDown as EventListener);
    target.removeEventListener('keyup', onKeyUp as EventListener);
    target.removeEventListener('blur', onBlur);
  };
}
