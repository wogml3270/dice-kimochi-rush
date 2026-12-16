import { BEAT, DuelModel, HOME, RULES, SIZE, clamp, punchCenter } from './model';

const gold = '#efbc65';
const pale = '#fff0c5';
const pink = '#ff8c91';
const ink = '#100d16';
const base = import.meta.env.BASE_URL;
const files = {
  dice: 'dice-idle', hurt: 'dice-hit', swing: 'dice-headbutt', ko: 'dice-ko',
  franky: 'enemy-franky', charge: 'enemy-franky-charge',
} as const;
type Art = Record<keyof typeof files, HTMLImageElement>;

export function loadDuelArt(): Art {
  return Object.fromEntries(Object.entries(files).map(([key, file]) => {
    const img = new Image();
    img.src = base + 'assets/sprites/' + file + '.png';
    return [key, img];
  })) as Art;
}

type Ctx = CanvasRenderingContext2D;
function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, color: string) {
  c.fillStyle = color;
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI); c.fill();
}
function line(c: Ctx, a: number, b: number, x: number, y: number, color: string, w = 1) {
  c.strokeStyle = color; c.lineWidth = w;
  c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke();
}
function label(c: Ctx, value: string, x: number, y: number, color: string, size: number) {
  c.font = '900 ' + size + 'px system-ui, sans-serif'; c.textAlign = 'center';
  c.lineJoin = 'round'; c.strokeStyle = ink; c.lineWidth = 4;
  c.fillStyle = color; c.strokeText(value, x, y); c.fillText(value, x, y);
}
function path(c: Ctx, points: number[][], fill: string, stroke?: string) {
  c.beginPath();
  points.forEach(([x,y], i) => i ? c.lineTo(x,y) : c.moveTo(x,y));
  c.closePath(); c.fillStyle = fill; c.fill();
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1.5; c.stroke(); }
}

let floor: HTMLCanvasElement | undefined;
function paintFloor(c: Ctx) {
  const g = c.createLinearGradient(0, 0, 0, 480);
  g.addColorStop(0, '#14111e'); g.addColorStop(0.34, '#261b2d'); g.addColorStop(1, '#191420');
  c.fillStyle = g; c.fillRect(0, 0, SIZE, SIZE);

  // Layered VIP room: velvet bays, shallow stage and a low-contrast inlaid floor.
  for (let side = 0; side < 2; side++) {
    c.save();
    if (side) { c.translate(SIZE, 0); c.scale(-1, 1); }
    path(c, [[0,0],[116,0],[86,111],[0,159]], '#281923', '#65404a');
    for (let i = 0; i < 6; i++) {
      const x = 10 + i * 16;
      path(c, [[x,0],[x+11,0],[x-9,114],[x-22,128]], i % 2 ? '#46232e' : '#351d2a');
    }
    path(c, [[0,133],[96,95],[96,109],[0,156]], '#3b2730', '#9d6948');
    c.restore();
  }
  const stage = c.createRadialGradient(240, 53, 8, 240, 53, 143);
  stage.addColorStop(0, '#62404b'); stage.addColorStop(1, '#211724');
  c.fillStyle = stage; c.fillRect(104, 0, 272, 119);
  c.strokeStyle = '#976744'; c.lineWidth = 1;
  c.strokeRect(111.5, 12.5, 257, 78);
  c.strokeStyle = '#664551'; c.strokeRect(121.5, 21.5, 237, 60);
  label(c, 'V I P   /   0 1', 240, 48, '#dca867', 15);
  label(c, 'G R A N D   T E S O R O', 240, 68, '#b78170', 9);
  path(c, [[94,96],[386,96],[420,118],[60,118]], '#3a2930', '#a8764f');
  path(c, [[60,118],[420,118],[446,137],[34,137]], '#2c222c', '#69484c');

  // Tiles are confined to the walkable lower floor; the center stays quiet.
  c.save();
  c.beginPath(); c.rect(27,139,426,302); c.clip();
  for (let y = 150; y < 441; y += 39) line(c, 27, y, 453, y, '#5d3e50', 0.7);
  for (let i = -8; i <= 8; i++) line(c, 240 + i * 24, 138, 240 + i * 54, 441, '#4d3548', 0.8);
  c.restore();
  c.strokeStyle = '#886048'; c.lineWidth = 1;
  c.strokeRect(26.5,138.5,427,303);
  c.strokeStyle = '#48344a'; c.strokeRect(19.5,131.5,441,317);
  c.beginPath(); c.ellipse(240, 286, 145, 118, 0, 0, Math.PI * 2); c.strokeStyle = '#785353'; c.stroke();
  c.beginPath(); c.ellipse(240, 286, 138, 111, 0, 0, Math.PI * 2); c.strokeStyle = '#4b394c'; c.stroke();
  path(c, [[240,264],[263,286],[240,308],[217,286]], '#342635', '#745353');
  for (const x of [10,470]) for (const y of [186,284,382]) {
    path(c, [[x,y-7],[x+4,y],[x,y+7],[x-4,y]], '#9b694d');
  }
  label(c, 'F I G H T   F L O O R', 240, 465, '#b08973', 10);
}

function sprite(c: Ctx, img: HTMLImageElement, x: number, y: number, h: number, face: number, lean: number, sx = 1, sy = 1) {
  c.save(); c.translate(x, y); c.rotate(lean); c.scale(face * sx, sy);
  if (img.complete && img.naturalWidth > 0) {
    const w = h * img.naturalWidth / img.naturalHeight;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, -w / 2, -h + 4, w, h);
  } else ellipse(c, 0, -h / 2, h * 0.29, h * 0.45, gold);
  c.restore();
}

function drawAxe(c: Ctx, x: number, y: number, ang: number, charged: boolean, swing: number) {
  const a = ang + clamp((swing - RULES.swing) / 0.13, -1, 1) * 1.45;
  c.save(); c.translate(x, y - 13); c.rotate(a);
  const length = 91;
  if (swing >= 0.10 && swing <= 0.31) {
    c.globalAlpha = clamp((0.33 - swing) * 5, 0, 0.84);
    c.strokeStyle = charged ? gold : '#d6d4df'; c.lineWidth = charged ? 8 : 4;
    c.beginPath(); c.arc(0, 0, 106, -1.10, -0.05); c.stroke();
    c.strokeStyle = pale; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, 110, -0.91, -0.08); c.stroke(); c.globalAlpha = 1;
  }
  line(c, 3, 0, length, 0, ink, 8);
  line(c, 3, -1, length, -1, '#b17a4b', 4);
  path(c, [[length-15,-5],[length-10,-14],[length-4,-16],[length+2,-23],[length+12,-14],[length+17,4],[length+12,17],[length+3,22],[length+4,12],[length-1,7],[length-14,8]], charged ? '#f3bd59' : '#ad7844', ink);
  path(c, [[length+2,-23],[length+12,-14],[length+17,4],[length+12,17],[length+3,22],[length+9,9],[length+10,1],[length+5,-11]], charged ? pale : '#edbf73');
  path(c, [[length-12,-4],[length-6,-11],[length-1,-9],[length+2,-3],[length-3,4],[length-10,3]], '#6d4933', '#e7ac56');
  c.restore();
}

export function drawDuel(c: Ctx, m: DuelModel, art: Art, width: number, reduced: boolean) {
  c.setTransform(width / SIZE, 0, 0, width / SIZE, 0, 0);
  if (!floor) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = SIZE * 2;
    const context = tile.getContext('2d');
    if (context) {
      context.scale(2, 2);
      paintFloor(context);
      floor = tile;
    }
  }
  if (floor) c.drawImage(floor, 0, 0, SIZE, SIZE);
  else paintFloor(c);
  const t = m.time;
  const age = m.last ? t - m.last.at : 4;
  const shake = !reduced && age < 0.11 && m.last && ['take','charged','beat-strike'].includes(m.last.cue) ? (1 - age / 0.11) * 4 : 0;
  c.save(); c.translate(Math.sin(age * 112) * shake, 0);
  const live = m.phase === 'fight' || m.phase === 'paused';
  const turn = Math.atan2(m.target.y - HOME.y, m.target.x - HOME.x);
  const end = punchCenter(m.target);
  if (live && (m.telling || m.impactUntil > t)) {
    const impact = m.untilPunch <= 0;
    c.save();
    c.globalAlpha = impact ? clamp((m.impactUntil - t) * 2.5, 0, 0.8) : 0.9;
    const ex = end.x, ey = end.y;
    line(c, HOME.x, HOME.y, ex, ey, '#fa9e5b38', 31);
    c.setLineDash([6, 7]);
    line(c, HOME.x, HOME.y, ex, ey, '#efa765', 2);
    c.setLineDash([]);
    ellipse(c, ex, ey, 36, 30, impact ? '#fd935e9e' : '#dc635a35');
    c.beginPath(); c.ellipse(ex, ey, 36, 30, 0, 0, Math.PI * 2); c.strokeStyle = m.locked ? '#fff0b9' : '#eaa46a'; c.lineWidth = m.locked ? 3 : 1.5; c.stroke();
    if (m.telling) {
      const p = clamp(1 - m.untilPunch / RULES.tell, 0, 1);
      c.beginPath(); c.arc(ex, ey, 42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
      c.strokeStyle = pale; c.lineWidth = 3; c.stroke();
    }
    c.restore();
  }
  const swing = m.swinging || (m.phase === 'win' && m.swingAt >= 0)
    ? m.hitstop > 0 && m.swingResolved ? RULES.swing : t - m.swingAt : -1;
  const moving = Math.hypot(m.move.x, m.move.y) > 0.1 && live && m.hitstop === 0;
  const stride = moving && !reduced ? Math.sin(t * 31) : 0;
  const jump = Math.abs(stride) * 5;
  const bossRecoil = age < 0.24 && m.last && ['strike','charged','beat-strike'].includes(m.last.cue) ? (1 - age / 0.24) : 0;
  const squash = m.telling ? clamp((RULES.tell - m.untilPunch) / RULES.tell,0,1) : 0;
  const bob = reduced ? 0 : Math.sin(t * 6) * 1.5;
  const hurt = t < m.hurtUntil;
  const axeDir = swing < 0 ? m.aim : m.axeAim;

  const franky = () => {
    const b = m.boss;
    ellipse(c, b.x, b.y, 31, 10, '#0a0711ad');
    if (m.winded && live) ellipse(c, b.x, b.y, 36, 12, '#82d4c04b');
    const charged = m.telling || m.impactUntil > t;
    const fallen = m.phase === 'win';
    sprite(c, charged ? art.charge : art.franky, b.x + (reduced ? 0 : bossRecoil * 7), b.y - bob, 92, m.target.x < b.x ? -1 : 1,
      fallen ? 0.99 : reduced ? 0 : m.telling ? -squash * 0.14 : bossRecoil * 0.24, 1 + squash * 0.11, 1 - squash * 0.1);
    if (charged && m.locked && m.impactUntil > t) {
      const ratio = clamp((m.impactUntil - t) / 0.35, 0, 1);
      const x = b.x + Math.cos(turn) * 38 * ratio, y = b.y - 31 + Math.sin(turn) * 35 * ratio;
      c.save(); c.globalAlpha = ratio * 0.83;
      path(c, [[x-12,y-5],[x-5,y-13],[x+11,y-9],[x+16,y+3],[x+6,y+12],[x-12,y+9]], '#dc7670', '#ffd7a0');
      c.restore();
    }
    if (live && m.winded) label(c, '빈틈', b.x, b.y - 104, '#a4f3da', 17);
    else if (live && m.telling) label(c, '강타 예고', b.x, b.y - 104, pale, 17);
  };
  const dice = () => {
    const p = m.player;
    const powered = m.charge >= RULES.charge;
    ellipse(c, p.x, p.y, 27, 8, '#0a0711b8');
    if (powered) ellipse(c, p.x, p.y, 30, 9, '#ecb64b68');
    if (moving && !reduced) {
      line(c, p.x - 10 + stride * 5, p.y - 9 - jump, p.x - 11 + stride * 7, p.y, '#e3b36e', 4);
      line(c, p.x + 10 - stride * 5, p.y - 9 - jump, p.x + 11 - stride * 7, p.y, '#7b5143', 4);
    }
    sprite(c, m.phase === 'lose' ? art.ko : swing >= 0 ? art.swing : hurt ? art.hurt : art.dice, p.x, p.y - jump, 84, Math.cos(axeDir) < -0.08 ? -1 : 1,
      reduced ? 0 : hurt ? -0.17 : swing >= 0 ? (swing < RULES.swing ? -0.16 : 0.16) : stride * 0.09,
      hurt ? 1.12 : 1, hurt ? 0.91 : 1);
    if (m.phase !== 'lose' && swing >= 0) drawAxe(c, p.x, p.y - 16 - jump, axeDir, powered || (age < 0.32 && (m.last?.cue === 'charged' || m.last?.cue === 'beat-strike')), swing);
  };
  if (m.boss.y <= m.player.y) { franky(); dice(); } else { dice(); franky(); }

  if (m.last && age < 0.9) {
    const hit = m.last;
    const good = hit.cue === 'charged' || hit.cue === 'beat-strike' || hit.cue === 'strike';
    const impact = good || hit.cue === 'take';
    const color = good ? pale : hit.cue === 'take' ? gold : '#e0c9dc';
    if (impact && age < 0.25) {
      c.save(); c.globalAlpha = 1 - age / 0.25;
      for (let i = 0; i < 7; i++) {
        const a = i * 2.399 + 0.24;
        const r = 10 + (reduced ? 18 : 110 * age);
        line(c, hit.x + Math.cos(a)*r, hit.y - 28 + Math.sin(a)*r, hit.x + Math.cos(a)*(r+12), hit.y - 28 + Math.sin(a)*(r+12), i % 2 ? gold : pale, i % 2 ? 2 : 3);
      }
      c.restore();
    }
    const msg = hit.cue === 'take' ? '+40 기모찌' : hit.cue === 'beat-strike' ? '예쓰! · ON BEAT' : good ? '예쓰!  −' + hit.amount : hit.cue === 'whiff' ? '헛스윙' : hit.cue === 'blocked' ? '가드' : '빗나감';
    c.save(); c.globalAlpha = Math.min(1, (0.9 - age) * 5);
    label(c, msg, clamp(hit.x, 94, 386), Math.max(142, hit.y - 67 - (reduced ? 0 : age * 33)), color, impact ? 20 : 15);
    c.restore();
  }
  const beat = (t / BEAT) % 4;
  for (let i = 0; i < 4; i++) ellipse(c, 211 + 19*i, 94, 2.1, 2.1, Math.floor(beat) === i && live ? pink : '#916656');
  c.restore();
}
