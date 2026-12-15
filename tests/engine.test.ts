import { describe, expect, it } from 'vitest';
import { CFG } from '../src/game/data/config';
import { GameModel } from '../src/game/engine';
import { spawnJab } from '../src/game/entities/projectiles';

const STEP = 1 / 60;

function run(model: GameModel, seconds: number): void {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) model.update(STEP);
}

describe('게임 모델 통합 흐름', () => {
  it('시작하면 웨이브 1이 열린다', () => {
    const model = new GameModel();
    expect(model.phase).toBe('title');
    model.start();
    expect(model.phase).toBe('playing');
    expect(model.waveIndex).toBe(0);
    expect(model.enemy?.name).toBe('우솝');
    expect(model.hp).toBe(100);
  });

  it('웨이브 타이머가 끝나면 클리어 → 다음 웨이브로 넘어간다', () => {
    const model = new GameModel();
    model.start();
    model.waveTime = CFG.waveDuration - 0.005;
    model.update(STEP);
    expect(model.phase).toBe('waveClear');

    run(model, 3);
    expect(model.phase).toBe('playing');
    expect(model.waveIndex).toBe(1);
    expect(model.enemy?.name).toBe('프랑키');
  });

  it('3웨이브를 모두 넘기면 결과 화면(승리)', () => {
    const model = new GameModel();
    model.start();
    for (let i = 0; i < 3; i += 1) {
      model.waveTime = CFG.waveDuration - 0.005;
      model.update(STEP);
      run(model, 3);
    }
    expect(model.phase).toBe('result');
    expect(model.resultWin).toBe(true);
    expect(model.score).toBeGreaterThan(0);
  });

  it('짤짤이에 맞으면 HP -1, 기모찌 하락', () => {
    const model = new GameModel();
    model.start();
    model.kimochi = 50;
    model.projectiles = [];
    model.projectiles.push(
      spawnJab({ x: model.player.x - 30, y: model.player.y }, { x: model.player.x, y: model.player.y }),
    );
    const hp = model.hp;
    run(model, 0.6);
    expect(model.hp).toBe(hp - 1);
    expect(model.kimochi).toBeLessThan(50);
  });

  it('패기 판정 중에는 짤짤이를 튕겨 피해가 없다', () => {
    const model = new GameModel();
    model.start();
    model.projectiles = [];
    model.requestParry();
    model.projectiles.push(
      spawnJab({ x: model.player.x - 30, y: model.player.y }, { x: model.player.x, y: model.player.y }),
    );
    const hp = model.hp;
    run(model, 0.15);
    expect(model.hp).toBe(hp);
  });

  it('게이지 100%에서만 피버가 발동하고 무적이 된다', () => {
    const model = new GameModel();
    model.start();
    model.kimochi = 60;
    model.requestFever();
    expect(model.fever.time).toBe(0);

    model.kimochi = 100;
    model.requestFever();
    expect(model.fever.time).toBeGreaterThan(0);
    expect(model.kimochi).toBe(0);
  });

  it('HP가 0이 되면 KO 결과 화면', () => {
    const model = new GameModel();
    model.start();
    model.projectiles = [];
    model.hp = 1;
    model.projectiles.push(
      spawnJab({ x: model.player.x - 30, y: model.player.y }, { x: model.player.x, y: model.player.y }),
    );
    run(model, 0.6);
    expect(model.hp).toBe(0);
    expect(model.phase).toBe('result');
    expect(model.resultWin).toBe(false);
  });
});
