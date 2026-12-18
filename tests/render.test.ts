import { describe, expect, it } from 'vitest';
import { DuelModel, RULES, STAGES } from '../src/duel/model';
import { drawDuel, drawLobby, type Art } from '../src/duel/render';

/** 캔버스 2D 컨텍스트 목 — 그리기 호출이 예외 없이 끝나는지 확인한다. */
function mockCtx(): { ctx: CanvasRenderingContext2D; calls: string[] } {
  const calls: string[] = [];
  const gradient = { addColorStop: () => {} };
  const state: Record<string, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
  };
  const methods = [
    'save',
    'restore',
    'translate',
    'rotate',
    'scale',
    'setTransform',
    'beginPath',
    'closePath',
    'moveTo',
    'lineTo',
    'arc',
    'ellipse',
    'arcTo',
    'rect',
    'fill',
    'stroke',
    'clip',
    'fillRect',
    'strokeRect',
    'setLineDash',
    'drawImage',
    'fillText',
    'strokeText',
    'quadraticCurveTo',
    'bezierCurveTo',
    'clearRect',
  ];
  const target: Record<string, unknown> = {
    ...state,
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    measureText: () => ({ width: 12 }),
  };
  for (const name of methods) {
    target[name] = (...args: unknown[]) => {
      calls.push(name + ':' + args.length);
    };
  }
  const ctx = new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop as string];
      return undefined;
    },
    set(t, prop, value) {
      t[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

function art(): Art {
  const img = { complete: true, naturalWidth: 1024, naturalHeight: 1024 } as unknown as HTMLImageElement;
  const sheets = [
    'dice-base-idle',
    'dice-base-hit',
    'dice-base-parry',
    'dice-base-taunt',
    'dice-base-rush',
    'dice-base-ko',
    'dice-armor-idle',
    'dice-armor-hit',
    'dice-armor-parry',
    'dice-armor-taunt',
    'dice-armor-rush',
    'dice-armor-ko',
    'franky-idle',
    'franky-attack',
    'franky-hurt',
    'sanji-idle',
    'sanji-attack',
    'sanji-hurt',
    'zoro-idle',
    'zoro-attack',
    'zoro-hurt',
    'luffy-idle',
    'luffy-attack',
    'luffy-hurt',
  ];
  return Object.fromEntries(sheets.map(n => [n, img])) as Art;
}

function model(stage: number) {
  const m = new DuelModel();
  if (stage === 0) m.start();
  else m.startAt(stage);
  return m;
}

describe('무대 렌더링', () => {
  it('모든 스테이지의 대기 화면을 예외 없이 그린다', () => {
    for (let i = 0; i < STAGES.length; i++) {
      const { ctx, calls } = mockCtx();
      const m = model(i);
      expect(() => drawDuel(ctx, m, art(), 1280, 720, false)).not.toThrow();
      expect(calls).toContain('drawImage:9');
    }
  });

  it('패기·저스트·피격·러시·KO 화면을 모두 그린다', () => {
    const { ctx } = mockCtx();
    const m = model(0);

    // 예고 중
    m.nextAttackAt = m.time;
    for (let i = 0; i < 30; i++) m.step(1 / 240);
    expect(() => drawDuel(ctx, m, art(), 1280, 720, false)).not.toThrow();

    // 가드
    m.pressGuard();
    expect(() => drawDuel(ctx, m, art(), 1280, 720, false)).not.toThrow();

    // 저스트 패기 연출
    m.kimochi = RULES.maxKimochi;
    expect(() => drawDuel(ctx, m, art(), 1280, 720, false)).not.toThrow();

    // 러시 연타
    m.startRush();
    m.mash();
    expect(() => drawDuel(ctx, m, art(), 1280, 720, false)).not.toThrow();

    // 피격 연출
    const hurt = model(3);
    hurt.enemyHp = 3;
    hurt.kimochi = RULES.maxKimochi;
    hurt.startRush();
    hurt.mash();
    expect(() => drawDuel(ctx, hurt, art(), 1280, 720, true)).not.toThrow();
    expect(['shop', 'win']).toContain(hurt.phase);
  });

  it('모션 감소 옵션에서도 그린다', () => {
    const { ctx } = mockCtx();
    const m = model(1);
    m.haki = 0;
    m.pressGuard();
    expect(() => drawDuel(ctx, m, art(), 480, 480, true)).not.toThrow();
  });
});

/** fillText 로 실제 그려진 문자열을 모아 두는 목 */
function textCtx(): { ctx: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = [];
  const gradient = { addColorStop: () => {} };
  const target: Record<string, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    measureText: () => ({ width: 12 }),
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    setTransform: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    arcTo: () => {},
    rect: () => {},
    fill: () => {},
    stroke: () => {},
    clip: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    setLineDash: () => {},
    drawImage: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    clearRect: () => {},
    fillText: (text: string) => {
      texts.push(text);
    },
    strokeText: () => {},
  };
  return { ctx: target as unknown as CanvasRenderingContext2D, texts };
}

describe('로비 쇼케이스 · 설정 반영 렌더링', () => {
  it('로비 쇼케이스는 황금갑옷 부위 0~4개 조합 모두 예외 없이 그린다', () => {
    const combos = [[], ['pauldron'], ['cuirass'], ['gauntlet'], ['greaves'], ['pauldron', 'cuirass', 'gauntlet'], ['pauldron', 'cuirass', 'gauntlet', 'greaves']] as const;
    for (const parts of combos) {
      for (const reduced of [false, true]) {
        const { ctx, calls } = mockCtx();
        expect(() => drawLobby(ctx, art(), { parts: [...parts], clock: 1.2, reduced }, 1280, 640)).not.toThrow();
        expect(calls).toContain('drawImage:9');
      }
    }
  });

  it('데미지 숫자 팝업 OFF면 −피해·+기모찌 수치만 사라지고 대사 팝업은 남는다', () => {
    const m = model(0);
    m.popups = [
      { x: 240, y: 200, text: '−13', tone: 'red', at: m.clock, size: 18, life: 0.8 },
      { x: 240, y: 220, text: '기모찌 +21', tone: 'gold', at: m.clock, size: 15, life: 0.8 },
      { x: 240, y: 240, text: '기모찌~~~!!', tone: 'pink', at: m.clock, size: 19, life: 0.8 },
    ];

    const on = textCtx();
    m.setSettings({ damageNumbers: true });
    drawDuel(on.ctx, m, art(), 480, 480, false);
    expect(on.texts).toContain('−13');
    expect(on.texts).toContain('기모찌 +21');
    expect(on.texts).toContain('기모찌~~~!!');

    const off = textCtx();
    m.setSettings({ damageNumbers: false });
    drawDuel(off.ctx, m, art(), 480, 480, false);
    expect(off.texts).not.toContain('−13');
    expect(off.texts).not.toContain('기모찌 +21');
    expect(off.texts).toContain('기모찌~~~!!');
  });
});
