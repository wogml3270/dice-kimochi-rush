import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join } from 'node:path';
import { RAID } from '../src/duel/model';
import { SPRITE_SHEETS, SHEET } from '../src/duel/render';

const SPRITES = join(process.cwd(), 'public/assets/sprites');
const CELL = SHEET.cell;
const COLS = SHEET.cols;
const FRAMES = SHEET.frames;

interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** 최소 PNG 디코더 — 8bit RGBA(6) 시트를 읽는다 */
function readPng(file: string): RgbaImage {
  const buf = readFileSync(file) as Uint8Array;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Uint8Array[] = [];
  while (pos < buf.length) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]);
    const chunk = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      bitDepth = buf[pos + 16];
      colorType = buf[pos + 17];
    } else if (type === 'IDAT') {
      idat.push(chunk);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  expect(bitDepth, file).toBe(8);
  expect(colorType, file).toBe(6);
  const bpp = 4;
  const total = idat.reduce((n, c) => n + c.length, 0);
  const z = new Uint8Array(total);
  let zo = 0;
  for (const c of idat) {
    z.set(c, zo);
    zo += c.length;
  }
  const raw = inflateSync(z);
  const stride = width * bpp;
  const idx = new Uint8Array(height * stride);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    for (let x = 0; x < stride; x++) {
      const rawV = raw[rp++];
      const a = x >= bpp ? idx[y * stride + x - bpp] : 0;
      const b = y > 0 ? idx[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? idx[(y - 1) * stride + x - bpp] : 0;
      let v = rawV;
      if (filter === 1) v = (rawV + a) & 255;
      else if (filter === 2) v = (rawV + b) & 255;
      else if (filter === 3) v = (rawV + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        v = (rawV + pr) & 255;
      }
      idx[y * stride + x] = v;
    }
  }
  return { width, height, data: idx };
}

const RAIDER_SHEETS = RAID.flatMap(stage => ['idle', 'attack', 'hurt'].map(m => `${stage.sprite}-${m}`));

describe('외해 선장 6인 픽셀 스프라이트 시트', () => {
  it('6명 × idle·attack·hurt = 18장 시트가 등록되어 있고 파일이 1024×1024 RGBA다', () => {
    expect(RAIDER_SHEETS).toHaveLength(18);
    expect(new Set(RAIDER_SHEETS).size).toBe(18);
    for (const name of RAIDER_SHEETS) {
      expect(SPRITE_SHEETS as readonly string[], name).toContain(name);
      const file = join(SPRITES, `${name}.png`);
      expect(readFileSync(file).length, name).toBeGreaterThan(20_000);
      const img = readPng(file);
      expect([img.width, img.height], name).toEqual([1024, 1024]);
    }
  });

  it('모든 시트의 16프레임이 비어 있지 않고 투명 배경·발 기준선(y=250)을 지킨다', () => {
    for (const name of RAIDER_SHEETS) {
      const img = readPng(join(SPRITES, `${name}.png`));
      for (let f = 0; f < FRAMES; f++) {
        const c = f % COLS;
        const r = Math.floor(f / COLS);
        let opaque = 0;
        let white = 0;
        let maxY = -1;
        let opaqueCorner = 0;
        for (let y = 0; y < CELL; y++) {
          for (let x = 0; x < CELL; x++) {
            const i = ((r * CELL + y) * img.width + (c * CELL + x)) * 4;
            const a = img.data[i + 3];
            if (a <= 40) continue;
            opaque++;
            if (y > maxY) maxY = y;
            const R = img.data[i];
            const G = img.data[i + 1];
            const B = img.data[i + 2];
            if (Math.min(R, G, B) >= 244 && Math.max(R, G, B) - Math.min(R, G, B) <= 10) white++;
            if ((x === 0 || y === 0) && a > 128) opaqueCorner++;
          }
        }
        expect(opaque, `${name} frame ${f} non-empty`).toBeGreaterThan(1200);
        expect(opaque / (CELL * CELL), `${name} frame ${f} transparent bg`).toBeLessThan(0.85);
        expect(opaqueCorner, `${name} frame ${f} top/left cell corner transparent`).toBeLessThan(40);
        expect(maxY, `${name} frame ${f} feet anchored at y≈250`).toBeGreaterThanOrEqual(200);
        expect(maxY, `${name} frame ${f} feet not below cell baseline`).toBeLessThanOrEqual(252);
        expect(white, `${name} frame ${f} enclosed white background pockets removed`).toBeLessThan(600);
      }
    }
  });

  it('루프가 아니라 실제 프레임 변주가 있다 (idle·attack·hurt 서로 다른 시트)', () => {
    for (const stage of RAID) {
      const sheets = ['idle', 'attack', 'hurt'].map(m => readPng(join(SPRITES, `${stage.sprite}-${m}.png`)));
      // 같은 이름의 동작끼리는 실루엣이 다르다 → 알파 차이가 충분하다
      for (let i = 0; i < 3; i++) {
        for (let j = i + 1; j < 3; j++) {
          let diff = 0;
          for (let p = 3; p < sheets[i].data.length; p += 4) {
            if (Math.abs(sheets[i].data[p] - sheets[j].data[p]) > 80) diff++;
          }
          expect(diff, `${stage.sprite} sheet ${i} vs ${j}`).toBeGreaterThan(30_000);
        }
      }
    }
  });
});
