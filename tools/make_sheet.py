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
    ap.add_argument("--meta", default="")
    args = ap.parse_args()

    im = Image.open(args.src).convert("RGB")
    rgb = np.asarray(im)
    alpha, bg = key_background(rgb)
    rgba = np.dstack([rgb, (alpha * 255).astype(np.uint8)])
    full = Image.fromarray(rgba, "RGBA")

    cw, ch = im.width / args.cols, im.height / args.rows
    cells = []
    for r in range(args.rows):
        for c in range(args.cols):
            box = (round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))
            cell = full.crop(box)
            a = drop_edge_fragments(np.asarray(cell)[:, :, 3].astype(np.float32) / 255.0)
            cell = cell.copy()
            ca = np.asarray(cell).copy()
            ca[:, :, 3] = (a * 255).astype(np.uint8)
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
        # keep the frame inside its cell; never crop the character
        px = max(0.0, min(px, args.cell - nw))
        py = max(0.0, min(py, args.cell - nh))
        out.alpha_composite(piece, (int(round(c * args.cell + px)), int(round(r * args.cell + py))))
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
