"""Turn a generated per-part armour edit of a base motion sheet into a
transparent, pixel-aligned overlay sheet (same 4x4 / 256px grid as the base).

Pipeline per motion sheet:
  1. key the flat background of the generated raw sheet to alpha (reuse make_sheet)
  2. split the generated sheet into its 4x4 cells (empty-gutter split)
  3. align each generated cell onto the matching base-sheet cell (scale+shift
     search that minimises the clipped colour difference of the main body
     against the base; floating FX like hearts/stars are ignored for alignment)
  4. overlay = generated pixels that are (a) golden armour coloured,
     (b) noticeably different from the base frame, and (c) attached to the body

Usage:
  python3 tools/make_armor_overlay.py <part> <motion> <gen-raw.png> <base-sheet.png> <out-overlay.png>
"""
from __future__ import annotations

import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from make_sheet import defringe, drop_edge_fragments, find_splits, frame_anchor, key_background  # noqa: E402

CELL = 256
COLS = 4
ROWS = 4


def largest_component(mask: np.ndarray) -> np.ndarray:
    """4-connected component of `mask` with the most pixels."""
    h, w = mask.shape
    seen = np.zeros_like(mask)
    best: list[tuple[int, int]] = []
    for sy in range(h):
        for sx in range(w):
            if not mask[sy, sx] or seen[sy, sx]:
                continue
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            pix = []
            while q:
                y, x = q.popleft()
                pix.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(pix) > len(best):
                best = pix
    out = np.zeros_like(mask)
    for y, x in best:
        out[y, x] = True
    return out


def load_gen_cells(raw_path: str) -> list[np.ndarray | None]:
    """RGBA uint8 arrays (h,w,4) for each of the 16 generated cells, in reading order."""
    rgb = np.asarray(Image.open(raw_path).convert("RGB"))
    full_alpha, _ = key_background(rgb)
    occ = full_alpha > 0.09
    col_splits = find_splits(occ.sum(axis=0), COLS)
    row_splits = find_splits(occ.sum(axis=1), ROWS)
    xs = [0] + col_splits + [rgb.shape[1]]
    ys = [0] + row_splits + [rgb.shape[0]]
    cells: list[np.ndarray | None] = []
    for r in range(ROWS):
        for c in range(COLS):
            x0, x1 = xs[c], xs[c + 1]
            y0, y1 = ys[r], ys[r + 1]
            crgb = rgb[y0:y1, x0:x1]
            a_raw, cbg = key_background(crgb)
            a = drop_edge_fragments(a_raw)
            frgb, a = defringe(crgb, a, cbg)
            if not (a > 0.09).any():
                cells.append(None)
                continue
            cells.append(np.dstack([frgb, (a * 255).astype(np.uint8)]).astype(np.uint8))
    return cells


def load_base_cells(sheet_path: str) -> list[np.ndarray]:
    arr = np.asarray(Image.open(sheet_path).convert("RGBA"))
    out = []
    for r in range(ROWS):
        for c in range(COLS):
            out.append(arr[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL].copy())
    return out


def warp(gen: np.ndarray, s: float, tx: float, ty: float, size: int = CELL) -> np.ndarray:
    """Map generated pixel (x,y) -> output cell (x*s+tx, y*s+ty); output is `size` x `size`."""
    pil = Image.fromarray(gen, "RGBA")
    k = CELL / size
    inv = k / s
    res = pil.transform((size, size), Image.AFFINE, (inv, 0, -tx / s, 0, inv, -ty / s), resample=Image.BILINEAR)
    return np.asarray(res)


def cost(base: np.ndarray, g: np.ndarray) -> float:
    ba = base[..., 3] > 128
    ga = g[..., 3] > 128
    both = ba & ga
    if both.sum() < 40:
        return 1e12
    d = np.abs(g[..., :3].astype(np.int16) - base[..., :3].astype(np.int16)).max(axis=2)
    cc = np.minimum(d[both], 56).mean()
    missing = int((ba & ~ga).sum())
    extra = int((ga & ~ba).sum())
    return float(cc + missing * 0.9 + max(0, extra - missing) * 0.05)


def align(gen: np.ndarray, base: np.ndarray) -> tuple[np.ndarray, dict]:
    """Align the generated cell (main body only) to the base cell; return full aligned gen."""
    base_body = largest_component(base[..., 3] > 60)
    gen_body = largest_component(gen[..., 3] > 60)
    if not base_body.any() or not gen_body.any():
        return np.zeros_like(base), {"skip": True}

    base_core = base.copy()
    base_core[~base_body] = 0
    gen_core = gen.copy()
    gen_core[~gen_body] = 0

    ib = frame_anchor(base_body)
    ig = frame_anchor(gen_body)
    assert ib is not None and ig is not None
    bx0, by0, bx1, by1, bax, bay = ib
    gx0, gy0, gx1, gy1, gax, gay = ig
    s0 = (by1 - by0) / max(1, (gy1 - gy0))
    tx0 = bax - gax * s0
    ty0 = bay - gay * s0

    base_small = np.asarray(Image.fromarray(base_core, "RGBA").resize((128, 128), Image.BILINEAR))

    best = (cost(base_small, warp(gen_core, s0, tx0, ty0, 128)), s0, tx0, ty0)
    stages = [
        (0.03, 4, 6.0, 4, 128),   # ±4 steps
        (0.01, 3, 2.0, 3, 128),
        (0.003, 2, 0.6, 2, CELL),
    ]
    for step_s, ns, step_t, nt, res in stages:
        _, bs, btx, bty = best
        b_src = base_small if res == 128 else base_core
        for i in range(-ns, ns + 1):
            s = bs + i * step_s
            if s <= 0.4 or s >= 2.5:
                continue
            for j in range(-nt, nt + 1):
                for k in range(-nt, nt + 1):
                    c = cost(b_src, warp(gen_core, s, btx + j * step_t, bty + k * step_t, res))
                    if c < best[0]:
                        best = (c, s, btx + j * step_t, bty + k * step_t)
    c, s, tx, ty = best
    aligned = warp(gen, s, tx, ty)
    # alignment residuals: feet / lower-body anchor difference + silhouette IoU
    ga_mask = aligned[..., 3] > 60
    g_ib = frame_anchor(ga_mask)
    if g_ib is not None:
        d_ax = round(float(g_ib[4] - bax), 2)
        d_ay = round(float(g_ib[5] - bay), 2)
        inter = int((base_body & ga_mask).sum())
        union = int((base_body | ga_mask).sum())
        iou = round(inter / max(1, union), 4)
    else:
        d_ax = d_ay = 999.0
        iou = 0.0
    return aligned, {
        "cost": round(float(c), 1),
        "scale": round(float(s), 4),
        "tx": round(float(tx), 1),
        "ty": round(float(ty), 1),
        "d_ax": d_ax,
        "d_ay": d_ay,
        "iou": iou,
    }


def gold_mask(rgb: np.ndarray) -> np.ndarray:
    r = rgb[..., 0].astype(np.int16)
    g = rgb[..., 1].astype(np.int16)
    b = rgb[..., 2].astype(np.int16)
    # saturated yellow-gold: bright red+green, low blue
    return (r > 150) & (g > 110) & (g - b > 55) & (r - b > 75)


def extract_overlay(base: np.ndarray, gen_aligned: np.ndarray) -> tuple[np.ndarray, dict]:
    ba = base[..., 3].astype(np.float32)
    ga = gen_aligned[..., 3].astype(np.float32)
    diff = np.abs(gen_aligned[..., :3].astype(np.int16) - base[..., :3].astype(np.int16)).max(axis=2)
    new_pixel = (ba < 60) & (ga > 60)
    changed = (diff > 44) | new_pixel
    gold = gold_mask(gen_aligned[..., :3])
    m = changed & gold & (ga > 60)

    mm = Image.fromarray((m * 255).astype(np.uint8), "L")
    mm = mm.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
    mm = mm.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    mask = np.asarray(mm) > 127

    # body proximity gate: armour pieces touch the body; floating FX stars do not
    body = Image.fromarray(((ba > 60) * 255).astype(np.uint8), "L").filter(ImageFilter.MaxFilter(11))
    near_body = np.asarray(body) > 127

    h, w = mask.shape
    seen = np.zeros_like(mask)
    keep = np.zeros_like(mask)
    for sy in range(h):
        for sx in range(w):
            if not mask[sy, sx] or seen[sy, sx]:
                continue
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            pix = []
            touches = False
            while q:
                y, x = q.popleft()
                pix.append((y, x))
                if near_body[y, x]:
                    touches = True
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if touches and len(pix) >= 50:
                for y, x in pix:
                    keep[y, x] = True

    out = gen_aligned.copy()
    out[..., 3] = np.where(keep, ga, 0).astype(np.uint8)
    out[~keep] = 0
    return out, {"overlay_px": int(keep.sum())}


def process(raw_path: str, base_sheet_path: str, out_path: str):
    gen_cells = load_gen_cells(raw_path)
    base_cells = load_base_cells(base_sheet_path)
    sheet = np.zeros((ROWS * CELL, COLS * CELL, 4), dtype=np.uint8)
    report = []
    for idx in range(16):
        r, c = divmod(idx, COLS)
        gen = gen_cells[idx]
        base = base_cells[idx]
        if gen is None:
            report.append({"frame": idx, "skip": True})
            continue
        aligned, ainfo = align(gen, base)
        ov, oinfo = extract_overlay(base, aligned)
        sheet[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = ov
        report.append({"frame": idx, **ainfo, **oinfo})
    Image.fromarray(sheet, "RGBA").save(out_path)
    return report


if __name__ == "__main__":
    import json
    part, motion, raw, base_sheet, out = sys.argv[1:6]
    rep = process(raw, base_sheet, out)
    print(json.dumps({"part": part, "motion": motion, "frames": rep}, ensure_ascii=False))
