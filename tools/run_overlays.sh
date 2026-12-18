#!/bin/sh
cd /workspace/work/dice-kimochi-rush || exit 1
part=$1; motion=$2
python3 tools/make_armor_overlay.py "$part" "$motion" "art-src/regen/dice-armor-$part-$motion-v2-raw.png" "public/assets/sprites/dice-base-$motion.png" "art-src/regen/ov-$part-$motion.png" > "art-src/regen/ov-$part-$motion.json" 2> "art-src/regen/ov-$part-$motion.err"
echo "$part $motion done"
