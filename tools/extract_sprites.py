"""Extract the six Dice poses from the 1536x1024 sprite sheet.

- crops each pose (3x2 grid) without the label text
- keys out the dark #0C0C16 background to alpha=0 (soft edge + un-blend)
- drops stray pixels bled over from the neighbouring cell

Usage: python3 tools/extract_sprites.py <sheet.png> <out_dir>
"""
import sys
from collections import deque

import numpy as np
from PIL import Image

POSES = [
    ("dice-idle.png", 0, 0),
    ("dice-hit.png", 0, 1),
    ("dice-parry.png", 0, 2),
    ("dice-headbutt.png", 1, 0),
    ("dice-fever.png", 1, 1),
    ("dice-ko.png", 1, 2),
]

CELL_W, CELL_H = 512, 512
BG = np.array([12, 12, 22], dtype=np.float32)
# soft alpha ramp on the RGB distance from the background colour
A_LO, A_HI = 4.0, 20.0


def strip_label(cell: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Remove the white pose label (IDLE / HIT / ...) from the cell mask.

    The labels are pure white and always sit low in the cell; Dice's own white
    highlights (teeth, eyes, glove glints) are well above that band.
    """
    h, w = mask.shape
    band_top = int(h * 0.70)
    white = (cell.min(axis=2) > 225) & (cell.max(axis=2) - cell.min(axis=2) < 30)
    white[:band_top, :] = False
    if not white.any():
        return mask
    # clear the glyph boxes (plus their anti-aliased rim), then everything below
    # them: no pose's body reaches below the label band
    top = h
    for area, x0, y0, x1, y1 in components(white):
        if area < 15:
            continue
        mask[max(y0 - 4, 0):min(y1 + 9, h), max(x0 - 8, 0):min(x1 + 9, w)] = False
        top = min(top, y0)
    if top < h:
        mask[max(top - 10, 0):, :] = False
    return mask


def components(mask: np.ndarray):
    """4-connected components as (area, x0, y0, x1, y1)."""
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    out = []
    for sy in range(h):
        row = mask[sy]
        for sx in range(w):
            if not row[sx] or seen[sy, sx]:
                continue
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            area = 0
            x0 = x1 = sx
            y0 = y1 = sy
            while q:
                y, x = q.popleft()
                area += 1
                if x < x0:
                    x0 = x
                if x > x1:
                    x1 = x
                if y < y0:
                    y0 = y
                if y > y1:
                    y1 = y
                for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            out.append((area, x0, y0, x1, y1))
    return out


def extract(sheet_path: str, out_dir: str) -> None:
    im = Image.open(sheet_path).convert("RGB")
    rgb = np.asarray(im).astype(np.float32)

    for name, row, col in POSES:
        cell = rgb[row * CELL_H:(row + 1) * CELL_H, col * CELL_W:(col + 1) * CELL_W]
        dist = np.sqrt(((cell - BG) ** 2).sum(axis=2))
        mask = strip_label(cell, dist > A_LO)
        if row > 0:
            # the previous row's label can poke into the top pixel rows of this cell
            tail = (cell.min(axis=2) > 190) & (cell.max(axis=2) - cell.min(axis=2) < 40)
            tail[22:, :] = False
            mask[tail] = False

        comps = components(mask)
        comps.sort(reverse=True)
        main = comps[0]
        _, mx0, my0, mx1, my1 = main
        keep = np.zeros_like(mask)
        for i, (area, x0, y0, x1, y1) in enumerate(comps):
            # keep the body plus the effects attached to it (hearts, stars, sparkles);
            # drop faint specks and anything bled over from the neighbouring cell
            near = x1 >= mx0 - 70 and x0 <= mx1 + 70 and y1 >= my0 - 70 and y0 <= my1 + 70
            bleeds = x0 <= 1 or y0 <= 1 or x1 >= CELL_W - 2 or y1 >= CELL_H - 2
            if i == 0 or (area >= 180 and near and not bleeds):
                keep[y0:y1 + 1, x0:x1 + 1] = True
        mask &= keep

        ys, xs = np.where(mask)
        pad = 4
        x0 = max(int(xs.min()) - pad, 0)
        x1 = min(int(xs.max()) + pad + 1, CELL_W)
        y0 = max(int(ys.min()) - pad, 0)
        y1 = min(int(ys.max()) + pad + 1, CELL_H)

        sub_rgb = cell[y0:y1, x0:x1]
        sub_d = dist[y0:y1, x0:x1]
        sub_m = mask[y0:y1, x0:x1]

        alpha = np.clip((sub_d - A_LO) / (A_HI - A_LO), 0.0, 1.0)
        alpha[~sub_m] = 0.0

        a = alpha[..., None]
        unblended = np.where(a > 0.004, (sub_rgb - BG * (1 - a)) / np.maximum(a, 0.004), 0.0)
        out = np.zeros((y1 - y0, x1 - x0, 4), dtype=np.uint8)
        out[..., :3] = np.clip(unblended, 0, 255).astype(np.uint8)
        out[..., 3] = (alpha * 255).round().astype(np.uint8)
        Image.fromarray(out, "RGBA").save(f"{out_dir}/{name}")
        print(f"{name}: crop=({x0},{y0})-({x1},{y1}) -> {x1-x0}x{y1-y0}, ")


if __name__ == "__main__":
    extract(sys.argv[1], sys.argv[2])
