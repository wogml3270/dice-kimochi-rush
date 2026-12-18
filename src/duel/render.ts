import { drawRaider } from './raiders';
import {
  DuelModel,
  RULES,
  SPOT,
  WORLD,
  ARMOR_PARTS,
  ARMOR_PART_IDS,
  clamp,
  mix,
  type ActiveAttack,
  type ArmorPartId,
  type FxTone,
} from './model';

const W = WORLD.w;
const H = WORLD.h;
const CX = W / 2;

/** 갑판 테두리(무대 프레임) — 전투 판정과는 무관한 장식 좌표 (와이드) */
const ARENA = { left: 26, right: W - 26, top: 148, bottom: H - 14 } as const;

const COL = {
  ink: '#0b0a12',
  gold: '#f2c261',
  pale: '#fff1c9',
  white: '#fff8ec',
};

const RGB: Record<FxTone, string> = {
  gold: '242,194,97',
  blue: '95,230,240',
  teal: '111,245,236',
  red: '255,84,104',
  white: '255,246,230',
  pink: '255,126,190',
};

const rgba = (tone: FxTone, a: number) => `rgba(${RGB[tone]},${clamp(a, 0, 1)})`;
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const base = import.meta.env.BASE_URL;

/** 다이스 모션 6종 — 베이스 시트와 부위별 오버레이 시트가 같은 이름 규칙을 쓴다 */
export const ARMOR_MOTIONS = ['idle', 'hit', 'parry', 'taunt', 'rush', 'ko'] as const;
export type ArmorMotion = (typeof ARMOR_MOTIONS)[number];

/** 부위별 오버레이를 겹치는 순서 (뒤에 올수록 위에 얹힌다) */
export const ARMOR_DRAW_ORDER: readonly ArmorPartId[] = ['cuirass', 'greaves', 'gauntlet', 'pauldron'];

export function armorSheetName(part: ArmorPartId, motion: string) {
  return `dice-armor-${part}-${motion}`;
}

/** 부위별 투명 오버레이 시트 24장 — 베이스 시트와 같은 4×4/256 그리드에 정렬돼 있다 */
export const ARMOR_OVERLAY_SHEETS: string[] = ARMOR_PART_IDS.flatMap(id => ARMOR_MOTIONS.map(m => armorSheetName(id, m)));

/** 무대에 올리는 16프레임 스프라이트 시트 (4×4, 셀 256px) */
export const SPRITE_SHEETS: string[] = [
  'dice-base-idle',
  'dice-base-hit',
  'dice-base-parry',
  'dice-base-taunt',
  'dice-base-rush',
  'dice-base-ko',
  ...ARMOR_OVERLAY_SHEETS,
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
] as const;

export type SheetName = (typeof SPRITE_SHEETS)[number];export type Art = Partial<Record<SheetName, HTMLImageElement>> & Record<string, HTMLImageElement>;

/** 시트 규격: 4열 × 4행 = 16프레임, 셀 256×256, 발 기준선 y=250 */
export const SHEET = { cols: 4, rows: 4, cell: 256, feet: 250, charHeight: 236, frames: 16 } as const;

export function loadDuelArt(): Art {
  const art: Art = {};
  const preview = new URLSearchParams(location.search).get('frames');
  for (const name of SPRITE_SHEETS) {
    if (name !== preview && (/^dice-.*-(rush|taunt)$/.test(name) || name === 'dice-armor-cuirass-idle')) continue;
    const img = new Image();
    img.src = base + 'assets/sprites/' + name + '.png';
    img.decoding = 'sync';
    art[name] = img;
  }
  return art;
}

type Ctx = CanvasRenderingContext2D;

// ───────────────────────────── primitive helpers ─────────────────────────────

function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  c.fill();
}

function ring(c: Ctx, x: number, y: number, r: number, color: string, w = 1, alpha = 1) {
  if (r <= 0) return;
  c.save();
  c.globalAlpha *= alpha;
  c.strokeStyle = color;
  c.lineWidth = w;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

function line(c: Ctx, x1: number, y1: number, x2: number, y2: number, color: string, w = 1) {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

function path(c: Ctx, pts: number[][], fill: string, stroke?: string, lw = 1.5) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = lw;
    c.lineJoin = 'round';
    c.stroke();
  }
}

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

function star(c: Ctx, x: number, y: number, points: number, outer: number, inner: number, color: string, rot = 0) {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const ang = rot - Math.PI / 2 + (i * Math.PI) / points;
    const px = x + Math.cos(ang) * r;
    const py = y + Math.sin(ang) * r;
    if (i) c.lineTo(px, py);
    else c.moveTo(px, py);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

function label(c: Ctx, value: string, x: number, y: number, color: string, size: number, strokeW = 5) {
  c.font = `900 ${size}px system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  c.strokeStyle = COL.ink;
  c.lineWidth = strokeW;
  c.strokeText(value, x, y);
  c.fillStyle = color;
  c.fillText(value, x, y);
}

// ───────────────────────────── ship deck backdrop ─────────────────────────────

let deck: HTMLCanvasElement | undefined;

function paintShip(c: Ctx) {
  const rnd = seeded(20261216);

  // Sky (0..96)
  const sky = c.createLinearGradient(0, 0, 0, 100);
  sky.addColorStop(0, '#0a0820');
  sky.addColorStop(0.45, '#24163c');
  sky.addColorStop(0.78, '#55294c');
  sky.addColorStop(1, '#a04e42');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, 100);

  // Setting sun glow on horizon
  const sun = c.createRadialGradient(CX, 92, 4, CX, 92, 130);
  sun.addColorStop(0, 'rgba(255,190,120,0.85)');
  sun.addColorStop(0.32, 'rgba(255,140,90,0.36)');
  sun.addColorStop(1, 'rgba(255,120,90,0)');
  c.fillStyle = sun;
  c.fillRect(CX - 190, 0, 380, 118);
  ellipse(c, CX, 86, 38, 26, 'rgba(255,205,140,0.85)');

  // Stars
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * 64;
    const sz = 0.5 + rnd() * 1.3;
    ellipse(c, x, y, sz, sz, `rgba(255,240,220,${0.25 + rnd() * 0.55})`);
  }

  // Ocean (86..136)
  const sea = c.createLinearGradient(0, 86, 0, 138);
  sea.addColorStop(0, '#173a4b');
  sea.addColorStop(0.4, '#0d2a3a');
  sea.addColorStop(1, '#071826');
  c.fillStyle = sea;
  c.fillRect(0, 86, W, 52);
  // sun reflection on water
  for (let i = 0; i < 9; i++) {
    const w = 62 - i * 4.4;
    const y = 96 + i * 4.0;
    ellipse(c, CX + Math.sin(i * 1.3) * 10, y, Math.max(3, w), 1.1, `rgba(255,180,120,${0.32 - i * 0.03})`);
  }

  // Ship aft wall / rail (y 130..158)
  const wall = c.createLinearGradient(0, 106, 0, 150);
  wall.addColorStop(0, '#3c2628');
  wall.addColorStop(1, '#241720');
  c.fillStyle = wall;
  c.fillRect(0, 108, W, 44);
  c.strokeStyle = 'rgba(18,10,14,0.6)';
  c.lineWidth = 1;
  for (let y = 116; y < 152; y += 9) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(W, y);
    c.stroke();
  }
  // mast behind (center)
  const mast = c.createLinearGradient(CX - 9, 0, CX + 9, 0);
  mast.addColorStop(0, '#2a1a1a');
  mast.addColorStop(0.5, '#6b4632');
  mast.addColorStop(1, '#2a1a1a');
  c.fillStyle = mast;
  c.fillRect(CX - 8, 0, 16, 112);
  c.fillStyle = 'rgba(0,0,0,0.28)';
  for (let y = 16; y < 110; y += 20) c.fillRect(CX - 8, y, 16, 2);
  // crow's nest
  path(c, [[CX - 24, 38], [CX + 24, 38], [CX + 16, 28], [CX - 16, 28]], '#4a3226', '#1a1014', 1.5);
  path(c, [[CX - 22, 38], [CX + 22, 38], [CX + 20, 47], [CX - 20, 47]], '#33211c', '#1a1014', 1.5);
  // rigging ropes
  c.strokeStyle = 'rgba(220,190,140,0.2)';
  c.lineWidth = 1;
  for (const [x1, y1, x2, y2] of [
    [CX - 8, 8, 70, 108],
    [CX + 8, 8, W - 70, 108],
    [CX - 4, 40, 150, 108],
    [CX + 4, 40, W - 150, 108],
  ]) {
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }

  // Rail top beam & posts
  c.fillStyle = '#5a3c2b';
  c.fillRect(0, 102, W, 9);
  c.fillStyle = '#8a6540';
  c.fillRect(0, 102, W, 2.5);
  c.fillStyle = 'rgba(0,0,0,0.45)';
  c.fillRect(0, 109.5, W, 2);
  for (let x = 24; x <= W - 20; x += 52) {
    c.fillStyle = '#3f2a22';
    c.fillRect(x - 4, 109, 8, 40);
    c.fillStyle = '#6d4c34';
    c.fillRect(x - 4, 109, 2.5, 40);
    ellipse(c, x, 105, 5, 4, '#c79a58');
    ellipse(c, x, 105, 2.2, 1.8, '#5a3c2b');
  }
  // rope swags between posts
  c.strokeStyle = 'rgba(214,178,120,0.5)';
  c.lineWidth = 1.6;
  for (let x = 24; x < W - 44; x += 52) {
    c.beginPath();
    c.moveTo(x, 116);
    c.quadraticCurveTo(x + 26, 132, x + 52, 116);
    c.stroke();
  }

  // ── Deck floor (y 150..440) ──
  const floor = c.createLinearGradient(0, 150, 0, H);
  floor.addColorStop(0, '#3a2a2b');
  floor.addColorStop(0.45, '#2d2126');
  floor.addColorStop(1, '#19131b');
  c.fillStyle = floor;
  c.fillRect(0, 150, W, H - 150);

  // Wooden planks (vertical strips) with staggered joints & grain
  const plankW = 46;
  const deckH = H - 150;
  for (let col = 0; col < Math.ceil(W / plankW); col++) {
    const x = col * plankW;
    const tint = 0.82 + rnd() * 0.3;
    c.fillStyle = `rgba(${Math.round(72 * tint)},${Math.round(50 * tint)},${Math.round(46 * tint)},0.55)`;
    c.fillRect(x, 150, plankW, deckH);
    for (let g = 0; g < 4; g++) {
      const gx = x + 5 + rnd() * (plankW - 10);
      c.strokeStyle = `rgba(20,12,14,${0.14 + rnd() * 0.14})`;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(gx, 152);
      c.bezierCurveTo(gx + rnd() * 6 - 3, 240, gx - rnd() * 6 + 3, 340, gx + rnd() * 4 - 2, H - 4);
      c.stroke();
    }
    c.fillStyle = 'rgba(10,6,10,0.62)';
    c.fillRect(x - 0.8, 150, 1.6, deckH);
    for (let row = 0; row < 4; row++) {
      const jy = 184 + row * 74 + (col % 2 ? 34 : 0);
      if (jy > H - 8) continue;
      c.fillStyle = 'rgba(10,6,10,0.5)';
      c.fillRect(x, jy, plankW, 1.4);
      ellipse(c, x + 6, jy + 5, 1.4, 1.4, 'rgba(230,200,150,0.45)');
      ellipse(c, x + plankW - 6, jy + 5, 1.4, 1.4, 'rgba(230,200,150,0.45)');
    }
  }

  // Arena boundary: outer brass frame + inner glow line + corner brackets
  const L = ARENA.left, R = ARENA.right, T = ARENA.top, B = ARENA.bottom;
  const ringLight = c.createRadialGradient(CX, 292, 40, CX, 292, 430);
  ringLight.addColorStop(0, 'rgba(255,190,120,0.10)');
  ringLight.addColorStop(0.7, 'rgba(255,170,110,0.03)');
  ringLight.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = ringLight;
  roundRect(c, L, T, R - L, B - T, 22);
  c.fill();

  c.save();
  roundRect(c, L, T, R - L, B - T, 22);
  c.strokeStyle = 'rgba(210,165,95,0.85)';
  c.lineWidth = 2.6;
  c.stroke();
  roundRect(c, L - 6, T - 6, R - L + 12, B - T + 12, 26);
  c.strokeStyle = 'rgba(120,80,60,0.8)';
  c.lineWidth = 1.4;
  c.stroke();
  roundRect(c, L + 8, T + 8, R - L - 16, B - T - 16, 16);
  c.strokeStyle = 'rgba(210,165,95,0.28)';
  c.lineWidth = 1.2;
  c.setLineDash([12, 8]);
  c.stroke();
  c.setLineDash([]);
  c.restore();

  // corner brackets
  for (const [cx, cy, sx, sy] of [[L, T, 1, 1], [R, T, -1, 1], [L, B, 1, -1], [R, B, -1, -1]] as const) {
    c.save();
    c.translate(cx, cy);
    c.scale(sx, sy);
    path(c, [[0, -10], [0, 30], [10, 30], [10, 22], [8, 22], [8, 8], [30, 8], [30, 0]], 'rgba(228,184,108,0.85)', 'rgba(20,12,14,0.6)', 1.2);
    ellipse(c, 8, 8, 2.6, 2.6, 'rgba(90,55,35,0.9)');
    c.restore();
  }

  // center deck emblem: compass rose + anchor (low contrast brass inlay, wide)
  c.save();
  c.translate(CX, 296);
  c.globalAlpha = 0.3;
  c.strokeStyle = '#d9b16c';
  c.lineWidth = 3;
  c.beginPath();
  c.ellipse(0, 0, 190, 104, 0, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 1.2;
  c.beginPath();
  c.ellipse(0, 0, 172, 92, 0, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([5, 7]);
  c.beginPath();
  c.ellipse(0, 0, 158, 84, 0, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  for (let i = 0; i < 8; i++) {
    c.save();
    c.rotate((i * Math.PI) / 4);
    const len = i % 2 ? 58 : 78;
    path(c, [[0, -len], [6, -10], [0, 0], [-6, -10]], i % 2 ? '#b58b55' : '#e2bd7c');
    c.restore();
  }
  c.strokeStyle = '#e2bd7c';
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  c.arc(0, -30, 7, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.moveTo(0, -22);
  c.lineTo(0, 32);
  c.moveTo(-15, -12);
  c.lineTo(15, -12);
  c.stroke();
  c.beginPath();
  c.arc(0, 8, 25, 0.15 * Math.PI, 0.85 * Math.PI);
  c.stroke();
  path(c, [[-28, 14], [-34, 28], [-18, 24]], '#e2bd7c');
  path(c, [[28, 14], [34, 28], [18, 24]], '#e2bd7c');
  c.strokeStyle = 'rgba(190,150,95,0.7)';
  c.lineWidth = 1.6;
  c.setLineDash([7, 4]);
  c.beginPath();
  c.ellipse(0, 0, 204, 112, 0, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  c.restore();

  // corner bollards
  for (const [bx, by] of [[44, 146], [W - 44, 146], [44, H - 30], [W - 44, H - 30]] as const) {
    ellipse(c, bx, by + 4, 12, 5, 'rgba(0,0,0,0.45)');
    roundRect(c, bx - 8, by - 12, 16, 18, 4);
    c.fillStyle = '#5a3c2b';
    c.fill();
    c.strokeStyle = '#1a1014';
    c.lineWidth = 1.4;
    c.stroke();
    ellipse(c, bx, by - 12, 9, 4.5, '#c79a58');
    ellipse(c, bx, by - 12, 4, 2, '#5a3c2b');
    c.strokeStyle = 'rgba(214,178,120,0.55)';
    c.lineWidth = 1.8;
    c.beginPath();
    c.ellipse(bx, by + 2, 11, 4, 0, 0, Math.PI * 2);
    c.stroke();
  }

  // deck lettering
  c.save();
  c.globalAlpha = 0.42;
  label(c, 'G R A N D   L I N E   D E C K', CX, H - 6, '#c9a070', 11, 2);
  c.restore();

  // external vignette
  const vg = c.createRadialGradient(CX, 290, 300, CX, 290, 680);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(4,2,10,0.6)');
  c.fillStyle = vg;
  c.fillRect(0, 0, W, H);

  // rope border around the whole deck edge
  c.strokeStyle = 'rgba(180,140,90,0.35)';
  c.lineWidth = 1.4;
  c.setLineDash([8, 6]);
  c.strokeRect(6, 6, W - 12, H - 12);
  c.setLineDash([]);
}

function ensureDeck(): HTMLCanvasElement | null {
  if (deck) return deck;
  if (typeof document === 'undefined') return null;
  const tile = document.createElement('canvas');
  tile.width = W * 2;
  tile.height = H * 2;
  const g = tile.getContext('2d');
  if (!g) return null;
  g.scale(2, 2);
  paintShip(g);
  deck = tile;
  return deck;
}

function drawDynamicBackdrop(c: Ctx, t: number, reduced: boolean) {
  // Ocean shimmer
  c.save();
  c.beginPath();
  c.rect(0, 88, W, 24);
  c.clip();
  for (let i = 0; i < 4; i++) {
    const y = 92 + i * 5.2;
    c.strokeStyle = `rgba(160,225,240,${0.1 + 0.06 * Math.sin(t * 1.5 + i)})`;
    c.lineWidth = 1.3;
    c.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const yy = y + Math.sin(x * 0.05 + t * (1.2 + i * 0.25) + i) * (reduced ? 0.6 : 2.2);
      if (x === 0) c.moveTo(x, yy);
      else c.lineTo(x, yy);
    }
    c.stroke();
  }
  c.restore();

  // Mast flag (waving)
  const wave = (x: number) => (reduced ? 0 : Math.sin(x * 0.09 - t * 5) * 4 + Math.sin(x * 0.04 + t * 2.3) * 2);
  c.save();
  c.beginPath();
  c.moveTo(CX + 8, 18);
  for (let x = 0; x <= 54; x += 4) c.lineTo(CX + 8 + x, 18 + wave(x) - x * 0.07);
  for (let x = 54; x >= 0; x -= 4) c.lineTo(CX + 8 + x, 44 + wave(x) - x * 0.07);
  c.closePath();
  const fg = c.createLinearGradient(CX + 8, 18, CX + 62, 44);
  fg.addColorStop(0, '#4a2c6b');
  fg.addColorStop(1, '#8a3d5c');
  c.fillStyle = fg;
  c.fill();
  c.strokeStyle = 'rgba(212,164,90,0.8)';
  c.lineWidth = 1.3;
  c.stroke();
  ellipse(c, CX + 30 + wave(18) * 0.4, 30, 5, 5, 'rgba(245,200,120,0.85)');
  c.restore();

  // Hanging lantern glows
  for (const lx of [86, W - 86]) {
    const flick = 0.86 + 0.14 * Math.sin(t * 6 + lx);
    const g = c.createRadialGradient(lx, 108, 2, lx, 108, 82 * flick);
    g.addColorStop(0, 'rgba(255,196,110,0.32)');
    g.addColorStop(0.4, 'rgba(255,160,80,0.11)');
    g.addColorStop(1, 'rgba(255,140,70,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(lx, 108, 82 * flick, 0, Math.PI * 2);
    c.fill();
    roundRect(c, lx - 6, 100, 12, 16, 3);
    c.fillStyle = '#ffd98a';
    c.fill();
    c.strokeStyle = '#3a2417';
    c.lineWidth = 1.5;
    c.stroke();
    line(c, lx, 96, lx, 100, '#3a2417', 2);
  }

  // Spotlight cones from top corners
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (const [sx, dir] of [[0, 1], [W, -1]] as const) {
    const sway = reduced ? 0 : Math.sin(t * 0.6 + (dir > 0 ? 0 : 1.7)) * 26;
    const g = c.createLinearGradient(sx, 0, CX + sway * dir * 0.5, 400);
    g.addColorStop(0, 'rgba(255,210,150,0.12)');
    g.addColorStop(1, 'rgba(255,210,150,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(sx, 0);
    c.lineTo(sx + dir * 34, 0);
    c.lineTo(CX + 62 + sway * dir, 410);
    c.lineTo(CX - 62 + sway * dir, 410);
    c.closePath();
    c.fill();
  }
  c.restore();

  // Drifting dust motes
  if (!reduced) {
    for (let i = 0; i < 24; i++) {
      const px = (i * 97.3 + t * (8 + (i % 5) * 3)) % W;
      const py = 170 + ((i * 57.1 + Math.sin(t * 0.8 + i) * 14 + 250) % 250);
      const a = 0.1 + 0.09 * Math.sin(t * 2 + i * 1.7);
      if (a > 0) ellipse(c, px, py, 1.6, 1.6, `rgba(255,220,160,${a})`);
    }
  }
}

// ───────────────────────────── fighters ─────────────────────────────

const DICE_H = 248;
const ENEMY_H: Record<string, number> = { franky: 236, sanji: 252, zoro: 240, luffy: 244 };
const CHEST = { x: SPOT.dice.x + 4, y: SPOT.dice.y - 118 };

/** 16프레임 시트에서 한 프레임을 발 기준으로 그린다 (프레임 간 흔들림 없음) */
function sheetFrame(
  c: Ctx,
  art: Art,
  name: string,
  frame: number,
  x: number,
  y: number,
  h: number,
  o: { face?: number; rot?: number; sx?: number; sy?: number; alpha?: number } = {},
) {
  const img = art[name];
  if (!img || !img.complete || img.naturalWidth === 0) return;
  const f = ((Math.floor(frame) % SHEET.frames) + SHEET.frames) % SHEET.frames;
  const col = f % SHEET.cols;
  const row = Math.floor(f / SHEET.cols);
  const cell = img.naturalWidth / SHEET.cols;
  const cellPx = h * (SHEET.cell / SHEET.charHeight);
  c.save();
  c.translate(x, y);
  c.rotate(o.rot ?? 0);
  c.scale((o.face ?? 1) * (o.sx ?? 1), o.sy ?? 1);
  c.globalAlpha *= o.alpha ?? 1;
  c.imageSmoothingEnabled = false;
  c.drawImage(
    img,
    col * cell,
    row * cell,
    cell,
    cell,
    -cellPx / 2,
    -cellPx * (SHEET.feet / SHEET.cell),
    cellPx,
    cellPx,
  );
  c.restore();
}

/** 대기 루프 프레임 */
function idleFrame(t: number, fps = 8) {
  return Math.floor(t * fps) % SHEET.frames;
}

/** 공격 시트를 예고→타격→회수 순서로 재생 */
function attackFrame(elapsed: number, hits: { at: number }[]) {
  const first = hits[0]?.at ?? 0.6;
  const last = hits[hits.length - 1]?.at ?? first;
  if (elapsed < first) {
    // 0~5: 예비동작
    return clamp(Math.floor((elapsed / Math.max(0.12, first)) * 5.999), 0, 5);
  }
  const strikeEnd = last + 0.16;
  if (elapsed < strikeEnd) {
    const span = Math.max(0.12, strikeEnd - first);
    return 6 + clamp(Math.floor(((elapsed - first) / span) * 5.999), 0, 5);
  }
  const recover = clamp((elapsed - strikeEnd) / 0.45, 0, 1);
  return 12 + Math.min(3, Math.floor(recover * 3.999));
}

function heart(c: Ctx, x: number, y: number, s: number, color: string, rot = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, s * 0.35);
  c.bezierCurveTo(-s, -s * 0.5, -s * 0.45, -s, 0, -s * 0.42);
  c.bezierCurveTo(s * 0.45, -s, s, -s * 0.5, 0, s * 0.35);
  c.closePath();
  c.fill();
  c.restore();
}

// 장갑과 무기는 같은 손목 좌표를 사용한다. 발 위치가 모든 자세의 원점이다.
function drawAxeDrop(c: Ctx, x: number, y: number, progress: number) {
  drawGrip(c, x + progress * 32, y - 78 * (1-progress), -0.9 + progress * 0.93, true, false, true);
}

function drawGrip(c: Ctx, x: number, y: number, angle: number, axe: boolean, gauntlet: boolean, dropped = false) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  if (axe) {
    line(c, -46, 0, 103, 0, COL.ink, 14);
    line(c, -46, 0, 103, 0, '#924122', 9);
    line(c, -44, -2, 101, -2, '#ffbe51', 3);
    for (const i of [-45, -28, 27, 72]) line(c, i, -6, i, 6, '#ffdf81', 6);
    path(c, [[70,0],[80,-15],[62,-48],[107,-35],[134,-10],[142,18],[121,49],[70,59],[87,24]], '#b56615', COL.ink, 5);
    path(c, [[77,-39],[106,-28],[131,-5],[135,15],[115,43],[81,51],[98,20]], '#ffc544', '#774419', 2);
    path(c, [[76,-45],[108,-33],[134,-8],[139,16],[118,46],[78,56],[108,36],[124,14],[119,-6]], '#fff6bc');
    path(c, [[78,0],[97,-16],[115,1],[97,19]], '#722842', COL.ink, 3);
    star(c,97,1,5,11,5,'#ffe69a',-1.57);
  }
  if (dropped) { c.restore(); return; }
  const metal = gauntlet ? '#f1a62c' : '#433746';
  path(c, [[-19,-16],[10,-20],[22,-9],[19,11],[7,18],[-21,13]], metal, COL.ink, 4);
  for (let i=0;i<4;i++) {
    const y0 = i*8-12;
    line(c, 4, y0, 14-Math.abs(i-1)*2, y0, '#1a1420', 9);
    line(c, 4, y0-1, 14-Math.abs(i-1)*2, y0-1, gauntlet ? '#ffdf6e' : '#81757a', 5);
  }
  star(c,-7,-2,5,8,4,'#ffeac0',0);
  c.restore();
}

function breastplate(c: Ctx) {
  path(c,[[-50,-177],[6,-155],[54,-165],[78,-150],[70,-98],[28,-68],[-46,-89],[-63,-138]], '#824021', COL.ink, 4);
  for (const side of [-1,1]) {
    c.save();
    c.translate(15,-148);
    c.scale(side===1?0.8:-1,1);
    path(c,[[0,0],[49,-19],[67,-8],[57,26],[0,38]], '#eca22a','#572915',3);
    path(c,[[4,3],[49,-13],[57,-7],[14,19]], '#fff496');
    path(c,[[3,31],[54,20],[41,32],[4,37]],'#c26920');
    for (let i=0;i<2;i++) path(c,[[1,38+i*14],[50,28+i*14],[46,43+i*14],[0,53+i*14]],'#ffcb50','#7f4319',3);
    c.restore();
  }
  path(c,[[14,-145],[30,-125],[13,-104],[-3,-126]],'#592e5d','#ffdf69',4);
  star(c,14,-125,5,10,5,'#fff4a2',-1.57);
}

function drawCombatArm(c: Ctx, m: DuelModel, reach: number, finish: boolean, guarding: boolean) {
  const axe = m.hasGoldenAxe;
  const metal = m.hasPart('gauntlet');
  const side = m.swings % 2 ? 1 : -1;
  const taunt = !m.rushing && !finish && !guarding && m.time - m.tauntAt < 1.15;
  const lift = m.rushing ? Math.min(1, m.rushLeft / 0.32) : 1;
  const angle = guarding ? -1.44 : taunt ? -1.8 + 0.25 * Math.sin(m.time*14) : finish ? 0.31 :
    mix(-1.03 - (1-lift)*0.85 - (m.rushing ? 0.31 : 0), side*0.27, reach);
  const x = guarding ? 99 : taunt ? 111 : 78 + reach*(axe ? 66 : 104);
  const y = guarding ? -122 : taunt ? -157 : -109 - (1-lift)*67 + reach*side*22;
  const elbowX = -43 + reach*99;
  const elbowY = -90 - reach*42;
  for (const [width, color] of [[59,COL.ink],[52,'#bc653e'],[43,'#f7b675']] as const) {
    line(c,-65,-156,elbowX,elbowY,color,width);
    line(c,elbowX,elbowY,x-12,y,color,width-6);
  }
  line(c,elbowX-4,elbowY-11,x-18,y-11,'#ffdc97',5);
  line(c,elbowX+3,elbowY-15,x-29,y-16,'#fff0b1',2);
  line(c,-66,-147,elbowX-10,elbowY+3,'#dc9356',4);
  const arm = Math.atan2(elbowY+156, elbowX+65);
  c.save();
  c.translate(-65,-156);
  c.rotate(arm);
  path(c,[[5,-22],[20,-21],[40,-10],[30,-13],[16,-17]],'#ffe1a8');
  path(c,[[4,19],[34,21],[45,9],[28,14]],'#b56337');
  if (m.hasPart('pauldron')) {
    path(c,[[-30,-24],[-17,-36],[5,-33],[19,-23],[12,22],[-14,33],[-32,19]],'#c67b19',COL.ink,3);
    path(c,[[-26,-20],[-13,-31],[8,-21],[3,18],[-14,26],[-25,17]],'#ffce59','#ffeb90',2);
    ring(c,-10,0,13,'#8b430b',3);
    star(c,-10,0,5,11,5,'#fff5bf',0);
  } else star(c,4,0,5,17,8,'#613882',0);
  c.restore();
  path(c,[[elbowX-12,elbowY+4],[elbowX+6,elbowY+12],[x-34,y+11],[elbowX+3,elbowY+19]],'#cb804d');
  c.save();
  c.translate(x-34,y);
  c.rotate(Math.atan2(y-elbowY,x-elbowX));
  path(c,[[-20,-25],[9,-23],[15,20],[-21,25]],metal?'#efad36':'#803b98',COL.ink,3);
  for (const dy of [-14,0,14]) ellipse(c,-5,dy,4,4,'#fff1ae');
  c.restore();
  drawGrip(c,x,y,angle,axe,metal);

}

function drawShadow(c: Ctx, x: number, y: number, w: number) {
  const g = c.createRadialGradient(x, y, 2, x, y, w);
  g.addColorStop(0, 'rgba(4,2,10,0.62)');
  g.addColorStop(1, 'rgba(4,2,10,0)');
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(x, y, w, w * 0.32, 0, 0, Math.PI * 2);
  c.fill();
}

/** 무장색 패기 — 육각 결정 장벽 */
function drawHakiBarrier(c: Ctx, t: number, reduced: boolean, intensity: number) {
  const cx = CHEST.x + 42;
  const cy = CHEST.y + 22;
  c.save();
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(cx, cy, 6, cx, cy, 70);
  g.addColorStop(0, rgba('blue', 0.1 * intensity));
  g.addColorStop(0.7, rgba('teal', 0.16 * intensity));
  g.addColorStop(1, rgba('blue', 0.02));
  c.fillStyle = g;
  c.beginPath();
  c.arc(cx, cy, 70, 0, Math.PI * 2);
  c.fill();

  // 육각 판
  c.strokeStyle = rgba('teal', 0.55 * intensity);
  c.lineWidth = 2.2;
  for (let row = -1; row <= 1; row++) {
    for (let col = 0; col < 3; col++) {
      const hx = cx - 14 + col * 30 + (row ? 15 : 0);
      const hy = cy + row * 28;
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        const px = hx + Math.cos(a) * 17;
        const py = hy + Math.sin(a) * 17;
        if (i) c.lineTo(px, py);
        else c.moveTo(px, py);
      }
      c.closePath();
      c.stroke();
    }
  }
  // 표면을 흐르는 검기
  if (!reduced) {
    for (let i = 0; i < 4; i++) {
      const a = t * 2.4 + i * 1.6;
      const r = 40 + (i % 2) * 14;
      line(
        c,
        cx + Math.cos(a) * r,
        cy + Math.sin(a) * r * 0.9,
        cx + Math.cos(a + 0.5) * (r + 8),
        cy + Math.sin(a + 0.5) * (r + 8) * 0.9,
        rgba('teal', 0.5 * intensity),
        1.8,
      );
    }
  }
  c.restore();
}

/**
 * 황금갑옷 금빛 아우라·반짝임 — 실제 갑옷 외형은 부위별 오버레이 스프라이트 시트가 그리고,
 * 이 함수는 장착 부위 수에 비례하는 금빛 기운과 별 반짝임만 얹는다.
 */
function drawArmorGlow(c: Ctx, x: number, feetY: number, h: number, parts: readonly ArmorPartId[], t: number, reduced: boolean) {
  if (parts.length === 0) return;
  const pulse = reduced ? 1 : 0.85 + 0.15 * Math.sin(t * 4);
  c.save();

  // 금빛 아우라·반짝임
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(x, feetY - h * 0.5, h * 0.05, x, feetY - h * 0.5, h * 0.5);
  g.addColorStop(0, rgba('gold', 0.14 * pulse));
  g.addColorStop(1, rgba('gold', 0));
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, feetY - h * 0.5, h * 0.5, 0, Math.PI * 2);
  c.fill();
  if (!reduced) {
    for (let i = 0; i < parts.length * 2; i++) {
      const a = t * 1.8 + i * 1.3;
      const sx = x + Math.cos(a) * h * (0.24 + (i % 2) * 0.08);
      const sy = feetY - h * (0.35 + ((i * 0.13) % 0.45));
      star(c, sx, sy, 4, 5 + (i % 2) * 2.5, 1.8, rgba(i % 2 ? 'gold' : 'white', 0.55 + 0.35 * Math.sin(t * 5 + i)), a);
    }
  }
  c.restore();
}

/**
 * 다이스 한 프레임 = 베이스 시트 프레임 + 장착한 부위의 오버레이 시트 프레임.
 * 모든 레이어가 같은 4×4/256 그리드에 1px 이내로 정렬돼 있어 같은 변환으로 겹쳐 그린다.
 */
function drawDiceFrame(
  c: Ctx,
  art: Art,
  motion: string,
  frame: number,
  x: number,
  y: number,
  h: number,
  parts: readonly ArmorPartId[],
  o: { rot?: number; sx?: number; sy?: number; alpha?: number; activeArm?: boolean } = {},
) {
  sheetFrame(c, art, 'dice-base-' + motion, frame, x, y, h, o);
  if (motion === 'idle' && (parts.includes('cuirass') || o.activeArm)) {
    c.save();
    c.translate(x,y);
    c.rotate(o.rot ?? 0);
    c.scale(h / DICE_H * (o.sx ?? 1),h / DICE_H * (o.sy ?? 1));
    if (parts.includes('cuirass')) {
      breastplate(c);
    } else {
      // 공격 자세에서는 기본 시트의 접힌 팔 대신 조끼와 몸통을 그린다.
      path(c,[[-83,-138],[-44,-154],[64,-146],[92,-122],[70,-71],[-56,-76]],'#33252c',COL.ink,3);
      path(c,[[-44,-154],[15,-146],[58,-151],[67,-122],[54,-86],[10,-76],[-30,-90]],'#ce8249','#6c3524',2);
      for (const sign of [-1,1]) {
        c.save();
        c.translate(16,-143);
        c.scale(sign,1);
        path(c,[[0,0],[40,-4],[45,14],[13,24],[2,20]],'#f2aa62','#a65c37',2);
        for (const y0 of [26,42]) path(c,[[2,y0],[31,y0-5],[28,y0+9],[3,y0+12]],'#eda661','#9f562d',2);
        c.restore();
      }
      line(c,-57,-144,-44,-81,'#eadbbc',5);
    }
    if (!o.activeArm) {
      // 팔짱을 낀 전경만 흉갑 위로 복원한다.
      c.beginPath();
      c.moveTo(-76,-131);
      c.lineTo(55,-144);
      c.lineTo(90,-124);
      c.lineTo(95,-83);
      c.lineTo(48,-78);
      c.lineTo(2,-94);
      c.lineTo(-51,-74);
      c.lineTo(-83,-94);
      c.closePath();
      c.clip();
      sheetFrame(c,art,'dice-base-idle',frame,0,0,DICE_H);
    }
    c.restore();
  }
  if (parts.length === 0) return;
  for (const part of ARMOR_DRAW_ORDER) {
    if (motion === 'idle' && (part === 'cuirass' || (o.activeArm && part === 'gauntlet'))) continue;
    if (parts.includes(part)) sheetFrame(c, art, armorSheetName(part, motion), frame, x, y, h, o);
  }
}

function drawDice(c: Ctx, m: DuelModel, art: Art, reduced: boolean) {
  const p = SPOT.dice;
  const t = m.time;
  const live = m.phase === 'fight' || m.phase === 'paused';
  const guarding = m.isGuarding();
  const hurt = live && m.time < m.hurtUntil;
  const rushing = m.rushing;
  const taunting = live && !rushing && m.time - m.tauntAt < 1.15;
  const swingAge = m.time - m.lastSwingAt;
  const swinging = rushing && swingAge < 0.14;
  const useAxeRush = rushing && m.rushStyle === 'axe';

  drawShadow(c, p.x, p.y + 3, 76);

  // 기모찌가 차오를수록 핑크+골드 광기 오라가 짙어진다
  const ratio = rushing ? 0 : m.kimochi / RULES.maxKimochi;
  if (live && ratio > 0.08) {
    const pulse = 0.5 + 0.5 * Math.sin(t * (3 + ratio * 5));
    const rad = 70 + ratio * 66 + pulse * 12;
    const g = c.createRadialGradient(p.x, p.y - 86, 8, p.x, p.y - 86, rad);
    g.addColorStop(0, rgba('pink', 0.1 + ratio * 0.2));
    g.addColorStop(0.55, rgba('gold', 0.06 + ratio * 0.12));
    g.addColorStop(1, rgba('pink', 0));
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y - 86, rad, 0, Math.PI * 2);
    c.fill();
    c.restore();
    if (hurt && !reduced && ratio > 0.35) {
      const n = Math.round(ratio * 7);
      for (let i = 0; i < n; i++) {
        const ang = t * 1.4 + (i * Math.PI * 2) / Math.max(1, n);
        const rx = 52 + (i % 3) * 9;
        const ry = 62 + (i % 2) * 14;
        heart(c, p.x + Math.cos(ang) * rx, p.y - 92 + Math.sin(ang) * ry, 5 + (i % 2), rgba('pink', 0.35 + ratio * 0.45), Math.sin(ang) * 0.4);
      }
    }
  }

  if (m.kimochi >= RULES.maxKimochi && !rushing && live) {
    // MAX 배지·별은 상단 예고 배너와 겹치지 않도록 다이스 왼쪽 어깨 위에 띄운다
    label(c, 'MAX', p.x - 158, p.y - 204 + Math.sin(t * 5) * 2, rgba('gold', 0.98), 17, 5);
    if (!reduced) {
      for (let i = 0; i < 4; i++) {
        const a = t * 2.2 + i * 1.57;
        const sx = p.x - 158 + Math.cos(a) * 34;
        const sy = p.y - 222 + Math.sin(a) * 7;
        star(c, sx, sy, 4, 5 + (i % 2) * 2, 2, rgba('gold', 0.55 + 0.35 * Math.sin(t * 6 + i)), a);
      }
    }
  }

  // 러시 잔상 + 소용돌이 (황금도끼=금빛 / 아이언 피스트=은백·청록)
  if (rushing) {
    const rushTone: FxTone = m.rushStyle === 'axe' ? 'gold' : 'teal';
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(p.x, p.y - 76, 10, p.x, p.y - 76, 130);
    g.addColorStop(0, rgba(rushTone, 0.26));
    g.addColorStop(0.45, rgba(m.rushStyle === 'axe' ? 'gold' : 'white', 0.12));
    g.addColorStop(1, rgba(rushTone, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y - 76, 130, 0, Math.PI * 2);
    c.fill();
    // 발밑에 회전하는 마법진
    c.translate(p.x, p.y + 2);
    c.scale(1, 0.34);
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(0, 0, 72 + i * 14, t * (2 + i) + i, t * (2 + i) + i + Math.PI * 1.35);
      c.strokeStyle = rgba(i === 1 ? 'white' : rushTone, 0.45 - i * 0.1);
      c.lineWidth = 4 - i;
      c.stroke();
    }
    c.restore();
    if (!reduced) {
      for (let i = 0; i < 8; i++) {
        const a = -t * 3.4 + i * 0.785;
        const r = 62 + (i % 3) * 16;
        star(c, p.x + Math.cos(a) * r, p.y - 96 + Math.sin(a) * r * 0.72, 4, 5, 2, rgba(i % 2 ? rushTone : 'white', 0.75), a * 2);
      }
    }
  }

  let motion = 'idle';
  let frame = idleFrame(t, 8);
  if (m.phase === 'lose') {
    motion = 'ko';
    frame = clamp(Math.floor((m.clock - m.koClock) * 18), 0, 15);
  } else if (m.phase === 'win') {
    motion = 'idle';
    frame = idleFrame(t, 10);
  } else if (rushing) {
    frame = idleFrame(t, 10);
  } else if (guarding) {
    motion = 'parry';
    frame = 2 + (Math.floor(t * 14) % 12);
  } else if (hurt) {
    motion = 'hit';
    frame = clamp(Math.floor((m.time - (m.hurtUntil - RULES.hurtLock)) * 26), 0, 15);
  } else if (taunting) {
    frame = idleFrame(t, 12);
  }

  let rot = 0;
  let sx = 1;
  let sy = 1;
  let dx = 0;
  let dy = 0;

  if (guarding) {
    sx = 1.04;
    sy = 0.97;
    rot = -0.015;
  }
  if (m.phase === 'lose') {
    rot = reduced ? -1.3 : -1.3;
    dy = -6;
  }
  const finishAge = m.time - m.rushEndsAt;
  const finish = live && !rushing && m.rushEndsAt > 0 && finishAge >= 0 && finishAge < 0.28;
  const reach = finish ? 1 - finishAge / 0.28 : swinging ? Math.cos(swingAge * Math.PI / 0.28) ** 2 : 0;
  const armed = m.hasGoldenAxe;
  if (rushing || finish) {
    dx = (armed ? 70 : 132) * reach;
    rot = reach * (finish && !armed ? 0.62 : 0.12);
    dy = -Math.sin(reach*Math.PI)*9;
    if (finish && !armed) dx += 54 * reach;
  } else if (taunting && !hurt && !guarding) {
    rot = -0.12 + 0.07 * Math.sin(t * 16);
    dy = -Math.abs(Math.sin(t * 9)) * 8;
  }
  if (m.guardBroken && live) rot += reduced ? 0 : Math.sin(t * 44) * 0.05;

  const axeSw = clamp((0.16 - swingAge) / 0.16, 0, 1);
  const axeBase = m.swings % 2 ? -0.8 : -1.4;
  const axeAng = mix(axeBase, axeBase + 2.3, 1 - axeSw);


  // 피격 순간 황홀 광채 — 스프라이트 뒤에서 번쩍여 얼굴을 가리지 않는다
  if (hurt) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(p.x, p.y - 104, 6, p.x, p.y - 104, 108);
    g.addColorStop(0, rgba('pink', 0.5));
    g.addColorStop(0.5, rgba('pink', 0.2));
    g.addColorStop(1, rgba('pink', 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y - 104, 108, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  drawDiceFrame(c, art, motion, frame, p.x + dx, p.y + dy, DICE_H, m.equippedParts, {
    rot,
    sx,
    sy,
    activeArm: armed || rushing || finish,
    alpha: m.phase === 'lose' ? 0.95 : 1,
  });
  if (armed || rushing || finish) {
    c.save();
    c.translate(p.x + dx, p.y + dy);
    c.rotate(rot);
    if (motion === 'ko') {
      c.restore();
      drawAxeDrop(c,p.x + 46,p.y - 51,clamp((m.clock - m.koClock) / 0.45,0,1));
    } else {
      if (hurt) drawGrip(c,79,-130,-0.62,true,m.hasPart('gauntlet'));
      else drawCombatArm(c,m,reach,finish,guarding);
      c.restore();
    }
  }
  if (m.equippedParts.length > 0) {
    // 장착 부위 위로 금빛 아우라·별 반짝임 (외형 자체는 부위별 오버레이 시트가 그린다)
    drawArmorGlow(c, p.x + dx, p.y + dy, DICE_H, m.equippedParts, t, reduced);
  }

  // 피격 순간 — 하트는 좌우와 머리 위로 흩어져 표정을 가리지 않는다
  if (hurt) {
    if (!reduced) {
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1;
        const a = t * 5.2 + i * 0.9;
        heart(
          c,
          p.x + side * (78 + (i % 3) * 10) + Math.cos(a) * 6,
          p.y - 128 + Math.sin(a) * 18 - (i % 3) * 14,
          6 + (i % 2),
          rgba('pink', 0.85),
          side * 0.3 + Math.sin(a) * 0.3,
        );
      }
      // 머리 위로 피어오르는 하트
      heart(c, p.x - 24 + Math.sin(t * 9) * 4, p.y - 228 - (t * 46 % 22), 5, rgba('pink', 0.75), -0.2);
      heart(c, p.x + 26 + Math.cos(t * 8) * 4, p.y - 236 - (t * 40 % 20), 4.5, rgba('gold', 0.75), 0.2);
    }
  }

  if (guarding) drawHakiBarrier(c, t, reduced, 1);
  if (m.guardBroken && live) {
    c.save();
    for (let i = 0; i < 6; i++) {
      const ang = i * 1.1 + t * 1.6;
      line(
        c,
        p.x + Math.cos(ang) * 22,
        p.y - 84 + Math.sin(ang) * 30,
        p.x + Math.cos(ang) * 46,
        p.y - 84 + Math.sin(ang) * 54,
        rgba('red', 0.7),
        2,
      );
    }
    label(c, '패기 봉인', p.x, p.y - 226, rgba('red', 0.95), 15, 4);
    c.restore();
  }

  // 황금갑옷 광택
  if (m.equippedParts.length > 0 && !reduced) {
    const glint = (t * 0.6) % 1;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = 0.3 * (1 - glint);
    ellipse(c, p.x - 12 + glint * 56, p.y - 148 + glint * 30, 5, 15, rgba('gold', 0.95));
    c.restore();
  }

  // ── 필살기 러시 연출 — 황금도끼 보유 시 참격, 기본은 주먹·박치기 잔상 ──
  if (rushing) {
    const e = SPOT.enemy;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    if (useAxeRush) {
      // 최근 연타 궤적을 따라 화려한 황금 아크 잔상
      for (const fx of m.swingsFx) {
        const age = m.time - fx.at;
        if (age < 0 || age > 0.26) continue;
        const k = 1 - age / 0.26;
        const mx = mix(p.x + 36, e.x - 6, 0.62);
        const my = mix(p.y - 104, e.y - 108, 0.5);
        c.save();
        c.translate(mx, my);
        c.rotate(fx.angle);
        const r = 96 + (fx.index % 3) * 10;
        c.beginPath();
        c.arc(0, 0, r, -1.15 + (1 - k) * 0.5, 0.35 + (1 - k) * 0.5);
        c.strokeStyle = rgba('gold', 0.62 * k);
        c.lineWidth = 14 * k + 2;
        c.stroke();
        c.beginPath();
        c.arc(0, 0, r - 10, -1.1 + (1 - k) * 0.5, 0.3 + (1 - k) * 0.5);
        c.strokeStyle = rgba('white', 0.55 * k);
        c.lineWidth = 4.5 * k + 1;
        c.stroke();
        c.beginPath();
        c.arc(0, 0, r + 13, -1.2 + (1 - k) * 0.5, 0.3 + (1 - k) * 0.5);
        c.strokeStyle = rgba('pink', 0.28 * k);
        c.lineWidth = 3 * k + 0.5;
        c.stroke();
        c.restore();
      }
      // 현재 휘두르는 순간 — 큼직한 3겹 크레센트 + 빛줄기
      if (swinging && axeSw > 0) {
        const sw = axeSw;
        c.save();
        c.translate(p.x + 34, p.y - 104);
        c.rotate(axeAng);
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.arc(0, 0, 100 - i * 11, -0.95, 0.55);
          c.strokeStyle = i === 2 ? rgba('white', 0.9 * sw) : i === 1 ? rgba('gold', 0.85 * sw) : rgba('pink', 0.35 * sw);
          c.lineWidth = i === 2 ? 4.5 : 14 - i * 3;
          c.stroke();
        }
        c.restore();
        // 다이스 → 적을 잇는 금빛 빛줄기
        const beam = c.createLinearGradient(p.x + 30, p.y - 104, e.x, e.y - 108);
        beam.addColorStop(0, rgba('gold', 0.55 * sw));
        beam.addColorStop(0.6, rgba('white', 0.3 * sw));
        beam.addColorStop(1, rgba('gold', 0));
        c.fillStyle = beam;
        c.beginPath();
        c.moveTo(p.x + 30, p.y - 116);
        c.lineTo(e.x, e.y - 124);
        c.lineTo(e.x, e.y - 92);
        c.lineTo(p.x + 30, p.y - 92);
        c.closePath();
        c.fill();
      }
      // 화면을 가로지르는 금빛 스피드라인
      for (let i = 0; i < 7; i++) {
        const y = p.y - 190 + ((i * 53 + t * 900) % 190);
        const x0 = p.x + 20 + (i % 3) * 16;
        const len = 60 + (i % 4) * 26;
        line(c, x0, y, x0 + len, y - 8, rgba(i % 2 ? 'gold' : 'white', 0.16), 2.4);
      }
    } else {
      // 맨몸 필살기 — 아이언 피스트: 은백·청록 주먹 잔상 + 주사위 박치기 궤적 (도끼·금빛 참격 없음)
      for (const fx of m.swingsFx) {
        const age = m.time - fx.at;
        if (age < 0 || age > 0.24) continue;
        const k = 1 - age / 0.24;
        const fromX = p.x + 44 + (fx.index % 2) * 8;
        const fromY = p.y - 118 + (fx.index % 3) * 16;
        const toX = mix(fromX, e.x - 12, 0.82);
        const toY = mix(fromY, e.y - 112 + (fx.index % 3) * 10, 0.82);
        line(c, fromX, fromY, toX, toY, rgba('white', 0.36 * k), 10 * k + 2);
        line(c, fromX, fromY, toX, toY, rgba('teal', 0.5 * k), 4 * k + 1);
        ring(c, toX, toY, 12 + (1 - k) * 26, rgba('white', 0.6 * k), 3);
        // 주먹 충격 별
        star(c, toX + Math.sin(fx.index * 2.1) * 14, toY + Math.cos(fx.index * 1.7) * 12, 4, 14 * k + 3, 5 * k + 1, rgba('white', 0.8 * k), fx.index);
      }
      if (swinging) {
        const sw = axeSw;
        const fromX = p.x + 46;
        const fromY = p.y - 110;
        const toX = mix(fromX, e.x - 16, 0.86);
        const toY = e.y - 110;
        const grad = c.createLinearGradient(fromX, fromY, toX, toY);
        grad.addColorStop(0, rgba('teal', 0.5 * sw));
        grad.addColorStop(0.7, rgba('white', 0.35 * sw));
        grad.addColorStop(1, rgba('teal', 0));
        c.fillStyle = grad;
        c.beginPath();
        c.moveTo(fromX, fromY - 18);
        c.lineTo(toX, toY - 22);
        c.lineTo(toX, toY + 22);
        c.lineTo(fromX, fromY + 18);
        c.closePath();
        c.fill();
        // 주먹 너클 링
        ring(c, fromX, fromY, 26 + Math.sin(t * 34) * 3, rgba('white', 0.8 * sw), 4);
        ring(c, fromX, fromY, 16, rgba('teal', 0.9 * sw), 2.5);
      }
      // 주사위가 빙글 도는 잔상
      if (!reduced) {
        for (let i = 0; i < 4; i++) {
          const a = t * 5.2 + i * 1.57;
          const rr = 58 + (i % 2) * 12;
          star(c, p.x + 24 + Math.cos(a) * rr, p.y - 110 + Math.sin(a) * rr * 0.7, 4, 6, 2.4, rgba(i % 2 ? 'white' : 'teal', 0.55), a);
        }
      }
      // 은백·청록 스피드라인
      for (let i = 0; i < 6; i++) {
        const y = p.y - 180 + ((i * 57 + t * 840) % 176);
        const x0 = p.x + 16 + (i % 3) * 14;
        const len = 50 + (i % 4) * 24;
        line(c, x0, y, x0 + len, y - 6, rgba(i % 2 ? 'teal' : 'white', 0.14), 2.2);
      }
    }
    c.restore();
  }
}

function strikeWindow(elapsed: number, at: number): number | null {
  const d = elapsed - at;
  if (d < -0.36 || d > 0.18) return null;
  if (d < 0) return (0.36 + d) / 0.36;
  return Math.max(0, 1 - d / 0.18);
}

function drawEnemy(c: Ctx, m: DuelModel, art: Art, reduced: boolean) {
  const e = SPOT.enemy;
  const t = m.clock;
  const stage = m.stage;
  const a = m.activeAttack;
  const h = ENEMY_H[stage.id] ?? 196;
  const prefix = stage.sprite;

  const winding = !!a && a.elapsed < a.def.hits[0].at - 0.1;
  const hurt = m.time < m.enemyHurtUntil;
  const down = m.enemyHp <= 0;
  const distance = a ? Math.min(...a.def.hits.map(hit => Math.abs(a.elapsed-hit.at))) : 1;
  const strike = hurt || down ? 0 : Math.cos(clamp((distance-0.05)/0.19,0,1)*Math.PI/2)**2;
  const travel = a?.def.kind === 'giant' ? 0 : (stage.sprite ? 166 : 82) * strike;
  const stagger = m.staggered;

  drawShadow(c, e.x + 6 - travel, e.y + 4, 92);
  if (!stage.sprite) {
    drawRaider(c, stage, e.x-travel, e.y, t, strike, winding && strike < 0.15, hurt, down);
    return;
  }

  let sheet = prefix + '-idle';
  let frame = idleFrame(t, 7);
  if (down) {
    sheet = prefix + '-hurt';
    frame = clamp(Math.floor((m.clock - m.downClock) * 12), 0, 15);
  } else if (hurt) {
    sheet = prefix + '-hurt';
    frame = clamp(Math.floor((m.time - (m.enemyHurtUntil - 0.16)) * 60), 0, 15);
  } else if (a) {
    sheet = prefix + '-attack';
    frame = attackFrame(a.elapsed, a.def.hits);
  }

  let rot = reduced ? 0 : Math.sin(t * 2.2 + 1) * 0.012;
  let dy = reduced ? 0 : Math.sin(t * 2.2 + 1) * 1.4;
  let dx = 0;
  let sy = 1;
  let sx = 1;
  let alpha = 1;

  if (hurt) {
    dx = (Math.sin(t * 90) * 3.4) | 0;
    rot = 0.05;
  }
  if (stagger) {
    rot = -0.08 + Math.sin(t * 12) * 0.03;
    dx = -6;
  }
  if (down) {
    rot = 1.42;
    dy = 6;
    alpha = 0.86;
    dx = 24;
  }
  if (winding) {
    sy = 1 - 0.015 * Math.sin(t * 24);
    sx = 1.02;
    dx = 6;
  }
  if (strike > 0.01) {
    dx = -travel;
    sx = 1 + strike * 0.12;
    if (a && !hurt && !down) frame = Math.round(5 + 3 * strike);
  }

  c.save();
  if (a && !down && !hurt) {
    c.beginPath();
    c.rect(e.x + dx - h * 0.555, e.y - h * 1.1, h * 1.01, h * 1.16);
    c.clip();
  }
  sheetFrame(c, art, sheet, frame, e.x + dx, e.y + dy, h, { rot, sx, sy, alpha });
  c.restore();

  if (stagger && !down) {
    for (let i = 0; i < 3; i++) {
      const ang = t * 3 + (i * Math.PI * 2) / 3;
      star(c, e.x + Math.cos(ang) * 34, e.y - h - 10 + Math.sin(ang) * 8, 5, 6, 2.6, rgba('gold', 0.9), ang);
    }
  }

  if (down) {
    label(c, 'K.O.', e.x + 30, e.y - 150, rgba('gold', 0.95), 30, 6);
  }
}

/**
 * 적의 공격 동작 — 16프레임 시트가 예비동작→타격→회수를 직접 연기하므로,
 * 여기서는 화면을 덮는 '기어 거대 주먹'만 캔버스로 덧그린다.
 */
function drawStrike(c: Ctx, m: DuelModel) {
  const a = m.activeAttack;
  if (!a || a.def.kind !== 'giant') return;

  a.def.hits.forEach(hit => {
    const p = strikeWindow(a.elapsed, hit.at);
    if (p === null) return;
    const near = clamp(1 - Math.abs(a.elapsed - hit.at) / 0.18, 0, 1);
    const start = { x: W + 90, y: CHEST.y - 60 };
    const fist = { x: mix(start.x, CHEST.x + 10, p), y: mix(start.y, CHEST.y, p) };
    c.save();
    c.globalCompositeOperation = 'source-over';
    for (let k = 0; k < 5; k++) {
      line(c, fist.x + 110, fist.y - 60 + k * 30, fist.x + 230, fist.y - 70 + k * 34, rgba('white', 0.12), 4);
    }
    ellipse(c, fist.x, fist.y, 92, 78, COL.ink);
    ellipse(c, fist.x, fist.y, 84, 70, '#e8a878');
    for (let k = 0; k < 4; k++) {
      ellipse(c, fist.x - 46 + k * 30, fist.y - 34, 18, 15, '#f5c79b');
      ellipse(c, fist.x - 46 + k * 30, fist.y - 34, 12, 9, '#ffdcb8');
    }
    ellipse(c, fist.x - 24, fist.y + 24, 46, 26, '#d99368');
    if (near > 0.3) {
      c.globalCompositeOperation = 'lighter';
      ring(c, CHEST.x + 6, CHEST.y, 48 + near * 40, rgba('red', 0.4 * near), 5);
    }
    c.restore();
  });
}

// ───────────────────────────── telegraphs ─────────────────────────────

function drawWarnBanner(c: Ctx, a: ActiveAttack | null, lead: number) {
  const w = 440;
  const x = CX - w / 2;
  const y = 92;
  const h = 34;
  const just = lead <= RULES.justWindow;

  c.save();
  const grow = a && a.elapsed < 0.32 ? 0.94 + (a.elapsed / 0.32) * 0.06 : 1;
  c.translate(CX, y + h / 2);
  c.scale(grow, grow);
  c.translate(-CX, -(y + h / 2));

  // 패널
  roundRect(c, x, y, w, h, 9);
  c.fillStyle = 'rgba(8,6,16,0.72)';
  c.fill();
  c.strokeStyle = just ? rgba('gold', 0.95) : 'rgba(255,120,130,0.45)';
  c.lineWidth = just ? 2 : 1.2;
  c.stroke();

  // 느낌표 칩
  const chip = 22;
  roundRect(c, x + 5, y + 4, chip, chip, 6);
  c.fillStyle = just ? rgba('gold', 1) : 'rgba(255,84,104,0.86)';
  c.fill();
  label(c, '!', x + 5 + chip / 2, y + 4 + chip - 4, just ? '#2a1a06' : '#fff2ef', 17, 0);

  // 공격 이름 (저스트 구간에서는 '지금! 패기!'로 바뀐다)
  if (a) {
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.font = '900 13px system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif';
    c.fillStyle = just ? '#ffe9b6' : '#ffd9cf';
    c.fillText(just ? '지금! 패기!' : a.def.name, x + 34, y + h / 2 + 1);
  }

  // 예고 게이지
  const gx = x + w - 168;
  const gw = 156;
  const gy = y + 9;
  const gh = 12;
  const fill = clamp(1 - lead / 1.1, 0, 1);
  roundRect(c, gx, gy, gw, gh, 5);
  c.fillStyle = 'rgba(255,255,255,0.08)';
  c.fill();
  const jw = (RULES.justWindow / 1.1) * gw;
  roundRect(c, gx + gw - jw, gy, jw, gh, 4);
  c.fillStyle = rgba('gold', 0.42);
  c.fill();
  roundRect(c, gx + 1, gy + 1, Math.max(2, (gw - 2) * fill), gh - 2, 4);
  c.fillStyle = just ? rgba('gold', 1) : 'rgba(255,120,130,0.92)';
  c.fill();
  roundRect(c, gx, gy, gw, gh, 5);
  c.strokeStyle = 'rgba(255,240,210,0.4)';
  c.lineWidth = 1;
  c.stroke();

  // 콤보 핍 — 게이지 아래 줄에 둔다(공격 이름과 겹치지 않게)
  if (a && a.def.hits.length > 1) {
    const total = a.def.hits.length;
    const pipX = x + w - 168;
    for (let i = 0; i < total; i++) {
      ellipse(c, pipX + i * 10, y + h - 5, 3.2, 3.2, i < a.hitIndex ? rgba('gold', 0.95) : 'rgba(255,255,255,0.22)');
    }
    label(c, `${Math.min(a.hitIndex + 1, total)}/${total}`, pipX + total * 10 + 10, y + h - 4, 'rgba(255,240,210,0.8)', 10, 3);
  }
  c.restore();
}

function drawTelegraph(c: Ctx, m: DuelModel, reduced: boolean) {
  const a = m.activeAttack;
  const next = m.nextHit();
  const t = m.clock;

  if (a && next) drawWarnBanner(c, a, next.at - a.elapsed);
  if (!a || !next) return;

  const lead = next.at - a.elapsed;
  const k = clamp(lead / 1.1, 0, 1);
  const just = lead <= RULES.justWindow;
  const tone: FxTone = just ? 'gold' : next.weight === 'heavy' ? 'red' : 'white';

  // 수축 링 (피격 지점 = 다이스 가슴)
  c.save();
  const r = 26 + 92 * k;
  const alpha = 0.35 + 0.55 * (1 - k);
  ring(c, CHEST.x, CHEST.y, r, rgba(tone, alpha), just ? 5 : 3);
  ring(c, CHEST.x, CHEST.y, r * 0.78, rgba(tone, alpha * 0.7), 1.6);
  if (just) {
    ring(c, CHEST.x, CHEST.y, 24 + Math.sin(t * 30) * 4, rgba('white', 0.9), 3);
  }
  // 조준 십자
  const cross = 10 + 8 * (1 - k);
  line(c, CHEST.x - cross - 12, CHEST.y, CHEST.x - cross, CHEST.y, rgba(tone, alpha), 2);
  line(c, CHEST.x + cross, CHEST.y, CHEST.x + cross + 12, CHEST.y, rgba(tone, alpha), 2);
  line(c, CHEST.x, CHEST.y - cross - 12, CHEST.x, CHEST.y - cross, rgba(tone, alpha), 2);
  line(c, CHEST.x, CHEST.y + cross, CHEST.x, CHEST.y + cross + 12, rgba(tone, alpha), 2);
  c.restore();

  if (!reduced) {
    const fx = SPOT.enemy.x - 92;
    const fy = CHEST.y + 2;
    for (let i = 0; i < 3; i++) {
      const ang = t * 5 + i * 2.1;
      line(
        c,
        fx + Math.cos(ang) * 10,
        fy + Math.sin(ang) * 10,
        fx + Math.cos(ang) * (18 + 10 * (1 - k)),
        fy + Math.sin(ang) * (18 + 10 * (1 - k)),
        rgba(tone, 0.5),
        2,
      );
    }
  }
}

// ───────────────────────────── fx ─────────────────────────────

function drawBursts(c: Ctx, m: DuelModel) {
  for (const b of m.bursts) {
    const age = m.clock - b.at;
    if (age < 0) continue;
    const tone = b.tone;
    c.save();
    switch (b.kind) {
      case 'just': {
        if (age > 0.55) break;
        const k = age / 0.55;
        const a = 1 - k;
        for (let i = 0; i < 3; i++) {
          ring(c, b.x, b.y, 18 + k * (b.radius + 40 + i * 18), rgba(i === 0 ? 'white' : 'teal', a * 0.85), 5 * a + 1);
        }
        for (let i = 0; i < 10; i++) {
          const ang = (i * Math.PI) / 5 + b.seed;
          line(
            c,
            b.x + Math.cos(ang) * (14 + k * b.radius),
            b.y + Math.sin(ang) * (14 + k * b.radius),
            b.x + Math.cos(ang) * (14 + k * b.radius + 20 * (1 - k) + 4),
            b.y + Math.sin(ang) * (14 + k * b.radius + 20 * (1 - k) + 4),
            rgba('gold', a),
            3,
          );
        }
        star(c, b.x, b.y, 6, 20 + k * 40, 8 + k * 16, rgba('white', a * 0.5), b.seed + k * 2);
        break;
      }
      case 'guard': {
        if (age > 0.42) break;
        const k = age / 0.42;
        const a = 1 - k;
        ring(c, b.x, b.y, 14 + k * (b.radius + 26), rgba('blue', a * 0.85), 4 * a + 1);
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3 + k;
          line(c, b.x + Math.cos(ang) * (12 + k * b.radius), b.y + Math.sin(ang) * (12 + k * b.radius), b.x + Math.cos(ang) * (24 + k * b.radius), b.y + Math.sin(ang) * (24 + k * b.radius), rgba('teal', a), 2.4);
        }
        break;
      }
      case 'naked': {
        if (age > 0.5) break;
        const k = age / 0.5;
        const a = 1 - k;
        star(c, b.x, b.y, 8, 26 + k * (b.radius + 50), 11 + k * 22, rgba('white', a * 0.9), b.seed);
        star(c, b.x, b.y, 8, 18 + k * (b.radius + 34), 8 + k * 16, rgba(tone, a * 0.85), b.seed + 0.4);
        ring(c, b.x, b.y, 16 + k * (b.radius + 30), rgba(tone, a * 0.7), 3);
        for (let i = 0; i < 8; i++) {
          const ang = i * 0.785 + b.seed;
          line(c, b.x + Math.cos(ang) * (22 + k * b.radius), b.y + Math.sin(ang) * (22 + k * b.radius), b.x + Math.cos(ang) * (36 + k * b.radius), b.y + Math.sin(ang) * (36 + k * b.radius), rgba('white', a * 0.8), 2.4);
        }
        break;
      }
      case 'break': {
        if (age > 0.5) break;
        const k = age / 0.5;
        const a = 1 - k;
        ring(c, b.x, b.y, 14 + k * (b.radius + 30), rgba('red', a * 0.9), 4);
        for (let i = 0; i < 7; i++) {
          const ang = i * 0.9 + b.seed;
          const r = 12 + k * (b.radius + 26);
          c.save();
          c.translate(b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r);
          c.rotate(ang + k * 2);
          path(c, [[-6, -4], [5, -1], [2, 6], [-5, 3]], rgba('red', a * 0.9));
          c.restore();
        }
        break;
      }
      case 'slash': {
        if (age > 0.3) break;
        const k = age / 0.3;
        const a = 1 - k;
        c.translate(b.x, b.y);
        c.rotate(b.angle);
        c.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const off = (i - 1) * 0.2;
          c.beginPath();
          c.arc(0, 0, b.radius * (1 - i * 0.12) * (0.85 + 0.3 * k), -1.1 + off + k * 0.4, -0.1 + off + k * 0.4);
          c.strokeStyle = i === 1 ? rgba('white', a * 0.95) : rgba(b.tone, a * 0.8);
          c.lineWidth = i === 1 ? 10 * a + 1 : 4;
          c.stroke();
        }
        break;
      }
      case 'axe': {
        if (age > 0.32) break;
        const k = age / 0.32;
        const a = 1 - k;
        c.translate(b.x, b.y);
        c.rotate(b.angle);
        c.lineCap = 'round';
        // 3겹 황금 참격 아크 (다중 잔상)
        const layers = [
          { r: b.radius * (0.86 + 0.3 * k), w: 15 * a + 2, col: rgba('gold', a * 0.95), a0: -1.12 + k * 0.55, a1: 0.42 + k * 0.55 },
          { r: b.radius * 0.98 * (0.9 + 0.26 * k), w: 7 * a + 1, col: rgba('white', a * 0.92), a0: -1.06 + k * 0.55, a1: 0.36 + k * 0.55 },
          { r: b.radius * 1.16 * (0.9 + 0.26 * k), w: 4 * a + 1, col: rgba('pink', a * 0.5), a0: -1.2 + k * 0.55, a1: 0.44 + k * 0.55 },
        ];
        for (const L of layers) {
          c.beginPath();
          c.arc(0, 0, L.r, L.a0, L.a1);
          c.strokeStyle = L.col;
          c.lineWidth = L.w;
          c.stroke();
        }
        // 참격이 지나간 자리에 터지는 금빛 별과 파편
        c.globalCompositeOperation = 'lighter';
        star(c, Math.cos(0.1 + b.seed) * 14, Math.sin(0.1 + b.seed) * 14, 4, 20 * a + 4, 6 * a + 2, rgba('white', a * 0.9), b.seed + k * 3);
        for (let i = 0; i < 7; i++) {
          const ang = -1.0 + i * 0.32 + b.seed * 0.2;
          const rr = 18 + k * (b.radius + 26 + (i % 3) * 12);
          const px = Math.cos(ang) * rr;
          const py = Math.sin(ang) * rr;
          if (i % 2) {
            star(c, px, py, 4, 5 * a + 1.5, 1.8 * a + 0.6, rgba('gold', a * 0.95), ang + k * 2);
          } else {
            ellipse(c, px, py, 3.4 * a + 1.2, 3.4 * a + 1.2, rgba('white', a * 0.9));
          }
        }
        ring(c, 0, 0, 14 + k * (b.radius * 0.9 + 20), rgba('gold', a * 0.55), 3 * a + 1);
        break;
      }
      case 'finisher': {
        if (age > 0.95) break;
        const k = age / 0.95;
        const a = 1 - k;
        const R = b.radius;
        c.translate(b.x, b.y);
        // 화면을 가르는 거대한 X자 황금 대참격
        c.globalCompositeOperation = 'lighter';
        c.lineCap = 'round';
        for (const dir of [1, -1]) {
          c.save();
          c.rotate(dir * 0.72 + b.angle * 0.2);
          for (let i = 0; i < 4; i++) {
            const len = R * (0.55 + 0.6 * k) * (1 - i * 0.16);
            const w = (30 - i * 6) * a + 3;
            c.beginPath();
            c.moveTo(-len, 0);
            c.quadraticCurveTo(0, -w * 1.4, len, 0);
            c.quadraticCurveTo(0, w * 1.4, -len, 0);
            c.strokeStyle = i === 1 ? rgba('white', a * 0.95) : i === 2 ? rgba('gold', a * 0.9) : rgba('pink', a * 0.45);
            c.lineWidth = w;
            c.stroke();
          }
          c.restore();
        }
        // 거대한 충격파 링 3겹
        for (let i = 0; i < 3; i++) {
          const kk = clamp(k * 1.35 - i * 0.12, 0, 1);
          if (kk <= 0) continue;
          ring(c, 0, 0, 26 + kk * (R + i * 34), rgba(i === 1 ? 'white' : 'gold', (1 - kk) * 0.95), 9 * (1 - kk) + 2);
          ring(c, 0, 0, 16 + kk * (R * 0.8 + i * 26), rgba('pink', (1 - kk) * 0.55), 4 * (1 - kk) + 1);
        }
        // 중심 섬광
        const flashR = 60 + k * 120;
        const g = c.createRadialGradient(0, 0, 4, 0, 0, flashR);
        g.addColorStop(0, rgba('white', a * 0.95));
        g.addColorStop(0.35, rgba('gold', a * 0.75));
        g.addColorStop(1, rgba('gold', 0));
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, flashR, 0, Math.PI * 2);
        c.fill();
        // 거대 별 + 흩어지는 금빛 파편
        star(c, 0, 0, 10, 64 * a + 18, 22 * a + 6, rgba('white', a * 0.95), k * 1.8 + b.seed);
        star(c, 0, 0, 8, 92 * a + 22, 28 * a + 8, rgba('gold', a * 0.8), -k * 1.2);
        for (let i = 0; i < 24; i++) {
          const ang = i * 0.262 + b.seed + k * 0.4;
          const rr = 22 + k * (R + 20 + (i % 4) * 24);
          const px = Math.cos(ang) * rr;
          const py = Math.sin(ang) * rr;
          if (i % 3 === 0) {
            star(c, px, py, 4, 9 * a + 2, 3 * a + 0.8, rgba(i % 2 ? 'gold' : 'white', a * 0.95), ang + k * 4);
          } else if (i % 3 === 1) {
            ellipse(c, px, py, 5.5 * a + 1.4, 5.5 * a + 1.4, rgba('gold', a * 0.95));
          } else {
            c.save();
            c.translate(px, py);
            c.rotate(ang);
            c.fillStyle = rgba('white', a * 0.85);
            c.beginPath();
            c.moveTo(0, -3 - 3 * a);
            c.lineTo(11 * a + 3, 0);
            c.lineTo(0, 3 + 3 * a);
            c.lineTo(-11 * a - 3, 0);
            c.closePath();
            c.fill();
            c.restore();
          }
        }
        break;
      }
      case 'fist': {
        if (age > 0.34) break;
        const k = age / 0.34;
        const a = 1 - k;
        c.translate(b.x, b.y);
        c.rotate(b.angle);
        c.globalCompositeOperation = 'lighter';
        c.lineCap = 'round';
        // 주먹 충격 — 은백·청록 3겹 충격 아크 (도끼 참격 아님)
        for (let i = 0; i < 3; i++) {
          const rr = b.radius * (0.62 + 0.38 * k) * (1 - i * 0.14);
          c.beginPath();
          c.arc(0, 0, rr, -0.55, 0.55);
          c.strokeStyle = i === 1 ? rgba('white', a * 0.95) : i === 0 ? rgba('teal', a * 0.85) : rgba('white', a * 0.35);
          c.lineWidth = i === 1 ? 8 * a + 1.5 : 4 * a + 1;
          c.stroke();
        }
        star(c, 0, 0, 5, 22 * a + 4, 8 * a + 1.5, rgba('white', a * 0.95), b.seed + k * 2);
        for (let i = 0; i < 8; i++) {
          const ang = -0.8 + i * 0.23 + b.seed * 0.1;
          const rr = 14 + k * (b.radius + 18 + (i % 3) * 10);
          ellipse(c, Math.cos(ang) * rr, Math.sin(ang) * rr, 3.2 * a + 1, 3.2 * a + 1, rgba(i % 2 ? 'white' : 'teal', a * 0.9));
        }
        ring(c, 0, 0, 10 + k * (b.radius * 0.8 + 14), rgba('teal', a * 0.5), 2.5 * a + 1);
        break;
      }
      case 'headbutt': {
        if (age > 0.95) break;
        const k = age / 0.95;
        const a = 1 - k;
        const R = b.radius;
        c.translate(b.x, b.y);
        c.globalCompositeOperation = 'lighter';
        // 주사위 박치기 피니시 — 은백·청록 충격파와 회전하는 주사위 별 (황금 X 참격 없음)
        for (let i = 0; i < 3; i++) {
          const kk = clamp(k * 1.35 - i * 0.12, 0, 1);
          if (kk <= 0) continue;
          ring(c, 0, 0, 30 + kk * (R + i * 30), rgba(i === 1 ? 'white' : 'teal', (1 - kk) * 0.95), 9 * (1 - kk) + 2);
          ring(c, 0, 0, 16 + kk * (R * 0.8 + i * 22), rgba('pink', (1 - kk) * 0.4), 4 * (1 - kk) + 1);
        }
        const flashR = 66 + k * 120;
        const g = c.createRadialGradient(0, 0, 4, 0, 0, flashR);
        g.addColorStop(0, rgba('white', a * 0.95));
        g.addColorStop(0.4, rgba('teal', a * 0.6));
        g.addColorStop(1, rgba('teal', 0));
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, flashR, 0, Math.PI * 2);
        c.fill();
        star(c, 0, 0, 10, 70 * a + 18, 24 * a + 6, rgba('white', a * 0.95), k * 1.8 + b.seed);
        star(c, 0, 0, 8, 96 * a + 22, 30 * a + 8, rgba('teal', a * 0.8), -k * 1.2);
        // 굴러가는 주사위 조각
        for (let i = 0; i < 16; i++) {
          const ang = i * 0.392 + b.seed + k * 0.5;
          const rr = 24 + k * (R + 18 + (i % 4) * 22);
          const px = Math.cos(ang) * rr;
          const py = Math.sin(ang) * rr;
          c.save();
          c.translate(px, py);
          c.rotate(ang + k * 3);
          roundRect(c, -7 * a - 2, -7 * a - 2, 14 * a + 4, 14 * a + 4, 3);
          c.fillStyle = rgba(i % 2 ? 'white' : 'teal', a * 0.9);
          c.fill();
          ellipse(c, 0, 0, 2.2 * a + 0.8, 2.2 * a + 0.8, rgba('gold', a * 0.9));
          c.restore();
        }
        break;
      }
      case 'gold': {
        if (age > 0.8) break;
        const k = age / 0.8;
        const a = 1 - k;
        for (let i = 0; i < 3; i++) {
          ring(c, b.x, b.y, 20 + k * (b.radius + i * 26), rgba(i === 1 ? 'white' : 'gold', a * 0.55), 4 * a + 1);
        }
        for (let i = 0; i < 14; i++) {
          const ang = i * 0.448 + b.seed;
          const r = 16 + k * (b.radius + 30 + (i % 3) * 16);
          ellipse(c, b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r, 4 * (1 - k) + 1, 4 * (1 - k) + 1, rgba(i % 2 ? 'gold' : 'white', a * 0.9));
        }
        break;
      }
      case 'shock': {
        if (age > 0.6) break;
        const k = age / 0.6;
        const a = 1 - k;
        const r = b.radius * (0.6 + 0.8 * k);
        const g = c.createRadialGradient(b.x, b.y, 4, b.x, b.y, r);
        g.addColorStop(0, rgba('white', a * 0.8));
        g.addColorStop(0.4, rgba(tone, a * 0.55));
        g.addColorStop(1, rgba(tone, 0));
        c.fillStyle = g;
        c.beginPath();
        c.arc(b.x, b.y, r, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'dust': {
        if (age > 0.5) break;
        const k = age / 0.5;
        const a = 1 - k;
        for (let i = 0; i < 8; i++) {
          const ang = i * 0.785 + b.seed;
          ellipse(c, b.x + Math.cos(ang) * k * b.radius, b.y + Math.sin(ang) * k * b.radius * 0.4, 8 * (1 - k) + 2, 5 * (1 - k) + 1, rgba('white', a * 0.18));
        }
        break;
      }
      case 'heart': {
        if (age > 0.75) break;
        const k = age / 0.75;
        const a = 1 - k;
        for (let i = 0; i < 8; i++) {
          const ang = i * 0.785 + b.seed;
          const r = 14 + k * (b.radius + (i % 3) * 18);
          heart(c, b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r - k * 26, 6 * (1 - k) + 2, rgba(i % 2 ? 'pink' : 'gold', a * 0.9), Math.sin(ang + k) * 0.5);
        }
        ring(c, b.x, b.y, 12 + k * (b.radius + 24), rgba('pink', a * 0.5), 2.5);
        break;
      }
      case 'coin': {
        if (age > 0.6) break;
        const k = age / 0.6;
        const a = 1 - k;
        for (let i = 0; i < 6; i++) {
          const ang = -1.2 + i * 0.42 + b.seed * 0.1;
          const r = 10 + k * (b.radius + 18);
          const cx = b.x + Math.cos(ang) * r;
          const cy = b.y + Math.sin(ang) * r - k * 18;
          ellipse(c, cx, cy, 5 * (1 - k) + 1.5, 7 * (1 - k) + 2, rgba('gold', a));
          ellipse(c, cx, cy, 2.5 * (1 - k) + 0.8, 4 * (1 - k) + 1, rgba('white', a * 0.7));
        }
        break;
      }
      case 'ko': {
        if (age > 1.0) break;
        const k = age / 1.0;
        const a = 1 - k;
        for (let i = 0; i < 3; i++) {
          const kk = clamp(k * 1.4 - i * 0.12, 0, 1);
          if (kk <= 0) continue;
          ring(c, b.x, b.y, 20 + kk * (b.radius + 60 + i * 18), rgba(i === 1 ? 'white' : b.tone, (1 - kk) * 0.85), 5 * (1 - kk) + 1);
        }
        for (let i = 0; i < 14; i++) {
          const ang = i * 0.448 + b.seed;
          const r = 14 + k * (b.radius + 40 + (i % 3) * 14);
          ellipse(c, b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r - k * 20, 4 * (1 - k) + 1, 4 * (1 - k) + 1, rgba(i % 2 ? 'gold' : b.tone, a * 0.9));
        }
        break;
      }
    }
    c.restore();
  }
}

function drawPopups(c: Ctx, m: DuelModel, reduced: boolean) {
  for (const p of m.popups) {
    const age = m.clock - p.at;
    if (age < 0 || age > p.life) continue;
    // 설정: 데미지 숫자 팝업 OFF — 수치 팝업만 숨기고 대사·연출은 그대로 둔다
    if (!m.settings.damageNumbers && /^(−|기모찌 \+|잭팟! \+|\+)/.test(p.text)) continue;
    const prog = age / p.life;
    const pop = age < 0.09 ? 0.66 + (age / 0.09) * 0.5 : 1.16 - prog * 0.1;
    const rise = reduced ? 0 : age * 30;
    const alpha = prog > 0.7 ? (1 - prog) / 0.3 : 1;
    c.save();
    c.globalAlpha = clamp(alpha, 0, 1);
    c.translate(clamp(p.x, 70, W - 70), Math.max(42, p.y - rise));
    c.scale(pop, pop);
    label(c, p.text, 0, 0, rgba(p.tone, 1), p.size, 5);
    c.restore();
  }
}

/** 러시 중 화면 장식 — 황금도끼는 금색, 맨몸 아이언 피스트는 은백·청록 스피드라인 */
function drawRushOverlay(c: Ctx, m: DuelModel) {
  if (!m.rushing) return;
  const t = m.clock;
  const axe = m.rushStyle === 'axe';
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + t * 0.6;
    const r0 = 300 + (i % 3) * 30;
    const r1 = r0 + 120;
    line(
      c,
      CHEST.x + Math.cos(ang) * r0,
      CHEST.y + Math.sin(ang) * r0 * 0.72,
      CHEST.x + Math.cos(ang) * r1,
      CHEST.y + Math.sin(ang) * r1 * 0.72,
      rgba(axe ? (i % 2 ? 'gold' : 'white') : i % 2 ? 'teal' : 'white', 0.12),
      3,
    );
  }
  c.restore();
  // 러시 남은 시간 바
  const left = m.rushLeft / m.rushDuration;
  const bx = CX - 140;
  c.save();
  roundRect(c, bx, H - 24, 280, 12, 6);
  c.fillStyle = 'rgba(8,6,16,0.75)';
  c.fill();
  roundRect(c, bx + 2, H - 22, 276 * clamp(left, 0, 1), 8, 4);
  c.fillStyle = axe ? rgba('gold', 0.95) : rgba('teal', 0.95);
  c.fill();
  c.restore();
  label(c, axe ? '연타! 황금도끼' : '연타! 주사위 박치기', CX, H - 30, axe ? rgba('gold', 1) : rgba('teal', 1), 14, 4);
}

// ───────────────────────────── main draw ─────────────────────────────

/** 설정(화면 흔들림)과 모션 감소 옵션을 반영한 카메라 셰이크 세기 */
export function shakeLevel(
  m: Pick<DuelModel, 'shake' | 'settings'>,
  reduced: boolean,
): number {
  if (reduced || !m.settings.screenShake) return 0;
  return m.shake;
}

export function drawDuel(c: Ctx, m: DuelModel, art: Art, width: number, height: number, reduced: boolean) {
  // 와이드 논리 좌표계(860×440)를 캔버스에 등비로 맞춘다 (캔버스 비율이 같으면 꽉 찬다)
  const k = Math.max(0.0001, Math.min(width / W, height / H));
  const ox = (width - W * k) / 2;
  const oy = (height - H * k) / 2;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#0d0812';
  c.fillRect(0, 0, width, height);
  c.setTransform(k, 0, 0, k, ox, oy);

  const bg = ensureDeck();
  if (bg) c.drawImage(bg, 0, 0, W, H);
  else paintShip(c);
  drawDynamicBackdrop(c, m.clock, reduced);

  // 설정: 화면 흔들림 ON/OFF
  const sh = shakeLevel(m, reduced);
  // 러시 중에는 연타에 맞춰 미세 진동이 계속 살아 있다
  const rushJitter = !reduced && m.settings.screenShake && m.rushing ? 1.3 + Math.min(2.4, m.swings * 0.035) : 0;
  c.save();
  c.translate(
    Math.sin(m.clock * 71) * sh * 0.9 + Math.sin(m.clock * 143) * rushJitter,
    Math.cos(m.clock * 89) * sh * 0.7 + Math.cos(m.clock * 117) * rushJitter,
  );

  // 무대 조명
  const spot = c.createRadialGradient(CX, 296, 60, CX, 296, 430);
  spot.addColorStop(0, 'rgba(255,214,150,0.1)');
  spot.addColorStop(1, 'rgba(255,150,90,0)');
  c.fillStyle = spot;
  c.fillRect(0, 110, W, 330);

  if (m.phase === 'fight' || m.phase === 'paused') drawTelegraph(c, m, reduced);

  drawEnemy(c, m, art, reduced);
  drawDice(c, m, art, reduced);
  drawStrike(c, m);
  drawBursts(c, m);
  drawRushOverlay(c, m);
  drawPopups(c, m, reduced);

  c.restore();

  // 화면 플래시
  if (m.flash > 0.002) {
    c.fillStyle = rgba(m.flashTone, Math.min(0.46, m.flash));
    c.fillRect(0, 0, W, H);
  }

  // 저체력 경고
  if ((m.phase === 'fight' || m.phase === 'paused') && m.hp <= 30) {
    const urgency = 0.5 + 0.5 * Math.sin(m.clock * 6);
    const vg = c.createRadialGradient(CX, 290, 250, CX, 290, 560);
    vg.addColorStop(0, 'rgba(255,40,60,0)');
    vg.addColorStop(1, `rgba(255,40,60,${0.16 + 0.12 * urgency})`);
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
  }

  // 러시 중엔 화면 가장자리 색 (황금도끼=금빛 / 아이언 피스트=청록)
  if (m.rushing) {
    const tone: FxTone = m.rushStyle === 'axe' ? 'gold' : 'teal';
    const vg = c.createRadialGradient(CX, 290, 280, CX, 290, 540);
    vg.addColorStop(0, rgba(tone, 0));
    vg.addColorStop(1, rgba(tone, 0.2 + 0.09 * Math.sin(m.clock * 12)));
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);
  }
}

// ───────────────────────────── 로비·인벤토리 쇼케이스 ─────────────────────────────

export interface LobbyScene {
  /** 지금 장착 중인 황금갑옷 부위 — 0개면 맨몸, 4개면 완전체 */
  parts: ArmorPartId[];
  clock: number;
  reduced: boolean;
}

/**
 * 로비·인벤토리 중앙 쇼케이스 — 그란 테소로 VIP룸 배경 위에 다이스를 가운데 세운다.
 * 장착한 황금갑옷 부위가 바뀌면 즉시 외형(금빛 부위 → 완전 황금갑옷)과 아우라가 바뀐다.
 */
export function drawLobby(c: Ctx, art: Art, scene: LobbyScene, width: number, height: number) {
  const t = scene.clock;
  const parts = (scene.parts ?? []).filter(id => ARMOR_PARTS.some(p => p.id === id));
  // 배경(VIP룸)은 화면을 꽉 채우도록 cover-fit 하되 바닥 쪽을 남기도록 맞춘다
  const k = Math.max(0.0001, Math.max(width / W, height / H));
  const ox = (width - W * k) / 2;
  const oy = Math.min(0, height - 396 * k);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#0b0911';
  c.fillRect(0, 0, width, height);

  const bg = ensureDeck();
  c.setTransform(k, 0, 0, k, ox, oy);
  if (bg) c.drawImage(bg, 0, 0, W, H);
  else paintShip(c);
  drawDynamicBackdrop(c, t, scene.reduced);

  // 다이스는 캔버스 픽셀 좌표로 화면 가운데 아래에 세운다
  c.setTransform(1, 0, 0, 1, 0, 0);
  const cx = width / 2;
  const diceH = Math.max(110, Math.min(height * 0.8, width * 0.5, 300));
  const feetY = height * (width < 520 ? 0.88 : 0.92);
  const headY = feetY - diceH;

  // 무대 조명
  const spot = c.createRadialGradient(cx, feetY - diceH * 0.45, diceH * 0.1, cx, feetY - diceH * 0.45, diceH * 0.95);
  spot.addColorStop(0, 'rgba(255,214,150,0.18)');
  spot.addColorStop(1, 'rgba(255,150,90,0)');
  c.fillStyle = spot;
  c.fillRect(0, 0, width, height);

  const tier = parts.length;
  drawShadow(c, cx, feetY + diceH * 0.02, diceH * 0.4);

  // 황금갑옷 부위 수별 아우라 — 늘어날수록 밝고 넓게 빛난다
  if (tier > 0) {
    const pulse = 0.5 + 0.5 * Math.sin(t * (2.2 + tier * 0.4));
    const rad = diceH * (0.4 + tier * 0.055) + pulse * 6;
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g = c.createRadialGradient(cx, feetY - diceH * 0.48, diceH * 0.05, cx, feetY - diceH * 0.48, rad);
    g.addColorStop(0, rgba('gold', 0.1 + tier * 0.05));
    g.addColorStop(0.6, rgba('gold', 0.04 + tier * 0.025));
    g.addColorStop(1, rgba('gold', 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, feetY - diceH * 0.48, rad, 0, Math.PI * 2);
    c.fill();
    c.restore();
    if (!scene.reduced) {
      const count = tier * 3;
      for (let i = 0; i < count; i++) {
        const a = t * (1.1 + tier * 0.22) + (i * Math.PI * 2) / count;
        const rr = diceH * (0.3 + (i % 3) * 0.07);
        const sx = cx + Math.cos(a) * rr;
        const sy = feetY - diceH * 0.58 + Math.sin(a) * rr * 0.7 - ((t * 14 + i * 11) % 26);
        star(c, sx, sy, 4, 4 + (i % 2) * 2.5, 1.6, rgba(i % 2 ? 'gold' : 'white', 0.45 + 0.35 * Math.sin(t * 3 + i)), a);
      }
    }
  }

  // 숨 쉬는 아이들 애니메이션 (16프레임 시트 + 미세한 호흡 스케일)
  const frame = idleFrame(t, 8);
  const breathe = scene.reduced ? 0 : Math.sin(t * 1.9) * 0.014;
  const bob = scene.reduced ? 0 : Math.sin(t * 1.9) * 1.8;
  drawDiceFrame(c, art, 'idle', frame, cx, feetY + bob, diceH, parts, {
    sx: 1 + breathe * 0.4,
    sy: 1 + breathe,
  });
  // 장착한 부위 위로 금빛 아우라·별 반짝임 (실시간 외형은 부위별 오버레이 시트가 그린다)
  if (parts.length > 0) {
    drawArmorGlow(c, cx, feetY + bob, diceH, parts, t, scene.reduced);
  }

  // 황금갑옷 광택 스윕
  if (tier > 0 && !scene.reduced) {
    const glint = (t * 0.45) % 1;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = (0.26 + tier * 0.05) * (1 - glint);
    ellipse(c, cx - diceH * 0.09 + glint * diceH * 0.35, headY + diceH * 0.15 + glint * diceH * 0.2, 5, 17, rgba('gold', 0.95));
    c.restore();
  }

  // 바닥의 둥근 무대 링
  c.save();
  c.strokeStyle = rgba('gold', 0.32 + tier * 0.06);
  c.lineWidth = 1.6;
  c.beginPath();
  c.ellipse(cx, feetY + diceH * 0.01, diceH * 0.47 + tier * 3, diceH * 0.13 + (tier > 0 ? 1 : 0), 0, 0, Math.PI * 2);
  c.stroke();
  c.strokeStyle = rgba('gold', 0.16);
  c.lineWidth = 1;
  c.beginPath();
  c.ellipse(cx, feetY + diceH * 0.01, diceH * 0.56 + tier * 4, diceH * 0.16 + (tier > 0 ? 1 : 0), 0, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

/** 검증용: 시트의 16프레임을 셀 경계·발 기준선과 함께 그린다 (?frames=이름) */
export function drawFrameDebug(c: Ctx, art: Art, name: string, width: number, height: number) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#101018';
  c.fillRect(0, 0, width, height);
  const img = art[name];
  if (!img || !img.complete || img.naturalWidth === 0) {
    c.fillStyle = '#ff8888';
    c.font = '20px monospace';
    c.fillText('sheet not loaded: ' + name, 24, 40);
    return;
  }
  const cols = SHEET.cols;
  const rows = SHEET.rows;
  const pad = 24;
  const cellPx = Math.floor(Math.min((width - pad * 2) / cols, (height - pad * 2 - 36) / rows));
  const ox = (width - cellPx * cols) / 2;
  const oy = pad + 24;
  const cell = img.naturalWidth / cols;
  c.fillStyle = '#ffe9b0';
  c.font = 'bold 18px monospace';
  c.fillText(name + '  ·  4×4 · 16 frames · cell ' + cell + 'px', ox, pad + 12);
  for (let i = 0; i < 16; i++) {
    const cx = ox + (i % cols) * cellPx;
    const cy = oy + Math.floor(i / cols) * cellPx;
    c.drawImage(img, (i % cols) * cell, Math.floor(i / cols) * cell, cell, cell, cx, cy, cellPx, cellPx);
    c.strokeStyle = 'rgba(120,220,255,0.35)';
    c.lineWidth = 1;
    c.strokeRect(cx + 0.5, cy + 0.5, cellPx - 1, cellPx - 1);
    // 발 기준선 (셀 y=250/256)
    const fy = cy + (cellPx * SHEET.feet) / SHEET.cell;
    c.strokeStyle = 'rgba(255,90,120,0.75)';
    c.beginPath();
    c.moveTo(cx, fy);
    c.lineTo(cx + cellPx, fy);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.font = '11px monospace';
    c.fillText(String(i), cx + 4, cy + 14);
  }
}
