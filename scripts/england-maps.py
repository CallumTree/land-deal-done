"""Our own copy of England's planning maps, for src/lib/siteChecks/server/england.ts.

The government's Planning Data service was down twice on 29 Dec 2026, and
took about twenty questions a site when it was up. This takes the whole of
each map once and cuts it into 10 km National Grid squares, one small file
each, that go out with the app. Then a site is looked up in a moment and
nobody else has to be awake.

  pip install pyogrio geopandas shapely convertbng
  python3 scripts/england-maps.py /tmp/england-maps

Give it a folder to keep the downloads in (about 1.5 GB). Run it again to
bring the copy up to date: a square nothing changed in comes out the same,
so only what moved is committed.

Data: Planning Data (MHCLG), under the Open Government Licence v3.0.
"""

import datetime
import gzip
import json
import math
import os
import re
import subprocess
import sys

import geopandas as gpd
import numpy as np
import shapely
from convertbng.cutil import convert_bng
from pyproj import Transformer

SQUARE_M = 10_000
SHORTCUT = Transformer.from_crs(4326, 27700, always_xy=True)
OUT = "data/england"
SOURCE = "https://files.planning.data.gov.uk/dataset/{}.geojson"
# How far a line may move when it's thinned, m. The maps themselves were
# mostly traced at 1:10,000, where a pen line is 5 m wide.
THIN = {
    "nutrient-neutrality-catchment": 2,
    "special-area-of-conservation": 1,
    "special-protection-area": 1,
    "ramsar": 1,
    "site-of-special-scientific-interest": 0.5,
    "ancient-woodland": 0.5,
    "tree-preservation-zone": 0.3,
    "tree": 0.3,
    "scheduled-monument": 0.3,
    "listed-building-outline": 0.3,
    "listed-building": 0.3,
    "conservation-area": 0.5,
    "park-and-garden": 0.5,
    "national-park": 1,
    "area-of-outstanding-natural-beauty": 1,
    "green-belt": 0.5,
}


def fetch(name, folder):
    path = os.path.join(folder, f"{name}.geojson")
    if not os.path.exists(path):
        subprocess.run(["curl", "-sSf", "--compressed", "--retry", "3", "-o", path + ".part", SOURCE.format(name)], check=True)
        os.rename(path + ".part", path)
    return path


def on_the_grid(shapes):
    """Longitude and latitude to National Grid metres, by Ordnance Survey's own
    correction. The usual shortcut is 2 m out; against Natural England's own
    file this is 4 cm out."""

    def move(xy):
        e, n = convert_bng(xy[:, 0].copy(), xy[:, 1].copy())
        # It stops short of the southernmost Isles of Scilly.
        missed = ~np.isfinite(e)
        if missed.any():
            e[missed], n[missed] = SHORTCUT.transform(xy[missed, 0], xy[missed, 1])
        return np.column_stack([e, n])

    return shapely.transform(shapes, move)


def read(name, folder):
    g = gpd.read_file(fetch(name, folder), engine="pyogrio", columns=["name", "reference", "end-date"])
    today = datetime.date.today().isoformat()
    ended = g["end-date"].fillna("").astype(str).str[:10]
    g = g[((ended == "") | (ended > today)) & g.geometry.notna()]
    shapes = on_the_grid(shapely.force_2d(g.geometry.values))
    ok = np.isfinite(shapely.bounds(shapes)).all(axis=1)
    names = [re.sub(r"\s+", " ", n).strip()[:70] for n in g["name"].fillna("").astype(str)]
    return [n for n, k in zip(names, ok) if k], shapes[ok]


def packed(shape, e0, n0):
    """In tenths of a metre from the square's corner: each point is how far it is from the last."""

    def ring(r):
        xy = np.round((np.asarray(r.coords)[:-1] - (e0, n0)) * 10).astype(int)
        steps = np.vstack([xy[:1], np.diff(xy, axis=0)])
        return steps.ravel().tolist()

    out = []
    for p in shapely.get_parts(shape):
        if p.geom_type == "Point":
            out.append([np.round((np.asarray(p.coords)[0] - (e0, n0)) * 10).astype(int).tolist()])
        elif p.geom_type == "Polygon" and p.area >= 1:
            out.append([ring(p.exterior)] + [ring(h) for h in p.interiors if shapely.Polygon(h).area >= 4])
    return out


def main(folder):
    os.makedirs(folder, exist_ok=True)
    border = on_the_grid(gpd.read_file(fetch("border", folder), engine="pyogrio").geometry.values)
    land = shapely.unary_union(shapely.simplify(border, 50)).buffer(1000)
    shapely.prepare(land)
    w, s, e, n = (int(math.floor(v / SQUARE_M)) for v in land.bounds)
    squares = {
        (x, y): {}
        for x in range(w, e + 1)
        for y in range(s, n + 1)
        if land.intersects(shapely.box(x * SQUARE_M, y * SQUARE_M, (x + 1) * SQUARE_M, (y + 1) * SQUARE_M))
    }
    print(len(squares), "squares")
    count = {}
    for name, tolerance in THIN.items():
        names, shapes = read(name, folder)
        shapes = shapely.simplify(shapes, tolerance)
        bad = ~shapely.is_valid(shapes)
        shapes[bad] = shapely.make_valid(shapes[bad])
        count[name] = len(names)
        for called, shape, box in zip(names, shapes, np.floor(shapely.bounds(shapes) / SQUARE_M).astype(int)):
            several = (box[0], box[1]) != (box[2], box[3])
            if several:
                shapely.prepare(shape)
            for x in range(box[0], box[2] + 1):
                for y in range(box[1], box[3] + 1):
                    if (x, y) not in squares:
                        continue
                    e0, n0 = x * SQUARE_M, y * SQUARE_M
                    if several:
                        edge = shapely.box(e0, n0, e0 + SQUARE_M, n0 + SQUARE_M)
                        if not shape.intersects(edge):
                            continue
                        here = packed(shape.intersection(edge), e0, n0)
                    else:
                        here = packed(shape, e0, n0)
                    if here:
                        squares[x, y].setdefault(name, []).append([called, here])
        print(f"{name}: {len(names)}")
    os.makedirs(OUT, exist_ok=True)
    for old in os.listdir(OUT):
        os.remove(os.path.join(OUT, old))
    size = 0
    for (x, y), found in squares.items():
        text = json.dumps(found, separators=(",", ":"), ensure_ascii=False, sort_keys=True).encode()
        # No time stamp inside, so the same square always comes out the same.
        data = gzip.compress(text, 9, mtime=0)
        size += len(data)
        with open(f"{OUT}/{x}-{y}.json.gz", "wb") as f:
            f.write(data)
    with open(f"{OUT}/about.json", "w") as f:
        json.dump({"copied": datetime.date.today().isoformat(), "from": "https://www.planning.data.gov.uk", "licence": "Open Government Licence v3.0", "entries": count}, f, indent=1)
        f.write("\n")
    print(f"{size / 1e6:.1f} MB")


main(sys.argv[1])
