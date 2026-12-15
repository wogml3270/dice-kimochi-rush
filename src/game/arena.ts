/**
 * Canvas 2D 렌더러: 그랑 테소로 VIP룸 아레나, 다이스, 적 스프라이트, 공격 예고선, 연출.
 * 게임 로직은 engine.ts에 있고, 여기서는 model을 읽어 그리기만 한다.
 */
import type { GameModel } from './engine';
import type { Enemy } from './entities/enemies';
import type { EnemyKey } from './types';
import { deathLineEnd, type Projectile } from './entities/projectiles';
import { isFeverActive } from './systems/fever';
import { isParryActive } from './systems/parry';

export interface SpriteSet {
  idle: HTMLImageElement | null;
  hit: HTMLImageElement | null;
  parry: HTMLImageElement | null;
  headbutt: HTMLImageElement | null;
  fever: HTMLImageElement | null;
  ko: HTMLImageElement | null;
}

const GOLD = '#F5C542';
const GOLD_LIGHT = '#FFF3C4';
const MAGENTA = '#FF3FA4';
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';

export function renderArena(
  ctx: CanvasRenderingContext2D,
  model: GameModel,
  sprites: SpriteSet,
  cssW: number,
  cssH: number,
  dpr: number,
): void {
  preloadArenaArt();
  const { w, h } = model.world;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = '#05050A';
  ctx.fillRect(0, 0, cssW, cssH);

  const scale = Math.min(cssW / w, cssH / h);
  const offX = (cssW - w * scale) / 2;
  const offY = (cssH - h * scale) / 2;

  ctx.save();
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();

  const shake = model.shake;
  if (shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    ctx.rotate(((Math.random() - 0.5) * shake) / 900);
  }

  drawBackground(ctx, model);
  drawArenaFloor(ctx, model);
  drawTelegraphs(ctx, model);
  drawEnemies(ctx, model);
  drawPlayer(ctx, model, sprites);
  drawProjectiles(ctx, model);
  drawEffects(ctx, model);
  drawOverlays(ctx, model);

  ctx.restore();

  // 레터박스 마감
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#05050A';
  if (offX > 0.5) {
    ctx.fillRect(0, 0, offX, cssH);
    ctx.fillRect(cssW - offX, 0, offX, cssH);
  }
  if (offY > 0.5) {
    ctx.fillRect(0, 0, cssW, offY);
    ctx.fillRect(0, cssH - offY, cssW, offY);
  }
}

// ------------------------------------------------------------------ background

function drawBackground(ctx: CanvasRenderingContext2D, model: GameModel): void {
  const { w, h } = model.world;
  const fever = isFeverActive(model.fever);

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0A0712');
  g.addColorStop(0.42, '#1A1024');
  g.addColorStop(1, '#07060C');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  if (fever) {
    const bloom = ctx.createRadialGradient(model.player.x, model.player.y, 10, model.player.x, model.player.y, 420);
    bloom.addColorStop(0, 'rgba(245,197,66,0.35)');
    bloom.addColorStop(0.5, 'rgba(245,197,66,0.10)');
    bloom.addColorStop(1, 'rgba(245,197,66,0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, w, h);
  }

  // 뒤쪽 아치 홀
  ctx.save();
  ctx.strokeStyle = 'rgba(245,197,66,0.18)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.34 + i * 34, 210 + i * 56, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }
  ctx.restore();

  // 네온 띠
  ctx.save();
  const neon = ctx.createLinearGradient(0, 0, w, 0);
  neon.addColorStop(0, 'rgba(255,63,164,0)');
  neon.addColorStop(0.5, 'rgba(255,63,164,0.75)');
  neon.addColorStop(1, 'rgba(255,63,164,0)');
  ctx.fillStyle = neon;
  ctx.fillRect(0, 40, w, 3);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(0, h * 0.5 - 140, w, 2);
  ctx.restore();

  // 스포트라이트
  for (const sx of [w * 0.16, w * 0.5, w * 0.84]) {
    const beam = ctx.createLinearGradient(sx, 0, sx, h * 0.8);
    const alpha = fever ? 0.16 : 0.09;
    beam.addColorStop(0, `rgba(245,197,66,${alpha})`);
    beam.addColorStop(1, 'rgba(245,197,66,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(sx - 26, 0);
    ctx.lineTo(sx + 26, 0);
    ctx.lineTo(sx + 150, h * 0.78);
    ctx.lineTo(sx - 150, h * 0.78);
    ctx.closePath();
    ctx.fill();
  }

  // 등벽의 거대 룰렛 (적 뒤쪽, HUD와 겹치지 않게 낮은 대비)
  drawRoulette(ctx, w / 2, model.arena.y + 44, fever, 168, 0.2);
  drawDiceSculpture(ctx, 76, model.arena.y - 46, 48, model.time);
  drawDiceSculpture(ctx, w - 76, model.arena.y - 46, 48, model.time + 1.4);
}

function drawRoulette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  fever: boolean,
  radius = 40,
  alpha = 1,
): void {
  const speed = fever ? 0.9 : 0.16;
  const t = performance.now() / 1000;
  const r = radius;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(t * speed);
  for (let i = 0; i < 16; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, (i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(245,197,66,0.42)' : 'rgba(255,63,164,0.3)';
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(245,197,66,0.6)';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const ang = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * (r + 6), cy + Math.sin(ang) * (r + 6));
    ctx.lineTo(cx + Math.cos(ang) * (r + 16), cy + Math.sin(ang) * (r + 16));
    ctx.strokeStyle = 'rgba(255,63,164,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,243,196,0.75)';
  ctx.fill();
  ctx.restore();
}

function drawDiceSculpture(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, t: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(t) * 4);
  ctx.rotate(Math.sin(t * 0.6) * 0.12);
  ctx.globalAlpha = 0.65;
  drawProp(ctx, 'dice-barrel', 0, 0, size, size);
  ctx.restore();
}

function drawArenaFloor(ctx: CanvasRenderingContext2D, model: GameModel): void {
  const a = model.arena;
  const cx = a.x + a.w / 2;
  const cy = a.y + a.h / 2;
  const rx = a.w / 2 + 10;
  const ry = a.h / 2 + 10;

  ctx.save();
  const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(rx, ry));
  grad.addColorStop(0, 'rgba(59,40,18,0.95)');
  grad.addColorStop(0.62, 'rgba(32,22,12,0.94)');
  grad.addColorStop(1, 'rgba(12,9,6,0.96)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(245,197,66,0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(245,197,66,0.16)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 3; i += 1) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * (1 - i * 0.16), ry * (1 - i * 0.16), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 금박 타일 느낌의 방사선
  ctx.strokeStyle = 'rgba(245,197,66,0.07)';
  for (let i = 0; i < 24; i += 1) {
    const ang = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rx * 0.2, cy + Math.sin(ang) * ry * 0.2);
    ctx.lineTo(cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry);
    ctx.stroke();
  }

  // 흩어진 칩/카드
  const spots: Array<[number, number, number, string]> = [
    [-0.62, 0.42, 8, GOLD],
    [-0.4, -0.55, 7, MAGENTA],
    [0.55, 0.5, 9, GOLD_LIGHT],
    [0.68, -0.4, 7, GOLD],
    [0.08, 0.66, 8, '#7B4DFF'],
    [-0.72, -0.12, 7, GOLD_LIGHT],
    [0.36, -0.68, 6, MAGENTA],
  ];
  for (const [fx, fy, r, color] of spots) {
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(cx + fx * rx * 0.8, cy + fy * ry * 0.8, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 카드 두 장
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = '#F2EDE0';
  for (const [fx, fy, rot] of [
    [-0.3, 0.62, 0.4],
    [0.62, 0.16, -0.7],
  ] as Array<[number, number, number]>) {
    ctx.save();
    ctx.translate(cx + fx * rx * 0.8, cy + fy * ry * 0.8);
    ctx.rotate(rot);
    roundRect(ctx, -9, -13, 18, 26, 3);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ------------------------------------------------------------------- telegraph

function drawTelegraphs(ctx: CanvasRenderingContext2D, model: GameModel): void {
  const t = model.time;
  for (const p of model.projectiles) {
    if (p.fired) continue;

    if (p.kind === 'death') {
      const progress = 1 - p.telegraph / p.telegraphTotal;
      const end = deathLineEnd(p, model.arena);
      ctx.save();
      ctx.translate(p.origin.x, p.origin.y);
      ctx.rotate(p.angle);
      const len = Math.hypot(end.x - p.origin.x, end.y - p.origin.y);
      // 흐릿한 경고 영역
      ctx.fillStyle = `rgba(255,45,45,${0.1 + progress * 0.2})`;
      ctx.fillRect(0, -26, len, 52);
      // 경고선 점멸
      const blink = 0.45 + Math.sin(t * 26) * 0.15 + progress * 0.45;
      ctx.strokeStyle = `rgba(255,60,60,${Math.min(1, blink)})`;
      ctx.lineWidth = 2 + progress * 3;
      ctx.setLineDash([16, 10]);
      ctx.lineDashOffset = -t * 120;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      // 가장 밝아지는 순간
      if (progress > 0.82) {
        ctx.strokeStyle = `rgba(255,235,235,${(progress - 0.82) / 0.18})`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, 0);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.fillStyle = `rgba(255,70,70,${0.75 + Math.sin(t * 18) * 0.2})`;
      ctx.font = `900 22px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('!', p.origin.x, p.origin.y + 46);
      ctx.restore();
      continue;
    }

    if (p.kind === 'heavy') {
      const end = deathLineEnd(p, model.arena);
      const progress = 1 - p.telegraph / p.telegraphTotal;
      ctx.save();
      ctx.translate(p.origin.x, p.origin.y);
      ctx.rotate(p.angle);
      const len = Math.hypot(end.x - p.origin.x, end.y - p.origin.y);
      ctx.fillStyle = `rgba(245,197,66,${0.05 + progress * 0.12})`;
      ctx.fillRect(0, -22, len, 44);
      ctx.strokeStyle = `rgba(245,197,66,${0.35 + progress * 0.5})`;
      ctx.lineWidth = 2 + progress * 2;
      ctx.setLineDash([14, 12]);
      ctx.lineDashOffset = -t * 90;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------- enemy

function drawEnemies(ctx: CanvasRenderingContext2D, model: GameModel): void {
  const e = model.enemy;
  if (!e) return;

  ctx.save();
  // 뒤쪽 광원 (어두운 실루엣을 배경과 분리)
  const halo = ctx.createRadialGradient(e.x, e.y - 10, 10, e.x, e.y - 10, 190);
  halo.addColorStop(0, 'rgba(255,63,164,0.18)');
  halo.addColorStop(0.55, 'rgba(120,60,140,0.10)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(e.x, e.y - 10, 190, 0, Math.PI * 2);
  ctx.fill();

  // 그림자
  ctx.beginPath();
  ctx.ellipse(e.x, e.y + 86, 70, 16, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();

  drawEnemySprite(ctx, model, e);
  drawNamePlate(ctx, e);
  drawEnemyHpBar(ctx, e);
  ctx.restore();
}

const ENEMY_ART = {
  usopp: { idle: 'enemy-usopp', height: 165, face: -1 },
  franky: { idle: 'enemy-franky', charge: 'enemy-franky-charge', height: 176, chargeHeight: 166, face: -1, chargeFace: 1 },
  zoro: { idle: 'enemy-zoro', charge: 'enemy-zoro-charge', height: 171, chargeHeight: 135, face: 1, chargeFace: 1 },
} as const satisfies Record<EnemyKey, { idle: string; charge?: string; height: number; chargeHeight?: number; face: number; chargeFace?: number }>;

const ART = new Map<string, HTMLImageElement>();

function preloadArenaArt(): void {
  if (ART.size) return;
  for (const art of Object.values(ENEMY_ART)) {
    getArt(art.idle);
    if ('charge' in art) getArt(art.charge);
  }
  for (const name of ['dice-barrel', 'shot-jab', 'shot-heavy', 'slash-death']) {
    getArt(name, 'arena', 'svg');
  }
}

function getArt(name: string, folder = 'sprites', ext = 'png'): HTMLImageElement | undefined {
  const key = `${folder}/${name}.${ext}`;
  let image = ART.get(key);
  if (!image) {
    image = new Image();
    image.src = `${import.meta.env.BASE_URL}assets/${key}`;
    ART.set(key, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : undefined;
}

function drawProp(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const img = getArt(name, 'arena', 'svg');
  if (!img) return;
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
}

function drawEnemySprite(ctx: CanvasRenderingContext2D, model: GameModel, e: Enemy): void {
  const art = ENEMY_ART[e.key];
  const staggered = e.stagger > 0;
  const charging = !staggered && model.projectiles.some(p =>
    !p.dead && (!p.fired || p.kind === 'death') &&
    Math.hypot(p.origin.x - e.x, p.origin.y - (e.y + 40)) < 86 &&
    (e.key === 'usopp' || (e.key === 'franky' && p.kind === 'heavy') || (e.key === 'zoro' && p.kind === 'death')),
  );
  const idle = getArt(art.idle);
  const charge = 'charge' in art ? getArt(art.charge) : undefined;
  const img = (charging ? charge ?? idle : idle) ?? charge;
  if (!img) return;

  const chargePose = img === charge && 'chargeHeight' in art;
  const height = chargePose ? art.chargeHeight : art.height;
  const facing = chargePose ? art.chargeFace : art.face;
  const drawW = Math.round(height * img.naturalWidth / img.naturalHeight);
  const drawX = -Math.round(drawW / 2);
  const drawY = 82 - height;
  const lean = staggered ? 0.10 : charging && !charge ? -0.085 : 0;

  ctx.save();
  ctx.translate(Math.round(e.x), Math.round(e.y) + (staggered ? 7 : 0));
  ctx.scale(facing, 1);
  ctx.rotate(lean);
  ctx.imageSmoothingEnabled = false;
  if (e.flash > 0) {
    ctx.filter = `brightness(${1 + e.flash * 0.6})`;
  }
  if (charging) {
    ctx.shadowColor = e.key === 'zoro' ? '#FF394B' : e.key === 'franky' ? '#F5C542' : '#D7DBEC';
    ctx.shadowBlur = 13;
  }
  ctx.drawImage(img, drawX, drawY, drawW, height);
  ctx.restore();
}

function drawNamePlate(ctx: CanvasRenderingContext2D, e: Enemy): void {
  const y = e.y - 128;
  ctx.save();
  ctx.font = `900 20px ${FONT}`;
  const nameW = ctx.measureText(e.name).width;
  ctx.font = `700 13px ${FONT}`;
  const subW = ctx.measureText(e.subtitle).width;
  const w = Math.max(nameW, subW) + 34;
  roundRect(ctx, e.x - w / 2, y - 40, w, 50, 12);
  ctx.fillStyle = 'rgba(9,8,14,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245,197,66,0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = `900 20px ${FONT}`;
  ctx.fillText(e.name, e.x, y - 17);
  ctx.fillStyle = 'rgba(255,63,164,0.95)';
  ctx.font = `700 13px ${FONT}`;
  ctx.fillText(e.subtitle, e.x, y - 1);
  ctx.restore();
}

function drawEnemyHpBar(ctx: CanvasRenderingContext2D, e: Enemy): void {
  const w = 150;
  const x = e.x - w / 2;
  const y = e.y - 104;
  const ratio = Math.max(0, e.hp / e.maxHp);
  ctx.save();
  roundRect(ctx, x, y, w, 8, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fill();
  if (ratio > 0) {
    roundRect(ctx, x, y, Math.max(3, w * ratio), 8, 4);
    ctx.fillStyle = ratio > 0.35 ? MAGENTA : '#FF6B6B';
    ctx.fill();
  }
  ctx.restore();
}

// --------------------------------------------------------------------- player

function drawPlayer(ctx: CanvasRenderingContext2D, model: GameModel, sprites: SpriteSet): void {
  const p = model.player;
  const fever = isFeverActive(model.fever);
  const parry = isParryActive(model.parry);

  // 피버 오라
  if (fever) {
    const g = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, 150);
    g.addColorStop(0, 'rgba(245,197,66,0.42)');
    g.addColorStop(0.55, 'rgba(245,197,66,0.16)');
    g.addColorStop(1, 'rgba(245,197,66,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 150, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(model.time * 1.6);
    ctx.strokeStyle = 'rgba(255,233,168,0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 60, Math.sin(ang) * 60);
      ctx.lineTo(Math.cos(ang) * 108, Math.sin(ang) * 108);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 그림자
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 58, 46, 12, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fill();

  // 패기 오라 (흑적색)
  if (parry) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const pulse = 0.75 + Math.sin(model.time * 30) * 0.25;
    ctx.strokeStyle = `rgba(255,45,45,${0.85 * pulse})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(26,0,0,0.9)';
    ctx.lineWidth = 12;
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + model.time * 2;
      ctx.beginPath();
      ctx.arc(0, 0, 70, ang, ang + 0.32);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 잔상
  for (const a of p.afterimages) {
    const alpha = (a.life / a.maxLife) * 0.35;
    drawDiceSprite(ctx, sprites.idle, a.x, a.y, 156, a.facing, alpha, fever ? '#F5C542' : '#FF3FA4');
  }

  const img = pickSprite(sprites, model);
  drawDiceSprite(ctx, img, p.x, p.y, 156, p.facing, 1, null);

  // 피격 플래시 (가장자리만 붉게 번지는 링)
  if (p.hurtFlash > 0) {
    const k = Math.min(1, p.hurtFlash * 3.2);
    const g = ctx.createRadialGradient(p.x, p.y - 10, 20, p.x, p.y - 10, 96);
    g.addColorStop(0, 'rgba(255,59,59,0)');
    g.addColorStop(0.78, `rgba(255,59,59,${0.1 * k})`);
    g.addColorStop(1, `rgba(255,59,59,${0.26 * k})`);
    ctx.save();
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 10, 96, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function pickSprite(sprites: SpriteSet, model: GameModel): HTMLImageElement | null {
  if (model.phase === 'result' && !model.resultWin) return sprites.ko ?? sprites.hit;
  if (isFeverActive(model.fever)) return sprites.fever ?? sprites.idle;
  if (isParryActive(model.parry)) return sprites.parry ?? sprites.idle;
  if (model.player.dashTime > 0) return sprites.headbutt ?? sprites.idle;
  const expr = model.kimochi >= 80 ? 'fever' : model.kimochi >= 40 ? 'hit' : null;
  if (expr === 'fever') return sprites.fever ?? sprites.idle;
  if (expr === 'hit') return sprites.hit ?? sprites.idle;
  return sprites.idle;
}

function drawDiceSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  height: number,
  facing: number,
  alpha: number,
  tint: string | null,
): void {
  if (!img || !img.complete || img.naturalWidth === 0) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#F5C542';
    ctx.beginPath();
    ctx.arc(x, y, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  const w = (img.naturalWidth / img.naturalHeight) * height;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(facing < 0 ? -1 : 1, 1);
  if (tint) {
    ctx.shadowColor = tint;
    ctx.shadowBlur = 18;
  }
  ctx.drawImage(img, -w / 2, -height * 0.62, w, height);
  ctx.restore();
}

// ---------------------------------------------------------------- projectiles

function drawProjectiles(ctx: CanvasRenderingContext2D, model: GameModel): void {
  for (const p of model.projectiles) {
    if (p.kind === 'death') drawDeathSlash(ctx, p, model);
    else if (p.kind === 'heavy') drawHeavy(ctx, p, model);
    else drawJab(ctx, p);
  }
}

function drawJab(ctx: CanvasRenderingContext2D, p: Projectile): void {
  ctx.save();
  if (!p.fired) {
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#BFBFBF';
    ctx.beginPath();
    ctx.arc(p.origin.x + Math.cos(p.angle) * 26, p.origin.y + Math.sin(p.angle) * 26, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  const tx = p.x - p.vx * 0.035;
  const ty = p.y - p.vy * 0.035;
  const grad = ctx.createLinearGradient(tx, ty, p.x, p.y);
  grad.addColorStop(0, 'rgba(190,190,190,0)');
  grad.addColorStop(1, 'rgba(220,220,220,0.85)');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();

  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  drawProp(ctx, 'shot-jab', 0, 0, p.r * 2.8, p.r * 2.1);
  ctx.restore();
}

function drawHeavy(ctx: CanvasRenderingContext2D, p: Projectile, model: GameModel): void {
  ctx.save();
  if (!p.fired) {
    const progress = 1 - p.telegraph / p.telegraphTotal;
    // 발사구에 모이는 금색 구체
    ctx.translate(p.origin.x, p.origin.y);
    ctx.rotate(p.angle);
    const r = 6 + progress * 18;
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2.2);
    grad.addColorStop(0, 'rgba(255,243,196,0.95)');
    grad.addColorStop(0.45, 'rgba(245,197,66,0.6)');
    grad.addColorStop(1, 'rgba(245,197,66,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = GOLD_LIGHT;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r * 2.4);
  glow.addColorStop(0, 'rgba(255,243,196,0.95)');
  glow.addColorStop(0.45, 'rgba(245,197,66,0.55)');
  glow.addColorStop(1, 'rgba(245,197,66,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,243,196,0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  drawProp(ctx, 'shot-heavy', 0, 0, p.r * 2.55, p.r * 2.15);
  ctx.restore();

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(model.time * 3);
  ctx.strokeStyle = 'rgba(255,243,196,0.8)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    const ang = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * p.r * 1.2, Math.sin(ang) * p.r * 1.2);
    ctx.lineTo(Math.cos(ang) * p.r * 1.7, Math.sin(ang) * p.r * 1.7);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

function drawDeathSlash(ctx: CanvasRenderingContext2D, p: Projectile, model: GameModel): void {
  if (!p.fired) return;
  const t = 1 - p.life / 0.17;
  const end = deathLineEnd(p, model.arena);
  const len = Math.hypot(end.x - p.origin.x, end.y - p.origin.y);

  ctx.save();
  ctx.translate(p.origin.x, p.origin.y);
  ctx.rotate(p.angle);
  const alpha = Math.max(0, 1 - t);
  const thickness = 46 * (1 - t * 0.55);

  const grad = ctx.createLinearGradient(0, -thickness, 0, thickness);
  grad.addColorStop(0, 'rgba(255,45,45,0)');
  grad.addColorStop(0.5, `rgba(255,90,90,${alpha})`);
  grad.addColorStop(1, 'rgba(255,45,45,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, -thickness, len, thickness * 2);

  ctx.strokeStyle = `rgba(255,240,240,${alpha})`;
  ctx.lineWidth = 8 * (1 - t * 0.4);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(len, 0);
  ctx.stroke();

  ctx.globalAlpha = alpha;
  drawProp(ctx, 'slash-death', len / 2, 0, len, thickness * 2);
  ctx.restore();
}

// -------------------------------------------------------------------- effects

function drawEffects(ctx: CanvasRenderingContext2D, model: GameModel): void {
  const fx = model.effects;

  for (const c of fx.chips) {
    const alpha = Math.min(1, c.life / 0.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    roundRect(ctx, -c.size / 2, -c.size / 2, c.size, c.size, 2);
    ctx.fillStyle = c.color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  for (const s of fx.sparks) {
    const alpha = Math.max(0, s.life / s.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02);
    ctx.stroke();
    ctx.restore();
  }

  for (const r of fx.rings) {
    const alpha = Math.max(0, r.life / r.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.width;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const s of fx.slashes) {
    const t = 1 - s.life / s.maxLife;
    const alpha = Math.max(0, 1 - t);
    const half = s.length / 2;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.globalAlpha = alpha;

    // 초승달 모양 참격 궤적
    const grad = ctx.createLinearGradient(-half, 0, half, 0);
    grad.addColorStop(0, 'rgba(255,233,168,0)');
    grad.addColorStop(0.35, s.color);
    grad.addColorStop(0.7, s.inner);
    grad.addColorStop(1, 'rgba(255,233,168,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-half, 0);
    ctx.quadraticCurveTo(0, -s.width, half, 0);
    ctx.quadraticCurveTo(0, s.width * 0.32, -half, 0);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = s.color;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = s.inner;
    ctx.lineWidth = Math.max(1.5, s.width * 0.12 * (1 - t));
    ctx.beginPath();
    ctx.moveTo(-half, 0);
    ctx.quadraticCurveTo(0, -s.width * 0.72, half, 0);
    ctx.stroke();
    ctx.restore();
  }

  for (const t of fx.texts) {
    const alpha = Math.max(0, Math.min(1, t.life / 0.5));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${t.bold ? 900 : 700} ${t.size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
    ctx.restore();
  }

  for (const b of fx.bubbles) {
    drawBubble(ctx, b.x, b.y, b.text, b.mood, Math.min(1, b.life / 0.25));
  }

  if (fx.flashAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.6, fx.flashAlpha);
    ctx.fillStyle = fx.flashColor;
    ctx.fillRect(0, 0, model.world.w, model.world.h);
    ctx.restore();
  }
}

function drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, mood: string, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const size = mood === 'fever' ? 19 : 17;
  ctx.font = `900 ${size}px ${FONT}`;
  const w = ctx.measureText(text).width + 26;
  const h = size + 18;
  const bx = x - w / 2;
  const by = y - h;

  roundRect(ctx, bx, by, w, h, 12);
  ctx.fillStyle = 'rgba(255,252,240,0.96)';
  ctx.fill();
  ctx.strokeStyle = mood === 'ko' ? '#FF2D2D' : mood === 'parry' ? '#FF6B6B' : GOLD;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 꼬리
  ctx.beginPath();
  ctx.moveTo(x - 8, by + h - 1);
  ctx.lineTo(x + 2, by + h + 12);
  ctx.lineTo(x + 10, by + h - 1);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,252,240,0.96)';
  ctx.fill();

  ctx.fillStyle = mood === 'ko' ? '#B3121B' : '#2A1B0C';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, by + h / 2 + 1);
  ctx.restore();
}

// ------------------------------------------------------------------- overlays

function drawOverlays(ctx: CanvasRenderingContext2D, model: GameModel): void {
  const { w, h } = model.world;

  // 비네트
  const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  // 슬로모션(패링) 틴트
  if (model.slowmo > 0.05) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.35, model.slowmo * 0.4);
    ctx.fillStyle = '#5A0000';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // 피버 골든 프레임
  if (isFeverActive(model.fever)) {
    ctx.save();
    ctx.strokeStyle = 'rgba(245,197,66,0.7)';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.globalAlpha = 0.4 + Math.sin(model.time * 12) * 0.2;
    ctx.strokeStyle = GOLD_LIGHT;
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.restore();
  }

  // 피버 MAX 프롬프트
  if (model.phase === 'playing' && model.kimochi >= 100 && !isFeverActive(model.fever)) {
    const blink = 0.55 + Math.sin(model.time * 8) * 0.35;
    ctx.save();
    ctx.globalAlpha = blink;
    ctx.font = `900 26px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = GOLD_LIGHT;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 5;
    const text = 'E · 황금 도끼 피버';
    ctx.strokeText(text, w / 2, model.arena.y - 34);
    ctx.fillText(text, w / 2, model.arena.y - 34);
    ctx.restore();
  }

  // 웨이브 클리어 배너
  if (model.phase === 'waveClear') {
    const alpha = Math.min(1, (CFG_PAUSE - model.waveClearTimer) * 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,5,10,0.55)';
    ctx.fillRect(0, h * 0.36, w, 116);
    ctx.font = `900 54px ${FONT}`;
    ctx.fillStyle = GOLD;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 8;
    ctx.strokeText('WAVE CLEAR', w / 2, h * 0.46);
    ctx.fillText('WAVE CLEAR', w / 2, h * 0.46);
    ctx.font = `700 18px ${FONT}`;
    ctx.fillStyle = GOLD_LIGHT;
    ctx.fillText(model.enemy ? `${model.enemy.name} 격파` : '', w / 2, h * 0.46 + 36);
    ctx.restore();
  }
}

const CFG_PAUSE = 2.6;

// --------------------------------------------------------------------- utils

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
