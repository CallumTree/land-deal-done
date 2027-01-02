"""What stands on the land councils have set aside, and the roads beside it.

From OS OpenMap Local, which is open data. Run after land-to-find.py, and
again when the map comes out (April and October):

  python3 scripts/land-seen.py /tmp/openmap
  npx esbuild scripts/ghosts.mts --bundle --platform=node --format=esm --outfile=/tmp/ghosts.mjs
  node /tmp/ghosts.mjs /tmp/openmap/seen.json 1/2 & node /tmp/ghosts.mjs /tmp/openmap/seen.json 2/2; wait
  node /tmp/ghosts.mjs /tmp/openmap/seen.json write

This one marks the land that already has homes all over it, in public/land,
and leaves the rest of what it found in seen.json for ghosts.mts.

Nothing here says when a home was built, only that it's there. Joined homes
are one shape on this map, so it counts buildings and never homes.
"""

import collections
import json
import os
import subprocess
import sys
import zipfile

import numpy as np
import pyogrio
import shapely

LAND = "public/land"
SQUARE_M = 20_000
# A house or a row of them. Smaller is a shed, bigger a school or a mill.
HOUSE_M2 = (30, 450)
# A house and what goes with it: garden, drive and its share of the road.
AROUND_M = 25
# Centre line to kerb.
HALF_ROAD_M = 3.5
# How far off a road is still worth telling the design about.
NEAR_M = 70


def letters(e, n):
    """The Ordnance Survey's two letters for a 100 km square."""
    x, y = int(e // 100_000), int(n // 100_000)
    first, second = (19 - y) - (19 - y) % 5 + (x + 10) // 5, ((19 - y) * 5) % 25 + x % 5
    return "".join(chr(65 + v + (v > 7)) for v in (first, second))


def wanted(homes):
    return (homes[1] if isinstance(homes, list) else homes) or 0


def is_built(ha, homes, shapes):
    """Homes all over it, rather than a farm in one corner or an old mill. Set by looking at 24 of them, 2 January 2027."""
    areas = shapely.area(shapes)
    small = (areas >= HOUSE_M2[0]) & (areas <= HOUSE_M2[1])
    houses = int(small.sum())
    if houses < 5 or areas[small].sum() < 0.5 * areas.sum():
        return False, 0
    spread = shapely.area(shapely.intersection(shapely.union_all(shapely.buffer(shapes[small], AROUND_M)), ha)) / shapely.area(ha)
    each_ha = houses / (shapely.area(ha) / 10_000)
    mostly = areas[small].sum() >= 0.75 * areas.sum()
    estate = mostly and each_ha >= 6 and (spread >= 0.7 or (houses >= 15 and spread >= 0.55))
    # A big one has woods and greens in it, so the homes cover less.
    big = mostly and houses >= 40 and each_ha >= 4 and spread >= 0.45
    as_planned = wanted(homes) > 0 and houses >= 0.4 * wanted(homes) and spread >= 0.5
    return bool(estate or big or as_planned), houses


def layer(folder, square, kind):
    path = os.path.join(folder, f"{square}.zip")
    if not os.path.exists(path):
        url = f"https://api.os.uk/downloads/v1/products/OpenMapLocal/downloads?area={square}&format=ESRI%C2%AE+Shapefile&redirect"
        subprocess.run(["curl", "-sSfL", "--retry", "3", "-m", "1500", "-o", path, url], check=True)
    name = next(n for n in zipfile.ZipFile(path).namelist() if n.endswith(f"_{kind}.shp"))
    return shapely.force_2d(shapely.from_wkb(pyogrio.raw.read(f"/vsizip/{path}/{name}", columns=[])[2]))


def rings(shape):
    return [np.round(np.asarray(r.coords)[:-1], 1).tolist() for p in shapely.get_parts(shape) if p.geom_type == "Polygon" for r in [p.exterior, *p.interiors]]


def main(folder):
    about = json.load(open(f"{LAND}/about.json"))
    plans = about["plans"]
    files = {k: json.load(open(f"{LAND}/{k}.json")) for k in about["squares"]}
    land = {}
    for k, f in files.items():
        e0, n0 = (int(v) * SQUARE_M for v in k.split("-"))
        for s in f["set"]:
            # Where a map doesn't say what the land is for, homes on it prove nothing.
            if s["i"] in land or plans[s["p"]].get("unknown"):
                continue
            r = [np.reshape(steps, (-1, 2)).cumsum(axis=0) / 10 + (e0, n0) for steps in s["r"]]
            land[s["i"]] = (s, shapely.make_valid(shapely.Polygon(r[0], r[1:])))
    ids = list(land)
    shapes = np.array([land[i][1] for i in ids], dtype=object)
    near = shapely.buffer(shapes, NEAR_M)
    in_square = collections.defaultdict(set)
    for k, (w, s, e, n) in enumerate(shapely.bounds(near)):
        for x, y in ((w, s), (e, s), (w, n), (e, n)):
            in_square[letters(x, y)].add(k)
    standing, roads = collections.defaultdict(list), collections.defaultdict(list)
    for square, these in sorted(in_square.items()):
        these = np.array(sorted(these))
        for kind, areas in (("Building", shapes), ("Road", near)):
            there = layer(folder, square, kind)
            tree = shapely.STRtree(there)
            a, b = tree.query(areas[these], predicate="intersects")
            for k, j in zip(these[a], b):
                if kind == "Road":
                    roads[k].append(there[j])
                elif shapely.area(shapely.intersection(shapes[k], there[j])) > 0.5 * shapely.area(there[j]):
                    standing[k].append(there[j])
        print(square, len(these), flush=True)

    seen, built = {}, set()
    for k, i in enumerate(ids):
        done, _ = is_built(shapes[k], land[i][0].get("h"), np.array(standing[k], dtype=object)) if standing[k] else (False, 0)
        if done:
            built.add(i)
            seen[i] = {"built": [r for b in standing[k] for r in rings(b)[:1]]}
        else:
            kerbs = shapely.intersection(shapely.union_all(shapely.buffer(np.array(roads[k], dtype=object), HALF_ROAD_M)), near[k]) if roads[k] else None
            seen[i] = {"roads": [[np.round(np.asarray(r.coords)[:-1], 1).tolist() for r in [p.exterior, *p.interiors]] for p in shapely.get_parts(shapely.simplify(kerbs, 0.3)) if p.geom_type == "Polygon"] if kerbs is not None else []}
    json.dump(seen, open(os.path.join(folder, "seen.json"), "w"))

    dots = []
    for k, f in files.items():
        for s in f["set"]:
            s.pop("b", None)
            if s["i"] in built:
                s["b"] = 1
        with open(f"{LAND}/{k}.json", "w") as out:
            json.dump(f, out, separators=(",", ":"), ensure_ascii=False)
    # From far off a dot is land somebody could still go after.
    every = {}
    for k, f in files.items():
        e0, n0 = (int(v) * SQUARE_M for v in k.split("-"))
        for s in f["set"]:
            if s["i"] not in every and s["i"] not in built:
                r = np.reshape(s["r"][0], (-1, 2)).cumsum(axis=0) / 10 + (e0, n0)
                every[s["i"]] = shapely.make_valid(shapely.Polygon(r)).representative_point().coords[0]
    a = json.load(open(f"{LAND}/all.json"))
    a["set"] = [int(v // 100) for i in sorted(every) for v in every[i]]
    with open(f"{LAND}/all.json", "w") as out:
        json.dump(a, out, separators=(",", ":"), ensure_ascii=False)
    print(f"{len(built)} of {len(ids)} already have homes on them, {len(every)} dots")


main(sys.argv[1])
