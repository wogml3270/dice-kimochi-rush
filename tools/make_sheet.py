"""Turn a generated 4x4 action sheet into a game-ready, perfectly aligned sheet.

The image model draws a 4x4 grid but each cell's character sits at a slightly
different spot and scale. This tool

  1. keys out the flat background colour of every cell (flood fill from the
     cell border, soft edge) to build a real alpha channel,
  2. trims each frame to its alpha bounding box,
  3. uses ONE scale for the whole sheet (so the character never pulses in size),
  4. anchors every frame by its FEET and by the horizontal centre of its LOWER
     BODY, which stays put while arms, legs and weapons swing,
  5. writes the frames into a fixed cell grid again, so runtime slicing is a
     plain drawImage with no per-frame jitter.

Usage:
  python3 tools/make_sheet.py art-src/x-raw.png public/assets/sprites/x-sheet.png
  python3 tools/make_sheet.py ... --ref <source px height of the character>

Prints the scale used; pass that height back with --ref for the other sheets of
the same character so all of their actions share one size.
"""
import argparse
import json
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

ALPHA_LO, ALPHA_HI = 6.0, 22.0


def key_background(rgb: np.ndarray, tol: float = 26.0) -> np.ndarray:
    """Alpha from a flood fill of the border colour + soft distance ramp."""
    h, w, _ = rgb.shape
    corners = np.concatenate([rgb[0, :4], rgb[:4, 0], rgb[-1, :4], rgb[:4, -1]], axis=0).astype(np.float32)
    bg = np.median(corners, axis=0)
    dist = np.linalg.norm(rgb.astype(np.float32) - bg, axis=2)

    near = dist < tol
    # flood fill from every border pixel that matches the background
    seen = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and near[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(seen, 0.0, 1.0)
    edge = seen & (dist > ALPHA_LO)
    alpha[edge] = np.clip((dist[edge] - ALPHA_LO) / (ALPHA_HI - ALPHA_LO), 0.0, 1.0)
    return alpha, bg


def remove_enclosed_background(rgb: np.ndarray, alpha: np.ndarray, min_area: int = 40) -> np.ndarray:
    """Key out flat near-white background pockets enclosed by limbs or weapons.

    The border flood fill cannot reach background that is walled in by the
    character's own body (between an arm and a coat, inside an anchor ring,
    behind a chain), so those pockets stay opaque white and show as bright
    holes on the dark deck. Only large, flat, near-white opaque regions are
    keyed; shaded character whites such as bandanas and eyes are kept.
    """
    r = rgb.astype(np.int16)
    near = (alpha > 0.5) & (r.min(axis=2) >= 242) & ((r.max(axis=2) - r.min(axis=2)) <= 12)
    h, w = near.shape
    seen = np.zeros_like(near)
    out = alpha.copy()
    for sy in range(h):
        for sx in range(w):
            if not near[sy, sx] or seen[sy, sx]:
                continue
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            pix = []
            set_pix = set()
            while q:
                y, x = q.popleft()
                pix.append((y, x))
                set_pix.add((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and near[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(pix) < min_area:
                continue
            ys = [p[0] for p in pix]
            xs = [p[1] for p in pix]
            vals = r[ys, xs]
            if vals.min(axis=1).mean() < 246 or (vals.max(axis=1) - vals.min(axis=1)).mean() > 8:
                continue
            # Enclosed background pockets touch the character's dark outline;
            # bright white FX cores (hit sparks, blade glints) do not.
            ring = set()
            for y, x in pix:
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and (ny, nx) not in set_pix:
                        ring.add((ny, nx))
            if not ring:
                continue
            rv = r[[q[0] for q in ring], [q[1] for q in ring]]
            if (rv.max(axis=1) < 100).mean() <= 0.005:
                continue
            out[ys, xs] = 0.0
    return out


def drop_edge_fragments(alpha: np.ndarray) -> np.ndarray:
    """Remove pieces of the neighbouring cell's frame that bled over the border.

    The character itself (with its weapon) is one big connected blob; a stray
    fist or axe arc that comes from the cell next door touches the cell border
    and is small. Floating effects such as hearts stay untouched.
    """
    h, w = alpha.shape
    solid = alpha > 24
    seen = np.zeros((h, w), dtype=bool)
    keep = np.zeros((h, w), dtype=bool)
    comps = []
    for sy in range(h):
        for sx in range(w):
            if not solid[sy, sx] or seen[sy, sx]:
                continue
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            pix = []
            edge = False
            while q:
                y, x = q.popleft()
                pix.append((y, x))
                if y < 2 or x < 2 or y >= h - 2 or x >= w - 2:
                    edge = True
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and solid[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            comps.append((len(pix), edge, pix))
    if not comps:
        return alpha
    main = max(comps, key=lambda c: c[0])[0]
    for area, edge, pix in comps:
        if edge and area < main * 0.45:
            continue
        for y, x in pix:
            keep[y, x] = True
    out = alpha.copy()
    out[~keep] = 0.0
    return out


def defringe(rgb: np.ndarray, alpha: np.ndarray, bg: np.ndarray, band_px: int = 2, span: float = 220.0):
    """Remove the pale anti-alias halo left against a light background.

    The image model anti-aliases the silhouette against the flat background, so
    edge pixels are a mix of the dark outline and the bg colour.  Flood-fill
    keying leaves them opaque and they read as a bright fringe on the dark
    arena.  For pixels within `band_px` of the keyed area, estimate coverage
    from the distance to the background colour and un-blend the background.
    """
    transparent = alpha <= 0.001
    band = transparent.copy()
    for _ in range(band_px):
        b = band.copy()
        b[1:, :] |= band[:-1, :]
        b[:-1, :] |= band[1:, :]
        b[:, 1:] |= band[:, :-1]
        b[:, :-1] |= band[:, 1:]
        band = b
    edge = band & (~transparent) & (alpha > 0.001)
    if not edge.any():
        return rgb, alpha
    out = rgb.copy()
    C = rgb[edge].astype(np.float32)
    B = bg.astype(np.float32)
    d = np.linalg.norm(C - B, axis=1)
    a = np.clip(d / span, 0.0, 1.0)
    a = np.where(a < 0.12, 0.0, a)
    a3 = np.maximum(a, 0.12)[:, None]
    F = (C - (1.0 - a[:, None]) * B) / a3
    F = np.clip(F, 0.0, 255.0)
    F = np.where(a[:, None] < 1.0, F, C)
    out[edge] = F.astype(np.uint8)
    al = alpha.copy()
    al[edge] = a
    return out, al


def find_splits(occ: np.ndarray, parts: int) -> list:
    """Split positions at the *empty gutters* between frames.

    Image models lay the grid out roughly evenly but not exactly on quarters,
    so cutting at fixed 1/parts lines clips one frame and leaves a fragment of
    it inside the neighbouring cell.  Find the widest empty gutter nearest to
    each expected boundary instead; fall back to the fixed line when the cells
    actually touch.
    """
    n = len(occ)
    cell = n / parts
    thr = max(1, int(n * 0.0015))
    gaps = []
    s = None
    for i, v in enumerate(occ):
        if v <= thr and s is None:
            s = i
        elif v > thr and s is not None:
            gaps.append((s, i - 1))
            s = None
    if s is not None:
        gaps.append((s, n - 1))
    splits = []
    for k in range(1, parts):
        target = k * cell
        cand = [g for g in gaps if g[0] - cell * 0.3 <= target <= g[1] + cell * 0.3 and g[1] - g[0] >= 2]
        if cand:
            g = min(cand, key=lambda g: abs((g[0] + g[1]) / 2 - target))
            splits.append(int(round((g[0] + g[1]) / 2)))
        else:
            splits.append(int(round(target)))
    return splits


def frame_anchor(mask: np.ndarray):
    """bbox + anchor: feet at bbox bottom, x = centre of the lower body."""
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return None
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    h = y1 - y0
    lower = mask[y0 + int(h * 0.62): y1, :]
    lys, lxs = np.nonzero(lower)
    if len(lxs) == 0:
        ax = (x0 + x1) / 2
    else:
        ax = float(lxs.mean() + 0.5)
    return x0, y0, x1, y1, ax, float(y1)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--cols", type=int, default=4)
    ap.add_argument("--rows", type=int, default=4)
    ap.add_argument("--cell", type=int, default=256)
    ap.add_argument("--target-h", type=int, default=236)
    ap.add_argument("--feet", type=int, default=250)
    ap.add_argument("--ref", type=float, default=0.0, help="source px height the character maps to target-h")
    ap.add_argument("--fixed-scale", type=float, default=0.0, help="use this scale instead of fitting each sheet")
    ap.add_argument("--meta", default="")
    args = ap.parse_args()

    im = Image.open(args.src).convert("RGB")
    rgb = np.asarray(im)
    full_alpha, full_bg = key_background(rgb)
    occ = (full_alpha > 0.09)
    col_splits = find_splits(occ.sum(axis=0), args.cols)
    row_splits = find_splits(occ.sum(axis=1), args.rows)
    xs = [0] + col_splits + [im.width]
    ys = [0] + row_splits + [im.height]
    bg = full_bg
    cells = []
    for r in range(args.rows):
        for c in range(args.cols):
            x0, x1 = xs[c], xs[c + 1]
            y0, y1 = ys[r], ys[r + 1]
            crgb = rgb[y0:y1, x0:x1]
            a_raw, cbg = key_background(crgb)
            a_raw = remove_enclosed_background(crgb, a_raw)
            a = drop_edge_fragments(a_raw)
            frgb, a = defringe(crgb, a, cbg)
            ca = np.dstack([frgb, (a * 255).astype(np.uint8)])
            cell = Image.fromarray(ca, "RGBA")
            info = frame_anchor(a > 0.09)
            cells.append((cell, info))

    found = [c for c in cells if c[1]]
    if not found:
        print("no character pixels found", file=sys.stderr)
        return 1
    heights = sorted(i[3] - i[1] for _, i in found)
    widest = max(i[2] - i[0] for _, i in found)
    # median frame height = the character's normal standing size; using the max
    # would shrink every other action that happens to have a raised arm
    src_h = args.ref if args.ref else heights[len(heights) // 2]
    scale = args.target_h / src_h
    # an attack frame can reach wider than a cell: shrink the whole sheet a bit
    # rather than crop the weapon
    if args.fixed_scale > 0:
        scale = args.fixed_scale
    else:
        scale = min(scale, (args.cell - 8) / widest, (args.cell - 6) / max(heights[-1], 1))

    out = Image.new("RGBA", (args.cell * args.cols, args.cell * args.rows), (0, 0, 0, 0))
    report = []
    for idx, (cell, info) in enumerate(cells):
        r, c = divmod(idx, args.cols)
        if not info:
            continue
        x0, y0, x1, y1, ax, ay = info
        piece = cell.crop((x0, y0, x1, y1))
        nw = max(1, round(piece.width * scale))
        nh = max(1, round(piece.height * scale))
        piece = piece.resize((nw, nh), Image.LANCZOS)
        px = args.cell / 2 - (ax - x0) * scale
        py = args.feet - nh
        # keep the frame inside its cell; never crop the character (effects that
        # reach past the cell are clipped at the cell border instead of bleeding
        # into the neighbouring frame)
        px = max(0.0, min(px, args.cell - nw)) if nw <= args.cell else (args.cell - nw) / 2
        py = max(0.0, min(py, args.cell - nh)) if nh <= args.cell else 0.0
        cell_img = Image.new("RGBA", (args.cell, args.cell), (0, 0, 0, 0))
        cell_img.alpha_composite(piece, (int(round(px)), int(round(py))))
        out.alpha_composite(cell_img, (c * args.cell, r * args.cell))
        report.append(
            {
                "frame": idx,
                "cell": [c, r],
                "src": [x0, y0, x1 - x0, y1 - y0],
                "anchor": [round(ax - x0, 1), round(ay - y0, 1)],
                "draw": [round(px, 2), round(py, 2), nw, nh],
            }
        )

    out.save(args.out)
    widths = [f["draw"][2] for f in report]
    heights = [f["draw"][3] for f in report]
    print(json.dumps({
        "out": args.out,
        "bg": [int(v) for v in bg],
        "frames": len(report),
        "scale": round(scale, 5),
        "src_height": round(src_h, 1),
        "src_tallest": max(i[3] - i[1] for _, i in found),
        "max_size": [max(widths), max(heights)],
        "cell": args.cell,
    }))
    if args.meta:
        with open(args.meta, "w") as fh:
            json.dump({"scale": scale, "src_height": src_h, "frames": report}, fh, indent=1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
