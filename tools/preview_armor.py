"""Build QA preview sheets: base + each single part + all four parts per motion."""
import sys
from PIL import Image

PARTS = ['pauldron', 'cuirass', 'gauntlet', 'greaves']
MOTIONS = ['idle', 'hit', 'parry', 'taunt', 'rush', 'ko']
SPR = 'public/assets/sprites'
size = int(sys.argv[1]) if len(sys.argv) > 1 else 128
frames = int(sys.argv[2]) if len(sys.argv) > 2 else 8
motions = sys.argv[3].split(',') if len(sys.argv) > 3 else MOTIONS
outdir = sys.argv[4] if len(sys.argv) > 4 else 'art-src/regen'

for m in motions:
    base = Image.open(f'{SPR}/dice-base-{m}.png').convert('RGBA')
    ovs = {p: Image.open(f'{outdir}/ov-{p}-{m}.png').convert('RGBA') for p in PARTS}
    combos = [('base', []), ('pauldron', ['pauldron']), ('cuirass', ['cuirass']), ('gauntlet', ['gauntlet']), ('greaves', ['greaves']), ('all', PARTS)]
    W = size * len(combos)
    H = size * frames
    out = Image.new('RGBA', (W, H), (40, 30, 50, 255))
    for ci, (_, ps) in enumerate(combos):
        im = base.copy()
        for p in ps:
            im = Image.alpha_composite(im, ovs[p])
        for fi in range(frames):
            r, c = divmod(fi, 4)
            cell = im.crop((c * 256, r * 256, c * 256 + 256, r * 256 + 256)).resize((size, size), Image.LANCZOS)
            out.alpha_composite(cell, (ci * size, fi * size))
    out.save(f'{outdir}/_qa_{m}.png')
    print('wrote', f'{outdir}/_qa_{m}.png')
