"""Adds the glow round lights and a little grain, then saves the pictures for the page.

    python3 scripts/pictures/finish.py FOLDER_OF_PNGS src/front/pictures
"""
import glob, os, sys
import cv2
import numpy as np
from PIL import Image

source, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for path in sorted(glob.glob(f"{source}/*-wide.png") + glob.glob(f"{source}/*-tall.png")):
    name = os.path.basename(path)[:-4]
    img = cv2.imread(path, cv2.IMREAD_COLOR)
    img = cv2.resize(img, (1920, 1080) if name.endswith("wide") else (900, 1800), interpolation=cv2.INTER_LANCZOS4)
    h, w = img.shape[:2]
    # Lights spill a little. The sky is bright too, so only what stands out from what's round it counts.
    small = cv2.resize(img, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    bright = cv2.subtract(small, cv2.add(cv2.GaussianBlur(small, (0, 0), 14), (38, 38, 38, 0)))
    for sigma, amount in ((2.2, 0.8), (9, 1.3)):
        img = cv2.add(img, cv2.resize(cv2.convertScaleAbs(cv2.GaussianBlur(bright, (0, 0), sigma), alpha=amount), (w, h), interpolation=cv2.INTER_CUBIC))
    grain = cv2.randn(np.zeros((h, w), np.int16), 0, 2.2)
    img = np.clip(img + grain[..., None], 0, 255).astype(np.uint8)
    Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).save(f"{out}/{name}.webp", quality=80, method=6)
    print(name, os.path.getsize(f"{out}/{name}.webp") // 1024, "KB")
