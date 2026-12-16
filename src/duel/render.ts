import { ARENA, DuelModel, RULES, SIZE, STAGES, clamp, mix, type ActiveAttack, type FxTone, type Tone } from './model';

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
};

const rgba = (tone: FxTone, a: number) => `rgba(${RGB[tone]},${clamp(a, 0, 1)})`;
const fx = (tone: FxTone | Tone): FxTone => (tone === 'guard' ? 'blue' : tone === 'danger' ? 'red' : tone);

function hexA(hex: string, a: number) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`;
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const base = import.meta.env.BASE_URL;
const files = {
  dice: 'dice-idle',
  hurt: 'dice-hit',
  swing: 'dice-headbutt',
  ko: 'dice-ko',
  parry: 'dice-parry',
  fever: 'dice-fever',
} as const;
export type Art = Record<keyof typeof files, HTMLImageElement>;

export function loadDuelArt(): Art {
  return Object.fromEntries(
    Object.entries(files).map(([key, file]) => {
      const img = new Image();
      img.src = base + 'assets/sprites/' + file + '.png';
      return [key, img];
    }),
  ) as Art;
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

  // Sky
  const sky = c.createLinearGradient(0, 0, 0, 122);
  sky.addColorStop(0, '#0a0820');
  sky.addColorStop(0.45, '#24163c');
  sky.addColorStop(0.78, '#55294c');
  sky.addColorStop(1, '#a04e42');
  c.fillStyle = sky;
  c.fillRect(0, 0, SIZE, 122);

  // Setting sun glow on horizon
  const sun = c.createRadialGradient(240, 112, 4, 240, 112, 96);
  sun.addColorStop(0, 'rgba(255,190,120,0.85)');
  sun.addColorStop(0.32, 'rgba(255,140,90,0.36)');
  sun.addColorStop(1, 'rgba(255,120,90,0)');
  c.fillStyle = sun;
  c.fillRect(90, 0, 300, 130);
  ellipse(c, 240, 108, 26, 18, 'rgba(255,205,140,0.85)');

  // Stars
  for (let i = 0; i < 46; i++) {
    const x = rnd() * SIZE;
    const y = rnd() * 78;
    const s = 0.5 + rnd() * 1.2;
    ellipse(c, x, y, s, s, `rgba(255,240,220,${0.25 + rnd() * 0.55})`);
  }

  // Ocean
  const sea = c.createLinearGradient(0, 106, 0, 164);
  sea.addColorStop(0, '#173a4b');
  sea.addColorStop(0.4, '#0d2a3a');
  sea.addColorStop(1, '#071826');
  c.fillStyle = sea;
  c.fillRect(0, 106, SIZE, 60);
  // moon/sun reflection on water
  for (let i = 0; i < 9; i++) {
    const w = 42 - i * 3.2;
    const y = 114 + i * 4.4;
    ellipse(c, 240 + Math.sin(i * 1.3) * 8, y, Math.max(3, w), 1.1, `rgba(255,180,120,${0.32 - i * 0.03})`);
  }

  // Ship aft wall / rail (y 118..160)
  const wall = c.createLinearGradient(0, 118, 0, 162);
  wall.addColorStop(0, '#3c2628');
  wall.addColorStop(1, '#241720');
  c.fillStyle = wall;
  c.fillRect(0, 124, SIZE, 40);
  // horizontal wall planks
  c.strokeStyle = 'rgba(18,10,14,0.6)';
  c.lineWidth = 1;
  for (let y = 132; y < 162; y += 9) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(SIZE, y);
    c.stroke();
  }
  // mast behind
  const mast = c.createLinearGradient(230, 0, 250, 0);
  mast.addColorStop(0, '#2a1a1a');
  mast.addColorStop(0.5, '#6b4632');
  mast.addColorStop(1, '#2a1a1a');
  c.fillStyle = mast;
  c.fillRect(233, 0, 14, 128);
  c.fillStyle = 'rgba(0,0,0,0.28)';
  for (let y = 18; y < 126; y += 22) c.fillRect(233, y, 14, 2);
  // crow's nest
  path(c, [[218, 48], [262, 48], [254, 38], [226, 38]], '#4a3226', '#1a1014', 1.5);
  path(c, [[220, 48], [260, 48], [258, 56], [222, 56]], '#33211c', '#1a1014', 1.5);
  // rigging ropes
  c.strokeStyle = 'rgba(220,190,140,0.2)';
  c.lineWidth = 1;
  for (const [x1, y1, x2, y2] of [[233, 10, 70, 124], [247, 10, 410, 124], [237, 50, 150, 124], [243, 50, 330, 124]]) {
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }

  // Rail top beam & posts
  c.fillStyle = '#5a3c2b';
  c.fillRect(0, 117, SIZE, 9);
  c.fillStyle = '#8a6540';
  c.fillRect(0, 117, SIZE, 2.5);
  c.fillStyle = 'rgba(0,0,0,0.45)';
  c.fillRect(0, 124.5, SIZE, 2);
  for (let x = 20; x <= 460; x += 44) {
    c.fillStyle = '#3f2a22';
    c.fillRect(x - 4, 124, 8, 36);
    c.fillStyle = '#6d4c34';
    c.fillRect(x - 4, 124, 2.5, 36);
    ellipse(c, x, 120, 5, 4, '#c79a58');
    ellipse(c, x, 120, 2.2, 1.8, '#5a3c2b');
  }
  // rope swags between posts
  c.strokeStyle = 'rgba(214,178,120,0.5)';
  c.lineWidth = 1.6;
  for (let x = 20; x < 460; x += 44) {
    c.beginPath();
    c.moveTo(x, 130);
    c.quadraticCurveTo(x + 22, 144, x + 44, 130);
    c.stroke();
  }

  // ── Deck floor (y 158..480) ──
  const floor = c.createLinearGradient(0, 158, 0, 480);
  floor.addColorStop(0, '#3a2a2b');
  floor.addColorStop(0.45, '#2d2126');
  floor.addColorStop(1, '#19131b');
  c.fillStyle = floor;
  c.fillRect(0, 158, SIZE, 322);

  // Wooden planks (vertical strips) with staggered joints & grain
  const plankW = 40;
  for (let col = 0; col < SIZE / plankW; col++) {
    const x = col * plankW;
    const tint = 0.82 + rnd() * 0.3;
    c.fillStyle = `rgba(${Math.round(72 * tint)},${Math.round(50 * tint)},${Math.round(46 * tint)},0.55)`;
    c.fillRect(x, 158, plankW, 322);
    // grain
    for (let g = 0; g < 4; g++) {
      const gx = x + 5 + rnd() * (plankW - 10);
      c.strokeStyle = `rgba(20,12,14,${0.14 + rnd() * 0.14})`;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(gx, 160);
      c.bezierCurveTo(gx + rnd() * 6 - 3, 240, gx - rnd() * 6 + 3, 360, gx + rnd() * 4 - 2, 478);
      c.stroke();
    }
    // seam
    c.fillStyle = 'rgba(10,6,10,0.62)';
    c.fillRect(x - 0.8, 158, 1.6, 322);
    // staggered horizontal joints with nails
    for (let row = 0; row < 4; row++) {
      const jy = 186 + row * 78 + (col % 2 ? 36 : 0);
      if (jy > 476) continue;
      c.fillStyle = 'rgba(10,6,10,0.5)';
      c.fillRect(x, jy, plankW, 1.4);
      ellipse(c, x + 6, jy + 5, 1.4, 1.4, 'rgba(230,200,150,0.45)');
      ellipse(c, x + plankW - 6, jy + 5, 1.4, 1.4, 'rgba(230,200,150,0.45)');
    }
  }

  // Arena boundary: outer brass frame + inner glow line + corner brackets
  const L = ARENA.left, R = ARENA.right, T = ARENA.top, B = ARENA.bottom;
  // slightly lighter deck inside the ring
  const ringLight = c.createRadialGradient(240, 290, 30, 240, 290, 230);
  ringLight.addColorStop(0, 'rgba(255,190,120,0.10)');
  ringLight.addColorStop(0.7, 'rgba(255,170,110,0.03)');
  ringLight.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = ringLight;
  roundRect(c, L, T, R - L, B - T, 20);
  c.fill();

  c.save();
  roundRect(c, L, T, R - L, B - T, 20);
  c.strokeStyle = 'rgba(210,165,95,0.85)';
  c.lineWidth = 2.6;
  c.stroke();
  roundRect(c, L - 6, T - 6, R - L + 12, B - T + 12, 24);
  c.strokeStyle = 'rgba(120,80,60,0.8)';
  c.lineWidth = 1.4;
  c.stroke();
  roundRect(c, L + 7, T + 7, R - L - 14, B - T - 14, 14);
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

  // center deck emblem: compass rose + anchor (low contrast brass inlay)
  c.save();
  c.translate(240, 300);
  c.globalAlpha = 0.3;
  // compass rings
  c.strokeStyle = '#d9b16c';
  c.lineWidth = 3;
  c.beginPath();
  c.ellipse(0, 0, 104, 92, 0, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 1.2;
  c.beginPath();
  c.ellipse(0, 0, 94, 82, 0, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([5, 7]);
  c.beginPath();
  c.ellipse(0, 0, 86, 74, 0, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  // compass rays
  for (let i = 0; i < 8; i++) {
    c.save();
    c.rotate((i * Math.PI) / 4);
    const len = i % 2 ? 58 : 78;
    path(c, [[0, -len], [6, -10], [0, 0], [-6, -10]], i % 2 ? '#b58b55' : '#e2bd7c');
    c.restore();
  }
  // anchor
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
  // rope around emblem
  c.strokeStyle = 'rgba(190,150,95,0.7)';
  c.lineWidth = 1.6;
  c.setLineDash([7, 4]);
  c.beginPath();
  c.ellipse(0, 0, 112, 98, 0, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  c.restore();

  // corner bollards
  for (const [bx, by] of [[34, 150], [446, 150], [34, 446], [446, 446]] as const) {
    ellipse(c, bx, by + 4, 12, 5, 'rgba(0,0,0,0.45)');
    roundRect(c, bx - 8, by - 12, 16, 18, 4);
    c.fillStyle = '#5a3c2b';
    c.fill();
    c.strokeStyle = '#1a1014';
    c.lineWidth = 1.4;
    c.stroke();
    ellipse(c, bx, by - 12, 9, 4.5, '#c79a58');
    ellipse(c, bx, by - 12, 4, 2, '#5a3c2b');
    // rope coil
    c.strokeStyle = 'rgba(214,178,120,0.55)';
    c.lineWidth = 1.8;
    c.beginPath();
    c.ellipse(bx, by + 2, 11, 4, 0, 0, Math.PI * 2);
    c.stroke();
  }

  // deck lettering
  c.save();
  c.globalAlpha = 0.42;
  label(c, 'G R A N D   L I N E   D E C K', 240, 471, '#c9a070', 10, 2);
  c.restore();

  // external vignette
  const vg = c.createRadialGradient(240, 290, 190, 240, 290, 400);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(4,2,10,0.6)');
  c.fillStyle = vg;
  c.fillRect(0, 0, SIZE, SIZE);

  // rope border around the whole deck edge
  c.strokeStyle = 'rgba(180,140,90,0.35)';
  c.lineWidth = 1.4;
  c.setLineDash([8, 6]);
  c.strokeRect(6, 6, SIZE - 12, SIZE - 12);
  c.setLineDash([]);
}

function ensureDeck(): HTMLCanvasElement | null {
  if (deck) return deck;
  if (typeof document === 'undefined') return null;
  const tile = document.createElement('canvas');
  tile.width = tile.height = SIZE * 2;
  const g = tile.getContext('2d');
  if (!g) return null;
  g.scale(2, 2);
  paintShip(g);
  deck = tile;
  return deck;
}

function drawDynamicBackdrop(c: Ctx, m: DuelModel, reduced: boolean) {
  const t = m.clock;

  // Ocean shimmer
  c.save();
  c.beginPath();
  c.rect(0, 108, SIZE, 24);
  c.clip();
  for (let i = 0; i < 4; i++) {
    const y = 111 + i * 5.4;
    c.strokeStyle = `rgba(160,225,240,${0.1 + 0.06 * Math.sin(t * 1.5 + i)})`;
    c.lineWidth = 1.3;
    c.beginPath();
    for (let x = 0; x <= SIZE; x += 16) {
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
  c.moveTo(247, 28);
  for (let x = 0; x <= 46; x += 4) c.lineTo(247 + x, 28 + wave(x) - x * 0.07);
  for (let x = 46; x >= 0; x -= 4) c.lineTo(247 + x, 52 + wave(x) - x * 0.07);
  c.closePath();
  const fg = c.createLinearGradient(247, 28, 292, 52);
  fg.addColorStop(0, '#4a2c6b');
  fg.addColorStop(1, '#8a3d5c');
  c.fillStyle = fg;
  c.fill();
  c.strokeStyle = 'rgba(212,164,90,0.8)';
  c.lineWidth = 1.3;
  c.stroke();
  ellipse(c, 266 + wave(18) * 0.4, 39, 4.5, 4.5, 'rgba(245,200,120,0.85)');
  c.restore();

  // Hanging lantern glows
  for (const lx of [62, 418]) {
    const flick = 0.86 + 0.14 * Math.sin(t * 6 + lx);
    const g = c.createRadialGradient(lx, 132, 2, lx, 132, 72 * flick);
    g.addColorStop(0, 'rgba(255,196,110,0.32)');
    g.addColorStop(0.4, 'rgba(255,160,80,0.11)');
    g.addColorStop(1, 'rgba(255,140,70,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(lx, 132, 72 * flick, 0, Math.PI * 2);
    c.fill();
    roundRect(c, lx - 6, 124, 12, 16, 3);
    c.fillStyle = '#ffd98a';
    c.fill();
    c.strokeStyle = '#3a2417';
    c.lineWidth = 1.5;
    c.stroke();
    line(c, lx, 120, lx, 124, '#3a2417', 2);
  }

  // Spotlight cones from top corners
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (const [sx, dir] of [[0, 1], [SIZE, -1]] as const) {
    const sway = reduced ? 0 : Math.sin(t * 0.6 + (dir > 0 ? 0 : 1.7)) * 22;
    const g = c.createLinearGradient(sx, 0, 240 + sway * dir * 0.5, 360);
    g.addColorStop(0, 'rgba(255,210,150,0.12)');
    g.addColorStop(1, 'rgba(255,210,150,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(sx, 0);
    c.lineTo(sx + dir * 26, 0);
    c.lineTo(272 + sway * dir, 384);
    c.lineTo(188 + sway * dir, 384);
    c.closePath();
    c.fill();
  }
  c.restore();

  // Drifting dust motes
  if (!reduced) {
    for (let i = 0; i < 16; i++) {
      const px = (i * 97.3 + t * (8 + (i % 5) * 3)) % 480;
      const py = 180 + ((i * 57.1 + Math.sin(t * 0.8 + i) * 14 + 250) % 250);
      const a = 0.1 + 0.09 * Math.sin(t * 2 + i * 1.7);
      if (a > 0) ellipse(c, px, py, 1.6, 1.6, `rgba(255,220,160,${a})`);
    }
  }
}

// ───────────────────────────── telegraphs & hazards ─────────────────────────────

function drawDashLane(
  c: Ctx,
  m: DuelModel,
  from: { x: number; y: number },
  to: { x: number; y: number },
  dir: number,
  tone: FxTone,
  prog: number,
  locked: boolean,
  dashed: boolean,
  active: boolean,
) {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  if (len < 4) return;
  c.save();
  c.translate(from.x, from.y - 8);
  c.rotate(dir);
  const w = 54;
  const alpha = 0.1 + 0.24 * prog + (active ? 0.18 : 0);
  const g = c.createLinearGradient(0, 0, len, 0);
  g.addColorStop(0, rgba(tone, alpha * 0.45));
  g.addColorStop(1, rgba(tone, alpha + 0.16));
  c.fillStyle = g;
  c.fillRect(6, -w / 2, len - 6, w);
  c.strokeStyle = rgba(tone, 0.5 + 0.42 * prog);
  c.lineWidth = locked || active ? 2.4 : 1.6;
  c.setLineDash(locked || active ? [] : [10, 7]);
  c.beginPath();
  c.moveTo(6, -w / 2);
  c.lineTo(len, -w / 2);
  c.moveTo(6, w / 2);
  c.lineTo(len, w / 2);
  c.stroke();
  c.setLineDash([]);
  // chevrons
  if (!dashed) {
    const off = (m.clock * 150) % 44;
    for (let x = 24 + off; x < len - 12; x += 44) {
      c.strokeStyle = rgba(tone, 0.35 + 0.3 * prog);
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(x - 7, -15);
      c.lineTo(x + 4, 0);
      c.lineTo(x - 7, 15);
      c.stroke();
    }
  }
  // arrow tip
  c.fillStyle = rgba(tone, 0.5 + 0.4 * prog);
  c.beginPath();
  c.moveTo(len + 16, 0);
  c.lineTo(len - 6, -w / 2);
  c.lineTo(len - 6, w / 2);
  c.closePath();
  c.fill();
  c.restore();

  // endpoint marker
  const ex = to.x;
  const ey = to.y - 8;
  ellipse(c, ex, ey, 27, 25, rgba(tone, 0.12 + 0.14 * prog));
  c.save();
  c.strokeStyle = rgba(tone, 0.78);
  c.lineWidth = 2;
  c.setLineDash(locked || active ? [] : [6, 5]);
  c.beginPath();
  c.ellipse(ex, ey, 27, 25, 0, 0, Math.PI * 2);
  c.stroke();
  c.restore();
  label(c, tone === 'red' ? '!' : '패기', ex, ey + (tone === 'red' ? 9 : 6), rgba(tone, 0.95), tone === 'red' ? 25 : 15);
  if (dashed) label(c, '?', ex, ey - 30, rgba('white', 0.7), 16);
}

function drawTelegraph(c: Ctx, m: DuelModel, a: ActiveAttack) {
  const b = m.boss;
  const tone = fx(a.tone === 'guard' ? 'blue' : 'red');

  if (a.kind === 'feint') {
    const from = a.t < a.feintAt ? b : a.from;
    commitLane(c, m, from, a.to, a.dir, tone, clamp(a.t / a.feintAt, 0, 1), true, a.t < a.feintAt);
    return;
  }

  if (a.kind === 'dash') {
    if (a.t < a.tell) {
      drawDashLane(c, m, b, a.to, a.dir, tone, clamp(a.t / a.tell, 0, 1), a.locked, false, false);
    } else {
      const u = clamp((a.t - a.tell) / a.travel, 0, 1);
      drawDashLane(c, m, a.from, a.to, a.dir, tone, 1, true, false, true);
      ellipse(c, mix(a.from.x, a.to.x, u), mix(a.from.y, a.to.y, u), 28, 22, rgba(tone, 0.16));
    }
    return;
  }

  if (a.kind === 'fan') {
    const prog = clamp(a.t / a.tell, 0, 1);
    const ox = b.x;
    const oy = b.y - 34;
    const ringS = a.spread >= Math.PI * 2 - 0.05;
    c.save();
    if (ringS) {
      const R = 40 + prog * 120;
      ellipse(c, ox, oy, R, R, rgba(tone, 0.06 + 0.08 * prog));
      c.setLineDash([9, 7]);
      c.strokeStyle = rgba(tone, 0.4 + 0.35 * prog);
      c.lineWidth = 2;
      c.beginPath();
      c.arc(ox, oy, R, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      for (let i = 0; i < a.count; i++) {
        const ang = a.dir + (Math.PI * 2 * i) / a.count;
        line(c, ox + Math.cos(ang) * 26, oy + Math.sin(ang) * 26, ox + Math.cos(ang) * (R + 14), oy + Math.sin(ang) * (R + 14), rgba(tone, 0.35), 1.4);
      }
    } else {
      const half = a.spread / 2;
      c.beginPath();
      c.moveTo(ox, oy);
      c.arc(ox, oy, 196, a.dir - half, a.dir + half);
      c.closePath();
      c.fillStyle = rgba(tone, 0.08 + 0.16 * prog);
      c.fill();
      c.strokeStyle = rgba(tone, 0.5 + 0.4 * prog);
      c.lineWidth = 1.8;
      c.setLineDash(a.t >= a.tell - 0.2 ? [] : [8, 6]);
      c.stroke();
      c.setLineDash([]);
      for (let i = 0; i < a.count; i++) {
        const ang = a.count === 1 ? a.dir : a.dir - half + (a.spread * i) / (a.count - 1);
        line(c, ox + Math.cos(ang) * 22, oy + Math.sin(ang) * 22, ox + Math.cos(ang) * 190, oy + Math.sin(ang) * 190, rgba(tone, 0.24 + 0.32 * prog), 1.5);
      }
    }
    if (a.tone === 'danger') label(c, '!', ox + Math.cos(a.dir) * 156, oy + Math.sin(a.dir) * 156 + 9, rgba('red', 0.95), 26);
    else label(c, '패기', ox + Math.cos(a.dir) * 156, oy + Math.sin(a.dir) * 156 + 5, rgba('blue', 0.95), 17);
    c.restore();
    return;
  }

  if (a.kind === 'combo') {
    const idx = Math.min(a.hitsDone, a.hits - 1);
    const hitAt = a.tell + idx * a.hitInterval;
    const remain = hitAt - a.t;
    if (remain <= 0.46 && remain > -0.03) {
      const prog = clamp(1 - remain / 0.46, 0, 1);
      const cx = b.x;
      const cy = b.y - 8;
      c.save();
      c.beginPath();
      c.moveTo(cx, cy);
      c.arc(cx, cy, a.range, a.nextHitDir - a.cone, a.nextHitDir + a.cone);
      c.closePath();
      c.fillStyle = rgba(tone, 0.07 + 0.28 * prog);
      c.fill();
      c.strokeStyle = rgba(tone, 0.55 + 0.42 * prog);
      c.lineWidth = 2 + prog * 1.6;
      c.setLineDash(a.hitLocked[idx] ? [] : [9, 6]);
      c.stroke();
      c.setLineDash([]);
      const mx = cx + Math.cos(a.nextHitDir) * a.range * 0.76;
      const my = cy + Math.sin(a.nextHitDir) * a.range * 0.76;
      if (a.tone === 'danger') label(c, '!', mx, my + 9, rgba('red', 0.95), 25);
      else label(c, '패기', mx, my + 6, rgba('blue', 0.95), 16);
      c.restore();
    }
  }
}

// wrapper so feint lanes don't draw stale numbers: drawDashLane already handles lock
function commitLane(
  c: Ctx,
  m: DuelModel,
  from: { x: number; y: number },
  to: { x: number; y: number },
  dir: number,
  tone: FxTone,
  prog: number,
  fake: boolean,
  dashed: boolean,
) {
  drawDashLane(c, m, from, to, dir, tone, prog, false, dashed, false);
  if (fake) {
    const ex = to.x;
    const ey = to.y - 8;
    label(c, '?', ex, ey - 30, rgba('white', 0.55 + 0.35 * Math.sin(m.clock * 14)), 22);
  }
}

function drawZones(c: Ctx, m: DuelModel) {
  for (const z of m.zones) {
    if (z.exploded) continue;
    const tone = fx(z.tone === 'guard' ? 'blue' : 'red');
    const total = Math.max(0.05, z.armAt - z.born);
    const p = clamp((m.time - z.born) / total, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(m.clock * (8 + p * 10));
    c.save();
    ellipse(c, z.x, z.y, z.r, z.r * 0.92, rgba(tone, 0.08 + 0.08 * p));
    const inner = 0.34 + 0.66 * p;
    ellipse(c, z.x, z.y, z.r * inner, z.r * 0.92 * inner, rgba(tone, 0.14 + 0.16 * p));
    c.strokeStyle = rgba(tone, 0.55 + 0.3 * pulse);
    c.lineWidth = 2;
    c.setLineDash([8, 6]);
    c.beginPath();
    c.ellipse(z.x, z.y, z.r, z.r * 0.92, 0, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    // countdown arc
    c.strokeStyle = rgba(tone, 0.92);
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(z.x, z.y, z.r - 4, z.r * 0.92 - 4, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
    c.stroke();
    label(c, z.tone === 'danger' ? '!' : '패기', z.x, z.y + (z.tone === 'danger' ? 11 : 6), rgba(tone, 0.95), z.tone === 'danger' ? 28 : 17);
    c.restore();
  }
}

// ───────────────────────────── shots, trails ─────────────────────────────

function drawShots(c: Ctx, m: DuelModel) {
  for (const s of m.shots) {
    const tone = fx(s.tone === 'guard' ? 'blue' : 'red');
    const tx = s.x - s.vx * 0.05;
    const ty = s.y - s.vy * 0.05;
    c.save();
    line(c, tx, ty, s.x, s.y, rgba(tone, 0.42), s.r * 1.35);
    const g = c.createRadialGradient(s.x, s.y, 1, s.x, s.y, s.r * 2.4);
    g.addColorStop(0, rgba(tone, 0.72));
    g.addColorStop(0.45, rgba(tone, 0.26));
    g.addColorStop(1, rgba(tone, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(s.x, s.y, s.r * 2.4, 0, Math.PI * 2);
    c.fill();
    ellipse(c, s.x, s.y, s.r * 0.72, s.r * 0.72, COL.white);
    c.strokeStyle = rgba(tone, 0.95);
    c.lineWidth = 2.6;
    c.beginPath();
    c.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    c.stroke();
    if (s.tone === 'danger') {
      c.fillStyle = rgba(tone, 0.92);
      for (let i = 0; i < 4; i++) {
        const ang = m.clock * 5 + (i * Math.PI) / 2;
        c.beginPath();
        c.moveTo(s.x + Math.cos(ang) * (s.r + 2), s.y + Math.sin(ang) * (s.r + 2));
        c.lineTo(s.x + Math.cos(ang + 0.5) * (s.r + 7.5), s.y + Math.sin(ang + 0.5) * (s.r + 7.5));
        c.lineTo(s.x + Math.cos(ang - 0.5) * (s.r + 7.5), s.y + Math.sin(ang - 0.5) * (s.r + 7.5));
        c.closePath();
        c.fill();
      }
    } else {
      c.strokeStyle = rgba(tone, 0.42);
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(s.x, s.y, s.r + 4, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }
}

function drawTrails(c: Ctx, m: DuelModel) {
  for (const tr of m.playerTrail) {
    const age = m.time - tr.at;
    if (age < 0 || age > 0.26) continue;
    const a = (1 - age / 0.26) * 0.34;
    ellipse(c, tr.x, tr.y - 36, 18, 30, `rgba(111,245,236,${a})`);
    ellipse(c, tr.x, tr.y - 36, 10, 20, `rgba(255,255,255,${a * 0.6})`);
  }
  for (const tr of m.bossTrail) {
    const age = m.time - tr.at;
    if (age < 0 || age > 0.3) continue;
    const a = (1 - age / 0.3) * 0.3;
    ellipse(c, tr.x, tr.y - 34, 28, 26, hexA(m.stage.accent, a));
  }
}

// ───────────────────────────── Dice (player) ─────────────────────────────

function drawAxeAt(c: Ctx, x: number, y: number, ang: number, charged: boolean, scale = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(ang);
  c.scale(scale, scale);
  line(c, -12, 0, 58, 0, COL.ink, 7);
  line(c, -12, 0, 58, 0, '#8a5a34', 3.4);
  line(c, 6, -3, 6, 3, '#f2c261', 2);
  const head = charged ? '#ffd76a' : '#d9c39a';
  const edge = charged ? '#fff6d0' : '#f5efe0';
  path(c, [[50, -5], [55, -15], [63, -20], [72, -15], [78, 2], [73, 17], [64, 22], [55, 18], [58, 8], [51, 6]], head, COL.ink, 2);
  path(c, [[62, -20], [72, -15], [78, 2], [73, 17], [64, 22], [69, 9], [70, 1], [66, -10]], edge);
  path(c, [[54, -5], [60, -12], [66, -8], [67, 0], [62, 6], [55, 4]], '#7a5330', charged ? '#ffe9a8' : '#c9a06a');
  if (charged) {
    c.globalCompositeOperation = 'lighter';
    ellipse(c, 66, 2, 22, 22, rgba('gold', 0.3));
  }
  c.restore();
}

function drawGuardBarrier(c: Ctx, p: { x: number; y: number }, t: number, reduced: boolean, front: boolean) {
  const cx = p.x;
  const cy = p.y - 32;
  c.save();
  if (!front) {
    const g = c.createRadialGradient(cx, cy, 8, cx, cy, 56);
    g.addColorStop(0, rgba('blue', 0.05));
    g.addColorStop(0.7, rgba('blue', 0.18));
    g.addColorStop(1, rgba('blue', 0.34));
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, 55, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 3; i++) {
      const r = 46 + i * 5;
      const a0 = t * (i % 2 ? -1.7 : 2.1) + i * 1.7;
      c.strokeStyle = rgba(i === 1 ? 'teal' : 'blue', 0.72 - i * 0.18);
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(cx, cy, r, a0, a0 + 1.5);
      c.stroke();
      c.beginPath();
      c.arc(cx, cy, r, a0 + Math.PI, a0 + Math.PI + 1.15);
      c.stroke();
    }
  } else {
    c.strokeStyle = rgba('teal', 0.62);
    c.lineWidth = 2.6;
    c.beginPath();
    c.arc(cx, cy, 55, -Math.PI * 0.85, -Math.PI * 0.15);
    c.stroke();
    if (!reduced) {
      c.strokeStyle = rgba('teal', 0.75);
      c.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const a = t * 1.4 + i * 2.1;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * 47, cy + Math.sin(a) * 45);
        c.lineTo(cx + Math.cos(a + 0.2) * 58, cy + Math.sin(a + 0.2) * 55);
        c.lineTo(cx + Math.cos(a - 0.04) * 60, cy + Math.sin(a - 0.04) * 57);
        c.stroke();
      }
    }
  }
  c.restore();
}

function drawDiceSwing(c: Ctx, m: DuelModel, p: { x: number; y: number }, age: number) {
  const aim = m.aim;
  if (m.swingKind === 'special') {
    const dur = 0.45;
    const pr2 = clamp((age - RULES.specialStartup) / (dur - RULES.specialStartup), 0, 1);
    const alpha = 1 - clamp((age - 0.22) / 0.23, 0, 1);
    c.save();
    c.translate(p.x, p.y - 34);
    c.globalAlpha = Math.max(0, alpha);
    const R = RULES.specialReach * (0.5 + 0.5 * pr2);
    ring(c, 0, 0, R, rgba('gold', 0.85), 7 - pr2 * 3);
    ring(c, 0, 0, R * 0.82, rgba('white', 0.6), 2);
    c.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const a0 = aim + (i * Math.PI) / 2 + pr2 * 1.2;
      c.beginPath();
      c.arc(0, 0, 70 + i * 14, a0, a0 + 1.5);
      c.strokeStyle = i % 2 ? rgba('gold', 0.9) : rgba('white', 0.85);
      c.lineWidth = 10 - i * 1.5;
      c.stroke();
    }
    drawAxeAt(c, Math.cos(aim) * 10, Math.sin(aim) * 10, aim + mix(-2.2, 2.4, pr2), true, 1.5);
    c.restore();
    return;
  }

  const index = m.swingIndex;
  const sw = clamp(age / RULES.swingTime, 0, 1);
  const after = clamp((age - RULES.swingTime) / 0.18, 0, 1);
  const fade = 1 - after;
  let start: number;
  let end: number;
  let R: number;
  if (index === 0) {
    start = aim - 1.5;
    end = aim + 1.35;
    R = 78;
  } else if (index === 1) {
    start = aim + 1.4;
    end = aim - 1.35;
    R = 80;
  } else {
    start = aim - 1.95;
    end = aim + 0.7;
    R = 92;
  }
  const cur = mix(start, end, sw);
  const prev = mix(start, end, Math.max(0, sw - 0.42));
  const lo = Math.min(prev, cur);
  const hi = Math.max(prev, cur);
  c.save();
  c.translate(p.x, p.y - 32);
  c.globalAlpha = Math.max(0, fade);
  c.lineCap = 'round';
  if (hi - lo > 0.02) {
    c.beginPath();
    c.arc(0, 0, R, lo, hi);
    c.strokeStyle = index === 2 ? rgba('gold', 0.85) : rgba('white', 0.78);
    c.lineWidth = index === 2 ? 13 : 9;
    c.stroke();
    c.beginPath();
    c.arc(0, 0, R - 8, lo, hi);
    c.strokeStyle = rgba('gold', 0.55);
    c.lineWidth = 3;
    c.stroke();
    c.beginPath();
    c.arc(0, 0, R + 9, lo, hi);
    c.strokeStyle = rgba('white', 0.5);
    c.lineWidth = 1.6;
    c.stroke();
  }
  drawAxeAt(c, 0, 0, cur, index === 2 || m.charge >= RULES.maxCharge, index === 2 ? 1.15 : 1);
  c.restore();
}

function drawDice(c: Ctx, m: DuelModel, art: Art, reduced: boolean) {
  const p = m.player;
  const t = m.clock;
  const live = m.phase === 'fight' || m.phase === 'paused';
  const dying = m.phase === 'lose';
  const moving = live && Math.hypot(m.move.x, m.move.y) > 0.1 && m.hitstop <= 0 && m.time >= m.dashUntil && !m.isGuarding();
  const dashing = live && m.time < m.dashUntil;
  const guarding = m.isGuarding();
  const broken = m.guardBroken && live;
  const hurt = live && m.time < m.hurtUntil;
  const swingAge = m.swingAt >= 0 ? m.time - m.swingAt : 99;
  const swingDur = m.swingKind === 'special' ? 0.45 : 0.32;
  const showSwing = live && m.swingKind !== null && swingAge >= 0 && swingAge < swingDur;
  const maxCharge = m.charge >= RULES.maxCharge;

  // Shadow
  ellipse(c, p.x, p.y + 2, 25, 8, 'rgba(6,4,12,0.55)');
  if (guarding) ellipse(c, p.x, p.y + 2, 38, 11, rgba('blue', 0.24));
  if (maxCharge && !reduced) ellipse(c, p.x, p.y + 2, 32 + Math.sin(t * 6) * 3, 9, rgba('gold', 0.4));

  // MAX charge aura (gold particles + pulse ring) behind sprite
  if (maxCharge && live) {
    c.save();
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    const g = c.createRadialGradient(p.x, p.y - 34, 4, p.x, p.y - 34, 62 + pulse * 8);
    g.addColorStop(0, rgba('gold', 0.2 + 0.1 * pulse));
    g.addColorStop(0.6, rgba('gold', 0.09));
    g.addColorStop(1, rgba('gold', 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y - 34, 68 + pulse * 8, 0, Math.PI * 2);
    c.fill();
    if (!reduced) {
      for (let i = 0; i < 8; i++) {
        const ph = (t * 46 + i * 23) % 70;
        const px = p.x + Math.cos(i * 0.785 + t * 1.2) * (34 + (i % 3) * 6);
        const py = p.y - 20 - ph;
        ellipse(c, px, py, 2.2, 2.2, rgba('gold', 0.6 * (1 - ph / 70)));
      }
      ring(c, p.x, p.y - 34, 44 + pulse * 4, rgba('gold', 0.32), 2);
    }
    c.restore();
  }

  if (guarding) drawGuardBarrier(c, p, t, reduced, false);

  const bouncing = moving && !reduced;
  const stride = bouncing ? Math.sin(t * 22) : 0;
  const jump = bouncing ? Math.abs(Math.sin(t * 22)) * 4 : 0;
  const ph = Math.floor((t * 11) % 4);
  const legLift = [0, 1, 0, -1][ph];
  const bob = reduced ? 0 : Math.sin(t * 2.7) * 1.4;

  let img = art.dice;
  if (dying) img = art.ko;
  else if (guarding) img = art.parry;
  else if (m.phase === 'win') img = art.fever;
  else if (showSwing && m.swingKind === 'special') img = art.fever;
  else if (hurt) img = art.hurt;
  else if (showSwing && m.swingKind === 'basic') img = art.swing;

  const face = Math.cos(m.aim) < -0.05 ? -1 : 1;
  let lean = 0;
  let sx = 1;
  let sy = 1;
  if (bouncing) {
    lean = stride * 0.07;
    sy = 1 + Math.abs(stride) * 0.02;
  }
  if (guarding) {
    lean = 0;
    sx = 1.04;
    sy = 0.97;
  }
  if (hurt) {
    lean = -0.16;
    sx = 1.08;
    sy = 0.94;
  }
  if (dashing) {
    lean = 0.16;
    sx = 1.16;
    sy = 0.92;
  }
  if (showSwing && m.swingKind === 'basic') {
    const sw = clamp(swingAge / RULES.swingTime, 0, 1);
    lean = m.swingIndex === 0 ? mix(-0.16, 0.2, sw) : m.swingIndex === 1 ? mix(0.18, -0.18, sw) : mix(-0.24, 0.24, sw);
  }
  if (showSwing && m.swingKind === 'special') {
    lean = mix(-0.2, 0.12, clamp(swingAge / 0.2, 0, 1));
  }

  const h = 88;
  c.save();
  c.translate(p.x, p.y - jump - bob * 0.3);
  c.rotate(lean + (broken && !reduced ? Math.sin(t * 40) * 0.06 : 0));
  c.scale(face * sx, sy);
  if (img.complete && img.naturalWidth > 0) {
    const w = (h * img.naturalWidth) / img.naturalHeight;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, -w / 2, -h + 2, w, h);
  } else {
    ellipse(c, 0, -h / 2, h * 0.28, h * 0.42, COL.gold);
  }
  c.restore();

  // 4-frame walk dust & stride accents
  if (bouncing) {
    ellipse(c, p.x - 12 + stride * 7, p.y - 2, 5, 2.2, 'rgba(255,220,160,0.35)');
    ellipse(c, p.x + 12 - stride * 7, p.y - 2, 5, 2.2, 'rgba(255,220,160,0.35)');
    ellipse(c, p.x - legLift * 6, p.y - 1, 4, 1.8, 'rgba(255,220,160,0.22)');
  }

  if (hurt) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    ellipse(c, p.x, p.y - 42, 26, 36, 'rgba(255,255,255,0.28)');
    c.restore();
  }

  if (guarding) drawGuardBarrier(c, p, t, reduced, true);

  if (broken) {
    c.save();
    for (let i = 0; i < 5; i++) {
      const ang = i * 1.3 + t * 2;
      line(c, p.x + Math.cos(ang) * 18, p.y - 34 + Math.sin(ang) * 20, p.x + Math.cos(ang) * 34, p.y - 34 + Math.sin(ang) * 34, rgba('red', 0.75), 2);
    }
    label(c, '가드 봉인', p.x, p.y - 102, rgba('red', 0.95), 14);
    c.restore();
  }

  if (live && m.invulnerable && m.time >= m.dashAt) {
    ring(c, p.x, p.y - 34, 34, rgba('teal', 0.5), 2);
    ellipse(c, p.x, p.y - 34, 26, 36, rgba('teal', 0.1));
  }

  if (showSwing) drawDiceSwing(c, m, p, swingAge);

  if (maxCharge && live && !reduced) {
    label(c, 'MAX', p.x, p.y - 102 + Math.sin(t * 5) * 2, rgba('gold', 0.95), 13, 3);
  }
}

// ───────────────────────────── bosses (procedural, original) ─────────────────────────────

interface BossPose {
  b: { x: number; y: number };
  a: ActiveAttack | null;
  t: number;
  live: boolean;
  telegraphing: boolean;
  dashing: boolean;
  face: number;
  windup: number;
  staggered: boolean;
  bob: number;
  wobble: number;
  tone: FxTone;
}

function drawGearjaw(c: Ctx, o: BossPose, reduced: boolean) {
  const { b, t, windup, telegraphing, dashing, staggered, bob, wobble, tone } = o;
  c.save();
  c.translate(b.x, b.y);
  c.scale(o.face, 1);
  c.rotate(wobble);
  if (dashing) c.scale(1.1, 0.94);
  const hover = -34 + bob - 8 * windup + (staggered ? 6 : 0);

  // tail
  c.save();
  c.translate(-32, hover);
  c.rotate(Math.sin(t * 4) * 0.25);
  path(c, [[4, 0], [-28, -12], [-24, 2], [-38, 12], [-4, 8]], '#1f4a56', COL.ink, 2);
  c.restore();

  // circular saw dorsal fin
  c.save();
  c.translate(-2, hover - 22);
  c.rotate(t * (telegraphing || dashing ? 10 : 3));
  c.fillStyle = '#3f95a4';
  for (let i = 0; i < 10; i++) {
    c.rotate(Math.PI / 5);
    c.beginPath();
    c.moveTo(9, -4);
    c.lineTo(19, 0);
    c.lineTo(9, 4);
    c.closePath();
    c.fill();
  }
  ellipse(c, 0, 0, 12, 12, COL.ink);
  ellipse(c, 0, 0, 10, 10, '#6fd3de');
  ellipse(c, 0, 0, 4.5, 4.5, '#12414d');
  c.restore();

  // body
  ellipse(c, 0, hover, 37, 22, COL.ink);
  const bodyG = c.createLinearGradient(0, hover - 20, 0, hover + 20);
  bodyG.addColorStop(0, '#2c6f7d');
  bodyG.addColorStop(0.5, '#49a6b5');
  bodyG.addColorStop(1, '#bfe9ec');
  c.fillStyle = bodyG;
  c.beginPath();
  c.ellipse(2, hover, 35, 20, 0, 0, Math.PI * 2);
  c.fill();
  // gills
  for (let i = 0; i < 3; i++) line(c, -13 + i * 7, hover - 9, -16 + i * 7, hover + 6, '#1c5562', 2);
  ellipse(c, 6, hover + 9, 24, 8, '#e4f6f3');

  // jaws
  const jawOpen = 0.12 + (telegraphing || dashing ? 0.5 + windup * 0.4 : 0);
  c.save();
  c.translate(16, hover + 2);
  c.rotate(jawOpen);
  path(c, [[0, -13], [38, -5], [35, 4], [0, 6]], '#3d8c9c', COL.ink, 2);
  for (let i = 0; i < 5; i++) {
    path(c, [[8 + i * 6, -5 + i * 1.1], [11 + i * 6, 3 + i * 1.1], [14 + i * 6, -5 + i * 1.1]], '#f5fbf8');
  }
  c.restore();
  c.save();
  c.translate(14, hover + 6);
  c.rotate(-jawOpen * 0.65);
  path(c, [[0, 3], [31, 2], [27, 11], [0, 10]], '#2f7381', COL.ink, 2);
  for (let i = 0; i < 4; i++) {
    path(c, [[7 + i * 6, 3], [10 + i * 6, 8], [13 + i * 6, 3]], '#e7f5f1');
  }
  c.restore();

  // eye
  const eyeTone = telegraphing ? tone : dashing ? tone : 'teal';
  ellipse(c, 14, hover - 8, 5.5, 5.5, staggered ? '#5a3a3a' : rgba(eyeTone, 0.95));
  if (!staggered) ellipse(c, 15.4, hover - 8, 2, 2, '#ffffff');

  // rivets
  ellipse(c, -21, hover + 4, 1.6, 1.6, COL.ink);
  ellipse(c, -8, hover + 8, 1.6, 1.6, COL.ink);

  // bubbles
  if (!reduced) {
    for (let i = 0; i < 3; i++) {
      const ph = (t * 1.2 + i * 0.33) % 1;
      ellipse(c, -30 - ph * 16, hover + 10 - ph * 24, 5 * (1 - ph) + 1, 5 * (1 - ph) + 1, rgba('teal', 0.32 * (1 - ph)));
    }
  }
  c.restore();
}

function drawBoiler(c: Ctx, o: BossPose, reduced: boolean) {
  const { b, a, t, windup, telegraphing, staggered, bob, wobble, tone } = o;
  c.save();
  c.translate(b.x, b.y);
  c.scale(o.face, 1);
  c.rotate(wobble + (staggered && !reduced ? Math.sin(t * 22) * 0.04 : 0));
  if (o.dashing) c.scale(1.08, 0.95);
  c.translate(0, (staggered ? 4 : 0) - bob * 0.3);

  // legs
  path(c, [[-24, 0], [-9, 0], [-12, -28], [-27, -28]], '#3a2a26', COL.ink, 2);
  path(c, [[9, 0], [24, 0], [27, -28], [12, -28]], '#3a2a26', COL.ink, 2);
  path(c, [[-27, -2], [-7, -2], [-8, -11], [-28, -11]], '#8a6544', COL.ink, 1.5);
  path(c, [[7, -2], [27, -2], [28, -11], [8, -11]], '#8a6544', COL.ink, 1.5);

  // steam puffs
  if (!reduced) {
    for (let i = 0; i < 4; i++) {
      const ph = (t * (telegraphing ? 2.2 : 1.1) + i * 0.25) % 1;
      ellipse(c, -32 + (i % 2) * 6 - ph * 8, -90 - ph * 30, 6 * (1 - ph) + 2, 6 * (1 - ph) + 2, `rgba(255,190,120,${0.28 * (1 - ph)})`);
    }
  }

  // torso
  roundRect(c, -32, -86, 64, 64, 12);
  c.fillStyle = '#5a4034';
  c.fill();
  c.strokeStyle = COL.ink;
  c.lineWidth = 2;
  c.stroke();
  const tg = c.createLinearGradient(-32, -86, 32, -22);
  tg.addColorStop(0, '#8a6544');
  tg.addColorStop(1, '#46322b');
  roundRect(c, -28, -82, 56, 56, 9);
  c.fillStyle = tg;
  c.fill();
  for (let i = 0; i < 4; i++) {
    ellipse(c, -22 + i * 14, -77, 1.7, 1.7, '#d9b07c');
    ellipse(c, -22 + i * 14, -30, 1.7, 1.7, '#d9b07c');
  }

  // furnace window
  const glow = staggered ? 0.25 : 0.5 + windup * 0.45 + (telegraphing ? Math.sin(t * 14) * 0.1 : 0);
  ellipse(c, 0, -54, 18, 18, COL.ink);
  const fg = c.createRadialGradient(0, -54, 2, 0, -54, 17);
  fg.addColorStop(0, `rgba(255,242,190,${0.95 * glow})`);
  fg.addColorStop(0.5, `rgba(255,170,80,${0.85 * glow})`);
  fg.addColorStop(1, 'rgba(120,40,20,0)');
  c.fillStyle = fg;
  c.beginPath();
  c.arc(0, -54, 16, 0, Math.PI * 2);
  c.fill();
  for (let i = -1; i <= 1; i++) line(c, i * 6, -68, i * 6, -40, 'rgba(26,16,18,0.8)', 2.4);

  // head + visor
  roundRect(c, -15, -103, 30, 20, 5);
  c.fillStyle = '#6d4e3c';
  c.fill();
  c.strokeStyle = COL.ink;
  c.lineWidth = 2;
  c.stroke();
  roundRect(c, -11, -97, 22, 7, 3);
  c.fillStyle = staggered ? '#ff6a5a' : telegraphing && tone === 'red' ? '#ff5468' : '#ffbe6a';
  c.fill();
  if (!staggered) ellipse(c, 5, -93.5, 3, 2.2, '#fff');
  line(c, 10, -103, 18, -115, '#3a2a26', 4);
  ellipse(c, 18, -116, 3.5, 3.5, '#ffbe6a');

  // arms
  // left arm braced
  c.save();
  c.translate(-29, -70);
  c.rotate(0.5 + windup * 0.4 + (staggered ? -0.7 : 0));
  line(c, 0, 0, -20, 26, COL.ink, 14);
  line(c, 0, 0, -20, 26, '#7a5a44', 9.5);
  ellipse(c, -22, 28, 10, 9, '#8a6544');
  c.strokeStyle = COL.ink;
  c.lineWidth = 2;
  c.stroke();
  c.restore();

  // right piston arm — punches during combo
  let punch = 0;
  if (a && a.kind === 'combo') {
    if (a.t < a.tell) punch = 0;
    else {
      const local = (a.t - a.tell) % a.hitInterval;
      punch = clamp(1 - Math.abs(local - 0.06) / 0.22, 0, 1);
    }
  }
  c.save();
  c.translate(28, -70);
  const ang = staggered ? 1.25 : 0.9 - windup * 0.7 + punch * 0.35;
  c.rotate(ang);
  line(c, 0, 0, 30 + punch * 12, 0, COL.ink, 15);
  line(c, 0, 0, 30 + punch * 12, 0, '#9a7350', 10.5);
  line(c, 26 + punch * 12, 0, 38 + punch * 18, 0, '#d9c7a8', 4);
  ellipse(c, 44 + punch * 18, 0, 13, 12, '#a87c55');
  c.strokeStyle = COL.ink;
  c.lineWidth = 2;
  c.stroke();
  ellipse(c, 46 + punch * 18, -2, 7, 6, '#c9a071');
  c.restore();

  c.restore();
}

function drawCrowgun(c: Ctx, o: BossPose, reduced: boolean) {
  const { b, a, t, windup, telegraphing, staggered, bob, wobble, tone } = o;
  c.save();
  c.translate(b.x, b.y);
  c.scale(o.face, 1);
  c.rotate(wobble);
  if (o.dashing) c.scale(1.1, 0.94);
  c.translate(0, (staggered ? 4 : 0) + bob * 0.3);

  // spectral violet flames behind
  const fl = staggered ? 0.3 : 0.75 + windup * 0.35;
  for (let i = 0; i < 5; i++) {
    const fx0 = -28 + i * 14;
    const wob = reduced ? 0 : Math.sin(t * 7 + i * 1.3) * 4;
    const hgt = (26 + (i % 2) * 12) * fl + (reduced ? 0 : Math.sin(t * 9 + i) * 4);
    path(c, [[fx0 - 7, -12], [fx0 + wob, -12 - hgt], [fx0 + 7, -12]], hexA(STAGES[2].accent, 0.26));
    path(c, [[fx0 - 3.5, -12], [fx0 + wob * 0.6, -12 - hgt * 0.62], [fx0 + 3.5, -12]], hexA(STAGES[2].accent, 0.3));
  }

  // coat tails
  path(c, [[-24, -44], [-42, -8 + Math.sin(t * 5) * 3], [-31, -6], [-25, 0], [-14, -38]], '#3a2a63', COL.ink, 2);
  path(c, [[22, -44], [44, -10 + Math.sin(t * 5 + 1) * 3], [32, -6], [25, 0], [13, -38]], '#3a2a63', COL.ink, 2);
  // legs & boots
  path(c, [[-21, 0], [-7, 0], [-9, -42], [8, -42], [9, 0], [23, 0], [25, -52], [-25, -52]], '#241a3e', COL.ink, 2);
  path(c, [[-24, -2], [-6, -2], [-6, -10], [-25, -10]], '#4a3678', '#d4a45a', 1.4);
  path(c, [[6, -2], [25, -2], [26, -10], [7, -10]], '#4a3678', '#d4a45a', 1.4);
  // gold coat trim
  line(c, -24, -44, -19, -4, '#d4a45a', 2);
  line(c, 24, -44, 19, -4, '#d4a45a', 2);

  // torso
  path(c, [[-21, -88], [21, -88], [25, -44], [-25, -44]], '#33265a', COL.ink, 2);
  // sash
  path(c, [[-23, -58], [23, -58], [24, -49], [-24, -49]], '#8a3d5c', '#d4a45a', 1.4);
  ellipse(c, 0, -53.5, 4, 4, '#f2c261');
  // collar
  path(c, [[-22, -88], [-8, -77], [0, -71], [8, -77], [22, -88], [18, -94], [-18, -94]], '#4a3678', '#d4a45a', 1.5);

  // head
  ellipse(c, 0, -101, 13, 14, '#e6c8b0');
  path(c, [[-12, -104], [12, -104], [10, -93], [-10, -93]], '#241a38');
  const eyeCol = staggered ? '#ff9a6a' : telegraphing && o.tone === 'red' ? '#ff5468' : '#c59bff';
  ellipse(c, -5, -100, 2.7, 1.8, eyeCol);
  ellipse(c, 5, -100, 2.7, 1.8, eyeCol);
  // beard
  path(c, [[-9, -94], [0, -82], [9, -94], [5, -89], [0, -83], [-5, -89]], '#d9d4e8');

  // tricorn hat
  path(c, [[-28, -108], [0, -126], [28, -108], [14, -103], [0, -101], [-14, -103]], '#211736', '#d4a45a', 1.6);
  ellipse(c, 0, -110, 4.2, 4.2, '#c59bff');
  ellipse(c, 0, -110, 1.8, 1.8, '#fff');

  // arm with cannon (front, +x faces player)
  c.save();
  c.translate(22, -74);
  c.rotate(telegraphing && a?.kind === 'fan' ? 0.05 : 0.35);
  line(c, 0, 0, 30, 0, COL.ink, 15);
  line(c, 0, 0, 30, 0, '#6d5a8f', 11);
  ellipse(c, 32, 0, 6, 8.5, '#1a1428');
  c.strokeStyle = '#d4a45a';
  c.lineWidth = 2;
  c.stroke();
  if (telegraphing && a?.kind === 'fan') {
    ellipse(c, 34, 0, 4 + windup * 5, 5 + windup * 5, rgba(tone, 0.85));
  }
  c.restore();

  // hook arm (back)
  c.save();
  c.translate(-22, -72);
  c.rotate(0.5 + windup * 0.5);
  line(c, 0, 0, 22, 10, COL.ink, 12);
  line(c, 0, 0, 22, 10, '#3a2a63', 8);
  c.beginPath();
  c.arc(27, 13, 8, -0.6, 2.2);
  c.strokeStyle = '#cfd6e6';
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.stroke();
  c.restore();

  c.restore();
}

function drawBoss(c: Ctx, m: DuelModel, reduced: boolean) {
  const b = m.boss;
  const t = m.clock;
  const def = m.stage;
  const live = m.phase === 'fight' || m.phase === 'paused';
  const a = m.activeAttack;
  const dead = m.bossHp <= 0;
  const deadAge = dead && m.bossDownClock >= 0 ? m.clock - m.bossDownClock : 0;
  const deadK = dead ? clamp(deadAge / 0.7, 0, 1) : 0;
  const telegraphing = live && a !== null && (a.kind === 'feint' ? a.t < a.feintAt : a.t < a.tell);
  const dashing = live && a !== null && a.kind === 'dash' && a.t >= a.tell;
  const staggered = m.staggered && live;
  const hurt = live && m.time < m.bossHurtUntil;
  const tone = a ? fx(a.tone === 'guard' ? 'blue' : 'red') : 'white';
  const windup = telegraphing && a ? clamp(a.t / (a.kind === 'feint' ? a.feintAt : a.tell), 0, 1) : 0;
  const bob = reduced ? 0 : Math.sin(t * 2.4) * 2;
  const wobble = staggered && !reduced ? Math.sin(t * 22) * 0.1 : 0;
  const face = m.player.x < b.x ? -1 : 1;

  // shadow
  ellipse(c, b.x, b.y + 3, 36, 11, 'rgba(6,4,12,0.55)');
  if (dead) ellipse(c, b.x, b.y + 3, 36 + deadK * 20, 11 + deadK * 8, rgba('gold', 0.2 * (1 - deadK)));

  // telegraph aura
  if (telegraphing && a) {
    const g = c.createRadialGradient(b.x, b.y - 44, 6, b.x, b.y - 44, 74);
    g.addColorStop(0, rgba(tone, 0.2 + 0.2 * windup));
    g.addColorStop(0.62, rgba(tone, 0.09));
    g.addColorStop(1, rgba(tone, 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(b.x, b.y - 44, 74, 0, Math.PI * 2);
    c.fill();
    ring(c, b.x, b.y - 30, 40 + Math.sin(t * 12) * 3 + windup * 8, rgba(tone, 0.45), 2);
  }
  if (staggered) {
    const g = c.createRadialGradient(b.x, b.y - 40, 4, b.x, b.y - 40, 66);
    g.addColorStop(0, rgba('gold', 0.16));
    g.addColorStop(1, rgba('gold', 0));
    c.fillStyle = g;
    c.beginPath();
    c.arc(b.x, b.y - 40, 66, 0, Math.PI * 2);
    c.fill();
  }

  if (dead) c.globalAlpha = 1 - deadK * 0.82;
  const pose: BossPose = { b, a, t, live, telegraphing, dashing, face, windup, staggered, bob, wobble, tone };
  if (def.id === 'gearjaw') drawGearjaw(c, pose, reduced);
  else if (def.id === 'boiler') drawBoiler(c, pose, reduced);
  else drawCrowgun(c, pose, reduced);
  c.globalAlpha = 1;

  if (hurt) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    ellipse(c, b.x, b.y - 44, 34, 40, 'rgba(255,255,255,0.32)');
    c.restore();
  }

  if (staggered) {
    for (let i = 0; i < 3; i++) {
      const ang = t * 4 + i * 2.094;
      star(c, b.x + Math.cos(ang) * 22, b.y - 112 + Math.sin(ang) * 7, 4, 6, 2.6, rgba('gold', 0.95), t * 3);
    }
  }

  // combo remaining-hit pips
  if (live && a && a.kind === 'combo') {
    const total = a.hits;
    for (let i = 0; i < total; i++) {
      const px = b.x + (i - (total - 1) / 2) * 13;
      const done = i < a.hitsDone;
      ellipse(c, px, b.y - 118, 4.2, 4.2, done ? 'rgba(255,255,255,0.22)' : rgba(a.tone === 'danger' ? 'red' : 'blue', 0.95));
    }
  }
}

// ───────────────────────────── bursts & popups ─────────────────────────────

function drawBursts(c: Ctx, m: DuelModel) {
  for (const b of m.bursts) {
    const age = m.clock - b.at;
    if (age < 0) continue;
    const tone = b.tone;
    c.save();
    switch (b.kind) {
      case 'hit': {
        if (age > 0.3) break;
        const k = age / 0.3;
        const a = 1 - k;
        ring(c, b.x, b.y, 10 + k * (b.radius + 14), rgba(tone, a * 0.8), 3 * a + 1);
        for (let i = 0; i < 8; i++) {
          const ang = i * 0.785 + b.seed;
          const r0 = 8 + k * b.radius;
          const r1 = r0 + 10 * (1 - k) + 3;
          line(c, b.x + Math.cos(ang) * r0, b.y + Math.sin(ang) * r0, b.x + Math.cos(ang) * r1, b.y + Math.sin(ang) * r1, rgba(tone, a), 2.5);
        }
        break;
      }
      case 'heavy': {
        if (age > 0.45) break;
        const k = age / 0.45;
        const a = 1 - k;
        ring(c, b.x, b.y, 12 + k * (b.radius + 30), rgba(tone, a * 0.9), 5 * a + 1);
        ring(c, b.x, b.y, 4 + k * (b.radius + 6), rgba('white', a * 0.8), 2);
        for (let i = 0; i < 12; i++) {
          const ang = i * 0.5236 + b.seed;
          const r0 = 10 + k * b.radius;
          const r1 = r0 + (i % 2 ? 22 : 12) * (1 - k) + 4;
          line(c, b.x + Math.cos(ang) * r0, b.y + Math.sin(ang) * r0, b.x + Math.cos(ang) * r1, b.y + Math.sin(ang) * r1, i % 2 ? rgba('gold', a) : rgba('white', a), i % 2 ? 3 : 4);
        }
        break;
      }
      case 'slash': {
        if (age > 0.3) break;
        const k = age / 0.3;
        const a = 1 - k;
        const R = b.radius * (0.8 + 0.3 * k);
        c.translate(b.x, b.y);
        c.rotate(b.angle);
        c.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const off = (i - 1) * 0.18;
          c.beginPath();
          c.arc(0, 0, R * (1 - i * 0.12), -1.0 + off + k * 0.5, -0.15 + off + k * 0.5);
          c.strokeStyle = i === 1 ? rgba('white', a * 0.9) : rgba(tone, a * 0.75);
          c.lineWidth = i === 1 ? 9 * a + 1 : 4;
          c.stroke();
        }
        break;
      }
      case 'guard': {
        if (age > 0.5) break;
        const k = age / 0.5;
        const a = 1 - k;
        ring(c, b.x, b.y, 16 + k * (b.radius + 34), rgba('blue', a * 0.9), 4 * a + 1);
        ring(c, b.x, b.y, 8 + k * (b.radius + 8), rgba('teal', a * 0.8), 2);
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3 + k * 0.8;
          const r0 = 18 + k * b.radius;
          const r1 = r0 + 10 * (1 - k) + 2;
          line(c, b.x + Math.cos(ang) * r0, b.y + Math.sin(ang) * r0, b.x + Math.cos(ang) * r1, b.y + Math.sin(ang) * r1, rgba('teal', a), 2.5);
        }
        break;
      }
      case 'break': {
        if (age > 0.45) break;
        const k = age / 0.45;
        const a = 1 - k;
        ring(c, b.x, b.y, 12 + k * (b.radius + 16), rgba(tone, a * 0.85), 3);
        for (let i = 0; i < 7; i++) {
          const ang = i * 0.9 + b.seed;
          const r = 10 + k * (b.radius + 22);
          c.save();
          c.translate(b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r);
          c.rotate(ang + k * 3);
          path(c, [[-5, -3], [4, -1], [2, 5], [-4, 3]], rgba(tone, a * 0.9));
          c.restore();
        }
        break;
      }
      case 'evade': {
        if (age > 0.3) break;
        const k = age / 0.3;
        const a = 1 - k;
        for (let i = 0; i < 4; i++) {
          const off = (i - 2) * 7;
          line(c, b.x - 14 - k * 26, b.y + off, b.x + 10 - k * 26, b.y + off, rgba('teal', a * 0.8), 2.2);
        }
        ring(c, b.x, b.y, 10 + k * 34, rgba('teal', a * 0.8), 2);
        break;
      }
      case 'explode': {
        if (age > 0.55) break;
        const k = age / 0.55;
        const a = 1 - k;
        const R = b.radius * (0.75 + 0.45 * k);
        const g = c.createRadialGradient(b.x, b.y, 2, b.x, b.y, R);
        g.addColorStop(0, rgba('white', a * 0.9));
        g.addColorStop(0.35, rgba(tone, a * 0.85));
        g.addColorStop(1, rgba(tone, 0));
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(b.x, b.y, R, R * 0.9, 0, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = rgba(tone, a * 0.9);
        c.lineWidth = 4 * a + 1;
        c.beginPath();
        c.ellipse(b.x, b.y, R, R * 0.9, 0, 0, Math.PI * 2);
        c.stroke();
        for (let i = 0; i < 8; i++) {
          const ang = i * 0.785 + b.seed;
          const r0 = R * 0.6;
          const r1 = R + 14 * (1 - k);
          line(c, b.x + Math.cos(ang) * r0, b.y + Math.sin(ang) * r0, b.x + Math.cos(ang) * r1, b.y + Math.sin(ang) * r1, rgba(tone, a * 0.8), 2.5);
        }
        break;
      }
      case 'special': {
        if (age > 0.7) break;
        const k = age / 0.7;
        const a = 1 - k;
        const R = Math.min(b.radius, 148) * (0.35 + 0.8 * k);
        ring(c, b.x, b.y, R, rgba('gold', a * 0.95), 7 * a + 1.5);
        ring(c, b.x, b.y, R * 0.8, rgba('white', a * 0.8), 2.5);
        ring(c, b.x, b.y, R * 0.55, rgba('gold', a * 0.6), 3);
        for (let i = 0; i < 12; i++) {
          const ang = (i * Math.PI) / 6 + k * 1.2 + b.seed;
          line(
            c,
            b.x + Math.cos(ang) * R * 0.5,
            b.y + Math.sin(ang) * R * 0.5,
            b.x + Math.cos(ang) * R * 1.15,
            b.y + Math.sin(ang) * R * 1.15,
            rgba(i % 2 ? 'white' : 'gold', a * 0.8),
            i % 2 ? 2 : 3.5,
          );
        }
        break;
      }
      case 'dash': {
        if (age > 0.3) break;
        const k = age / 0.3;
        const a = 1 - k;
        for (let i = 0; i < 3; i++) ellipse(c, b.x + (i - 1) * 8, b.y - k * 10, 10 * (0.6 + k), 5 * (0.6 + k), rgba('teal', a * 0.28));
        break;
      }
      case 'die': {
        if (age > 0.9) break;
        const k = age / 0.9;
        const a = 1 - k;
        for (let i = 0; i < 3; i++) {
          const kk = clamp(k * 1.4 - i * 0.12, 0, 1);
          if (kk <= 0) continue;
          ring(c, b.x, b.y, 20 + kk * (b.radius + 60 + i * 18), rgba(i === 1 ? 'white' : tone, (1 - kk) * 0.85), 5 * (1 - kk) + 1);
        }
        for (let i = 0; i < 14; i++) {
          const ang = i * 0.448 + b.seed;
          const r = 14 + k * (b.radius + 50 + (i % 3) * 14);
          ellipse(c, b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r - k * 20, 4 * (1 - k) + 1, 4 * (1 - k) + 1, rgba(i % 2 ? 'gold' : tone, a * 0.9));
        }
        for (let i = 0; i < 5; i++) {
          const ang = i * 1.256 + b.seed;
          const r = 10 + k * 34;
          ellipse(c, b.x + Math.cos(ang) * r, b.y - 24 - k * 26 + Math.sin(ang) * r * 0.5, 14 * (0.5 + k), 12 * (0.5 + k), rgba('white', a * 0.1));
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
    const prog = age / p.life;
    const pop = age < 0.1 ? 0.7 + (age / 0.1) * 0.45 : 1.15 - prog * 0.1;
    const rise = reduced ? 0 : age * 34;
    const alpha = prog > 0.7 ? (1 - prog) / 0.3 : 1;
    c.save();
    c.globalAlpha = clamp(alpha, 0, 1);
    c.translate(clamp(p.x, 56, 424), Math.max(132, p.y - rise));
    c.scale(pop, pop);
    label(c, p.text, 0, 0, rgba(p.tone, 1), p.size, 5);
    c.restore();
  }
}

// ───────────────────────────── main draw ─────────────────────────────

export function drawDuel(c: Ctx, m: DuelModel, art: Art, width: number, reduced: boolean) {
  const k = width / SIZE;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';

  const bg = ensureDeck();
  if (bg) c.drawImage(bg, 0, 0, SIZE, SIZE);
  else paintShip(c);
  drawDynamicBackdrop(c, m, reduced);

  const sh = reduced ? 0 : m.shake;
  c.save();
  c.translate(Math.sin(m.clock * 71) * sh * 0.9, Math.cos(m.clock * 89) * sh * 0.65);

  // ground-level hazards and attack warnings
  drawZones(c, m);
  if (m.phase === 'fight' && m.activeAttack) drawTelegraph(c, m, m.activeAttack);

  drawTrails(c, m);
  drawShots(c, m);

  // y-sorted fighters
  if (m.boss.y <= m.player.y) {
    drawBoss(c, m, reduced);
    drawDice(c, m, art, reduced);
  } else {
    drawDice(c, m, art, reduced);
    drawBoss(c, m, reduced);
  }

  drawBursts(c, m);
  drawPopups(c, m, reduced);
  c.restore();

  // screen flash (special / danger hits)
  if (m.flash > 0.002) {
    c.fillStyle = rgba('white', Math.min(0.5, m.flash));
    c.fillRect(0, 0, SIZE, SIZE);
  }

  // low HP vignette
  if ((m.phase === 'fight' || m.phase === 'paused') && m.hp <= 30) {
    const urgency = 0.5 + 0.5 * Math.sin(m.clock * 6);
    const vg = c.createRadialGradient(240, 300, 150, 240, 300, 350);
    vg.addColorStop(0, 'rgba(255,40,60,0)');
    vg.addColorStop(1, `rgba(255,40,60,${0.16 + 0.12 * urgency})`);
    c.fillStyle = vg;
    c.fillRect(0, 0, SIZE, SIZE);
  }
}
