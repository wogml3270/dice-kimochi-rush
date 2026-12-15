import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderArena, type SpriteSet } from '../src/game/arena';
import { GameModel } from '../src/game/engine';
import { createEnemy } from '../src/game/entities/enemies';
import { spawnDeath, spawnHeavy, spawnJab } from '../src/game/entities/projectiles';
import type { EnemyKey } from '../src/game/types';

const diceSprites: SpriteSet = { idle: null, hit: null, parry: null, headbutt: null, fever: null, ko: null };

function draw(model: GameModel): string[] {
  const images: string[] = [];
  class LoadedImage {
    src = '';
    complete = true;
    naturalWidth = 140;
    naturalHeight = 165;
  }
  vi.stubGlobal('Image', LoadedImage);
  const gradient = { addColorStop: () => {} };
  const ctx = new Proxy({
    drawImage(img: LoadedImage) { images.push(img.src); },
    measureText() { return { width: 52 }; },
    createLinearGradient() { return gradient; },
    createRadialGradient() { return gradient; },
  }, { get: (target, prop) => Reflect.get(target, prop) ?? (() => {}) });
  renderArena(ctx as unknown as CanvasRenderingContext2D, model, diceSprites, 960, 640, 1);
  return images.map(url => url.split('/').pop() ?? '');
}

function scenario(key: EnemyKey): GameModel {
  const model = new GameModel();
  model.start();
  model.enemy = createEnemy(key, key, 'test', 100, 440, 235);
  return model;
}

afterEach(() => vi.unstubAllGlobals());

describe('arena combat artwork', () => {
  it('renders wave 1 character and decorative dice barrel art', () => {
    expect(draw(scenario('usopp'))).toEqual(expect.arrayContaining(['enemy-usopp.png', 'dice-barrel.svg']));
  });

  it('switches Franky to the charge pose, then uses the fired heavy art and resets his pose', () => {
    const model = scenario('franky');
    const projectile = spawnHeavy({ x: 440, y: 275 }, { x: 460, y: 490 });
    model.projectiles = [projectile];
    expect(draw(model)).toContain('enemy-franky-charge.png');
    projectile.fired = true;
    expect(draw(model)).toEqual(expect.arrayContaining(['enemy-franky.png', 'shot-heavy.svg']));
  });

  it('uses Zoro’s crouch and live slash art; stagger overrides the charge sprite', () => {
    const model = scenario('zoro');
    const projectile = spawnDeath({ x: 440, y: 275 }, { x: 460, y: 490 });
    model.projectiles = [projectile];
    expect(draw(model)).toContain('enemy-zoro-charge.png');
    projectile.fired = true;
    expect(draw(model)).toEqual(expect.arrayContaining(['enemy-zoro-charge.png', 'slash-death.svg']));
    if (model.enemy) model.enemy.stagger = 1;
    expect(draw(model)).toContain('enemy-zoro.png');
  });

  it('uses small projectile art only after launch', () => {
    const model = scenario('usopp');
    const projectile = spawnJab({ x: 440, y: 275 }, { x: 460, y: 490 });
    model.projectiles = [projectile];
    expect(draw(model)).not.toContain('shot-jab.svg');
    projectile.fired = true;
    expect(draw(model)).toContain('shot-jab.svg');
  });
});
