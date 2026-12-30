"""How far the quick way of turning longitude and latitude into National Grid
metres is out, every 10 km across Britain: src/lib/grid/shift.json.

The quick way (seven numbers, what proj4 does) is up to about 5 m out.
Ordnance Survey's own correction, OSTN15, is good to a few centimetres. The
difference between them changes slowly, so a table of it puts the quick way
right. Nothing to refresh: OSTN15 doesn't change.

  pip install convertbng pyproj
  python3 scripts/grid-shift.py
"""

import json

import numpy as np
from convertbng.cutil import convert_bng
from pyproj import Transformer

STEP = 10_000
WIDE, HIGH = 71, 126

quick = Transformer.from_pipeline("+proj=pipeline +step +inv +proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +step +proj=push +v_3 +step +proj=cart +ellps=airy +step +proj=helmert +x=446.448 +y=-125.157 +z=542.06 +rx=0.15 +ry=0.247 +rz=0.842 +s=-20.489 +convention=position_vector +step +inv +proj=cart +ellps=WGS84 +step +proj=pop +v_3 +step +proj=unitconvert +xy_in=rad +xy_out=deg")


def shift(x, y):
    lon, lat = quick.transform(x, y)
    e, n = convert_bng(np.array(lon, float), np.array(lat, float))
    return e - x, n - y


x, y = np.meshgrid(np.arange(WIDE) * STEP, np.arange(HIGH) * STEP)
de, dn = shift(x.ravel().astype(float), y.ravel().astype(float))
# In centimetres. Out at sea, where it isn't defined, null.
flat = [[None if not np.isfinite(v) else round(v * 100) for v in d] for d in (de, dn)]
with open("src/lib/grid/shift.json", "w") as f:
    json.dump({"stepM": STEP, "wide": WIDE, "e": flat[0], "n": flat[1]}, f, separators=(",", ":"))

# How good the table is between its points, on land.
r = np.random.default_rng(1)
px, py = r.uniform(180_000, 640_000, 40_000), r.uniform(30_000, 640_000, 40_000)
te, tn = shift(px, py)
i, j = (px // STEP).astype(int), (py // STEP).astype(int)
fx, fy = px / STEP - i, py / STEP - j
E, N = de.reshape(HIGH, WIDE), dn.reshape(HIGH, WIDE)
between = lambda g: g[j, i] * (1 - fx) * (1 - fy) + g[j, i + 1] * fx * (1 - fy) + g[j + 1, i] * (1 - fx) * fy + g[j + 1, i + 1] * fx * fy
miss = np.hypot(between(E) - te, between(N) - tn)
miss = miss[np.isfinite(miss)]
print(f"quick way: {np.nanmedian(np.hypot(te, tn)):.2f} m out, {np.nanmax(np.hypot(te, tn)):.2f} m at worst. With the table: {np.median(miss):.3f} m, {miss.max():.2f} m at worst")
