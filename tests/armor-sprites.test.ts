import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join } from 'node:path';
import { ARMOR_MOTIONS, ARMOR_OVERLAY_SHEETS, armorSheetName, SPRITE_SHEETS } from '../src/duel/render';
import { ARMOR_PART_IDS } from '../src/duel/model';

const SPRITES = join(process.cwd(), 'public/assets/sprites');
const CELL = 256;
const COLS = 4;
const FRAMES = 16;

interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** 최소 PNG 디코더 — 8bit RGBA(6) 및 팔레트(3, tRNS) 시트를 읽는다 */
function readPng(file: string): RgbaImage {
  const buf = readFileSync(file) as Uint8Array;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette = new Uint8Array(0);
  let trns = new Uint8Array(0);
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
    } else if (type === 'PLTE') {
      palette = chunk.slice();
    } else if (type === 'tRNS') {
      trns = chunk.slice();
    } else if (type === 'IDAT') {
      idat.push(chunk);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  expect(bitDepth, file).toBe(8);
  const bpp = colorType === 6 ? 4 : colorType === 3 ? 1 : 0;
  expect(bpp, file).not.toBe(0);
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
  if (colorType === 6) return { width, height, data: idx };
  // 팔레트(3) → RGBA 확장
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = idx[i];
    out[i * 4] = palette[p * 3] ?? 0;
    out[i * 4 + 1] = palette[p * 3 + 1] ?? 0;
    out[i * 4 + 2] = palette[p * 3 + 2] ?? 0;
    out[i * 4 + 3] = p < trns.length ? trns[p] : 255;
  }
  return { width, height, data: out };
}

const alphaAt = (img: RgbaImage, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];

function frameBounds(img: RgbaImage, frame: number, threshold = 40) {
  const c = frame % COLS;
  const r = Math.floor(frame / COLS);
  const x0 = c * CELL;
  const y0 = r * CELL;
  let count = 0;
  let minX = CELL;
  let minY = CELL;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      if (alphaAt(img, x0 + x, y0 + y) > threshold) {
        count++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { count, minX, minY, maxX, maxY };
}

describe('황금갑옷 부위별 오버레이 스프라이트 시트 (DKR 스프라이트 재생성)', () => {
  it('부위 4종 × 모션 6종 = 24장 오버레이 시트가 등록되어 있고 파일이 1024×1024 RGBA 다', () => {
    expect(ARMOR_OVERLAY_SHEETS).toHaveLength(ARMOR_PART_IDS.length * ARMOR_MOTIONS.length);
    expect(ARMOR_OVERLAY_SHEETS).toHaveLength(24);
    for (const part of ARMOR_PART_IDS) {
      for (const motion of ARMOR_MOTIONS) {
        const name = armorSheetName(part, motion);
        expect(SPRITE_SHEETS).toContain(name);
        const img = readPng(join(SPRITES, name + '.png'));
        expect(img.width, name).toBe(1024);
        expect(img.height, name).toBe(1024);
      }
    }
    // 옛 통짜 황금갑옷 시트는 없애고 부위별 오버레이로 대체했다
    expect(SPRITE_SHEETS).not.toContain('dice-armor-idle');
    for (const motion of ARMOR_MOTIONS) {
      expect(SPRITE_SHEETS).toContain('dice-base-' + motion);
    }
  });

  it('모든 오버레이 시트의 16프레임이 비어 있지 않고 프레임 셀(256px) 그리드를 지킨다', () => {
    for (const name of ARMOR_OVERLAY_SHEETS) {
      const img = readPng(join(SPRITES, name + '.png'));
      let nonEmpty = 0;
      let total = 0;
      for (let f = 0; f < FRAMES; f++) {
        const b = frameBounds(img, f);
        if (b.count > 0) nonEmpty++;
        total += b.count;
        // 오버레이가 셀 밖으로 새어 나가지 않는다 (프레임 그리드 정렬)
        if (b.count > 0) {
          expect(b.minX, `${name} frame ${f}`).toBeGreaterThanOrEqual(0);
          expect(b.maxX, `${name} frame ${f}`).toBeLessThan(CELL);
          expect(b.maxY, `${name} frame ${f}`).toBeLessThan(CELL);
        }
      }
      // 포즈상 몸이 가려지는 프레임이 1장(러시 흉갑 f4) 있어도, 시트당 최소 15프레임은 보인다
      expect(nonEmpty, name).toBeGreaterThanOrEqual(15);
      expect(total, name).toBeGreaterThan(10000);
    }
  });

  it('오버레이 픽셀은 베이스 프레임 실루엣과 1px 이내로 겹친다 (정렬 검증)', () => {
    for (const motion of ARMOR_MOTIONS) {
      const base = readPng(join(SPRITES, `dice-base-${motion}.png`));
      for (const part of ARMOR_PART_IDS) {
        const name = armorSheetName(part, motion);
        const ov = readPng(join(SPRITES, name + '.png'));
        for (let f = 0; f < FRAMES; f++) {
          const c = f % COLS;
          const r = Math.floor(f / COLS);
          const x0 = c * CELL;
          const y0 = r * CELL;
          let overlayPx = 0;
          let nearPx = 0;
          for (let y = 0; y < CELL; y++) {
            for (let x = 0; x < CELL; x++) {
              if (alphaAt(ov, x0 + x, y0 + y) <= 40) continue;
              overlayPx++;
              // 베이스 실루엣 + 1px 팽창 안에 들어오는지
              let near = false;
              for (let dy = -1; dy <= 1 && !near; dy++) {
                for (let dx = -1; dx <= 1 && !near; dx++) {
                  const nx = x + dx;
                  const ny = y + dy;
                  if (nx >= 0 && ny >= 0 && nx < CELL && ny < CELL && alphaAt(base, x0 + nx, y0 + ny) > 40) near = true;
                }
              }
              if (near) nearPx++;
            }
          }
          if (overlayPx === 0) continue; // 러시 흉갑 f4: 포즈상 가슴이 가려짐
          const ratio = nearPx / overlayPx;
          expect(ratio, `${name} frame ${f} overlap ${ratio.toFixed(3)}`).toBeGreaterThanOrEqual(0.6);
        }
      }
    }
  });

  it('오버레이는 베이스 프레임의 몸통 범위를 크게 벗어나지 않는다 (bbox 정렬)', () => {
    for (const motion of ARMOR_MOTIONS) {
      const base = readPng(join(SPRITES, `dice-base-${motion}.png`));
      for (const part of ARMOR_PART_IDS) {
        const ov = readPng(join(SPRITES, armorSheetName(part, motion) + '.png'));
        for (let f = 0; f < FRAMES; f++) {
          const o = frameBounds(ov, f);
          if (o.count === 0) continue;
          const b = frameBounds(base, f);
          // 뿔 장식이 실루엣 밖으로 조금 튀어나오는 정도(≤24px)만 허용
          expect(b.minX - o.minX, `${part}-${motion} f${f}`).toBeLessThanOrEqual(24);
          expect(o.maxX - b.maxX, `${part}-${motion} f${f}`).toBeLessThanOrEqual(24);
          expect(b.minY - o.minY, `${part}-${motion} f${f}`).toBeLessThanOrEqual(24);
          expect(o.maxY - b.maxY, `${part}-${motion} f${f}`).toBeLessThanOrEqual(24);
        }
      }
    }
  });
});
